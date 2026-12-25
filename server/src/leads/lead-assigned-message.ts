import { LEAD_ASSIGNED_NAMES_MAX } from '../common/constants';

export type AssignedLead = {
  id: string;
  name: string;
  companyName: string | null;
};

export type LeadAssignedMessage = {
  title: string;
  body: string;
  link: string;
};

/**
 * The "You were given a lead" notice (plan 28c, 5.8), written for the person
 * who now owns the leads, so naming them is allowed. `leads` holds at most the
 * first `LEAD_ASSIGNED_NAMES_MAX` of the `total` moved.
 */
export function buildLeadAssignedMessage(input: {
  actorName: string;
  recipientId: string;
  leads: readonly AssignedLead[];
  total: number;
}): LeadAssignedMessage {
  const [first] = input.leads;
  if (input.total === 1 && first !== undefined) {
    return {
      title: `${input.actorName} gave you a lead`,
      body:
        first.companyName === null || first.companyName === ''
          ? first.name
          : `${first.name} · ${first.companyName}`,
      link: `/leads/${first.id}`,
    };
  }
  const shown = input.leads.slice(0, LEAD_ASSIGNED_NAMES_MAX);
  const lines = shown.map((lead) => lead.name);
  const more = input.total - shown.length;
  if (more > 0) lines.push(`and ${more} more`);
  return {
    title: `${input.actorName} gave you ${input.total} leads`,
    body: lines.join('\n'),
    link: `/leads?owner=${input.recipientId}`,
  };
}
