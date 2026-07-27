import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { InventoryBatchItem } from './inventory-batch-item.entity';

@Entity('inventory_batches')
export class InventoryBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('text', {
    nullable: false,
  })
  name: string;

  @Column('text', {
    nullable: false,
    default: 'PHYSICAL',
  })
  type: 'PHYSICAL' | 'SERVICE';

  @Column('text', {
    nullable: false,
    default: 'DRAFT',
  })
  status: 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'DEPLETED' | 'ARCHIVED';

  @Column('uuid', {
    nullable: false,
  })
  createdById: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'createdById' })
  createdBy: User;

  @OneToMany(() => InventoryBatchItem, (item) => item.batch, { cascade: true })
  items: InventoryBatchItem[];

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
