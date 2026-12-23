import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ASSIGNEE_MODULES, type AssigneeModule } from '../../common/constants';
import { toList, trimString } from '../../common/transforms';

export class AssigneeOptionsDto {
  @Transform(toList)
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(ASSIGNEE_MODULES, { each: true })
  modules!: AssigneeModule[];

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsUUID('4')
  excludeId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;
}
