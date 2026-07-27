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
import { InventoryService } from './inventory.service';
import { CreateInventoryBatchDto } from './dto/create-inventory-batch.dto';
import { AuthPermission } from '../auth/decorators/auth-permission.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { GetInventoryBatchesQueryDto } from './dto/get-inventory-batches-query.dto';
import { GetInventoryStocksQueryDto } from './dto/get-inventory-stocks-query.dto';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @AuthPermission('inventory:write')
  @Post('batches')
  create(
    @Body() createDto: CreateInventoryBatchDto,
    @GetUser('sub') userId: string,
  ) {
    return this.service.createBatch(createDto, userId);
  }

  @AuthPermission('inventory:read')
  @Get('batches')
  findAllBatches(@Query() query: GetInventoryBatchesQueryDto) {
    return this.service.findAllBatches(query);
  }

  @AuthPermission('inventory:read')
  @Get('batches/:id')
  findOneBatch(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOneBatch(id);
  }

  @AuthPermission('inventory:write')
  @Patch('batches/:id/publish')
  publishBatch(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.publishBatch(id);
  }

  @AuthPermission('inventory:write')
  @Patch('batches/:id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status') status: 'PUBLISHED' | 'PAUSED',
  ) {
    return this.service.updateStatus(id, status);
  }

  @AuthPermission('inventory:write')
  @Patch('batches/:id')
  updateBatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateInventoryBatchDto,
  ) {
    return this.service.updateBatch(id, dto);
  }

  @AuthPermission('inventory:write')
  @Delete('batches/:id')
  revertBatch(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.revertBatch(id);
  }

  @AuthPermission('inventory:read')
  @Get('stocks')
  getConsolidatedStocks(@Query() query: GetInventoryStocksQueryDto) {
    return this.service.getConsolidatedStocks(query);
  }

  @AuthPermission('inventory:read')
  @Get('stocks/:articleId/price')
  getCurrentSellingPrice(@Param('articleId', ParseUUIDPipe) articleId: string) {
    return this.service.getCurrentSellingPrice(articleId);
  }
}
