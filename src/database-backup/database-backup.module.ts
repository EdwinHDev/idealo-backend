import { Module } from '@nestjs/common';
import { DatabaseBackupController } from './database-backup.controller';
import { DatabaseBackupService } from './database-backup.service';
import { AuthModule } from '../auth/auth.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [AuthModule, UserModule],
  controllers: [DatabaseBackupController],
  providers: [DatabaseBackupService],
})
export class DatabaseBackupModule {}
