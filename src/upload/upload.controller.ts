import {
  Controller,
  Post,
  Delete,
  Param,
  Body,
  UseInterceptors,
  UploadedFile,
  UploadedFiles,
  ParseUUIDPipe,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { UploadService } from './upload.service';
import { Auth } from '../auth/decorators/auth.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { Role } from '../user/types';
import { BulkDeleteDto } from './dto/bulk-delete.dto';

@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  @Auth()
  @Post('single')
  @UseInterceptors(FileInterceptor('file'))
  uploadSingle(
    @UploadedFile() file: Express.Multer.File,
    @GetUser('sub') userId: string,
  ) {
    return this.uploadService.uploadSingle(file, userId);
  }

  @Auth()
  @Post('multiple')
  @UseInterceptors(FilesInterceptor('files', 10))
  uploadMultiple(
    @UploadedFiles() files: Express.Multer.File[],
    @GetUser('sub') userId: string,
  ) {
    return this.uploadService.uploadMultiple(files, userId);
  }

  @Auth()
  @Delete(':id')
  deleteFile(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() currentUser: { sub: string; role: Role },
  ) {
    return this.uploadService.deleteFile(id, currentUser);
  }

  @Auth()
  @Post('bulk-delete')
  deleteMultipleFiles(
    @Body() bulkDeleteDto: BulkDeleteDto,
    @GetUser() currentUser: { sub: string; role: Role },
  ) {
    return this.uploadService.deleteMultipleFiles(
      bulkDeleteDto.ids,
      currentUser,
    );
  }
}
