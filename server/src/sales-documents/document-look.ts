import type { PricingStyle } from '../document-html/content';

/**
 * The brand look a proforma borrows (plan 20, 5.6): colours, pricing style and
 * the three images that are not part of the quotation's cover. Taken from the
 * accepted quotation's own template copy, else the company's default template.
 */
export type DocumentLook = {
  theme: {
    primaryColor: string;
    accentColor: string;
    pricingStyle: PricingStyle;
  };
  images: {
    watermark: string | null;
    footerStrip: string | null;
    qrCode: string | null;
  };
};
