import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm';
import { Category } from '../../category/entities/category.entity';
import { User } from '../../user/entities/user.entity';
import { ArticleRawMaterial } from './article-raw-material.entity';
import { ArticleComponent } from './article-component.entity';

@Entity('articles')
export class Article {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('text', {
    nullable: false,
    unique: true,
  })
  sku: string;

  @Column('text', {
    nullable: false,
  })
  name: string;

  @Column('text', {
    nullable: true,
  })
  description: string | null;

  @Column('text', {
    nullable: false,
  })
  type: 'PRODUCT' | 'SERVICE' | 'RAW_MATERIAL';

  @Column('text', {
    nullable: false,
    default: 'active',
  })
  status: 'active' | 'inactive';

  @Column('text', {
    nullable: true,
  })
  imageUrl: string | null;

  @Column('uuid', {
    nullable: true,
  })
  categoryId: string | null;

  @ManyToOne(() => Category, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'categoryId' })
  category: Category | null;

  @Column('uuid', {
    nullable: false,
  })
  createdById: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'createdById' })
  createdBy: User;

  @OneToMany(() => ArticleRawMaterial, (arm) => arm.article, { cascade: true })
  rawMaterials: ArticleRawMaterial[];

  @OneToMany(() => ArticleComponent, (ac) => ac.parent, { cascade: true })
  components: ArticleComponent[];

  @Column({
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @Column({
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  updatedAt: Date;
}
