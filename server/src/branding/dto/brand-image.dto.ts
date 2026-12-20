import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { BRAND_IMAGES_LIST_MAX_LIMIT } from '../../common/constants';
import { LIBRARY_KINDS } from '../brand-image-rules';

const KIND_MESSAGE = 'Choose an image type';

export class ListBrandImagesDto {
  @IsOptional()
  @IsIn(LIBRARY_KINDS, { message: KIND_MESSAGE })
  kind?: (typeof LIBRARY_KINDS)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(BRAND_IMAGES_LIST_MAX_LIMIT)
  limit: number = 50;
}

export class UploadBrandImageQueryDto {
  @IsIn(LIBRARY_KINDS, { message: KIND_MESSAGE })
  kind!: (typeof LIBRARY_KINDS)[number];
}
