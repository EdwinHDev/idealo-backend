import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseUUIDPipe,
} from '@nestjs/common';
import { CategoryService } from './category.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { AuthPermission } from '../auth/decorators/auth-permission.decorator';

@Controller('categories')
export class CategoryController {
  constructor(private readonly service: CategoryService) {}

  @AuthPermission('categories:create')
  @Post()
  create(@Body() createDto: CreateCategoryDto) {
    return this.service.create(createDto);
  }

  @AuthPermission('categories:read')
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @AuthPermission('categories:read')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @AuthPermission('categories:write')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateCategoryDto,
  ) {
    return this.service.update(id, updateDto);
  }

  @AuthPermission('categories:delete')
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
