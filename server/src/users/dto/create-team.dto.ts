import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';
import { TEAM_NAME_MAX_LENGTH } from '../../common/constants';
import { collapseSpaces } from '../../common/transforms';

export const TEAM_MEMBERS_MAX = 200;

export class CreateTeamDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, TEAM_NAME_MAX_LENGTH)
  name!: string;

  @IsUUID('4')
  managerId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TEAM_MEMBERS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  memberIds?: string[];
}
