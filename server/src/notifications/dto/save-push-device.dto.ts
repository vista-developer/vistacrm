import { Transform, Type } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  PUSH_ENDPOINT_MAX_LENGTH,
  PUSH_LABEL_MAX_LENGTH,
} from '../../common/constants';
import { IsPushEndpoint } from './is-push-endpoint.decorator';

export class PushKeysDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{86,88}={0,2}$/)
  p256dh!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{22,24}={0,2}$/)
  auth!: string;
}

export class SavePushDeviceDto {
  @IsString()
  @MaxLength(PUSH_ENDPOINT_MAX_LENGTH)
  @IsUrl({
    protocols: ['https'],
    require_protocol: true,
    require_tld: true,
    allow_underscores: false,
  })
  @IsPushEndpoint()
  endpoint!: string;

  @ValidateNested()
  @Type(() => PushKeysDto)
  keys!: PushKeysDto;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, PUSH_LABEL_MAX_LENGTH)
  @Matches(/^[^\p{Cc}]*$/u)
  label?: string;
}
