import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { InternalConsumptionItem } from './internal-consumption-item.entity';

@Entity('internal_consumptions')
export class InternalConsumption {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('text', {
    nullable: false,
    unique: true,
  })
  idShort: string;

  @Column('text', {
    nullable: false,
  })
  reason: 'test' | 'sample' | 'shrinkage' | 'internal_use' | 'other';

  @Column('text', {
    nullable: false,
  })
  type: 'article' | 'raw_material';

  @Column('text', {
    nullable: true,
  })
  notes: string | null;

  @Column('uuid', {
    nullable: false,
  })
  createdById: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'createdById' })
  createdBy: User;

  @OneToMany(() => InternalConsumptionItem, (item) => item.consumption, {
    cascade: true,
  })
  items: InternalConsumptionItem[];

  @Column({
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;
}
