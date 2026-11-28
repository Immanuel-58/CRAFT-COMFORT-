import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  BACKUPS_DIR,
  createNativeSnapshot,
  getDb,
  replaceDatabaseWithFile,
} from './db.ts';
import { runMigrations } from './migrations.ts';
import { HttpError } from './httpUtils.ts';
import { logAudit } from './auth.ts';
import type { AuthUser } from './types.ts';

function computeSha256(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function verifySqliteBackupFile(filePath: string): { ok: boolean; error?: string } {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: 'Backup file does not exist.' };
  }
  const stat = fs.statSync(filePath);
  if (stat.size < 100) {
    return { ok: false, error: 'Backup file is empty or truncated.' };
  }
  const fd = fs.openSync(filePath, 'r');
  const header = Buffer.alloc(16);
  fs.readSync(fd, header, 0, 16, 0);
  fs.closeSync(fd);
  if (!header.toString('utf8', 0, 15).startsWith('SQLite format 3')) {
    return { ok: false, error: 'Invalid SQLite database file header.' };
  }

  let checkConn: DatabaseSync | null = null;
  try {
    checkConn = new DatabaseSync(filePath, { readOnly: true });
    const integrity = checkConn.prepare('PRAGMA integrity_check').get() as
      | { integrity_check: string }
      | undefined;
    if (!integrity || integrity.integrity_check !== 'ok') {
      return { ok: false, error: `SQLite integrity check failed: ${integrity?.integrity_check}` };
    }

    const tables = checkConn
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{ name: string }>;
    const tableSet = new Set(tables.map(t => t.name));
    for (const reqTable of ['company_settings', 'customers', 'documents']) {
      if (!tableSet.has(reqTable)) {
        return { ok: false, error: `Missing required Craft Comfort table: ${reqTable}` };
      }
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to inspect SQLite backup file.' };
  } finally {
    if (checkConn) {
      try {
        checkConn.close();
      } catch {
        // Ignore close error
      }
    }
  }
}

export async function createDatabaseBackup(
  backupType: 'manual' | 'scheduled' | 'pre_migration',
  createdBy: string = 'system'
) {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `craft-comfort-${backupType}-${ts}.db`;
  const destPath = path.join(BACKUPS_DIR, filename);

  await createNativeSnapshot(destPath);
  const check = verifySqliteBackupFile(destPath);
  if (!check.ok) {
    if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
    throw new HttpError(500, check.error || 'Backup integrity verification failed');
  }

  const stat = fs.statSync(destPath);
  const checksum = computeSha256(destPath);
  const id = `BKP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();

  const db = getDb();
  db.prepare(
    `INSERT INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'ok', ?, ?)`
  ).run(id, filename, destPath, backupType, stat.size, checksum, createdBy, now);

  if (backupType === 'scheduled') {
    db.prepare('UPDATE backup_settings SET last_auto_backup_at = ? WHERE id = 1').run(now);
  }

  applyRetentionPolicy();

  return db.prepare('SELECT * FROM backup_history WHERE id = ?').get(id);
}

export function applyRetentionPolicy(): void {
  const db = getDb();
  const settings = db
    .prepare('SELECT retention_days FROM backup_settings WHERE id = 1')
    .get() as { retention_days: number } | undefined;
  const retentionDays = Math.max(1, settings?.retention_days ?? 14);
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();

  const validBackups = db
    .prepare("SELECT * FROM backup_history WHERE integrity_status = 'ok' ORDER BY created_at DESC")
    .all() as any[];

  // Critical rule: Never delete the only valid backup
  if (validBackups.length <= 1) {
    return;
  }

  const removable = validBackups.slice(1).filter(b => b.created_at < cutoff);
  for (const bkp of removable) {
    try {
      if (bkp.file_path && fs.existsSync(bkp.file_path)) {
        fs.unlinkSync(bkp.file_path);
      }
      db.prepare('DELETE FROM backup_history WHERE id = ?').run(bkp.id);
    } catch (err) {
      console.warn('[Backup Retention] Could not delete expired backup:', bkp.filename, err);
    }
  }
}

function recordSafetyBackupInRestoredDb(safetyBackup: any, restoredRow?: any): void {
  const db = getDb();
  if (restoredRow) {
    db.prepare(
      `INSERT OR IGNORE INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      restoredRow.id,
      restoredRow.filename,
      restoredRow.file_path,
      restoredRow.backup_type,
      restoredRow.size_bytes,
      restoredRow.checksum,
      restoredRow.integrity_status,
      restoredRow.created_by,
      restoredRow.created_at
    );
  }
  if (safetyBackup) {
    db.prepare(
      `INSERT OR IGNORE INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      safetyBackup.id,
      safetyBackup.filename,
      safetyBackup.file_path,
      safetyBackup.backup_type,
      safetyBackup.size_bytes,
      safetyBackup.checksum,
      safetyBackup.integrity_status,
      safetyBackup.created_by,
      safetyBackup.created_at
    );
  }
}

export async function restoreBackupById(backupId: string, actor: AuthUser, ip: string) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM backup_history WHERE id = ?').get(backupId) as any;
  if (!row) {
    throw new HttpError(404, 'Backup record not found');
  }
  if (!row.file_path || !fs.existsSync(row.file_path)) {
    throw new HttpError(404, 'Backup file missing from disk');
  }

  const check = verifySqliteBackupFile(row.file_path);
  if (!check.ok) {
    throw new HttpError(400, check.error || 'Backup file failed integrity check');
  }

  // Create safety snapshot before replacing live database
  const safetyBackup = (await createDatabaseBackup('manual', `${actor.username} (pre-restore)`)) as any;

  replaceDatabaseWithFile(row.file_path);
  await runMigrations();
  recordSafetyBackupInRestoredDb(safetyBackup, row);

  logAudit(actor, 'backup_restored', 'database', row.id, { filename: row.filename }, ip);

  return {
    restored: true,
    filename: row.filename,
    safetyBackupFilename: safetyBackup?.filename || '',
  };
}

export async function restoreFromUploadedBuffer(
  buffer: Buffer,
  originalName: string,
  actor: AuthUser,
  ip: string
) {
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'uploaded-restore.db';
  const tempPath = path.join(BACKUPS_DIR, `tmp-verify-${Date.now()}-${safeName}`);
  fs.writeFileSync(tempPath, buffer);

  try {
    const check = verifySqliteBackupFile(tempPath);
    if (!check.ok) {
      throw new HttpError(400, check.error || 'Uploaded file is not a valid Craft Comfort SQLite database.');
    }

    const safetyBackup = (await createDatabaseBackup('manual', `${actor.username} (pre-upload-restore)`)) as any;
    replaceDatabaseWithFile(tempPath);
    await runMigrations();
    recordSafetyBackupInRestoredDb(safetyBackup);

    logAudit(actor, 'backup_restored_upload', 'database', null, { originalName: safeName }, ip);
    return {
      restored: true,
      filename: safeName,
      safetyBackupFilename: safetyBackup?.filename || '',
    };
  } finally {
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
  }
}

let schedulerTimer: NodeJS.Timeout | null = null;

export function startBackupScheduler(): void {
  const runCheck = async () => {
    try {
      const db = getDb();
      const settings = db
        .prepare('SELECT auto_daily_enabled, last_auto_backup_at FROM backup_settings WHERE id = 1')
        .get() as { auto_daily_enabled: number; last_auto_backup_at: string | null } | undefined;

      if (!settings || !settings.auto_daily_enabled) return;

      const last = settings.last_auto_backup_at ? new Date(settings.last_auto_backup_at).getTime() : 0;
      const twentyFourHours = 24 * 60 * 60 * 1000;
      if (Date.now() - last >= twentyFourHours) {
        await createDatabaseBackup('scheduled', 'scheduler');
      }
    } catch (err) {
      console.error('[Backup Scheduler Error]', err);
    }
  };

  setTimeout(() => void runCheck(), 5000);
  schedulerTimer = setInterval(() => void runCheck(), 60 * 60 * 1000);
  schedulerTimer.unref();
}

export function stopBackupScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
