/**
 * Prisma select for a person shown next to a record (plan 28d, 4.6): name,
 * inactive flag and the picture's id. The storage key is never selected, so it
 * cannot reach a response.
 */
export const PERSON_REF_SELECT = {
  id: true,
  name: true,
  isActive: true,
  avatar: { select: { id: true } },
} as const;

/** The row `PERSON_REF_SELECT` returns. */
export type PersonRefRow = {
  id: string;
  name: string;
  isActive: boolean;
  avatar: { id: string } | null;
};
