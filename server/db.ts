import './env.ts';
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { DatabaseSync, backup } from 'node:sqlite';
import type { DocSequenceType } from './types.ts';
import { POSTGRES_WORKER_CODE } from './postgresWorkerCode.ts';

export interface DbStatement {
  all(...params: any[]): any[];
  get(...params: any[]): any;
  run(...params: any[]): { changes: number; lastInsertRowid?: number | bigint };
}

export interface DbClient {
  prepare(sql: string): DbStatement;
  exec(sql: string): void;
  close?(): void;
}

export function getDatabaseUrl(): string {
  return (process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '').trim();
}

export function isProductionEnv(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.VERCEL) ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME)
  );
}

export const DATABASE_URL = getDatabaseUrl();

// Local SQLite paths (strictly for offline local dev / tests)
const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = path.resolve(
  process.env.CRAFT_COMFORT_DB_PATH || path.join(DATA_DIR, 'craft_comfort.db')
);
export const BACKUPS_DIR = path.resolve(
  process.env.CRAFT_COMFORT_BACKUPS_DIR || path.join(path.dirname(DB_PATH), 'backups')
);

export function toPostgresSql(sql: string): string {
  // Strip SQLite-specific COLLATE NOCASE
  const pgSql = sql.replace(/\bCOLLATE\s+NOCASE\b/gi, '');
  let paramIdx = 0;
  let inString = false;
  let result = '';
  for (let i = 0; i < pgSql.length; i++) {
    const char = pgSql[i];
    if (char === "'") {
      if (inString && pgSql[i + 1] === "'") {
        result += "''";
        i++;
        continue;
      }
      inString = !inString;
      result += char;
    } else if (char === '?' && !inString) {
      paramIdx++;
      result += `$${paramIdx}`;
    } else {
      result += char;
    }
  }
  return result;
}

class PostgresSyncBridge implements DbClient {
  private worker: Worker;
  private sab: SharedArrayBuffer;
  private ctrl: Int32Array;
  private dataBuf: Uint8Array;
  private encoder = new TextEncoder();
  private decoder = new TextDecoder();

  constructor(databaseUrl: string) {
    // 16 MB shared array buffer
    this.sab = new SharedArrayBuffer(16 * 1024 * 1024);
    this.ctrl = new Int32Array(this.sab, 0, 4);
    this.dataBuf = new Uint8Array(this.sab, 16);

    this.worker = new Worker(POSTGRES_WORKER_CODE, {
      eval: true,
      workerData: { sab: this.sab, databaseUrl },
    });
    this.worker.unref();
  }

  public execute(sql: string, params: any[] = []): { rows: any[]; rowCount: number } {
    const pgSql = toPostgresSql(sql);
    const reqBytes = this.encoder.encode(JSON.stringify({ sql: pgSql, params }));
    this.dataBuf.set(reqBytes);
    this.ctrl[1] = reqBytes.length;
    Atomics.store(this.ctrl, 0, 1); // 1 = pending

    this.worker.postMessage('query');

    const waitRes = Atomics.wait(this.ctrl, 0, 1, 30000);
    if (waitRes === 'timed-out') {
      throw new Error('[Supabase Postgres Timeout] Database query timed out after 30 seconds.');
    }

    const status = Atomics.load(this.ctrl, 0);
    const len = this.ctrl[1];
    const text = this.decoder.decode(this.dataBuf.subarray(0, len));

    if (status === 3) {
      throw new Error(`[Supabase Postgres Error] ${text}`);
    }

    return JSON.parse(text);
  }

  public ping(): boolean {
    Atomics.store(this.ctrl, 0, 1);
    this.worker.postMessage('ping');
    const waitRes = Atomics.wait(this.ctrl, 0, 1, 15000);
    if (waitRes === 'timed-out') {
      throw new Error('[Supabase Postgres Timeout] Database ping timed out after 15 seconds.');
    }
    const status = Atomics.load(this.ctrl, 0);
    if (status === 3) {
      const len = this.ctrl[1];
      const text = this.decoder.decode(this.dataBuf.subarray(0, len));
      throw new Error(`[Supabase Postgres Error] ${text}`);
    }
    return status === 2;
  }

  public prepare(sql: string): DbStatement {
    const trimmed = sql.trim();
    if (trimmed.toUpperCase() === 'BEGIN' || trimmed.toUpperCase() === 'BEGIN IMMEDIATE') {
      return {
        all: () => { this.execute('BEGIN'); return []; },
        get: () => { this.execute('BEGIN'); return undefined; },
        run: () => { this.execute('BEGIN'); return { changes: 0 }; },
      };
    }
    if (trimmed.toUpperCase() === 'COMMIT') {
      return {
        all: () => { this.execute('COMMIT'); return []; },
        get: () => { this.execute('COMMIT'); return undefined; },
        run: () => { this.execute('COMMIT'); return { changes: 0 }; },
      };
    }
    if (trimmed.toUpperCase() === 'ROLLBACK') {
      return {
        all: () => { this.execute('ROLLBACK'); return []; },
        get: () => { this.execute('ROLLBACK'); return undefined; },
        run: () => { this.execute('ROLLBACK'); return { changes: 0 }; },
      };
    }

    return {
      all: (...params: any[]) => {
        const flattened = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
        const res = this.execute(sql, flattened);
        return res.rows;
      },
      get: (...params: any[]) => {
        const flattened = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
        const res = this.execute(sql, flattened);
        return res.rows[0] || undefined;
      },
      run: (...params: any[]) => {
        const flattened = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
        const res = this.execute(sql, flattened);
        return { changes: res.rowCount, lastInsertRowid: 0 };
      },
    };
  }

  public exec(sql: string): void {
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0);
    for (const stmt of statements) {
      const upper = stmt.toUpperCase();
      if (upper.startsWith('PRAGMA ')) continue;
      if (upper === 'BEGIN IMMEDIATE') {
        this.execute('BEGIN');
      } else {
        this.execute(stmt);
      }
    }
  }

  public close(): void {
    this.worker.terminate();
  }
}

let activeDb: DbClient | null = null;
let activeEngine: 'postgresql' | 'sqlite' | 'none' = 'none';

function initDb(): DbClient {
  const dbUrl = getDatabaseUrl();
  // 1. If DATABASE_URL is provided, ALWAYS use Supabase PostgreSQL
  if (dbUrl) {
    try {
      const pgBridge = new PostgresSyncBridge(dbUrl);
      activeEngine = 'postgresql';
      return pgBridge;
    } catch (err: any) {
      console.error('[Craft Comfort DB] Failed to initialize Supabase PostgreSQL bridge:', err?.message || err);
      throw err;
    }
  }

  // 2. In Production (Vercel / AWS Lambda), ephemeral SQLite fallback is strictly FORBIDDEN!
  if (isProductionEnv()) {
    activeEngine = 'none';
    throw new Error(
      '[Craft Comfort Production Security] Production database is not configured. ' +
      'DATABASE_URL environment variable (Supabase PostgreSQL Transaction Pooler) is required in production. ' +
      'Ephemeral SQLite fallback in /tmp is strictly disabled to protect business records and financial data from data loss.'
    );
  }

  // 3. Local Development / Offline Testing: Use local SQLite
  for (const dir of [path.dirname(DB_PATH), BACKUPS_DIR]) {
    if (!fs.existsSync(dir)) {
      try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    }
  }
  const sqliteConn = new DatabaseSync(DB_PATH);
  sqliteConn.exec('PRAGMA journal_mode = WAL;');
  sqliteConn.exec('PRAGMA foreign_keys = ON;');
  sqliteConn.exec('PRAGMA busy_timeout = 5000;');
  activeEngine = 'sqlite';
  return sqliteConn as unknown as DbClient;
}

export function getDb(): DbClient {
  if (!activeDb) {
    activeDb = initDb();
  }
  return activeDb;
}

export function closeDb(): void {
  if (activeDb) {
    try {
      activeDb.close?.();
    } catch {}
    activeDb = null;
    activeEngine = 'none';
  }
}

export function getDatabaseHealth(): {
  connected: boolean;
  engine: 'postgresql' | 'sqlite' | 'none';
  error?: string;
} {
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    try {
      const db = getDb();
      if (db instanceof PostgresSyncBridge) {
        db.ping();
        return { connected: true, engine: 'postgresql' };
      }
      return { connected: true, engine: 'postgresql' };
    } catch (err: any) {
      return { connected: false, engine: 'postgresql', error: err?.message || String(err) };
    }
  }

  if (isProductionEnv()) {
    return {
      connected: false,
      engine: 'postgresql',
      error: 'DATABASE_URL is not configured in Vercel project environment variables.',
    };
  }

  return { connected: true, engine: 'sqlite' };
}

export async function createNativeSnapshot(destPath: string): Promise<void> {
  if (activeEngine === 'sqlite') {
    await backup(getDb() as any, destPath);
    return;
  }
  console.log('[Craft Comfort DB] Snapshot requested on PostgreSQL. Managed by Supabase automated WAL archiving.');
}

export function replaceDatabaseWithFile(verifiedSourcePath: string): void {
  if (activeEngine !== 'sqlite') {
    throw new Error('replaceDatabaseWithFile is only applicable to local SQLite storage.');
  }
  closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${DB_PATH}${suffix}`;
    if (suffix !== '' && fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  }
  fs.copyFileSync(verifiedSourcePath, DB_PATH);
  activeDb = initDb();
}

export function runInTransaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch {}
    throw err;
  }
}

export function getCurrentFinancialYearCode(): string {
  const now = new Date();
  const month = now.getMonth() + 1; // 1-12
  const year = now.getFullYear();
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}

export function formatSequenceNumber(
  docType: DocSequenceType,
  seq: number,
  prefix: string,
  financialYear: string = getCurrentFinancialYearCode(),
  padding: number = 3,
  formatPattern: string = '{PREFIX}{NUM}'
): string {
  const padded = String(seq).padStart(padding, '0');
  const pattern = formatPattern || '{PREFIX}{NUM}';
  if (pattern.includes('{NUM}') || pattern.includes('{FY}') || pattern.includes('{PREFIX}')) {
    return pattern
      .replace(/\{PREFIX\}/g, prefix)
      .replace(/\{FY\}/g, financialYear)
      .replace(/\{NUM\}/g, padded);
  }
  if (docType === 'invoice') {
    const paddedInv = String(seq).padStart(Math.max(2, padding), '0');
    return `${paddedInv}${prefix}`;
  }
  return `${prefix}${padded}`;
}

export function getNextAvailableDocumentNumber(docType: DocSequenceType): {
  documentNumber: string;
  sequenceValue: number;
  financialYear: string;
} {
  const db = getDb();
  const row = db
    .prepare(
      'SELECT prefix, next_number, financial_year, padding, format_pattern FROM document_sequences WHERE doc_type = ?'
    )
    .get(docType) as
    | {
        prefix: string;
        next_number: number;
        financial_year: string;
        padding: number;
        format_pattern: string;
      }
    | undefined;

  const fy = row?.financial_year || getCurrentFinancialYearCode();
  const padding = row?.padding || (docType === 'invoice' ? 2 : 3);
  const prefix =
    row?.prefix ??
    (docType === 'quotation'
      ? `CC ${fy}/`
      : docType === 'invoice'
      ? `/CC/20${fy}`
      : docType === 'amc'
      ? `CC-AMC-${fy}/`
      : docType === 'service_ticket'
      ? `SVC-${fy}-`
      : docType === 'credit_note'
      ? `CN-${fy}-`
      : docType === 'debit_note'
      ? `DN-${fy}-`
      : 'ITEM-');
  const pattern =
    row?.format_pattern || (docType === 'invoice' ? '{NUM}{PREFIX}' : '{PREFIX}{NUM}');
  let seq = row?.next_number ?? 1;

  const checkExists = (candidate: string): boolean => {
    if (docType === 'quotation' || docType === 'invoice' || docType === 'amc') {
      return Boolean(
        db
          .prepare('SELECT 1 FROM documents WHERE document_type = ? AND document_number = ?')
          .get(docType, candidate)
      );
    }
    if (docType === 'service_ticket') {
      return Boolean(
        db.prepare('SELECT 1 FROM service_tickets WHERE ticket_number = ?').get(candidate)
      );
    }
    if (docType === 'credit_note' || docType === 'debit_note') {
      return Boolean(
        db.prepare('SELECT 1 FROM adjustment_notes WHERE note_number = ?').get(candidate)
      );
    }
    if (docType === 'inventory_item') {
      return Boolean(
        db.prepare('SELECT 1 FROM inventory_items WHERE item_code = ?').get(candidate)
      );
    }
    return false;
  };

  while (checkExists(formatSequenceNumber(docType, seq, prefix, fy, padding, pattern))) {
    seq++;
  }

  return {
    documentNumber: formatSequenceNumber(docType, seq, prefix, fy, padding, pattern),
    sequenceValue: seq,
    financialYear: fy,
  };
}

export function bumpSequencePast(docType: DocSequenceType, usedNumber: string): void {
  const db = getDb();
  const row = db
    .prepare('SELECT next_number FROM document_sequences WHERE doc_type = ?')
    .get(docType) as { next_number: number } | undefined;
  if (!row) return;

  const nextAvailable = getNextAvailableDocumentNumber(docType);
  let targetNext = nextAvailable.sequenceValue;
  if (usedNumber === nextAvailable.documentNumber) {
    targetNext = nextAvailable.sequenceValue + 1;
  }

  if (targetNext > row.next_number) {
    db.prepare('UPDATE document_sequences SET next_number = ?, updated_at = ? WHERE doc_type = ?').run(
      targetNext,
      new Date().toISOString(),
      docType
    );
  }
}
