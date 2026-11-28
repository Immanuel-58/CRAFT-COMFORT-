import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const dbPath = path.resolve('data/craft_comfort.db');
const backupPath = path.resolve('data/craft_comfort_PROD_SAFETY_BACKUP_PRE_MIGRATION.db');

console.log('=== SOURCE DATABASE AUDIT ===');
console.log('Source DB Path:', dbPath, 'Size:', fs.statSync(dbPath).size, 'bytes');
console.log('Safety Backup Path:', backupPath, 'Size:', fs.statSync(backupPath).size, 'bytes');

const db = new DatabaseSync(dbPath, { readOnly: true });

// Check integrity
const integrity = db.prepare('PRAGMA integrity_check').all();
const foreignKeys = db.prepare('PRAGMA foreign_key_check').all();
console.log('PRAGMA integrity_check:', integrity);
console.log('PRAGMA foreign_key_check:', foreignKeys);

const tables = [
  'company_settings',
  'document_sequences',
  'users',
  'sessions',
  'audit_logs',
  'customers',
  'documents',
  'document_revisions',
  'payments',
  'adjustment_notes',
  'amc_contracts',
  'amc_visits',
  'service_tickets',
  'inventory_items',
  'stock_movements',
  'notifications',
  'backup_history',
  'backup_settings'
];

console.log('\n--- SOURCE RECORD COUNTS ---');
for (const t of tables) {
  try {
    const row = db.prepare(`SELECT COUNT(*) as count FROM ${t}`).get() as { count: number };
    console.log(`${t.padEnd(22)} : ${row.count}`);
  } catch (err: any) {
    console.log(`${t.padEnd(22)} : [Error / Not Present: ${err.message}]`);
  }
}

console.log('\n--- FINANCIAL TOTALS AUDIT ---');
const docTotals = db.prepare(`
  SELECT 
    document_type,
    COUNT(*) as count,
    SUM(total_amount) as sum_total,
    SUM(gst_amount) as sum_gst
  FROM documents 
  WHERE deleted_at IS NULL
  GROUP BY document_type
`).all();
console.log('Documents summary:', docTotals);

const paymentTotals = db.prepare(`
  SELECT 
    COUNT(*) as count,
    SUM(amount) as sum_amount
  FROM payments
`).all();
console.log('Payments summary:', paymentTotals);

const amcTotals = db.prepare(`
  SELECT 
    COUNT(*) as count,
    SUM(contract_value) as sum_value,
    SUM(gst_amount) as sum_gst
  FROM amc_contracts
`).all();
console.log('AMC Contracts summary:', amcTotals);
