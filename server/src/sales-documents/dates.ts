/** Calendar days as `YYYY-MM-DD`, stored in `DATE` columns (UTC midnight). Shared by quotations and proformas. */
export function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function toDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}
