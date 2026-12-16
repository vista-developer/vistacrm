import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { TEAM_NAME_MAX_LENGTH } from '../../common/constants';
import { collapseSpaces } from '../../common/transforms';

export class UpdateTeamDto {
  @IsOptional()
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, TEAM_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsUUID('4')
  managerId?: string;
}
