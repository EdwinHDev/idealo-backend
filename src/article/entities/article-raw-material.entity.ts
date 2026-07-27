import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Article } from './article.entity';
import { RawMaterial } from '../../raw-material/entities/raw-material.entity';

@Entity('article_raw_materials')
export class ArticleRawMaterial {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid', {
    nullable: false,
  })
  articleId: string;

  @ManyToOne(() => Article, (article) => article.rawMaterials, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'articleId' })
  article: Article;

  @Column('uuid', {
    nullable: false,
  })
  rawMaterialId: string;

  @ManyToOne(() => RawMaterial, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'rawMaterialId' })
  rawMaterial: RawMaterial;

  @Column('numeric', {
    nullable: false,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  quantity: number;
}
