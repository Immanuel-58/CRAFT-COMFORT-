import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import pg from 'pg';
import { hashPassword, validatePasswordStrength } from '../server/auth.ts';

const newPassword = process.argv[2];
if (!newPassword) {
  console.error('Usage: node scripts/reset_admin_password.ts <NewSecurePassword>');
  console.error('Example: node scripts/reset_admin_password.ts "StrongAdmin#2026"');
  process.exit(1);
}

const strengthErr = validatePasswordStrength(newPassword);
if (strengthErr) {
  console.error('Password validation failed:', strengthErr);
  process.exit(1);
}

const newHash = hashPassword(newPassword);
const now = new Date().toISOString();

async function main() {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();

  if (databaseUrl) {
    console.log('Target: Supabase PostgreSQL (via DATABASE_URL)...');
    const pool = new pg.Pool({
      connectionString: databaseUrl,
      ssl: { rejectUnauthorized: false },
    });
    const client = await pool.connect();
    try {
      const res = await client.query(
        "UPDATE users SET password_hash = $1, failed_attempts = 0, locked_until = NULL, must_reset_password = 0, updated_at = $2 WHERE role = 'Administrator'",
        [newHash, now]
      );
      await client.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role = 'Administrator')");
      console.log(`✓ PostgreSQL: Administrator password successfully updated (${res.rowCount} administrator affected).`);
      console.log('✓ All previous administrator sessions invalidated.');
    } finally {
      client.release();
      await pool.end();
    }
  } else {
    const dbPath = path.resolve(process.env.CRAFT_COMFORT_DB_PATH || 'data/craft_comfort.db');
    if (!fs.existsSync(dbPath)) {
      console.error('Source SQLite database not found at:', dbPath);
      process.exit(1);
    }
    console.log('Target: Local SQLite database at:', dbPath);
    const db = new DatabaseSync(dbPath);
    const info = db.prepare(
      "UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, must_reset_password = 0, updated_at = ? WHERE role = 'Administrator'"
    ).run(newHash, now);
    db.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role = 'Administrator')").run();
    console.log(`✓ SQLite: Administrator password successfully updated (${info.changes} administrator affected).`);
    console.log('✓ All previous administrator sessions invalidated.');
  }
}

main().catch(err => {
  console.error('Password reset failed:', err?.message || err);
  process.exit(1);
});
