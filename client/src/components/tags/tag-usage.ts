import type { ManagedTag } from "@/types";

/** "12 companies, 3 contacts, 2 leads and 4 deals". A count the caller may not see (null) is left out, never shown as 0. */
export function usagePhrase(usage: ManagedTag["usage"]): string {
  const parts: string[] = [];
  if (usage.companies !== null) {
    parts.push(
      `${usage.companies} ${usage.companies === 1 ? "company" : "companies"}`,
    );
  }
  if (usage.contacts !== null) {
    parts.push(
      `${usage.contacts} ${usage.contacts === 1 ? "contact" : "contacts"}`,
    );
  }
  if (usage.leads !== null) {
    parts.push(`${usage.leads} ${usage.leads === 1 ? "lead" : "leads"}`);
  }
  if (usage.deals !== null) {
    parts.push(`${usage.deals} ${usage.deals === 1 ? "deal" : "deals"}`);
  }
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** True when no record the caller can count uses the tag. */
export function isUnused(usage: ManagedTag["usage"]): boolean {
  return (
    (usage.companies ?? 0) === 0 &&
    (usage.contacts ?? 0) === 0 &&
    (usage.leads ?? 0) === 0 &&
    (usage.deals ?? 0) === 0
  );
}
