import crypto from 'node:crypto';
import fs from 'node:fs';
import { getDb, getNextAvailableDocumentNumber, runInTransaction } from '../db.ts';
import {
  hashPassword,
  logAudit,
  mapUserRow,
  requireAuth,
  requireRole,
  revokeAllUserSessions,
  validatePasswordStrength,
} from '../auth.ts';
import {
  createDatabaseBackup,
  restoreBackupById,
  restoreFromUploadedBuffer,
} from '../backup.ts';
import { createImmediateNotification } from '../notifications.ts';
import { HttpError, readJsonBody, readRawBody, sendJson } from '../httpUtils.ts';
import type { DocSequenceType, RequestContext, UserRole } from '../types.ts';

const VALID_ROLES = new Set<UserRole>(['Administrator', 'Manager', 'Staff']);
const VALID_SEQ_TYPES = new Set<DocSequenceType>([
  'quotation',
  'invoice',
  'amc',
  'service_ticket',
  'credit_note',
  'debit_note',
  'inventory_item',
]);

function isSafeMediaUrl(urlVal: unknown): boolean {
  if (!urlVal) return true;
  if (typeof urlVal !== 'string') return false;
  const trimmed = urlVal.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return false;
}

export async function handleAdminRoutes(ctx: RequestContext): Promise<boolean> {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;

  // Company Settings
  if (pathname === '/api/company') {
    if (method === 'GET') {
      requireAuth(ctx);
      const db = getDb();
      const row = db.prepare('SELECT data_json FROM company_settings WHERE id = 1').get() as
        | { data_json: string }
        | undefined;
      sendJson(res, 200, row ? JSON.parse(row.data_json) : null);
      return true;
    }
    if (method === 'PUT') {
      const admin = requireRole(ctx, ['Administrator']);
      const body = await readJsonBody(req);
      if (!body || typeof body !== 'object' || !String(body.name || '').trim()) {
        throw new HttpError(400, 'Valid company profile with company name is required.');
      }
      if (body.branding && typeof body.branding === 'object') {
        const b = body.branding as Record<string, unknown>;
        if (!isSafeMediaUrl(b.mitsubishiLogoUrl) || !isSafeMediaUrl(b.stampImageUrl) || !isSafeMediaUrl(b.signatureImageUrl)) {
          throw new HttpError(400, 'Invalid branding image URL format. Only relative paths, HTTP(S) URLs, or PNG/JPEG/WEBP data URIs are permitted.');
        }
      }
      const now = new Date().toISOString();
      const db = getDb();
      db.prepare(
        `INSERT INTO company_settings (id, data_json, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
      ).run(JSON.stringify(body), now);

      logAudit(admin, 'company_settings_updated', 'company_settings', '1', { name: body.name }, ip);
      createImmediateNotification(
        'Administration',
        'info',
        'Company Settings Updated',
        `${admin.username} updated company settings for future documents. Issued documents remain unchanged.`,
        'company_settings',
        '1'
      );
      sendJson(res, 200, body);
      return true;
    }
  }

  // Document Sequences
  if (pathname === '/api/sequences' && method === 'GET') {
    requireAuth(ctx);
    const db = getDb();
    const rows = db.prepare('SELECT * FROM document_sequences ORDER BY doc_type ASC').all() as any[];
    sendJson(
      res,
      200,
      rows.map(r => ({
        docType: r.doc_type,
        prefix: r.prefix,
        nextNumber: r.next_number,
        financialYear: r.financial_year,
        padding: r.padding,
        formatPattern: r.format_pattern,
        updatedAt: r.updated_at,
        previewNext: getNextAvailableDocumentNumber(r.doc_type as DocSequenceType).documentNumber,
      }))
    );
    return true;
  }

  const seqNextMatch = pathname.match(/^\/api\/sequences\/([^/]+)\/next$/);
  if (seqNextMatch && method === 'GET') {
    requireAuth(ctx);
    const docType = seqNextMatch[1] as DocSequenceType;
    if (!VALID_SEQ_TYPES.has(docType)) {
      throw new HttpError(400, 'Invalid sequence document type');
    }
    sendJson(res, 200, getNextAvailableDocumentNumber(docType));
    return true;
  }

  const seqUpdateMatch = pathname.match(/^\/api\/sequences\/([^/]+)$/);
  if (seqUpdateMatch && method === 'PUT') {
    const admin = requireRole(ctx, ['Administrator']);
    const docType = seqUpdateMatch[1] as DocSequenceType;
    if (!VALID_SEQ_TYPES.has(docType)) {
      throw new HttpError(400, 'Invalid sequence document type');
    }
    const body = await readJsonBody(req);
    const prefix = String(body.prefix ?? '').trim();
    const financialYear = String(body.financialYear ?? '').trim();
    const padding = Math.min(6, Math.max(1, Number(body.padding) || 3));
    const nextNumber = Math.max(1, Number(body.nextNumber) || 1);
    const formatPattern = String(body.formatPattern || '{PREFIX}{NUM}').trim();

    if (!prefix) {
      throw new HttpError(400, 'Prefix is required');
    }

    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE document_sequences
       SET prefix = ?, financial_year = ?, padding = ?, next_number = ?, format_pattern = ?, updated_at = ?
       WHERE doc_type = ?`
    ).run(prefix, financialYear, padding, nextNumber, formatPattern, now, docType);

    logAudit(admin, 'sequence_updated', 'document_sequence', docType, { prefix, financialYear, nextNumber }, ip);
    const updated = db.prepare('SELECT * FROM document_sequences WHERE doc_type = ?').get(docType) as any;
    sendJson(res, 200, {
      docType: updated.doc_type,
      prefix: updated.prefix,
      nextNumber: updated.next_number,
      financialYear: updated.financial_year,
      padding: updated.padding,
      formatPattern: updated.format_pattern,
      updatedAt: updated.updated_at,
      previewNext: getNextAvailableDocumentNumber(docType).documentNumber,
    });
    return true;
  }

  // User Management (Administrator ONLY)
  if (pathname === '/api/users') {
    if (method === 'GET') {
      requireRole(ctx, ['Administrator']);
      const db = getDb();
      const rows = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all();
      sendJson(res, 200, rows.map(mapUserRow));
      return true;
    }

    if (method === 'POST') {
      const admin = requireRole(ctx, ['Administrator']);
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim().toLowerCase();
      const fullName = String(body.fullName || '').trim();
      const email = String(body.email || '').trim();
      const role = String(body.role || 'Staff').trim() as UserRole;
      const password = String(body.password || '');

      if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
        throw new HttpError(400, 'Username must be at least 3 characters (letters, numbers, ., _, -).');
      }
      if (!fullName) {
        throw new HttpError(400, 'Full name is required.');
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new HttpError(400, 'Email format is invalid.');
      }
      if (!VALID_ROLES.has(role)) {
        throw new HttpError(400, 'Invalid role selected. Allowed roles: Administrator, Manager, Staff.');
      }
      const strengthErr = validatePasswordStrength(password);
      if (strengthErr) {
        throw new HttpError(400, strengthErr);
      }

      const db = getDb();
      const id = `USR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);

      try {
        runInTransaction(() => {
          const dup = db
            .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
            .get(username);
          if (dup) {
            throw new HttpError(409, `Username "${username}" already exists.`);
          }

          db.prepare(
            `INSERT INTO users (id, username, full_name, email, role, password_hash, is_active, must_reset_password, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
          ).run(
            id,
            username,
            fullName,
            email,
            role,
            passwordHash,
            body.mustResetPassword ? 1 : 0,
            now,
            now
          );
        });
      } catch (err: any) {
        if (err instanceof HttpError) throw err;
        const msg = String(err?.message || '');
        if (/unique|duplicate/i.test(msg)) {
          throw new HttpError(409, `Username "${username}" already exists.`);
        }
        throw new HttpError(500, 'User creation failed due to an internal server error.');
      }

      logAudit(admin, 'user_created', 'user', id, { username, role }, ip);
      const created = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      sendJson(res, 201, mapUserRow(created));
      return true;
    }
  }

  const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch && method === 'PUT') {
    const admin = requireRole(ctx, ['Administrator']);
    const id = decodeURIComponent(userMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
    if (!existing) {
      throw new HttpError(404, 'User not found');
    }

    const body = await readJsonBody(req);
    const fullName = String(body.fullName ?? existing.full_name).trim();
    const email = String(body.email ?? existing.email).trim();
    const role = String(body.role ?? existing.role) as UserRole;
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;

    if (!VALID_ROLES.has(role)) {
      throw new HttpError(400, 'Invalid role');
    }

    if (id === admin.id && (!isActive || role !== 'Administrator')) {
      throw new HttpError(400, 'You cannot deactivate or demote your own Administrator account.');
    }

    // Protect last active administrator
    if (existing.role === 'Administrator' && (!isActive || role !== 'Administrator')) {
      const otherAdmins = db
        .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'Administrator' AND is_active = 1 AND id != ?")
        .get(id) as { cnt: number };
      if (otherAdmins.cnt === 0) {
        throw new HttpError(400, 'At least one active Administrator must remain.');
      }
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE users SET full_name = ?, email = ?, role = ?, is_active = ?, locked_until = NULL, failed_attempts = 0, updated_at = ?
       WHERE id = ?`
    ).run(fullName, email, role, isActive, now, id);

    if (!isActive) {
      revokeAllUserSessions(id);
    }

    logAudit(admin, 'user_updated', 'user', id, { fullName, role, isActive: Boolean(isActive) }, ip);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    sendJson(res, 200, mapUserRow(updated));
    return true;
  }

  const userResetMatch = pathname.match(/^\/api\/users\/([^/]+)\/reset-password$/);
  if (userResetMatch && method === 'POST') {
    const admin = requireRole(ctx, ['Administrator']);
    const id = decodeURIComponent(userResetMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
    if (!existing) {
      throw new HttpError(404, 'User not found');
    }

    const body = await readJsonBody(req);
    const newPassword = String(body.newPassword || '');
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }

    db.prepare(
      `UPDATE users SET password_hash = ?, must_reset_password = 1, failed_attempts = 0, locked_until = NULL, updated_at = ?
       WHERE id = ?`
    ).run(hashPassword(newPassword), new Date().toISOString(), id);

    revokeAllUserSessions(id);
    logAudit(admin, 'user_password_reset', 'user', id, { targetUsername: existing.username }, ip);
    sendJson(res, 200, { ok: true });
    return true;
  }

  // Audit Logs (Administrator ONLY)
  if (pathname === '/api/audit-logs' && method === 'GET') {
    requireRole(ctx, ['Administrator']);
    const db = getDb();
    const limit = Math.min(500, Math.max(10, Number(url.searchParams.get('limit')) || 150));
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();

    const rows = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(limit) as any[];
    let logs = rows.map(r => ({
      id: r.id,
      actorUserId: r.actor_user_id,
      actorUsername: r.actor_username,
      actorRole: r.actor_role,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      details: (() => {
        try {
          return JSON.parse(r.details_json);
        } catch {
          return {};
        }
      })(),
      ipAddress: r.ip_address,
      createdAt: r.created_at,
    }));

    if (search) {
      logs = logs.filter(
        l =>
          l.actorUsername.toLowerCase().includes(search) ||
          l.action.toLowerCase().includes(search) ||
          l.entityType.toLowerCase().includes(search) ||
          String(l.entityId || '').toLowerCase().includes(search)
      );
    }

    sendJson(res, 200, logs);
    return true;
  }

  // Database Backup & Recovery (Administrator ONLY)
  if (pathname === '/api/backups/settings') {
    if (method === 'GET') {
      requireRole(ctx, ['Administrator']);
      const db = getDb();
      const row = db.prepare('SELECT * FROM backup_settings WHERE id = 1').get() as any;
      sendJson(res, 200, {
        autoDailyEnabled: Boolean(row?.auto_daily_enabled ?? 1),
        retentionDays: row?.retention_days ?? 14,
        lastAutoBackupAt: row?.last_auto_backup_at ?? null,
        emailNotifications: (() => {
          try {
            return JSON.parse(row?.email_notifications_json || '{}');
          } catch {
            return { enabled: false };
          }
        })(),
      });
      return true;
    }

    if (method === 'PUT') {
      const admin = requireRole(ctx, ['Administrator']);
      const body = await readJsonBody(req);
      const autoDaily = body.autoDailyEnabled ? 1 : 0;
      const retentionDays = Math.min(365, Math.max(1, Number(body.retentionDays) || 14));
      const emailJson = JSON.stringify(body.emailNotifications || { enabled: false });

      const db = getDb();
      db.prepare(
        `UPDATE backup_settings SET auto_daily_enabled = ?, retention_days = ?, email_notifications_json = ? WHERE id = 1`
      ).run(autoDaily, retentionDays, emailJson);

      logAudit(admin, 'backup_settings_updated', 'backup_settings', '1', { autoDaily, retentionDays }, ip);
      sendJson(res, 200, { ok: true });
      return true;
    }
  }

  if (pathname === '/api/backups') {
    if (method === 'GET') {
      requireRole(ctx, ['Administrator']);
      const db = getDb();
      const rows = db.prepare('SELECT * FROM backup_history ORDER BY created_at DESC').all() as any[];
      sendJson(
        res,
        200,
        rows.map(r => ({
          id: r.id,
          filename: r.filename,
          backupType: r.backup_type,
          sizeBytes: r.size_bytes,
          checksum: r.checksum,
          integrityStatus: r.integrity_status,
          fileExists: Boolean(r.file_path && fs.existsSync(r.file_path)),
          createdBy: r.created_by,
          createdAt: r.created_at,
        }))
      );
      return true;
    }

    if (method === 'POST') {
      const admin = requireRole(ctx, ['Administrator']);
      const created = (await createDatabaseBackup('manual', admin.username)) as any;
      logAudit(admin, 'backup_created', 'database', created.id, { filename: created.filename }, ip);
      sendJson(res, 201, {
        id: created.id,
        filename: created.filename,
        backupType: created.backup_type,
        sizeBytes: created.size_bytes,
        checksum: created.checksum,
        integrityStatus: created.integrity_status,
        fileExists: true,
        createdBy: created.created_by,
        createdAt: created.created_at,
      });
      return true;
    }
  }

  const backupDownloadMatch = pathname.match(/^\/api\/backups\/([^/]+)\/download$/);
  if (backupDownloadMatch && method === 'GET') {
    const admin = requireRole(ctx, ['Administrator']);
    const id = decodeURIComponent(backupDownloadMatch[1]);
    const db = getDb();
    const row = db.prepare('SELECT * FROM backup_history WHERE id = ?').get(id) as any;
    if (!row || !row.file_path || !fs.existsSync(row.file_path)) {
      throw new HttpError(404, 'Backup file not found on disk.');
    }

    logAudit(admin, 'backup_downloaded', 'database', id, { filename: row.filename }, ip);
    const stat = fs.statSync(row.file_path);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${row.filename}"`,
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(row.file_path).pipe(res);
    return true;
  }

  const backupRestoreMatch = pathname.match(/^\/api\/backups\/([^/]+)\/restore$/);
  if (backupRestoreMatch && method === 'POST') {
    const admin = requireRole(ctx, ['Administrator']);
    const id = decodeURIComponent(backupRestoreMatch[1]);
    const result = await restoreBackupById(id, admin, ip);
    sendJson(res, 200, result);
    return true;
  }

  if (pathname === '/api/backups/restore-upload' && method === 'POST') {
    const admin = requireRole(ctx, ['Administrator']);
    const buf = await readRawBody(req);
    const filename = String(url.searchParams.get('filename') || 'uploaded-backup.db');
    const result = await restoreFromUploadedBuffer(buf, filename, admin, ip);
    sendJson(res, 200, result);
    return true;
  }

  return false;
}
