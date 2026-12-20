/** The sample client and lines of a template preview (plan 19a, 5.2). Plain data, no money maths. */
export const SAMPLE_CLIENT = {
  name: 'Sample Trading LLC',
  attention: 'Sample Contact',
  city: 'Dubai',
  country: 'AE',
} as const;

export const SAMPLE_LINES = [
  {
    name: 'Accounting & Bookkeeping',
    description: null,
    quantity: '1',
    unitPrice: '2000.00',
  },
  {
    name: 'VAT return filing',
    description: null,
    quantity: '1',
    unitPrice: '500.00',
  },
] as const;
