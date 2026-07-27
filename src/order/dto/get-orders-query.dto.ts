import { IsOptional, IsString, IsEnum } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class GetOrdersQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(['pendiente', 'completado', 'cancelado'])
  status?: 'pendiente' | 'completado' | 'cancelado';

  @IsOptional()
  @IsString()
  searchTerm?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsEnum(['paid', 'debt'])
  paymentStatus?: 'paid' | 'debt';
}
