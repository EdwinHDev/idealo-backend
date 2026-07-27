import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { OrderItem } from './order-item.entity';
import { InventoryBatchItem } from '../../inventory/entities/inventory-batch-item.entity';

@Entity('order_batch_consumptions')
export class OrderBatchConsumption {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid', {
    nullable: false,
  })
  orderItemId: string;

  @ManyToOne(() => OrderItem, (oi) => oi.consumptions, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'orderItemId' })
  orderItem: OrderItem;

  @Column('uuid', {
    nullable: false,
  })
  batchItemId: string;

  @ManyToOne(() => InventoryBatchItem, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'batchItemId' })
  batchItem: InventoryBatchItem;

  @Column('numeric', {
    nullable: false,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  quantityConsumed: number;
}
