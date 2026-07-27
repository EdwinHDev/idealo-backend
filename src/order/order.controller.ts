import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { OrderService } from './order.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { RegisterPaymentDto } from './dto/register-payment.dto';
import { AuthPermission } from '../auth/decorators/auth-permission.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { GetOrdersQueryDto } from './dto/get-orders-query.dto';

@Controller('orders')
export class OrderController {
  constructor(private readonly service: OrderService) {}

  @AuthPermission('orders:create')
  @Post()
  create(@Body() createDto: CreateOrderDto, @GetUser('sub') userId: string) {
    return this.service.create(createDto, userId);
  }

  @AuthPermission('orders:read')
  @Get()
  findAll(@Query() query: GetOrdersQueryDto) {
    return this.service.findAll(query);
  }

  @AuthPermission('orders:read')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @AuthPermission('orders:write')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateOrderDto,
  ) {
    return this.service.update(id, updateDto);
  }

  @AuthPermission('orders:write')
  @Patch(':id/complete')
  complete(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.complete(id);
  }

  @AuthPermission('orders:write')
  @Patch(':id/pay')
  registerPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegisterPaymentDto,
  ) {
    return this.service.registerPayment(
      id,
      dto.amount,
      dto.method,
      dto.reference,
    );
  }

  @AuthPermission('orders:write')
  @Patch(':id/cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(id);
  }
}
