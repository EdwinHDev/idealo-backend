import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Upload } from './entities/upload.entity';
import { ALLOWED_MIME_TYPES, AllowedFileConfig } from './types/upload.types';
import { randomUUID } from 'crypto';
import { extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import * as fs from 'fs/promises';
import { Role } from '../user/types';

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);

  constructor(
    @InjectRepository(Upload)
    private readonly uploadRepository: Repository<Upload>,
  ) {}

  /**
   * Validates a single file against MIME types and size limits.
   */
  private validateFile(file: Express.Multer.File): AllowedFileConfig {
    if (!file) {
      throw new BadRequestException('No se ha proporcionado ningún archivo.');
    }

    let mimeType = file.mimetype ? file.mimetype.toLowerCase() : '';
    if (!ALLOWED_MIME_TYPES[mimeType] || mimeType === 'application/octet-stream') {
      const ext = extname(file.originalname).toLowerCase();
      if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
      else if (ext === '.png') mimeType = 'image/png';
      else if (ext === '.webp') mimeType = 'image/webp';
      else if (ext === '.gif') mimeType = 'image/gif';
      else if (ext === '.heic' || ext === '.heif') mimeType = 'image/jpeg';
    }

    const mimeConfig = ALLOWED_MIME_TYPES[mimeType];
    if (!mimeConfig) {
      throw new BadRequestException(
        `El tipo de archivo (${file.mimetype || 'desconocido'}) no está permitido.`,
      );
    }

    if (file.size > mimeConfig.maxSize) {
      const maxSizeMB = mimeConfig.maxSize / (1024 * 1024);
      throw new BadRequestException(
        `El archivo ${file.originalname} excede el límite de tamaño permitido para su tipo (${maxSizeMB} MB).`,
      );
    }

    return mimeConfig;
  }

  /**
   * Uploads a single file, saves to disk, and stores metadata in DB.
   */
  async uploadSingle(
    file: Express.Multer.File,
    userId: string,
  ): Promise<Upload> {
    const config = this.validateFile(file);

    const uploadDir = join(process.cwd(), 'uploads');
    if (!existsSync(uploadDir)) {
      mkdirSync(uploadDir, { recursive: true });
    }

    const fileExt = extname(file.originalname);
    const fileName = `${randomUUID()}${fileExt}`;
    const filePath = join(uploadDir, fileName);

    try {
      // Save file physically to disk
      await fs.writeFile(filePath, file.buffer);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      this.logger.error(`Error guardando archivo en disco: ${errMsg}`);
      throw new BadRequestException(
        'No se pudo guardar el archivo en el servidor.',
      );
    }

    const fileUrl = `/uploads/${fileName}`;

    const upload = this.uploadRepository.create({
      originalName: file.originalname,
      fileName,
      mimeType: file.mimetype,
      fileType: config.fileType,
      size: file.size,
      path: `uploads/${fileName}`,
      url: fileUrl,
      userId,
    });

    return await this.uploadRepository.save(upload);
  }

  /**
   * Uploads multiple files. Performs validation on all first, then saves.
   */
  async uploadMultiple(
    files: Express.Multer.File[],
    userId: string,
  ): Promise<Upload[]> {
    if (!files || files.length === 0) {
      throw new BadRequestException('No se han proporcionado archivos.');
    }

    // Step 1: Validate all files first
    const configs = files.map((file) => ({
      file,
      config: this.validateFile(file),
    }));

    const uploadDir = join(process.cwd(), 'uploads');
    if (!existsSync(uploadDir)) {
      mkdirSync(uploadDir, { recursive: true });
    }

    const savedUploads: Upload[] = [];

    // Step 2: Save files to disk and DB
    for (const { file, config } of configs) {
      const fileExt = extname(file.originalname);
      const fileName = `${randomUUID()}${fileExt}`;
      const filePath = join(uploadDir, fileName);

      try {
        await fs.writeFile(filePath, file.buffer);
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Error guardando archivo múltiple en disco: ${errMsg}`,
        );
        // Clean up previously saved files in this request to avoid garbage accumulation
        for (const saved of savedUploads) {
          try {
            await fs.unlink(join(process.cwd(), saved.path));
          } catch (cleanupErr) {
            const cleanupErrMsg =
              cleanupErr instanceof Error
                ? cleanupErr.message
                : String(cleanupErr);
            this.logger.error(
              `Error limpiando archivo ${saved.path}: ${cleanupErrMsg}`,
            );
          }
        }
        throw new BadRequestException(
          'Error al guardar uno de los archivos en el servidor.',
        );
      }

      const fileUrl = `/uploads/${fileName}`;

      const upload = this.uploadRepository.create({
        originalName: file.originalname,
        fileName,
        mimeType: file.mimetype,
        fileType: config.fileType,
        size: file.size,
        path: `uploads/${fileName}`,
        url: fileUrl,
        userId,
      });

      const savedUpload = await this.uploadRepository.save(upload);
      savedUploads.push(savedUpload);
    }

    return savedUploads;
  }

  /**
   * Deletes a file registry from DB and physical file from disk.
   * Restricts operation to the owner or Admin.
   */
  async deleteFile(
    id: string,
    currentUser: { sub: string; role: Role },
  ): Promise<{ message: string }> {
    const upload = await this.uploadRepository.findOne({
      where: { id },
    });

    if (!upload) {
      throw new NotFoundException(`El archivo con ID ${id} no existe.`);
    }

    // Authorization check: User must be owner or Admin
    if (upload.userId !== currentUser.sub && currentUser.role !== Role.ADMIN) {
      throw new ForbiddenException(
        'No tienes permisos para eliminar este archivo.',
      );
    }

    // Delete record from DB
    await this.uploadRepository.remove(upload);

    // Delete file physically from disk
    const fullPath = join(process.cwd(), upload.path);
    try {
      await fs.unlink(fullPath);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `El archivo físico no existía o no pudo ser eliminado en ${fullPath}: ${errMsg}`,
      );
    }

    return { message: 'Archivo eliminado correctamente.' };
  }

  /**
   * Deletes multiple file registries from DB and physical files from disk.
   * Restricts operation to the owner of all files or Admin.
   */
  async deleteMultipleFiles(
    ids: string[],
    currentUser: { sub: string; role: Role },
  ): Promise<{ message: string; deletedCount: number }> {
    if (!ids || ids.length === 0) {
      throw new BadRequestException('No se han proporcionado IDs de archivo.');
    }

    const uploads = await this.uploadRepository.findBy({ id: In(ids) });

    if (uploads.length === 0) {
      throw new NotFoundException(
        'No se encontraron los archivos especificados.',
      );
    }

    // Authorization check: Must own all requested files or be an Admin
    for (const upload of uploads) {
      if (
        upload.userId !== currentUser.sub &&
        currentUser.role !== Role.ADMIN
      ) {
        throw new ForbiddenException(
          `No tienes permisos para eliminar el archivo con ID ${upload.id}.`,
        );
      }
    }

    // Remove from database
    await this.uploadRepository.remove(uploads);

    // Remove physically from disk
    let deletedCount = 0;
    for (const upload of uploads) {
      const fullPath = join(process.cwd(), upload.path);
      try {
        await fs.unlink(fullPath);
        deletedCount++;
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `El archivo físico no existía o no pudo ser eliminado en ${fullPath}: ${errMsg}`,
        );
      }
    }

    return {
      message: 'Archivos eliminados correctamente.',
      deletedCount,
    };
  }
}
