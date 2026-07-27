import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RawMaterial } from './entities/raw-material.entity';
import { CreateRawMaterialDto } from './dto/create-raw-material.dto';
import { UpdateRawMaterialDto } from './dto/update-raw-material.dto';

@Injectable()
export class RawMaterialService {
  constructor(
    @InjectRepository(RawMaterial)
    private readonly rawMaterialRepository: Repository<RawMaterial>,
  ) {}

  async create(
    createDto: CreateRawMaterialDto,
    userId: string,
  ): Promise<RawMaterial> {
    const newMaterial = this.rawMaterialRepository.create({
      ...createDto,
      createdById: userId,
    });
    const saved = await this.rawMaterialRepository.save(newMaterial);
    return this.findOne(saved.id);
  }

  async findAll(query?: {
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<any[] | { data: any[]; meta: { total: number; page: number; limit: number; totalPages: number } }> {
    const isPaginated = query?.page !== undefined && query?.limit !== undefined;

    const qb = this.rawMaterialRepository
      .createQueryBuilder('rm')
      .leftJoinAndSelect('rm.createdBy', 'createdBy')
      .select([
        'rm.id',
        'rm.name',
        'rm.description',
        'rm.unitOfMeasure',
        'rm.minQuantity',
        'rm.createdAt',
        'rm.updatedAt',
        'rm.createdById',
        'createdBy.id',
        'createdBy.firstName',
        'createdBy.lastName',
      ])
      .orderBy('rm.createdAt', 'DESC');

    if (query?.search) {
      qb.andWhere(
        '(rm.name ILIKE :search OR rm.description ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    let materials: RawMaterial[];
    let total: number;

    if (isPaginated) {
      const page = query!.page!;
      const limit = Math.min(query!.limit!, 200);
      qb.skip((page - 1) * limit).take(limit);
      [materials, total] = await qb.getManyAndCount();
    } else {
      materials = await qb.getMany();
      total = materials.length;
    }

    const enriched = await this.enrichMaterials(materials);

    if (isPaginated) {
      const page = query!.page!;
      const limit = Math.min(query!.limit!, 200);
      return {
        data: enriched,
        meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      };
    }

    return enriched;
  }

  private async enrichMaterials(materials: RawMaterial[]): Promise<any[]> {
    return await Promise.all(
      materials.map(async (m) => {
        const result = await this.rawMaterialRepository.manager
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
          .where('arm.rawMaterialId = :rawMaterialId', { rawMaterialId: m.id })
          .andWhere('art.type = :type', { type: 'RAW_MATERIAL' })
          .andWhere('batch.status = :status', { status: 'PUBLISHED' })
          .getRawOne();

        const stockAvailable = result?.totalStock
          ? Number(result.totalStock)
          : 0;
        const warning = stockAvailable < m.minQuantity;

        return { ...m, stockAvailable, warning };
      }),
    );
  }

  async findOne(id: string): Promise<any> {
    const m = await this.rawMaterialRepository.findOne({
      where: { id },
      relations: { createdBy: true },
      select: {
        id: true,
        name: true,
        description: true,
        unitOfMeasure: true,
        minQuantity: true,
        createdAt: true,
        updatedAt: true,
        createdById: true,
        createdBy: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
    });

    if (!m) {
      throw new NotFoundException(`Materia prima con ID ${id} no encontrada`);
    }

    const result = await this.rawMaterialRepository.manager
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
      .where('arm.rawMaterialId = :rawMaterialId', { rawMaterialId: m.id })
      .andWhere('art.type = :type', { type: 'RAW_MATERIAL' })
      .andWhere('batch.status = :status', { status: 'PUBLISHED' })
      .getRawOne();

    const stockAvailable = result?.totalStock ? Number(result.totalStock) : 0;
    const warning = stockAvailable < m.minQuantity;

    return { ...m, stockAvailable, warning };
  }

  async update(
    id: string,
    updateDto: UpdateRawMaterialDto,
  ): Promise<RawMaterial> {
    const material = await this.findOne(id);
    this.rawMaterialRepository.merge(material, updateDto);
    await this.rawMaterialRepository.save(material);
    return this.findOne(id);
  }

  async remove(id: string): Promise<{ success: boolean }> {
    const material = await this.findOne(id);
    await this.rawMaterialRepository.remove(material);
    return { success: true };
  }
}
