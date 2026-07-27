import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { InternalConsumption } from './internal-consumption.entity';
import { Article } from '../../article/entities/article.entity';
import { InventoryBatchItem } from '../../inventory/entities/inventory-batch-item.entity';
import { RawMaterial } from '../../raw-material/entities/raw-material.entity';

@Entity('internal_consumption_items')
export class InternalConsumptionItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid', {
    nullable: false,
  })
  consumptionId: string;

  @ManyToOne(() => InternalConsumption, (consumption) => consumption.items, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'consumptionId' })
  consumption: InternalConsumption;

  @Column('numeric', {
    nullable: false,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  quantity: number;

  @Column('uuid', {
    nullable: true,
  })
  articleId: string | null;

  @ManyToOne(() => Article, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'articleId' })
  article: Article | null;

  @Column('uuid', {
    nullable: true,
  })
  rawMaterialId: string | null;

  @ManyToOne(() => RawMaterial, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'rawMaterialId' })
  rawMaterial: RawMaterial | null;

  /**
   * ID of the specific InventoryBatchItem that was deducted during FIFO processing.
   * Nullable for backward compatibility with historical records created before this field was added.
   */
  @Column('uuid', {
    nullable: true,
  })
  batchItemId: string | null;

  @ManyToOne(() => InventoryBatchItem, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'batchItemId' })
  batchItem: InventoryBatchItem | null;
}
