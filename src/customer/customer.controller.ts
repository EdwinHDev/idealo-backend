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
import { CustomerService } from './customer.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { AuthPermission } from '../auth/decorators/auth-permission.decorator';

@Controller('customers')
export class CustomerController {
  constructor(private readonly service: CustomerService) {}

  @AuthPermission('customers:create')
  @Post()
  create(@Body() createDto: CreateCustomerDto) {
    return this.service.create(createDto);
  }

  @AuthPermission('customers:read')
  @Get()
  findAll(@Query('search') search?: string) {
    if (search !== undefined) {
      return this.service.search(search);
    }
    return this.service.findAll();
  }

  @AuthPermission('customers:read')
  @Get('check-duplicate')
  checkDuplicate(
    @Query('phone') phone?: string,
    @Query('cedula') cedula?: string,
    @Query('fullName') fullName?: string,
  ) {
    return this.service.checkDuplicate({ phone, cedula, fullName });
  }

  @AuthPermission('customers:read')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @AuthPermission('customers:read')
  @Get(':id/orders')
  findCustomerOrders(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOrders(id);
  }

  @AuthPermission('customers:write')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateCustomerDto,
  ) {
    return this.service.update(id, updateDto);
  }

  @AuthPermission('customers:delete')
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
