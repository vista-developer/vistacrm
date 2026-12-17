import { randomUUID } from 'node:crypto';
import { PrismaClient } from '../../src/generated/prisma/client';

export type DevFollowUpsSummary = {
  skipped: boolean;
  followUpsCreated: number;
};

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
// Same key the dev deals use.
const DEAL_ID = '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01';
// Saturday and Sunday, as ISO weekdays.
const DAYS_OFF = [6, 7];

type Ymd = { y: number; m: number; d: number };

function localDay(instant: Date, timeZone: string): Ymd {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (t: string): number =>
    Number(parts.find((p) => p.type === t)?.value);
  return { y: get('year'), m: get('month'), d: get('day') };
}

/** Milliseconds the zone is ahead of UTC at this instant. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (t: string): number =>
    Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** All-day follow-ups are stored as 23:59 on the day, in the company's zone. */
function endOfDay(day: Ymd, timeZone: string): Date {
  const guess = new Date(Date.UTC(day.y, day.m - 1, day.d, 23, 59));
  return new Date(guess.getTime() - zoneOffsetMs(guess, timeZone));
}

function addDays(day: Ymd, n: number): Ymd {
  const t = new Date(Date.UTC(day.y, day.m - 1, day.d) + n * DAY_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

function isDayOff(day: Ymd): boolean {
  const wd = new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay();
  return DAYS_OFF.includes(wd === 0 ? 7 : wd);
}

function nextWorkingDay(day: Ymd): Ymd {
  let next = addDays(day, 1);
  while (isDayOff(next)) next = addDays(next, 1);
  return next;
}

/**
 * Dev-only sample data: a running plan on one open lead with its first step
 * done, an overdue call on another lead, one follow-up on the dev deal, and
 * the matching Lead.nextFollowUpAt. Skipped when any follow-up exists.
 */
export async function seedDevFollowUps(
  prisma: Pick<PrismaClient, '$transaction'>,
  adminEmail: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<DevFollowUpsSummary> {
  const summary: DevFollowUpsSummary = { skipped: false, followUpsCreated: 0 };
  if (nodeEnv === 'production') return { ...summary, skipped: true };

  return prisma.$transaction(
    async (tx) => {
      const admin = await tx.user.findUnique({
        where: { email: adminEmail.trim().toLowerCase() },
        select: {
          id: true,
          companyId: true,
          company: { select: { timezone: true } },
        },
      });
      if (!admin) {
        throw new Error('Seed admin user not found; run the core seed first');
      }
      const { id: adminId, companyId } = admin;
      const timeZone = admin.company.timezone;

      if ((await tx.followUp.count({ where: { companyId } })) > 0) {
        return { ...summary, skipped: true };
      }

      const leads = await tx.lead.findMany({
        where: {
          companyId,
          archivedAt: null,
          status: { in: ['ATC', 'CONTACTED'] },
          convertedAt: null,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 2,
        select: { id: true, ownerId: true },
      });
      if (leads.length === 0) return { ...summary, skipped: true };

      const now = new Date();
      const today = localDay(now, timeZone);

      // 1. A running plan: step 1 done yesterday, step 2 due today, then the
      // next working days (never a day off, never two steps on one day).
      const [planLead, overdueLead] = leads;
      const planId = randomUUID();
      const titles = [1, 2, 3, 4, 5].map((n) => `Follow-up day ${n}`);
      const stepDays: Ymd[] = [addDays(today, -1)];
      let day = isDayOff(today) ? nextWorkingDay(today) : today;
      stepDays.push(day);
      for (let i = 2; i < titles.length; i++) {
        day = nextWorkingDay(day);
        stepDays.push(day);
      }
      const stepDueAt = stepDays.map((d) => endOfDay(d, timeZone));
      for (let i = 0; i < titles.length; i++) {
        const done = i === 0;
        await tx.followUp.create({
          data: {
            companyId,
            type: 'CALL',
            title: titles[i],
            assigneeId: planLead.ownerId,
            createdById: null,
            dueAt: stepDueAt[i],
            allDay: true,
            status: done ? 'DONE' : i === 1 ? 'OPEN' : 'WAITING',
            outcome: done ? 'NO_ANSWER' : null,
            closedAt: done ? new Date(now.getTime() - 20 * HOUR_MS) : null,
            closedById: done ? adminId : null,
            leadId: planLead.id,
            planId,
            planStep: i + 1,
            daysOff: DAYS_OFF,
          },
        });
        summary.followUpsCreated++;
      }
      await tx.$executeRaw`UPDATE "Lead" SET "nextFollowUpAt" = ${stepDueAt[1]} WHERE "id" = ${planLead.id}::uuid`;

      // 2. An overdue call on another lead.
      if (overdueLead) {
        const overdueAt = endOfDay(addDays(today, -2), timeZone);
        await tx.followUp.create({
          data: {
            companyId,
            type: 'CALL',
            title: 'Ask for the trade licence',
            assigneeId: overdueLead.ownerId,
            createdById: adminId,
            dueAt: overdueAt,
            allDay: true,
            leadId: overdueLead.id,
          },
        });
        summary.followUpsCreated++;
        await tx.$executeRaw`UPDATE "Lead" SET "nextFollowUpAt" = ${overdueAt} WHERE "id" = ${overdueLead.id}::uuid`;
      }

      // 3. One timed meeting on the dev deal, tomorrow.
      const deal = await tx.deal.findFirst({
        where: { id: DEAL_ID, companyId, archivedAt: null },
        select: { id: true, ownerId: true },
      });
      if (deal) {
        await tx.followUp.create({
          data: {
            companyId,
            type: 'MEETING',
            title: 'Review the engagement letter',
            assigneeId: deal.ownerId,
            createdById: adminId,
            dueAt: new Date(now.getTime() + DAY_MS),
            allDay: false,
            dealId: deal.id,
          },
        });
        summary.followUpsCreated++;
      }
      return summary;
    },
    { timeout: 60_000, maxWait: 30_000 },
  );
}
