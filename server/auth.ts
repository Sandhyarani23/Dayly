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

/**
 * Verifies Firebase ID token from Authorization: Bearer <token>.
 * Uses verifyIdToken(token) without checkRevoked so it needs no IAM permissions
 * and works on both Starter Tier and user-owned Firebase projects.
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

  if (!adminAuth) {
    res.status(503).json({
      error: 'Firebase authentication is not configured on this server.',
    });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid token';
    console.warn('Auth verification failed:', message);
    res.status(401).json({
      error: 'Your session has expired or is invalid. Please sign in again.',
    });
  }
}
