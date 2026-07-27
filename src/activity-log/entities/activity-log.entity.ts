import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';

@Entity('activity_logs')
export class ActivityLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid', { nullable: false })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column('text', { nullable: false })
  action: string; // 'CREATE' | 'UPDATE' | 'DELETE'

  @Column('text', { nullable: false })
  module: string; // e.g., 'raw-materials', 'users', 'roles'

  @Column('text', { nullable: true })
  resourceId: string | null;

  @Column('jsonb', { nullable: true })
  details: Record<string, any> | null;

  @CreateDateColumn({
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;
}
