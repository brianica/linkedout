/**
 * Turns any address on a LinkedIn profile (sub-pages, query strings, country
 * subdomains) into one canonical form. Returns null for anything else.
 */
export function normalizeProfileUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.hostname !== 'linkedin.com' && !url.hostname.endsWith('.linkedin.com')) {
      return null;
    }
    const slug = url.pathname.match(/^\/in\/([^/]+)/)?.[1];
    if (!slug) return null;
    return `https://www.linkedin.com/in/${decodeURIComponent(slug).toLowerCase()}`;
  } catch {
    return null;
  }
}
