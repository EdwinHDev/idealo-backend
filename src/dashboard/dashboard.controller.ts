import { Controller, Get, Query } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { Auth } from '../auth/decorators/auth.decorator';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Auth()
  @Get('stats')
  getStats(
    @Query('range') range?: '1d' | '7d' | '15d' | '30d' | '12m' | 'custom',
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.service.getStats(range || '30d', startDate, endDate);
  }
}
