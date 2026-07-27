import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BadRequestException } from '@nestjs/common';
import { OrderService } from './order.service';
import { Order } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { OrderBatchConsumption } from './entities/order-batch-consumption.entity';
import { ArticleService } from '../article/article.service';
import { User } from '../user/entities/user.entity';
import { OrderPayment } from './entities/order-payment.entity';

describe('OrderService', () => {
  let service: OrderService;

  const mockOrderRepo = {
    create: jest.fn(),
    save: jest.fn(),
    count: jest.fn(),
    findOneOrFail: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const mockOrderItemRepo = {
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockConsumptionRepo = {
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockArticleService = {
    findOne: jest.fn(),
  };

  const mockManager = {
    save: jest.fn(),
    remove: jest.fn(),
    findOne: jest.fn(),
    findOneOrFail: jest.fn(),
    createQueryBuilder: jest.fn(),
    create: jest.fn(),
    count: jest.fn(),
    find: jest.fn(),
  };

  const mockDataSource = {
    transaction: jest.fn((cb: (mgr: typeof mockManager) => unknown) =>
      cb(mockManager),
    ),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrderService,
        {
          provide: getRepositoryToken(Order),
          useValue: mockOrderRepo,
        },
        {
          provide: getRepositoryToken(OrderItem),
          useValue: mockOrderItemRepo,
        },
        {
          provide: getRepositoryToken(OrderBatchConsumption),
          useValue: mockConsumptionRepo,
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

    service = module.get<OrderService>(OrderService);

    jest.clearAllMocks();
  });

  describe('cancel - Stock Rollback validation (5.4)', () => {
    it('should rollback stock quantities to their origin batches and change order status to cancelado', async () => {
      const orderId = 'order-uuid';
      const mockOrder = {
        id: orderId,
        idShort: 'PED-101',
        clientName: 'Client',
        status: 'pendiente',
        items: [
          {
            id: 'item-1',
            articleId: 'art-1',
            quantity: 5,
            consumptions: [
              {
                id: 'consumption-1',
                quantityConsumed: 5,
                batchItem: {
                  id: 'batch-item-1',
                  batchId: 'batch-1',
                  remainingQuantity: 10,
                },
              },
            ],
          },
        ],
      };

      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(mockOrder),
      };

      mockManager.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);
      mockManager.findOne.mockResolvedValue({
        id: 'batch-1',
        status: 'DEPLETED',
      });

      await service.cancel(orderId);

      // Verify transaction saved the updated batch item quantity: 10 + 5 = 15
      expect(
        mockOrder.items[0].consumptions[0].batchItem.remainingQuantity,
      ).toBe(15);
      expect(mockManager.save).toHaveBeenCalledWith(
        expect.anything(),
        mockOrder.items[0].consumptions[0].batchItem,
      );

      // Verify transaction restored batch status back to PUBLISHED
      expect(mockManager.save).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ status: 'PUBLISHED' }),
      );

      // Verify consumption removal and order cancel status
      expect(mockManager.remove).toHaveBeenCalledWith(
        OrderBatchConsumption,
        mockOrder.items[0].consumptions[0],
      );
      expect(mockOrder.status).toBe('cancelado');
    });

    it('should throw BadRequestException if order is already cancelled', async () => {
      const orderId = 'order-uuid';
      const mockOrder = {
        id: orderId,
        status: 'cancelado',
        items: [],
      };

      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(mockOrder),
      };

      mockManager.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      await expect(service.cancel(orderId)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('registerPayment', () => {
    it('should successfully register a payment and update status to debt or paid', async () => {
      const mockOrder = {
        id: 'order-uuid',
        status: 'pendiente',
        advancePayment: 50,
        total: 100,
        paymentStatus: 'debt',
      };

      mockManager.findOne.mockResolvedValue(mockOrder);
      mockManager.create.mockImplementation((cls, data) => data);
      mockManager.save.mockImplementation((cls, data) => Promise.resolve(data));
      mockManager.find.mockResolvedValue([
        { method: 'efectivo', amount: 50 },
        { method: 'transferencia', amount: 30 },
      ]);

      const result = await service.registerPayment(
        'order-uuid',
        30,
        'transferencia',
      );

      expect(result.advancePayment).toBe(80);
      expect(result.paymentStatus).toBe('debt');
      expect(mockManager.save).toHaveBeenCalledWith(Order, mockOrder);
    });

    it('should set status to paid when total is fully paid', async () => {
      const mockOrder = {
        id: 'order-uuid',
        status: 'pendiente',
        advancePayment: 50,
        total: 100,
        paymentStatus: 'debt',
      };

      mockManager.findOne.mockResolvedValue(mockOrder);
      mockManager.create.mockImplementation((cls, data) => data);
      mockManager.save.mockImplementation((cls, data) => Promise.resolve(data));
      mockManager.find.mockResolvedValue([
        { method: 'efectivo', amount: 50 },
        { method: 'transferencia', amount: 50 },
      ]);

      const result = await service.registerPayment(
        'order-uuid',
        50,
        'transferencia',
      );

      expect(result.advancePayment).toBe(100);
      expect(result.paymentStatus).toBe('paid');
      expect(result.status).toBe('completado');
    });

    it('should throw BadRequestException if new advance exceeds total', async () => {
      const mockOrder = {
        id: 'order-uuid',
        status: 'pendiente',
        advancePayment: 50,
        total: 100,
        paymentStatus: 'debt',
      };

      mockManager.findOne.mockResolvedValue(mockOrder);

      await expect(service.registerPayment('order-uuid', 60)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw UnprocessableEntityException if order is cancelled', async () => {
      const mockOrder = {
        id: 'order-uuid',
        status: 'cancelado',
        advancePayment: 0,
        total: 100,
        paymentStatus: 'debt',
      };

      mockManager.findOne.mockResolvedValue(mockOrder);

      await expect(service.registerPayment('order-uuid', 10)).rejects.toThrow();
    });
  });

  describe('create - Double Deduction Composite Articles', () => {
    it('should double deduct composite article physical stock and component stock fractionally FIFO', async () => {
      const dto = {
        clientName: 'Test Client',
        paymentMethod: 'efectivo' as const,
        total: 100,
        advancePayment: 100,
        items: [
          {
            articleId: 'comp-B',
            quantity: 1,
            unitPrice: 100,
          },
        ],
      };

      const mockUser = { id: 'admin-id', role: 'ADMIN', customRole: null };

      mockManager.findOne = jest.fn().mockImplementation((entityClass) => {
        if (entityClass === User) return Promise.resolve(mockUser);
        return Promise.resolve(null);
      });

      mockArticleService.findOne = jest.fn((id: string) => {
        if (id === 'comp-B') {
          return Promise.resolve({
            id: 'comp-B',
            name: 'Impresión',
            type: 'PRODUCT',
            components: [],
            rawMaterials: [
              {
                rawMaterialId: 'raw-mat-A',
                quantity: 1,
                rawMaterial: {
                  id: 'raw-mat-A',
                  name: 'Papel A4',
                },
              },
            ],
          });
        }
        return Promise.resolve(null);
      });

      const mockBActiveItem = {
        id: 'batch-item-B',
        articleId: 'comp-B',
        remainingQuantity: 5,
        partialUnitsRemaining: 0,
        batch: { id: 'batch-B', createdAt: new Date() },
      };
      const mockAActiveItem = {
        id: 'batch-item-A',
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
        batch: { id: 'batch-A', createdAt: new Date() },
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
          if (lastCallParams.articleId === 'comp-B') {
            return Promise.resolve([mockBActiveItem]);
          } else if (lastCallParams.rawMaterialId === 'raw-mat-A') {
            return Promise.resolve([mockAActiveItem]);
          }
          return Promise.resolve([]);
        }),
      };
      mockManager.createQueryBuilder = jest
        .fn()
        .mockReturnValue(mockQueryBuilder);

      mockManager.count = jest.fn().mockResolvedValue(0);
      mockManager.create = jest.fn().mockImplementation((cls, data) => data);
      mockManager.save = jest
        .fn()
        .mockImplementation((cls, data) => Promise.resolve(data));
      mockManager.findOneOrFail = jest.fn().mockResolvedValue({
        id: 'order-1',
        paymentMethod: 'efectivo',
        advancePayment: 100,
        paymentStatus: 'paid',
        items: [],
      });

      await service.create(dto, 'admin-id');

      // Verify B's stock decreased by 1
      expect(mockBActiveItem.remainingQuantity).toBe(4);
      // Verify A's stock decreased under Open Package logic (remaining 3-1 = 2 closed, 20-1 = 19 sueltas)
      expect(mockAActiveItem.remainingQuantity).toBe(2);
      expect(mockAActiveItem.partialUnitsRemaining).toBe(19);
    });
  });

  describe('create - Custom Date validation (admin-custom-order-date)', () => {
    it('should respect custom createdAt date when user is an admin', async () => {
      const customDateStr = '2026-05-26T15:30:00.000Z';
      const dto = {
        clientName: 'Juan Perez',
        paymentMethod: 'efectivo' as const,
        total: 100,
        advancePayment: 50,
        items: [],
        createdAt: customDateStr,
      };

      const mockUser = {
        id: 'admin-id',
        role: 'ADMIN',
        customRole: null,
      };

      // Mock finding the creator user
      mockManager.findOne.mockImplementation((entityClass, options) => {
        if (entityClass === User) {
          return Promise.resolve(mockUser);
        }
        return Promise.resolve(null);
      });

      // Mock manager.count to return 0 (PED-101)
      mockManager.count = jest.fn().mockResolvedValue(0);

      // Mock manager.create to capture and return the order entity
      mockManager.create = jest
        .fn()
        .mockImplementation((entityClass, orderData) => {
          return orderData;
        });

      mockManager.save = jest
        .fn()
        .mockImplementation((entityClass, data) => Promise.resolve(data));

      mockManager.findOneOrFail.mockResolvedValue({
        id: 'order-1',
        createdAt: new Date(customDateStr),
        items: [],
      });

      const result = await service.create(dto, 'admin-id');

      expect(result.createdAt).toEqual(new Date(customDateStr));
    });

    it('should ignore custom createdAt date when user is a collaborator', async () => {
      const customDateStr = '2026-05-26T15:30:00.000Z';
      const dto = {
        clientName: 'Juan Perez',
        paymentMethod: 'efectivo' as const,
        total: 100,
        advancePayment: 50,
        items: [],
        createdAt: customDateStr,
      };

      const mockUser = {
        id: 'user-id',
        role: 'USER',
        customRole: { name: 'Colaborador' },
      };

      mockManager.findOne.mockImplementation((entityClass, options) => {
        if (entityClass === User) {
          return Promise.resolve(mockUser);
        }
        return Promise.resolve(null);
      });

      mockManager.count = jest.fn().mockResolvedValue(0);
      mockManager.create = jest
        .fn()
        .mockImplementation((entityClass, orderData) => {
          return orderData;
        });
      mockManager.save = jest
        .fn()
        .mockImplementation((entityClass, data) => Promise.resolve(data));

      mockManager.findOneOrFail.mockResolvedValue({
        id: 'order-1',
        createdAt: new Date(),
        items: [],
      });

      const result = await service.create(dto, 'user-id');

      expect(result.createdAt).not.toEqual(new Date(customDateStr));
    });
  });

  describe('create - Multiple Payment Methods', () => {
    it('should successfully create an order with multiple payments', async () => {
      const dto = {
        clientName: 'Juan Perez',
        total: 150,
        items: [],
        payments: [
          { method: 'pago_movil', amount: 100, reference: 'REF123' },
          { method: 'efectivo', amount: 50, reference: null },
        ],
      };

      const mockUser = { id: 'admin-id', role: 'ADMIN', customRole: null };

      mockManager.findOne.mockImplementation((entityClass) => {
        if (entityClass === User) return Promise.resolve(mockUser);
        return Promise.resolve(null);
      });
      mockManager.count = jest.fn().mockResolvedValue(0);
      mockManager.create = jest.fn().mockImplementation((cls, data) => data);
      mockManager.save = jest
        .fn()
        .mockImplementation((cls, data) => Promise.resolve(data));
      mockManager.findOneOrFail.mockResolvedValue({
        id: 'order-1',
        paymentMethod: 'otros',
        advancePayment: 150,
        paymentStatus: 'paid',
        items: [],
      });

      const result = await service.create(dto as any, 'admin-id');

      expect(result.paymentMethod).toBe('otros');
      expect(result.advancePayment).toBe(150);
      expect(result.paymentStatus).toBe('paid');
      expect(mockManager.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          method: 'pago_movil',
          amount: 100,
          reference: 'REF123',
        }),
      );
    });

    it('should fall back to single payment method when payments array is empty', async () => {
      const dto = {
        clientName: 'Juan Perez',
        total: 100,
        advancePayment: 40,
        paymentMethod: 'efectivo' as const,
        items: [],
      };

      const mockUser = { id: 'user-id', role: 'USER', customRole: null };

      mockManager.findOne.mockImplementation((entityClass) => {
        if (entityClass === User) return Promise.resolve(mockUser);
        return Promise.resolve(null);
      });
      mockManager.count = jest.fn().mockResolvedValue(0);
      mockManager.create = jest.fn().mockImplementation((cls, data) => data);
      mockManager.save = jest
        .fn()
        .mockImplementation((cls, data) => Promise.resolve(data));
      mockManager.findOneOrFail.mockResolvedValue({
        id: 'order-1',
        paymentMethod: 'efectivo',
        advancePayment: 40,
        paymentStatus: 'debt',
        items: [],
      });

      const result = await service.create(dto, 'user-id');

      expect(result.paymentMethod).toBe('efectivo');
      expect(result.advancePayment).toBe(40);
      expect(result.paymentStatus).toBe('debt');
    });
  });
});
