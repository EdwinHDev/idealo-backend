import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { InventoryBatch } from './inventory-batch.entity';
import { Article } from '../../article/entities/article.entity';

@Entity('inventory_batch_items')
export class InventoryBatchItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid', {
    nullable: false,
  })
  batchId: string;

  @ManyToOne(() => InventoryBatch, (batch) => batch.items, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'batchId' })
  batch: InventoryBatch;

  @Column('uuid', {
    nullable: false,
  })
  articleId: string;

  @ManyToOne(() => Article, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'articleId' })
  article: Article;

  @Column('numeric', {
    nullable: true,
    transformer: {
      to: (value: number | null | undefined) => value ?? null,
      from: (value: string | null) => (value !== null ? Number(value) : null),
    },
  })
  initialQuantity: number | null;

  @Column('numeric', {
    nullable: true,
    transformer: {
      to: (value: number | null | undefined) => value ?? null,
      from: (value: string | null) => (value !== null ? Number(value) : null),
    },
  })
  remainingQuantity: number | null;

  @Column('numeric', {
    nullable: false,
    default: 0,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  partialUnitsRemaining: number;

  @Column('numeric', {
    nullable: false,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  costPrice: number;

  @Column('numeric', {
    nullable: false,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  sellingPrice: number;

  soldQuantity?: number;

  internalConsumptionQuantity?: number;

  realizedRevenue?: number;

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
