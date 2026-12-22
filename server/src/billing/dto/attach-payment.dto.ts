import { IsUUID } from 'class-validator';

export class AttachPaymentDto {
  @IsUUID('4')
  billingCycleId!: string;
}
