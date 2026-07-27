import {
  Column,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  JoinColumn,
} from 'typeorm';
import { FileType } from '../types/upload.types';
import { User } from '../../user/entities/user.entity';

@Entity('uploads')
export class Upload {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('text')
  originalName: string;

  @Column('text')
  fileName: string;

  @Column('text')
  mimeType: string;

  @Column('enum', {
    enum: FileType,
  })
  fileType: FileType;

  @Column('integer')
  size: number;

  @Column('text')
  path: string;

  @Column('text')
  url: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column('uuid')
  userId: string;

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
