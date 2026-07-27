import { IsOptional, IsString } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class GetRawMaterialsQueryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string;
}
