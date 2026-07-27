import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsArray,
  ValidateNested,
  IsNumber,
  IsPositive,
  IsUUID,
  Min,
  IsISO8601,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateOrderItemDto {
  @IsUUID()
  @IsNotEmpty()
  articleId: string;

  @IsNumber()
  @IsPositive()
  quantity: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;
}

export class CreateOrderPaymentDto {
  @IsNumber()
  @Min(0)
  amount: number;

  @IsString()
  @IsIn(['efectivo', 'transferencia', 'pago_movil', 'divisa', 'otros'])
  method: 'efectivo' | 'transferencia' | 'pago_movil' | 'divisa' | 'otros';

  @IsString()
  @IsOptional()
  reference?: string | null;
}

export class CreateOrderDto {
  @IsString()
  @IsNotEmpty()
  clientName: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsUUID()
  @IsOptional()
  customerId?: string;

  @IsString()
  @IsOptional()
  clientCedula?: string;

  @IsString()
  @IsIn(['efectivo', 'transferencia', 'pago_movil', 'divisa', 'otros'])
  paymentMethod:
    | 'efectivo'
    | 'transferencia'
    | 'pago_movil'
    | 'divisa'
    | 'otros';

  @IsNumber()
  @Min(0)
  total: number;

  @IsNumber()
  @Min(0)
  advancePayment: number;

  @IsNumber()
  @IsPositive()
  @IsOptional()
  exchangeRate?: number;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  referenceImageUrl?: string;

  @IsISO8601()
  @IsOptional()
  createdAt?: string;

  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderPaymentDto)
  payments?: CreateOrderPaymentDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];
}
