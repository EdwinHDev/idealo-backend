import {
  BeforeInsert,
  BeforeUpdate,
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import * as bcrypt from 'bcrypt';
import { IdentityType, Role } from '../types';
import { CustomRole } from '../../role/entities/custom-role.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('text', {
    nullable: false,
  })
  firstName: string;

  @Column('text', {
    nullable: false,
  })
  lastName: string;

  @Column('enum', {
    enum: IdentityType,
    default: IdentityType.V,
  })
  identityType: IdentityType;

  @Column('numeric', {
    unique: true,
    nullable: false,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  identity: number;

  @Column('text', {
    nullable: true,
  })
  address: string;

  @Column('numeric', {
    unique: true,
    nullable: true,
    transformer: {
      to: (value: number | null | undefined) => value ?? null,
      from: (value: string | null) => (value !== null ? Number(value) : null),
    },
  })
  phone: number | null;

  @Column('text', {
    nullable: true,
  })
  avatar: string | null;

  @Column('text', {
    nullable: false,
  })
  password: string;

  @Column('text', {
    nullable: true,
  })
  hashedRefreshToken: string | null;

  @Column('enum', {
    enum: Role,
    nullable: false,
    default: Role.USER,
  })
  role: Role;

  @Column('uuid', {
    nullable: true,
  })
  roleId: string | null;

  @ManyToOne(() => CustomRole, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'roleId' })
  customRole: CustomRole | null;

  @Column('boolean', {
    default: true,
  })
  isActive: boolean;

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

  @BeforeInsert()
  @BeforeUpdate()
  beforeInsert() {
    if (
      this.password &&
      !this.password.startsWith('$2b$') &&
      !this.password.startsWith('$2a$')
    ) {
      this.password = bcrypt.hashSync(this.password, 10);
    }
  }
}
