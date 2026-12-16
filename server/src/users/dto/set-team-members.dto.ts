import { ArrayMaxSize, ArrayUnique, IsArray, IsUUID } from 'class-validator';
import { TEAM_MEMBERS_MAX } from './create-team.dto';

export class SetTeamMembersDto {
  @IsArray()
  @ArrayMaxSize(TEAM_MEMBERS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  userIds!: string[];
}
