import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { envs } from './config';
import { UserModule } from './user/user.module';
import { SeedModule } from './seed/seed.module';
import { AuthModule } from './auth/auth.module';
import { UploadModule } from './upload/upload.module';
import { RoleModule } from './role/role.module';
import { RawMaterialModule } from './raw-material/raw-material.module';
import { ActivityLogModule } from './activity-log/activity-log.module';
import { CategoryModule } from './category/category.module';
import { ArticleModule } from './article/article.module';
import { InventoryModule } from './inventory/inventory.module';
import { OrderModule } from './order/order.module';
import { InternalConsumptionModule } from './internal-consumption/internal-consumption.module';
import { CustomerModule } from './customer/customer.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DatabaseBackupModule } from './database-backup/database-backup.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([]), // Empty forFeature if needed
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: envs.dbHost,
      port: Number(envs.dbPort),
      database: envs.dbName,
      username: envs.dbUsername,
      password: envs.dbPassword,
      autoLoadEntities: true,
      synchronize: true,
      retryAttempts: 10,
      retryDelay: 3000,
    }),
    UserModule,
    SeedModule,
    AuthModule,
    UploadModule,
    RoleModule,
    RawMaterialModule,
    ActivityLogModule,
    CategoryModule,
    ArticleModule,
    InventoryModule,
    OrderModule,
    InternalConsumptionModule,
    CustomerModule,
    DashboardModule,
    DatabaseBackupModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
