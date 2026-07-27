import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { InternalConsumptionService } from './internal-consumption.service';
import { CreateInternalConsumptionDto } from './dto/create-internal-consumption.dto';
import { AuthPermission } from '../auth/decorators/auth-permission.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';

@Controller('internal-consumption')
export class InternalConsumptionController {
  constructor(private readonly service: InternalConsumptionService) {}

  @AuthPermission('consumo:create')
  @Post()
  create(
    @Body() createDto: CreateInternalConsumptionDto,
    @GetUser('sub') userId: string,
  ) {
    return this.service.create(createDto, userId);
  }

  @AuthPermission('consumo:read')
  @Get()
  findAll(
    @Query('reason')
    reason?: 'test' | 'sample' | 'shrinkage' | 'internal_use' | 'other',
    @Query('type') type?: 'article' | 'raw_material',
    @Query('searchTerm') searchTerm?: string,
  ) {
    return this.service.findAll({ reason, type, searchTerm });
  }

  @AuthPermission('consumo:read')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }
}
