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
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateInternalConsumptionItemDto {
  @IsUUID()
  @IsNotEmpty()
  itemId: string;

  @IsNumber()
  @IsPositive()
  quantity: number;
}

export class CreateInternalConsumptionDto {
  @IsString()
  @IsIn(['test', 'sample', 'shrinkage', 'internal_use', 'other'])
  reason: 'test' | 'sample' | 'shrinkage' | 'internal_use' | 'other';

  @IsString()
  @IsIn(['article', 'raw_material'])
  type: 'article' | 'raw_material';

  @IsString()
  @IsOptional()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateInternalConsumptionItemDto)
  items: CreateInternalConsumptionItemDto[];
}
