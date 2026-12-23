import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './../src/generated/prisma/client';
import { readSeedEnv, runSeed, SeedEnvError } from './seed/run-seed';
import { seedDevAccounts } from './seed/seed-dev-accounts';
import { seedDevActivities } from './seed/seed-dev-activities';
import { seedDevContacts } from './seed/seed-dev-contacts';
import { seedDevCatalog } from './seed/seed-dev-catalog';
import { seedDevDeals } from './seed/seed-dev-deals';
import { seedDevFollowUps } from './seed/seed-dev-follow-ups';
import { seedDevLeads } from './seed/seed-dev-leads';
import { seedDevEngagements } from './seed/seed-dev-engagements';
import { seedDevQuotations } from './seed/seed-dev-quotations';

async function main(): Promise<void> {
  // 1. Validate env before touching the DB.
  const env = readSeedEnv(process.env);
  if (!process.env.DATABASE_URL) {
    throw new SeedEnvError('Missing required env variable(s): DATABASE_URL');
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      options: '-c TimeZone=UTC',
    }),
  });
  try {
    const s = await runSeed(prisma, env);
    console.log('Seed complete');
    console.log(
      `  company: ${s.companyId} (${s.companyCreated ? 'created' : 'skipped, exists'})`,
    );
    console.log(
      `  roles: ${s.roleCodes.join(', ')} (${s.rolesCreated} created, ${s.roleCodes.length - s.rolesCreated} skipped)`,
    );
    console.log(
      `  permission rows per role: ${JSON.stringify(s.permissionRows)} (${s.permissionRowsCreated} created)`,
    );
    console.log(`  default role: ${s.defaultRoleCode}`);
    console.log(
      `  admin: ${s.adminEmail} (${s.adminCreated ? 'created' : 'skipped, exists'})`,
    );
    console.log(
      `  currency setting: ${s.currencySettingCreated ? 'created' : 'skipped, exists'}`,
    );
    console.log(
      `  vat setting: ${s.vatSettingCreated ? 'created' : 'skipped, exists'}`,
    );
    console.log(`  services: ${s.servicesCreated} created`);
    console.log(`  reminder rules: ${s.reminderRulesCreated} created`);
    console.log(
      `  quotation templates: ${s.quotationTemplatesCreated} created`,
    );
    console.log(`  lead sources: ${s.leadSourcesCreated} created`);
    console.log(
      `  pipeline: ${s.pipelineCreated ? 'created' : 'skipped, exists'}`,
    );
    const d = await seedDevAccounts(prisma, s.adminEmail);
    console.log(
      d.skipped
        ? '  dev accounts: skipped (production)'
        : `  dev accounts: ${d.accountsCreated} created, ${d.accountsExisting} existing; tags: ${d.tagsCreated} created, ${d.tagsExisting} existing`,
    );
    const c = await seedDevContacts(prisma, s.adminEmail);
    console.log(
      c.skipped
        ? '  dev contacts: skipped (production)'
        : `  dev contacts: ${c.contactsCreated} created, ${c.contactsExisting} existing, ${c.contactsSkippedNoCompany} skipped (company missing or archived)`,
    );
    const l = await seedDevLeads(prisma, s.adminEmail);
    console.log(
      l.skipped
        ? '  dev leads: skipped (production)'
        : `  dev leads: ${l.leadsCreated} created, ${l.leadsExisting} existing, ${l.leadsSkippedNoSource} skipped (no source); notes: ${l.notesCreated} created; tag links: ${l.tagLinksCreated} created`,
    );
    const dc = await seedDevCatalog(prisma, s.adminEmail);
    console.log(
      dc.skipped
        ? '  dev catalog: skipped (production, or no services)'
        : `  dev catalog: ${dc.serviceRowsPriced} services priced; packages: ${dc.packagesCreated} created, ${dc.packagesExisting} existing`,
    );
    const dl = await seedDevDeals(prisma, s.adminEmail);
    console.log(
      dl.skipped
        ? '  dev deals: skipped (production, or no pipeline)'
        : `  dev deals: ${dl.dealsCreated} created, ${dl.dealsExisting} existing, ${dl.dealsSkippedNoCompany} skipped (company missing or archived); stage history rows: ${dl.historyRowsCreated} created`,
    );
    const a = await seedDevActivities(prisma, s.adminEmail);
    console.log(
      a.skipped
        ? '  dev activities: skipped (production, no sample deal, or activities exist)'
        : `  dev activities: ${a.activitiesCreated} created`,
    );
    const f = await seedDevFollowUps(prisma, s.adminEmail);
    console.log(
      f.skipped
        ? '  dev follow-ups: skipped (production, no open lead, or follow-ups exist)'
        : `  dev follow-ups: ${f.followUpsCreated} created`,
    );
    const q = await seedDevQuotations(prisma, s.adminEmail);
    console.log(
      q.skipped
        ? '  dev quotations: skipped (production, no sample deal, or it has a quotation)'
        : `  dev quotations: ${q.quotationsCreated} created`,
    );
    const en = await seedDevEngagements(prisma, s.adminEmail);
    console.log(
      en.skipped
        ? '  dev engagements: skipped (production, no accepted quotation without a setup)'
        : `  dev engagements: ${en.engagementsCreated} created`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  if (err instanceof SeedEnvError) {
    console.error(`Seed failed: ${err.message}`);
  } else {
    // Database/driver messages can leak host or user from DATABASE_URL.
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String(err.code)
        : undefined;
    console.error(
      `Seed failed (database error)${code ? ` [code: ${code}]` : ''}`,
    );
  }
  process.exit(1);
});
