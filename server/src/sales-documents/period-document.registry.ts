import { Injectable } from '@nestjs/common';

/**
 * The live proforma that bills one period, as billing and the reminder
 * resolvers need it (plan 23, 5.1). The proformas module fills it in; billing
 * reads it. Proformas never import billing.
 */
export type PeriodDocument = {
  billingCycleId: string;
  proformaId: string;
  number: string;
  /** YYYY-MM-DD. */
  dueOn: string;
  sentAt: Date | null;
  /** The client's link when one is active, else null. */
  linkUrl: string | null;
  /** The link takes a card payment. */
  payOnline: boolean;
  /** A card payment on the proforma is being confirmed. */
  processing: boolean;
  /** How many contacts the proforma was emailed to; 0 when sent by hand or unknown. */
  contactCount: number;
  /** The bank block printed on the document; null when it has none. */
  bank: {
    accountName: string;
    bankName: string;
    iban: string;
    swift: string | null;
  } | null;
  /** The proforma the period's automatic job made, if so. */
  automatic: boolean;
};

export type PeriodDocumentHandler = {
  /** The live `SENT` proforma joined to each period, for the periods that have one. */
  forPeriods(
    companyId: string,
    cycleIds: readonly string[],
  ): Promise<Map<string, PeriodDocument>>;
};

/** The one handler is registered by the proformas module; none registered means no documents. */
@Injectable()
export class PeriodDocumentRegistry {
  private handler: PeriodDocumentHandler | null = null;

  register(handler: PeriodDocumentHandler): void {
    this.handler = handler;
  }

  async forPeriods(
    companyId: string,
    cycleIds: readonly string[],
  ): Promise<Map<string, PeriodDocument>> {
    if (this.handler === null || cycleIds.length === 0) return new Map();
    return this.handler.forPeriods(companyId, cycleIds);
  }
}
