import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { Order } from '../order/entities/order.entity';
import { InventoryBatchItem } from '../inventory/entities/inventory-batch-item.entity';
import { User } from '../user/entities/user.entity';
import { Category } from '../category/entities/category.entity';
import { ActivityLog } from '../activity-log/entities/activity-log.entity';
import { AuthModule } from '../auth/auth.module';
import { UserModule } from '../user/user.module';
import { InventoryModule } from '../inventory/inventory.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      InventoryBatchItem,
      User,
      Category,
      ActivityLog,
    ]),
    AuthModule,
    UserModule,
    InventoryModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
