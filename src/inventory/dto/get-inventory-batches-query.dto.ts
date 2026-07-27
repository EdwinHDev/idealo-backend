import { IsOptional, IsString, IsEnum } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class GetInventoryBatchesQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(['PHYSICAL', 'SERVICE'])
  type?: 'PHYSICAL' | 'SERVICE';

  @IsOptional()
  @IsEnum(['DRAFT', 'PUBLISHED', 'PAUSED', 'DEPLETED', 'ARCHIVED'])
  status?: 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'DEPLETED' | 'ARCHIVED';

  @IsOptional()
  @IsString()
  search?: string;
}
