import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
} from 'class-validator';
import { IdentityType } from '../../user/types';
import { IsValidVenezuelanIdentity } from '../../user/decorators';

export class LoginDto {
  @IsEnum(IdentityType)
  identityType: IdentityType;

  @IsNumber()
  @IsPositive()
  @Min(1)
  @IsValidVenezuelanIdentity('identityType')
  identity: number;

  @IsString()
  @IsNotEmpty()
  password: string;

  @IsEnum(['WEB', 'APP'])
  @IsOptional()
  origin?: 'WEB' | 'APP' = 'WEB';
}
