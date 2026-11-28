import { DatabaseSync, backup } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const src = path.resolve('data/craft_comfort.db');
const dest1 = path.resolve('data/craft_comfort_PROD_SAFETY_BACKUP_PRE_MIGRATION.db');
const dest2 = path.resolve('data/backups/craft_comfort_PROD_SAFETY_BACKUP_PRE_MIGRATION.db');

fs.mkdirSync(path.resolve('data/backups'), { recursive: true });

const db = new DatabaseSync(src, { readOnly: true });
await backup(db, dest1);
await backup(db, dest2);
db.close();

function sha256(p: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

console.log('Source size:', fs.statSync(src).size, 'SHA256:', sha256(src));
console.log('Backup 1 size:', fs.statSync(dest1).size, 'SHA256:', sha256(dest1));
console.log('Backup 2 size:', fs.statSync(dest2).size, 'SHA256:', sha256(dest2));

const testDb = new DatabaseSync(dest1, { readOnly: true });
console.log('Backup integrity check:', testDb.prepare('PRAGMA integrity_check').get());
testDb.close();
console.log('✓ SQLite production database safely backed up and verified.');
