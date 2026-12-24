import { IsIn, IsOptional } from 'class-validator';
import { EXPORT_FORMATS, type ExportFormat } from '../../common/constants';

/** `GET /imports/<entity>/template` (plan 27, C2.2). */
export class ImportTemplateDto {
  @IsOptional()
  @IsIn(EXPORT_FORMATS, { message: 'Choose a valid file format' })
  format: ExportFormat = 'csv';
}
