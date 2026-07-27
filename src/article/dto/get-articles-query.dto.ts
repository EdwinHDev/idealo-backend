import { IsOptional, IsString, IsUUID, IsEnum } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class GetArticlesQueryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  searchTerm?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsEnum(['PRODUCT', 'SERVICE', 'RAW_MATERIAL'])
  type?: 'PRODUCT' | 'SERVICE' | 'RAW_MATERIAL';

  @IsOptional()
  @IsEnum(['PRODUCT', 'SERVICE', 'RAW_MATERIAL'])
  excludeType?: 'PRODUCT' | 'SERVICE' | 'RAW_MATERIAL';

  @IsOptional()
  @IsEnum(['active', 'inactive'])
  status?: 'active' | 'inactive';
}
