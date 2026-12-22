import { Injectable } from '@nestjs/common';
import type { PaymentSubject, SubjectKind } from './online-payments.types';

/**
 * What can be paid for, by kind (plan 19b, 5.2). Gateway, settle, webhook and
 * timer know a subject only through this port, so a proforma joined in feature
 * 20 by registering a second kind. Same pattern as `ReminderRegistry`.
 */
@Injectable()
export class PaymentSubjectRegistry {
  private readonly subjects = new Map<SubjectKind, PaymentSubject>();

  register(kind: SubjectKind, subject: PaymentSubject): void {
    this.subjects.set(kind, subject);
  }

  /** Every registered kind, for reading the first-payment group. */
  all(): [SubjectKind, PaymentSubject][] {
    return [...this.subjects.entries()];
  }

  get(kind: SubjectKind): PaymentSubject {
    const subject = this.subjects.get(kind);
    if (subject === undefined) {
      throw new Error(`No payment subject registered for ${kind}`);
    }
    return subject;
  }
}
