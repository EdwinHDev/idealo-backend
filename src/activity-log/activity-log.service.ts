import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ActivityLog } from './entities/activity-log.entity';

@Injectable()
export class ActivityLogService {
  constructor(
    @InjectRepository(ActivityLog)
    private readonly activityLogRepository: Repository<ActivityLog>,
  ) {}

  async log(
    userId: string,
    action: string,
    module: string,
    resourceId: string | null,
    details: Record<string, any> | null,
  ): Promise<ActivityLog> {
    const logEntry = this.activityLogRepository.create({
      userId,
      action,
      module,
      resourceId,
      details,
    });
    return await this.activityLogRepository.save(logEntry);
  }

  async findAll(): Promise<ActivityLog[]> {
    return await this.activityLogRepository.find({
      relations: {
        user: true,
      },
      select: {
        id: true,
        userId: true,
        action: true,
        module: true,
        resourceId: true,
        details: true,
        createdAt: true,
        user: {
          id: true,
          firstName: true,
          lastName: true,
          role: true,
        },
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }
}
