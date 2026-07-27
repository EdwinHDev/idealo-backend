/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { InventoryBatch } from './entities/inventory-batch.entity';
import { InventoryBatchItem } from './entities/inventory-batch-item.entity';
import { OrderBatchConsumption } from '../order/entities/order-batch-consumption.entity';
import { InternalConsumptionItem } from '../internal-consumption/entities/internal-consumption-item.entity';
import { ArticleService } from '../article/article.service';
import { CreateInventoryBatchDto } from './dto/create-inventory-batch.dto';
import { Article } from '../article/entities/article.entity';

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(InventoryBatch)
    private readonly batchRepository: Repository<InventoryBatch>,

    @InjectRepository(InventoryBatchItem)
    private readonly itemRepository: Repository<InventoryBatchItem>,

    @InjectRepository(OrderBatchConsumption)
    private readonly orderConsumptionRepository: Repository<OrderBatchConsumption>,

    @InjectRepository(InternalConsumptionItem)
    private readonly internalConsumptionItemRepository: Repository<InternalConsumptionItem>,

    private readonly articleService: ArticleService,
    private readonly dataSource: DataSource,
  ) {}

  async createBatch(
    dto: CreateInventoryBatchDto,
    userId: string,
  ): Promise<InventoryBatch> {
    // Validate that items are not empty
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException(
        'El lote debe contener al menos un artículo.',
      );
    }

    return await this.dataSource.transaction(async (manager) => {
      const uniqueArticleIds = new Set<string>();

      // Create the batch base
      const batch = manager.create(InventoryBatch, {
        name: dto.name.trim(),
        type: dto.type,
        status: dto.status || 'DRAFT',
        createdById: userId,
      });

      const savedBatch = await manager.save(InventoryBatch, batch);

      for (const itemDto of dto.items) {
        // Prevent duplicates in the same batch
        if (uniqueArticleIds.has(itemDto.articleId)) {
          throw new BadRequestException(
            `El artículo con ID ${itemDto.articleId} está duplicado en la petición del lote.`,
          );
        }
        uniqueArticleIds.add(itemDto.articleId);

        // Fetch article definition from database
        let article;
        try {
          article = await this.articleService.findOne(itemDto.articleId);
        } catch (err) {
          throw new BadRequestException(
            `El artículo con ID ${itemDto.articleId} no es un artículo válido del catálogo comercial o corresponde a una materia prima.`,
          );
        }

        // Pre-validate ingredients for compound articles
        const qty = itemDto.initialQuantity ?? 0;
        if (
          article.type === 'PRODUCT' &&
          article.rawMaterials &&
          article.rawMaterials.length > 0
        ) {
          for (const rm of article.rawMaterials) {
            const requiredQty = qty * Number(rm.quantity);
            const availableStock = await this.getRawMaterialAvailableStock(
              rm.rawMaterialId,
              manager,
            );
            if (availableStock < requiredQty) {
              const rawMatName = rm.rawMaterial?.name || 'materia prima';
              throw new BadRequestException(
                `Stock insuficiente de la materia prima "${rawMatName}" para registrar este lote de "${article.name}". Requerido: ${requiredQty}, Disponible en inventario: ${availableStock}`,
              );
            }
          }
        }

        if (article.components && article.components.length > 0) {
          for (const comp of article.components) {
            const requiredQty = qty * comp.quantity;
            const availableStock = await this.getComponentAvailableStock(
              comp.componentId,
              manager,
            );
            if (availableStock < requiredQty) {
              const compName = comp.component?.name || 'componente';
              throw new BadRequestException(
                `Stock insuficiente del ingrediente "${compName}" para registrar este lote de "${article.name}". Requerido: ${requiredQty}, Disponible en inventario: ${availableStock}`,
              );
            }
          }
        }

        // Validation of type match
        if (dto.type === 'PHYSICAL') {
          if (article.type !== 'PRODUCT' && article.type !== 'RAW_MATERIAL') {
            throw new BadRequestException(
              `El artículo "${article.name}" no es físico y no puede agregarse a un lote FÍSICO.`,
            );
          }
          if (
            itemDto.initialQuantity === undefined ||
            itemDto.initialQuantity <= 0
          ) {
            throw new BadRequestException(
              `El artículo "${article.name}" en lote FÍSICO debe tener una cantidad inicial mayor a cero.`,
            );
          }
        } else if (dto.type === 'SERVICE') {
          if (article.type !== 'PRODUCT' && article.type !== 'SERVICE') {
            throw new BadRequestException('Tipo de artículo inválido.');
          }
          if (article.type === 'PRODUCT') {
            throw new BadRequestException(
              `El artículo "${article.name}" es de tipo PRODUCTO y no puede agregarse a un lote de SERVICIOS.`,
            );
          }
          // Service quantities are always null/infinity
          itemDto.initialQuantity = undefined;
        }

        const batchItem = manager.create(InventoryBatchItem, {
          batchId: savedBatch.id,
          articleId: itemDto.articleId,
          initialQuantity: itemDto.initialQuantity ?? null,
          remainingQuantity: itemDto.initialQuantity ?? null,
          costPrice: itemDto.costPrice,
          sellingPrice: itemDto.sellingPrice,
        });

        await manager.save(InventoryBatchItem, batchItem);
      }

      if (savedBatch.status === 'PUBLISHED') {
        await this.validateComponentsStockForBatch(savedBatch.id, manager);
      }

      return await this.findOneBatch(savedBatch.id, manager);
    });
  }

  async updateBatch(
    id: string,
    dto: CreateInventoryBatchDto,
  ): Promise<InventoryBatch> {
    return await this.dataSource.transaction(async (manager) => {
      const batch = await manager.findOne(InventoryBatch, {
        where: { id },
        relations: { items: { article: true } },
      });
      if (!batch) {
        throw new NotFoundException(
          `Lote de inventario con ID ${id} no encontrado`,
        );
      }

      // 1. Check if any items have been sold or consumed
      if (batch.type === 'PHYSICAL') {
        for (const item of batch.items) {
          if (item.remainingQuantity !== item.initialQuantity) {
            throw new BadRequestException(
              `No se puede editar el lote "${batch.name}" porque parte de sus existencias ya han sido vendidas o consumidas.`,
            );
          }
        }
      }

      // 2. Validate that type is not changing to avoid database mapping confusion
      if (dto.type !== batch.type) {
        throw new BadRequestException(
          'El tipo de lote no puede ser modificado.',
        );
      }

      // Validate that items are not empty
      if (!dto.items || dto.items.length === 0) {
        throw new BadRequestException(
          'El lote debe contener al menos un artículo.',
        );
      }

      // 3. Update batch name and other fields
      batch.name = dto.name.trim();
      if (dto.status) {
        batch.status = dto.status;
      }
      batch.updatedAt = new Date();
      await manager.save(InventoryBatch, batch);

      // 4. Clear existing items
      await manager.delete(InventoryBatchItem, { batchId: batch.id });

      // 5. Create new items
      const uniqueArticleIds = new Set<string>();
      for (const itemDto of dto.items) {
        if (uniqueArticleIds.has(itemDto.articleId)) {
          throw new BadRequestException(
            `El artículo con ID ${itemDto.articleId} está duplicado en la petición del lote.`,
          );
        }
        uniqueArticleIds.add(itemDto.articleId);

        let article;
        try {
          article = await this.articleService.findOne(itemDto.articleId);
        } catch (err) {
          throw new BadRequestException(
            `El artículo con ID ${itemDto.articleId} no es un artículo válido del catálogo comercial o corresponde a una materia prima.`,
          );
        }

        // Pre-validate ingredients for compound articles
        const qty = itemDto.initialQuantity ?? 0;
        if (
          article.type === 'PRODUCT' &&
          article.rawMaterials &&
          article.rawMaterials.length > 0
        ) {
          for (const rm of article.rawMaterials) {
            const requiredQty = qty * Number(rm.quantity);
            const availableStock = await this.getRawMaterialAvailableStock(
              rm.rawMaterialId,
              manager,
            );
            if (availableStock < requiredQty) {
              const rawMatName = rm.rawMaterial?.name || 'materia prima';
              throw new BadRequestException(
                `Stock insuficiente de la materia prima "${rawMatName}" para registrar este lote de "${article.name}". Requerido: ${requiredQty}, Disponible en inventario: ${availableStock}`,
              );
            }
          }
        }

        if (article.components && article.components.length > 0) {
          for (const comp of article.components) {
            const requiredQty = qty * comp.quantity;
            const availableStock = await this.getComponentAvailableStock(
              comp.componentId,
              manager,
            );
            if (availableStock < requiredQty) {
              const compName = comp.component?.name || 'componente';
              throw new BadRequestException(
                `Stock insuficiente del ingrediente "${compName}" para registrar este lote de "${article.name}". Requerido: ${requiredQty}, Disponible en inventario: ${availableStock}`,
              );
            }
          }
        }

        if (batch.type === 'PHYSICAL') {
          if (article.type !== 'PRODUCT' && article.type !== 'RAW_MATERIAL') {
            throw new BadRequestException(
              `El artículo "${article.name}" no es físico y no puede agregarse a un lote FÍSICO.`,
            );
          }
          if (
            itemDto.initialQuantity === undefined ||
            itemDto.initialQuantity <= 0
          ) {
            throw new BadRequestException(
              `El artículo "${article.name}" en lote FÍSICO debe tener una cantidad inicial mayor a cero.`,
            );
          }
        } else if (batch.type === 'SERVICE') {
          if (article.type !== 'PRODUCT' && article.type !== 'SERVICE') {
            throw new BadRequestException('Tipo de artículo inválido.');
          }
          if (article.type === 'PRODUCT') {
            throw new BadRequestException(
              `El artículo "${article.name}" es de tipo PRODUCTO y no puede agregarse a un lote de SERVICIOS.`,
            );
          }
          itemDto.initialQuantity = undefined;
        }

        const batchItem = manager.create(InventoryBatchItem, {
          batchId: batch.id,
          articleId: itemDto.articleId,
          initialQuantity: itemDto.initialQuantity ?? null,
          remainingQuantity: itemDto.initialQuantity ?? null,
          costPrice: itemDto.costPrice,
          sellingPrice: itemDto.sellingPrice,
        });

        await manager.save(InventoryBatchItem, batchItem);
      }

      // Reload batch with newly created relations
      return await manager.findOneOrFail(InventoryBatch, {
        where: { id: batch.id },
        relations: {
          items: { article: { rawMaterials: true } },
          createdBy: true,
        },
      });
    });
  }

  async findAllBatches(query?: {
    type?: 'PHYSICAL' | 'SERVICE';
    status?: 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'DEPLETED' | 'ARCHIVED';
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<InventoryBatch[] | { data: InventoryBatch[]; meta: { total: number; page: number; limit: number; totalPages: number } }> {
    const isPaginated = query?.page !== undefined && query?.limit !== undefined;

    const qb = this.batchRepository
      .createQueryBuilder('batch')
      .leftJoinAndSelect('batch.createdBy', 'createdBy')
      .leftJoinAndSelect('batch.items', 'items')
      .leftJoinAndSelect('items.article', 'article')
      .leftJoinAndSelect('article.rawMaterials', 'rawMaterials')
      .leftJoinAndSelect('rawMaterials.rawMaterial', 'rawMaterial')
      .orderBy('batch.createdAt', 'DESC');

    if (query?.type) {
      qb.andWhere('batch.type = :type', { type: query.type });
    }

    if (query?.status) {
      qb.andWhere('batch.status = :status', { status: query.status });
    }

    if (query?.search) {
      qb.andWhere('batch.name ILIKE :search', { search: `%${query.search}%` });
    }

    if (isPaginated) {
      const page = query!.page!;
      const limit = Math.min(query!.limit!, 200);
      qb.skip((page - 1) * limit).take(limit);
      const [batches, total] = await qb.getManyAndCount();
      const allItems = batches.flatMap((b) => b.items);
      await this.enrichBatchItems(allItems);
      return {
        data: batches,
        meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      };
    }

    const batches = await qb.getMany();

    // Enrich all batch items with sold/consumed quantities
    const allItems = batches.flatMap((b) => b.items);
    await this.enrichBatchItems(allItems);

    return batches;
  }

  /**
   * Enriches a flat list of InventoryBatchItem instances with:
   * - soldQuantity: units consumed via orders (order_batch_consumptions)
   * - internalConsumptionQuantity: units consumed internally (internal_consumption_items)
   * Both are calculated from real DB aggregations by batchItemId.
   */
  private async enrichBatchItems(items: InventoryBatchItem[]): Promise<void> {
    if (items.length === 0) return;

    const ids = items.map((i) => i.id);

    // Build a map of batchItemId -> totalSoldQuantity from order_batch_consumptions
    const soldMap = new Map<string, number>();
    // Build a map of batchItemId -> totalInternalConsumptionQuantity from internal_consumption_items
    const consumedMap = new Map<string, number>();
    // Build a map of batchItemId -> actualRealizedRevenue
    const revenueMap = new Map<string, number>();

    const soldRows = await this.orderConsumptionRepository
      .createQueryBuilder('obc')
      .select('obc.batchItemId', 'batchItemId')
      .addSelect('SUM(obc.quantityConsumed)', 'totalSold')
      .where('obc.batchItemId IN (:...ids)', { ids })
      .groupBy('obc.batchItemId')
      .getRawMany();

    for (const row of soldRows) {
      soldMap.set(row.batchItemId, Number(row.totalSold));
    }

    const consumedRows = await this.internalConsumptionItemRepository
      .createQueryBuilder('ici')
      .select('ici.batchItemId', 'batchItemId')
      .addSelect('SUM(ici.quantity)', 'totalConsumed')
      .where('ici.batchItemId IN (:...ids)', { ids })
      .groupBy('ici.batchItemId')
      .getRawMany();

    for (const row of consumedRows) {
      consumedMap.set(row.batchItemId, Number(row.totalConsumed));
    }

    // Fetch consumptions with their order items and recipes to calculate actual realized revenue
    const consumptions = await this.orderConsumptionRepository
      .createQueryBuilder('obc')
      .leftJoinAndSelect('obc.orderItem', 'orderItem')
      .leftJoinAndSelect('orderItem.article', 'article')
      .leftJoinAndSelect('article.rawMaterials', 'rawMaterials')
      .where('obc.batchItemId IN (:...ids)', { ids })
      .getMany();

    for (const obc of consumptions) {
      const article = obc.orderItem?.article;
      const factor =
        article?.rawMaterials && article.rawMaterials.length > 0
          ? Number(article.rawMaterials[0].quantity)
          : 1;

      const currentRevenue = revenueMap.get(obc.batchItemId) || 0;
      const consumptionRevenue =
        Number(obc.quantityConsumed) * factor * Number(obc.orderItem.unitPrice);
      revenueMap.set(obc.batchItemId, currentRevenue + consumptionRevenue);
    }

    // Mutate each item in place
    for (const item of items) {
      item.soldQuantity = soldMap.get(item.id) ?? 0;
      item.internalConsumptionQuantity = consumedMap.get(item.id) ?? 0;
      item.realizedRevenue =
        Math.round((revenueMap.get(item.id) ?? 0) * 100) / 100;
    }
  }

  private async validateComponentsStockForBatch(
    batchId: string,
    manager: EntityManager,
  ): Promise<void> {
    const batch = await manager.findOne(InventoryBatch, {
      where: { id: batchId },
      relations: {
        items: {
          article: {
            components: { component: true },
            rawMaterials: { rawMaterial: true },
          },
        },
      },
    });
    if (!batch || batch.type !== 'PHYSICAL') return;

    for (const item of batch.items) {
      const article = item.article;
      const qty = item.initialQuantity ?? 0;

      // 1. Validate raw materials
      if (
        article.type === 'PRODUCT' &&
        article.rawMaterials &&
        article.rawMaterials.length > 0
      ) {
        for (const rm of article.rawMaterials) {
          const requiredQty = qty * Number(rm.quantity);
          const availableStock = await this.getRawMaterialAvailableStock(
            rm.rawMaterialId,
            manager,
          );
          if (availableStock < requiredQty) {
            throw new BadRequestException(
              `Stock insuficiente de la materia prima "${rm.rawMaterial?.name || 'materia prima'}" para registrar este lote de "${article.name}". Requerido: ${requiredQty}, Disponible en inventario: ${availableStock}`,
            );
          }
        }
      }

      // 2. Validate component products
      if (article.components && article.components.length > 0) {
        for (const comp of article.components) {
          const requiredCompQty = qty * Number(comp.quantity);
          const compAvailable = await this.getComponentAvailableStock(
            comp.componentId,
            manager,
          );

          if (compAvailable < requiredCompQty) {
            throw new BadRequestException(
              `Stock insuficiente del ingrediente "${comp.component?.name || 'componente'}" para registrar este lote de "${article.name}". Requerido: ${requiredCompQty}, Disponible en inventario: ${compAvailable}`,
            );
          }
        }
      }
    }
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

  async findOneBatch(
    id: string,
    manager?: EntityManager,
  ): Promise<InventoryBatch> {
    const qb = manager
      ? manager.createQueryBuilder(InventoryBatch, 'batch')
      : this.batchRepository.createQueryBuilder('batch');
    const batch = await qb
      .leftJoinAndSelect('batch.createdBy', 'createdBy')
      .leftJoinAndSelect('batch.items', 'items')
      .leftJoinAndSelect('items.article', 'article')
      .leftJoinAndSelect('article.rawMaterials', 'rawMaterials')
      .leftJoinAndSelect('rawMaterials.rawMaterial', 'rawMaterial')
      .where('batch.id = :id', { id })
      .getOne();

    if (!batch) {
      throw new NotFoundException(
        `Lote de inventario con ID ${id} no encontrado`,
      );
    }

    // Enrich items with soldQuantity and internalConsumptionQuantity
    await this.enrichBatchItems(batch.items);

    return batch;
  }

  async publishBatch(id: string): Promise<InventoryBatch> {
    return await this.dataSource.transaction(async (manager) => {
      const batch = await manager.findOne(InventoryBatch, {
        where: { id },
        relations: { items: true },
      });
      if (!batch) {
        throw new NotFoundException(
          `Lote de inventario con ID ${id} no encontrado`,
        );
      }
      if (batch.status !== 'DRAFT') {
        throw new BadRequestException(
          'Solo se pueden publicar lotes en estado BORRADOR.',
        );
      }

      batch.status = 'PUBLISHED';
      batch.updatedAt = new Date();
      await manager.save(InventoryBatch, batch);

      await this.validateComponentsStockForBatch(batch.id, manager);

      return await this.findOneBatch(batch.id, manager);
    });
  }

  async updateStatus(
    id: string,
    status: 'PUBLISHED' | 'PAUSED',
  ): Promise<InventoryBatch> {
    const batch = await this.findOneBatch(id);
    if (status !== 'PUBLISHED' && status !== 'PAUSED') {
      throw new BadRequestException(
        'Estado inválido. Solo se permite PUBLICADO (PUBLISHED) o PAUSADO (PAUSED).',
      );
    }
    if (batch.status === 'DRAFT' && status === 'PAUSED') {
      throw new BadRequestException('No se puede pausar un lote en borrador.');
    }
    if (batch.status === 'DEPLETED') {
      throw new BadRequestException(
        'No se puede cambiar el estado de un lote agotado.',
      );
    }
    batch.status = status;
    batch.updatedAt = new Date();
    return await this.batchRepository.save(batch);
  }

  async revertBatch(id: string): Promise<{ success: boolean }> {
    return await this.dataSource.transaction(async (manager) => {
      const batch = await manager.findOne(InventoryBatch, {
        where: { id },
        relations: { items: true },
      });
      if (!batch) {
        throw new NotFoundException(
          `Lote de inventario con ID ${id} no encontrado`,
        );
      }

      // Validate if any stock was already sold/consumed
      if (batch.type === 'PHYSICAL') {
        for (const item of batch.items) {
          const enrichedList = [item];
          await this.enrichBatchItems(enrichedList);
          if (
            (item.soldQuantity ?? 0) > 0 ||
            (item.internalConsumptionQuantity ?? 0) > 0
          ) {
            throw new BadRequestException(
              `No se puede revertir el lote "${batch.name}" porque parte de sus existencias ya han sido vendidas o consumidas.`,
            );
          }
        }
      }

      // No components restoration needed as they are not deducted on batch publish

      // Delete the batch and cascading elements (items)
      await manager.remove(InventoryBatch, batch);
      return { success: true };
    });
  }

  async getCurrentSellingPrice(articleId: string): Promise<number> {
    const article = await this.articleService.findOne(articleId);

    const qb = this.itemRepository
      .createQueryBuilder('item')
      .leftJoin('item.batch', 'batch')
      .select('MAX(item.sellingPrice)', 'maxPrice')
      .where('item.articleId = :articleId', { articleId })
      .andWhere('batch.status = :status', { status: 'PUBLISHED' });

    if (article.type === 'PRODUCT') {
      qb.andWhere('item.remainingQuantity > 0');
    }

    const result = await qb.getRawOne();
    return result?.maxPrice ? Number(result.maxPrice) : 0;
  }

  async getArticleStock(articleId: string): Promise<number> {
    const article = await this.articleService.findOne(articleId);
    if (article.type === 'SERVICE') {
      return 999999; // Represents infinity/unlimited
    }
    const result = await this.itemRepository
      .createQueryBuilder('item')
      .leftJoin('item.batch', 'batch')
      .select('SUM(item.remainingQuantity)', 'totalStock')
      .where('item.articleId = :articleId', { articleId })
      .andWhere('batch.status = :status', { status: 'PUBLISHED' })
      .getRawOne();

    return result?.totalStock ? Number(result.totalStock) : 0;
  }

  async getComponentAvailableStock(
    articleId: string,
    manager?: EntityManager,
  ): Promise<number> {
    const article = await this.articleService.findOne(articleId);
    if (article.type === 'SERVICE') {
      return 999999; // Represents infinity/unlimited
    }
    const qb = manager
      ? manager.createQueryBuilder(InventoryBatchItem, 'item')
      : this.itemRepository.createQueryBuilder('item');

    const result = await qb
      .leftJoin('item.batch', 'batch')
      .select('SUM(item.remainingQuantity)', 'totalRemaining')
      .addSelect('SUM(item.partialUnitsRemaining)', 'totalPartial')
      .where('item.articleId = :articleId', { articleId })
      .andWhere('batch.status = :status', { status: 'PUBLISHED' })
      .getRawOne();

    const totalRemaining = result?.totalRemaining
      ? Number(result.totalRemaining)
      : 0;
    const totalPartial = result?.totalPartial ? Number(result.totalPartial) : 0;

    const factor =
      article.rawMaterials && article.rawMaterials.length > 0
        ? Number(article.rawMaterials[0].quantity)
        : 1;

    return totalRemaining * factor + totalPartial;
  }

  private async getRawMaterialAvailableStock(
    rawMaterialId: string,
    manager: EntityManager,
  ): Promise<number> {
    const result = await manager
      .createQueryBuilder()
      .select(
        'SUM(COALESCE(item.remainingQuantity, 0) * arm.quantity + COALESCE(item.partialUnitsRemaining, 0))',
        'totalStock',
      )
      .from('article_raw_materials', 'arm')
      .leftJoin('articles', 'art', 'art.id = arm.articleId')
      .leftJoin(
        'inventory_batch_items',
        'item',
        'item.articleId = arm.articleId',
      )
      .leftJoin('inventory_batches', 'batch', 'batch.id = item.batchId')
      .where('arm.rawMaterialId = :rawMaterialId', { rawMaterialId })
      .andWhere('art.type = :type', { type: 'RAW_MATERIAL' })
      .andWhere('batch.status = :status', { status: 'PUBLISHED' })
      .getRawOne();

    return result?.totalStock ? Number(result.totalStock) : 0;
  }

  async getArticleAverageCost(articleId: string): Promise<number> {
    const result = await this.itemRepository
      .createQueryBuilder('item')
      .leftJoin('item.batch', 'batch')
      .select('AVG(item.costPrice)', 'avgCost')
      .where('item.articleId = :articleId', { articleId })
      .andWhere('batch.status = :status', { status: 'PUBLISHED' })
      .getRawOne();
    return result?.avgCost ? Number(result.avgCost) : 0;
  }

  async getConsolidatedStocks(query?: {
    search?: string;
    page?: number;
    limit?: number;
    type?: string;
    excludeType?: string;
    criticalOnly?: string;
  }): Promise<any[] | { data: any[]; meta: { total: number; page: number; limit: number; totalPages: number } }> {
    const isPaginated = query?.page !== undefined && query?.limit !== undefined;

    // 1. Obtener todos los artículos activos del catálogo para procesar compuestos y MTO
    const allArticles = await this.articleService.findAll({ status: 'active' });

    // 2. Traer todos los lotes de inventario publicados, incluyendo relaciones profundas de recetas
    let batchQb = this.itemRepository
      .createQueryBuilder('item')
      .leftJoinAndSelect('item.batch', 'batch')
      .leftJoinAndSelect('item.article', 'article')
      .leftJoinAndSelect('article.category', 'category')
      .leftJoinAndSelect('article.rawMaterials', 'rawMaterials')
      .leftJoinAndSelect('rawMaterials.rawMaterial', 'rawMaterial')
      .leftJoinAndSelect('article.components', 'components')
      .leftJoinAndSelect('components.component', 'component')
      .leftJoinAndSelect('component.rawMaterials', 'componentRawMaterials')
      .where('batch.status = :status', { status: 'PUBLISHED' })
      .orderBy('batch.createdAt', 'DESC');


    if (query?.search) {
      batchQb = batchQb.andWhere(
        '(article.name ILIKE :search OR article.sku ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const batchItems = await batchQb.getMany();

    // Obtener los IDs de materias primas con stock crítico (bajo o igual a su minQuantity)
    const lowStockMaterials = await this.itemRepository.manager
      .createQueryBuilder()
      .select('rm.id', 'id')
      .from('raw_materials', 'rm')
      .leftJoin('article_raw_materials', 'arm', 'arm.rawMaterialId = rm.id')
      .leftJoin(
        'inventory_batch_items',
        'item',
        'item.articleId = arm.articleId',
      )
      .leftJoin(
        'inventory_batches',
        'batch',
        'batch.id = item.batchId AND batch.status = :status',
        { status: 'PUBLISHED' },
      )
      .groupBy('rm.id, rm.minQuantity')
      .having(
        'COALESCE(SUM(item.remainingQuantity * arm.quantity + item.partialUnitsRemaining), 0) <= rm.minQuantity',
      )
      .getRawMany();

    const lowStockRmIds = new Set<string>(
      lowStockMaterials.map((m) => String(m.id)),
    );

    // 3. Filtrar y mapear artículos físicos y servicios
    const filteredNormalItems = batchItems.filter((item) => {
      if (item.article.type === 'PRODUCT' || item.article.type === 'RAW_MATERIAL') {
        return (
          (item.remainingQuantity !== null &&
            Number(item.remainingQuantity) > 0) ||
          (item.partialUnitsRemaining !== null &&
            Number(item.partialUnitsRemaining) > 0)
        );
      }
      return true; // Services are always active
    });

    const normalStocks = await Promise.all(
      filteredNormalItems.map(async (item) => {
        const art = item.article;
        const price = await this.getCurrentSellingPrice(art.id);
        const stock =
          art.type === 'SERVICE' ? 999999 : Number(item.remainingQuantity);

        // Recopilar todos los IDs de materia prima que usa este artículo (directa o indirectamente)
        const rmIds = new Set<string>();
        if (art.rawMaterials) {
          for (const arm of art.rawMaterials) {
            rmIds.add(arm.rawMaterialId);
          }
        }
        if (art.components) {
          for (const comp of art.components) {
            if (comp.component?.rawMaterials) {
              for (const arm of comp.component.rawMaterials) {
                rmIds.add(arm.rawMaterialId);
              }
            }
          }
        }

        // Determinar si el producto está en bajo stock / crítico:
        // Caso A (Con materia prima): Se rige por la unidad de medida y minQuantity de sus materias primas (lowStockRmIds)
        // Caso B (Sin materia prima): Se maneja siempre por unidad (stock <= 5 und)
        let warning = false;
        if (art.type === 'PRODUCT' || art.type === 'RAW_MATERIAL') {
          if (rmIds.size > 0) {
            for (const rmId of rmIds) {
              if (lowStockRmIds.has(rmId)) {
                warning = true;
                break;
              }
            }
          } else {
            if (stock <= 5) {
              warning = true;
            }
          }
        }

        return {
          id: item.id, // Unique row ID (the batch item ID)
          articleId: art.id, // Original article ID
          sku: art.sku,
          name: art.name,
          description: art.description,
          type: art.type,
          categoryId: art.categoryId,
          category: art.category ? art.category.name : '',
          sellingPrice: price, // Always the maximum price among active published batches
          batchPrice: Number(item.sellingPrice),
          productionCost: Number(item.costPrice),
          usesRawMaterial: art.rawMaterials && art.rawMaterials.length > 0,
          rawMaterials: art.rawMaterials,
          imageUrl: art.imageUrl,
          status: art.status,
          currentStock: stock, // The stock of this SPECIFIC batch item
          partialUnitsRemaining:
            item.partialUnitsRemaining !== null
              ? Number(item.partialUnitsRemaining)
              : 0,
          warning,
          createdAt: item.createdAt,
          batch: {
            id: item.batch.id,
            name: item.batch.name,
            status: item.batch.status,
            createdAt: item.batch.createdAt,
          },
        };
      }),
    );

    let resultStocks = normalStocks;
    if (query?.type) {
      resultStocks = resultStocks.filter((s) => s.type === query.type);
    }
    if (query?.excludeType) {
      resultStocks = resultStocks.filter((s) => s.type !== query.excludeType);
    }
    if (query?.criticalOnly === 'true') {
      resultStocks = resultStocks.filter((s) => s.warning === true);
    }

    if (isPaginated) {
      const page = query!.page!;
      const limit = Math.min(query!.limit!, 200);
      const total = resultStocks.length;
      const start = (page - 1) * limit;
      const data = resultStocks.slice(start, start + limit);
      return {
        data,
        meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      };
    }

    return resultStocks;
  }
}

