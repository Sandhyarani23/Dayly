import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';

export interface AuthenticatedRequest extends Request {
  user?: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
    name?: string;
  };
}

function loadFirebaseProjectId(): string | undefined {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID;
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      if (raw.projectId && raw.projectId !== 'remixed-project-id') {
        return raw.projectId;
      }
    }
  } catch {
    // Ignore read error and return undefined
  }
  return undefined;
}

const projectId = loadFirebaseProjectId();

let adminAuth: ReturnType<typeof getAuth> | null = null;
if (projectId) {
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  adminAuth = getAuth(app);
}

export function getConfiguredProjectId(): string | null {
  return projectId ?? null;
}

export interface VerifiedUser {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
}

/**
 * Verifies a Firebase ID token directly (shared by REST middleware and WebSocket upgrade).
 * Uses verifyIdToken(token) without checkRevoked so it needs no IAM permissions
 * and works on both Starter Tier and user-owned Firebase projects.
 */
export async function verifyFirebaseIdToken(token: string): Promise<VerifiedUser> {
  if (!token || !token.trim()) {
    throw Object.assign(new Error('Missing authentication token.'), { status: 401 });
  }
  if (!adminAuth) {
    throw Object.assign(new Error('Firebase authentication is not configured on this server.'), {
      status: 503,
    });
  }
  const decoded = await adminAuth.verifyIdToken(token.trim());
  return {
    uid: decoded.uid,
    email: decoded.email,
    emailVerified: decoded.email_verified,
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
  };
}

/**
 * Express middleware verifying Authorization: Bearer <token>.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
    });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  try {
    req.user = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 401;
    const message = err instanceof Error ? err.message : 'Invalid token';
    if (status === 503) {
      res.status(503).json({ error: message });
      return;
    }
    console.warn('Auth verification failed:', message);
    res.status(401).json({
      error: 'Your session has expired or is invalid. Please sign in again.',
    });
  }
}
