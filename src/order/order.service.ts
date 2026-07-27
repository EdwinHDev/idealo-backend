import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { Order } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { OrderBatchConsumption } from './entities/order-batch-consumption.entity';
import { ArticleService } from '../article/article.service';
import { InventoryBatch } from '../inventory/entities/inventory-batch.entity';
import { InventoryBatchItem } from '../inventory/entities/inventory-batch-item.entity';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { Customer } from '../customer/entities/customer.entity';
import { User } from '../user/entities/user.entity';
import { OrderPayment } from './entities/order-payment.entity';

@Injectable()
export class OrderService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,

    @InjectRepository(OrderItem)
    private readonly orderItemRepository: Repository<OrderItem>,

    @InjectRepository(OrderBatchConsumption)
    private readonly consumptionRepository: Repository<OrderBatchConsumption>,

    private readonly articleService: ArticleService,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateOrderDto, userId: string): Promise<Order> {
    return await this.dataSource.transaction(async (manager) => {
      // 1. Generate sequential idShort (e.g. PED-101, PED-102...)
      const count = await manager.count(Order);
      const idShort = `PED-${101 + count}`;

      // Resolve or Register Customer
      let customerId: string | null = null;
      let finalClientCedula: string | null = dto.clientCedula?.trim() || null;
      let finalClientPhone: string | null = dto.phone?.trim() || null;
      const clientNameTrimmed = dto.clientName.trim();

      if (dto.customerId) {
        const customer = await manager.findOneBy(Customer, {
          id: dto.customerId,
        });
        if (!customer) {
          throw new NotFoundException(
            `Cliente con ID ${dto.customerId} no encontrado`,
          );
        }
        customerId = customer.id;
        finalClientCedula = customer.cedula;
        finalClientPhone = customer.phone;
      } else {
        // Attempt to find existing customer by cedula, phone, or fullName
        let existingCustomer: Customer | null = null;

        if (finalClientCedula) {
          existingCustomer = await manager.findOneBy(Customer, {
            cedula: finalClientCedula,
          });
        }

        if (!existingCustomer && finalClientPhone) {
          existingCustomer = await manager.findOneBy(Customer, {
            phone: finalClientPhone,
          });
        }

        if (!existingCustomer && clientNameTrimmed) {
          existingCustomer = await manager
            .createQueryBuilder(Customer, 'customer')
            .where('LOWER(customer.fullName) = LOWER(:name)', { name: clientNameTrimmed })
            .getOne();
        }

        if (existingCustomer) {
          customerId = existingCustomer.id;
          let needsUpdate = false;
          if (!existingCustomer.phone && finalClientPhone) {
            existingCustomer.phone = finalClientPhone;
            needsUpdate = true;
          }
          if (!existingCustomer.cedula && finalClientCedula) {
            existingCustomer.cedula = finalClientCedula;
            needsUpdate = true;
          }
          if (needsUpdate) {
            await manager.save(Customer, existingCustomer);
          }
        } else {
          const customer = manager.create(Customer, {
            fullName: clientNameTrimmed,
            cedula: finalClientCedula,
            phone: finalClientPhone,
          });
          const savedCustomer = await manager.save(Customer, customer);
          customerId = savedCustomer.id;
        }
      }

      // 2. Create order base
      const creator = await manager.findOne(User, {
        where: { id: userId },
        relations: { customRole: true },
      });
      const hasAdminPrivileges =
        creator &&
        (creator.role === 'ADMIN' ||
          creator.customRole?.name === 'Administrador');
      const orderCreatedAt =
        hasAdminPrivileges && dto.createdAt
          ? new Date(dto.createdAt)
          : new Date();

      // Normalize and validate payments
      let orderPayments = dto.payments || [];
      if (orderPayments.length === 0 && dto.paymentMethod) {
        orderPayments = [
          {
            method: dto.paymentMethod,
            amount: dto.advancePayment ?? 0,
            reference: null,
          },
        ];
      }

      const totalAdvance = orderPayments.reduce(
        (sum, p) => sum + Number(p.amount),
        0,
      );
      const paymentStatus: 'paid' | 'debt' =
        totalAdvance >= dto.total ? 'paid' : 'debt';
      const orderStatus: 'pendiente' | 'completado' =
        paymentStatus === 'paid' ? 'completado' : 'pendiente';

      // Decide dominant payment method
      let dominantPaymentMethod = dto.paymentMethod;
      const uniqueMethods = Array.from(
        new Set(orderPayments.map((p) => p.method)),
      );
      if (uniqueMethods.length > 1) {
        dominantPaymentMethod = 'otros';
      } else if (uniqueMethods.length === 1) {
        dominantPaymentMethod = uniqueMethods[0];
      }

      const exchangeRate = dto.exchangeRate || null;
      const totalVES = exchangeRate ? Number((dto.total * exchangeRate).toFixed(2)) : null;

      const order = manager.create(Order, {
        idShort,
        customerId,
        clientCedula: finalClientCedula,
        clientName: dto.clientName.trim(),
        phone: finalClientPhone,
        status: orderStatus,
        paymentMethod: dominantPaymentMethod,
        total: dto.total,
        advancePayment: totalAdvance,
        paymentStatus,
        notes: dto.notes?.trim() || null,
        referenceImageUrl: dto.referenceImageUrl?.trim() || null,
        exchangeRate,
        totalVES,
        createdById: userId,
        createdAt: orderCreatedAt,
      });

      const savedOrder = await manager.save(Order, order);

      // Create individual payments detailed records
      for (const p of orderPayments) {
        const paymentRecord = manager.create(OrderPayment, {
          orderId: savedOrder.id,
          method: p.method,
          amount: p.amount,
          reference: p.reference || null,
          createdAt: orderCreatedAt,
        });
        await manager.save(OrderPayment, paymentRecord);
      }

      // 3. Process items
      for (const itemDto of dto.items) {
        const article = await this.articleService.findOne(itemDto.articleId);

        const orderItem = manager.create(OrderItem, {
          orderId: savedOrder.id,
          articleId: itemDto.articleId,
          quantity: itemDto.quantity,
          unitPrice: itemDto.unitPrice,
          subtotal: itemDto.quantity * itemDto.unitPrice,
        });

        const savedOrderItem = await manager.save(OrderItem, orderItem);

        if (article.type === 'RAW_MATERIAL') {
          const factor =
            article.rawMaterials && article.rawMaterials.length > 0
              ? Number(article.rawMaterials[0].quantity) || 1
              : 1;

          const activePackItems = await manager
            .createQueryBuilder(InventoryBatchItem, 'item')
            .leftJoinAndSelect('item.batch', 'batch')
            .leftJoinAndSelect('item.article', 'art')
            .leftJoinAndSelect('art.rawMaterials', 'arm')
            .where('item.articleId = :articleId', { articleId: article.id })
            .andWhere('batch.status = :status', { status: 'PUBLISHED' })
            .andWhere(
              '(item.remainingQuantity > 0 OR item.partialUnitsRemaining > 0)',
            )
            .orderBy('batch.createdAt', 'ASC')
            .getMany();

          const totalAvailableBase = activePackItems.reduce(
            (sum, item) =>
              sum +
              (Number(item.remainingQuantity ?? 0) * factor +
                Number(item.partialUnitsRemaining ?? 0)),
            0,
          );

          const totalRequiredBaseQty = itemDto.quantity;

          if (totalAvailableBase < totalRequiredBaseQty) {
            throw new BadRequestException(
              `Stock insuficiente de la materia prima "${article.name}". Requerido: ${totalRequiredBaseQty}, Disponible consolidado: ${totalAvailableBase}`,
            );
          }

          let neededBaseQty = totalRequiredBaseQty;

          for (const batchItem of activePackItems) {
            if (neededBaseQty <= 0) break;

            const packs = Number(batchItem.remainingQuantity ?? 0);
            const partial = Number(batchItem.partialUnitsRemaining ?? 0);
            const availableBaseForBatch = packs * factor + partial;

            const consumedBase = Math.min(neededBaseQty, availableBaseForBatch);
            const newTotalBase = availableBaseForBatch - consumedBase;

            batchItem.remainingQuantity = Math.floor(newTotalBase / factor);
            batchItem.partialUnitsRemaining = newTotalBase % factor;

            await manager.save(InventoryBatchItem, batchItem);

            const consumption = manager.create(OrderBatchConsumption, {
              orderItemId: savedOrderItem.id,
              batchItemId: batchItem.id,
              quantityConsumed: consumedBase / factor,
            });
            await manager.save(OrderBatchConsumption, consumption);

            await this.checkBatchDepletion(batchItem.batchId, manager);

            neededBaseQty -= consumedBase;
          }
        }

        if (article.type === 'PRODUCT') {
          // Lógica para artículos físicos (PRODUCT)
          const qb = manager
            .createQueryBuilder(InventoryBatchItem, 'item')
            .leftJoinAndSelect('item.batch', 'batch')
            .where('item.articleId = :articleId', { articleId: article.id })
            .andWhere('batch.status = :status', { status: 'PUBLISHED' })
            .andWhere('item.remainingQuantity > 0');

          const activeItems = await qb
            .orderBy('batch.createdAt', 'ASC')
            .getMany();

          const totalAvailable = activeItems.reduce(
            (sum, item) => sum + Number(item.remainingQuantity ?? 0),
            0,
          );

          if (totalAvailable < itemDto.quantity) {
            throw new BadRequestException(
              `Stock insuficiente para el artículo "${article.name}". Disponible: ${totalAvailable} und, Solicitado: ${itemDto.quantity}`,
            );
          }

          let neededQty = itemDto.quantity;

          for (const batchItem of activeItems) {
            if (neededQty <= 0) break;

            const remaining = batchItem.remainingQuantity ?? 0;
            const consumed = Math.min(neededQty, remaining);

            batchItem.remainingQuantity = remaining - consumed;
            await manager.save(InventoryBatchItem, batchItem);

            const consumption = manager.create(OrderBatchConsumption, {
              orderItemId: savedOrderItem.id,
              batchItemId: batchItem.id,
              quantityConsumed: consumed,
            });
            await manager.save(OrderBatchConsumption, consumption);

            await this.checkBatchDepletion(batchItem.batchId, manager);

            neededQty -= consumed;
          }

          // FIFO cross-deduction for raw materials consumed by this PRODUCT
          if (article.rawMaterials && article.rawMaterials.length > 0) {
            for (const prt of article.rawMaterials) {
              const rawMaterialId = prt.rawMaterialId;
              const quantityPerUnit = Number(prt.quantity);
              const totalRequiredBaseQty = itemDto.quantity * quantityPerUnit;

              // Find active published batches for RAW_MATERIAL articles associated with this rawMaterialId
              const activePackItems = await manager
                .createQueryBuilder(InventoryBatchItem, 'item')
                .leftJoinAndSelect('item.batch', 'batch')
                .leftJoinAndSelect('item.article', 'art')
                .leftJoinAndSelect('art.rawMaterials', 'arm')
                .where('arm.rawMaterialId = :rawMaterialId', { rawMaterialId })
                .andWhere('art.type = :type', { type: 'RAW_MATERIAL' })
                .andWhere('batch.status = :status', { status: 'PUBLISHED' })
                .andWhere(
                  '(item.remainingQuantity > 0 OR item.partialUnitsRemaining > 0)',
                )
                .orderBy('batch.createdAt', 'ASC')
                .getMany();

              const enrichedPackItems = await Promise.all(
                activePackItems.map(async (item) => {
                  const factor =
                    item.article.rawMaterials &&
                    item.article.rawMaterials.length > 0
                      ? Number(item.article.rawMaterials[0].quantity) || 1
                      : 1;
                  return { item, factor };
                }),
              );

              const totalAvailableBase = enrichedPackItems.reduce(
                (sum, ep) =>
                  sum +
                  (Number(ep.item.remainingQuantity ?? 0) * ep.factor +
                    Number(ep.item.partialUnitsRemaining ?? 0)),
                0,
              );

              if (totalAvailableBase < totalRequiredBaseQty) {
                const rawMatName = prt.rawMaterial?.name || 'Materia prima';
                throw new BadRequestException(
                  `Stock insuficiente de la materia prima "${rawMatName}" para el artículo "${article.name}". Requerido: ${totalRequiredBaseQty}, Disponible consolidado: ${totalAvailableBase}`,
                );
              }

              let neededBaseQty = totalRequiredBaseQty;

              for (const { item: batchItem, factor } of enrichedPackItems) {
                if (neededBaseQty <= 0) break;

                let consumedBase = 0;

                // A. Consume from loose/partial units first
                if (batchItem.partialUnitsRemaining > 0) {
                  const consumedFromOpen = Math.min(
                    neededBaseQty,
                    Number(batchItem.partialUnitsRemaining),
                  );
                  batchItem.partialUnitsRemaining =
                    Number(batchItem.partialUnitsRemaining) - consumedFromOpen;
                  neededBaseQty -= consumedFromOpen;
                  consumedBase += consumedFromOpen;
                }

                // B. Consume from closed packages
                while (
                  neededBaseQty > 0 &&
                  Number(batchItem.remainingQuantity ?? 0) > 0
                ) {
                  batchItem.remainingQuantity =
                    Number(batchItem.remainingQuantity ?? 0) - 1;
                  batchItem.partialUnitsRemaining = factor;

                  const consumedFromNew = Math.min(neededBaseQty, factor);
                  batchItem.partialUnitsRemaining -= consumedFromNew;
                  neededBaseQty -= consumedFromNew;
                  consumedBase += consumedFromNew;
                }

                await manager.save(InventoryBatchItem, batchItem);

                const consumedPackages = consumedBase / factor;

                const consumption = manager.create(OrderBatchConsumption, {
                  orderItemId: savedOrderItem.id,
                  batchItemId: batchItem.id,
                  quantityConsumed: consumedPackages,
                });
                await manager.save(OrderBatchConsumption, consumption);

                await this.checkBatchDepletion(batchItem.batchId, manager);
              }
            }
          }

          // Deduct other article components (PRODUCT)
          if (article.components && article.components.length > 0) {
            for (const comp of article.components) {
              const requiredCompQty = itemDto.quantity * comp.quantity;

              const compArticle = await this.articleService.findOne(
                comp.componentId,
              );

              const compActiveItems = await manager
                .createQueryBuilder(InventoryBatchItem, 'item')
                .leftJoinAndSelect('item.batch', 'batch')
                .where('item.articleId = :articleId', {
                  articleId: comp.componentId,
                })
                .andWhere('batch.status = :status', { status: 'PUBLISHED' })
                .andWhere('item.remainingQuantity > 0')
                .orderBy('batch.createdAt', 'ASC')
                .getMany();

              const compTotalAvailable = compActiveItems.reduce(
                (sum, item) => sum + Number(item.remainingQuantity ?? 0),
                0,
              );

              if (compTotalAvailable < requiredCompQty) {
                throw new BadRequestException(
                  `Stock insuficiente del componente "${compArticle.name}" para realizar la venta de "${article.name}". Requerido: ${requiredCompQty} und, Disponible: ${compTotalAvailable} und`,
                );
              }

              let neededCompQty = requiredCompQty;
              for (const compBatchItem of compActiveItems) {
                if (neededCompQty <= 0) break;

                const remaining = compBatchItem.remainingQuantity ?? 0;
                const consumed = Math.min(neededCompQty, remaining);

                compBatchItem.remainingQuantity = remaining - consumed;
                await manager.save(InventoryBatchItem, compBatchItem);

                const compConsumption = manager.create(OrderBatchConsumption, {
                  orderItemId: savedOrderItem.id,
                  batchItemId: compBatchItem.id,
                  quantityConsumed: consumed,
                });
                await manager.save(OrderBatchConsumption, compConsumption);

                await this.checkBatchDepletion(compBatchItem.batchId, manager);

                neededCompQty -= consumed;
              }
            }
          }
        }
      }

      return await manager.findOneOrFail(Order, {
        where: { id: savedOrder.id },
        relations: { items: { article: true } },
      });
    });
  }

  async findAll(query?: {
    status?: 'pendiente' | 'completado' | 'cancelado';
    paymentStatus?: 'paid' | 'debt';
    searchTerm?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }): Promise<Order[] | { data: Order[]; meta: { total: number; page: number; limit: number; totalPages: number } }> {
    const isPaginated = query?.page !== undefined && query?.limit !== undefined;

    const qb = this.orderRepository
      .createQueryBuilder('order')
      .leftJoinAndSelect('order.createdBy', 'createdBy')
      .leftJoinAndSelect('order.items', 'items')
      .leftJoinAndSelect('items.article', 'article')
      .leftJoinAndSelect('article.rawMaterials', 'rawMaterials')
      .leftJoinAndSelect('rawMaterials.rawMaterial', 'rawMaterial')
      .leftJoinAndSelect('order.payments', 'payments')
      .orderBy('order.createdAt', 'DESC');


    if (query?.status) {
      qb.andWhere('order.status = :status', { status: query.status });
    }

    if (query?.paymentStatus) {
      qb.andWhere('order.paymentStatus = :paymentStatus', {
        paymentStatus: query.paymentStatus,
      });
    }

    if (query?.startDate) {
      const start = new Date(query.startDate);
      start.setHours(0, 0, 0, 0);
      qb.andWhere('order.createdAt >= :startDate', { startDate: start });
    }

    if (query?.endDate) {
      const end = new Date(query.endDate);
      end.setHours(23, 59, 59, 999);
      qb.andWhere('order.createdAt <= :endDate', { endDate: end });
    }

    // Support both searchTerm (legacy) and search (new alias)
    const searchValue = query?.searchTerm || query?.search;
    if (searchValue) {
      qb.andWhere(
        '(order.clientName ILIKE :search OR order.idShort ILIKE :search OR order.clientCedula ILIKE :search OR order.phone ILIKE :search)',
        { search: `%${searchValue}%` },
      );
    }

    if (isPaginated) {
      const page = query!.page!;
      const limit = Math.min(query!.limit!, 200);
      qb.skip((page - 1) * limit).take(limit);
      const [data, total] = await qb.getManyAndCount();
      return {
        data,
        meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      };
    }

    return await qb.getMany();
  }

  async findOne(id: string): Promise<Order> {
    const order = await this.orderRepository
      .createQueryBuilder('order')
      .leftJoinAndSelect('order.createdBy', 'createdBy')
      .leftJoinAndSelect('order.items', 'items')
      .leftJoinAndSelect('items.article', 'article')
      .leftJoinAndSelect('items.consumptions', 'consumptions')
      .leftJoinAndSelect('consumptions.batchItem', 'batchItem')
      .leftJoinAndSelect('batchItem.batch', 'batch')
      .leftJoinAndSelect('order.payments', 'payments')
      .where('order.id = :id', { id })
      .getOne();

    if (!order) {
      throw new NotFoundException(`Pedido con ID ${id} no encontrado`);
    }

    return order;
  }

  async complete(id: string): Promise<Order> {
    const order = await this.findOne(id);
    if (order.status !== 'pendiente') {
      throw new BadRequestException(
        `Solo se pueden completar pedidos en estado PENDIENTE. Estado actual: ${order.status}`,
      );
    }
    if (Number(order.advancePayment) < Number(order.total)) {
      throw new BadRequestException(
        `El pedido no está totalmente pagado. Registre los abonos necesarios para cubrir la deuda restante de $${(Number(order.total) - Number(order.advancePayment)).toFixed(2)} antes de completar la venta.`,
      );
    }
    order.status = 'completado';
    order.paymentStatus = 'paid';
    order.updatedAt = new Date();
    return await this.orderRepository.save(order);
  }

  async registerPayment(
    id: string,
    amount: number,
    method:
      | 'efectivo'
      | 'transferencia'
      | 'pago_movil'
      | 'divisa'
      | 'otros' = 'otros',
    reference: string | null = null,
  ): Promise<Order> {
    return await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id },
        relations: { payments: true },
      });

      if (!order) {
        throw new NotFoundException(`Pedido con ID ${id} no encontrado`);
      }

      if (order.status === 'cancelado') {
        throw new UnprocessableEntityException(
          'No se puede registrar un pago en un pedido cancelado.',
        );
      }

      const newAdvance = Number(order.advancePayment) + amount;
      if (newAdvance > Number(order.total)) {
        throw new BadRequestException(
          `El monto abonado ($${newAdvance.toFixed(2)}) supera el total del pedido ($${Number(order.total).toFixed(2)}).`,
        );
      }

      // Create new payment record
      const paymentRecord = manager.create(OrderPayment, {
        orderId: order.id,
        method: method || 'otros',
        amount,
        reference: reference || null,
      });
      await manager.save(OrderPayment, paymentRecord);

      // Recalculate aggregates
      order.advancePayment = newAdvance;
      const isPaid = (newAdvance + 0.009) >= Number(order.total);
      order.paymentStatus = isPaid ? 'paid' : 'debt';
      if (isPaid) {
        order.status = 'completado';
      }
      order.updatedAt = new Date();

      // Recalculate dominant payment method
      const allPayments = await manager.find(OrderPayment, {
        where: { orderId: order.id },
      });
      const uniqueMethods = Array.from(
        new Set(allPayments.map((p) => p.method)),
      );
      if (uniqueMethods.length > 1) {
        order.paymentMethod = 'otros';
      } else if (uniqueMethods.length === 1) {
        order.paymentMethod = uniqueMethods[0];
      }

      return await manager.save(Order, order);
    });
  }

  async update(id: string, dto: UpdateOrderDto): Promise<Order> {
    return await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id },
        relations: { payments: true, items: { article: true } },
      });

      if (!order) {
        throw new NotFoundException(`Pedido con ID ${id} no encontrado`);
      }

      if (order.status === 'cancelado') {
        throw new BadRequestException(
          'No se puede editar un pedido cancelado.',
        );
      }

      if (dto.clientName !== undefined) {
        order.clientName = dto.clientName ? dto.clientName.trim() : order.clientName;
      }
      if (dto.clientCedula !== undefined) {
        order.clientCedula = dto.clientCedula ? dto.clientCedula.trim() : null;
      }
      if (dto.phone !== undefined) {
        order.phone = dto.phone ? dto.phone.trim() : null;
      }
      if (dto.notes !== undefined) {
        order.notes = dto.notes ? dto.notes.trim() : null;
      }

      if (dto.exchangeRate !== undefined) {
        order.exchangeRate = dto.exchangeRate || null;
      }

      if (order.exchangeRate) {
        order.totalVES = Number((order.total * order.exchangeRate).toFixed(2));
      } else {
        order.totalVES = null;
      }

      if (dto.payments !== undefined) {
        await manager.delete(OrderPayment, { orderId: order.id });

        const totalPaymentsAmount = dto.payments.reduce(
          (sum, p) => sum + Number(p.amount),
          0,
        );

        if (totalPaymentsAmount > Number(order.total)) {
          throw new BadRequestException(
            `El monto total abonado ($${totalPaymentsAmount.toFixed(
              2,
            )}) supera el total del pedido ($${Number(order.total).toFixed(2)}).`,
          );
        }

        for (const p of dto.payments) {
          const paymentRecord = manager.create(OrderPayment, {
            orderId: order.id,
            method: p.method,
            amount: p.amount,
            reference: p.reference || null,
            createdAt: order.createdAt,
          });
          await manager.save(OrderPayment, paymentRecord);
        }

        order.advancePayment = totalPaymentsAmount;
        const isPaid = totalPaymentsAmount >= Number(order.total);
        order.paymentStatus = isPaid ? 'paid' : 'debt';
        order.status = isPaid ? 'completado' : 'pendiente';

        const uniqueMethods = Array.from(
          new Set(dto.payments.map((p) => p.method)),
        );
        if (uniqueMethods.length > 1) {
          order.paymentMethod = 'otros';
        } else if (uniqueMethods.length === 1) {
          order.paymentMethod = uniqueMethods[0];
        } else {
          order.paymentMethod = 'otros';
        }
      }

      order.updatedAt = new Date();
      await manager.save(Order, order);

      return await manager.findOneOrFail(Order, {
        where: { id: order.id },
        relations: { payments: true, items: { article: true } },
      });
    });
  }

  async cancel(id: string): Promise<Order> {
    return await this.dataSource.transaction(async (manager) => {
      // Find order inside transaction
      const order = await manager
        .createQueryBuilder(Order, 'order')
        .leftJoinAndSelect('order.items', 'items')
        .leftJoinAndSelect('items.consumptions', 'consumptions')
        .leftJoinAndSelect('consumptions.batchItem', 'batchItem')
        .where('order.id = :id', { id })
        .getOne();

      if (!order) {
        throw new NotFoundException(`Pedido con ID ${id} no encontrado`);
      }

      if (order.status === 'cancelado') {
        throw new BadRequestException('El pedido ya se encuentra cancelado.');
      }

      // Restore stock for physical items
      for (const item of order.items) {
        for (const consumption of item.consumptions) {
          const batchItem = consumption.batchItem;

          let article: any = null;
          try {
            article = await this.articleService.findOne(batchItem.articleId);
          } catch (err) {
            // ignore
          }
          const factor =
            article?.rawMaterials && article.rawMaterials.length > 0
              ? Number(article.rawMaterials[0].quantity)
              : 1;

          if (factor > 1) {
            const restoredUnits = Number(consumption.quantityConsumed) * factor;
            batchItem.partialUnitsRemaining =
              Number(batchItem.partialUnitsRemaining ?? 0) + restoredUnits;
            if (batchItem.partialUnitsRemaining >= factor) {
              const closedPacks = Math.floor(
                batchItem.partialUnitsRemaining / factor,
              );
              batchItem.remainingQuantity =
                Number(batchItem.remainingQuantity ?? 0) + closedPacks;
              batchItem.partialUnitsRemaining %= factor;
            }
          } else {
            batchItem.remainingQuantity =
              Number(batchItem.remainingQuantity ?? 0) +
              Number(consumption.quantityConsumed);
          }

          await manager.save(InventoryBatchItem, batchItem);

          // Restore batch status back to PUBLISHED if it was DEPLETED
          const batch = await manager.findOne(InventoryBatch, {
            where: { id: batchItem.batchId },
          });
          if (batch && batch.status === 'DEPLETED') {
            batch.status = 'PUBLISHED';
            await manager.save(InventoryBatch, batch);
          }

          // Delete the consumption record
          await manager.remove(OrderBatchConsumption, consumption);
        }
      }

      order.status = 'cancelado';
      order.updatedAt = new Date();
      return await manager.save(Order, order);
    });
  }

  private async checkBatchDepletion(
    batchId: string,
    manager: EntityManager,
  ): Promise<void> {
    const batch = await manager.findOne(InventoryBatch, {
      where: { id: batchId },
    });
    if (batch && batch.type === 'PHYSICAL') {
      const items = await manager.find(InventoryBatchItem, {
        where: { batchId },
      });
      const totalRemaining = items.reduce(
        (sum, item) =>
          sum +
          Number(item.remainingQuantity ?? 0) +
          Number(item.partialUnitsRemaining ?? 0),
        0,
      );
      if (totalRemaining === 0) {
        batch.status = 'DEPLETED';
        await manager.save(InventoryBatch, batch);
      }
    }
  }
}
