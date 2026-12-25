import { LEGAL_HOSTING_COUNTRY } from "@/lib/legal/legal-status";
import { list, p, type LegalText } from "@/lib/legal/legal-document";

const transfers = LEGAL_HOSTING_COUNTRY
  ? `Our platform is hosted in ${LEGAL_HOSTING_COUNTRY}. Meta and Stripe handle data on their own systems, which may be in other countries. Where personal data leaves the UAE, we rely on appropriate safeguards, such as the contract terms of the provider and the protections the law allows.`
  : "Our platform is stored with our hosting provider and may be held outside the UAE. Meta and Stripe handle data on their own systems, which may also be in other countries. Where personal data leaves the UAE, we rely on appropriate safeguards, such as the contract terms of the provider and the protections the law allows.";

/** The privacy policy, written for a finance, tax and accounting firm's client platform. A draft. */
export const PRIVACY_POLICY: LegalText = {
  title: "Privacy policy",
  summary:
    "How we collect, use and protect personal data on our client platform, under UAE Federal Decree-Law No. 45 of 2021 on the Protection of Personal Data.",
  sections: [
    {
      id: "who-we-are",
      heading: "Who we are",
      blocks: [
        p(
          "This policy covers the client platform of the firm named under Contact at the end of this page. It is the system we use to answer enquiries, prepare quotations and invoices, deliver accounting, tax and related services, and keep in touch with clients. In this policy, we and us mean that firm.",
        ),
        p("You can reach us about this policy at the address under Contact."),
      ],
    },
    {
      id: "what-we-collect",
      heading: "What we collect",
      blocks: [
        p("Depending on how you deal with us, we hold:"),
        list(
          "Enquiry details: your name, email, phone, company, job title and what you need, from our website forms, from Facebook and Instagram lead forms, or from lists we import.",
          "Contacts at client companies: names, roles, email addresses and phone numbers of the people we work with.",
          "Quotations, proforma invoices and your acceptance of them. When you accept a quotation online we keep your typed name, your drawn signature, the time and your IP address as the record of your signature.",
          "Tax invoice records issued from our accounting system: invoice number, date, amount and VAT.",
          "Payment records: amount, date and reference. Card details are handled by Stripe. We never see or store card numbers.",
          "Emails we send you, such as quotations, proformas and payment or document reminders.",
          "WhatsApp messages between you and us, when WhatsApp is in use.",
          "Notes and files our staff add while providing services to you, such as documents you send for accounting or tax work.",
          "Sign-in details of our own staff: name, work email and a securely stored password.",
        ),
      ],
      draftNote:
        "The firm confirms the stored e-signature fields and that WhatsApp is in use before approving.",
    },
    {
      id: "why-we-use-it",
      heading: "Why we use it",
      blocks: [
        p("We use personal data to:"),
        list(
          "answer your enquiries and follow up with you;",
          "prepare quotations and invoices and record what you agreed;",
          "provide the services you bought, such as bookkeeping, VAT, corporate tax and similar work;",
          "remind you about payments, documents we need and deadlines;",
          "keep the accounting and tax records the law requires;",
          "keep the platform secure and prevent misuse.",
        ),
      ],
    },
    {
      id: "legal-basis",
      heading: "Our legal basis",
      blocks: [
        p(
          "We process personal data under UAE Federal Decree-Law No. 45 of 2021 on the Protection of Personal Data. Our grounds are:",
        ),
        list(
          "to provide the service you asked for, or to carry out a contract with you;",
          "to meet legal obligations, for example tax and accounting record keeping;",
          "your consent where the law needs it, for example when you submit a lead form asking us to contact you.",
        ),
        p("Where we rely on your consent, you can withdraw it at any time."),
      ],
      draftNote:
        "The firm's legal adviser confirms this wording, including whether a free-zone regime such as DIFC or ADGM applies instead of the federal law.",
    },
    {
      id: "who-we-share-with",
      heading: "Who we share it with",
      blocks: [
        p("We share personal data only as far as we need to, with:"),
        list(
          "Meta, when you use a Facebook or Instagram lead form (and for WhatsApp, when in use);",
          "Stripe, when you pay online;",
          "our email provider, which delivers the emails we send;",
          "our hosting provider, which stores the platform;",
          "our professional advisers, and authorities when the law requires it.",
        ),
        p("We do not sell your personal data."),
      ],
    },
    {
      id: "security",
      heading: "How we keep it safe",
      blocks: [
        list(
          "Staff see only what their role needs.",
          "Connections to the platform are encrypted.",
          "Passwords are stored in a hashed form, never as plain text.",
          "The access keys we hold for Facebook and WhatsApp are stored encrypted.",
          "Changes to records are written to an audit log.",
          "The platform is backed up.",
        ),
        p(
          "No system is completely secure, so we cannot promise absolute protection, but we work to keep your data safe.",
        ),
      ],
    },
    {
      id: "how-long",
      heading: "How long we keep it",
      blocks: [
        p(
          "We keep personal data for as long as we need it for the purpose we collected it for, and for as long as UAE law requires us to keep accounting and tax records. When we no longer need it, we delete it or make it anonymous.",
        ),
      ],
      draftNote:
        "The firm fills in the retention period for each kind of record (for example tax invoices and client files) before approving.",
    },
    {
      id: "your-rights",
      heading: "Your rights",
      blocks: [
        p("You can ask us to:"),
        list(
          "tell you what personal data we hold about you and give you a copy;",
          "correct data that is wrong or incomplete;",
          "delete your data, where the law lets us;",
          "stop using your data, or object to how we use it;",
          "stop contacting you, if you gave consent.",
        ),
        p(
          "To ask, write to the privacy contact under Contact, or use the Delete my data page. We answer within the time the law sets. If you are not happy with our answer, you can complain to the UAE Data Office.",
        ),
      ],
    },
    {
      id: "cookies",
      heading: "Cookies",
      blocks: [
        p(
          "We use only the cookies the platform needs: to keep our staff signed in and to remember screen preferences such as the theme and layout. If you open a quotation or proforma link from us, no tracking cookies are set. When you pay online, Stripe's payment page sets its own cookies under Stripe's policy. We use no advertising or analytics cookies.",
        ),
      ],
    },
    {
      id: "transfers",
      heading: "Transfers outside the UAE",
      blocks: [p(transfers)],
      draftNote:
        "The firm confirms the hosting country, which is not known yet.",
    },
    {
      id: "changes",
      heading: "Changes to this policy",
      blocks: [
        p(
          "We may update this policy. The effective date at the top of the page shows when this version took effect. When we make an important change, we will say so on this page.",
        ),
      ],
    },
    {
      id: "contact",
      heading: "Contact",
      contact: true,
      blocks: [
        p(
          "For questions about this policy, or to use your rights, contact us:",
        ),
      ],
    },
  ],
};
