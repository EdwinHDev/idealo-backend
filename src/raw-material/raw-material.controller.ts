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
import { RawMaterialService } from './raw-material.service';
import { CreateRawMaterialDto } from './dto/create-raw-material.dto';
import { UpdateRawMaterialDto } from './dto/update-raw-material.dto';
import { AuthPermission } from '../auth/decorators/auth-permission.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { GetRawMaterialsQueryDto } from './dto/get-raw-materials-query.dto';

@Controller('raw-materials')
export class RawMaterialController {
  constructor(private readonly service: RawMaterialService) {}

  @AuthPermission('raw_materials:create')
  @Post()
  create(
    @Body() createDto: CreateRawMaterialDto,
    @GetUser('sub') userId: string,
  ) {
    return this.service.create(createDto, userId);
  }

  @AuthPermission('raw_materials:read')
  @Get()
  findAll(@Query() query: GetRawMaterialsQueryDto) {
    return this.service.findAll(query);
  }

  @AuthPermission('raw_materials:read')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @AuthPermission('raw_materials:write')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateRawMaterialDto,
  ) {
    return this.service.update(id, updateDto);
  }

  @AuthPermission('raw_materials:delete')
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
