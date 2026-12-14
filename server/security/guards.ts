import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

// 1. Outbound URL validation (blocks private/loopback/link-local addresses and non-HTTP schemes)
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  'metadata.google.internal',
  '169.254.169.254',
]);

export const APPROVED_PUBLIC_HOSTS = new Set([
  'api.worldbank.org',
  'news.google.com',
  'hn.algolia.com',
  'feeds.reuters.com',
  'rss.nytimes.com',
]);

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function validateOutboundUrl(
  rawUrl: string,
  options?: { enforceAllowlist?: boolean }
): { valid: boolean; reason?: string; parsed?: URL } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) {
      return { valid: false, reason: 'Credentials embedded in connector URLs are not permitted.' };
    }
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
      return { valid: false, reason: 'Non-standard outbound ports are not permitted.' };
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, reason: 'Only http:// and https:// URLs are permitted.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      BLOCKED_HOSTNAMES.has(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      isPrivateIpv4(host) ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:')
    ) {
      return { valid: false, reason: 'Private, loopback, and metadata host addresses are blocked.' };
    }
    if (options?.enforceAllowlist && !APPROVED_PUBLIC_HOSTS.has(host)) {
      return {
        valid: false,
        reason: `Host "${host}" is not in the approved public connector allowlist.`,
      };
    }
    return { valid: true, parsed };
  } catch {
    return { valid: false, reason: 'Invalid URL format.' };
  }
}

export function sanitizeDisplayUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

// 2. Untrusted external text sanitization (HTML stripping + prompt-injection neutralization)
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /disregard\s+(all\s+)?prior\s+(rules|instructions)/gi,
  /you\s+are\s+now\s+(a|an)\s+/gi,
  /system\s*prompt\s*:/gi,
  /<\/?(script|style|iframe|object|embed)[^>]*>/gi,
];

export function sanitizeExternalText(input: string, maxLength = 1200): string {
  if (!input || typeof input !== 'string') return '';
  let text = input
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

  for (const pattern of INJECTION_PATTERNS) {
    text = text.replace(pattern, '[filtered-external-phrase]');
  }

  return text.slice(0, maxLength);
}

// 3. Password hashing (scrypt) and timing-safe checks
export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function sha256(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

// 4. Webhook HMAC-SHA256 verification
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const cleaned = signatureHeader.replace(/^sha256=/i, '').trim();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(cleaned, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

// 5. Express auth helpers
export interface AuthenticatedRequest extends Request {
  mmiSession?: {
    actorName: string;
    role: string;
  };
}

export function createSessionMiddleware(
  lookupSession: (tokenHash: string) => { actorName: string; role: string } | null
) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token) {
        const session = lookupSession(hashToken(token));
        if (session) {
          req.mmiSession = session;
        }
      }
    }
    next();
  };
}

export function requireAdminAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.mmiSession || req.mmiSession.role !== 'Administrator') {
    res.status(401).json({
      error: 'Administrator sign-in is required for this action. Sign in under Governance & Admin.',
    });
    return;
  }
  next();
}
