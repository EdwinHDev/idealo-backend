import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Article } from './article.entity';

@Entity('article_components')
export class ArticleComponent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid', {
    nullable: false,
  })
  parentId: string;

  @ManyToOne(() => Article, (article) => article.components, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'parentId' })
  parent: Article;

  @Column('uuid', {
    nullable: false,
  })
  componentId: string;

  @ManyToOne(() => Article, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'componentId' })
  component: Article;

  @Column('numeric', {
    nullable: false,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  quantity: number;
}
