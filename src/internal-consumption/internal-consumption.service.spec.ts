import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BadRequestException } from '@nestjs/common';
import { InternalConsumptionService } from './internal-consumption.service';
import { InternalConsumption } from './entities/internal-consumption.entity';
import { InternalConsumptionItem } from './entities/internal-consumption-item.entity';
import { ArticleService } from '../article/article.service';
import { RawMaterialService } from '../raw-material/raw-material.service';
import { InventoryBatchItem } from '../inventory/entities/inventory-batch-item.entity';
import { InventoryBatch } from '../inventory/entities/inventory-batch.entity';

describe('InternalConsumptionService', () => {
  let service: InternalConsumptionService;
  let articleService: jest.Mocked<ArticleService>;

  const mockConsumptionRepo = {
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockConsumptionItemRepo = {
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockArticleService = {
    findOne: jest.fn(),
  };

  const mockRawMaterialService = {};

  const mockConsumptionQueryBuilder = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue({ id: 'consumption-1', items: [] }),
  };

  const mockManager = {
    save: jest.fn(),
    create: jest.fn(),
    count: jest.fn(),
    createQueryBuilder: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    getRepository: jest.fn().mockReturnValue({
      createQueryBuilder: jest
        .fn()
        .mockReturnValue(mockConsumptionQueryBuilder),
    }),
  };

  const mockDataSource = {
    transaction: jest.fn((cb) => cb(mockManager)),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InternalConsumptionService,
        {
          provide: getRepositoryToken(InternalConsumption),
          useValue: mockConsumptionRepo,
        },
        {
          provide: getRepositoryToken(InternalConsumptionItem),
          useValue: mockConsumptionItemRepo,
        },
        {
          provide: ArticleService,
          useValue: mockArticleService,
        },
        {
          provide: RawMaterialService,
          useValue: mockRawMaterialService,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
      ],
    }).compile();

    service = module.get<InternalConsumptionService>(
      InternalConsumptionService,
    );
    articleService = module.get(ArticleService);

    jest.clearAllMocks();
  });

  describe('create - Open Package and Double Consumption', () => {
    it('should consume standard product without factor', async () => {
      const dto = {
        reason: 'shrinkage' as const,
        type: 'article' as const,
        notes: 'Test note',
        items: [
          {
            itemId: 'prod-A',
            quantity: 3,
          },
        ],
      };

      mockArticleService.findOne.mockResolvedValue({
        id: 'prod-A',
        name: 'Standard Product',
        type: 'PRODUCT',
        rawMaterials: [],
        components: [],
      });

      const mockActiveItem = {
        id: 'batch-item-A',
        articleId: 'prod-A',
        remainingQuantity: 10,
        batch: { id: 'batch-1' },
      };

      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([mockActiveItem]),
      };
      mockManager.createQueryBuilder.mockReturnValue(mockQueryBuilder);
      mockManager.count.mockResolvedValue(0);
      mockManager.create.mockImplementation((cls, data) => data);
      mockManager.save.mockImplementation((cls, data) => Promise.resolve(data));

      const result = await service.create(dto, 'user-1');

      expect(mockActiveItem.remainingQuantity).toBe(7);
      expect(mockManager.save).toHaveBeenCalledWith(
        InventoryBatchItem,
        mockActiveItem,
      );
      expect(mockManager.create).toHaveBeenCalledWith(
        InternalConsumptionItem,
        expect.objectContaining({
          quantity: 3,
          articleId: 'prod-A',
          batchItemId: 'batch-item-A',
        }),
      );
    });

    it('should consume product and perform FIFO cross-deduction of its raw materials', async () => {
      const dto = {
        reason: 'internal_use' as const,
        type: 'article' as const,
        items: [
          {
            itemId: 'prod-A',
            quantity: 1,
          },
        ],
      };

      mockArticleService.findOne.mockImplementation(async (id: string) => {
        if (id === 'prod-A') {
          return {
            id: 'prod-A',
            name: 'Product A',
            type: 'PRODUCT',
            components: [],
            rawMaterials: [
              {
                rawMaterialId: 'raw-mat-A',
                quantity: 12,
                rawMaterial: {
                  id: 'raw-mat-A',
                  name: 'Materia Prima A',
                },
              },
            ],
          };
        }
        return null;
      });

      const mockProdItem = {
        id: 'batch-item-prod',
        articleId: 'prod-A',
        remainingQuantity: 5,
        partialUnitsRemaining: 0,
        batch: { id: 'batch-prod' },
      };

      const mockPackItem = {
        id: 'batch-item-pack',
        articleId: 'pkg-A',
        article: {
          id: 'pkg-A',
          type: 'RAW_MATERIAL',
          rawMaterials: [
            {
              rawMaterialId: 'raw-mat-A',
              quantity: 20,
            },
          ],
        },
        remainingQuantity: 5,
        partialUnitsRemaining: 8,
        batch: { id: 'batch-pack' },
      };

      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn(() => {
          const calls = mockQueryBuilder.where.mock.calls;
          const lastCallParams = calls[calls.length - 1][1];
          if (lastCallParams.articleId === 'prod-A') {
            return Promise.resolve([mockProdItem]);
          } else if (lastCallParams.rawMaterialId === 'raw-mat-A') {
            return Promise.resolve([mockPackItem]);
          }
          return Promise.resolve([]);
        }),
      };
      mockManager.createQueryBuilder.mockReturnValue(mockQueryBuilder);
      mockManager.count.mockResolvedValue(0);
      mockManager.create.mockImplementation((cls, data) => data);
      mockManager.save.mockImplementation((cls, data) => Promise.resolve(data));

      await service.create(dto, 'user-1');

      // Verify Prod stock decreased by 1
      expect(mockProdItem.remainingQuantity).toBe(4);
      // Verify Pack stock decreased by 12 base units (remaining 5->4 packages, partial 8->0, then open 1 package: 20 - 4 = 16)
      expect(mockPackItem.remainingQuantity).toBe(4);
      expect(mockPackItem.partialUnitsRemaining).toBe(16);

      // Consumed fraction: 12 / 20 = 0.6 packages
      expect(mockManager.create).toHaveBeenCalledWith(
        InternalConsumptionItem,
        expect.objectContaining({
          quantity: 0.6,
          articleId: 'pkg-A',
          batchItemId: 'batch-item-pack',
        }),
      );
    });

    it('should double deduct compound article, component stocks and raw materials', async () => {
      const dto = {
        reason: 'test' as const,
        type: 'article' as const,
        items: [
          {
            itemId: 'photo-compound',
            quantity: 1, // 1 photo
          },
        ],
      };

      mockArticleService.findOne.mockImplementation(async (id: string) => {
        if (id === 'photo-compound') {
          return {
            id: 'photo-compound',
            name: 'Photo Compound A4',
            type: 'PRODUCT',
            components: [
              {
                componentId: 'comp-A',
                quantity: 1,
              },
            ],
            rawMaterials: [
              {
                rawMaterialId: 'raw-mat-A',
                quantity: 1,
                rawMaterial: {
                  id: 'raw-mat-A',
                  name: 'Materia Prima A',
                },
              },
            ],
          };
        } else if (id === 'comp-A') {
          return {
            id: 'comp-A',
            name: 'Component A',
            type: 'PRODUCT',
            components: [],
            rawMaterials: [],
          };
        }
        return null;
      });

      const mockPhotoItem = {
        id: 'batch-item-photo',
        articleId: 'photo-compound',
        remainingQuantity: 5,
        partialUnitsRemaining: 0,
        batch: { id: 'batch-photo' },
      };

      const mockCompItem = {
        id: 'batch-item-comp',
        articleId: 'comp-A',
        remainingQuantity: 3,
        partialUnitsRemaining: 0,
        batch: { id: 'batch-comp' },
      };

      const mockPackItem = {
        id: 'batch-item-pack',
        articleId: 'pkg-A',
        article: {
          id: 'pkg-A',
          type: 'RAW_MATERIAL',
          rawMaterials: [
            {
              rawMaterialId: 'raw-mat-A',
              quantity: 20,
            },
          ],
        },
        remainingQuantity: 3,
        partialUnitsRemaining: 0,
        batch: { id: 'batch-pack' },
      };

      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn(() => {
          const calls = mockQueryBuilder.where.mock.calls;
          const lastCallParams = calls[calls.length - 1][1];
          if (lastCallParams.articleId === 'photo-compound') {
            return Promise.resolve([mockPhotoItem]);
          } else if (lastCallParams.articleId === 'comp-A') {
            return Promise.resolve([mockCompItem]);
          } else if (lastCallParams.rawMaterialId === 'raw-mat-A') {
            return Promise.resolve([mockPackItem]);
          }
          return Promise.resolve([]);
        }),
      };
      mockManager.createQueryBuilder.mockReturnValue(mockQueryBuilder);
      mockManager.count.mockResolvedValue(0);
      mockManager.create.mockImplementation((cls, data) => data);
      mockManager.save.mockImplementation((cls, data) => Promise.resolve(data));

      await service.create(dto, 'user-1');

      // Photo stock decreases by 1
      expect(mockPhotoItem.remainingQuantity).toBe(4);

      // Component stock decreases by 1
      expect(mockCompItem.remainingQuantity).toBe(2);

      // RAW_MATERIAL stock decreases by 1 unit (factor = 20)
      // 1. Loose units first: partialUnitsRemaining is 0, so needed is 1 unit.
      // 2. Open closed package: remaining packages becomes 2, partialUnitsRemaining becomes 20 units.
      // 3. Consume 1 unit: partialUnitsRemaining becomes 19 units.
      expect(mockPackItem.remainingQuantity).toBe(2);
      expect(mockPackItem.partialUnitsRemaining).toBe(19);

      // Saves photo consumption item
      expect(mockManager.create).toHaveBeenCalledWith(
        InternalConsumptionItem,
        expect.objectContaining({
          quantity: 1,
          articleId: 'photo-compound',
          batchItemId: 'batch-item-photo',
        }),
      );

      // Saves component consumption item
      expect(mockManager.create).toHaveBeenCalledWith(
        InternalConsumptionItem,
        expect.objectContaining({
          quantity: 1,
          articleId: 'comp-A',
          batchItemId: 'batch-item-comp',
        }),
      );

      // Saves pack consumption item (1/20 = 0.05 packages)
      expect(mockManager.create).toHaveBeenCalledWith(
        InternalConsumptionItem,
        expect.objectContaining({
          quantity: 0.05,
          articleId: 'pkg-A',
          batchItemId: 'batch-item-pack',
        }),
      );
    });
  });
});
