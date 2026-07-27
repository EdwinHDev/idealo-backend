import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsArray,
  ValidateNested,
  IsNumber,
  IsPositive,
} from 'class-validator';
import { Type } from 'class-transformer';

export class RawMaterialCompositionDto {
  @IsUUID()
  @IsNotEmpty()
  rawMaterialId: string;

  @IsNumber()
  @IsPositive()
  quantity: number;
}

export class ArticleCompositionDto {
  @IsUUID()
  @IsNotEmpty()
  componentId: string;

  @IsNumber()
  @IsPositive()
  quantity: number;
}

export class CreateArticleDto {
  @IsString()
  @IsNotEmpty()
  sku: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsIn(['PRODUCT', 'SERVICE', 'RAW_MATERIAL'])
  type: 'PRODUCT' | 'SERVICE' | 'RAW_MATERIAL';

  @IsString()
  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';

  @IsString()
  @IsOptional()
  imageUrl?: string;

  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RawMaterialCompositionDto)
  rawMaterials?: RawMaterialCompositionDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ArticleCompositionDto)
  components?: ArticleCompositionDto[];
}
