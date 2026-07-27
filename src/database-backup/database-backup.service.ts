import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import AdmZip from 'adm-zip';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import * as fs from 'fs/promises';

@Injectable()
export class DatabaseBackupService {
  private readonly logger = new Logger(DatabaseBackupService.name);

  constructor(private readonly dataSource: DataSource) {}

  /**
   * Helper function to extract only the filename from a URL or disk path.
   * E.g. "/uploads/abc.jpg" or "uploads/abc.jpg" -> "abc.jpg"
   */
  private extractFilename(urlOrPath: string | null | undefined): string | null {
    if (!urlOrPath) return null;
    const parts = urlOrPath.split('/');
    return parts[parts.length - 1] || null;
  }

  /**
   * Compiles the database records and active images, returning a ZIP buffer.
   */
  async generateBackup(): Promise<Buffer> {
    try {
      const zip = new AdmZip();
      const databaseData: Record<string, any[]> = {};
      const entities = this.dataSource.entityMetadatas;

      // 1. Fetch records for all entities registered in TypeORM
      for (const entity of entities) {
        const repository = this.dataSource.getRepository(entity.target);
        const data = await repository.find();
        databaseData[entity.name] = data;
      }

      // 2. Identify active images referenced in database records
      const activeFiles = new Set<string>();

      // Extract from User avatars
      if (databaseData['User']) {
        for (const user of databaseData['User']) {
          const filename = this.extractFilename(user.avatar);
          if (filename) activeFiles.add(filename);
        }
      }

      // Extract from Category images
      if (databaseData['Category']) {
        for (const cat of databaseData['Category']) {
          const filename = this.extractFilename(cat.image);
          if (filename) activeFiles.add(filename);
        }
      }

      // Extract from Article images
      if (databaseData['Article']) {
        for (const art of databaseData['Article']) {
          const filename = this.extractFilename(art.imageUrl);
          if (filename) activeFiles.add(filename);
        }
      }

      // 3. Package database.json
      const databaseJson = JSON.stringify(databaseData, null, 2);
      zip.addFile('database.json', Buffer.from(databaseJson, 'utf-8'));

      // 4. Package active physical files from `./uploads`
      const uploadsDir = join(process.cwd(), 'uploads');
      for (const filename of activeFiles) {
        const filePath = join(uploadsDir, filename);
        if (existsSync(filePath)) {
          zip.addLocalFile(filePath, 'uploads');
        }
      }

      return zip.toBuffer();
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      this.logger.error(`Error generando copia de seguridad: ${errMsg}`);
      throw new BadRequestException(
        'No se pudo generar la copia de seguridad de la base de datos.',
      );
    }
  }

  /**
   * Restores the database records and active physical files from a ZIP buffer,
   * then purges any orphaned image files.
   */
  async restoreBackup(zipBuffer: Buffer): Promise<{ message: string }> {
    let zip: AdmZip;
    try {
      zip = new AdmZip(zipBuffer);
    } catch (error) {
      throw new BadRequestException(
        'El archivo proporcionado no es un archivo ZIP válido.',
      );
    }

    // 1. Read database.json from ZIP
    const dbEntry = zip.getEntry('database.json');
    if (!dbEntry) {
      throw new BadRequestException(
        'El archivo de respaldo no contiene el archivo "database.json".',
      );
    }

    let databaseData: Record<string, any[]>;
    try {
      const dbDataJson = dbEntry.getData().toString('utf-8');
      databaseData = JSON.parse(dbDataJson);
    } catch (error) {
      throw new BadRequestException(
        'El archivo "database.json" dentro del respaldo está corrupto o tiene formato inválido.',
      );
    }

    // 2. Start safe database transaction
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Disable PostgreSQL foreign key constraints to prevent truncation and circular references issues
      await queryRunner.query("SET session_replication_role = 'replica';");

      const entities = this.dataSource.entityMetadatas;

      // Truncate all tables in database
      for (const entity of entities) {
        await queryRunner.query(
          `TRUNCATE TABLE "${entity.tableName}" CASCADE;`,
        );
      }

      // Repopulate tables with restored records
      // We use queryRunner.manager.getRepository(entity.target).insert() to bypass life-cycle hooks (e.g. password re-hashing)
      for (const entity of entities) {
        const records = databaseData[entity.name];
        if (records && records.length > 0) {
          const repository = queryRunner.manager.getRepository(entity.target);
          await repository.insert(records);
        }
      }

      // Re-enable PostgreSQL foreign key constraints
      await queryRunner.query("SET session_replication_role = 'origin';");

      // Commit the transaction
      await queryRunner.commitTransaction();
    } catch (error) {
      // Rollback transaction on failure to ensure zero corruption
      await queryRunner.rollbackTransaction();
      const errMsg = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Error restaurando base de datos relacional: ${errMsg}`,
      );
      throw new BadRequestException(
        `Fallo en la importación de datos relacionales: ${errMsg}`,
      );
    } finally {
      await queryRunner.release();
    }

    // 3. Extract physical images from ZIP to `./uploads`
    const uploadsDir = join(process.cwd(), 'uploads');
    if (!existsSync(uploadsDir)) {
      mkdirSync(uploadsDir, { recursive: true });
    }

    const zipEntries = zip.getEntries();
    for (const entry of zipEntries) {
      if (entry.entryName.startsWith('uploads/') && !entry.isDirectory) {
        const fileName = entry.entryName.replace('uploads/', '');
        const filePath = join(uploadsDir, fileName);
        try {
          await fs.writeFile(filePath, entry.getData());
        } catch (error) {
          this.logger.warn(
            `No se pudo extraer el archivo de imagen ${fileName}: ${error}`,
          );
        }
      }
    }

    // 4. Garbage Collection: Purge orphaned/unused physical images in `./uploads`
    await this.runGarbageCollection();

    return {
      message: 'Base de datos y archivos multimedia restaurados exitosamente.',
    };
  }

  /**
   * Scans `./uploads` and purges any file that is not referenced in active database columns.
   */
  async runGarbageCollection(): Promise<{ deletedCount: number }> {
    try {
      const uploadsDir = join(process.cwd(), 'uploads');
      if (!existsSync(uploadsDir)) {
        return { deletedCount: 0 };
      }

      // Read physical files on disk
      const filesInDisk = await fs.readdir(uploadsDir);

      // Query database records for currently active references
      const activeFiles = new Set<string>();

      // Fetch active references from User
      const userRepository = this.dataSource.getRepository('User');
      const users = await userRepository.find({
        select: { avatar: true },
      });
      for (const u of users) {
        const filename = this.extractFilename((u as any).avatar);
        if (filename) activeFiles.add(filename);
      }

      // Fetch active references from Category
      const categoryRepository = this.dataSource.getRepository('Category');
      const categories = await categoryRepository.find({
        select: { image: true },
      });
      for (const c of categories) {
        const filename = this.extractFilename((c as any).image);
        if (filename) activeFiles.add(filename);
      }

      // Fetch active references from Article
      const articleRepository = this.dataSource.getRepository('Article');
      const articles = await articleRepository.find({
        select: { imageUrl: true },
      });
      for (const a of articles) {
        const filename = this.extractFilename((a as any).imageUrl);
        if (filename) activeFiles.add(filename);
      }

      // Identify and physically delete orphan files
      let deletedCount = 0;
      for (const filename of filesInDisk) {
        // Skip hidden or system files
        if (filename.startsWith('.')) continue;

        if (!activeFiles.has(filename)) {
          const filePath = join(uploadsDir, filename);
          try {
            await fs.unlink(filePath);
            deletedCount++;
          } catch (error) {
            this.logger.warn(
              `No se pudo borrar el archivo huérfano ${filename}: ${error}`,
            );
          }
        }
      }

      this.logger.log(
        `Depuración de imágenes completada. Se eliminaron ${deletedCount} archivos huérfanos.`,
      );
      return { deletedCount };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Error en la depuración de archivos huérfanos (Garbage Collector): ${errMsg}`,
      );
      return { deletedCount: 0 };
    }
  }
}
