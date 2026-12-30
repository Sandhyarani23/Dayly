import type { Response, NextFunction } from 'express';
import { requireAuth, type AuthenticatedRequest, type VerifiedUser } from './auth.ts';

function parseCsvEnv(raw: string | undefined, lowerCase = false): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean)
      .map((s) => (lowerCase ? s.toLowerCase() : s))
  );
}

function getAllowLists(): { uids: Set<string>; emails: Set<string> } {
  return {
    uids: parseCsvEnv(process.env.ADMIN_UIDS, false),
    emails: parseCsvEnv(process.env.ADMIN_EMAILS, true),
  };
}

/**
 * True only when at least one explicit administrator UID or email is configured
 * in server-side environment variables. Always fails closed when unconfigured.
 */
export function isAdminConfigured(): boolean {
  const { uids, emails } = getAllowLists();
  return uids.size > 0 || emails.size > 0;
}

/**
 * Strict server-side administrator verification.
 * Requires a verified Firebase ID token with email_verified === true AND an
 * explicit match in ADMIN_UIDS or ADMIN_EMAILS.
 * Never trusts client headers, body fields, or frontend state.
 */
export function isAdminUser(user?: VerifiedUser): boolean {
  if (!user || !user.uid || user.emailVerified !== true) {
    return false;
  }
  const { uids, emails } = getAllowLists();
  if (uids.size === 0 && emails.size === 0) {
    return false;
  }
  if (uids.has(user.uid)) {
    return true;
  }
  if (user.email && emails.has(user.email.trim().toLowerCase())) {
    return true;
  }
  return false;
}

export function getAdminCheckResponse(user?: VerifiedUser): {
  isAdmin: boolean;
  configured: boolean;
  uid: string | null;
  emailVerified: boolean;
  role: 'admin' | 'user';
} {
  const allowed = isAdminUser(user);
  return {
    isAdmin: allowed,
    configured: isAdminConfigured(),
    uid: user?.uid ?? null,
    emailVerified: Boolean(user?.emailVerified),
    role: allowed ? 'admin' : 'user',
  };
}

/**
 * Express middleware enforcing Firebase authentication + explicit admin RBAC.
 * Returns 401 if unauthenticated, 403 if not explicitly authorized.
 */
export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  void requireAuth(req, res, () => {
    if (!isAdminUser(req.user)) {
      res.status(403).json({
        error: 'Forbidden: Administrator access is restricted to explicitly authorized accounts.',
      });
      return;
    }
    next();
  });
}
