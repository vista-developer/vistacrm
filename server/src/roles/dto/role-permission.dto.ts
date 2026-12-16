import { IsBoolean, IsEnum } from 'class-validator';
import {
  PermissionModule,
  PermissionScope,
} from '../../generated/prisma/client';

export class RolePermissionDto {
  @IsEnum(PermissionModule)
  module!: PermissionModule;

  @IsEnum(PermissionScope)
  scope!: PermissionScope;

  @IsBoolean()
  view!: boolean;

  @IsBoolean()
  create!: boolean;

  @IsBoolean()
  edit!: boolean;

  @IsBoolean()
  delete!: boolean;

  @IsBoolean()
  import!: boolean;

  @IsBoolean()
  export!: boolean;

  @IsBoolean()
  assign!: boolean;

  @IsBoolean()
  send!: boolean;

  @IsBoolean()
  configure!: boolean;
}
