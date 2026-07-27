import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsArray,
  ValidateNested,
  IsNumber,
  IsPositive,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateOrderPaymentDto {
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

export class UpdateOrderDto {
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  clientName?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  clientCedula?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsNumber()
  @IsPositive()
  @IsOptional()
  exchangeRate?: number;

  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => UpdateOrderPaymentDto)
  payments?: UpdateOrderPaymentDto[];
}
