import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  ValidateNested,
} from 'class-validator';
import { PREFERENCE_KINDS } from '../notification-kinds';
import type { NotificationKind } from '../notifications.types';

const MAX_ITEMS = 20;

export class NotificationPreferenceItemDto {
  @IsIn(PREFERENCE_KINDS)
  kind!: NotificationKind;

  @IsBoolean()
  inApp!: boolean;

  @IsBoolean()
  push!: boolean;
}

export class UpdateNotificationPreferencesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ITEMS)
  @ArrayUnique((item: NotificationPreferenceItemDto) => item.kind)
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceItemDto)
  items!: NotificationPreferenceItemDto[];
}
