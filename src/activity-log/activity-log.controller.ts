import { Controller, Get } from '@nestjs/common';
import { ActivityLogService } from './activity-log.service';
import { Auth } from '../auth/decorators/auth.decorator';
import { Role } from '../user/types';

@Controller('activity-logs')
export class ActivityLogController {
  constructor(private readonly activityLogService: ActivityLogService) {}

  @Auth(Role.ADMIN)
  @Get()
  findAll() {
    return this.activityLogService.findAll();
  }
}
