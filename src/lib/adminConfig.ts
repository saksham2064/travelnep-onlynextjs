export const DEFAULT_BOOTSTRAP_ADMIN_EMAIL = 'sakshampaudel58@gmail.com';

export function parseAdminEmailList(raw?: string | null): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim().toLowerCase();
    if (clean && clean.includes('@') && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function getBootstrapAdminEmails(
  env: Record<string, string | undefined> = typeof process !== 'undefined'
    ? process.env
    : {}
): string[] {
  // Static property reads allow Next.js/Turbopack to inline NEXT_PUBLIC_* on the client.
  const publicRaw =
    env === (typeof process !== 'undefined' ? process.env : undefined)
      ? process.env.NEXT_PUBLIC_BOOTSTRAP_ADMIN_EMAIL
      : env.NEXT_PUBLIC_BOOTSTRAP_ADMIN_EMAIL;
  const serverRaw =
    env === (typeof process !== 'undefined' ? process.env : undefined)
      ? process.env.BOOTSTRAP_ADMIN_EMAIL
      : env.BOOTSTRAP_ADMIN_EMAIL;

  const parsedPublic = parseAdminEmailList(publicRaw);
  const parsedServer = parseAdminEmailList(serverRaw);
  const combined = Array.from(new Set([...parsedPublic, ...parsedServer]));
  return combined.length > 0 ? combined : [DEFAULT_BOOTSTRAP_ADMIN_EMAIL];
}

export const BOOTSTRAP_ADMIN_EMAILS: readonly string[] = getBootstrapAdminEmails();
export const BOOTSTRAP_ADMIN_EMAIL: string =
  BOOTSTRAP_ADMIN_EMAILS[0] ?? DEFAULT_BOOTSTRAP_ADMIN_EMAIL;

export function isBootstrapAdminEmail(
  email?: string | null,
  emailVerified?: boolean | null,
  env?: Record<string, string | undefined>
): boolean {
  if (!emailVerified || !email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const allowlist = env ? getBootstrapAdminEmails(env) : BOOTSTRAP_ADMIN_EMAILS;
  return allowlist.includes(normalized);
}
