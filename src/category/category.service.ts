import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category } from './entities/category.entity';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoryService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
  ) {}

  async create(createDto: CreateCategoryDto): Promise<Category> {
    const trimmedName = createDto.name?.trim();
    if (!trimmedName) {
      throw new BadRequestException(
        'El nombre de la categoría es obligatorio.',
      );
    }

    const existing = await this.categoryRepository.findOneBy({
      name: trimmedName,
    });
    if (existing) {
      throw new BadRequestException('Ya existe una categoría con este nombre.');
    }

    const category = this.categoryRepository.create({
      ...createDto,
      name: trimmedName,
      description: createDto.description?.trim() || null,
    });

    const saved = await this.categoryRepository.save(category);
    return this.findOne(saved.id);
  }

  async findAll(): Promise<Category[]> {
    return await this.categoryRepository.find({
      select: {
        id: true,
        name: true,
        description: true,
        image: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string): Promise<Category> {
    const category = await this.categoryRepository.findOne({
      where: { id },
      select: {
        id: true,
        name: true,
        description: true,
        image: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!category) {
      throw new NotFoundException(`Categoría con ID ${id} no encontrada`);
    }

    return category;
  }

  async update(id: string, updateDto: UpdateCategoryDto): Promise<Category> {
    const category = await this.findOne(id);

    if (updateDto.name !== undefined) {
      const trimmedName = updateDto.name.trim();
      if (!trimmedName) {
        throw new BadRequestException(
          'El nombre de la categoría no puede estar vacío.',
        );
      }
      if (trimmedName !== category.name) {
        const existing = await this.categoryRepository.findOneBy({
          name: trimmedName,
        });
        if (existing) {
          throw new BadRequestException(
            'Ya existe otra categoría con este nombre.',
          );
        }
      }
      category.name = trimmedName;
    }

    if (updateDto.description !== undefined) {
      category.description = updateDto.description?.trim() || null;
    }

    if (updateDto.image !== undefined) {
      category.image = updateDto.image || null;
    }

    if (updateDto.status !== undefined) {
      category.status = updateDto.status;
    }

    category.updatedAt = new Date();
    await this.categoryRepository.save(category);
    return this.findOne(id);
  }

  async remove(id: string): Promise<{ success: boolean }> {
    const category = await this.findOne(id);
    await this.categoryRepository.remove(category);
    return { success: true };
  }
}
