import {
  Controller,
  Get,
  Post,
  UseInterceptors,
  UploadedFile,
  Res,
  BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { DatabaseBackupService } from './database-backup.service';
import { Auth } from '../auth/decorators/auth.decorator';
import { Role } from '../user/types';

@Controller('database')
@Auth(Role.ADMIN)
export class DatabaseBackupController {
  constructor(private readonly backupService: DatabaseBackupService) {}

  @Get('backup')
  async downloadBackup(@Res() res: Response) {
    const zipBuffer = await this.backupService.generateBackup();

    const timestamp = new Date()
      .toISOString()
      .replace(/T/, '-')
      .replace(/\..+/, '')
      .replace(/:/g, '');

    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename=backup-idealo-${timestamp}.zip`,
      'Content-Length': zipBuffer.length,
    });

    res.end(zipBuffer);
  }

  @Post('restore')
  @UseInterceptors(FileInterceptor('file'))
  async uploadRestore(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException(
        'No se ha proporcionado el archivo de respaldo.',
      );
    }
    return await this.backupService.restoreBackup(file.buffer);
  }
}
