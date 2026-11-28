import crypto from 'node:crypto';
import { getDb, runInTransaction } from '../db.ts';
import {
  checkRateLimit,
  clearAuthCookies,
  createUserSession,
  hashPassword,
  LOCKOUT_DURATION_MS,
  logAudit,
  mapUserRow,
  MAX_LOGIN_ATTEMPTS,
  requireAuth,
  revokeOtherUserSessions,
  revokeSessionById,
  setAuthCookies,
  validatePasswordStrength,
  verifyPassword,
} from '../auth.ts';
import { HttpError, readJsonBody, sendJson } from '../httpUtils.ts';
import type { RequestContext } from '../types.ts';

export async function handleAuthRoutes(ctx: RequestContext): Promise<boolean> {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;

  if (pathname === '/api/auth/status' && method === 'GET') {
    const db = getDb();
    const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    sendJson(res, 200, {
      needsSetup: row.cnt === 0,
      authenticated: Boolean(ctx.user),
      user: ctx.user,
      csrfToken: ctx.csrfToken,
    });
    return true;
  }

  if (pathname === '/api/auth/setup' && method === 'POST') {
    if (!checkRateLimit(`setup:${ip}`, 10, 60 * 1000)) {
      throw new HttpError(429, 'Too many setup attempts. Please wait a minute.');
    }
    const db = getDb();
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim().toLowerCase();
    const fullName = String(body.fullName || 'Administrator').trim();
    const email = String(body.email || '').trim();
    const password = String(body.password || '');

    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      throw new HttpError(400, 'Username must be at least 3 characters (letters, numbers, ., _, -).');
    }
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }

    const id = `USR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);

    const createdRow = runInTransaction(() => {
      const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
      if (countRow.cnt > 0) {
        throw new HttpError(403, 'Initial setup has already been completed.');
      }

      db.prepare(
        `INSERT INTO users (id, username, full_name, email, role, password_hash, is_active, must_reset_password, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Administrator', ?, 1, 0, ?, ?)`
      ).run(id, username, fullName, email, passwordHash, now, now);

      return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    });

    const user = mapUserRow(createdRow);
    const session = createUserSession(user.id, ip, String(req.headers['user-agent'] || ''));
    setAuthCookies(req, res, session.rawToken, session.csrfToken);
    logAudit(user, 'initial_admin_setup', 'user', user.id, { username: user.username }, ip);

    sendJson(res, 201, { user, csrfToken: session.csrfToken });
    return true;
  }

  if (pathname === '/api/auth/admin-reset' && method === 'POST') {
    if (!checkRateLimit(`admin-reset:${ip}`, 5, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many reset attempts from this address. Please wait 15 minutes.');
    }

    const envResetToken = (process.env.ADMIN_RESET_TOKEN || '').trim();
    if (!envResetToken) {
      throw new HttpError(403, 'Administrator token reset is not configured on this server. Please configure ADMIN_RESET_TOKEN in project environment variables or use the local reset script.');
    }

    const body = await readJsonBody(req);
    const providedToken = String(body.resetToken || '').trim();
    const newPassword = String(body.newPassword || '');

    if (!providedToken) {
      throw new HttpError(400, 'Security verification token is required.');
    }

    const tokenBuffer = Buffer.from(providedToken);
    const secretBuffer = Buffer.from(envResetToken);
    if (tokenBuffer.length !== secretBuffer.length || !crypto.timingSafeEqual(tokenBuffer, secretBuffer)) {
      logAudit(null, 'admin_reset_invalid_token', 'auth', null, {}, ip);
      throw new HttpError(401, 'Invalid security verification token.');
    }

    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }

    const db = getDb();
    const adminUser = db.prepare("SELECT * FROM users WHERE role = 'Administrator' ORDER BY created_at ASC LIMIT 1").get() as any;

    if (!adminUser) {
      throw new HttpError(404, 'No administrator account found in database.');
    }

    const newHash = hashPassword(newPassword);
    const now = new Date().toISOString();

    runInTransaction(() => {
      db.prepare('UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, must_reset_password = 0, updated_at = ? WHERE id = ?').run(
        newHash,
        now,
        adminUser.id
      );
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(adminUser.id);
    });

    logAudit(mapUserRow(adminUser), 'admin_password_reset_via_token', 'user', adminUser.id, { username: adminUser.username }, ip);

    sendJson(res, 200, {
      ok: true,
      message: `Administrator password for @${adminUser.username} has been successfully reset. Please sign in with your new password.`,
      username: adminUser.username,
    });
    return true;
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    if (!checkRateLimit(`login:${ip}`, 15, 60 * 1000)) {
      throw new HttpError(429, 'Too many login attempts from this address. Please wait a minute.');
    }

    const body = await readJsonBody(req);
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!username || !password) {
      throw new HttpError(400, 'Username and password are required.');
    }

    const db = getDb();
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as any;

    if (!row) {
      logAudit(null, 'login_failed', 'auth', null, { username, reason: 'unknown_user' }, ip);
      throw new HttpError(401, 'Invalid username or password.');
    }

    if (!row.is_active) {
      logAudit(null, 'login_blocked_inactive', 'user', row.id, { username }, ip);
      throw new HttpError(403, 'Account is deactivated. Contact an Administrator.');
    }

    const nowMs = Date.now();
    if (row.locked_until && new Date(row.locked_until).getTime() > nowMs) {
      const waitSec = Math.ceil((new Date(row.locked_until).getTime() - nowMs) / 1000);
      throw new HttpError(429, `Account temporarily locked due to failed attempts. Try again in ${waitSec}s.`);
    }

    const valid = verifyPassword(password, row.password_hash);
    if (!valid) {
      const nextAttempts = (Number(row.failed_attempts) || 0) + 1;
      const lockedUntil =
        nextAttempts >= MAX_LOGIN_ATTEMPTS
          ? new Date(nowMs + LOCKOUT_DURATION_MS).toISOString()
          : null;

      db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?').run(
        nextAttempts,
        lockedUntil,
        new Date().toISOString(),
        row.id
      );

      logAudit(
        null,
        lockedUntil ? 'account_locked' : 'login_failed',
        'user',
        row.id,
        { username, failedAttempts: nextAttempts },
        ip
      );

      if (lockedUntil) {
        throw new HttpError(429, 'Too many failed login attempts. Account locked for 5 minutes.');
      }
      throw new HttpError(401, 'Invalid username or password.');
    }

    const nowIso = new Date().toISOString();
    db.prepare(
      'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?'
    ).run(nowIso, nowIso, row.id);

    const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id);
    const user = mapUserRow(updatedRow);
    const session = createUserSession(user.id, ip, String(req.headers['user-agent'] || ''));
    setAuthCookies(req, res, session.rawToken, session.csrfToken);
    logAudit(user, 'login_success', 'user', user.id, { role: user.role }, ip);

    sendJson(res, 200, { user, csrfToken: session.csrfToken });
    return true;
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (ctx.sessionId) {
      revokeSessionById(ctx.sessionId);
    }
    if (ctx.user) {
      logAudit(ctx.user, 'logout', 'user', ctx.user.id, {}, ip);
    }
    clearAuthCookies(req, res);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = requireAuth(ctx);
    sendJson(res, 200, { user, csrfToken: ctx.csrfToken });
    return true;
  }

  if (pathname === '/api/auth/change-password' && method === 'POST') {
    const user = requireAuth(ctx);
    if (!checkRateLimit(`change_pwd:${user.id}:${ip}`, 10, 5 * 60 * 1000)) {
      throw new HttpError(429, 'Too many password change attempts. Please wait a few minutes.');
    }
    const body = await readJsonBody(req);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');

    const db = getDb();
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as any;
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      throw new HttpError(400, 'Current password is incorrect.');
    }

    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }

    db.prepare(
      'UPDATE users SET password_hash = ?, must_reset_password = 0, updated_at = ? WHERE id = ?'
    ).run(hashPassword(newPassword), new Date().toISOString(), user.id);

    if (ctx.sessionId) {
      revokeOtherUserSessions(user.id, ctx.sessionId);
    }

    logAudit(user, 'password_changed', 'user', user.id, {}, ip);
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}
