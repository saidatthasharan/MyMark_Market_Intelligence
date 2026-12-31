import type { NextFunction, RequestHandler, Response } from 'express';
import type { AuthenticatedRequest } from './guards.ts';

// The only API routes that work without a session. Every other /api route,
// including any added later, is refused until the caller signs in.
const OPEN_ROUTES: { method: string; path: RegExp }[] = [
  { method: 'GET', path: /^\/health$/ },
  { method: 'GET', path: /^\/auth\/status$/ },
  { method: 'POST', path: /^\/auth\/(login|claim|logout)$/ },
  // Verifies its own HMAC signature, or requires an administrator session.
  { method: 'POST', path: /^\/webhooks\/ingest\/[^/]+$/ },
];

const MAX_PASSWORD_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

/** True only for a browser on the same machine, not for a visitor through a hosting proxy. */
export function isLocalRequest(req: AuthenticatedRequest): boolean {
  const address = req.socket.remoteAddress ?? '';
  const loopback = address === '::1' || address.replace(/^::ffff:/, '').startsWith('127.');
  const proxied = Boolean(
    req.headers['x-forwarded-for'] || req.headers['x-forwarded-host'] || req.headers.forwarded
  );
  return loopback && !proxied && process.env.NODE_ENV !== 'production';
}

/** Mount on /api, after the session middleware and before every route. */
export function createSignInGate(): RequestHandler {
  // Counted for the whole server: there is one shared password, and the
  // caller's address cannot be trusted behind an unknown proxy.
  let failures = { count: 0, resetAt: 0 };

  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const path = req.path.toLowerCase().replace(/\/+$/, '');
    const open = OPEN_ROUTES.some((route) => route.method === req.method && route.path.test(path));

    if (!open) {
      if (req.mmiSession) {
        next();
        return;
      }
      res.status(401).json({ error: 'Please sign in to continue.', code: 'SIGN_IN_REQUIRED' });
      return;
    }

    if (path === '/auth/claim' && !isLocalRequest(req)) {
      res.status(403).json({
        error: 'The first administrator password cannot be set over the internet. Set MMI_ADMIN_PASSCODE on the server.',
        code: 'CLAIM_LOCAL_ONLY',
      });
      return;
    }

    if (path === '/auth/login') {
      const now = Date.now();
      if (failures.resetAt <= now) failures = { count: 0, resetAt: now + ATTEMPT_WINDOW_MS };
      if (failures.count >= MAX_PASSWORD_ATTEMPTS) {
        res.setHeader('Retry-After', String(Math.ceil((failures.resetAt - now) / 1000)));
        res.status(429).json({ error: 'Too many wrong passwords. Please wait 15 minutes.', code: 'TOO_MANY_ATTEMPTS' });
        return;
      }
      failures.count += 1;
      res.on('finish', () => {
        if (res.statusCode < 400) failures.count = 0;
      });
    }
    next();
  };
}
