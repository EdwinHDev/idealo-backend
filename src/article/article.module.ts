import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArticleService } from './article.service';
import { ArticleController } from './article.controller';
import { Article } from './entities/article.entity';
import { ArticleRawMaterial } from './entities/article-raw-material.entity';
import { ArticleComponent } from './entities/article-component.entity';
import { CategoryModule } from '../category/category.module';
import { RawMaterialModule } from '../raw-material/raw-material.module';
import { AuthModule } from '../auth/auth.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Article, ArticleRawMaterial, ArticleComponent]),
    CategoryModule,
    RawMaterialModule,
    AuthModule,
    UserModule,
  ],
  controllers: [ArticleController],
  providers: [ArticleService],
  exports: [ArticleService],
})
export class ArticleModule {}
