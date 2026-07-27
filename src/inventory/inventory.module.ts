import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InventoryService } from './inventory.service';
import { InventoryController } from './inventory.controller';
import { InventoryBatch } from './entities/inventory-batch.entity';
import { InventoryBatchItem } from './entities/inventory-batch-item.entity';
import { OrderBatchConsumption } from '../order/entities/order-batch-consumption.entity';
import { InternalConsumptionItem } from '../internal-consumption/entities/internal-consumption-item.entity';
import { AuthModule } from '../auth/auth.module';
import { UserModule } from '../user/user.module';
import { ArticleModule } from '../article/article.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      InventoryBatch,
      InventoryBatchItem,
      OrderBatchConsumption,
      InternalConsumptionItem,
    ]),
    AuthModule,
    UserModule,
    ArticleModule,
  ],
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
