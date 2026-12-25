import { IsUUID } from 'class-validator';

export class SetMetaFallbackOwnerDto {
  @IsUUID('4', { message: 'Choose a person' })
  ownerId!: string;
}
