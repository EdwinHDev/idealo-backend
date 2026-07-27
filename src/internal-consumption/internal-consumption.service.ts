/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { InternalConsumption } from './entities/internal-consumption.entity';
import { InternalConsumptionItem } from './entities/internal-consumption-item.entity';
import { ArticleService } from '../article/article.service';
import { RawMaterialService } from '../raw-material/raw-material.service';
import { InventoryBatch } from '../inventory/entities/inventory-batch.entity';
import { InventoryBatchItem } from '../inventory/entities/inventory-batch-item.entity';
import { CreateInternalConsumptionDto } from './dto/create-internal-consumption.dto';

@Injectable()
export class InternalConsumptionService {
  constructor(
    @InjectRepository(InternalConsumption)
    private readonly consumptionRepository: Repository<InternalConsumption>,

    @InjectRepository(InternalConsumptionItem)
    private readonly consumptionItemRepository: Repository<InternalConsumptionItem>,

    private readonly articleService: ArticleService,
    private readonly rawMaterialService: RawMaterialService,
    private readonly dataSource: DataSource,
  ) {}

  async create(
    dto: CreateInternalConsumptionDto,
    userId: string,
  ): Promise<InternalConsumption> {
    return await this.dataSource.transaction(async (manager) => {
      // 1. Generate sequential idShort
      const count = await manager.count(InternalConsumption);
      const idShort = `CI-${101 + count}`;

      // 2. Create base Consumption log
      const consumption = manager.create(InternalConsumption, {
        idShort,
        reason: dto.reason,
        type: dto.type,
        notes: dto.notes?.trim() || null,
        createdById: userId,
      });

      const savedConsumption = await manager.save(
        InternalConsumption,
        consumption,
      );

      // 3. Process items
      for (const itemDto of dto.items) {
        if (dto.type === 'article') {
          const article = await this.articleService.findOne(itemDto.itemId);

          if (article.type === 'RAW_MATERIAL') {
            throw new BadRequestException(
              `No se puede registrar consumo interno directo del artículo de tipo materia prima "${article.name}".`,
            );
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
                `Stock insuficiente para dar de baja el artículo "${article.name}". Disponible: ${totalAvailable} und, Requerido: ${itemDto.quantity}`,
              );
            }

            let neededQty = itemDto.quantity;

            for (const batchItem of activeItems) {
              if (neededQty <= 0) break;

              const remaining = batchItem.remainingQuantity ?? 0;
              const consumed = Math.min(neededQty, remaining);

              batchItem.remainingQuantity = remaining - consumed;
              await manager.save(InventoryBatchItem, batchItem);

              const consumptionItem = manager.create(InternalConsumptionItem, {
                consumptionId: savedConsumption.id,
                quantity: consumed,
                articleId: article.id,
                rawMaterialId: null,
                batchItemId: batchItem.id,
              });
              await manager.save(InternalConsumptionItem, consumptionItem);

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
                  .leftJoin('art.rawMaterials', 'arm')
                  .where('arm.rawMaterialId = :rawMaterialId', {
                    rawMaterialId,
                  })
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
                      Number(batchItem.partialUnitsRemaining) -
                      consumedFromOpen;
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

                  const consumptionItem = manager.create(
                    InternalConsumptionItem,
                    {
                      consumptionId: savedConsumption.id,
                      quantity: consumedPackages,
                      articleId: batchItem.articleId,
                      rawMaterialId: null,
                      batchItemId: batchItem.id,
                    },
                  );
                  await manager.save(InternalConsumptionItem, consumptionItem);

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
                    `Stock insuficiente del componente "${compArticle.name}" para realizar la baja de "${article.name}". Requerido: ${requiredCompQty} und, Disponible: ${compTotalAvailable} und`,
                  );
                }

                let neededCompQty = requiredCompQty;
                for (const compBatchItem of compActiveItems) {
                  if (neededCompQty <= 0) break;

                  const remaining = compBatchItem.remainingQuantity ?? 0;
                  const consumed = Math.min(neededCompQty, remaining);

                  compBatchItem.remainingQuantity = remaining - consumed;
                  await manager.save(InventoryBatchItem, compBatchItem);

                  const compConsumptionItem = manager.create(
                    InternalConsumptionItem,
                    {
                      consumptionId: savedConsumption.id,
                      quantity: consumed,
                      articleId: comp.componentId,
                      rawMaterialId: null,
                      batchItemId: compBatchItem.id,
                    },
                  );
                  await manager.save(
                    InternalConsumptionItem,
                    compConsumptionItem,
                  );

                  await this.checkBatchDepletion(
                    compBatchItem.batchId,
                    manager,
                  );

                  neededCompQty -= consumed;
                }
              }
            }
          } else {
            // Non-PRODUCT articles (services): single item record, no stock deduction
            const item = manager.create(InternalConsumptionItem, {
              consumptionId: savedConsumption.id,
              quantity: itemDto.quantity,
              articleId: article.id,
              rawMaterialId: null,
              batchItemId: null,
            });
            await manager.save(InternalConsumptionItem, item);
          }
        } else if (dto.type === 'raw_material') {
          throw new BadRequestException(
            'El consumo interno directo de materias primas no está permitido. Toda baja debe ser a través de artículos comercializables.',
          );
        }
      }

      return await this.findOne(savedConsumption.id, manager);
    });
  }

  async findAll(query?: {
    reason?: 'test' | 'sample' | 'shrinkage' | 'internal_use' | 'other';
    type?: 'article' | 'raw_material';
    searchTerm?: string;
  }): Promise<InternalConsumption[]> {
    const qb = this.consumptionRepository
      .createQueryBuilder('consumption')
      .leftJoinAndSelect('consumption.createdBy', 'createdBy')
      .leftJoinAndSelect('consumption.items', 'items')
      .leftJoinAndSelect('items.article', 'article')
      .leftJoinAndSelect('items.rawMaterial', 'rawMaterial')
      .orderBy('consumption.createdAt', 'DESC');

    if (query?.reason) {
      qb.andWhere('consumption.reason = :reason', { reason: query.reason });
    }

    if (query?.type) {
      qb.andWhere('consumption.type = :type', { type: query.type });
    }

    if (query?.searchTerm) {
      qb.andWhere(
        '(consumption.notes ILIKE :search OR consumption.idShort ILIKE :search)',
        { search: `%${query.searchTerm}%` },
      );
    }

    return await qb.getMany();
  }

  async findOne(id: string, manager?: any): Promise<InternalConsumption> {
    const repo = manager
      ? manager.getRepository(InternalConsumption)
      : this.consumptionRepository;
    const consumption = await repo
      .createQueryBuilder('consumption')
      .leftJoinAndSelect('consumption.createdBy', 'createdBy')
      .leftJoinAndSelect('consumption.items', 'items')
      .leftJoinAndSelect('items.article', 'article')
      .leftJoinAndSelect('items.rawMaterial', 'rawMaterial')
      .where('consumption.id = :id', { id })
      .getOne();

    if (!consumption) {
      throw new NotFoundException(
        `Registro de consumo interno con ID ${id} no encontrado`,
      );
    }

    return consumption;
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
