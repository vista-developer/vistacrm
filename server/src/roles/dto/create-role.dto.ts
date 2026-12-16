import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { MODULE_COUNT } from '../../common/authorization/permission-action';
import { RolePermissionDto } from './role-permission.dto';

export function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateRoleDto {
  @Transform(trimString)
  @IsString()
  @Length(2, 80)
  name!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsArray()
  @ArrayMinSize(MODULE_COUNT)
  @ArrayMaxSize(MODULE_COUNT)
  @ArrayUnique(
    (permission: RolePermissionDto | undefined) => permission?.module,
  )
  @ValidateNested({ each: true })
  @Type(() => RolePermissionDto)
  permissions!: RolePermissionDto[];
}
