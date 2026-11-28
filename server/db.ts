import './env.ts';
import { DatabaseSync, backup } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { DocSequenceType } from './types.ts';

const isVercel = Boolean(
  process.env.VERCEL ||
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.LAMBDA_TASK_ROOT
);

const DATA_DIR = isVercel
  ? path.join('/tmp', 'craft_comfort_data')
  : path.resolve(process.cwd(), 'data');

export const DB_PATH = path.resolve(
  process.env.CRAFT_COMFORT_DB_PATH || path.join(DATA_DIR, 'craft_comfort.db')
);
export const BACKUPS_DIR = path.resolve(
  process.env.CRAFT_COMFORT_BACKUPS_DIR || path.join(path.dirname(DB_PATH), 'backups')
);

function ensureDirs(): void {
  for (const dir of [path.dirname(DB_PATH), BACKUPS_DIR]) {
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch (err: any) {
        console.warn('[Craft Comfort DB] Directory creation note:', dir, err?.message);
      }
    }
  }
}

let dbInstance: DatabaseSync | null = null;

function openConnection(): DatabaseSync {
  ensureDirs();
  const conn = new DatabaseSync(DB_PATH);
  conn.exec('PRAGMA journal_mode = WAL;');
  conn.exec('PRAGMA foreign_keys = ON;');
  conn.exec('PRAGMA busy_timeout = 5000;');
  return conn;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = openConnection();
  }
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Ignore checkpoint error during close
    }
    dbInstance.close();
    dbInstance = null;
  }
}

export async function createNativeSnapshot(destPath: string): Promise<void> {
  const db = getDb();
  await backup(db, destPath);
}

export function replaceDatabaseWithFile(verifiedSourcePath: string): void {
  closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${DB_PATH}${suffix}`;
    if (suffix !== '' && fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  }
  fs.copyFileSync(verifiedSourcePath, DB_PATH);
  dbInstance = openConnection();
}

export function runInTransaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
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
