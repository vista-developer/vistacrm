import {
  Prisma,
  PrismaClient,
  type LeadStatus,
  type LeadUnqualifiedReason,
} from '../../src/generated/prisma/client';

export type DevLeadsSummary = {
  skipped: boolean;
  leadsCreated: number;
  leadsExisting: number;
  leadsSkippedNoSource: number;
  notesCreated: number;
  tagLinksCreated: number;
};

type Answer = { question: string; answer: string };

type DevLead = {
  // Stable lookup key, stored as Lead.intakeKey so an edited lead is still found.
  key: string;
  name: string;
  companyName?: string;
  jobTitle?: string;
  // Local part only; the domain is `domain`. Never a real mailbox.
  emailLocal?: string;
  domain?: string;
  // Already E.164 unless `rawPhone` is set.
  phone?: string;
  // Stored as received, with no normalized value (an unusable number).
  rawPhone?: string;
  // Source name in the seeded list; ignored for automatic leads (Meta, by systemKey).
  source?: string;
  automatic?: boolean;
  requirement?: string;
  answers?: Answer[];
  status?: LeadStatus;
  unqualifiedReason?: LeadUnqualifiedReason;
  unqualifiedNote?: string;
  archived?: boolean;
  // Index into the list of people who can own leads.
  owner: number;
  tags?: string[];
  hoursAgo: number;
};

type DevNote = {
  leadKey: string;
  author: number;
  body: string;
  hoursAgo: number;
  edited?: boolean;
};

// Phones +9715055503xx and .example domains only. Two leads reuse data of the
// seeded contacts and companies so the duplicate warning has something to show.
const DEV_LEADS: DevLead[] = [
  {
    key: 'seed:lead-01',
    name: 'Ahmed Al Suwaidi',
    companyName: 'Sunrise Foodstuff Trading',
    jobTitle: 'Finance Manager',
    emailLocal: 'ahmed.suwaidi',
    domain: 'sunrisefoods.example',
    phone: '+971505550301',
    source: 'Website',
    requirement:
      'VAT registration for a new trading company, and monthly bookkeeping after that.',
    status: 'NEW',
    owner: 0,
    tags: ['VAT'],
    hoursAgo: 3,
  },
  {
    key: 'seed:lead-02',
    name: 'Priya Menon',
    companyName: 'Bluewave Marketing FZ-LLC',
    jobTitle: 'Founder',
    emailLocal: 'priya.menon',
    domain: 'bluewave.example',
    phone: '+971505550302',
    source: 'Google Ads',
    requirement:
      'Corporate tax registration and filing for a free zone company.',
    status: 'ATC',
    owner: 1,
    tags: ['Corporate Tax'],
    hoursAgo: 20,
  },
  {
    // Same email as the seeded contact Layla Haddad (Al Noor Trading).
    key: 'seed:lead-03',
    name: 'Layla Haddad',
    companyName: 'Al Noor General Trading',
    jobTitle: 'Finance Director',
    emailLocal: 'layla.haddad',
    domain: 'alnoor-trading.example',
    phone: '+971505550303',
    source: 'Client referral',
    requirement:
      'Wants a second opinion on an FTA penalty for late VAT filing.',
    status: 'CONTACTED',
    owner: 0,
    tags: ['VAT'],
    hoursAgo: 52,
  },
  {
    // Same company name as the seeded company Gulf Horizon Real Estate.
    key: 'seed:lead-04',
    name: 'Mohammed Al Falasi',
    companyName: 'Gulf Horizon Real Estate',
    jobTitle: 'Operations Director',
    emailLocal: 'm.alfalasi',
    domain: 'gulfhorizon-group.example',
    phone: '+971505550304',
    source: 'Partner referral',
    requirement:
      'Audit of the new holding structure.\nNeeds an engagement letter before the end of the quarter.',
    status: 'QUALIFIED',
    owner: 1,
    tags: ['Corporate Tax'],
    hoursAgo: 96,
  },
  {
    key: 'seed:lead-05',
    name: 'Sunita Verma',
    companyName: 'Verma Interiors LLC',
    emailLocal: 'sunita.verma',
    domain: 'vermainteriors.example',
    phone: '+971505550305',
    source: 'WhatsApp',
    requirement: 'Annual accounts and audit for an LLC.',
    status: 'UNQUALIFIED',
    unqualifiedReason: 'OTHER',
    unqualifiedNote:
      'Plans to close the company this year and only needs a deregistration letter, which we do not handle.',
    owner: 0,
    hoursAgo: 150,
  },
  {
    key: 'seed:lead-06',
    name: 'Daniel Okafor',
    companyName: 'Okafor Shipping Agency',
    jobTitle: 'Managing Partner',
    emailLocal: 'daniel.okafor',
    domain: 'okaforshipping.example',
    phone: '+971505550306',
    source: 'LinkedIn',
    requirement: 'Payroll processing for 40 staff and WPS support.',
    status: 'UNQUALIFIED',
    unqualifiedReason: 'NO_BUDGET',
    owner: 1,
    hoursAgo: 200,
  },
  {
    key: 'seed:lead-07',
    name: 'Reem Al Hashimi',
    companyName: 'Hashimi Dental Clinic',
    jobTitle: 'Clinic Manager',
    emailLocal: 'reem.hashimi',
    domain: 'hashimidental.example',
    phone: '+971505550307',
    source: 'Walk-in',
    requirement: 'Bookkeeping and VAT returns.',
    status: 'NEW',
    owner: 0,
    hoursAgo: 8,
  },
  {
    // Phone only.
    key: 'seed:lead-08',
    name: 'Joseph Mathew',
    source: 'Phone call',
    phone: '+971505550308',
    requirement:
      'Asked for a call back about personal tax residency certificates.',
    status: 'ATC',
    owner: 1,
    hoursAgo: 30,
  },
  {
    // Email only, archived.
    key: 'seed:lead-09',
    name: 'Fiona Clarke',
    companyName: 'Clarke & Partners Consulting',
    emailLocal: 'fiona.clarke',
    domain: 'clarkepartners.example',
    source: 'Email campaign',
    requirement:
      'Replied to the VAT update campaign. Already has an accountant.',
    status: 'CONTACTED',
    archived: true,
    owner: 0,
    hoursAgo: 400,
  },
  {
    key: 'seed:lead-10',
    name: 'Karim Nasser',
    companyName: 'Nasser Auto Spare Parts',
    jobTitle: 'Owner',
    emailLocal: 'karim.nasser',
    domain: 'nasserauto.example',
    phone: '+971505550310',
    automatic: true,
    status: 'NEW',
    owner: 0,
    hoursAgo: 2,
    answers: [
      {
        question: 'what_service_are_you_looking_for',
        answer: 'corporate_tax_registration',
      },
      { question: 'do_you_have_a_trade_license', answer: 'yes' },
      { question: 'company_location', answer: 'Dubai, Al Quoz' },
      {
        question: 'what_is_your_annual_turnover',
        answer: 'AED 3 million to AED 10 million',
      },
      {
        question: 'anything_else_we_should_know',
        answer:
          'We import spare parts from three suppliers in Germany and Japan and sell to garages across the UAE. Our last accountant left in September and the books for the third quarter have not been closed. We also received a reminder from the FTA about corporate tax registration and want to understand the deadline and any penalty before we speak to anyone else.',
      },
    ],
  },
  {
    key: 'seed:lead-11',
    name: 'Aisha Rahman',
    companyName: 'Rahman Beauty Lounge',
    emailLocal: 'aisha.rahman',
    domain: 'rahmanbeauty.example',
    // Unusable on purpose: kept as received, no normalized value.
    rawPhone: '050 555 03',
    automatic: true,
    status: 'ATC',
    owner: 1,
    hoursAgo: 14,
    answers: [
      {
        question: 'what_service_are_you_looking_for',
        answer: 'vat_registration',
      },
      { question: 'which_emirate_is_your_business_in', answer: 'sharjah' },
      { question: 'when_do_you_want_to_start', answer: 'within_2_weeks' },
      { question: 'Preferred contact time', answer: 'Evenings after 6 PM' },
    ],
  },
  {
    // Automatic, no phone and no name beyond the first name.
    key: 'seed:lead-12',
    name: 'Tomas',
    emailLocal: 'tomas.b',
    domain: 'mailbox.example',
    automatic: true,
    status: 'NEW',
    owner: 0,
    hoursAgo: 1,
    answers: [
      {
        question: 'what_service_are_you_looking_for',
        answer: 'bookkeeping_and_accounting',
      },
      { question: 'how_many_employees_do_you_have', answer: '1_to_10' },
      { question: 'do_you_need_help_with_audit', answer: 'not_sure' },
    ],
  },
];

const DEV_NOTES: DevNote[] = [
  {
    leadKey: 'seed:lead-02',
    author: 0,
    body: 'Called twice, no answer. Sent a WhatsApp with our service list.',
    hoursAgo: 18,
  },
  {
    leadKey: 'seed:lead-03',
    author: 1,
    body: 'Spoke to Layla.\nShe has the FTA notice dated 2 October.\nSend her the penalty waiver checklist.\nFollow up on Thursday.',
    hoursAgo: 46,
  },
  {
    leadKey: 'seed:lead-04',
    author: 0,
    body: 'Qualified: group of three entities, wants one engagement. Quote to follow.',
    hoursAgo: 70,
    edited: true,
  },
  {
    leadKey: 'seed:lead-04',
    author: 1,
    body: 'Their previous auditor is leaving at year end.',
    hoursAgo: 90,
  },
  {
    leadKey: 'seed:lead-10',
    author: 1,
    body: 'Meta lead. Mentioned the FTA reminder, so this is urgent.',
    hoursAgo: 1,
  },
];

const hoursAgo = (h: number): Date => new Date(Date.now() - h * 3_600_000);

const normalizeCompany = (name: string): string =>
  name
    .toLowerCase()
    .replace(/\b(llc|l\.l\.c|fz-llc|fze|dmcc|ltd|limited)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Dev-only sample data. Idempotent; never changes an existing lead. */
export async function seedDevLeads(
  prisma: Pick<PrismaClient, '$transaction'>,
  adminEmail: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<DevLeadsSummary> {
  const summary: DevLeadsSummary = {
    skipped: false,
    leadsCreated: 0,
    leadsExisting: 0,
    leadsSkippedNoSource: 0,
    notesCreated: 0,
    tagLinksCreated: 0,
  };
  if (nodeEnv === 'production') return { ...summary, skipped: true };

  return prisma.$transaction(
    async (tx) => {
      const admin = await tx.user.findUnique({
        where: { email: adminEmail.trim().toLowerCase() },
        select: { id: true, companyId: true },
      });
      if (!admin) {
        throw new Error('Seed admin user not found; run the core seed first');
      }
      const { id: adminId, companyId } = admin;

      // People who may own leads: active, in a role other than Service Staff.
      // Admin first, then the rest by email, so owners are stable between runs.
      const people = await tx.user.findMany({
        where: {
          companyId,
          isActive: true,
          NOT: { companyRole: { systemRole: 'SERVICE_STAFF' } },
        },
        orderBy: { email: 'asc' },
        select: { id: true },
      });
      const ownerIds = [
        adminId,
        ...people.map((p) => p.id).filter((id) => id !== adminId),
      ];
      const personAt = (i: number): string => ownerIds[i % ownerIds.length];

      // Meta by systemKey only: the name may have been edited.
      const meta = await tx.leadSource.findUnique({
        where: {
          companyId_systemKey: { companyId, systemKey: 'META_LEAD_ADS' },
        },
        select: { id: true },
      });
      const sources = await tx.leadSource.findMany({
        where: { companyId, isActive: true, systemKey: null },
        orderBy: { position: 'asc' },
        select: { id: true, normalizedName: true },
      });

      const leadIdByKey = new Map<string, string>();
      const createdKeys = new Set<string>();

      for (const def of DEV_LEADS) {
        const existing = await tx.lead.findUnique({
          where: { companyId_intakeKey: { companyId, intakeKey: def.key } },
          select: { id: true },
        });
        if (existing) {
          summary.leadsExisting++;
          leadIdByKey.set(def.key, existing.id);
          continue;
        }

        let sourceId: string | undefined;
        if (def.automatic) {
          sourceId = meta?.id;
        } else {
          sourceId =
            sources.find((s) => s.normalizedName === def.source?.toLowerCase())
              ?.id ?? sources[0]?.id;
        }
        if (!sourceId) {
          summary.leadsSkippedNoSource++;
          continue;
        }

        const email = def.emailLocal ? `${def.emailLocal}@${def.domain}` : null;
        const ownerId = personAt(def.owner);
        const created = hoursAgo(def.hoursAgo);

        const lead = await tx.lead.create({
          data: {
            companyId,
            ownerId,
            createdById: def.automatic ? null : ownerId,
            sourceId,
            name: def.name,
            companyName: def.companyName ?? null,
            normalizedCompanyName: def.companyName
              ? normalizeCompany(def.companyName)
              : null,
            jobTitle: def.jobTitle ?? null,
            email,
            normalizedEmail: email ? email.toLowerCase() : null,
            phone: def.phone ?? def.rawPhone ?? null,
            normalizedPhone: def.phone ?? null,
            normalizedDomain: def.domain ?? null,
            requirement: def.requirement ?? null,
            intakeAnswers: def.answers
              ? (def.answers as unknown as Prisma.InputJsonValue)
              : Prisma.DbNull,
            status: def.status ?? 'NEW',
            unqualifiedReason: def.unqualifiedReason ?? null,
            unqualifiedNote: def.unqualifiedNote ?? null,
            intakeKey: def.key,
            archivedAt: def.archived ? hoursAgo(def.hoursAgo / 2) : null,
            createdAt: created,
          },
          select: { id: true },
        });
        summary.leadsCreated++;
        leadIdByKey.set(def.key, lead.id);
        createdKeys.add(def.key);

        for (const tagName of def.tags ?? []) {
          const normalizedName = tagName.toLowerCase();
          const tag =
            (await tx.tag.findUnique({
              where: {
                companyId_normalizedName: { companyId, normalizedName },
              },
              select: { id: true },
            })) ??
            (await tx.tag.create({
              data: {
                companyId,
                name: tagName,
                normalizedName,
                createdById: adminId,
              },
              select: { id: true },
            }));
          await tx.entityTag.create({
            data: { companyId, tagId: tag.id, leadId: lead.id },
          });
          summary.tagLinksCreated++;
        }
      }

      // Notes only for leads created in this run, so a rerun adds none and a
      // note the developer deleted does not come back.
      for (const note of DEV_NOTES) {
        const leadId = leadIdByKey.get(note.leadKey);
        if (!leadId || !createdKeys.has(note.leadKey)) continue;
        const at = hoursAgo(note.hoursAgo);
        await tx.activity.create({
          data: {
            companyId,
            type: 'NOTE',
            body: note.body,
            authorId: personAt(note.author),
            leadId,
            occurredAt: at,
            createdAt: at,
            editedAt: note.edited ? hoursAgo(note.hoursAgo - 2) : null,
          },
        });
        summary.notesCreated++;
      }
      return summary;
    },
    { timeout: 120_000, maxWait: 30_000 },
  );
}
