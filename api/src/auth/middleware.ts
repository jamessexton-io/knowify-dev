import type { NextFunction, Request, Response } from 'express';
import { getAuth } from 'firebase-admin/auth';
import { config } from '../config.js';

export interface AuthedUser {
  uid: string;
  email: string;
  displayName: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthedUser;
    }
  }
}

export function isEmailAllowed(email: string, allowlist: string[] = config.allowedEmails): boolean {
  if (allowlist.length === 0) return true;
  return allowlist.includes(email.trim().toLowerCase());
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (config.authMode === 'dev') {
    const email = String(req.header('x-dev-email') ?? 'james@knowify.dev').trim().toLowerCase();
    const displayName = String(req.header('x-dev-name') ?? 'James').trim() || 'James';
    if (!isEmailAllowed(email)) {
      res.status(403).json({ error: 'Account is not on the private allowlist.' });
      return;
    }
    const uid = `dev_${email.replace(/[^a-z0-9]/g, '_')}`;
    req.user = { uid, email, displayName };
    next();
    return;
  }

  const header = req.header('authorization') ?? '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    res.status(401).json({ error: 'Missing Bearer ID token.' });
    return;
  }

  try {
    const decoded = await getAuth().verifyIdToken(match[1]);
    const email = (decoded.email ?? '').toLowerCase();
    if (!email || !isEmailAllowed(email)) {
      res.status(403).json({ error: 'Account is not authorized for this private instance.' });
      return;
    }
    req.user = {
      uid: decoded.uid,
      email,
      displayName: decoded.name || email.split('@')[0] || 'User',
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
  }
}
