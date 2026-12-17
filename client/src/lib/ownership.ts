import type {
  HandOverEntity,
  ReassignEntity,
  ReassignResult,
  SkipReason,
} from "@/types";

/** What `ReassignDialog` confirms: taken when it opens, so a refetch cannot change it. */
export type ReassignSnapshot = {
  entity: ReassignEntity;
  records: { id: string; name: string; ownerId: string; ownerName: string }[];
};

export function ownerSnapshot(
  entity: ReassignEntity,
  rows: { id: string; name: string; owner: { id: string; name: string } }[],
): ReassignSnapshot {
  return {
    entity,
    records: rows.map(({ id, name, owner }) => ({
      id,
      name,
      ownerId: owner.id,
      ownerName: owner.name,
    })),
  };
}

const NOUNS: Record<HandOverEntity, { one: string; many: string }> = {
  ACCOUNTS: { one: "company", many: "companies" },
  CONTACTS: { one: "contact", many: "contacts" },
  LEADS: { one: "lead", many: "leads" },
  DEALS: { one: "deal", many: "deals" },
  TASKS: { one: "open follow-up", many: "open follow-ups" },
};

export function entityNoun(entity: HandOverEntity, count: number): string {
  return count === 1 ? NOUNS[entity].one : NOUNS[entity].many;
}

/** "12 companies", "1 contact". */
export function countOf(entity: HandOverEntity, count: number): string {
  return `${count.toLocaleString("en")} ${entityNoun(entity, count)}`;
}

export function pluralize(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
}

/** Why records were left alone, in plain words ("2 were not moved because ..."). */
function skipReasons(
  skipped: ReassignResult["skipped"],
  newOwnerName: string,
): string {
  const n = skipped.length;
  const it = n === 1 ? "it" : "they";
  const was = n === 1 ? "was" : "were";
  const counts = new Map<SkipReason, number>();
  for (const s of skipped)
    counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
  const phrase = (reason: SkipReason, own: boolean): string => {
    const subject = own ? `${it} ${was}` : "";
    switch (reason) {
      case "OWNER_CHANGED":
        return own
          ? `${subject} changed by someone else`
          : "changed by someone else";
      case "SAME_OWNER":
        return own
          ? `${it} ${was} already assigned to ${newOwnerName}`
          : "already assigned to that person";
      default:
        return own ? `${it} could not be found` : "could not be found";
    }
  };
  if (counts.size === 1) {
    const [reason] = [...counts.keys()];
    return `because ${phrase(reason, true)}`;
  }
  const parts = [...counts].map(
    ([reason, c]) => `${c} ${phrase(reason, false)}`,
  );
  return `(${parts.join(", ")})`;
}

/** Toast text after a reassign. `partial` is true when something was left alone. */
export function reassignMessage(
  snapshot: ReassignSnapshot,
  result: ReassignResult,
  newOwnerName: string,
): { text: string; partial: boolean } {
  const { entity, records } = snapshot;
  const skipped = result.skipped.length;
  const lead =
    records.length === 1 && result.moved === 1
      ? `${records[0].name} moved to ${newOwnerName}.`
      : `${countOf(entity, result.moved)} moved to ${newOwnerName}.`;
  const contacts =
    result.contactsMoved > 0
      ? ` ${pluralize(result.contactsMoved, "contact", "contacts")} moved too.`
      : "";
  if (skipped === 0) return { text: lead + contacts, partial: false };
  const left = `${skipped.toLocaleString("en")} ${skipped === 1 ? "was" : "were"} not moved ${skipReasons(result.skipped, newOwnerName)}.`;
  return { text: `${lead}${contacts} ${left}`, partial: true };
}
