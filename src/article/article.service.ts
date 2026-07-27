import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Article } from './entities/article.entity';
import { ArticleRawMaterial } from './entities/article-raw-material.entity';
import { ArticleComponent } from './entities/article-component.entity';
import { CreateArticleDto } from './dto/create-article.dto';
import { UpdateArticleDto } from './dto/update-article.dto';
import { CategoryService } from '../category/category.service';
import { RawMaterialService } from '../raw-material/raw-material.service';

@Injectable()
export class ArticleService {
  constructor(
    @InjectRepository(Article)
    private readonly articleRepository: Repository<Article>,

    @InjectRepository(ArticleRawMaterial)
    private readonly articleRawMaterialRepository: Repository<ArticleRawMaterial>,

    @InjectRepository(ArticleComponent)
    private readonly articleComponentRepository: Repository<ArticleComponent>,

    private readonly categoryService: CategoryService,
    private readonly rawMaterialService: RawMaterialService,
  ) {}

  async create(createDto: CreateArticleDto, userId: string): Promise<Article> {
    // 1. Validar SKU único
    const trimmedSku = createDto.sku?.trim();
    if (!trimmedSku) {
      throw new BadRequestException('El SKU es obligatorio.');
    }

    const existing = await this.articleRepository.findOneBy({
      sku: trimmedSku,
    });
    if (existing) {
      throw new BadRequestException(`El SKU ${trimmedSku} ya está registrado.`);
    }

    // 2. Validar que la categoría existe (obligatoria para PRODUCT y SERVICE, opcional para RAW_MATERIAL)
    if (createDto.type !== 'RAW_MATERIAL') {
      if (!createDto.categoryId) {
        throw new BadRequestException('La categoría es obligatoria.');
      }
      await this.categoryService.findOne(createDto.categoryId);
    } else {
      if (createDto.categoryId) {
        await this.categoryService.findOne(createDto.categoryId);
      }
    }

    // 3. Validar tipo y composición
    if (createDto.type === 'SERVICE') {
      if (
        (createDto.rawMaterials && createDto.rawMaterials.length > 0) ||
        (createDto.components && createDto.components.length > 0)
      ) {
        throw new BadRequestException(
          'Un servicio no puede tener materias primas ni artículos componentes asociados.',
        );
      }
    } else if (createDto.type === 'RAW_MATERIAL') {
      if (createDto.components && createDto.components.length > 0) {
        throw new BadRequestException(
          'Una materia prima no puede tener artículos componentes asociados.',
        );
      }
      if (!createDto.rawMaterials || createDto.rawMaterials.length !== 1) {
        throw new BadRequestException(
          'Un artículo de tipo materia prima debe estar asociado a exactamente una materia prima base.',
        );
      }
    }

    // 4. Crear el artículo base
    const article = this.articleRepository.create({
      sku: trimmedSku,
      name: createDto.name?.trim(),
      description: createDto.description?.trim() || null,
      type: createDto.type,
      status: createDto.status || 'active',
      imageUrl: createDto.imageUrl || null,
      categoryId: createDto.categoryId || null,
      createdById: userId,
    });

    const savedArticle = await this.articleRepository.save(article);

    // 5. Guardar composición si es producto o materia prima
    if (createDto.type === 'PRODUCT') {
      // Guardar materias primas
      if (createDto.rawMaterials && createDto.rawMaterials.length > 0) {
        for (const rawMat of createDto.rawMaterials) {
          // Validar que la materia prima exista
          await this.rawMaterialService.findOne(rawMat.rawMaterialId);

          const arm = this.articleRawMaterialRepository.create({
            articleId: savedArticle.id,
            rawMaterialId: rawMat.rawMaterialId,
            quantity: rawMat.quantity,
          });
          await this.articleRawMaterialRepository.save(arm);
        }
      }

      // Guardar componentes y validar ciclos
      if (createDto.components && createDto.components.length > 0) {
        for (const comp of createDto.components) {
          // Validar que el componente exista
          const compArticle = await this.articleRepository.findOneBy({
            id: comp.componentId,
          });
          if (!compArticle) {
            throw new NotFoundException(
              `Artículo componente con ID ${comp.componentId} no encontrado.`,
            );
          }

          // Validar ciclos recursivos (DFS)
          const hasCycle = await this.checkCyclicDependency(
            savedArticle.id,
            comp.componentId,
          );
          if (hasCycle) {
            // Revertimos la creación del artículo en caso de error de ciclo para mantener integridad
            await this.articleRepository.delete(savedArticle.id);
            throw new BadRequestException(
              `Dependencia cíclica detectada. El artículo componente con ID ${comp.componentId} requiere o depende del artículo que estás intentando crear de forma directa o indirecta.`,
            );
          }

          const ac = this.articleComponentRepository.create({
            parentId: savedArticle.id,
            componentId: comp.componentId,
            quantity: comp.quantity,
          });
          await this.articleComponentRepository.save(ac);
        }
      }
    } else if (createDto.type === 'RAW_MATERIAL') {
      const rawMat = createDto.rawMaterials![0];
      await this.rawMaterialService.findOne(rawMat.rawMaterialId);

      const arm = this.articleRawMaterialRepository.create({
        articleId: savedArticle.id,
        rawMaterialId: rawMat.rawMaterialId,
        quantity: rawMat.quantity,
      });
      await this.articleRawMaterialRepository.save(arm);
    }

    return this.findOne(savedArticle.id);
  }

  async findAll(query?: {
    searchTerm?: string;
    search?: string;
    categoryId?: string;
    type?: 'PRODUCT' | 'SERVICE' | 'RAW_MATERIAL';
    excludeType?: 'PRODUCT' | 'SERVICE' | 'RAW_MATERIAL';
    status?: 'active' | 'inactive';
    page?: number;
    limit?: number;
  }): Promise<Article[] | { data: Article[]; meta: { total: number; page: number; limit: number; totalPages: number } }> {
    const isPaginated = query?.page !== undefined && query?.limit !== undefined;

    const qb = this.articleRepository
      .createQueryBuilder('article')
      .leftJoinAndSelect('article.category', 'category')
      .leftJoinAndSelect('article.createdBy', 'createdBy')
      .leftJoinAndSelect('article.rawMaterials', 'rawMaterials')
      .leftJoinAndSelect('rawMaterials.rawMaterial', 'rawMaterial')
      .leftJoinAndSelect('article.components', 'components')
      .leftJoinAndSelect('components.component', 'component')
      .select([
        'article.id',
        'article.sku',
        'article.name',
        'article.description',
        'article.type',
        'article.status',
        'article.imageUrl',
        'article.categoryId',
        'article.createdById',
        'article.createdAt',
        'article.updatedAt',
        'category.id',
        'category.name',
        'createdBy.id',
        'createdBy.firstName',
        'createdBy.lastName',
        'rawMaterials.id',
        'rawMaterials.quantity',
        'rawMaterials.rawMaterialId',
        'rawMaterial.id',
        'rawMaterial.name',
        'rawMaterial.unitOfMeasure',
        'components.id',
        'components.quantity',
        'components.componentId',
        'component.id',
        'component.name',
        'component.sku',
      ])
      .orderBy('article.createdAt', 'DESC');

    // Support both searchTerm (legacy) and search (new alias)
    const searchValue = query?.searchTerm || query?.search;
    if (searchValue) {
      qb.andWhere(
        '(article.sku ILIKE :search OR article.name ILIKE :search OR article.description ILIKE :search)',
        { search: `%${searchValue}%` },
      );
    }

    if (query?.categoryId) {
      qb.andWhere('article.categoryId = :categoryId', {
        categoryId: query.categoryId,
      });
    }

    if (query?.type) {
      qb.andWhere('article.type = :type', { type: query.type });
    }

    if (query?.excludeType) {
      qb.andWhere('article.type != :excludeType', { excludeType: query.excludeType });
    }

    if (query?.status) {
      qb.andWhere('article.status = :status', { status: query.status });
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

  async findOne(id: string): Promise<Article> {
    const article = await this.articleRepository
      .createQueryBuilder('article')
      .leftJoinAndSelect('article.category', 'category')
      .leftJoinAndSelect('article.createdBy', 'createdBy')
      .leftJoinAndSelect('article.rawMaterials', 'rawMaterials')
      .leftJoinAndSelect('rawMaterials.rawMaterial', 'rawMaterial')
      .leftJoinAndSelect('article.components', 'components')
      .leftJoinAndSelect('components.component', 'component')
      .where('article.id = :id', { id })
      .select([
        'article.id',
        'article.sku',
        'article.name',
        'article.description',
        'article.type',
        'article.status',
        'article.imageUrl',
        'article.categoryId',
        'article.createdById',
        'article.createdAt',
        'article.updatedAt',
        'category.id',
        'category.name',
        'createdBy.id',
        'createdBy.firstName',
        'createdBy.lastName',
        'rawMaterials.id',
        'rawMaterials.quantity',
        'rawMaterials.rawMaterialId',
        'rawMaterial.id',
        'rawMaterial.name',
        'rawMaterial.unitOfMeasure',
        'components.id',
        'components.quantity',
        'components.componentId',
        'component.id',
        'component.name',
        'component.sku',
      ])
      .getOne();

    if (!article) {
      throw new NotFoundException(`Artículo con ID ${id} no encontrado`);
    }

    return article;
  }

  async update(id: string, updateDto: UpdateArticleDto): Promise<Article> {
    const article = await this.findOne(id);

    // 1. Validar SKU único si se actualiza
    if (updateDto.sku && updateDto.sku !== article.sku) {
      const trimmedSku = updateDto.sku.trim();
      const existing = await this.articleRepository.findOneBy({
        sku: trimmedSku,
      });
      if (existing) {
        throw new BadRequestException(
          `El SKU ${trimmedSku} ya está registrado en otro artículo.`,
        );
      }
      article.sku = trimmedSku;
    }

    // 2. Validar categoría y tipo
    const targetType = updateDto.type || article.type;
    const targetCategoryId =
      updateDto.categoryId !== undefined
        ? updateDto.categoryId
        : article.categoryId;
    if (targetType !== 'RAW_MATERIAL' && !targetCategoryId) {
      throw new BadRequestException('La categoría es obligatoria.');
    }

    if (updateDto.categoryId !== undefined) {
      if (updateDto.categoryId) {
        await this.categoryService.findOne(updateDto.categoryId);
        article.categoryId = updateDto.categoryId;
      } else {
        article.categoryId = null;
      }
    }

    if (updateDto.name !== undefined) {
      article.name = updateDto.name.trim();
    }

    if (updateDto.description !== undefined) {
      article.description = updateDto.description?.trim() || null;
    }

    if (updateDto.imageUrl !== undefined) {
      article.imageUrl = updateDto.imageUrl || null;
    }

    if (updateDto.status !== undefined) {
      article.status = updateDto.status;
    }

    // 3. Validar cambios de tipo y composición
    const newType = updateDto.type || article.type;
    if (newType === 'SERVICE') {
      if (
        (updateDto.rawMaterials && updateDto.rawMaterials.length > 0) ||
        (updateDto.components && updateDto.components.length > 0)
      ) {
        throw new BadRequestException(
          'Un servicio no puede tener materias primas ni artículos componentes asociados.',
        );
      }

      if (article.type !== 'SERVICE') {
        await this.articleRawMaterialRepository.delete({ articleId: id });
        await this.articleComponentRepository.delete({ parentId: id });
        article.rawMaterials = [];
        article.components = [];
      }
      article.type = 'SERVICE';
    } else if (newType === 'RAW_MATERIAL') {
      if (updateDto.components && updateDto.components.length > 0) {
        throw new BadRequestException(
          'Una materia prima no puede tener artículos componentes asociados.',
        );
      }

      if (
        updateDto.rawMaterials !== undefined &&
        updateDto.rawMaterials.length !== 1
      ) {
        throw new BadRequestException(
          'Un artículo de tipo materia prima debe estar asociado a exactamente una materia prima base.',
        );
      }

      if (
        updateDto.rawMaterials === undefined &&
        article.type !== 'RAW_MATERIAL'
      ) {
        const currentRawMaterialsCount = article.rawMaterials?.length || 0;
        if (currentRawMaterialsCount !== 1) {
          throw new BadRequestException(
            'Para cambiar el tipo a materia prima, el artículo debe estar asociado a exactamente una materia prima base.',
          );
        }
      }

      if (article.type === 'PRODUCT') {
        await this.articleComponentRepository.delete({ parentId: id });
        article.components = [];
      }
      article.type = 'RAW_MATERIAL';
    } else {
      article.type = 'PRODUCT';
    }

    article.updatedAt = new Date();
    await this.articleRepository.save(article);

    // 4. Actualizar composiciones si es PRODUCT o RAW_MATERIAL
    if (article.type === 'PRODUCT') {
      // Actualizar materias primas si se envían en el DTO
      if (updateDto.rawMaterials !== undefined) {
        // Eliminar materias primas anteriores
        await this.articleRawMaterialRepository.delete({ articleId: id });

        // Guardar nuevas
        for (const rawMat of updateDto.rawMaterials) {
          await this.rawMaterialService.findOne(rawMat.rawMaterialId);
          const arm = this.articleRawMaterialRepository.create({
            articleId: id,
            rawMaterialId: rawMat.rawMaterialId,
            quantity: rawMat.quantity,
          });
          await this.articleRawMaterialRepository.save(arm);
        }
      }

      // Actualizar componentes si se envían en el DTO
      if (updateDto.components !== undefined) {
        // Para validar ciclos de forma correcta e independiente de las relaciones actuales,
        // primero hacemos una validación lógica simulada de ciclos antes de borrar nada de la base de datos.
        for (const comp of updateDto.components) {
          if (comp.componentId === id) {
            throw new BadRequestException(
              'Un artículo no puede requerirse a sí mismo.',
            );
          }

          // Validar que el componente exista
          const compArticle = await this.articleRepository.findOneBy({
            id: comp.componentId,
          });
          if (!compArticle) {
            throw new NotFoundException(
              `Artículo componente con ID ${comp.componentId} no encontrado.`,
            );
          }

          // Validar ciclos
          const hasCycle = await this.checkCyclicDependency(
            id,
            comp.componentId,
          );
          if (hasCycle) {
            throw new BadRequestException(
              `Dependencia cíclica detectada. El artículo componente con ID ${comp.componentId} requiere o depende del artículo actual de forma directa o indirecta.`,
            );
          }
        }

        // Si pasó todas las validaciones de ciclos, procedemos a borrar y recrear componentes
        await this.articleComponentRepository.delete({ parentId: id });

        for (const comp of updateDto.components) {
          const ac = this.articleComponentRepository.create({
            parentId: id,
            componentId: comp.componentId,
            quantity: comp.quantity,
          });
          await this.articleComponentRepository.save(ac);
        }
      }
    } else if (article.type === 'RAW_MATERIAL') {
      if (updateDto.rawMaterials !== undefined) {
        // Eliminar materias primas anteriores
        await this.articleRawMaterialRepository.delete({ articleId: id });

        // Guardar la única nueva
        const rawMat = updateDto.rawMaterials[0];
        await this.rawMaterialService.findOne(rawMat.rawMaterialId);
        const arm = this.articleRawMaterialRepository.create({
          articleId: id,
          rawMaterialId: rawMat.rawMaterialId,
          quantity: rawMat.quantity,
        });
        await this.articleRawMaterialRepository.save(arm);
      }
    }

    return this.findOne(id);
  }

  async remove(id: string): Promise<{ success: boolean }> {
    const article = await this.findOne(id);
    // Validar si el artículo es componente de otro producto activo
    const usage = await this.articleComponentRepository.findOneBy({
      componentId: id,
    });
    if (usage) {
      throw new BadRequestException(
        'No se puede eliminar el artículo porque está siendo utilizado como componente de otro artículo.',
      );
    }

    await this.articleRepository.remove(article);
    return { success: true };
  }

  /**
   * Verifica recursivamente si un nodo destino (targetArticleId) puede alcanzar
   * el nodo de partida (startArticleId), lo cual representaría un ciclo.
   */
  private async checkCyclicDependency(
    targetArticleId: string,
    startArticleId: string,
  ): Promise<boolean> {
    if (startArticleId === targetArticleId) {
      return true;
    }

    // Obtener los componentes directos de startArticleId
    const subComponents = await this.articleComponentRepository.find({
      where: { parentId: startArticleId },
    });

    for (const subComp of subComponents) {
      const hasCycle = await this.checkCyclicDependency(
        targetArticleId,
        subComp.componentId,
      );
      if (hasCycle) {
        return true;
      }
    }

    return false;
  }
}
