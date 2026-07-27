import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ArticleService } from './article.service';
import { CreateArticleDto } from './dto/create-article.dto';
import { UpdateArticleDto } from './dto/update-article.dto';
import { AuthPermission } from '../auth/decorators/auth-permission.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { GetArticlesQueryDto } from './dto/get-articles-query.dto';

@Controller('articles')
export class ArticleController {
  constructor(private readonly service: ArticleService) {}

  @AuthPermission('articles:create')
  @Post()
  create(@Body() createDto: CreateArticleDto, @GetUser('sub') userId: string) {
    return this.service.create(createDto, userId);
  }

  @AuthPermission('articles:read')
  @Get()
  findAll(@Query() query: GetArticlesQueryDto) {
    return this.service.findAll(query);
  }

  @AuthPermission('articles:read')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @AuthPermission('articles:write')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateArticleDto,
  ) {
    return this.service.update(id, updateDto);
  }

  @AuthPermission('articles:delete')
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
