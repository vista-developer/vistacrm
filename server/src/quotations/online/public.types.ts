import type { BillingInterval } from '../../generated/prisma/client';
import type { PublicNextStep } from '../../sales-documents/first-proforma.registry';

/** The public answers (plan 19b, 4.5), mirrored in client/src/types/index.ts. */
export type PublicSeller = {
  name: string;
  email: string | null;
  phone: string | null;
};

export type PublicQuotation =
  | {
      state: 'EXPIRED' | 'REPLACED' | 'CLOSED';
      number: string;
      seller: PublicSeller;
    }
  | {
      state: 'OPEN' | 'ACCEPTED';
      number: string;
      version: number;
      seller: PublicSeller;
      clientName: string;
      /** YYYY-MM-DD. */
      validUntil: string;
      currency: string;
      billingInterval: BillingInterval;
      lines: {
        name: string;
        description: string | null;
        quantity: string;
        total: string;
      }[];
      subtotal: string;
      vatRate: string;
      vatAmount: string;
      total: string;
      /** The document shows a package comparison. */
      showsPackages: boolean;
      /** The sentence to tick. Null once accepted. */
      statement: string | null;
      acceptedAt: string | null;
      signedBy: string | null;
      canDownloadSigned: boolean;
      payment: PublicNextStep;
    };

/** A file ready to stream. */
export type PublicFile = { content: Buffer; filename: string };
