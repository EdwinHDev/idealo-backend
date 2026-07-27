import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { OrderItem } from './order-item.entity';
import { Customer } from '../../customer/entities/customer.entity';
import { OrderPayment } from './order-payment.entity';

@Entity('orders')
export class Order {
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
  clientName: string;

  @Column('text', {
    nullable: true,
  })
  phone: string | null;

  @Column('uuid', {
    nullable: true,
  })
  customerId: string | null;

  @ManyToOne(() => Customer, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'customerId' })
  customer: Customer | null;

  @Column('text', {
    nullable: true,
  })
  clientCedula: string | null;

  @Column('text', {
    nullable: false,
    default: 'pendiente',
  })
  status: 'pendiente' | 'completado' | 'cancelado';

  @Column('text', {
    nullable: false,
  })
  paymentMethod:
    | 'efectivo'
    | 'transferencia'
    | 'pago_movil'
    | 'divisa'
    | 'otros';

  @Column('numeric', {
    nullable: false,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  total: number;

  @Column('numeric', {
    nullable: false,
    default: 0,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  advancePayment: number;

  @Column('text', {
    nullable: false,
    default: 'debt',
  })
  paymentStatus: 'paid' | 'debt';

  @Column('numeric', {
    nullable: true,
    transformer: {
      to: (value: number | null) => value,
      from: (value: string | null) => (value !== null ? Number(value) : null),
    },
  })
  exchangeRate: number | null;

  @Column('numeric', {
    nullable: true,
    transformer: {
      to: (value: number | null) => value,
      from: (value: string | null) => (value !== null ? Number(value) : null),
    },
  })
  totalVES: number | null;

  @Column('text', {
    nullable: true,
  })
  notes: string | null;

  @Column('text', {
    nullable: true,
  })
  referenceImageUrl: string | null;

  @Column('uuid', {
    nullable: false,
  })
  createdById: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'createdById' })
  createdBy: User;

  @OneToMany(() => OrderItem, (item) => item.order, { cascade: true })
  items: OrderItem[];

  @OneToMany(() => OrderPayment, (payment) => payment.order, { cascade: true })
  payments: OrderPayment[];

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
