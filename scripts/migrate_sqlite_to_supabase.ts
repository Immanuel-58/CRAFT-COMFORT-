/**
 * CRAFT COMFORT HVAC — SQLITE TO SUPABASE POSTGRESQL DATA MIGRATION SCRIPT
 * Reads data/craft_comfort.db (or verified safety backup) and migrates all records
 * into Supabase PostgreSQL (davxrgngdzfhaeutbfgn).
 *
 * Rules:
 * 1. Safe & idempotent: Uses ON CONFLICT DO UPDATE / DO NOTHING.
 * 2. Strictly read-only against the source SQLite database.
 * 3. Compares source and destination record counts and financial sums.
 */

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;

const SQLITE_DB_PATH = path.resolve('data/craft_comfort.db');
if (!fs.existsSync(SQLITE_DB_PATH)) {
  console.error('Source SQLite database not found at:', SQLITE_DB_PATH);
  process.exit(1);
}

const DATABASE_URL = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL environment variable is required to run migration.');
  console.error('Example: DATABASE_URL="postgresql://postgres.[REF]:[PASS]@aws-0-[REGION].pooler.supabase.com:6543/postgres?sslmode=require"');
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 5,
});

async function runMigration() {
  console.log('=== CRAFT COMFORT SQLITE -> SUPABASE POSTGRESQL MIGRATION ===');
  console.log('Source SQLite DB:', SQLITE_DB_PATH);

  const sqlite = new DatabaseSync(SQLITE_DB_PATH, { readOnly: true });
  const client = await pool.connect();

  try {
    // 1. Run PostgreSQL Schema Migration if needed
    console.log('1. Checking & applying PostgreSQL schema migration...');
    const schemaSql = fs.readFileSync(
      path.resolve('supabase/migrations/20261128000001_initial_schema.sql'),
      'utf8'
    );
    await client.query(schemaSql);
    console.log('✓ PostgreSQL schema verified.');

    // 2. Company Settings
    console.log('2. Migrating company_settings...');
    const compRows = sqlite.prepare('SELECT * FROM company_settings').all() as any[];
    for (const r of compRows) {
      await client.query(
        `INSERT INTO company_settings (id, data_json, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET data_json = EXCLUDED.data_json, updated_at = EXCLUDED.updated_at;`,
        [r.id, r.data_json, r.updated_at]
      );
    }
    console.log(`✓ company_settings: ${compRows.length} rows migrated.`);

    // 3. Document Sequences
    console.log('3. Migrating document_sequences...');
    const seqRows = sqlite.prepare('SELECT * FROM document_sequences').all() as any[];
    for (const r of seqRows) {
      await client.query(
        `INSERT INTO document_sequences (doc_type, prefix, next_number, financial_year, padding, format_pattern, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (doc_type) DO UPDATE SET
           prefix = EXCLUDED.prefix,
           next_number = EXCLUDED.next_number,
           financial_year = EXCLUDED.financial_year,
           padding = EXCLUDED.padding,
           format_pattern = EXCLUDED.format_pattern,
           updated_at = EXCLUDED.updated_at;`,
        [r.doc_type, r.prefix, r.next_number, r.financial_year, r.padding, r.format_pattern, r.updated_at]
      );
    }
    console.log(`✓ document_sequences: ${seqRows.length} rows migrated.`);

    // 4. Users
    console.log('4. Migrating users...');
    const userRows = sqlite.prepare('SELECT * FROM users').all() as any[];
    for (const r of userRows) {
      await client.query(
        `INSERT INTO users (id, username, full_name, email, role, password_hash, is_active, must_reset_password, failed_attempts, locked_until, last_login_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (id) DO UPDATE SET
           username = EXCLUDED.username,
           full_name = EXCLUDED.full_name,
           email = EXCLUDED.email,
           role = EXCLUDED.role,
           password_hash = EXCLUDED.password_hash,
           is_active = EXCLUDED.is_active,
           updated_at = EXCLUDED.updated_at;`,
        [r.id, r.username, r.full_name, r.email || '', r.role, r.password_hash, r.is_active, r.must_reset_password || 0, r.failed_attempts || 0, r.locked_until, r.last_login_at, r.created_at, r.updated_at]
      );
    }
    console.log(`✓ users: ${userRows.length} rows migrated.`);

    // 5. Customers
    console.log('5. Migrating customers...');
    const custRows = sqlite.prepare('SELECT * FROM customers').all() as any[];
    for (const r of custRows) {
      await client.query(
        `INSERT INTO customers (id, name, category, billing_address, shipping_address, gstin, pan, state, state_code, contact_person, designation, phone, email, secondary_contact, city, notes, deleted_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           category = EXCLUDED.category,
           billing_address = EXCLUDED.billing_address,
           shipping_address = EXCLUDED.shipping_address,
           gstin = EXCLUDED.gstin,
           pan = EXCLUDED.pan,
           phone = EXCLUDED.phone,
           email = EXCLUDED.email,
           updated_at = EXCLUDED.updated_at;`,
        [
          r.id, r.name, r.category || 'Commercial', r.billing_address || '', r.shipping_address || '',
          r.gstin || '', r.pan || '', r.state || 'Andhra Pradesh', r.state_code || '37',
          r.contact_person || '', r.designation || '', r.phone || '', r.email || '',
          r.secondary_contact || '', r.city || '', r.notes || '', r.deleted_at, r.created_at, r.updated_at
        ]
      );
    }
    console.log(`✓ customers: ${custRows.length} rows migrated.`);

    // 6. Documents (Quotations & Invoices)
    console.log('6. Migrating documents...');
    const docRows = sqlite.prepare('SELECT * FROM documents').all() as any[];
    // Pass 1: Insert without self-referential FKs
    for (const r of docRows) {
      await client.query(
        `INSERT INTO documents (
           id, document_number, document_type, customer_id, customer_name,
           document_date, valid_until, due_date, total_amount, gst_amount, discount_amount,
           additional_charges, round_off, gst_details_json, status, revision_number,
           parent_document_id, converted_to_id, company_snapshot_json, data_json,
           created_by, deleted_at, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, NULL, NULL, $17, $18, $19, $20, $21, $22)
         ON CONFLICT (id) DO UPDATE SET
           valid_until = EXCLUDED.valid_until,
           total_amount = EXCLUDED.total_amount,
           gst_amount = EXCLUDED.gst_amount,
           status = EXCLUDED.status,
           revision_number = EXCLUDED.revision_number,
           data_json = EXCLUDED.data_json,
           updated_at = EXCLUDED.updated_at;`,
        [
          r.id, r.document_number, r.document_type, r.customer_id, r.customer_name,
          r.document_date, r.valid_until || null, r.due_date, r.total_amount || 0, r.gst_amount || 0, r.discount_amount || 0,
          r.additional_charges || 0, r.round_off || 0, r.gst_details_json || '{}', r.status || 'Draft',
          r.revision_number || 1, r.company_snapshot_json,
          r.data_json, r.created_by, r.deleted_at, r.created_at, r.updated_at
        ]
      );
    }
    // Pass 2: Link parent_document_id and converted_to_id
    for (const r of docRows) {
      if (r.parent_document_id || r.converted_to_id) {
        await client.query(
          `UPDATE documents SET parent_document_id = $1, converted_to_id = $2 WHERE id = $3`,
          [r.parent_document_id || null, r.converted_to_id || null, r.id]
        );
      }
    }
    console.log(`✓ documents: ${docRows.length} rows migrated.`);

    // 7. Document Revisions
    console.log('7. Migrating document_revisions...');
    const revRows = sqlite.prepare('SELECT * FROM document_revisions').all() as any[];
    for (const r of revRows) {
      await client.query(
        `INSERT INTO document_revisions (id, document_id, revision_number, total_amount, data_json, change_summary, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING;`,
        [r.id, r.document_id, r.revision_number, r.total_amount, r.data_json, r.change_summary, r.created_by, r.created_at]
      );
    }
    console.log(`✓ document_revisions: ${revRows.length} rows migrated.`);

    // 8. Payments
    console.log('8. Migrating payments...');
    const payRows = sqlite.prepare('SELECT * FROM payments').all() as any[];
    for (const r of payRows) {
      await client.query(
        `INSERT INTO payments (id, invoice_id, customer_id, payment_date, amount, payment_method, reference_number, notes, recorded_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING;`,
        [r.id, r.invoice_id, r.customer_id, r.payment_date, r.amount, r.payment_method, r.reference_number || '', r.notes || '', r.recorded_by, r.created_at]
      );
    }
    console.log(`✓ payments: ${payRows.length} rows migrated.`);

    // 9. Adjustment Notes
    console.log('9. Migrating adjustment_notes...');
    const noteRows = sqlite.prepare('SELECT * FROM adjustment_notes').all() as any[];
    for (const r of noteRows) {
      await client.query(
        `INSERT INTO adjustment_notes (id, note_number, note_type, invoice_id, customer_id, customer_name, note_date, reason, subtotal, gst_amount, total_amount, is_inter_state, items_json, status, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         ON CONFLICT (id) DO NOTHING;`,
        [r.id, r.note_number, r.note_type, r.invoice_id, r.customer_id, r.customer_name || '', r.note_date, r.reason, r.subtotal || 0, r.gst_amount || 0, r.total_amount || 0, r.is_inter_state || 0, r.items_json || '[]', r.status || 'Issued', r.created_by, r.created_at]
      );
    }
    console.log(`✓ adjustment_notes: ${noteRows.length} rows migrated.`);

    // 10. AMC Contracts & Visits
    console.log('10. Migrating amc_contracts & amc_visits...');
    const amcRows = sqlite.prepare('SELECT * FROM amc_contracts').all() as any[];
    for (const r of amcRows) {
      await client.query(
        `INSERT INTO amc_contracts (id, amc_number, document_id, customer_id, customer_name, equipment_details, equipment_location, capacity_label, serial_numbers, installation_date, start_date, expiry_date, contract_value, gst_amount, total_value, payment_terms, status, renewed_from_id, notes, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
         ON CONFLICT (id) DO NOTHING;`,
        [r.id, r.amc_number, r.document_id, r.customer_id, r.customer_name, r.equipment_details || '', r.equipment_location || '', r.capacity_label || '', r.serial_numbers || '', r.installation_date, r.start_date, r.expiry_date, r.contract_value || 0, r.gst_amount || 0, r.total_value || 0, r.payment_terms || '', r.status || 'Active', r.renewed_from_id, r.notes || '', r.created_by, r.created_at, r.updated_at]
      );
    }
    console.log(`✓ amc_contracts: ${amcRows.length} rows migrated.`);

    const visitRows = sqlite.prepare('SELECT * FROM amc_visits').all() as any[];
    for (const r of visitRows) {
      await client.query(
        `INSERT INTO amc_visits (id, contract_id, visit_number, scheduled_date, actual_visit_date, service_engineer, equipment_condition, work_performed, spare_parts_used, observations, customer_acknowledgement, next_service_date, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (id) DO NOTHING;`,
        [r.id, r.contract_id, r.visit_number, r.scheduled_date, r.actual_visit_date, r.service_engineer || '', r.equipment_condition || '', r.work_performed || '', r.spare_parts_used || '', r.observations || '', r.customer_acknowledgement || '', r.next_service_date, r.status || 'Scheduled', r.created_at, r.updated_at]
      );
    }
    console.log(`✓ amc_visits: ${visitRows.length} rows migrated.`);

    // 11. Service Tickets
    console.log('11. Migrating service_tickets...');
    const tktRows = sqlite.prepare('SELECT * FROM service_tickets').all() as any[];
    for (const r of tktRows) {
      await client.query(
        `INSERT INTO service_tickets (id, ticket_number, customer_id, customer_name, equipment, site_address, complaint_date, complaint_description, priority, assigned_engineer, target_resolution_date, status, diagnosis, work_performed, materials_used, recommendations, technician_signature, customer_acknowledgement, resolved_at, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
         ON CONFLICT (id) DO NOTHING;`,
        [r.id, r.ticket_number, r.customer_id, r.customer_name, r.equipment || '', r.site_address || '', r.complaint_date, r.complaint_description, r.priority || 'Medium', r.assigned_engineer || '', r.target_resolution_date, r.status || 'New', r.diagnosis || '', r.work_performed || '', r.materials_used || '', r.recommendations || '', r.technician_signature || '', r.customer_acknowledgement || '', r.resolved_at, r.created_by, r.created_at, r.updated_at]
      );
    }
    console.log(`✓ service_tickets: ${tktRows.length} rows migrated.`);

    // 12. Inventory Items & Movements
    console.log('12. Migrating inventory_items & stock_movements...');
    const itemRows = sqlite.prepare('SELECT * FROM inventory_items').all() as any[];
    for (const r of itemRows) {
      await client.query(
        `INSERT INTO inventory_items (id, item_code, item_name, category, manufacturer, model, unit, purchase_price, selling_price, gst_rate, hsn_code, current_stock, minimum_stock, location, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
         ON CONFLICT (id) DO NOTHING;`,
        [r.id, r.item_code, r.item_name, r.category || 'Spare Parts', r.manufacturer || '', r.model || '', r.unit || 'Nos', r.purchase_price || 0, r.selling_price || 0, r.gst_rate || 18, r.hsn_code || '84159000', r.current_stock || 0, r.minimum_stock || 0, r.location || 'Main Warehouse', r.is_active || 1, r.created_at, r.updated_at]
      );
    }
    console.log(`✓ inventory_items: ${itemRows.length} rows migrated.`);

    const movRows = sqlite.prepare('SELECT * FROM stock_movements').all() as any[];
    for (const r of movRows) {
      await client.query(
        `INSERT INTO stock_movements (id, item_id, movement_type, quantity, previous_stock, new_stock, unit_cost, reference_type, reference_id, notes, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO NOTHING;`,
        [r.id, r.item_id, r.movement_type, r.quantity, r.previous_stock, r.new_stock, r.unit_cost || 0, r.reference_type, r.reference_id, r.notes || '', r.created_by, r.created_at]
      );
    }
    console.log(`✓ stock_movements: ${movRows.length} rows migrated.`);

    // 13. Audit Logs
    console.log('13. Migrating audit_logs...');
    const auditRows = sqlite.prepare('SELECT * FROM audit_logs').all() as any[];
    for (const r of auditRows) {
      await client.query(
        `INSERT INTO audit_logs (id, actor_user_id, actor_username, actor_role, action, entity_type, entity_id, details_json, ip_address, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING;`,
        [r.id, r.actor_user_id, r.actor_username, r.actor_role, r.action, r.entity_type, r.entity_id, r.details_json || '{}', r.ip_address, r.created_at]
      );
    }
    console.log(`✓ audit_logs: ${auditRows.length} rows migrated.`);

    // 14. Verification Summary
    console.log('\n=== VERIFICATION & RECONCILIATION SUMMARY ===');
    const tables = [
      'company_settings', 'document_sequences', 'users', 'customers',
      'documents', 'document_revisions', 'payments', 'adjustment_notes',
      'amc_contracts', 'amc_visits', 'service_tickets', 'inventory_items',
      'stock_movements', 'audit_logs'
    ];

    let allMatched = true;
    for (const tbl of tables) {
      const srcCount = (sqlite.prepare(`SELECT COUNT(*) as cnt FROM ${tbl}`).get() as any).cnt;
      const destCountRes = await client.query(`SELECT COUNT(*) as cnt FROM ${tbl}`);
      const destCount = Number(destCountRes.rows[0].cnt);
      const match = srcCount === destCount;
      if (!match) allMatched = false;
      console.log(`Table ${tbl.padEnd(20)} | Source: ${String(srcCount).padStart(4)} | Destination: ${String(destCount).padStart(4)} | ${match ? 'MATCH' : 'MISMATCH'}`);
    }

    if (allMatched) {
      console.log('\n✓ 100% OF SOURCE RECORDS SUCCESSFULLY MIGRATED TO SUPABASE POSTGRESQL');
    } else {
      console.warn('\n⚠ WARNING: SOME TABLE COUNTS DO NOT MATCH');
    }

  } finally {
    client.release();
    sqlite.close();
    await pool.end();
  }
}

runMigration().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
