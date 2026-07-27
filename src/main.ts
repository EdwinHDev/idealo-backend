import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import { envs } from './config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';

process.env.TZ = 'UTC';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  // Create uploads directory if it doesn't exist
  const uploadsDir = join(process.cwd(), 'uploads');
  if (!existsSync(uploadsDir)) {
    mkdirSync(uploadsDir, { recursive: true });
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useStaticAssets(uploadsDir, {
    prefix: '/uploads/',
  });

  app.setGlobalPrefix('api/v1');

  app.enableCors();

  await app.listen(envs.port, '0.0.0.0');
  logger.log(`Application is running on: ${envs.hostApi}`);
}
void bootstrap();
