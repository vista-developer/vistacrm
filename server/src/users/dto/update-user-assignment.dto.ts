import { IsOptional, IsUUID, ValidateIf } from 'class-validator';

export class UpdateUserAssignmentDto {
  @IsOptional()
  @IsUUID('4')
  companyRoleId?: string;

  /** `null` clears the team. */
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsUUID('4')
  teamId?: string | null;

  /** `null` clears the reporting manager. */
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsUUID('4')
  reportingManagerId?: string | null;
}
