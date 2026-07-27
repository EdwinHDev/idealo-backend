import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsArray,
  ValidateNested,
  IsNumber,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateInventoryBatchItemDto {
  @IsUUID()
  @IsNotEmpty()
  articleId: string;

  @IsNumber()
  @IsOptional()
  @Min(0)
  initialQuantity?: number;

  @IsNumber()
  @Min(0)
  costPrice: number;

  @IsNumber()
  @Min(0)
  sellingPrice: number;
}

export class CreateInventoryBatchDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsIn(['PHYSICAL', 'SERVICE'])
  type: 'PHYSICAL' | 'SERVICE';

  @IsString()
  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED'])
  status?: 'DRAFT' | 'PUBLISHED';

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateInventoryBatchItemDto)
  items: CreateInventoryBatchItemDto[];
}
