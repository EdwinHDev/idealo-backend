import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InternalConsumptionService } from './internal-consumption.service';
import { InternalConsumptionController } from './internal-consumption.controller';
import { InternalConsumption } from './entities/internal-consumption.entity';
import { InternalConsumptionItem } from './entities/internal-consumption-item.entity';
import { AuthModule } from '../auth/auth.module';
import { UserModule } from '../user/user.module';
import { ArticleModule } from '../article/article.module';
import { RawMaterialModule } from '../raw-material/raw-material.module';
import { InventoryModule } from '../inventory/inventory.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([InternalConsumption, InternalConsumptionItem]),
    AuthModule,
    UserModule,
    ArticleModule,
    RawMaterialModule,
    InventoryModule,
  ],
  controllers: [InternalConsumptionController],
  providers: [InternalConsumptionService],
  exports: [InternalConsumptionService],
})
export class InternalConsumptionModule {}
