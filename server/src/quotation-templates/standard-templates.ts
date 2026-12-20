/**
 * The two standard quotation templates (plan 19a section 3), taken from the
 * firm's two Word quotations. Plain data: section ids are not here, `withFreshIds`
 * (quotation-snapshot.ts) gives every section a new uuid. No images are part
 * of a template; the firm uploads them in Settings. This file is the single
 * source: the seed (prisma/seed/standard-templates.ts) imports it.
 */
import type {
  PricingStyle,
  TemplateBlock,
  TemplateContent,
  TemplateSection,
} from '../document-html/content';

export type StandardBlock = TemplateBlock;
export type StandardSection = Omit<TemplateSection, 'id'>;
export type StandardTemplateContent = Omit<TemplateContent, 'sections'> & {
  sections: StandardSection[];
};

export type StandardTemplate = {
  name: string;
  description: string;
  isDefault: boolean;
  numberPrefix: string;
  primaryColor: string;
  accentColor: string;
  pricingStyle: PricingStyle;
  content: StandardTemplateContent;
};

const section = (
  kind: StandardSection['kind'],
  enabled: boolean,
  title: string | null,
  newPage: boolean,
  blocks: StandardBlock[] = [],
): StandardSection => ({
  kind,
  enabled,
  title,
  newPage,
  blocks,
  packageIds: [],
});

const heading = (level: 1 | 2 | 3, text: string): StandardBlock => ({
  type: 'heading',
  level,
  text,
});
const paragraph = (text: string): StandardBlock => ({
  type: 'paragraph',
  text,
});
const bullets = (...items: string[]): StandardBlock => ({
  type: 'bullets',
  items,
});

const ABOUT: StandardSection = section('ABOUT', true, '', true, [
  paragraph(
    "The UAE's vibrant economy is ripe with possibilities, and **Vista Global Corporate Group** is your key to unlocking them. We go beyond just providing services; we're your strategic partner, dedicated to architecting your success story.",
  ),
  paragraph(
    "We understand the complexities of establishing and growing a business in the UAE. That's why **Vista Global Corporate Group** offers comprehensive solutions tailored to your needs.",
  ),
  paragraph(
    'Our verticals are as diverse as they are integral to our mission. Each vertical is thoughtfully designed to address a specific aspect of your business journey, ensuring comprehensive support that aligns with your goals.',
  ),
  {
    type: 'labelled',
    items: [
      {
        label: 'Vista Accounting and Taxation',
        text: 'Expert solutions for your accounting, tax and compliance requirements, designed to support and drive your business growth.',
      },
      {
        label: 'Vista Properties',
        text: 'Your partner in navigating the Dubai real estate market with personalised and expert guidance for every need.',
      },
      {
        label: 'Vista Business Setup',
        text: 'Expert guidance for your Dubai business setup, covering everything from licensing and company registration to visa services and more.',
      },
      {
        label: 'V Club',
        text: 'Connect with like-minded professionals at our weekly networking sessions and build valuable relationships.',
      },
      {
        label: 'Vista Tours',
        text: "The world's first global business tour service, delivering exclusive insights into Dubai's business landscape.",
      },
      {
        label: 'Vista Business Centre',
        text: 'Modern, flexible workspaces with state-of-the-art amenities, bringing business ideas to life.',
      },
      {
        label: 'Vista HR Consultancy',
        text: 'Helping you build, manage, and retain top talent with tailored recruitment and workforce solutions.',
      },
      {
        label: 'Vista Cafeteria',
        text: 'Offering a comfortable and vibrant space for employees and visitors, serving fresh, healthy meals and snacks to fuel productivity.',
      },
      {
        label: 'The Vista Show',
        text: 'A thought-provoking podcast that brings insights from industry leaders across business, real estate, lifestyle, and market trends, keeping you informed and inspired.',
      },
    ],
  },
  paragraph(
    "At **Vista Global Corporate Group**, we're not just a service provider – we're a trusted advisor and committed partner. We'll work alongside our reputable clients, bringing their vision to life with exceptional service and a relentless pursuit of success.",
  ),
]);

const COVER = (): StandardSection => section('COVER', true, null, false);
const INTRO = (): StandardSection => section('INTRO', false, null, false);
const CLIENTS = (): StandardSection =>
  section('CLIENTS', true, 'Our Existing Clients', true);
const PRICING = (): StandardSection =>
  section('PRICING', true, 'Costing and Structure', false);
const PACKAGES = (): StandardSection => section('PACKAGES', false, null, false);
const SIGNATURE = (): StandardSection =>
  section('SIGNATURE', false, null, false);

const COVER_LABELS = {
  submittedToLabel: 'Submitted to',
  serviceLabel: 'Service :-',
};

const ACCOUNTING: StandardTemplate = {
  name: 'Accounting, VAT and Corporate Tax',
  description:
    'Accounting and bookkeeping, VAT registration and filing, corporate tax registration and filing',
  isDefault: true,
  numberPrefix: 'VAT',
  primaryColor: '#1E9E4F',
  accentColor: '#0B3D5C',
  pricingStyle: 'SIMPLE',
  content: {
    schema: 1,
    cover: COVER_LABELS,
    defaults: {
      serviceTitle:
        'Accounting and Bookkeeping, Tax Compliance (VAT Registration, Corporate Tax Registration, VAT Filing, Corporate Tax Filing)',
      contractPeriod: '12 months',
    },
    sections: [
      COVER(),
      INTRO(),
      ABOUT,
      CLIENTS(),
      section('SCOPE', true, 'Scope of Services', false, [
        heading(2, '1. Accounting & Bookkeeping'),
        heading(3, '1.1 Bookkeeping'),
        bullets(
          'Record day-to-day financial transactions.',
          'Maintain and update the general ledger and subsidiary ledgers.',
          'Classify income and expenses accurately using accounting software (e.g., QuickBooks, Zoho Books, Xero, Tally, etc.).',
          '**Monthly Transaction Limit:** Services are provided for up to 70 transactions per month. Any transactions beyond this limit may incur additional charges.',
        ),
        heading(3, '1.2 Bank and Petty Cash Reconciliation'),
        bullets(
          'Reconcile all bank accounts and petty cash balances on a monthly basis to ensure accuracy and integrity of financial records.',
        ),
        heading(3, '1.3 Quarterly Financial Reporting'),
        paragraph(
          'Provide the following financial reports on a quarterly basis:',
        ),
        bullets(
          'Profit & Loss Statement',
          'Balance Sheet',
          'Trial Balance',
          'Cash Flow Summary',
          'Receivables and Payables Report',
        ),
        { type: 'pageBreak' },
        heading(2, '2. VAT Compliance Services'),
        paragraph(
          "The Service Provider shall ensure the client's compliance with applicable VAT laws and regulations in the UAE:",
        ),
        heading(3, '2.1 VAT Registration'),
        bullets(
          "Assess the client's eligibility and obligation for VAT registration.",
          'Prepare and submit the VAT registration application to the Federal Tax Authority (FTA).',
          'Provide guidance on the appropriate type of registration (mandatory, voluntary, or group registration).',
        ),
        heading(3, '2.2 VAT Return Preparation & Filing'),
        bullets(
          'Collect and review VAT-related financial data and documentation on a quarterly basis.',
          'Prepare VAT returns in compliance with current VAT laws and regulations.',
          "File VAT returns through the client's FTA portal within the prescribed deadlines.",
        ),
        heading(3, '2.3 VAT Advisory & Support'),
        bullets(
          'Respond to routine VAT-related inquiries and provide general advisory support.',
          'Advise on VAT treatment for specific transactions (e.g., exempt supplies, zero-rated sales).',
        ),
        heading(2, '3. Corporate Tax Filing Services'),
        paragraph(
          'The Service Provider shall assist the client in fulfilling corporate tax obligations under the UAE Corporate Tax Law:',
        ),
        bullets(
          'Prepare and file the annual corporate tax return for one financial year.',
          'Ensure compliance with applicable tax regulations, deadlines, and documentation requirements.',
          'Coordinate with the client to gather necessary financial records and supporting information.',
        ),
      ]),
      section('RESPONSIBILITIES', true, 'Client Responsibilities', true, [
        paragraph(
          'The client shall provide all required documentation necessary for the corporate tax filing, including but not limited to:',
        ),
        bullets(
          'Valid Trade License',
          'Memorandum of Association (MOA)',
          'Invoices related to sales and/or purchases, if available',
          'Passport and Emirates ID (PDF)',
          'The client has to provide us with a bank statement at the end or beginning of every month, with a proper breakdown in Excel format, as otherwise we cannot tell where each payment comes from or goes to.',
        ),
        heading(2, 'Scope of Work – Audit Report'),
        paragraph(
          '**If required, the audit report will be quoted separately, depending on company revenue.**',
        ),
        paragraph(
          "To initiate and complete the audit report, the following documents will be required based on the client's financial records status:",
        ),
        heading(3, 'If Financials Are Ready'),
        paragraph('The client will provide:'),
        bullets(
          'Trade License',
          'Memorandum of Association (MOA)',
          'Passport and Emirates ID of the shareholders',
          'Corporate Tax Registration Certificate',
          'Trial Balance',
          'Balance Sheet',
          'Profit & Loss Statement',
        ),
        heading(3, 'If Financials Are Not Ready'),
        paragraph(
          'The client is requested to provide the necessary data for us to prepare the financials. The required documents include:',
        ),
        bullets(
          'Bank statements for the relevant financial year (January to December)',
          'Sales invoices for that year',
          'Purchase invoices (if any)',
        ),
        paragraph(
          'Once the above documents are received, we will proceed with preparing the financials (if needed) and then issue the audit report accordingly.',
        ),
      ]),
      section('TERMS', true, 'Proposed Terms and Conditions', false, [
        heading(3, '1. Contract Period'),
        bullets('The contract will be for {contractPeriod}.'),
        heading(3, '2. Payment Terms'),
        bullets(
          'The client shall make payments on a 6-monthly basis. An additional **AED 200 discount** will be offered if the full amount is paid upfront.',
        ),
      ]),
      PRICING(),
      PACKAGES(),
      SIGNATURE(),
    ],
  },
};

const AML: StandardTemplate = {
  name: 'AML Compliance',
  description:
    'AML/CFT compliance: risk assessment, policies, screening, KYC and goAML filing',
  isDefault: false,
  numberPrefix: 'VAT',
  primaryColor: '#1E9E4F',
  accentColor: '#0B3D5C',
  pricingStyle: 'SIMPLE',
  content: {
    schema: 1,
    cover: COVER_LABELS,
    defaults: { serviceTitle: 'AML Compliance', contractPeriod: '12 months' },
    sections: [
      COVER(),
      INTRO(),
      ABOUT,
      CLIENTS(),
      section('SCOPE', true, 'AML Compliance', false, [
        paragraph(
          'At **Vista Global Corporate Group**, we understand that compliance is more than a legal requirement – it is a critical pillar of trust, reputation, and sustainable growth. With regulators across the UAE placing increasing emphasis on AML and CFT obligations, businesses like yours are under closer scrutiny than ever before.',
        ),
        paragraph(
          'By partnering with us, you not only safeguard your company against regulatory penalties and reputational damage, but also enhance your ability to attract investors, clients, and international partners who value transparency and integrity.',
        ),
        paragraph(
          'Our AML compliance services are designed to be practical, business-friendly, and tailored to your operations, ensuring that you remain fully compliant while focusing on what you do best – growing your core business.',
        ),
        paragraph(
          "In today's fast-evolving regulatory landscape, businesses that demonstrate strong compliance frameworks are seen as credible, trustworthy, and globally competitive. Our approach ensures that AML compliance is not just a box-ticking exercise, but a value-adding tool that protects your business from financial crime risks and strengthens your market reputation.",
        ),
        paragraph(
          "With the UAE's commitment to meeting FATF international standards, regulators are increasingly focused on DNFBPs (designated non-financial businesses and professions) such as yours. Our services give you the peace of mind that your business is always one step ahead. We combine local regulatory knowledge with global best practices, ensuring that your company's compliance framework is both legally sound and operationally practical.",
        ),
        paragraph(
          'Choosing us as your compliance partner means gaining access to a dedicated team of specialists who provide continuous support, regular updates, and hands-on guidance tailored to your industry.',
        ),
        { type: 'pageBreak' },
        heading(2, 'Basic Service We Propose'),
        {
          type: 'table',
          columns: ['Services We Offer'],
          numbered: true,
          rows: [
            ['Ensuring Economic Register/EOCN classification.'],
            [
              'Preparation of a **Risk Assessment** in line with **Federal AML Law**, covering customer, product/service, geographic, and delivery channel risks specific to the Ministry.',
            ],
            [
              '**Sanctions List Screening (UNSCR & UAE Local List)**\na) Subscription and ongoing monitoring of:\n• UN Security Council Consolidated List\n• UAE Local Terrorist List\nb) Guidance on integrating other relevant lists (e.g., OFAC, EU, UK) as per MOE requirements.',
            ],
            [
              '**Drafting of AML/CFT/Sanctions Policies and Procedures**\na) Tailored AML/CFT manual to reflect:\n• **UAE Federal AML Law**\n• **FIU and MOE requirements**',
            ],
            [
              '**KYC and Customer Due Diligence (CDD)/Enhanced Due Diligence (EDD) Procedures**\n• Development of risk-based KYC forms and processes.\n• Enhanced Due Diligence procedures for high-risk clients, PEPs and complex structures.',
            ],
            [
              '**Ongoing Transaction Monitoring Framework**\n• Preparation of monitoring tools and procedures aligned with MOE inspection expectations.\n• Integration of **red flag indicators** specific to your industry.',
            ],
            [
              'Assistance in sourcing or subscribing to a **reliable sanctions & PEP screening software**.\nIntegration of **UN, UAE Local List, and global watchlists** into the system.',
            ],
            [
              '**Filing goAML Reports**\n• Drafting and filing **Suspicious Transaction Reports (STRs)** and **Suspicious Activity Reports (SARs)** through the goAML portal.\nUp to **10 filings per year** included.',
            ],
          ],
        },
      ]),
      section('TERMS', true, 'Proposed Terms and Conditions', false, [
        heading(3, 'Packages for the Plans'),
        {
          type: 'table',
          columns: ['Plan', 'Annual'],
          numbered: false,
          rows: [
            [
              'AML Annual Package (includes the scope of work described above), up to 100 clients',
              'AED 7,000 (plus VAT)',
            ],
            ['Screening software (approximate)', 'AED 1,300 (plus VAT)'],
          ],
        },
      ]),
      PRICING(),
      section('RESPONSIBILITIES', false, 'Client Responsibilities', false),
      PACKAGES(),
      SIGNATURE(),
    ],
  },
};

export const STANDARD_TEMPLATES: readonly StandardTemplate[] = [
  ACCOUNTING,
  AML,
];
