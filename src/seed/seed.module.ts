import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SeedService } from './seed.service';
import { SeedController } from './seed.controller';
import { UserModule } from '../user/user.module';
import { RoleModule } from '../role/role.module';
import { User } from '../user/entities/user.entity';

@Module({
  controllers: [SeedController],
  providers: [SeedService],
  imports: [UserModule, RoleModule, TypeOrmModule.forFeature([User])],
})
export class SeedModule {}
