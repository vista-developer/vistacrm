/**
 * Who acts on a proforma (plan 20, 5.3): a person (`userId` set) or the system
 * after an online acceptance (`userId` null). Internal methods that need no
 * permission take this; every staff route keeps its `AuthUser`, its guard and
 * its scope check.
 */
export type ProformaActor = {
  companyId: string;
  timezone: string;
  userId: string | null;
};

/** The actor of a signed-in person. */
export function actorOf(user: {
  id: string;
  companyId: string;
  company: { timezone: string };
}): ProformaActor {
  return {
    companyId: user.companyId,
    timezone: user.company.timezone,
    userId: user.id,
  };
}
