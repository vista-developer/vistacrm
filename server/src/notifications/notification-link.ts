const LAST_CONTROL_CHAR = 0x1f;
const BACKSLASH = '\\';

/**
 * An app path only, or null. Rejects `//` starts, backslashes and control
 * characters (a browser reads `/\evil.com` as `//evil.com`).
 */
export function safeAppLink(link: string | null): string | null {
  if (link === null || !link.startsWith('/') || link.startsWith('//')) {
    return null;
  }
  for (let i = 0; i < link.length; i += 1) {
    if (link[i] === BACKSLASH || link.charCodeAt(i) <= LAST_CONTROL_CHAR) {
      return null;
    }
  }
  return link;
}
