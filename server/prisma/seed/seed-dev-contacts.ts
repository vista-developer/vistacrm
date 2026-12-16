import { PrismaClient } from '../../src/generated/prisma/client';

export type DevContactsSummary = {
  skipped: boolean;
  contactsCreated: number;
  contactsExisting: number;
  contactsSkippedNoCompany: number;
};

type DevContact = {
  firstName: string;
  lastName: string;
  jobTitle?: string;
  // Local part only; the domain is the company's own .example domain, or
  // `domain` for people with no company. Never a real mailbox.
  emailLocal?: string;
  domain?: string;
  // Already E.164, so the seed has no dependency on src/.
  phone?: string;
  // Account lookup key: normalizedDomain, or normalizedName when it has no domain.
  // Omitted for a contact with no company.
  accountKey?: string;
  isPrimary?: boolean;
  isBillingContact?: boolean;
  tags?: string[];
};

// Lookup keys are the same ones seed-dev-accounts uses.
const DEV_CONTACTS: DevContact[] = [
  // Al Noor: one primary who is also billing, plus two more billing contacts.
  {
    firstName: 'Layla',
    lastName: 'Haddad',
    jobTitle: 'Finance Director',
    emailLocal: 'layla.haddad',
    phone: '+971505550101',
    accountKey: 'alnoor-trading.example',
    isPrimary: true,
    isBillingContact: true,
    tags: ['VAT'],
  },
  {
    firstName: 'Omar',
    lastName: 'Siddiqui',
    jobTitle: 'Accounts Payable',
    emailLocal: 'omar.siddiqui',
    phone: '+971505550102',
    accountKey: 'alnoor-trading.example',
    isBillingContact: true,
  },
  {
    firstName: 'Nadia',
    lastName: 'Farouk',
    jobTitle: 'Office Manager',
    emailLocal: 'nadia.farouk',
    phone: '+971505550103',
    accountKey: 'alnoor-trading.example',
    isBillingContact: true,
  },
  {
    firstName: 'Rashid',
    lastName: 'Al Mansoori',
    jobTitle: 'Managing Director',
    emailLocal: 'rashid.almansoori',
    phone: '+971505550104',
    accountKey: 'gulfhorizon.example',
    isPrimary: true,
  },
  {
    firstName: 'Sara',
    lastName: 'Khan',
    jobTitle: 'Accountant',
    emailLocal: 'sara.khan',
    phone: '+971505550105',
    accountKey: 'gulfhorizon.example',
    isBillingContact: true,
  },
  // Two people at Desert Rose sharing one office line.
  {
    firstName: 'Hassan',
    lastName: 'Qureshi',
    jobTitle: 'General Manager',
    emailLocal: 'hassan.qureshi',
    phone: '+971505550106',
    accountKey: 'desertrose.example',
  },
  {
    firstName: 'Mariam',
    lastName: 'Yousef',
    jobTitle: 'Front Office Lead',
    emailLocal: 'mariam.yousef',
    phone: '+971505550106',
    accountKey: 'desertrose.example',
  },
  // Billing contact with no email.
  {
    firstName: 'Tariq',
    lastName: 'Aziz',
    jobTitle: 'Operations Head',
    phone: '+971505550107',
    accountKey: 'falconlogistics.example',
    isBillingContact: true,
  },
  {
    firstName: 'Fatima',
    lastName: 'Noor',
    jobTitle: 'CFO',
    emailLocal: 'fatima.noor',
    phone: '+971505550108',
    accountKey: 'oasisholdings.example',
    isPrimary: true,
  },
  // Oasis Retail has no website, so its key is the normalized name.
  {
    firstName: 'Yusuf',
    lastName: 'Ibrahim',
    jobTitle: 'Store Operations Manager',
    emailLocal: 'yusuf.ibrahim',
    phone: '+971505550109',
    accountKey: 'oasis retail',
    isPrimary: true,
  },
  // No company. Pearl Tech and Sandstone are left with no contacts on purpose.
  {
    firstName: 'Elena',
    lastName: 'Petrova',
    jobTitle: 'Independent Consultant',
    emailLocal: 'elena.petrova',
    domain: 'consultant.example',
    phone: '+971505550110',
  },
  {
    firstName: 'Khalid',
    lastName: 'Rahman',
    jobTitle: 'Freelance Designer',
    emailLocal: 'khalid.rahman',
    domain: 'freelance.example',
  },
];

/** Dev-only sample data. Idempotent; never changes an existing contact or company. */
export async function seedDevContacts(
  prisma: Pick<PrismaClient, '$transaction'>,
  adminEmail: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<DevContactsSummary> {
  const summary: DevContactsSummary = {
    skipped: false,
    contactsCreated: 0,
    contactsExisting: 0,
    contactsSkippedNoCompany: 0,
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

      for (const def of DEV_CONTACTS) {
        // Resolve the company first; skip when missing or archived.
        let accountId: string | null = null;
        let accountDomain: string | undefined;
        if (def.accountKey) {
          const account =
            (await tx.account.findUnique({
              where: {
                companyId_normalizedDomain: {
                  companyId,
                  normalizedDomain: def.accountKey,
                },
              },
              select: { id: true, archivedAt: true, normalizedDomain: true },
            })) ??
            (await tx.account.findFirst({
              where: {
                companyId,
                normalizedDomain: null,
                normalizedName: def.accountKey,
              },
              select: { id: true, archivedAt: true, normalizedDomain: true },
            }));
          if (!account || account.archivedAt) {
            summary.contactsSkippedNoCompany++;
            continue;
          }
          accountId = account.id;
          accountDomain = account.normalizedDomain ?? undefined;
        }

        const domain = def.domain ?? accountDomain ?? 'seed.example';
        const email = def.emailLocal ? `${def.emailLocal}@${domain}` : null;
        const normalizedEmail = email ? email.toLowerCase() : null;

        // Existing by email, or by name + company (covers an edited email).
        const existing =
          (normalizedEmail
            ? await tx.contact.findUnique({
                where: {
                  companyId_normalizedEmail: { companyId, normalizedEmail },
                },
                select: { id: true },
              })
            : null) ??
          (await tx.contact.findFirst({
            where: {
              companyId,
              firstName: def.firstName,
              lastName: def.lastName,
              accountId,
            },
            select: { id: true },
          }));
        if (existing) {
          summary.contactsExisting++;
          continue;
        }

        // Never create a second primary for a company.
        let isPrimary = def.isPrimary === true;
        if (isPrimary && accountId) {
          const currentPrimary = await tx.contact.findFirst({
            where: { accountId, isPrimary: true },
            select: { id: true },
          });
          if (currentPrimary) isPrimary = false;
        }

        const contact = await tx.contact.create({
          data: {
            companyId,
            ownerId: adminId,
            createdById: adminId,
            accountId,
            firstName: def.firstName,
            lastName: def.lastName,
            jobTitle: def.jobTitle ?? null,
            email,
            normalizedEmail,
            phone: def.phone ?? null,
            normalizedPhone: def.phone ?? null,
            isPrimary,
            isBillingContact: def.isBillingContact === true,
          },
          select: { id: true },
        });
        summary.contactsCreated++;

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
            data: { companyId, tagId: tag.id, contactId: contact.id },
          });
        }
      }
      return summary;
    },
    { timeout: 120_000, maxWait: 30_000 },
  );
}
