import { LEGAL_GOVERNING_EMIRATE } from "@/lib/legal/legal-status";
import { p, type LegalText } from "@/lib/legal/legal-document";

/** Terms for the pages and links clients use: quotations, proformas, payment and messages. A draft. */
export const TERMS_OF_SERVICE: LegalText = {
  title: "Terms of service",
  summary:
    "The terms for using the links, documents and messages we send you from our client platform.",
  sections: [
    {
      id: "who-we-are",
      heading: "Who we are and what this covers",
      blocks: [
        p(
          "These terms cover the client platform of the firm named under Contact at the end of this page. They apply when you open a quotation or proforma link from us, accept a quotation and sign it online, pay online, or receive emails and WhatsApp messages from us. In these terms, we and us mean that firm.",
        ),
      ],
    },
    {
      id: "links",
      heading: "Using the links we send you",
      blocks: [
        p(
          "Each link is meant for you. Please keep it private and do not share it. We may switch a link off at any time, for example when a quotation is replaced or expires.",
        ),
      ],
    },
    {
      id: "accepting",
      heading: "Accepting a quotation and signing online",
      blocks: [
        p(
          "When you accept a quotation online, you agree to the services, prices and conditions written in it. You sign by typing your name and drawing your signature. We keep a record of your acceptance: your name, your signature, the time and your IP address. We treat this electronic signature as your agreement, as far as the law allows. If you prefer, you can sign a printed copy and send it back to us.",
        ),
      ],
    },
    {
      id: "payments",
      heading: "Payments",
      blocks: [
        p(
          "Online payments are processed by Stripe. The amounts and VAT are as shown on the quotation or proforma. Refunds are handled by us, case by case, under what we agreed with you.",
        ),
      ],
    },
    {
      id: "privacy",
      heading: "Your information",
      blocks: [
        p(
          "We handle your personal data as set out in our Privacy policy.",
        ),
      ],
    },
    {
      id: "messages",
      heading: "Messages",
      blocks: [
        p(
          "We may email you, and message you on WhatsApp when it is in use, about your quotations, payments, documents we need and the services we provide. You can ask us to stop optional messages at any time using the contact details below. We will still send messages that we need to send to provide the service or meet the law.",
        ),
      ],
    },
    {
      id: "liability",
      heading: "Availability and liability",
      blocks: [
        p(
          "We work to keep the platform available, but it may sometimes be unavailable, for example for maintenance. To the extent the law allows, we are not liable for indirect losses, and our liability for any claim is limited to the fees you paid us for the service the claim relates to.",
        ),
      ],
      draftNote:
        "The firm's legal adviser confirms this limit of liability before approving.",
    },
    {
      id: "law",
      heading: "Governing law and courts",
      blocks: [
        p(
          `These terms are governed by the laws of the United Arab Emirates. The courts of the Emirate of ${LEGAL_GOVERNING_EMIRATE} decide any dispute about them.`,
        ),
      ],
      draftNote:
        "The firm's legal adviser confirms the governing law and courts (Ajman, outside DIFC and ADGM).",
    },
    {
      id: "changes",
      heading: "Changes to these terms",
      blocks: [
        p(
          "We may update these terms. The effective date at the top of the page shows when this version took effect.",
        ),
      ],
    },
    {
      id: "contact",
      heading: "Contact",
      contact: true,
      blocks: [p("If you have a question about these terms, contact us:")],
    },
  ],
};

