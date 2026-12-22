/** The client's proforma answers (plan 20, 4.5), mirrored in client/src/types/index.ts. */
import type { PublicSeller } from '../../quotations/online/public.types';

export type PublicProforma =
  | {
      state: 'OPEN';
      number: string;
      seller: PublicSeller;
      clientName: string;
      /** YYYY-MM-DD. */
      issuedOn: string;
      dueOn: string;
      overdue: boolean;
      /** "First month", "1 Jan 2027 to 31 Jan 2027"; null for one-time work. */
      periodText: string | null;
      currency: string;
      subtotal: string;
      vatAmount: string;
      total: string;
      vatRate: string;
      lines: {
        name: string;
        description: string | null;
        quantity: string;
        total: string;
      }[];
      /** As frozen in the document. Null: none printed. */
      bank: {
        accountName: string;
        bankName: string;
        iban: string;
        accountNumber: string | null;
        branch: string | null;
        swift: string | null;
      } | null;
      payment: {
        state: 'OFF' | 'READY' | 'PROCESSING' | 'PAID';
        testMode: boolean;
        /** Company day; the client is never told how or by whom it was marked. */
        paidOn: string | null;
      };
    }
  | { state: 'CANCELLED' | 'CLOSED'; number: string; seller: PublicSeller };
