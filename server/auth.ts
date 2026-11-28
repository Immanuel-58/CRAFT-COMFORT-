import crypto from 'node:crypto';
import type http from 'node:http';
import { getDb } from './db.ts';
import type { AuthUser, RequestContext, UserRole } from './types.ts';

const SESSION_COOKIE_NAME = 'cc_session';
const CSRF_COOKIE_NAME = 'cc_csrf';
const SESSION_DURATION_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes

// Sliding-window in-memory rate limiter per IP
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  if (rateBuckets.size > 500) {
    for (const [k, vals] of rateBuckets.entries()) {
      const fresh = vals.filter(t => t > cutoff);
      if (fresh.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, fresh);
    }
  }
  const timestamps = (rateBuckets.get(key) || []).filter(t => t > cutoff);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.argon2Sync('argon2id', {
    message: password,
    nonce: salt,
    parallelism: 1,
    tagLength: 32,
    memory: 65536,
    passes: 3,
  });
  return `argon2id$m=65536,t=3,p=1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split('$');
    if (parts.length !== 4 || parts[0] !== 'argon2id') return false;
    const salt = Buffer.from(parts[2], 'base64');
    const expected = Buffer.from(parts[3], 'base64');
    const actual = crypto.argon2Sync('argon2id', {
      message: password,
      nonce: salt,
      parallelism: 1,
      tagLength: expected.length,
      memory: 65536,
      passes: 3,
    });
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function validatePasswordStrength(password: string): string | null {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must not exceed 128 characters.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include both letters and numbers.';
  }
  return null;
}

export function parseCookies(req: http.IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isSecureConnection(req: http.IncomingMessage): boolean {
  if (process.env.COOKIE_SECURE === 'true') {
    return true;
  }
  if ((req.socket as any).encrypted) {
    return true;
  }
  if (process.env.TRUST_PROXY === 'true') {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    return proto === 'https';
  }
  return false;
}

export function setAuthCookies(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  rawToken: string,
  csrfToken: string
): void {
  const secureAttr = isSecureConnection(req) ? '; Secure' : '';
  const maxAge = Math.floor(SESSION_DURATION_MS / 1000);
  res.setHeader('Set-Cookie', [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secureAttr}`,
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; Path=/; SameSite=Lax; Max-Age=${maxAge}${secureAttr}`,
  ]);
}

export function clearAuthCookies(req: http.IncomingMessage, res: http.ServerResponse): void {
  const secureAttr = isSecureConnection(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', [
    `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secureAttr}`,
    `${CSRF_COOKIE_NAME}=; Path=/; SameSite=Lax; Max-Age=0${secureAttr}`,
  ]);
}

export function mapUserRow(row: any): AuthUser {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email || '',
    role: row.role as UserRole,
    isActive: Boolean(row.is_active),
    mustResetPassword: Boolean(row.must_reset_password),
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createUserSession(
  userId: string,
  ipAddress: string,
  userAgent: string
): { rawToken: string; csrfToken: string; sessionId: string; expiresAt: string } {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const sessionId = `SES-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS).toISOString();

  // Prune expired sessions
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());

  db.prepare(
    `INSERT INTO sessions (id, token_hash, csrf_token, user_id, expires_at, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(sessionId, tokenHash, csrfToken, userId, expiresAt, ipAddress, userAgent, now.toISOString());

  return { rawToken, csrfToken, sessionId, expiresAt };
}

export function resolveSession(req: http.IncomingMessage): {
  user: AuthUser | null;
  csrfToken: string | null;
  sessionId: string | null;
} {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return { user: null, csrfToken: null, sessionId: null };
  }

  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  const nowIso = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.csrf_token, s.expires_at, u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as any;

  if (!row) {
    return { user: null, csrfToken: null, sessionId: null };
  }

  if (row.expires_at <= nowIso || !row.is_active) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    return { user: null, csrfToken: null, sessionId: null };
  }

  return {
    user: mapUserRow(row),
    csrfToken: row.csrf_token,
    sessionId: row.session_id,
  };
}

export function revokeSessionById(sessionId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
}

export function revokeAllUserSessions(userId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function revokeOtherUserSessions(userId: string, keepSessionId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, keepSessionId);
}

export function verifyCsrfHeader(ctx: RequestContext): boolean {
  if (ctx.method === 'GET' || ctx.method === 'HEAD' || ctx.method === 'OPTIONS') {
    return true;
  }
  if (!ctx.csrfToken) return false;
  const headerVal = String(ctx.req.headers['x-csrf-token'] || '');
  if (!headerVal) return false;
  const expectedBuf = Buffer.from(ctx.csrfToken);
  const actualBuf = Buffer.from(headerVal);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function logAudit(
  actor: AuthUser | null,
  action: string,
  entityType: string,
  entityId: string | null,
  details: unknown = {},
  ipAddress: string = ''
): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_logs (actor_user_id, actor_username, actor_role, action, entity_type, entity_id, details_json, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      actor?.id || null,
      actor?.username || 'system',
      actor?.role || 'system',
      action,
      entityType,
      entityId,
      JSON.stringify(details ?? {}),
      ipAddress,
      new Date().toISOString()
    );
  } catch (err) {
    console.error('[Audit Log Error]', err);
  }
}

export function getClientIp(req: http.IncomingMessage): string {
  if (process.env.TRUST_PROXY === 'true') {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (fwd) return fwd;
  }
  return req.socket.remoteAddress || 'unknown';
}

export function requireAuth(ctx: RequestContext): AuthUser {
  if (!ctx.user) {
    const err = new Error('Authentication required');
    (err as any).statusCode = 401;
    throw err;
  }
  return ctx.user;
}

export function requireRole(ctx: RequestContext, allowed: UserRole[]): AuthUser {
  const user = requireAuth(ctx);
  if (!allowed.includes(user.role)) {
    const err = new Error(`Forbidden: Requires ${allowed.join(' or ')} role`);
    (err as any).statusCode = 403;
    throw err;
  }
  return user;
}

export function seedAdminFromEnvIfEmpty(): void {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const envUser = (process.env.CRAFT_COMFORT_ADMIN_USER || '').trim();
  const envPass = process.env.CRAFT_COMFORT_ADMIN_PASS || '';
  if (!envUser || !envPass) return;

  const strengthErr = validatePasswordStrength(envPass);
  if (strengthErr) {
    console.warn('[Auth] CRAFT_COMFORT_ADMIN_PASS skipped:', strengthErr);
    return;
  }

  const now = new Date().toISOString();
  const id = `USR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  db.prepare(
    `INSERT INTO users (id, username, full_name, email, role, password_hash, is_active, must_reset_password, created_at, updated_at)
     VALUES (?, ?, 'System Administrator', '', 'Administrator', ?, 1, 0, ?, ?)`
  ).run(id, envUser.toLowerCase(), hashPassword(envPass), now, now);
}

export { MAX_LOGIN_ATTEMPTS, LOCKOUT_DURATION_MS };
