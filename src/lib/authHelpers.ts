export type GoogleAuthIntent = 'signin' | 'signup';

export type AuthErrorCategory =
  | 'cancelled'
  | 'popup_blocked'
  | 'unauthorized_domain'
  | 'operation_not_allowed'
  | 'network'
  | 'account_conflict'
  | 'unknown';

export interface ClassifiedAuthError {
  code: string;
  category: AuthErrorCategory;
  shouldFallbackToRedirect: boolean;
  message: string;
}

export interface PendingAuthRedirect {
  intent: GoogleAuthIntent;
  returnPath: string;
  createdAt: number;
}

const REDIRECT_STORAGE_KEY = 'nepal-companion-auth-redirect-v1';
const REDIRECT_TTL_MS = 15 * 60 * 1000;

export function sanitizeReturnPath(rawPath: string | null | undefined): string {
  if (!rawPath || typeof rawPath !== 'string') return '/';
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed;
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function savePendingAuthRedirect(intent: GoogleAuthIntent, returnPath: string): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PendingAuthRedirect = {
      intent,
      returnPath: sanitizeReturnPath(returnPath),
      createdAt: Date.now(),
    };
    window.sessionStorage.setItem(REDIRECT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or restricted sessionStorage errors
  }
}

export function peekPendingAuthRedirect(): PendingAuthRedirect | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(REDIRECT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingAuthRedirect>;
    if (
      typeof parsed.createdAt !== 'number' ||
      Date.now() - parsed.createdAt > REDIRECT_TTL_MS
    ) {
      window.sessionStorage.removeItem(REDIRECT_STORAGE_KEY);
      return null;
    }
    return {
      intent: parsed.intent === 'signup' ? 'signup' : 'signin',
      returnPath: sanitizeReturnPath(parsed.returnPath),
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

export function clearPendingAuthRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(REDIRECT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function classifyFirebaseAuthError(
  err: unknown,
  hostname = 'this domain'
): ClassifiedAuthError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        code,
        category: 'cancelled',
        shouldFallbackToRedirect: false,
        message: 'Google sign-in popup was closed before completing.',
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        category: 'cancelled',
        shouldFallbackToRedirect: false,
        message: '',
      };
    case 'auth/popup-blocked':
      return {
        code,
        category: 'popup_blocked',
        shouldFallbackToRedirect: true,
        message: 'Sign-in popup was blocked by your browser. Switching to redirect authentication…',
      };
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return {
        code,
        category: 'popup_blocked',
        shouldFallbackToRedirect: true,
        message: 'Browser restricted popup sign-in. Switching to redirect authentication…',
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        category: 'unauthorized_domain',
        shouldFallbackToRedirect: false,
        message: `Google authentication is not authorized for "${hostname}". Add "${hostname}" in Firebase Console → Authentication → Settings → Authorized domains.`,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        category: 'operation_not_allowed',
        shouldFallbackToRedirect: false,
        message:
          'Google Sign-In is not enabled for this Firebase project. Enable Google under Firebase Console → Authentication → Sign-in method.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        category: 'network',
        shouldFallbackToRedirect: false,
        message:
          'Network request failed while connecting to Google Authentication. Check your connection and try again.',
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code,
        category: 'account_conflict',
        shouldFallbackToRedirect: false,
        message:
          'An account already exists with this email using a different sign-in method. Sign in with your original method first.',
      };
    default:
      return {
        code,
        category: 'unknown',
        shouldFallbackToRedirect: false,
        message: rawMessage || 'Google authentication failed. Please try again.',
      };
  }
}
