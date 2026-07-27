import {
  IsNumber,
  Min,
  IsString,
  IsIn,
  IsOptional,
} from 'class-validator';

export class RegisterPaymentDto {
  @IsNumber()
  @Min(0)
  amount: number;

  @IsString()
  @IsOptional()
  @IsIn(['efectivo', 'transferencia', 'pago_movil', 'divisa', 'otros'])
  method?: 'efectivo' | 'transferencia' | 'pago_movil' | 'divisa' | 'otros';

  @IsString()
  @IsOptional()
  reference?: string | null;
}
