/** `If-Match` carries `"<updatedAt ISO>"`; quotes and a weak prefix are tolerated. */
export function sameVersion(header: string, updatedAt: Date): boolean {
  const bare = header.trim().replace(/^W\//, '').replace(/^"|"$/g, '');
  return bare === updatedAt.toISOString();
}
