import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsUUID,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  HANDOVER_ENTITIES,
  REASSIGN_ENTITIES,
  REASSIGN_MAX_RECORDS,
  type HandoverEntity,
  type ReassignEntity,
} from '../../common/constants';

function lowerCaseUuid({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value;
}

class ReassignRecordDto {
  @IsUUID('4')
  @Transform(lowerCaseUuid)
  id!: string;

  @IsUUID('4')
  @Transform(lowerCaseUuid)
  ownerId!: string;
}

class EntityDto {
  @IsIn(REASSIGN_ENTITIES)
  entity!: ReassignEntity;
}

export class ReassignRecordsDto extends EntityDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(REASSIGN_MAX_RECORDS)
  @ArrayUnique((record: ReassignRecordDto | null) => record?.id)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ReassignRecordDto)
  records!: ReassignRecordDto[];

  @IsUUID('4')
  @Transform(lowerCaseUuid)
  newOwnerId!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  withContacts = false;
}

export class HandOverDto {
  @IsIn(HANDOVER_ENTITIES)
  entity!: HandoverEntity;

  @IsUUID('4')
  @Transform(lowerCaseUuid)
  fromUserId!: string;

  @IsUUID('4')
  @Transform(lowerCaseUuid)
  newOwnerId!: string;
}

export class OwnedSummaryDto {
  @IsUUID('4')
  @Transform(lowerCaseUuid)
  ownerId!: string;
}
