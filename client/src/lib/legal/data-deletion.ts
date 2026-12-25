import { list, p, type LegalText } from "@/lib/legal/legal-document";

/** The "Delete my data" page text. The request form and the Meta status block sit under it. */
export const DATA_DELETION: LegalText = {
  title: "Delete my data",
  summary:
    "How to ask us to delete the personal data we hold about you.",
  sections: [
    {
      id: "who-can-ask",
      heading: "Who can ask",
      blocks: [
        p(
          "Anyone whose details we hold can ask us to delete them: people who filled in one of our forms, contacts at client companies, and clients themselves.",
        ),
      ],
    },
    {
      id: "what-we-need",
      heading: "What we need from you",
      blocks: [
        p(
          "So that we can find your data, tell us your full name, your email address, your phone number and, if you can, your company. The form below prepares an email to us with these details. We do not store what you type here.",
        ),
      ],
    },
    {
      id: "what-we-keep",
      heading: "What we cannot delete",
      blocks: [
        p(
          "The law requires us to keep some records for a set period, for example tax invoices and accounting records. We keep those for the required period and then delete them. Everything else we are free to delete, we delete.",
        ),
      ],
    },
    {
      id: "how-long",
      heading: "How long it takes",
      blocks: [
        p(
          "We confirm that we received your request and answer within the time the law sets.",
        ),
      ],
    },
    {
      id: "facebook",
      heading: "If Facebook sent you here",
      blocks: [
        p("When you remove our app from your Facebook account:"),
        list(
          "We delete the Facebook sign-in details we stored for you.",
          "Leads that a person filled in on one of our forms are the firm's records of an enquiry, not data about the Facebook account holder. They are not deleted by this step. Use the form below to ask us about them.",
        ),
      ],
    },
  ],
};
