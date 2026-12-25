/** A legal text as data, so the page component only lays it out (plan 28 section 5.17). */
export type LegalBlock =
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] };

export type LegalSection = {
  id: string;
  heading: string;
  blocks: LegalBlock[];
  /** Shown only while the text is a draft: what the firm or its adviser still has to confirm. */
  draftNote?: string;
  /** The firm's contact details are drawn under this section. */
  contact?: boolean;
};

export type LegalText = {
  title: string;
  summary: string;
  sections: LegalSection[];
};

export const p = (text: string): LegalBlock => ({ type: "paragraph", text });
export const list = (...items: string[]): LegalBlock => ({ type: "list", items });
