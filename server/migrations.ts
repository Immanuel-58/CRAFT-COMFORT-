import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  BACKUPS_DIR,
  createNativeSnapshot,
  getCurrentFinancialYearCode,
  getDb,
  runInTransaction,
} from './db.ts';

const DEFAULT_COMPANY_JSON = JSON.stringify({
  name: 'CRAFT COMFORT',
  legalEntityName: 'CRAFT COMFORT HVAC Solutions',
  divisionSubtitle: 'HVAC Solutions, Air Conditioning, Ventilation System, Fresh Air/Exhaust Systems',
  serviceDescription: 'Supply, Installation & Commissioning of Air Conditioning Systems',
  address: '09-07-4/2, MD ALI Street, Gandhi nagar, KAKINADA-533004 KAKINADA.Dt.',
  phone: '9849562336',
  email: 'craftcomfort.kakinada@gmail.com',
  gstin: '37AMPPP7762B1ZM',
  pan: '',
  state: 'Andhra Pradesh',
  stateCode: '37',
  documentFooter: 'Prepared by Craft Comfort HVAC Team',
  signatureDetails: 'Authorized Signatory',
  bankDetails: {
    beneficiaryName: 'CRAFT COMFORT',
    bankName: 'ICICI Bank, KAKINADA',
    accountType: 'Current Account',
    accountNumber: '028005001850',
    ifscCode: 'ICIC0000280',
    branchAddress: 'Suryarao peta, KAKINADA',
  },
  branding: {
    mitsubishiLogoUrl: '/assets/mitsubishi_logo_xl.png',
    stampImageUrl: '/assets/craft_comfort_stamp.png',
    signatureImageUrl: '',
    showStamp: true,
    showMitsubishiLogo: true,
    authorizedSignatoryLabel: 'for CRAFT COMFORT HVAC Solutions',
  },
});

function hasColumn(tableName: string, columnName: string): boolean {
  const db = getDb();
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return cols.some(c => c.name === columnName);
}

function tableExists(tableName: string): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
    .get(tableName);
  return Boolean(row);
}

interface MigrationStep {
  version: number;
  name: string;
  up: () => void;
}

const MIGRATIONS: MigrationStep[] = [
  {
    version: 1,
    name: 'auth_users_sessions_audit',
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL CHECK (role IN ('Administrator', 'Manager', 'Staff')),
          password_hash TEXT NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          must_reset_password INTEGER NOT NULL DEFAULT 0,
          failed_attempts INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT,
          last_login_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          token_hash TEXT NOT NULL UNIQUE,
          csrf_token TEXT NOT NULL,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL,
          ip_address TEXT,
          user_agent TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          actor_user_id TEXT,
          actor_username TEXT,
          actor_role TEXT,
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT,
          details_json TEXT NOT NULL DEFAULT '{}',
          ip_address TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
        CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
      `);
    },
  },
  {
    version: 2,
    name: 'crm_customer_enhancements',
    up: () => {
      const db = getDb();
      const additions: Array<[string, string]> = [
        ['category', "TEXT NOT NULL DEFAULT 'Commercial'"],
        ['pan', "TEXT NOT NULL DEFAULT ''"],
        ['designation', "TEXT NOT NULL DEFAULT ''"],
        ['secondary_contact', "TEXT NOT NULL DEFAULT ''"],
        ['deleted_at', 'TEXT'],
      ];
      for (const [col, def] of additions) {
        if (!hasColumn('customers', col)) {
          db.exec(`ALTER TABLE customers ADD COLUMN ${col} ${def};`);
        }
      }
    },
  },
  {
    version: 3,
    name: 'documents_revisions_and_sequences',
    up: () => {
      const db = getDb();
      const docAdditions: Array<[string, string]> = [
        ['revision_number', 'INTEGER NOT NULL DEFAULT 1'],
        ['parent_document_id', 'TEXT'],
        ['converted_to_id', 'TEXT'],
        ['due_date', 'TEXT'],
        ['discount_amount', 'REAL NOT NULL DEFAULT 0'],
        ['additional_charges', 'REAL NOT NULL DEFAULT 0'],
        ['round_off', 'REAL NOT NULL DEFAULT 0'],
        ['company_snapshot_json', 'TEXT'],
        ['created_by', 'TEXT'],
        ['deleted_at', 'TEXT'],
      ];
      for (const [col, def] of docAdditions) {
        if (!hasColumn('documents', col)) {
          db.exec(`ALTER TABLE documents ADD COLUMN ${col} ${def};`);
        }
      }

      db.exec(`
        CREATE TABLE IF NOT EXISTS document_revisions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          revision_number INTEGER NOT NULL,
          total_amount REAL NOT NULL DEFAULT 0,
          data_json TEXT NOT NULL,
          change_summary TEXT,
          created_by TEXT,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_doc_revisions_doc ON document_revisions(document_id);
      `);

      // Rebuild document_sequences safely to support configurable financial_year, padding, format_pattern, and additional types
      if (!hasColumn('document_sequences', 'financial_year')) {
        const fy = getCurrentFinancialYearCode();
        const existingSeqs = db.prepare('SELECT doc_type, prefix, next_number, updated_at FROM document_sequences').all() as Array<{
          doc_type: string;
          prefix: string;
          next_number: number;
          updated_at: string;
        }>;

        db.exec(`
          CREATE TABLE document_sequences_new (
            doc_type TEXT PRIMARY KEY CHECK (doc_type IN ('quotation', 'invoice', 'amc', 'service_ticket', 'credit_note', 'debit_note', 'inventory_item')),
            prefix TEXT NOT NULL,
            next_number INTEGER NOT NULL DEFAULT 1,
            financial_year TEXT NOT NULL DEFAULT '${fy}',
            padding INTEGER NOT NULL DEFAULT 3,
            format_pattern TEXT NOT NULL DEFAULT '{PREFIX}{NUM}',
            updated_at TEXT NOT NULL
          );
        `);

        const insertNew = db.prepare(
          `INSERT INTO document_sequences_new (doc_type, prefix, next_number, financial_year, padding, format_pattern, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        for (const seq of existingSeqs) {
          const padding = seq.doc_type === 'invoice' ? 2 : 3;
          const pattern = seq.doc_type === 'invoice' ? '{NUM}{PREFIX}' : '{PREFIX}{NUM}';
          insertNew.run(seq.doc_type, seq.prefix, seq.next_number, fy, padding, pattern, seq.updated_at);
        }

        db.exec('DROP TABLE document_sequences;');
        db.exec('ALTER TABLE document_sequences_new RENAME TO document_sequences;');
      }

      const fy = getCurrentFinancialYearCode();
      const now = new Date().toISOString();
      const extraSeqs: Array<[string, string, number, string]> = [
        ['quotation', `CC ${fy}/`, 3, '{PREFIX}{NUM}'],
        ['invoice', `/CC/20${fy}`, 2, '{NUM}{PREFIX}'],
        ['amc', `CC-AMC-${fy}/`, 3, '{PREFIX}{NUM}'],
        ['service_ticket', `SVC-${fy}-`, 3, '{PREFIX}{NUM}'],
        ['credit_note', `CN-${fy}-`, 3, '{PREFIX}{NUM}'],
        ['debit_note', `DN-${fy}-`, 3, '{PREFIX}{NUM}'],
        ['inventory_item', 'CC-PART-', 4, '{PREFIX}{NUM}'],
      ];
      const seedSeq = db.prepare(
        `INSERT OR IGNORE INTO document_sequences (doc_type, prefix, next_number, financial_year, padding, format_pattern, updated_at)
         VALUES (?, ?, 1, ?, ?, ?, ?)`
      );
      for (const [docType, prefix, padding, pattern] of extraSeqs) {
        seedSeq.run(docType, prefix, fy, padding, pattern, now);
      }
    },
  },
  {
    version: 4,
    name: 'payments_and_adjustment_notes',
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS payments (
          id TEXT PRIMARY KEY,
          invoice_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
          payment_date TEXT NOT NULL,
          amount REAL NOT NULL CHECK (amount > 0),
          payment_method TEXT NOT NULL,
          reference_number TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          recorded_by TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS adjustment_notes (
          id TEXT PRIMARY KEY,
          note_number TEXT NOT NULL UNIQUE,
          note_type TEXT NOT NULL CHECK (note_type IN ('credit_note', 'debit_note')),
          invoice_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL DEFAULT '',
          note_date TEXT NOT NULL,
          reason TEXT NOT NULL,
          subtotal REAL NOT NULL DEFAULT 0,
          gst_amount REAL NOT NULL DEFAULT 0,
          total_amount REAL NOT NULL DEFAULT 0,
          is_inter_state INTEGER NOT NULL DEFAULT 0,
          items_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL DEFAULT 'Issued',
          created_by TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);
        CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);
        CREATE INDEX IF NOT EXISTS idx_adj_notes_invoice ON adjustment_notes(invoice_id);
      `);
    },
  },
  {
    version: 5,
    name: 'amc_contracts_and_visits',
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS amc_contracts (
          id TEXT PRIMARY KEY,
          amc_number TEXT NOT NULL UNIQUE,
          document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
          customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL,
          equipment_details TEXT NOT NULL DEFAULT '',
          equipment_location TEXT NOT NULL DEFAULT '',
          capacity_label TEXT NOT NULL DEFAULT '',
          serial_numbers TEXT NOT NULL DEFAULT '',
          installation_date TEXT,
          start_date TEXT NOT NULL,
          expiry_date TEXT NOT NULL,
          contract_value REAL NOT NULL DEFAULT 0,
          gst_amount REAL NOT NULL DEFAULT 0,
          total_value REAL NOT NULL DEFAULT 0,
          payment_terms TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL CHECK (status IN ('Draft', 'Active', 'Pending Renewal', 'Expired', 'Cancelled')) DEFAULT 'Active',
          renewed_from_id TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_by TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS amc_visits (
          id TEXT PRIMARY KEY,
          contract_id TEXT NOT NULL REFERENCES amc_contracts(id) ON DELETE CASCADE,
          visit_number INTEGER NOT NULL,
          scheduled_date TEXT NOT NULL,
          actual_visit_date TEXT,
          service_engineer TEXT NOT NULL DEFAULT '',
          equipment_condition TEXT NOT NULL DEFAULT '',
          work_performed TEXT NOT NULL DEFAULT '',
          spare_parts_used TEXT NOT NULL DEFAULT '',
          observations TEXT NOT NULL DEFAULT '',
          customer_acknowledgement TEXT NOT NULL DEFAULT '',
          next_service_date TEXT,
          status TEXT NOT NULL CHECK (status IN ('Scheduled', 'Completed', 'Overdue', 'Cancelled')) DEFAULT 'Scheduled',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_amc_contracts_customer ON amc_contracts(customer_id);
        CREATE INDEX IF NOT EXISTS idx_amc_contracts_expiry ON amc_contracts(expiry_date);
        CREATE INDEX IF NOT EXISTS idx_amc_visits_contract ON amc_visits(contract_id);
        CREATE INDEX IF NOT EXISTS idx_amc_visits_scheduled ON amc_visits(scheduled_date);
      `);
    },
  },
  {
    version: 6,
    name: 'service_tickets_work_orders',
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS service_tickets (
          id TEXT PRIMARY KEY,
          ticket_number TEXT NOT NULL UNIQUE,
          customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL,
          equipment TEXT NOT NULL DEFAULT '',
          site_address TEXT NOT NULL DEFAULT '',
          complaint_date TEXT NOT NULL,
          complaint_description TEXT NOT NULL,
          priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')) DEFAULT 'Medium',
          assigned_engineer TEXT NOT NULL DEFAULT '',
          target_resolution_date TEXT,
          status TEXT NOT NULL CHECK (status IN ('New', 'Assigned', 'In Progress', 'Waiting for Parts', 'Resolved', 'Closed')) DEFAULT 'New',
          diagnosis TEXT NOT NULL DEFAULT '',
          work_performed TEXT NOT NULL DEFAULT '',
          materials_used TEXT NOT NULL DEFAULT '',
          recommendations TEXT NOT NULL DEFAULT '',
          technician_signature TEXT NOT NULL DEFAULT '',
          customer_acknowledgement TEXT NOT NULL DEFAULT '',
          resolved_at TEXT,
          created_by TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_service_tickets_customer ON service_tickets(customer_id);
        CREATE INDEX IF NOT EXISTS idx_service_tickets_status ON service_tickets(status);
      `);
    },
  },
  {
    version: 7,
    name: 'inventory_and_stock_movements',
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS inventory_items (
          id TEXT PRIMARY KEY,
          item_code TEXT NOT NULL UNIQUE,
          item_name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Spare Parts',
          manufacturer TEXT NOT NULL DEFAULT '',
          model TEXT NOT NULL DEFAULT '',
          unit TEXT NOT NULL DEFAULT 'Nos',
          purchase_price REAL NOT NULL DEFAULT 0,
          selling_price REAL NOT NULL DEFAULT 0,
          gst_rate REAL NOT NULL DEFAULT 18,
          hsn_code TEXT NOT NULL DEFAULT '84159000',
          current_stock REAL NOT NULL DEFAULT 0,
          minimum_stock REAL NOT NULL DEFAULT 0,
          location TEXT NOT NULL DEFAULT 'Main Warehouse',
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS stock_movements (
          id TEXT PRIMARY KEY,
          item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
          movement_type TEXT NOT NULL CHECK (movement_type IN ('Stock In', 'Stock Out', 'Adjustment', 'Purchase', 'Service Consumption')),
          quantity REAL NOT NULL,
          previous_stock REAL NOT NULL,
          new_stock REAL NOT NULL,
          unit_cost REAL NOT NULL DEFAULT 0,
          reference_type TEXT,
          reference_id TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_by TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements(item_id);
      `);
    },
  },
  {
    version: 8,
    name: 'notifications_and_backup_infrastructure',
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          rule_key TEXT UNIQUE,
          category TEXT NOT NULL,
          severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')) DEFAULT 'info',
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          entity_type TEXT,
          entity_id TEXT,
          is_read INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS backup_history (
          id TEXT PRIMARY KEY,
          filename TEXT NOT NULL,
          file_path TEXT NOT NULL,
          backup_type TEXT NOT NULL CHECK (backup_type IN ('manual', 'scheduled', 'pre_migration')),
          size_bytes INTEGER NOT NULL DEFAULT 0,
          checksum TEXT NOT NULL,
          integrity_status TEXT NOT NULL DEFAULT 'ok',
          created_by TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS backup_settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          auto_daily_enabled INTEGER NOT NULL DEFAULT 1,
          retention_days INTEGER NOT NULL DEFAULT 14,
          last_auto_backup_at TEXT,
          email_notifications_json TEXT NOT NULL DEFAULT '{"enabled":false,"smtpHost":"","fromAddress":""}'
        );

        INSERT OR IGNORE INTO backup_settings (id, auto_daily_enabled, retention_days)
        VALUES (1, 1, 14);
      `);
    },
  },
];

function ensureBaseTables(): void {
  const db = getDb();
  const fy = getCurrentFinancialYearCode();
  const now = new Date().toISOString();

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      billing_address TEXT NOT NULL DEFAULT '',
      shipping_address TEXT NOT NULL DEFAULT '',
      gstin TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'Andhra Pradesh',
      state_code TEXT NOT NULL DEFAULT '37',
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_sequences (
      doc_type TEXT PRIMARY KEY,
      prefix TEXT NOT NULL,
      next_number INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      document_number TEXT NOT NULL,
      document_type TEXT NOT NULL CHECK (document_type IN ('quotation', 'invoice', 'amc')),
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      document_date TEXT NOT NULL,
      valid_until TEXT,
      total_amount REAL NOT NULL DEFAULT 0,
      gst_amount REAL NOT NULL DEFAULT 0,
      gst_details_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL CHECK (status IN ('Draft', 'Sent', 'Approved', 'Rejected', 'Cancelled', 'Completed')) DEFAULT 'Draft',
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(document_type, document_number)
    );

    CREATE TABLE IF NOT EXISTS document_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      previous_status TEXT,
      new_status TEXT,
      note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(document_type);
    CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
    CREATE INDEX IF NOT EXISTS idx_documents_customer ON documents(customer_id);
    CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
    CREATE INDEX IF NOT EXISTS idx_history_doc ON document_history(document_id);
  `);

  const existingCompany = db.prepare('SELECT id FROM company_settings WHERE id = 1').get();
  if (!existingCompany) {
    db.prepare('INSERT INTO company_settings (id, data_json, updated_at) VALUES (1, ?, ?)').run(
      DEFAULT_COMPANY_JSON,
      now
    );
  }

  const insertSeq = db.prepare(
    'INSERT OR IGNORE INTO document_sequences (doc_type, prefix, next_number, updated_at) VALUES (?, ?, 1, ?)'
  );
  insertSeq.run('quotation', `CC ${fy}/`, now);
  insertSeq.run('invoice', `/CC/20${fy}`, now);
  insertSeq.run('amc', `CC-AMC-${fy}/`, now);
}

export async function runMigrations(): Promise<void> {
  const db = getDb();
  const hadExistingTables = tableExists('documents');

  ensureBaseTables();

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map(r => r.version));
  const pending = MIGRATIONS.filter(m => !applied.has(m.version));

  if (pending.length === 0) {
    return;
  }

  // Take automatic consistent pre-migration snapshot if upgrading an existing database
  if (hadExistingTables && applied.size < MIGRATIONS.length) {
    try {
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `pre-migration-${ts}.db`;
      const destPath = path.join(BACKUPS_DIR, filename);
      await createNativeSnapshot(destPath);
      const stat = fs.statSync(destPath);
      const hash = crypto.createHash('sha256').update(fs.readFileSync(destPath)).digest('hex');

      // Record once migration v8 table is created below
      for (const step of pending) {
        runInTransaction(() => {
          step.up();
          db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
            step.version,
            step.name,
            new Date().toISOString()
          );
        });
      }

      if (tableExists('backup_history')) {
        db.prepare(
          `INSERT INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
           VALUES (?, ?, ?, 'pre_migration', ?, ?, 'ok', 'system', ?)`
        ).run(
          `BKP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          filename,
          destPath,
          stat.size,
          hash,
          new Date().toISOString()
        );
      }
      return;
    } catch (err) {
      console.error('[Migrations] Pre-migration snapshot failed, aborting migration:', err);
      throw err;
    }
  }

  for (const step of pending) {
    runInTransaction(() => {
      step.up();
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        step.version,
        step.name,
        new Date().toISOString()
      );
    });
  }
}
