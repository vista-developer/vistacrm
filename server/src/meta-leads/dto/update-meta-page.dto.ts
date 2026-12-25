import { IsBoolean } from 'class-validator';

export class UpdateMetaPageDto {
  @IsBoolean({ message: 'Choose on or off' })
  selected!: boolean;
}
