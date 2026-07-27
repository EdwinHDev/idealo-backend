import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, DataSource, SelectQueryBuilder } from 'typeorm';
import { BadRequestException } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { InventoryBatch } from './entities/inventory-batch.entity';
import { InventoryBatchItem } from './entities/inventory-batch-item.entity';
import { ArticleService } from '../article/article.service';
import { Article } from '../article/entities/article.entity';
import { OrderBatchConsumption } from '../order/entities/order-batch-consumption.entity';
import { InternalConsumptionItem } from '../internal-consumption/entities/internal-consumption-item.entity';

describe('InventoryService', () => {
  let service: InventoryService;
  let batchRepo: jest.Mocked<Repository<InventoryBatch>>;
  let itemRepo: jest.Mocked<Repository<InventoryBatchItem>>;
  let articleService: jest.Mocked<ArticleService>;

  const mockBatchRepo = {
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const mockItemRepo = {
    create: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const mockArticleService = {
    findOne: jest.fn(),
    findAll: jest.fn(),
  };

  const mockManager = {
    create: jest.fn((entityClass, data) => {
      if (entityClass === InventoryBatch) {
        return mockBatchRepo.create(data);
      }
      return mockItemRepo.create(data);
    }),
    save: jest.fn((entityClass, data) => {
      if (entityClass === InventoryBatch) {
        return mockBatchRepo.save(data);
      }
      return mockItemRepo.save(data);
    }),
    delete: jest.fn((entityClass, criteria) => {
      return mockBatchRepo.delete(criteria);
    }),
    findOne: jest.fn(),
    findOneOrFail: jest.fn(),
  };

  const mockDataSource = {
    transaction: jest.fn((cb) => cb(mockManager)),
  };

  const mockOrderConsumptionRepo = {
    createQueryBuilder: jest.fn(),
  };

  const mockInternalConsumptionItemRepo = {
    createQueryBuilder: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryService,
        {
          provide: getRepositoryToken(InventoryBatch),
          useValue: mockBatchRepo,
        },
        {
          provide: getRepositoryToken(InventoryBatchItem),
          useValue: mockItemRepo,
        },
        {
          provide: getRepositoryToken(OrderBatchConsumption),
          useValue: mockOrderConsumptionRepo,
        },
        {
          provide: getRepositoryToken(InternalConsumptionItem),
          useValue: mockInternalConsumptionItemRepo,
        },
        {
          provide: ArticleService,
          useValue: mockArticleService,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
      ],
    }).compile();

    service = module.get<InventoryService>(InventoryService);
    batchRepo = module.get(getRepositoryToken(InventoryBatch));
    itemRepo = module.get(getRepositoryToken(InventoryBatchItem));
    articleService = module.get(ArticleService);

    jest.clearAllMocks();
  });

  describe('createBatch - Segregation validation (5.1)', () => {
    it('should throw BadRequestException when trying to add a SERVICE to a PHYSICAL batch', async () => {
      const dto = {
        name: 'Lote Fisico Fails',
        type: 'PHYSICAL' as const,
        status: 'DRAFT' as const,
        items: [
          {
            articleId: 'art-1',
            initialQuantity: 10,
            costPrice: 1,
            sellingPrice: 2,
          },
        ],
      };

      const mockArticle = {
        id: 'art-1',
        name: 'Servicio Muestra',
        type: 'SERVICE',
      } as Article;
      articleService.findOne.mockResolvedValue(mockArticle);
      batchRepo.create.mockReturnValue({
        id: 'batch-1',
      } as unknown as InventoryBatch);
      batchRepo.save.mockResolvedValue({
        id: 'batch-1',
      } as unknown as InventoryBatch);

      await expect(service.createBatch(dto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException when trying to add a PRODUCT to a SERVICE batch', async () => {
      const dto = {
        name: 'Lote Servicio Fails',
        type: 'SERVICE' as const,
        status: 'DRAFT' as const,
        items: [{ articleId: 'art-2', costPrice: 1, sellingPrice: 2 }],
      };

      const mockArticle = {
        id: 'art-2',
        name: 'Taza Fisica',
        type: 'PRODUCT',
      } as Article;
      articleService.findOne.mockResolvedValue(mockArticle);
      batchRepo.create.mockReturnValue({
        id: 'batch-2',
      } as unknown as InventoryBatch);
      batchRepo.save.mockResolvedValue({
        id: 'batch-2',
      } as unknown as InventoryBatch);

      await expect(service.createBatch(dto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should successfully register a PHYSICAL batch of RAW_MATERIAL without requiring stock', async () => {
      const dto = {
        name: 'Lote Materia Prima Exitoso',
        type: 'PHYSICAL' as const,
        status: 'DRAFT' as const,
        items: [
          {
            articleId: 'art-3',
            initialQuantity: 50,
            costPrice: 5,
            sellingPrice: 8,
          },
        ],
      };

      const mockArticle = {
        id: 'art-3',
        name: 'Papel A4',
        type: 'RAW_MATERIAL',
        rawMaterials: [
          {
            id: 'arm-1',
            rawMaterialId: 'rm-1',
            quantity: '500',
          },
        ],
      } as unknown as Article;

      articleService.findOne.mockResolvedValue(mockArticle);

      const mockBatch = {
        id: 'batch-3',
        name: dto.name,
        type: dto.type,
        status: dto.status,
        items: [],
      } as unknown as InventoryBatch;

      batchRepo.create.mockReturnValue(mockBatch);
      batchRepo.save.mockResolvedValue(mockBatch);

      mockItemRepo.create.mockReturnValue({
        id: 'item-3',
        batchId: 'batch-3',
        articleId: 'art-3',
        initialQuantity: 50,
      } as unknown as InventoryBatchItem);

      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(mockBatch),
      };
      (mockManager as any).createQueryBuilder = jest.fn().mockReturnValue(mockQueryBuilder);

      const result = await service.createBatch(dto, 'user-1');

      expect(result).toBeDefined();
      expect(result.id).toBe('batch-3');
      expect(batchRepo.create).toHaveBeenCalled();
      expect(batchRepo.save).toHaveBeenCalled();

      delete (mockManager as any).createQueryBuilder;
    });
  });

  describe('getCurrentSellingPrice - Price calculations and Draft check (5.2 & 5.3)', () => {
    it('should calculate the MAX selling price for published batches with remaining quantities', async () => {
      const articleId = 'art-1';
      articleService.findOne.mockResolvedValue({
        id: articleId,
        type: 'PRODUCT',
      } as unknown as Article);

      const mockQueryBuilder = {
        leftJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ maxPrice: '15.50' }),
      };
      itemRepo.createQueryBuilder.mockReturnValue(
        mockQueryBuilder as unknown as SelectQueryBuilder<InventoryBatchItem>,
      );

      const maxPrice = await service.getCurrentSellingPrice(articleId);
      expect(maxPrice).toBe(15.5);
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'batch.status = :status',
        { status: 'PUBLISHED' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'item.remainingQuantity > 0',
      );
    });

    it('should calculate stock based only on PUBLISHED batches', async () => {
      const articleId = 'art-1';
      articleService.findOne.mockResolvedValue({
        id: articleId,
        type: 'PRODUCT',
      } as unknown as Article);

      const mockQueryBuilder = {
        leftJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ totalStock: '125' }),
      };
      itemRepo.createQueryBuilder.mockReturnValue(
        mockQueryBuilder as unknown as SelectQueryBuilder<InventoryBatchItem>,
      );

      const stock = await service.getArticleStock(articleId);
      expect(stock).toBe(125);
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'batch.status = :status',
        { status: 'PUBLISHED' },
      );
    });
  });

  describe('enrichBatchItems - realizedRevenue calculation', () => {
    it('should calculate realizedRevenue based on actual order item price and factor', async () => {
      const item = {
        id: 'item-1',
        articleId: 'art-1',
        costPrice: 5,
        sellingPrice: 10,
        article: {
          id: 'art-1',
          rawMaterials: [
            {
              quantity: 20,
            },
          ],
        },
      } as unknown as InventoryBatchItem;

      // Mock orderConsumptionRepository queries
      const mockConsumptionQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            batchItemId: 'item-1',
            quantityConsumed: 1.25,
            orderItem: {
              unitPrice: 4,
              article: {
                rawMaterials: [
                  {
                    quantity: 20,
                  },
                ],
              },
            },
          },
        ]),
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([
          {
            batchItemId: 'item-1',
            totalSold: '1.25',
          },
        ]),
      };

      const mockInternalConsumptionQueryBuilder = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      };

      mockOrderConsumptionRepo.createQueryBuilder.mockReturnValue(
        mockConsumptionQueryBuilder,
      );
      mockInternalConsumptionItemRepo.createQueryBuilder.mockReturnValue(
        mockInternalConsumptionQueryBuilder,
      );

      await (service as any).enrichBatchItems([item]);

      // realizedRevenue = quantityConsumed * factor * unitPrice = 1.25 * 20 * 4 = 100
      expect(item.soldQuantity).toBe(1.25);
      expect(item.realizedRevenue).toBe(100);
    });
  });
});
