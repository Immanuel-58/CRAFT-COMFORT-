// server/env.ts
import fs from "node:fs";
import path from "node:path";
var envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(envPath);
  } catch (err) {
    console.warn("[Craft Comfort Env] Failed to load .env:", err?.message || err);
  }
}

// server/index.ts
import http from "node:http";
import fs6 from "node:fs";
import path5 from "node:path";

// server/db.ts
import fs2 from "node:fs";
import path2 from "node:path";
import { Worker } from "node:worker_threads";
import { DatabaseSync, backup } from "node:sqlite";
var isProduction = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL) || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
var DATABASE_URL = (process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || "").trim();
var DATA_DIR = path2.resolve(process.cwd(), "data");
var DB_PATH = path2.resolve(
  process.env.CRAFT_COMFORT_DB_PATH || path2.join(DATA_DIR, "craft_comfort.db")
);
var BACKUPS_DIR = path2.resolve(
  process.env.CRAFT_COMFORT_BACKUPS_DIR || path2.join(path2.dirname(DB_PATH), "backups")
);
function toPostgresSql(sql) {
  let paramIdx = 0;
  let inString = false;
  let result = "";
  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    if (char === "'") {
      if (inString && sql[i + 1] === "'") {
        result += "''";
        i++;
        continue;
      }
      inString = !inString;
      result += char;
    } else if (char === "?" && !inString) {
      paramIdx++;
      result += `$${paramIdx}`;
    } else {
      result += char;
    }
  }
  return result;
}
var PostgresSyncBridge = class {
  worker;
  sab;
  ctrl;
  dataBuf;
  encoder = new TextEncoder();
  decoder = new TextDecoder();
  constructor(databaseUrl) {
    this.sab = new SharedArrayBuffer(16 * 1024 * 1024);
    this.ctrl = new Int32Array(this.sab, 0, 4);
    this.dataBuf = new Uint8Array(this.sab, 16);
    const workerScript = `
const { workerData, parentPort } = require('node:worker_threads');
const pg = require('pg');

// Parse NUMERIC (OID 1700) as float to match SQLite numerical behavior
pg.types.setTypeParser(1700, (val) => (val === null ? null : parseFloat(val)));

const ctrl = new Int32Array(workerData.sab, 0, 4);
const dataBuf = new Uint8Array(workerData.sab, 16);
const decoder = new TextDecoder();
const encoder = new TextEncoder();

const pool = new pg.Pool({
  connectionString: workerData.databaseUrl,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

parentPort.on('message', async (cmd) => {
  if (cmd === 'query') {
    try {
      const len = ctrl[1];
      const text = decoder.decode(dataBuf.subarray(0, len));
      const req = JSON.parse(text);
      
      const result = await pool.query(req.sql, req.params);
      const resPayload = JSON.stringify({
        rows: result.rows || [],
        rowCount: result.rowCount || 0,
      });
      const resBytes = encoder.encode(resPayload);
      dataBuf.set(resBytes);
      ctrl[1] = resBytes.length;
      Atomics.store(ctrl, 0, 2); // 2 = success
    } catch (err) {
      const errBytes = encoder.encode(err?.message || String(err));
      dataBuf.set(errBytes);
      ctrl[1] = errBytes.length;
      Atomics.store(ctrl, 0, 3); // 3 = error
    } finally {
      Atomics.notify(ctrl, 0, 1);
    }
  } else if (cmd === 'ping') {
    try {
      await pool.query('SELECT 1');
      Atomics.store(ctrl, 0, 2);
    } catch (err) {
      const errBytes = encoder.encode(err?.message || String(err));
      dataBuf.set(errBytes);
      ctrl[1] = errBytes.length;
      Atomics.store(ctrl, 0, 3);
    } finally {
      Atomics.notify(ctrl, 0, 1);
    }
  }
});
`;
    this.worker = new Worker(workerScript, {
      eval: true,
      workerData: { sab: this.sab, databaseUrl }
    });
    this.worker.unref();
  }
  execute(sql, params = []) {
    const pgSql = toPostgresSql(sql);
    const reqBytes = this.encoder.encode(JSON.stringify({ sql: pgSql, params }));
    this.dataBuf.set(reqBytes);
    this.ctrl[1] = reqBytes.length;
    Atomics.store(this.ctrl, 0, 1);
    this.worker.postMessage("query");
    const waitRes = Atomics.wait(this.ctrl, 0, 1, 3e4);
    if (waitRes === "timed-out") {
      throw new Error("[Supabase Postgres Timeout] Database query timed out after 30 seconds.");
    }
    const status = Atomics.load(this.ctrl, 0);
    const len = this.ctrl[1];
    const text = this.decoder.decode(this.dataBuf.subarray(0, len));
    if (status === 3) {
      throw new Error(`[Supabase Postgres Error] ${text}`);
    }
    return JSON.parse(text);
  }
  ping() {
    Atomics.store(this.ctrl, 0, 1);
    this.worker.postMessage("ping");
    const waitRes = Atomics.wait(this.ctrl, 0, 1, 5e3);
    if (waitRes === "timed-out") return false;
    return Atomics.load(this.ctrl, 0) === 2;
  }
  prepare(sql) {
    const trimmed = sql.trim();
    if (trimmed.toUpperCase() === "BEGIN" || trimmed.toUpperCase() === "BEGIN IMMEDIATE") {
      return {
        all: () => {
          this.execute("BEGIN");
          return [];
        },
        get: () => {
          this.execute("BEGIN");
          return void 0;
        },
        run: () => {
          this.execute("BEGIN");
          return { changes: 0 };
        }
      };
    }
    if (trimmed.toUpperCase() === "COMMIT") {
      return {
        all: () => {
          this.execute("COMMIT");
          return [];
        },
        get: () => {
          this.execute("COMMIT");
          return void 0;
        },
        run: () => {
          this.execute("COMMIT");
          return { changes: 0 };
        }
      };
    }
    if (trimmed.toUpperCase() === "ROLLBACK") {
      return {
        all: () => {
          this.execute("ROLLBACK");
          return [];
        },
        get: () => {
          this.execute("ROLLBACK");
          return void 0;
        },
        run: () => {
          this.execute("ROLLBACK");
          return { changes: 0 };
        }
      };
    }
    return {
      all: (...params) => {
        const flattened = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
        const res = this.execute(sql, flattened);
        return res.rows;
      },
      get: (...params) => {
        const flattened = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
        const res = this.execute(sql, flattened);
        return res.rows[0] || void 0;
      },
      run: (...params) => {
        const flattened = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
        const res = this.execute(sql, flattened);
        return { changes: res.rowCount, lastInsertRowid: 0 };
      }
    };
  }
  exec(sql) {
    const statements = sql.split(";").map((s) => s.trim()).filter((s) => s.length > 0);
    for (const stmt of statements) {
      this.execute(stmt);
    }
  }
  close() {
    this.worker.terminate();
  }
};
var activeDb = null;
var activeEngine = "none";
function initDb() {
  if (DATABASE_URL) {
    try {
      const pgBridge = new PostgresSyncBridge(DATABASE_URL);
      activeEngine = "postgresql";
      return pgBridge;
    } catch (err) {
      console.error("[Craft Comfort DB] Failed to initialize Supabase PostgreSQL bridge:", err?.message || err);
      throw err;
    }
  }
  if (isProduction) {
    activeEngine = "none";
    throw new Error(
      "[Craft Comfort Production Security] Production database is not configured. DATABASE_URL environment variable (Supabase PostgreSQL Transaction Pooler) is required in production. Ephemeral SQLite fallback in /tmp is strictly disabled to protect business records and financial data from data loss."
    );
  }
  for (const dir of [path2.dirname(DB_PATH), BACKUPS_DIR]) {
    if (!fs2.existsSync(dir)) {
      try {
        fs2.mkdirSync(dir, { recursive: true });
      } catch {
      }
    }
  }
  const sqliteConn = new DatabaseSync(DB_PATH);
  sqliteConn.exec("PRAGMA journal_mode = WAL;");
  sqliteConn.exec("PRAGMA foreign_keys = ON;");
  sqliteConn.exec("PRAGMA busy_timeout = 5000;");
  activeEngine = "sqlite";
  return sqliteConn;
}
function getDb() {
  if (!activeDb) {
    activeDb = initDb();
  }
  return activeDb;
}
function closeDb() {
  if (activeDb) {
    try {
      activeDb.close?.();
    } catch {
    }
    activeDb = null;
    activeEngine = "none";
  }
}
function getDatabaseHealth() {
  if (DATABASE_URL) {
    try {
      const db = getDb();
      if (db instanceof PostgresSyncBridge) {
        const pingOk = db.ping();
        return { connected: pingOk, engine: "postgresql", error: pingOk ? void 0 : "Ping timed out" };
      }
      return { connected: true, engine: "postgresql" };
    } catch (err) {
      return { connected: false, engine: "postgresql", error: err?.message || String(err) };
    }
  }
  if (isProduction) {
    return {
      connected: false,
      engine: "postgresql",
      error: "DATABASE_URL is not configured in Vercel project environment variables."
    };
  }
  return { connected: true, engine: "sqlite" };
}
async function createNativeSnapshot(destPath) {
  if (activeEngine === "sqlite") {
    await backup(getDb(), destPath);
    return;
  }
  console.log("[Craft Comfort DB] Snapshot requested on PostgreSQL. Managed by Supabase automated WAL archiving.");
}
function replaceDatabaseWithFile(verifiedSourcePath) {
  if (activeEngine !== "sqlite") {
    throw new Error("replaceDatabaseWithFile is only applicable to local SQLite storage.");
  }
  closeDb();
  for (const suffix of ["", "-wal", "-shm"]) {
    const target = `${DB_PATH}${suffix}`;
    if (suffix !== "" && fs2.existsSync(target)) {
      fs2.unlinkSync(target);
    }
  }
  fs2.copyFileSync(verifiedSourcePath, DB_PATH);
  activeDb = initDb();
}
function runInTransaction(fn) {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn();
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
    }
    throw err;
  }
}
function getCurrentFinancialYearCode() {
  const now = /* @__PURE__ */ new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}
function formatSequenceNumber(docType, seq, prefix, financialYear = getCurrentFinancialYearCode(), padding = 3, formatPattern = "{PREFIX}{NUM}") {
  const padded = String(seq).padStart(padding, "0");
  const pattern = formatPattern || "{PREFIX}{NUM}";
  if (pattern.includes("{NUM}") || pattern.includes("{FY}") || pattern.includes("{PREFIX}")) {
    return pattern.replace(/\{PREFIX\}/g, prefix).replace(/\{FY\}/g, financialYear).replace(/\{NUM\}/g, padded);
  }
  if (docType === "invoice") {
    const paddedInv = String(seq).padStart(Math.max(2, padding), "0");
    return `${paddedInv}${prefix}`;
  }
  return `${prefix}${padded}`;
}
function getNextAvailableDocumentNumber(docType) {
  const db = getDb();
  const row = db.prepare(
    "SELECT prefix, next_number, financial_year, padding, format_pattern FROM document_sequences WHERE doc_type = ?"
  ).get(docType);
  const fy = row?.financial_year || getCurrentFinancialYearCode();
  const padding = row?.padding || (docType === "invoice" ? 2 : 3);
  const prefix = row?.prefix ?? (docType === "quotation" ? `CC ${fy}/` : docType === "invoice" ? `/CC/20${fy}` : docType === "amc" ? `CC-AMC-${fy}/` : docType === "service_ticket" ? `SVC-${fy}-` : docType === "credit_note" ? `CN-${fy}-` : docType === "debit_note" ? `DN-${fy}-` : "ITEM-");
  const pattern = row?.format_pattern || (docType === "invoice" ? "{NUM}{PREFIX}" : "{PREFIX}{NUM}");
  let seq = row?.next_number ?? 1;
  const checkExists = (candidate) => {
    if (docType === "quotation" || docType === "invoice" || docType === "amc") {
      return Boolean(
        db.prepare("SELECT 1 FROM documents WHERE document_type = ? AND document_number = ?").get(docType, candidate)
      );
    }
    if (docType === "service_ticket") {
      return Boolean(
        db.prepare("SELECT 1 FROM service_tickets WHERE ticket_number = ?").get(candidate)
      );
    }
    if (docType === "credit_note" || docType === "debit_note") {
      return Boolean(
        db.prepare("SELECT 1 FROM adjustment_notes WHERE note_number = ?").get(candidate)
      );
    }
    if (docType === "inventory_item") {
      return Boolean(
        db.prepare("SELECT 1 FROM inventory_items WHERE item_code = ?").get(candidate)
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
    financialYear: fy
  };
}
function bumpSequencePast(docType, usedNumber) {
  const db = getDb();
  const row = db.prepare("SELECT next_number FROM document_sequences WHERE doc_type = ?").get(docType);
  if (!row) return;
  const nextAvailable = getNextAvailableDocumentNumber(docType);
  let targetNext = nextAvailable.sequenceValue;
  if (usedNumber === nextAvailable.documentNumber) {
    targetNext = nextAvailable.sequenceValue + 1;
  }
  if (targetNext > row.next_number) {
    db.prepare("UPDATE document_sequences SET next_number = ?, updated_at = ? WHERE doc_type = ?").run(
      targetNext,
      (/* @__PURE__ */ new Date()).toISOString(),
      docType
    );
  }
}

// server/migrations.ts
import fs3 from "node:fs";
import path3 from "node:path";
import crypto from "node:crypto";
var DEFAULT_COMPANY_JSON = JSON.stringify({
  name: "CRAFT COMFORT",
  legalEntityName: "CRAFT COMFORT HVAC Solutions",
  divisionSubtitle: "HVAC Solutions, Air Conditioning, Ventilation System, Fresh Air/Exhaust Systems",
  serviceDescription: "Supply, Installation & Commissioning of Air Conditioning Systems",
  address: "09-07-4/2, MD ALI Street, Gandhi nagar, KAKINADA-533004 KAKINADA.Dt.",
  phone: "9849562336",
  email: "craftcomfort.kakinada@gmail.com",
  gstin: "37AMPPP7762B1ZM",
  pan: "",
  state: "Andhra Pradesh",
  stateCode: "37",
  documentFooter: "Prepared by Craft Comfort HVAC Team",
  signatureDetails: "Authorized Signatory",
  bankDetails: {
    beneficiaryName: "CRAFT COMFORT",
    bankName: "ICICI Bank, KAKINADA",
    accountType: "Current Account",
    accountNumber: "028005001850",
    ifscCode: "ICIC0000280",
    branchAddress: "Suryarao peta, KAKINADA"
  },
  branding: {
    mitsubishiLogoUrl: "/assets/mitsubishi_logo_xl.png",
    stampImageUrl: "/assets/craft_comfort_stamp.png",
    signatureImageUrl: "",
    showStamp: true,
    showMitsubishiLogo: true,
    authorizedSignatoryLabel: "for CRAFT COMFORT HVAC Solutions"
  }
});
function hasColumn(tableName, columnName) {
  const db = getDb();
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return cols.some((c) => c.name === columnName);
}
function tableExists(tableName) {
  const db = getDb();
  const row = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(tableName);
  return Boolean(row);
}
var MIGRATIONS = [
  {
    version: 1,
    name: "auth_users_sessions_audit",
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
    }
  },
  {
    version: 2,
    name: "crm_customer_enhancements",
    up: () => {
      const db = getDb();
      const additions = [
        ["category", "TEXT NOT NULL DEFAULT 'Commercial'"],
        ["pan", "TEXT NOT NULL DEFAULT ''"],
        ["designation", "TEXT NOT NULL DEFAULT ''"],
        ["secondary_contact", "TEXT NOT NULL DEFAULT ''"],
        ["deleted_at", "TEXT"]
      ];
      for (const [col, def] of additions) {
        if (!hasColumn("customers", col)) {
          db.exec(`ALTER TABLE customers ADD COLUMN ${col} ${def};`);
        }
      }
    }
  },
  {
    version: 3,
    name: "documents_revisions_and_sequences",
    up: () => {
      const db = getDb();
      const docAdditions = [
        ["revision_number", "INTEGER NOT NULL DEFAULT 1"],
        ["parent_document_id", "TEXT"],
        ["converted_to_id", "TEXT"],
        ["due_date", "TEXT"],
        ["discount_amount", "REAL NOT NULL DEFAULT 0"],
        ["additional_charges", "REAL NOT NULL DEFAULT 0"],
        ["round_off", "REAL NOT NULL DEFAULT 0"],
        ["company_snapshot_json", "TEXT"],
        ["created_by", "TEXT"],
        ["deleted_at", "TEXT"]
      ];
      for (const [col, def] of docAdditions) {
        if (!hasColumn("documents", col)) {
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
      if (!hasColumn("document_sequences", "financial_year")) {
        const fy2 = getCurrentFinancialYearCode();
        const existingSeqs = db.prepare("SELECT doc_type, prefix, next_number, updated_at FROM document_sequences").all();
        db.exec(`
          CREATE TABLE document_sequences_new (
            doc_type TEXT PRIMARY KEY CHECK (doc_type IN ('quotation', 'invoice', 'amc', 'service_ticket', 'credit_note', 'debit_note', 'inventory_item')),
            prefix TEXT NOT NULL,
            next_number INTEGER NOT NULL DEFAULT 1,
            financial_year TEXT NOT NULL DEFAULT '${fy2}',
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
          const padding = seq.doc_type === "invoice" ? 2 : 3;
          const pattern = seq.doc_type === "invoice" ? "{NUM}{PREFIX}" : "{PREFIX}{NUM}";
          insertNew.run(seq.doc_type, seq.prefix, seq.next_number, fy2, padding, pattern, seq.updated_at);
        }
        db.exec("DROP TABLE document_sequences;");
        db.exec("ALTER TABLE document_sequences_new RENAME TO document_sequences;");
      }
      const fy = getCurrentFinancialYearCode();
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const extraSeqs = [
        ["quotation", `CC ${fy}/`, 3, "{PREFIX}{NUM}"],
        ["invoice", `/CC/20${fy}`, 2, "{NUM}{PREFIX}"],
        ["amc", `CC-AMC-${fy}/`, 3, "{PREFIX}{NUM}"],
        ["service_ticket", `SVC-${fy}-`, 3, "{PREFIX}{NUM}"],
        ["credit_note", `CN-${fy}-`, 3, "{PREFIX}{NUM}"],
        ["debit_note", `DN-${fy}-`, 3, "{PREFIX}{NUM}"],
        ["inventory_item", "CC-PART-", 4, "{PREFIX}{NUM}"]
      ];
      const seedSeq = db.prepare(
        `INSERT OR IGNORE INTO document_sequences (doc_type, prefix, next_number, financial_year, padding, format_pattern, updated_at)
         VALUES (?, ?, 1, ?, ?, ?, ?)`
      );
      for (const [docType, prefix, padding, pattern] of extraSeqs) {
        seedSeq.run(docType, prefix, fy, padding, pattern, now);
      }
    }
  },
  {
    version: 4,
    name: "payments_and_adjustment_notes",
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
    }
  },
  {
    version: 5,
    name: "amc_contracts_and_visits",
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
    }
  },
  {
    version: 6,
    name: "service_tickets_work_orders",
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
    }
  },
  {
    version: 7,
    name: "inventory_and_stock_movements",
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
    }
  },
  {
    version: 8,
    name: "notifications_and_backup_infrastructure",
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
    }
  }
];
function ensureBaseTables() {
  const db = getDb();
  const fy = getCurrentFinancialYearCode();
  const now = (/* @__PURE__ */ new Date()).toISOString();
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
  const existingCompany = db.prepare("SELECT id FROM company_settings WHERE id = 1").get();
  if (!existingCompany) {
    db.prepare("INSERT INTO company_settings (id, data_json, updated_at) VALUES (1, ?, ?)").run(
      DEFAULT_COMPANY_JSON,
      now
    );
  }
  const insertSeq = db.prepare(
    "INSERT OR IGNORE INTO document_sequences (doc_type, prefix, next_number, updated_at) VALUES (?, ?, 1, ?)"
  );
  insertSeq.run("quotation", `CC ${fy}/`, now);
  insertSeq.run("invoice", `/CC/20${fy}`, now);
  insertSeq.run("amc", `CC-AMC-${fy}/`, now);
}
async function runMigrations() {
  const db = getDb();
  const hadExistingTables = tableExists("documents");
  ensureBaseTables();
  const appliedRows = db.prepare("SELECT version FROM schema_migrations").all();
  const applied = new Set(appliedRows.map((r) => r.version));
  const pending = MIGRATIONS.filter((m) => !applied.has(m.version));
  if (pending.length === 0) {
    return;
  }
  if (hadExistingTables && applied.size < MIGRATIONS.length) {
    try {
      const ts = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
      const filename = `pre-migration-${ts}.db`;
      const destPath = path3.join(BACKUPS_DIR, filename);
      await createNativeSnapshot(destPath);
      const stat = fs3.statSync(destPath);
      const hash = crypto.createHash("sha256").update(fs3.readFileSync(destPath)).digest("hex");
      for (const step of pending) {
        runInTransaction(() => {
          step.up();
          db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
            step.version,
            step.name,
            (/* @__PURE__ */ new Date()).toISOString()
          );
        });
      }
      if (tableExists("backup_history")) {
        db.prepare(
          `INSERT INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
           VALUES (?, ?, ?, 'pre_migration', ?, ?, 'ok', 'system', ?)`
        ).run(
          `BKP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          filename,
          destPath,
          stat.size,
          hash,
          (/* @__PURE__ */ new Date()).toISOString()
        );
      }
      return;
    } catch (err) {
      console.error("[Migrations] Pre-migration snapshot failed, aborting migration:", err);
      throw err;
    }
  }
  for (const step of pending) {
    runInTransaction(() => {
      step.up();
      db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
        step.version,
        step.name,
        (/* @__PURE__ */ new Date()).toISOString()
      );
    });
  }
}

// server/auth.ts
import crypto2 from "node:crypto";
var SESSION_COOKIE_NAME = "cc_session";
var CSRF_COOKIE_NAME = "cc_csrf";
var SESSION_DURATION_MS = 12 * 60 * 60 * 1e3;
var MAX_LOGIN_ATTEMPTS = 5;
var LOCKOUT_DURATION_MS = 5 * 60 * 1e3;
var rateBuckets = /* @__PURE__ */ new Map();
function checkRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const cutoff = now - windowMs;
  if (rateBuckets.size > 500) {
    for (const [k, vals] of rateBuckets.entries()) {
      const fresh = vals.filter((t) => t > cutoff);
      if (fresh.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, fresh);
    }
  }
  const timestamps = (rateBuckets.get(key) || []).filter((t) => t > cutoff);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}
function hashPassword(password) {
  const salt = crypto2.randomBytes(16);
  const derived = crypto2.argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    parallelism: 1,
    tagLength: 32,
    memory: 65536,
    passes: 3
  });
  return `argon2id$m=65536,t=3,p=1$${salt.toString("base64")}$${derived.toString("base64")}`;
}
function verifyPassword(password, storedHash) {
  try {
    const parts = storedHash.split("$");
    if (parts.length !== 4 || parts[0] !== "argon2id") return false;
    const salt = Buffer.from(parts[2], "base64");
    const expected = Buffer.from(parts[3], "base64");
    const actual = crypto2.argon2Sync("argon2id", {
      message: password,
      nonce: salt,
      parallelism: 1,
      tagLength: expected.length,
      memory: 65536,
      passes: 3
    });
    if (actual.length !== expected.length) return false;
    return crypto2.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
function validatePasswordStrength(password) {
  if (!password || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (password.length > 128) {
    return "Password must not exceed 128 characters.";
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must include both letters and numbers.";
  }
  return null;
}
function parseCookies(req) {
  const header = req.headers.cookie;
  const result = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}
function isSecureConnection(req) {
  if (process.env.COOKIE_SECURE === "true") {
    return true;
  }
  if (req.socket.encrypted) {
    return true;
  }
  if (process.env.TRUST_PROXY === "true") {
    const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
    return proto === "https";
  }
  return false;
}
function setAuthCookies(req, res, rawToken, csrfToken) {
  const secureAttr = isSecureConnection(req) ? "; Secure" : "";
  const maxAge = Math.floor(SESSION_DURATION_MS / 1e3);
  res.setHeader("Set-Cookie", [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secureAttr}`,
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; Path=/; SameSite=Lax; Max-Age=${maxAge}${secureAttr}`
  ]);
}
function clearAuthCookies(req, res) {
  const secureAttr = isSecureConnection(req) ? "; Secure" : "";
  res.setHeader("Set-Cookie", [
    `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secureAttr}`,
    `${CSRF_COOKIE_NAME}=; Path=/; SameSite=Lax; Max-Age=0${secureAttr}`
  ]);
}
function mapUserRow(row) {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email || "",
    role: row.role,
    isActive: Boolean(row.is_active),
    mustResetPassword: Boolean(row.must_reset_password),
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function hashSessionToken(rawToken) {
  return crypto2.createHash("sha256").update(rawToken).digest("hex");
}
function createUserSession(userId, ipAddress, userAgent) {
  const db = getDb();
  const rawToken = crypto2.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const csrfToken = crypto2.randomBytes(24).toString("base64url");
  const sessionId = `SES-${crypto2.randomUUID().slice(0, 12).toUpperCase()}`;
  const now = /* @__PURE__ */ new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS).toISOString();
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now.toISOString());
  db.prepare(
    `INSERT INTO sessions (id, token_hash, csrf_token, user_id, expires_at, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(sessionId, tokenHash, csrfToken, userId, expiresAt, ipAddress, userAgent, now.toISOString());
  return { rawToken, csrfToken, sessionId, expiresAt };
}
function resolveSession(req) {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return { user: null, csrfToken: null, sessionId: null };
  }
  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const row = db.prepare(
    `SELECT s.id AS session_id, s.csrf_token, s.expires_at, u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
  ).get(tokenHash);
  if (!row) {
    return { user: null, csrfToken: null, sessionId: null };
  }
  if (row.expires_at <= nowIso || !row.is_active) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(row.session_id);
    return { user: null, csrfToken: null, sessionId: null };
  }
  return {
    user: mapUserRow(row),
    csrfToken: row.csrf_token,
    sessionId: row.session_id
  };
}
function revokeSessionById(sessionId) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
}
function revokeAllUserSessions(userId) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}
function revokeOtherUserSessions(userId, keepSessionId) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(userId, keepSessionId);
}
function verifyCsrfHeader(ctx) {
  if (ctx.method === "GET" || ctx.method === "HEAD" || ctx.method === "OPTIONS") {
    return true;
  }
  if (!ctx.csrfToken) return false;
  const headerVal = String(ctx.req.headers["x-csrf-token"] || "");
  if (!headerVal) return false;
  const expectedBuf = Buffer.from(ctx.csrfToken);
  const actualBuf = Buffer.from(headerVal);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto2.timingSafeEqual(expectedBuf, actualBuf);
}
function logAudit(actor, action, entityType, entityId, details = {}, ipAddress = "") {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_logs (actor_user_id, actor_username, actor_role, action, entity_type, entity_id, details_json, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      actor?.id || null,
      actor?.username || "system",
      actor?.role || "system",
      action,
      entityType,
      entityId,
      JSON.stringify(details ?? {}),
      ipAddress,
      (/* @__PURE__ */ new Date()).toISOString()
    );
  } catch (err) {
    console.error("[Audit Log Error]", err);
  }
}
function getClientIp(req) {
  if (process.env.TRUST_PROXY === "true") {
    const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    if (fwd) return fwd;
  }
  return req.socket.remoteAddress || "unknown";
}
function requireAuth(ctx) {
  if (!ctx.user) {
    const err = new Error("Authentication required");
    err.statusCode = 401;
    throw err;
  }
  return ctx.user;
}
function requireRole(ctx, allowed) {
  const user = requireAuth(ctx);
  if (!allowed.includes(user.role)) {
    const err = new Error(`Forbidden: Requires ${allowed.join(" or ")} role`);
    err.statusCode = 403;
    throw err;
  }
  return user;
}
function seedAdminFromEnvIfEmpty() {
  const db = getDb();
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM users").get();
  if (countRow.cnt > 0) return;
  const envUser = (process.env.CRAFT_COMFORT_ADMIN_USER || "").trim();
  const envPass = process.env.CRAFT_COMFORT_ADMIN_PASS || "";
  if (!envUser || !envPass) return;
  const strengthErr = validatePasswordStrength(envPass);
  if (strengthErr) {
    console.warn("[Auth] CRAFT_COMFORT_ADMIN_PASS skipped:", strengthErr);
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const id = `USR-${crypto2.randomUUID().slice(0, 8).toUpperCase()}`;
  db.prepare(
    `INSERT INTO users (id, username, full_name, email, role, password_hash, is_active, must_reset_password, created_at, updated_at)
     VALUES (?, ?, 'System Administrator', '', 'Administrator', ?, 1, 0, ?, ?)`
  ).run(id, envUser.toLowerCase(), hashPassword(envPass), now, now);
}

// server/backup.ts
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";
import fs4 from "node:fs";
import path4 from "node:path";
import crypto3 from "node:crypto";

// server/httpUtils.ts
var HttpError = class extends Error {
  statusCode;
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
};
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}
function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new HttpError(413, "Request payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf-8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, "Invalid JSON payload"));
      }
    });
    req.on("error", reject);
  });
}
function readRawBody(req, maxBytes = 50 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new HttpError(413, "Backup upload exceeds maximum size limit (50MB)"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
function parseFlexibleDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }
  const dmy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    let year = Number(dmy[3]);
    if (year < 100) year += 2e3;
    const d = new Date(year, month, day);
    return isNaN(d.getTime()) ? null : d;
  }
  const cleaned = trimmed.replace(/(\d+)(st|nd|rd|th)/i, "$1");
  const parsed = new Date(cleaned);
  return isNaN(parsed.getTime()) ? null : parsed;
}
function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}
function toIsoDate(d) {
  return d.toISOString().slice(0, 10);
}

// server/backup.ts
function computeSha256(filePath) {
  const buf = fs4.readFileSync(filePath);
  return crypto3.createHash("sha256").update(buf).digest("hex");
}
function verifySqliteBackupFile(filePath) {
  if (!fs4.existsSync(filePath)) {
    return { ok: false, error: "Backup file does not exist." };
  }
  const stat = fs4.statSync(filePath);
  if (stat.size < 100) {
    return { ok: false, error: "Backup file is empty or truncated." };
  }
  const fd = fs4.openSync(filePath, "r");
  const header = Buffer.alloc(16);
  fs4.readSync(fd, header, 0, 16, 0);
  fs4.closeSync(fd);
  if (!header.toString("utf8", 0, 15).startsWith("SQLite format 3")) {
    return { ok: false, error: "Invalid SQLite database file header." };
  }
  let checkConn = null;
  try {
    checkConn = new DatabaseSync2(filePath, { readOnly: true });
    const integrity = checkConn.prepare("PRAGMA integrity_check").get();
    if (!integrity || integrity.integrity_check !== "ok") {
      return { ok: false, error: `SQLite integrity check failed: ${integrity?.integrity_check}` };
    }
    const tables = checkConn.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
    const tableSet = new Set(tables.map((t) => t.name));
    for (const reqTable of ["company_settings", "customers", "documents"]) {
      if (!tableSet.has(reqTable)) {
        return { ok: false, error: `Missing required Craft Comfort table: ${reqTable}` };
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || "Failed to inspect SQLite backup file." };
  } finally {
    if (checkConn) {
      try {
        checkConn.close();
      } catch {
      }
    }
  }
}
async function createDatabaseBackup(backupType, createdBy = "system") {
  const ts = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  const filename = `craft-comfort-${backupType}-${ts}.db`;
  const destPath = path4.join(BACKUPS_DIR, filename);
  await createNativeSnapshot(destPath);
  const check = verifySqliteBackupFile(destPath);
  if (!check.ok) {
    if (fs4.existsSync(destPath)) fs4.unlinkSync(destPath);
    throw new HttpError(500, check.error || "Backup integrity verification failed");
  }
  const stat = fs4.statSync(destPath);
  const checksum = computeSha256(destPath);
  const id = `BKP-${crypto3.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const db = getDb();
  db.prepare(
    `INSERT INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'ok', ?, ?)`
  ).run(id, filename, destPath, backupType, stat.size, checksum, createdBy, now);
  if (backupType === "scheduled") {
    db.prepare("UPDATE backup_settings SET last_auto_backup_at = ? WHERE id = 1").run(now);
  }
  applyRetentionPolicy();
  return db.prepare("SELECT * FROM backup_history WHERE id = ?").get(id);
}
function applyRetentionPolicy() {
  const db = getDb();
  const settings = db.prepare("SELECT retention_days FROM backup_settings WHERE id = 1").get();
  const retentionDays = Math.max(1, settings?.retention_days ?? 14);
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1e3).toISOString();
  const validBackups = db.prepare("SELECT * FROM backup_history WHERE integrity_status = 'ok' ORDER BY created_at DESC").all();
  if (validBackups.length <= 1) {
    return;
  }
  const removable = validBackups.slice(1).filter((b) => b.created_at < cutoff);
  for (const bkp of removable) {
    try {
      if (bkp.file_path && fs4.existsSync(bkp.file_path)) {
        fs4.unlinkSync(bkp.file_path);
      }
      db.prepare("DELETE FROM backup_history WHERE id = ?").run(bkp.id);
    } catch (err) {
      console.warn("[Backup Retention] Could not delete expired backup:", bkp.filename, err);
    }
  }
}
function recordSafetyBackupInRestoredDb(safetyBackup, restoredRow) {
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
async function restoreBackupById(backupId, actor, ip) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM backup_history WHERE id = ?").get(backupId);
  if (!row) {
    throw new HttpError(404, "Backup record not found");
  }
  if (!row.file_path || !fs4.existsSync(row.file_path)) {
    throw new HttpError(404, "Backup file missing from disk");
  }
  const check = verifySqliteBackupFile(row.file_path);
  if (!check.ok) {
    throw new HttpError(400, check.error || "Backup file failed integrity check");
  }
  const safetyBackup = await createDatabaseBackup("manual", `${actor.username} (pre-restore)`);
  replaceDatabaseWithFile(row.file_path);
  await runMigrations();
  recordSafetyBackupInRestoredDb(safetyBackup, row);
  logAudit(actor, "backup_restored", "database", row.id, { filename: row.filename }, ip);
  return {
    restored: true,
    filename: row.filename,
    safetyBackupFilename: safetyBackup?.filename || ""
  };
}
async function restoreFromUploadedBuffer(buffer, originalName, actor, ip) {
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_") || "uploaded-restore.db";
  const tempPath = path4.join(BACKUPS_DIR, `tmp-verify-${Date.now()}-${safeName}`);
  fs4.writeFileSync(tempPath, buffer);
  try {
    const check = verifySqliteBackupFile(tempPath);
    if (!check.ok) {
      throw new HttpError(400, check.error || "Uploaded file is not a valid Craft Comfort SQLite database.");
    }
    const safetyBackup = await createDatabaseBackup("manual", `${actor.username} (pre-upload-restore)`);
    replaceDatabaseWithFile(tempPath);
    await runMigrations();
    recordSafetyBackupInRestoredDb(safetyBackup);
    logAudit(actor, "backup_restored_upload", "database", null, { originalName: safeName }, ip);
    return {
      restored: true,
      filename: safeName,
      safetyBackupFilename: safetyBackup?.filename || ""
    };
  } finally {
    if (fs4.existsSync(tempPath)) {
      fs4.unlinkSync(tempPath);
    }
  }
}
var schedulerTimer = null;
function startBackupScheduler() {
  const runCheck = async () => {
    try {
      const db = getDb();
      const settings = db.prepare("SELECT auto_daily_enabled, last_auto_backup_at FROM backup_settings WHERE id = 1").get();
      if (!settings || !settings.auto_daily_enabled) return;
      const last = settings.last_auto_backup_at ? new Date(settings.last_auto_backup_at).getTime() : 0;
      const twentyFourHours = 24 * 60 * 60 * 1e3;
      if (Date.now() - last >= twentyFourHours) {
        await createDatabaseBackup("scheduled", "scheduler");
      }
    } catch (err) {
      console.error("[Backup Scheduler Error]", err);
    }
  };
  setTimeout(() => void runCheck(), 5e3);
  schedulerTimer = setInterval(() => void runCheck(), 60 * 60 * 1e3);
  schedulerTimer.unref();
}
function stopBackupScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

// server/routes/authRoutes.ts
import crypto4 from "node:crypto";
async function handleAuthRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/auth/status" && method === "GET") {
    const db = getDb();
    const row = db.prepare("SELECT COUNT(*) as cnt FROM users").get();
    sendJson(res, 200, {
      needsSetup: row.cnt === 0,
      authenticated: Boolean(ctx.user),
      user: ctx.user,
      csrfToken: ctx.csrfToken
    });
    return true;
  }
  if (pathname === "/api/auth/setup" && method === "POST") {
    if (!checkRateLimit(`setup:${ip}`, 10, 60 * 1e3)) {
      throw new HttpError(429, "Too many setup attempts. Please wait a minute.");
    }
    const db = getDb();
    const body = await readJsonBody(req);
    const username = String(body.username || "").trim().toLowerCase();
    const fullName = String(body.fullName || "Administrator").trim();
    const email = String(body.email || "").trim();
    const password = String(body.password || "");
    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      throw new HttpError(400, "Username must be at least 3 characters (letters, numbers, ., _, -).");
    }
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }
    const id = `USR-${crypto4.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const passwordHash = hashPassword(password);
    const createdRow = runInTransaction(() => {
      const countRow = db.prepare("SELECT COUNT(*) as cnt FROM users").get();
      if (countRow.cnt > 0) {
        throw new HttpError(403, "Initial setup has already been completed.");
      }
      db.prepare(
        `INSERT INTO users (id, username, full_name, email, role, password_hash, is_active, must_reset_password, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Administrator', ?, 1, 0, ?, ?)`
      ).run(id, username, fullName, email, passwordHash, now, now);
      return db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    });
    const user = mapUserRow(createdRow);
    const session = createUserSession(user.id, ip, String(req.headers["user-agent"] || ""));
    setAuthCookies(req, res, session.rawToken, session.csrfToken);
    logAudit(user, "initial_admin_setup", "user", user.id, { username: user.username }, ip);
    sendJson(res, 201, { user, csrfToken: session.csrfToken });
    return true;
  }
  if (pathname === "/api/auth/admin-reset" && method === "POST") {
    if (!checkRateLimit(`admin-reset:${ip}`, 5, 15 * 60 * 1e3)) {
      throw new HttpError(429, "Too many reset attempts from this address. Please wait 15 minutes.");
    }
    const envResetToken = (process.env.ADMIN_RESET_TOKEN || "").trim();
    if (!envResetToken) {
      throw new HttpError(403, "Administrator token reset is not configured on this server. Please configure ADMIN_RESET_TOKEN in project environment variables or use the local reset script.");
    }
    const body = await readJsonBody(req);
    const providedToken = String(body.resetToken || "").trim();
    const newPassword = String(body.newPassword || "");
    if (!providedToken) {
      throw new HttpError(400, "Security verification token is required.");
    }
    const tokenBuffer = Buffer.from(providedToken);
    const secretBuffer = Buffer.from(envResetToken);
    if (tokenBuffer.length !== secretBuffer.length || !crypto4.timingSafeEqual(tokenBuffer, secretBuffer)) {
      logAudit(null, "admin_reset_invalid_token", "auth", null, {}, ip);
      throw new HttpError(401, "Invalid security verification token.");
    }
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }
    const db = getDb();
    const adminUser = db.prepare("SELECT * FROM users WHERE role = 'Administrator' ORDER BY created_at ASC LIMIT 1").get();
    if (!adminUser) {
      throw new HttpError(404, "No administrator account found in database.");
    }
    const newHash = hashPassword(newPassword);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    runInTransaction(() => {
      db.prepare("UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, must_reset_password = 0, updated_at = ? WHERE id = ?").run(
        newHash,
        now,
        adminUser.id
      );
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(adminUser.id);
    });
    logAudit(mapUserRow(adminUser), "admin_password_reset_via_token", "user", adminUser.id, { username: adminUser.username }, ip);
    sendJson(res, 200, {
      ok: true,
      message: `Administrator password for @${adminUser.username} has been successfully reset. Please sign in with your new password.`,
      username: adminUser.username
    });
    return true;
  }
  if (pathname === "/api/auth/login" && method === "POST") {
    if (!checkRateLimit(`login:${ip}`, 15, 60 * 1e3)) {
      throw new HttpError(429, "Too many login attempts from this address. Please wait a minute.");
    }
    const body = await readJsonBody(req);
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!username || !password) {
      throw new HttpError(400, "Username and password are required.");
    }
    const db = getDb();
    const row = db.prepare("SELECT * FROM users WHERE username = ?").get(username);
    if (!row) {
      logAudit(null, "login_failed", "auth", null, { username, reason: "unknown_user" }, ip);
      throw new HttpError(401, "Invalid username or password.");
    }
    if (!row.is_active) {
      logAudit(null, "login_blocked_inactive", "user", row.id, { username }, ip);
      throw new HttpError(403, "Account is deactivated. Contact an Administrator.");
    }
    const nowMs = Date.now();
    if (row.locked_until && new Date(row.locked_until).getTime() > nowMs) {
      const waitSec = Math.ceil((new Date(row.locked_until).getTime() - nowMs) / 1e3);
      throw new HttpError(429, `Account temporarily locked due to failed attempts. Try again in ${waitSec}s.`);
    }
    const valid = verifyPassword(password, row.password_hash);
    if (!valid) {
      const nextAttempts = (Number(row.failed_attempts) || 0) + 1;
      const lockedUntil = nextAttempts >= MAX_LOGIN_ATTEMPTS ? new Date(nowMs + LOCKOUT_DURATION_MS).toISOString() : null;
      db.prepare("UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?").run(
        nextAttempts,
        lockedUntil,
        (/* @__PURE__ */ new Date()).toISOString(),
        row.id
      );
      logAudit(
        null,
        lockedUntil ? "account_locked" : "login_failed",
        "user",
        row.id,
        { username, failedAttempts: nextAttempts },
        ip
      );
      if (lockedUntil) {
        throw new HttpError(429, "Too many failed login attempts. Account locked for 5 minutes.");
      }
      throw new HttpError(401, "Invalid username or password.");
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      "UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?"
    ).run(nowIso, nowIso, row.id);
    const updatedRow = db.prepare("SELECT * FROM users WHERE id = ?").get(row.id);
    const user = mapUserRow(updatedRow);
    const session = createUserSession(user.id, ip, String(req.headers["user-agent"] || ""));
    setAuthCookies(req, res, session.rawToken, session.csrfToken);
    logAudit(user, "login_success", "user", user.id, { role: user.role }, ip);
    sendJson(res, 200, { user, csrfToken: session.csrfToken });
    return true;
  }
  if (pathname === "/api/auth/logout" && method === "POST") {
    if (ctx.sessionId) {
      revokeSessionById(ctx.sessionId);
    }
    if (ctx.user) {
      logAudit(ctx.user, "logout", "user", ctx.user.id, {}, ip);
    }
    clearAuthCookies(req, res);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/auth/me" && method === "GET") {
    const user = requireAuth(ctx);
    sendJson(res, 200, { user, csrfToken: ctx.csrfToken });
    return true;
  }
  if (pathname === "/api/auth/change-password" && method === "POST") {
    const user = requireAuth(ctx);
    if (!checkRateLimit(`change_pwd:${user.id}:${ip}`, 10, 5 * 60 * 1e3)) {
      throw new HttpError(429, "Too many password change attempts. Please wait a few minutes.");
    }
    const body = await readJsonBody(req);
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    const db = getDb();
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      throw new HttpError(400, "Current password is incorrect.");
    }
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }
    db.prepare(
      "UPDATE users SET password_hash = ?, must_reset_password = 0, updated_at = ? WHERE id = ?"
    ).run(hashPassword(newPassword), (/* @__PURE__ */ new Date()).toISOString(), user.id);
    if (ctx.sessionId) {
      revokeOtherUserSessions(user.id, ctx.sessionId);
    }
    logAudit(user, "password_changed", "user", user.id, {}, ip);
    sendJson(res, 200, { ok: true });
    return true;
  }
  return false;
}

// server/routes/adminRoutes.ts
import crypto6 from "node:crypto";
import fs5 from "node:fs";

// server/notifications.ts
import crypto5 from "node:crypto";
function upsertNotification(ruleKey, category, severity, title, message, entityType, entityId) {
  const db = getDb();
  const existing = db.prepare("SELECT id FROM notifications WHERE rule_key = ?").get(ruleKey);
  if (existing) return;
  db.prepare(
    `INSERT INTO notifications (id, rule_key, category, severity, title, message, entity_type, entity_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    `NTF-${crypto5.randomUUID().slice(0, 8).toUpperCase()}`,
    ruleKey,
    category,
    severity,
    title,
    message,
    entityType,
    entityId,
    (/* @__PURE__ */ new Date()).toISOString()
  );
}
function createImmediateNotification(category, severity, title, message, entityType = "system", entityId = "") {
  const db = getDb();
  db.prepare(
    `INSERT INTO notifications (id, rule_key, category, severity, title, message, entity_type, entity_id, is_read, created_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    `NTF-${crypto5.randomUUID().slice(0, 8).toUpperCase()}`,
    category,
    severity,
    title,
    message,
    entityType,
    entityId,
    (/* @__PURE__ */ new Date()).toISOString()
  );
}
function syncSystemNotifications() {
  const db = getDb();
  const now = /* @__PURE__ */ new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const in7Days = new Date(todayMidnight.getTime() + 7 * 864e5);
  const in15Days = new Date(todayMidnight.getTime() + 15 * 864e5);
  const in30Days = new Date(todayMidnight.getTime() + 30 * 864e5);
  const quotes = db.prepare(
    `SELECT id, document_number, customer_name, valid_until, status
       FROM documents
       WHERE document_type = 'quotation' AND deleted_at IS NULL AND status IN ('Draft', 'Sent') AND valid_until IS NOT NULL`
  ).all();
  for (const q of quotes) {
    const exp = parseFlexibleDate(q.valid_until);
    if (!exp) continue;
    if (exp < todayMidnight) {
      upsertNotification(
        `quote-expired-${q.id}`,
        "Quotation Expiry",
        "warning",
        `Quotation ${q.document_number} Expired`,
        `Quotation for ${q.customer_name || "Customer"} expired on ${q.valid_until}.`,
        "quotation",
        q.id
      );
    } else if (exp <= in7Days) {
      upsertNotification(
        `quote-expiring-${q.id}`,
        "Quotation Expiry",
        "info",
        `Quotation ${q.document_number} Expiring Soon`,
        `Quotation for ${q.customer_name || "Customer"} is valid until ${q.valid_until}.`,
        "quotation",
        q.id
      );
    }
  }
  const invoices = db.prepare(
    `SELECT d.id, d.document_number, d.customer_name, d.due_date, d.total_amount, d.status,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = d.id), 0) AS paid_amount,
              COALESCE((SELECT SUM(CASE WHEN a.note_type = 'credit_note' THEN -a.total_amount ELSE a.total_amount END)
                        FROM adjustment_notes a WHERE a.invoice_id = d.id AND a.status != 'Cancelled'), 0) AS adj_net
       FROM documents d
       WHERE d.document_type = 'invoice' AND d.deleted_at IS NULL AND d.status NOT IN ('Cancelled', 'Rejected')`
  ).all();
  for (const inv of invoices) {
    const netTotal = Math.max(0, Number(inv.total_amount) + Number(inv.adj_net));
    const balance = Math.max(0, netTotal - Number(inv.paid_amount));
    if (balance <= 0.01 || !inv.due_date) continue;
    const due = parseFlexibleDate(inv.due_date);
    if (!due) continue;
    if (due < todayMidnight) {
      upsertNotification(
        `inv-overdue-${inv.id}`,
        "Overdue Payment",
        "critical",
        `Invoice ${inv.document_number} Overdue`,
        `${inv.customer_name || "Customer"} has \u20B9${balance.toLocaleString("en-IN")} overdue since ${inv.due_date}.`,
        "invoice",
        inv.id
      );
    } else if (due <= in7Days) {
      upsertNotification(
        `inv-due-soon-${inv.id}`,
        "Invoice Due",
        "warning",
        `Invoice ${inv.document_number} Due Soon`,
        `\u20B9${balance.toLocaleString("en-IN")} due from ${inv.customer_name || "Customer"} on ${inv.due_date}.`,
        "invoice",
        inv.id
      );
    }
  }
  const contracts = db.prepare("SELECT * FROM amc_contracts WHERE status IN ('Active', 'Pending Renewal', 'Expired')").all();
  for (const c of contracts) {
    const exp = parseFlexibleDate(c.expiry_date);
    if (!exp) continue;
    if (exp < todayMidnight && c.status !== "Expired") {
      db.prepare("UPDATE amc_contracts SET status = 'Expired', updated_at = ? WHERE id = ?").run(
        now.toISOString(),
        c.id
      );
      upsertNotification(
        `amc-expired-${c.id}`,
        "AMC Expiry",
        "critical",
        `AMC ${c.amc_number} Expired`,
        `Contract for ${c.customer_name} expired on ${c.expiry_date}. Renewal opportunity available.`,
        "amc_contract",
        c.id
      );
    } else if (exp >= todayMidnight && exp <= in15Days) {
      if (c.status === "Active") {
        db.prepare("UPDATE amc_contracts SET status = 'Pending Renewal', updated_at = ? WHERE id = ?").run(
          now.toISOString(),
          c.id
        );
      }
      upsertNotification(
        `amc-exp-15-${c.id}`,
        "AMC Expiry",
        "critical",
        `AMC ${c.amc_number} Expiring in \u226415 Days`,
        `Contract for ${c.customer_name} expires on ${c.expiry_date}.`,
        "amc_contract",
        c.id
      );
    } else if (exp > in15Days && exp <= in30Days) {
      upsertNotification(
        `amc-exp-30-${c.id}`,
        "AMC Expiry",
        "warning",
        `AMC ${c.amc_number} Expiring in \u226430 Days`,
        `Contract for ${c.customer_name} expires on ${c.expiry_date}. Prepare renewal offer.`,
        "amc_contract",
        c.id
      );
    }
  }
  const visits = db.prepare(
    `SELECT v.*, c.amc_number, c.customer_name
       FROM amc_visits v
       JOIN amc_contracts c ON c.id = v.contract_id
       WHERE v.status IN ('Scheduled', 'Overdue') AND c.status IN ('Active', 'Pending Renewal')`
  ).all();
  for (const v of visits) {
    const sched = parseFlexibleDate(v.scheduled_date);
    if (!sched) continue;
    if (sched < todayMidnight) {
      if (v.status === "Scheduled") {
        db.prepare("UPDATE amc_visits SET status = 'Overdue', updated_at = ? WHERE id = ?").run(
          now.toISOString(),
          v.id
        );
      }
      upsertNotification(
        `amc-visit-overdue-${v.id}`,
        "AMC Maintenance",
        "critical",
        `Overdue PM Visit #${v.visit_number} (${v.amc_number})`,
        `${v.customer_name} visit scheduled on ${v.scheduled_date} is overdue.`,
        "amc_visit",
        v.contract_id
      );
    } else if (sched <= in15Days) {
      upsertNotification(
        `amc-visit-upcoming-${v.id}`,
        "AMC Maintenance",
        "info",
        `Upcoming PM Visit #${v.visit_number} (${v.amc_number})`,
        `${v.customer_name} scheduled maintenance visit on ${v.scheduled_date}.`,
        "amc_visit",
        v.contract_id
      );
    }
  }
  const tickets = db.prepare(
    "SELECT * FROM service_tickets WHERE status IN ('New', 'Assigned', 'In Progress', 'Waiting for Parts') AND priority IN ('High', 'Critical')"
  ).all();
  for (const t of tickets) {
    upsertNotification(
      `svc-open-${t.id}`,
      "Service Call",
      t.priority === "Critical" ? "critical" : "warning",
      `${t.priority} Ticket ${t.ticket_number}`,
      `${t.customer_name}: ${t.complaint_description.slice(0, 90)}`,
      "service_ticket",
      t.id
    );
  }
  const lowItems = db.prepare("SELECT * FROM inventory_items WHERE is_active = 1 AND current_stock <= minimum_stock").all();
  for (const item of lowItems) {
    upsertNotification(
      `inv-low-${item.id}-${item.current_stock}`,
      "Low Inventory",
      item.current_stock <= 0 ? "critical" : "warning",
      `Low Stock: ${item.item_name}`,
      `Code ${item.item_code} stock is ${item.current_stock} ${item.unit} (Min: ${item.minimum_stock}).`,
      "inventory_item",
      item.id
    );
  }
}

// server/routes/adminRoutes.ts
var VALID_ROLES = /* @__PURE__ */ new Set(["Administrator", "Manager", "Staff"]);
var VALID_SEQ_TYPES = /* @__PURE__ */ new Set([
  "quotation",
  "invoice",
  "amc",
  "service_ticket",
  "credit_note",
  "debit_note",
  "inventory_item"
]);
function isSafeMediaUrl(urlVal) {
  if (!urlVal) return true;
  if (typeof urlVal !== "string") return false;
  const trimmed = urlVal.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return false;
}
async function handleAdminRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/company") {
    if (method === "GET") {
      requireAuth(ctx);
      const db = getDb();
      const row = db.prepare("SELECT data_json FROM company_settings WHERE id = 1").get();
      sendJson(res, 200, row ? JSON.parse(row.data_json) : null);
      return true;
    }
    if (method === "PUT") {
      const admin = requireRole(ctx, ["Administrator"]);
      const body = await readJsonBody(req);
      if (!body || typeof body !== "object" || !String(body.name || "").trim()) {
        throw new HttpError(400, "Valid company profile with company name is required.");
      }
      if (body.branding && typeof body.branding === "object") {
        const b = body.branding;
        if (!isSafeMediaUrl(b.mitsubishiLogoUrl) || !isSafeMediaUrl(b.stampImageUrl) || !isSafeMediaUrl(b.signatureImageUrl)) {
          throw new HttpError(400, "Invalid branding image URL format. Only relative paths, HTTP(S) URLs, or PNG/JPEG/WEBP data URIs are permitted.");
        }
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const db = getDb();
      db.prepare(
        `INSERT INTO company_settings (id, data_json, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
      ).run(JSON.stringify(body), now);
      logAudit(admin, "company_settings_updated", "company_settings", "1", { name: body.name }, ip);
      createImmediateNotification(
        "Administration",
        "info",
        "Company Settings Updated",
        `${admin.username} updated company settings for future documents. Issued documents remain unchanged.`,
        "company_settings",
        "1"
      );
      sendJson(res, 200, body);
      return true;
    }
  }
  if (pathname === "/api/sequences" && method === "GET") {
    requireAuth(ctx);
    const db = getDb();
    const rows = db.prepare("SELECT * FROM document_sequences ORDER BY doc_type ASC").all();
    sendJson(
      res,
      200,
      rows.map((r) => ({
        docType: r.doc_type,
        prefix: r.prefix,
        nextNumber: r.next_number,
        financialYear: r.financial_year,
        padding: r.padding,
        formatPattern: r.format_pattern,
        updatedAt: r.updated_at,
        previewNext: getNextAvailableDocumentNumber(r.doc_type).documentNumber
      }))
    );
    return true;
  }
  const seqNextMatch = pathname.match(/^\/api\/sequences\/([^/]+)\/next$/);
  if (seqNextMatch && method === "GET") {
    requireAuth(ctx);
    const docType = seqNextMatch[1];
    if (!VALID_SEQ_TYPES.has(docType)) {
      throw new HttpError(400, "Invalid sequence document type");
    }
    sendJson(res, 200, getNextAvailableDocumentNumber(docType));
    return true;
  }
  const seqUpdateMatch = pathname.match(/^\/api\/sequences\/([^/]+)$/);
  if (seqUpdateMatch && method === "PUT") {
    const admin = requireRole(ctx, ["Administrator"]);
    const docType = seqUpdateMatch[1];
    if (!VALID_SEQ_TYPES.has(docType)) {
      throw new HttpError(400, "Invalid sequence document type");
    }
    const body = await readJsonBody(req);
    const prefix = String(body.prefix ?? "").trim();
    const financialYear = String(body.financialYear ?? "").trim();
    const padding = Math.min(6, Math.max(1, Number(body.padding) || 3));
    const nextNumber = Math.max(1, Number(body.nextNumber) || 1);
    const formatPattern = String(body.formatPattern || "{PREFIX}{NUM}").trim();
    if (!prefix) {
      throw new HttpError(400, "Prefix is required");
    }
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `UPDATE document_sequences
       SET prefix = ?, financial_year = ?, padding = ?, next_number = ?, format_pattern = ?, updated_at = ?
       WHERE doc_type = ?`
    ).run(prefix, financialYear, padding, nextNumber, formatPattern, now, docType);
    logAudit(admin, "sequence_updated", "document_sequence", docType, { prefix, financialYear, nextNumber }, ip);
    const updated = db.prepare("SELECT * FROM document_sequences WHERE doc_type = ?").get(docType);
    sendJson(res, 200, {
      docType: updated.doc_type,
      prefix: updated.prefix,
      nextNumber: updated.next_number,
      financialYear: updated.financial_year,
      padding: updated.padding,
      formatPattern: updated.format_pattern,
      updatedAt: updated.updated_at,
      previewNext: getNextAvailableDocumentNumber(docType).documentNumber
    });
    return true;
  }
  if (pathname === "/api/users") {
    if (method === "GET") {
      requireRole(ctx, ["Administrator"]);
      const db = getDb();
      const rows = db.prepare("SELECT * FROM users ORDER BY created_at ASC").all();
      sendJson(res, 200, rows.map(mapUserRow));
      return true;
    }
    if (method === "POST") {
      const admin = requireRole(ctx, ["Administrator"]);
      const body = await readJsonBody(req);
      const username = String(body.username || "").trim().toLowerCase();
      const fullName = String(body.fullName || "").trim();
      const email = String(body.email || "").trim();
      const role = String(body.role || "Staff");
      const password = String(body.password || "");
      if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
        throw new HttpError(400, "Username must be at least 3 characters (letters, numbers, ., _, -).");
      }
      if (!fullName) {
        throw new HttpError(400, "Full name is required.");
      }
      if (!VALID_ROLES.has(role)) {
        throw new HttpError(400, "Invalid user role.");
      }
      const strengthErr = validatePasswordStrength(password);
      if (strengthErr) {
        throw new HttpError(400, strengthErr);
      }
      const db = getDb();
      const id = `USR-${crypto6.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const passwordHash = hashPassword(password);
      runInTransaction(() => {
        const dup = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
        if (dup) {
          throw new HttpError(409, `Username "${username}" is already taken.`);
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
      logAudit(admin, "user_created", "user", id, { username, role }, ip);
      const created = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      sendJson(res, 201, mapUserRow(created));
      return true;
    }
  }
  const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch && method === "PUT") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(userMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!existing) {
      throw new HttpError(404, "User not found");
    }
    const body = await readJsonBody(req);
    const fullName = String(body.fullName ?? existing.full_name).trim();
    const email = String(body.email ?? existing.email).trim();
    const role = String(body.role ?? existing.role);
    const isActive = body.isActive !== void 0 ? body.isActive ? 1 : 0 : existing.is_active;
    if (!VALID_ROLES.has(role)) {
      throw new HttpError(400, "Invalid role");
    }
    if (id === admin.id && (!isActive || role !== "Administrator")) {
      throw new HttpError(400, "You cannot deactivate or demote your own Administrator account.");
    }
    if (existing.role === "Administrator" && (!isActive || role !== "Administrator")) {
      const otherAdmins = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'Administrator' AND is_active = 1 AND id != ?").get(id);
      if (otherAdmins.cnt === 0) {
        throw new HttpError(400, "At least one active Administrator must remain.");
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `UPDATE users SET full_name = ?, email = ?, role = ?, is_active = ?, locked_until = NULL, failed_attempts = 0, updated_at = ?
       WHERE id = ?`
    ).run(fullName, email, role, isActive, now, id);
    if (!isActive) {
      revokeAllUserSessions(id);
    }
    logAudit(admin, "user_updated", "user", id, { fullName, role, isActive: Boolean(isActive) }, ip);
    const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    sendJson(res, 200, mapUserRow(updated));
    return true;
  }
  const userResetMatch = pathname.match(/^\/api\/users\/([^/]+)\/reset-password$/);
  if (userResetMatch && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(userResetMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!existing) {
      throw new HttpError(404, "User not found");
    }
    const body = await readJsonBody(req);
    const newPassword = String(body.newPassword || "");
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }
    db.prepare(
      `UPDATE users SET password_hash = ?, must_reset_password = 1, failed_attempts = 0, locked_until = NULL, updated_at = ?
       WHERE id = ?`
    ).run(hashPassword(newPassword), (/* @__PURE__ */ new Date()).toISOString(), id);
    revokeAllUserSessions(id);
    logAudit(admin, "user_password_reset", "user", id, { targetUsername: existing.username }, ip);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/audit-logs" && method === "GET") {
    requireRole(ctx, ["Administrator"]);
    const db = getDb();
    const limit = Math.min(500, Math.max(10, Number(url.searchParams.get("limit")) || 150));
    const search = (url.searchParams.get("search") || "").trim().toLowerCase();
    const rows = db.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?").all(limit);
    let logs = rows.map((r) => ({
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
      createdAt: r.created_at
    }));
    if (search) {
      logs = logs.filter(
        (l) => l.actorUsername.toLowerCase().includes(search) || l.action.toLowerCase().includes(search) || l.entityType.toLowerCase().includes(search) || String(l.entityId || "").toLowerCase().includes(search)
      );
    }
    sendJson(res, 200, logs);
    return true;
  }
  if (pathname === "/api/backups/settings") {
    if (method === "GET") {
      requireRole(ctx, ["Administrator"]);
      const db = getDb();
      const row = db.prepare("SELECT * FROM backup_settings WHERE id = 1").get();
      sendJson(res, 200, {
        autoDailyEnabled: Boolean(row?.auto_daily_enabled ?? 1),
        retentionDays: row?.retention_days ?? 14,
        lastAutoBackupAt: row?.last_auto_backup_at ?? null,
        emailNotifications: (() => {
          try {
            return JSON.parse(row?.email_notifications_json || "{}");
          } catch {
            return { enabled: false };
          }
        })()
      });
      return true;
    }
    if (method === "PUT") {
      const admin = requireRole(ctx, ["Administrator"]);
      const body = await readJsonBody(req);
      const autoDaily = body.autoDailyEnabled ? 1 : 0;
      const retentionDays = Math.min(365, Math.max(1, Number(body.retentionDays) || 14));
      const emailJson = JSON.stringify(body.emailNotifications || { enabled: false });
      const db = getDb();
      db.prepare(
        `UPDATE backup_settings SET auto_daily_enabled = ?, retention_days = ?, email_notifications_json = ? WHERE id = 1`
      ).run(autoDaily, retentionDays, emailJson);
      logAudit(admin, "backup_settings_updated", "backup_settings", "1", { autoDaily, retentionDays }, ip);
      sendJson(res, 200, { ok: true });
      return true;
    }
  }
  if (pathname === "/api/backups") {
    if (method === "GET") {
      requireRole(ctx, ["Administrator"]);
      const db = getDb();
      const rows = db.prepare("SELECT * FROM backup_history ORDER BY created_at DESC").all();
      sendJson(
        res,
        200,
        rows.map((r) => ({
          id: r.id,
          filename: r.filename,
          backupType: r.backup_type,
          sizeBytes: r.size_bytes,
          checksum: r.checksum,
          integrityStatus: r.integrity_status,
          fileExists: Boolean(r.file_path && fs5.existsSync(r.file_path)),
          createdBy: r.created_by,
          createdAt: r.created_at
        }))
      );
      return true;
    }
    if (method === "POST") {
      const admin = requireRole(ctx, ["Administrator"]);
      const created = await createDatabaseBackup("manual", admin.username);
      logAudit(admin, "backup_created", "database", created.id, { filename: created.filename }, ip);
      sendJson(res, 201, {
        id: created.id,
        filename: created.filename,
        backupType: created.backup_type,
        sizeBytes: created.size_bytes,
        checksum: created.checksum,
        integrityStatus: created.integrity_status,
        fileExists: true,
        createdBy: created.created_by,
        createdAt: created.created_at
      });
      return true;
    }
  }
  const backupDownloadMatch = pathname.match(/^\/api\/backups\/([^/]+)\/download$/);
  if (backupDownloadMatch && method === "GET") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(backupDownloadMatch[1]);
    const db = getDb();
    const row = db.prepare("SELECT * FROM backup_history WHERE id = ?").get(id);
    if (!row || !row.file_path || !fs5.existsSync(row.file_path)) {
      throw new HttpError(404, "Backup file not found on disk.");
    }
    logAudit(admin, "backup_downloaded", "database", id, { filename: row.filename }, ip);
    const stat = fs5.statSync(row.file_path);
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${row.filename}"`,
      "Content-Length": stat.size,
      "Cache-Control": "no-store"
    });
    fs5.createReadStream(row.file_path).pipe(res);
    return true;
  }
  const backupRestoreMatch = pathname.match(/^\/api\/backups\/([^/]+)\/restore$/);
  if (backupRestoreMatch && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(backupRestoreMatch[1]);
    const result = await restoreBackupById(id, admin, ip);
    sendJson(res, 200, result);
    return true;
  }
  if (pathname === "/api/backups/restore-upload" && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const buf = await readRawBody(req);
    const filename = String(url.searchParams.get("filename") || "uploaded-backup.db");
    const result = await restoreFromUploadedBuffer(buf, filename, admin, ip);
    sendJson(res, 200, result);
    return true;
  }
  return false;
}

// server/routes/crmRoutes.ts
import crypto7 from "node:crypto";
function mapCustomerRow(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category || "Commercial",
    billingAddress: row.billing_address || "",
    shippingAddress: row.shipping_address || "",
    gstin: row.gstin || "",
    pan: row.pan || "",
    state: row.state || "Andhra Pradesh",
    stateCode: row.state_code || "37",
    contactPerson: row.contact_person || "",
    designation: row.designation || "",
    phone: row.phone || "",
    email: row.email || "",
    secondaryContact: row.secondary_contact || "",
    city: row.city || "",
    notes: row.notes || "",
    deletedAt: row.deleted_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function getCustomerCrmStats(customerId) {
  const db = getDb();
  const docs = db.prepare(
    `SELECT id, document_type, status, total_amount, updated_at
       FROM documents WHERE customer_id = ? AND deleted_at IS NULL`
  ).all(customerId);
  const quotes = docs.filter((d) => d.document_type === "quotation");
  const invoices = docs.filter((d) => d.document_type === "invoice" && d.status !== "Cancelled" && d.status !== "Rejected");
  const totalInvoiced = round2(invoices.reduce((sum, inv) => sum + (Number(inv.total_amount) || 0), 0));
  const paidRow = db.prepare(
    `SELECT COALESCE(SUM(p.amount), 0) AS total_paid
       FROM payments p
       JOIN documents d ON d.id = p.invoice_id
       WHERE d.customer_id = ? AND d.deleted_at IS NULL AND d.status NOT IN ('Cancelled', 'Rejected')`
  ).get(customerId);
  const adjRow = db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN a.note_type = 'credit_note' THEN -a.total_amount ELSE a.total_amount END), 0) AS net_adj
       FROM adjustment_notes a
       JOIN documents d ON d.id = a.invoice_id
       WHERE d.customer_id = ? AND d.deleted_at IS NULL AND a.status != 'Cancelled'`
  ).get(customerId);
  const netInvoiced = Math.max(0, round2(totalInvoiced + (Number(adjRow.net_adj) || 0)));
  const totalPaid = round2(Number(paidRow.total_paid) || 0);
  const outstandingBalance = Math.max(0, round2(netInvoiced - totalPaid));
  const amcRow = db.prepare("SELECT COUNT(*) as cnt FROM amc_contracts WHERE customer_id = ? AND status IN ('Active', 'Pending Renewal')").get(customerId);
  const ticketRow = db.prepare("SELECT COUNT(*) as cnt FROM service_tickets WHERE customer_id = ? AND status NOT IN ('Resolved', 'Closed')").get(customerId);
  const latestDates = [
    ...docs.map((d) => d.updated_at)
  ].filter(Boolean);
  latestDates.sort((a, b) => a > b ? -1 : 1);
  return {
    totalQuotations: quotes.length,
    approvedQuotations: quotes.filter((q) => q.status === "Approved" || q.status === "Completed").length,
    totalInvoiced: netInvoiced,
    totalPaid,
    outstandingBalance,
    activeAmcs: amcRow.cnt,
    openTickets: ticketRow.cnt,
    lastInteraction: latestDates[0] || null
  };
}
async function handleCrmRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/customers/export" && method === "GET") {
    const user = requireAuth(ctx);
    const db = getDb();
    const rows = db.prepare("SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE ASC").all();
    const customers = rows.map(mapCustomerRow);
    const headers = [
      "id",
      "name",
      "category",
      "gstin",
      "pan",
      "contactPerson",
      "designation",
      "phone",
      "email",
      "secondaryContact",
      "city",
      "state",
      "stateCode",
      "billingAddress",
      "shippingAddress",
      "notes"
    ];
    const escapeCsv = (val) => {
      const str = String(val ?? "");
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(","),
      ...customers.map((c) => headers.map((h) => escapeCsv(c[h])).join(","))
    ];
    logAudit(user, "customers_exported", "customer", null, { count: customers.length }, ip);
    res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="craft-comfort-customers.csv"',
      "Cache-Control": "no-store"
    });
    res.end(lines.join("\r\n"));
    return true;
  }
  if (pathname === "/api/customers/import" && method === "POST") {
    const user = requireRole(ctx, ["Administrator", "Manager"]);
    const body = await readJsonBody(req);
    const records = Array.isArray(body.customers) ? body.customers : [];
    if (records.length === 0) {
      throw new HttpError(400, "No customer records provided for import.");
    }
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let importedCount = 0;
    runInTransaction(() => {
      const insertStmt = db.prepare(
        `INSERT INTO customers (
          id, name, category, billing_address, shipping_address, gstin, pan, state, state_code,
          contact_person, designation, phone, email, secondary_contact, city, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const rec of records) {
        const name = String(rec.name || "").trim();
        if (!name) continue;
        const id = `CUST-${crypto7.randomUUID().slice(0, 8).toUpperCase()}`;
        const billing = String(rec.billingAddress || "").trim();
        const shipping = String(rec.shippingAddress || billing).trim();
        insertStmt.run(
          id,
          name,
          String(rec.category || "Commercial").trim(),
          billing,
          shipping,
          String(rec.gstin || "").trim().toUpperCase(),
          String(rec.pan || "").trim().toUpperCase(),
          String(rec.state || "Andhra Pradesh").trim(),
          String(rec.stateCode || "37").trim(),
          String(rec.contactPerson || "").trim(),
          String(rec.designation || "").trim(),
          String(rec.phone || "").trim(),
          String(rec.email || "").trim(),
          String(rec.secondaryContact || "").trim(),
          String(rec.city || "").trim(),
          String(rec.notes || "").trim(),
          now,
          now
        );
        importedCount++;
      }
    });
    logAudit(user, "customers_imported", "customer", null, { importedCount }, ip);
    sendJson(res, 201, { importedCount });
    return true;
  }
  if (pathname === "/api/customers") {
    if (method === "GET") {
      const user = requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const category = (url.searchParams.get("category") || "all").trim();
      const includeDeleted = url.searchParams.get("includeDeleted") === "true" && user.role === "Administrator";
      const db = getDb();
      const sql = includeDeleted ? "SELECT * FROM customers ORDER BY name COLLATE NOCASE ASC" : "SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE ASC";
      const rows = db.prepare(sql).all();
      let customers = rows.map((r) => {
        const c = mapCustomerRow(r);
        return {
          ...c,
          crm: getCustomerCrmStats(c.id)
        };
      });
      if (category !== "all") {
        customers = customers.filter((c) => c.category === category);
      }
      if (search) {
        customers = customers.filter(
          (c) => c.name.toLowerCase().includes(search) || c.gstin.toLowerCase().includes(search) || c.pan.toLowerCase().includes(search) || c.phone.toLowerCase().includes(search) || c.city.toLowerCase().includes(search) || c.contactPerson.toLowerCase().includes(search)
        );
      }
      sendJson(res, 200, customers);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const name = String(body.name || "").trim();
      if (!name) {
        throw new HttpError(400, "Customer name is required");
      }
      const id = `CUST-${crypto7.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const billing = String(body.billingAddress || "").trim();
      const shipping = String(body.shippingAddress || billing).trim();
      const db = getDb();
      db.prepare(
        `INSERT INTO customers (
          id, name, category, billing_address, shipping_address, gstin, pan, state, state_code,
          contact_person, designation, phone, email, secondary_contact, city, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        name,
        String(body.category || "Commercial").trim(),
        billing,
        shipping,
        String(body.gstin || "").trim().toUpperCase(),
        String(body.pan || "").trim().toUpperCase(),
        String(body.state || "Andhra Pradesh").trim(),
        String(body.stateCode || "37").trim(),
        String(body.contactPerson || "").trim(),
        String(body.designation || "").trim(),
        String(body.phone || "").trim(),
        String(body.email || "").trim(),
        String(body.secondaryContact || "").trim(),
        String(body.city || "").trim(),
        String(body.notes || "").trim(),
        now,
        now
      );
      logAudit(user, "customer_created", "customer", id, { name }, ip);
      const created = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
      sendJson(res, 201, { ...mapCustomerRow(created), crm: getCustomerCrmStats(id) });
      return true;
    }
  }
  const restoreMatch = pathname.match(/^\/api\/customers\/([^/]+)\/restore$/);
  if (restoreMatch && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(restoreMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "Customer not found");
    db.prepare("UPDATE customers SET deleted_at = NULL, updated_at = ? WHERE id = ?").run(
      (/* @__PURE__ */ new Date()).toISOString(),
      id
    );
    logAudit(admin, "customer_restored", "customer", id, { name: existing.name }, ip);
    const updated = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
    sendJson(res, 200, mapCustomerRow(updated));
    return true;
  }
  const custMatch = pathname.match(/^\/api\/customers\/([^/]+)$/);
  if (custMatch) {
    const id = decodeURIComponent(custMatch[1]);
    const db = getDb();
    if (method === "GET") {
      const user = requireAuth(ctx);
      const row = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
      if (!row || row.deleted_at && user.role !== "Administrator") {
        throw new HttpError(404, "Customer not found");
      }
      const docs = db.prepare("SELECT * FROM documents WHERE customer_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC").all(id).map((r) => ({
        id: r.id,
        documentNumber: r.document_number,
        documentType: r.document_type,
        customerId: r.customer_id,
        customerName: r.customer_name,
        documentDate: r.document_date,
        validUntil: r.valid_until,
        totalAmount: Number(r.total_amount) || 0,
        gstAmount: Number(r.gst_amount) || 0,
        status: r.status,
        revisionNumber: r.revision_number || 1,
        data: (() => {
          try {
            return JSON.parse(r.data_json || "{}");
          } catch {
            return {};
          }
        })(),
        createdAt: r.created_at,
        updatedAt: r.updated_at
      }));
      const payments = db.prepare("SELECT * FROM payments WHERE customer_id = ? ORDER BY payment_date DESC").all(id).map((p) => ({
        id: p.id,
        invoiceId: p.invoice_id,
        customerId: p.customer_id,
        paymentDate: p.payment_date,
        amount: Number(p.amount) || 0,
        paymentMethod: p.payment_method,
        referenceNumber: p.reference_number,
        notes: p.notes,
        createdAt: p.created_at
      }));
      const contracts = db.prepare("SELECT * FROM amc_contracts WHERE customer_id = ? ORDER BY expiry_date DESC").all(id);
      const tickets = db.prepare("SELECT * FROM service_tickets WHERE customer_id = ? ORDER BY created_at DESC").all(id);
      const crmStats = getCustomerCrmStats(id);
      sendJson(res, 200, {
        customer: { ...mapCustomerRow(row), crm: crmStats },
        crm: crmStats,
        documents: docs,
        payments,
        amcContracts: contracts,
        contracts,
        serviceTickets: tickets,
        tickets
      });
      return true;
    }
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL").get(id);
      if (!existing) throw new HttpError(404, "Customer not found");
      const body = await readJsonBody(req);
      const name = String(body.name || "").trim();
      if (!name) throw new HttpError(400, "Customer name is required");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare(
        `UPDATE customers SET
          name = ?, category = ?, billing_address = ?, shipping_address = ?, gstin = ?, pan = ?,
          state = ?, state_code = ?, contact_person = ?, designation = ?, phone = ?, email = ?,
          secondary_contact = ?, city = ?, notes = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        name,
        String(body.category || "Commercial").trim(),
        String(body.billingAddress || "").trim(),
        String(body.shippingAddress || "").trim(),
        String(body.gstin || "").trim().toUpperCase(),
        String(body.pan || "").trim().toUpperCase(),
        String(body.state || "Andhra Pradesh").trim(),
        String(body.stateCode || "37").trim(),
        String(body.contactPerson || "").trim(),
        String(body.designation || "").trim(),
        String(body.phone || "").trim(),
        String(body.email || "").trim(),
        String(body.secondaryContact || "").trim(),
        String(body.city || "").trim(),
        String(body.notes || "").trim(),
        now,
        id
      );
      logAudit(user, "customer_updated", "customer", id, { name }, ip);
      const updated = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
      sendJson(res, 200, { ...mapCustomerRow(updated), crm: getCustomerCrmStats(id) });
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Customer not found");
      db.prepare("UPDATE customers SET deleted_at = ?, updated_at = ? WHERE id = ?").run(
        (/* @__PURE__ */ new Date()).toISOString(),
        (/* @__PURE__ */ new Date()).toISOString(),
        id
      );
      logAudit(admin, "customer_deleted", "customer", id, { name: existing.name }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  return false;
}

// server/routes/documentRoutes.ts
import crypto8 from "node:crypto";
var VALID_DOC_TYPES = /* @__PURE__ */ new Set(["quotation", "invoice", "amc"]);
var VALID_STATUSES = /* @__PURE__ */ new Set(["Draft", "Sent", "Approved", "Rejected", "Cancelled", "Completed"]);
var PRIVILEGED_STATUSES = /* @__PURE__ */ new Set(["Approved", "Rejected", "Cancelled"]);
var ISSUED_STATUSES = /* @__PURE__ */ new Set(["Sent", "Approved", "Completed"]);
function computeInvoicePaymentSummary(row) {
  if (row.document_type !== "invoice") return void 0;
  const db = getDb();
  const paidRow = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE invoice_id = ?").get(row.id);
  const adjRow = db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN note_type = 'credit_note' THEN -total_amount ELSE total_amount END), 0) AS net_adj
       FROM adjustment_notes WHERE invoice_id = ? AND status != 'Cancelled'`
  ).get(row.id);
  const grossAmount = round2(Number(row.total_amount) || 0);
  const netAdjustments = round2(Number(adjRow.net_adj) || 0);
  const netTotal = Math.max(0, round2(grossAmount + netAdjustments));
  const amountReceived = round2(Number(paidRow.total_paid) || 0);
  const outstandingBalance = Math.max(0, round2(netTotal - amountReceived));
  let paymentStatus = "Unpaid";
  if (row.status === "Cancelled" || row.status === "Rejected") {
    paymentStatus = "Cancelled";
  } else if (outstandingBalance <= 0.01 && netTotal > 0) {
    paymentStatus = "Paid";
  } else if (amountReceived > 0 && outstandingBalance > 0.01) {
    paymentStatus = "Partially Paid";
  } else if (row.due_date) {
    const due = parseFlexibleDate(row.due_date);
    const today = /* @__PURE__ */ new Date();
    const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (due && due < todayMidnight && outstandingBalance > 0.01) {
      paymentStatus = "Overdue";
    }
  }
  return {
    invoiceAmount: grossAmount,
    netAdjustments,
    netInvoiceTotal: netTotal,
    amountReceived,
    outstandingBalance,
    paymentStatus
  };
}
function safeParseJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function mapDocumentRow(row) {
  const parsedData = safeParseJson(row.data_json, {});
  const parsedGst = safeParseJson(row.gst_details_json, {});
  const companySnapshot = row.company_snapshot_json ? safeParseJson(row.company_snapshot_json, null) : null;
  return {
    id: row.id,
    documentNumber: row.document_number,
    documentType: row.document_type,
    customerId: row.customer_id,
    customerName: row.customer_name,
    documentDate: row.document_date,
    validUntil: row.valid_until,
    dueDate: row.due_date || null,
    totalAmount: round2(Number(row.total_amount) || 0),
    gstAmount: round2(Number(row.gst_amount) || 0),
    discountAmount: round2(Number(row.discount_amount) || 0),
    additionalCharges: round2(Number(row.additional_charges) || 0),
    roundOff: round2(Number(row.round_off) || 0),
    gstDetails: parsedGst,
    status: row.status,
    revisionNumber: Number(row.revision_number) || 1,
    parentDocumentId: row.parent_document_id || null,
    convertedToId: row.converted_to_id || null,
    companySnapshot,
    paymentSummary: computeInvoicePaymentSummary(row),
    data: parsedData,
    createdBy: row.created_by || null,
    deletedAt: row.deleted_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function getCurrentCompanySnapshotJson() {
  const db = getDb();
  const row = db.prepare("SELECT data_json FROM company_settings WHERE id = 1").get();
  return row?.data_json || "{}";
}
function recordDocHistory(documentId, action, previousStatus, newStatus, note) {
  const db = getDb();
  db.prepare(
    `INSERT INTO document_history (document_id, action, previous_status, new_status, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(documentId, action, previousStatus, newStatus, note, (/* @__PURE__ */ new Date()).toISOString());
}
async function handleDocumentRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/documents") {
    if (method === "GET") {
      const user = requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const docType = url.searchParams.get("documentType") || "all";
      const status = url.searchParams.get("status") || "all";
      const customerId = url.searchParams.get("customerId") || "";
      const dateFrom = url.searchParams.get("dateFrom") || "";
      const dateTo = url.searchParams.get("dateTo") || "";
      const includeDeleted = url.searchParams.get("includeDeleted") === "true" && user.role === "Administrator";
      const db = getDb();
      const sql = includeDeleted ? "SELECT * FROM documents ORDER BY updated_at DESC" : "SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC";
      const rows = db.prepare(sql).all();
      let docs = rows.map(mapDocumentRow);
      if (docType !== "all" && VALID_DOC_TYPES.has(docType)) {
        docs = docs.filter((d) => d.documentType === docType);
      }
      if (status !== "all" && VALID_STATUSES.has(status)) {
        docs = docs.filter((d) => d.status === status);
      }
      if (customerId) {
        docs = docs.filter((d) => d.customerId === customerId);
      }
      if (search) {
        docs = docs.filter(
          (d) => d.documentNumber.toLowerCase().includes(search) || d.customerName.toLowerCase().includes(search) || JSON.stringify(d.data).toLowerCase().includes(search)
        );
      }
      if (dateFrom || dateTo) {
        const fromDt = parseFlexibleDate(dateFrom);
        const toDt = parseFlexibleDate(dateTo);
        if (toDt) toDt.setHours(23, 59, 59, 999);
        docs = docs.filter((d) => {
          const docDt = parseFlexibleDate(d.documentDate) || new Date(d.createdAt);
          if (fromDt && docDt < fromDt) return false;
          if (toDt && docDt > toDt) return false;
          return true;
        });
      }
      sendJson(res, 200, docs);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const documentType = String(body.documentType || "");
      const documentNumber = String(body.documentNumber || "").trim();
      const status = String(body.status || "Draft");
      if (!VALID_DOC_TYPES.has(documentType)) {
        throw new HttpError(400, "Invalid documentType");
      }
      if (!documentNumber) {
        throw new HttpError(400, "Document number is required");
      }
      if (!VALID_STATUSES.has(status)) {
        throw new HttpError(400, "Invalid document status");
      }
      if (PRIVILEGED_STATUSES.has(status) && user.role === "Staff") {
        throw new HttpError(403, `Forbidden: Staff cannot directly set status to ${status}`);
      }
      const db = getDb();
      const customerId = body.customerId ? String(body.customerId) : null;
      const id = `DOC-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const snapshotJson = ISSUED_STATUSES.has(status) ? getCurrentCompanySnapshotJson() : null;
      runInTransaction(() => {
        const duplicate = db.prepare("SELECT id FROM documents WHERE document_type = ? AND document_number = ?").get(documentType, documentNumber);
        if (duplicate) {
          throw new HttpError(
            409,
            `Document number "${documentNumber}" already exists for ${documentType}. Please use a unique number.`
          );
        }
        if (customerId) {
          const custExists = db.prepare("SELECT id FROM customers WHERE id = ?").get(customerId);
          if (!custExists) {
            throw new HttpError(400, "Referenced customerId does not exist");
          }
        }
        db.prepare(
          `INSERT INTO documents (
            id, document_number, document_type, customer_id, customer_name,
            document_date, valid_until, due_date, total_amount, gst_amount,
            discount_amount, additional_charges, round_off, gst_details_json,
            status, revision_number, company_snapshot_json, data_json, created_by,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
        ).run(
          id,
          documentNumber,
          documentType,
          customerId,
          String(body.customerName || "").trim(),
          String(body.documentDate || "").trim(),
          body.validUntil ? String(body.validUntil).trim() : null,
          body.dueDate ? String(body.dueDate).trim() : null,
          round2(Number(body.totalAmount) || 0),
          round2(Number(body.gstAmount) || 0),
          round2(Number(body.discountAmount) || 0),
          round2(Number(body.additionalCharges) || 0),
          round2(Number(body.roundOff) || 0),
          JSON.stringify(body.gstDetails || {}),
          status,
          snapshotJson,
          JSON.stringify(body.data || {}),
          user.username,
          now,
          now
        );
        db.prepare(
          `INSERT INTO document_revisions (document_id, revision_number, total_amount, data_json, change_summary, created_by, created_at)
           VALUES (?, 1, ?, ?, ?, ?, ?)`
        ).run(
          id,
          round2(Number(body.totalAmount) || 0),
          JSON.stringify(body.data || {}),
          "Initial version",
          user.username,
          now
        );
        bumpSequencePast(documentType, documentNumber);
        recordDocHistory(id, "created", null, status, `Created ${documentType} ${documentNumber} by ${user.username}`);
      });
      logAudit(user, "document_created", documentType, id, { documentNumber, status }, ip);
      const created = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
      sendJson(res, 201, mapDocumentRow(created));
      return true;
    }
  }
  const convertMatch = pathname.match(/^\/api\/documents\/([^/]+)\/convert-to-invoice$/);
  if (convertMatch && method === "POST") {
    const user = requireRole(ctx, ["Administrator", "Manager"]);
    const quoteId = decodeURIComponent(convertMatch[1]);
    const db = getDb();
    const quoteRow = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(quoteId);
    if (!quoteRow) throw new HttpError(404, "Quotation not found");
    if (quoteRow.document_type !== "quotation") {
      throw new HttpError(400, "Only quotations can be converted into a Tax Invoice.");
    }
    const qData = JSON.parse(quoteRow.data_json || "{}");
    const newInvoiceId = `DOC-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const todayFormatted = (/* @__PURE__ */ new Date()).toLocaleDateString("en-GB").replace(/\//g, "-");
    const cust = quoteRow.customer_id ? db.prepare("SELECT * FROM customers WHERE id = ?").get(quoteRow.customer_id) : null;
    const companyJson = getCurrentCompanySnapshotJson();
    const companyObj = JSON.parse(companyJson);
    const companyStateCode = String(companyObj.stateCode || "37").trim();
    const custStateCode = String(cust?.state_code || qData.customer?.stateCode || "37").trim();
    const isInterState = Boolean(custStateCode && companyStateCode && custStateCode !== companyStateCode);
    let createdInvoiceRow;
    runInTransaction(() => {
      const freshQuote = db.prepare("SELECT converted_to_id FROM documents WHERE id = ? AND deleted_at IS NULL").get(quoteId);
      if (!freshQuote) {
        throw new HttpError(404, "Quotation not found");
      }
      if (freshQuote.converted_to_id) {
        const existingInv = db.prepare("SELECT id, document_number, status FROM documents WHERE id = ? AND deleted_at IS NULL AND status != 'Cancelled'").get(freshQuote.converted_to_id);
        if (existingInv) {
          throw new HttpError(
            409,
            `Quotation is already converted to Tax Invoice "${existingInv.document_number}".`
          );
        }
      }
      const { documentNumber } = getNextAvailableDocumentNumber("invoice");
      const eqItems = Array.isArray(qData.equipmentItems) ? qData.equipmentItems : [];
      const rawRate = qData.gstInclusiveRate;
      const gstRate = rawRate !== void 0 && rawRate !== null && rawRate !== "" && Number.isFinite(Number(rawRate)) ? Math.max(0, Number(rawRate)) : 18;
      const invoiceItems = eqItems.map((item, idx) => {
        const qty = item.quantity !== void 0 && item.quantity !== null && String(item.quantity) !== "" ? Math.max(0, Number(item.quantity) || 0) : 1;
        const hasSpl = item.specialPrice !== void 0 && item.specialPrice !== null && String(item.specialPrice) !== "";
        const inclusiveUnit = hasSpl ? Number(item.specialPrice) || 0 : Number(item.price) || 0;
        const baseRate = round2(inclusiveUnit / (1 + gstRate / 100));
        return {
          id: `item-conv-${idx + 1}-${Date.now()}`,
          sNo: idx + 1,
          description: item.description || "HVAC Equipment",
          hsn: "84151010",
          gstRate,
          uom: "Nos",
          quantity: qty,
          rate: baseRate,
          amount: round2(qty * baseRate)
        };
      });
      const subtotal = round2(invoiceItems.reduce((sum, i) => sum + i.amount, 0));
      let cgstAmount = 0;
      let sgstAmount = 0;
      let igstAmount = 0;
      for (const i of invoiceItems) {
        if (isInterState) {
          igstAmount = round2(igstAmount + round2(i.amount * i.gstRate / 100));
        } else {
          cgstAmount = round2(cgstAmount + round2(i.amount * (i.gstRate / 2) / 100));
          sgstAmount = round2(sgstAmount + round2(i.amount * (i.gstRate / 2) / 100));
        }
      }
      const gstTotal = round2(cgstAmount + sgstAmount + igstAmount);
      const discountAmount = round2(Number(quoteRow.discount_amount) || 0);
      const additionalCharges = round2(Number(quoteRow.additional_charges) || 0);
      const rawTotal = Math.max(0, round2(subtotal - discountAmount + additionalCharges + gstTotal));
      const quoteTotal = round2(Number(quoteRow.total_amount) || rawTotal);
      const diff = round2(quoteTotal - rawTotal);
      const autoRoundOff = Math.abs(diff) > 0 && Math.abs(diff) <= 1 ? diff : 0;
      const grandTotal = Math.max(0, round2(rawTotal + autoRoundOff));
      const invoiceData = {
        id: newInvoiceId,
        invoiceNumber: documentNumber,
        date: todayFormatted,
        dueDate: "",
        poReference: `Converted from ${quoteRow.document_number}`,
        isInterState,
        customerId: quoteRow.customer_id || void 0,
        parentQuotationId: quoteRow.id,
        billedTo: {
          name: cust?.name || qData.customer?.name || quoteRow.customer_name,
          address: cust?.billing_address || qData.customer?.address || "",
          phone: cust?.phone || qData.customer?.phone || "",
          city: cust?.city || qData.customer?.city || "",
          state: cust?.state || qData.customer?.state || "Andhra Pradesh",
          stateCode: custStateCode,
          gstin: cust?.gstin || qData.customer?.gstin || ""
        },
        shippedTo: {
          name: cust?.name || qData.customer?.name || quoteRow.customer_name,
          address: cust?.shipping_address || cust?.billing_address || qData.customer?.address || "",
          phone: cust?.phone || qData.customer?.phone || "",
          city: cust?.city || qData.customer?.city || "",
          state: cust?.state || qData.customer?.state || "Andhra Pradesh",
          stateCode: custStateCode,
          gstin: cust?.gstin || qData.customer?.gstin || ""
        },
        items: invoiceItems,
        discountAmount,
        additionalCharges,
        roundOff: autoRoundOff,
        authorizedSignatoryText: `for ${companyObj.name || "CRAFTCOMFORT"}`
      };
      db.prepare(
        `INSERT INTO documents (
          id, document_number, document_type, customer_id, customer_name,
          document_date, total_amount, gst_amount, discount_amount, additional_charges,
          round_off, gst_details_json, status, revision_number, parent_document_id,
          data_json, created_by, created_at, updated_at
        ) VALUES (?, ?, 'invoice', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', 1, ?, ?, ?, ?, ?)`
      ).run(
        newInvoiceId,
        documentNumber,
        quoteRow.customer_id,
        quoteRow.customer_name,
        todayFormatted,
        grandTotal,
        gstTotal,
        discountAmount,
        additionalCharges,
        autoRoundOff,
        JSON.stringify({ isInterState, subtotal, cgstAmount, sgstAmount, igstAmount, totalGst: gstTotal }),
        quoteRow.id,
        JSON.stringify(invoiceData),
        user.username,
        now,
        now
      );
      db.prepare(
        `UPDATE documents SET converted_to_id = ?, status = 'Completed', updated_at = ? WHERE id = ?`
      ).run(newInvoiceId, now, quoteRow.id);
      bumpSequencePast("invoice", documentNumber);
      recordDocHistory(
        quoteRow.id,
        "converted_to_invoice",
        quoteRow.status,
        "Completed",
        `Converted to Tax Invoice ${documentNumber}`
      );
      recordDocHistory(
        newInvoiceId,
        "created_from_quotation",
        null,
        "Draft",
        `Created from Quotation ${quoteRow.document_number}`
      );
      createdInvoiceRow = db.prepare("SELECT * FROM documents WHERE id = ?").get(newInvoiceId);
    });
    logAudit(
      user,
      "quotation_converted_to_invoice",
      "quotation",
      quoteRow.id,
      { quotationNumber: quoteRow.document_number, invoiceId: newInvoiceId },
      ip
    );
    sendJson(res, 201, mapDocumentRow(createdInvoiceRow));
    return true;
  }
  const reviseMatch = pathname.match(/^\/api\/documents\/([^/]+)\/revise$/);
  if (reviseMatch && method === "POST") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(reviseMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    if (PRIVILEGED_STATUSES.has(existing.status) && user.role === "Staff") {
      throw new HttpError(403, `Forbidden: Staff cannot revise a document with status ${existing.status}`);
    }
    const body = await readJsonBody(req);
    const nextRev = (Number(existing.revision_number) || 1) + 1;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    runInTransaction(() => {
      const updatedData = body.data ?? JSON.parse(existing.data_json || "{}");
      updatedData.revisionNumber = nextRev;
      const totalAmount = body.totalAmount !== void 0 ? round2(Number(body.totalAmount) || 0) : existing.total_amount;
      db.prepare(
        `UPDATE documents SET
          revision_number = ?, total_amount = ?, gst_amount = ?,
          discount_amount = ?, additional_charges = ?, round_off = ?,
          valid_until = ?, data_json = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextRev,
        totalAmount,
        body.gstAmount !== void 0 ? round2(Number(body.gstAmount) || 0) : existing.gst_amount,
        body.discountAmount !== void 0 ? round2(Number(body.discountAmount) || 0) : existing.discount_amount,
        body.additionalCharges !== void 0 ? round2(Number(body.additionalCharges) || 0) : existing.additional_charges,
        body.roundOff !== void 0 ? round2(Number(body.roundOff) || 0) : existing.round_off,
        body.validUntil !== void 0 ? body.validUntil : existing.valid_until,
        JSON.stringify(updatedData),
        now,
        id
      );
      db.prepare(
        `INSERT INTO document_revisions (document_id, revision_number, total_amount, data_json, change_summary, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        nextRev,
        totalAmount,
        JSON.stringify(updatedData),
        String(body.changeSummary || `Revision #${nextRev}`),
        user.username,
        now
      );
      recordDocHistory(
        id,
        "revision_created",
        existing.status,
        existing.status,
        `Saved Revision #${nextRev}: ${String(body.changeSummary || "Updated commercial terms")}`
      );
    });
    logAudit(user, "document_revised", existing.document_type, id, { revisionNumber: nextRev }, ip);
    const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    sendJson(res, 200, mapDocumentRow(updated));
    return true;
  }
  const docRestoreMatch = pathname.match(/^\/api\/documents\/([^/]+)\/restore$/);
  if (docRestoreMatch && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(docRestoreMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    db.prepare("UPDATE documents SET deleted_at = NULL, updated_at = ? WHERE id = ?").run(
      (/* @__PURE__ */ new Date()).toISOString(),
      id
    );
    recordDocHistory(id, "restored", existing.status, existing.status, `Restored by ${admin.username}`);
    logAudit(admin, "document_restored", existing.document_type, id, { documentNumber: existing.document_number }, ip);
    const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    sendJson(res, 200, mapDocumentRow(updated));
    return true;
  }
  const docMatch = pathname.match(/^\/api\/documents\/([^/]+)$/);
  if (docMatch) {
    const id = decodeURIComponent(docMatch[1]);
    const db = getDb();
    if (method === "GET") {
      const user = requireAuth(ctx);
      const row = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
      if (!row || row.deleted_at && user.role !== "Administrator") {
        throw new HttpError(404, "Document not found");
      }
      const history = db.prepare("SELECT * FROM document_history WHERE document_id = ? ORDER BY id DESC").all(id).map((h) => ({
        id: h.id,
        documentId: h.document_id,
        action: h.action,
        previousStatus: h.previous_status,
        newStatus: h.new_status,
        note: h.note,
        createdAt: h.created_at
      }));
      const revisions = db.prepare("SELECT * FROM document_revisions WHERE document_id = ? ORDER BY revision_number DESC").all(id).map((r) => ({
        id: r.id,
        documentId: r.document_id,
        revisionNumber: r.revision_number,
        totalAmount: round2(Number(r.total_amount) || 0),
        data: safeParseJson(r.data_json, {}),
        changeSummary: r.change_summary,
        createdBy: r.created_by,
        createdAt: r.created_at
      }));
      sendJson(res, 200, { document: mapDocumentRow(row), history, revisions });
      return true;
    }
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
      if (!existing) throw new HttpError(404, "Document not found");
      const body = await readJsonBody(req);
      const documentNumber = String(body.documentNumber || existing.document_number).trim();
      const status = String(body.status || existing.status);
      if (!documentNumber) throw new HttpError(400, "Document number is required");
      if (!VALID_STATUSES.has(status)) throw new HttpError(400, "Invalid status");
      if ((PRIVILEGED_STATUSES.has(status) || PRIVILEGED_STATUSES.has(existing.status)) && user.role === "Staff") {
        throw new HttpError(403, `Forbidden: Staff cannot modify or set privileged status (${existing.status} -> ${status})`);
      }
      const customerId = body.customerId !== void 0 ? body.customerId ? String(body.customerId) : null : existing.customer_id;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const wasIssuedQuote = existing.document_type === "quotation" && ISSUED_STATUSES.has(existing.status);
      let nextRev = Number(existing.revision_number) || 1;
      if (wasIssuedQuote && body.data !== void 0) {
        nextRev += 1;
      }
      let snapshotJson = existing.company_snapshot_json;
      if (!snapshotJson && ISSUED_STATUSES.has(status)) {
        snapshotJson = getCurrentCompanySnapshotJson();
      }
      runInTransaction(() => {
        const duplicate = db.prepare("SELECT id FROM documents WHERE document_type = ? AND document_number = ? AND id != ?").get(existing.document_type, documentNumber, id);
        if (duplicate) {
          throw new HttpError(
            409,
            `Document number "${documentNumber}" is already assigned to another ${existing.document_type}.`
          );
        }
        const nextTotal = body.totalAmount !== void 0 ? round2(Number(body.totalAmount) || 0) : existing.total_amount;
        const nextData = body.data !== void 0 ? body.data : JSON.parse(existing.data_json || "{}");
        if (wasIssuedQuote && body.data !== void 0) {
          nextData.revisionNumber = nextRev;
        }
        db.prepare(
          `UPDATE documents SET
            document_number = ?, customer_id = ?, customer_name = ?,
            document_date = ?, valid_until = ?, due_date = ?,
            total_amount = ?, gst_amount = ?, discount_amount = ?,
            additional_charges = ?, round_off = ?, gst_details_json = ?,
            status = ?, revision_number = ?, company_snapshot_json = ?,
            data_json = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          documentNumber,
          customerId,
          String(body.customerName ?? existing.customer_name).trim(),
          String(body.documentDate ?? existing.document_date).trim(),
          body.validUntil !== void 0 ? body.validUntil ? String(body.validUntil).trim() : null : existing.valid_until,
          body.dueDate !== void 0 ? body.dueDate ? String(body.dueDate).trim() : null : existing.due_date,
          nextTotal,
          body.gstAmount !== void 0 ? round2(Number(body.gstAmount) || 0) : existing.gst_amount,
          body.discountAmount !== void 0 ? round2(Number(body.discountAmount) || 0) : existing.discount_amount,
          body.additionalCharges !== void 0 ? round2(Number(body.additionalCharges) || 0) : existing.additional_charges,
          body.roundOff !== void 0 ? round2(Number(body.roundOff) || 0) : existing.round_off,
          body.gstDetails !== void 0 ? JSON.stringify(body.gstDetails) : existing.gst_details_json,
          status,
          nextRev,
          snapshotJson,
          JSON.stringify(nextData),
          now,
          id
        );
        if (wasIssuedQuote && body.data !== void 0) {
          db.prepare(
            `INSERT INTO document_revisions (document_id, revision_number, total_amount, data_json, change_summary, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(
            id,
            nextRev,
            nextTotal,
            JSON.stringify(nextData),
            `Auto-saved Revision #${nextRev} on issued quotation update`,
            user.username,
            now
          );
        }
        if (status !== existing.status) {
          recordDocHistory(
            id,
            "status_changed",
            existing.status,
            status,
            `Status updated to ${status} by ${user.username}`
          );
        } else {
          recordDocHistory(
            id,
            "updated",
            existing.status,
            status,
            `Updated ${existing.document_type} ${documentNumber} by ${user.username}`
          );
        }
      });
      logAudit(user, "document_updated", existing.document_type, id, { documentNumber, status }, ip);
      const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
      sendJson(res, 200, mapDocumentRow(updated));
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Document not found");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare("UPDATE documents SET deleted_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
      recordDocHistory(id, "deleted", existing.status, existing.status, `Soft-deleted by ${admin.username}`);
      logAudit(admin, "document_deleted", existing.document_type, id, { documentNumber: existing.document_number }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  const statusMatch = pathname.match(/^\/api\/documents\/([^/]+)\/status$/);
  if (statusMatch && method === "PATCH") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(statusMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    const body = await readJsonBody(req);
    const status = String(body.status || "");
    if (!VALID_STATUSES.has(status)) throw new HttpError(400, "Invalid status value");
    if ((PRIVILEGED_STATUSES.has(status) || PRIVILEGED_STATUSES.has(existing.status)) && user.role === "Staff") {
      throw new HttpError(403, `Forbidden: Staff cannot change status (${existing.status} -> ${status})`);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const snapshotJson = !existing.company_snapshot_json && ISSUED_STATUSES.has(status) ? getCurrentCompanySnapshotJson() : existing.company_snapshot_json;
    runInTransaction(() => {
      db.prepare("UPDATE documents SET status = ?, company_snapshot_json = ?, updated_at = ? WHERE id = ?").run(
        status,
        snapshotJson,
        now,
        id
      );
      recordDocHistory(
        id,
        "status_changed",
        existing.status,
        status,
        body.note ? String(body.note) : `Changed status from ${existing.status} to ${status} (${user.username})`
      );
    });
    logAudit(user, "document_status_changed", existing.document_type, id, { from: existing.status, to: status }, ip);
    const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    sendJson(res, 200, mapDocumentRow(updated));
    return true;
  }
  const dupMatch = pathname.match(/^\/api\/documents\/([^/]+)\/duplicate$/);
  if (dupMatch && method === "POST") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(dupMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    const docType = existing.document_type;
    const newId = `DOC-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let clonedDoc;
    runInTransaction(() => {
      const { documentNumber } = getNextAvailableDocumentNumber(docType);
      const parsedData = JSON.parse(existing.data_json);
      if (docType === "quotation") parsedData.quotationNumber = documentNumber;
      else if (docType === "invoice") parsedData.invoiceNumber = documentNumber;
      else parsedData.amcNumber = documentNumber;
      parsedData.id = newId;
      parsedData.revisionNumber = 1;
      db.prepare(
        `INSERT INTO documents (
          id, document_number, document_type, customer_id, customer_name,
          document_date, valid_until, due_date, total_amount, gst_amount,
          discount_amount, additional_charges, round_off, gst_details_json,
          status, revision_number, data_json, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', 1, ?, ?, ?, ?)`
      ).run(
        newId,
        documentNumber,
        docType,
        existing.customer_id,
        existing.customer_name,
        existing.document_date,
        existing.valid_until,
        existing.due_date,
        existing.total_amount,
        existing.gst_amount,
        existing.discount_amount,
        existing.additional_charges,
        existing.round_off,
        existing.gst_details_json,
        JSON.stringify(parsedData),
        user.username,
        now,
        now
      );
      db.prepare(
        `INSERT INTO document_revisions (document_id, revision_number, total_amount, data_json, change_summary, created_by, created_at)
         VALUES (?, 1, ?, ?, ?, ?, ?)`
      ).run(
        newId,
        existing.total_amount,
        JSON.stringify(parsedData),
        `Duplicated from ${existing.document_number}`,
        user.username,
        now
      );
      bumpSequencePast(docType, documentNumber);
      recordDocHistory(newId, "duplicated", null, "Draft", `Duplicated from ${existing.document_number}`);
      clonedDoc = db.prepare("SELECT * FROM documents WHERE id = ?").get(newId);
    });
    logAudit(user, "document_duplicated", docType, newId, { sourceId: id }, ip);
    sendJson(res, 201, mapDocumentRow(clonedDoc));
    return true;
  }
  const histMatch = pathname.match(/^\/api\/documents\/([^/]+)\/history$/);
  if (histMatch && method === "POST") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(histMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT status FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    const body = await readJsonBody(req);
    recordDocHistory(
      id,
      String(body.action || "exported"),
      existing.status,
      existing.status,
      body.note ? `${String(body.note)} (${user.username})` : `By ${user.username}`
    );
    sendJson(res, 201, { logged: true });
    return true;
  }
  return false;
}

// server/routes/financeRoutes.ts
import crypto9 from "node:crypto";
function mapPaymentRow(row) {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number || "",
    customerId: row.customer_id,
    customerName: row.customer_name || "",
    paymentDate: row.payment_date,
    amount: round2(Number(row.amount) || 0),
    paymentMethod: row.payment_method,
    referenceNumber: row.reference_number || "",
    notes: row.notes || "",
    recordedBy: row.recorded_by || null,
    createdAt: row.created_at
  };
}
function mapAdjustmentNoteRow(row) {
  return {
    id: row.id,
    noteNumber: row.note_number,
    noteType: row.note_type,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number || "",
    customerId: row.customer_id,
    customerName: row.customer_name || "",
    noteDate: row.note_date,
    reason: row.reason,
    subtotal: round2(Number(row.subtotal) || 0),
    gstAmount: round2(Number(row.gst_amount) || 0),
    totalAmount: round2(Number(row.total_amount) || 0),
    isInterState: Boolean(row.is_inter_state),
    items: (() => {
      try {
        return JSON.parse(row.items_json || "[]");
      } catch {
        return [];
      }
    })(),
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at
  };
}
async function handleFinanceRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/payments") {
    if (method === "GET") {
      requireAuth(ctx);
      const invoiceId = url.searchParams.get("invoiceId") || "";
      const customerId = url.searchParams.get("customerId") || "";
      const db = getDb();
      const rows = db.prepare(
        `SELECT p.*, d.document_number AS invoice_number, d.customer_name
           FROM payments p
           JOIN documents d ON d.id = p.invoice_id
           WHERE d.deleted_at IS NULL
           ORDER BY p.payment_date DESC, p.created_at DESC`
      ).all();
      let list = rows.map(mapPaymentRow);
      if (invoiceId) list = list.filter((p) => p.invoiceId === invoiceId);
      if (customerId) list = list.filter((p) => p.customerId === customerId);
      sendJson(res, 200, list);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const invoiceId = String(body.invoiceId || "").trim();
      const amount = round2(Number(body.amount));
      const paymentDate = String(body.paymentDate || "").trim();
      const paymentMethod = String(body.paymentMethod || "NEFT / RTGS").trim();
      const referenceNumber = String(body.referenceNumber || "").trim();
      const notes = String(body.notes || "").trim();
      if (!invoiceId) throw new HttpError(400, "invoiceId is required");
      if (!paymentDate) throw new HttpError(400, "paymentDate is required");
      if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, "Payment amount must be greater than 0");
      const db = getDb();
      const id = `PAY-${crypto9.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let invoiceNumber = "";
      runInTransaction(() => {
        const inv = db.prepare("SELECT * FROM documents WHERE id = ? AND document_type = 'invoice' AND deleted_at IS NULL").get(invoiceId);
        if (!inv) throw new HttpError(404, "Tax invoice not found");
        if (inv.status === "Cancelled" || inv.status === "Rejected") {
          throw new HttpError(400, "Cannot record payment against a cancelled or rejected invoice.");
        }
        const paidRow = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE invoice_id = ?").get(invoiceId);
        const adjRow = db.prepare(
          `SELECT COALESCE(SUM(CASE WHEN note_type = 'credit_note' THEN -total_amount ELSE total_amount END), 0) AS net_adj
             FROM adjustment_notes WHERE invoice_id = ? AND status != 'Cancelled'`
        ).get(invoiceId);
        const netTotal = Math.max(0, round2(Number(inv.total_amount) + Number(adjRow.net_adj)));
        const alreadyPaid = round2(Number(paidRow.total_paid));
        const remaining = round2(netTotal - alreadyPaid);
        if (amount > remaining + 0.01) {
          throw new HttpError(
            400,
            `Payment amount \u20B9${amount} exceeds remaining invoice balance \u20B9${Math.max(0, remaining)}.`
          );
        }
        invoiceNumber = inv.document_number;
        db.prepare(
          `INSERT INTO payments (
            id, invoice_id, customer_id, payment_date, amount,
            payment_method, reference_number, notes, recorded_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          invoiceId,
          inv.customer_id || null,
          paymentDate,
          amount,
          paymentMethod,
          referenceNumber,
          notes,
          user.username,
          now
        );
        db.prepare(
          `INSERT INTO document_history (document_id, action, previous_status, new_status, note, created_at)
           VALUES (?, 'payment_recorded', ?, ?, ?, ?)`
        ).run(
          invoiceId,
          inv.status,
          inv.status,
          `Recorded payment ${id}: \u20B9${amount} via ${paymentMethod}${referenceNumber ? ` (Ref: ${referenceNumber})` : ""}`,
          now
        );
      });
      logAudit(user, "payment_recorded", "payment", id, { invoiceId, invoiceNumber, amount }, ip);
      const created = db.prepare(
        `SELECT p.*, d.document_number AS invoice_number, d.customer_name
           FROM payments p
           JOIN documents d ON d.id = p.invoice_id
           WHERE p.id = ?`
      ).get(id);
      sendJson(res, 201, mapPaymentRow(created));
      return true;
    }
  }
  const payDeleteMatch = pathname.match(/^\/api\/payments\/([^/]+)$/);
  if (payDeleteMatch && method === "DELETE") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(payDeleteMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM payments WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "Payment record not found");
    runInTransaction(() => {
      db.prepare("DELETE FROM payments WHERE id = ?").run(id);
      db.prepare(
        `INSERT INTO document_history (document_id, action, note, created_at)
         VALUES (?, 'payment_deleted', ?, ?)`
      ).run(existing.invoice_id, `Payment ${id} (\u20B9${existing.amount}) removed by ${admin.username}`, (/* @__PURE__ */ new Date()).toISOString());
    });
    logAudit(admin, "payment_deleted", "payment", id, { invoiceId: existing.invoice_id, amount: existing.amount }, ip);
    sendJson(res, 200, { deleted: true, id });
    return true;
  }
  if (pathname === "/api/adjustment-notes") {
    if (method === "GET") {
      requireAuth(ctx);
      const invoiceId = url.searchParams.get("invoiceId") || "";
      const customerId = url.searchParams.get("customerId") || "";
      const db = getDb();
      const rows = db.prepare(
        `SELECT a.*, d.document_number AS invoice_number
           FROM adjustment_notes a
           JOIN documents d ON d.id = a.invoice_id
           WHERE d.deleted_at IS NULL
           ORDER BY a.created_at DESC`
      ).all();
      let list = rows.map(mapAdjustmentNoteRow);
      if (invoiceId) list = list.filter((a) => a.invoiceId === invoiceId);
      if (customerId) list = list.filter((a) => a.customerId === customerId);
      sendJson(res, 200, list);
      return true;
    }
    if (method === "POST") {
      const user = requireRole(ctx, ["Administrator", "Manager"]);
      const body = await readJsonBody(req);
      const noteType = String(body.noteType || "");
      const invoiceId = String(body.invoiceId || "").trim();
      const noteDate = String(body.noteDate || "").trim();
      const reason = String(body.reason || "").trim();
      const items = Array.isArray(body.items) ? body.items : [];
      if (noteType !== "credit_note" && noteType !== "debit_note") {
        throw new HttpError(400, "noteType must be credit_note or debit_note");
      }
      if (!invoiceId || !noteDate || !reason) {
        throw new HttpError(400, "invoiceId, noteDate, and reason are required");
      }
      const db = getDb();
      const inv = db.prepare("SELECT * FROM documents WHERE id = ? AND document_type = 'invoice' AND deleted_at IS NULL").get(invoiceId);
      if (!inv) throw new HttpError(404, "Target invoice not found");
      if (inv.status === "Cancelled" || inv.status === "Rejected") {
        throw new HttpError(400, "Cannot issue Credit/Debit Note against a cancelled or rejected invoice.");
      }
      let subtotal = 0;
      let gstAmount = 0;
      const normalizedItems = items.map((item, idx) => {
        const qty = item.quantity !== void 0 && item.quantity !== null && String(item.quantity) !== "" ? Number(item.quantity) : 1;
        const rate = round2(Number(item.rate) || 0);
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate < 0) {
          throw new HttpError(400, "Adjustment item quantity must be positive and rate cannot be negative.");
        }
        const rawGstRate = item.gstRate;
        const gstRate = rawGstRate !== void 0 && rawGstRate !== null && String(rawGstRate) !== "" && Number(rawGstRate) >= 0 ? Number(rawGstRate) : 18;
        const lineSub = round2(qty * rate);
        const lineGst = round2(lineSub * gstRate / 100);
        subtotal = round2(subtotal + lineSub);
        gstAmount = round2(gstAmount + lineGst);
        return {
          sNo: idx + 1,
          description: String(item.description || ""),
          hsn: String(item.hsn || "84151010"),
          gstRate,
          quantity: qty,
          rate,
          amount: lineSub
        };
      });
      if (normalizedItems.length === 0) {
        subtotal = round2(Number(body.subtotal) || 0);
        gstAmount = round2(Number(body.gstAmount) || 0);
        if (subtotal < 0 || gstAmount < 0) {
          throw new HttpError(400, "Adjustment subtotal and GST cannot be negative.");
        }
      }
      const totalAmount = round2(subtotal + gstAmount);
      if (totalAmount <= 0) {
        throw new HttpError(400, "Adjustment note total must be greater than 0");
      }
      const invData = JSON.parse(inv.data_json || "{}");
      const isInterState = Boolean(body.isInterState ?? invData.isInterState);
      const id = `${noteType === "credit_note" ? "CN" : "DN"}-${crypto9.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let noteNumber = String(body.noteNumber || "").trim();
      runInTransaction(() => {
        if (!noteNumber) {
          noteNumber = getNextAvailableDocumentNumber(noteType).documentNumber;
        } else {
          const dup = db.prepare("SELECT id FROM adjustment_notes WHERE note_number = ?").get(noteNumber);
          if (dup) throw new HttpError(409, `Adjustment note number "${noteNumber}" already exists.`);
        }
        db.prepare(
          `INSERT INTO adjustment_notes (
            id, note_number, note_type, invoice_id, customer_id, customer_name,
            note_date, reason, subtotal, gst_amount, total_amount, is_inter_state,
            items_json, status, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Issued', ?, ?)`
        ).run(
          id,
          noteNumber,
          noteType,
          invoiceId,
          inv.customer_id || null,
          inv.customer_name,
          noteDate,
          reason,
          subtotal,
          gstAmount,
          totalAmount,
          isInterState ? 1 : 0,
          JSON.stringify(normalizedItems),
          user.username,
          now
        );
        bumpSequencePast(noteType, noteNumber);
        db.prepare(
          `INSERT INTO document_history (document_id, action, note, created_at)
           VALUES (?, ?, ?, ?)`
        ).run(
          invoiceId,
          noteType,
          `Issued ${noteType === "credit_note" ? "Credit Note" : "Debit Note"} ${noteNumber} for \u20B9${totalAmount}: ${reason}`,
          now
        );
      });
      logAudit(user, `${noteType}_created`, "adjustment_note", id, { noteNumber, invoiceId, totalAmount }, ip);
      const created = db.prepare(
        `SELECT a.*, d.document_number AS invoice_number
           FROM adjustment_notes a
           JOIN documents d ON d.id = a.invoice_id
           WHERE a.id = ?`
      ).get(id);
      sendJson(res, 201, mapAdjustmentNoteRow(created));
      return true;
    }
  }
  const adjCancelMatch = pathname.match(/^\/api\/adjustment-notes\/([^/]+)\/cancel$/);
  if (adjCancelMatch && method === "PATCH") {
    const user = requireRole(ctx, ["Administrator", "Manager"]);
    const id = decodeURIComponent(adjCancelMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM adjustment_notes WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "Adjustment note not found");
    db.prepare("UPDATE adjustment_notes SET status = 'Cancelled' WHERE id = ?").run(id);
    logAudit(user, "adjustment_note_cancelled", "adjustment_note", id, { noteNumber: existing.note_number }, ip);
    sendJson(res, 200, { ok: true, id, status: "Cancelled" });
    return true;
  }
  return false;
}

// server/routes/amcRoutes.ts
import crypto10 from "node:crypto";
var VALID_CONTRACT_STATUSES = /* @__PURE__ */ new Set(["Draft", "Active", "Pending Renewal", "Expired", "Cancelled"]);
var VALID_VISIT_STATUSES = /* @__PURE__ */ new Set(["Scheduled", "Completed", "Overdue", "Cancelled"]);
function computeAmcExpiryAlert(expiryDateStr, status) {
  const exp = parseFlexibleDate(expiryDateStr);
  if (!exp) return { daysRemaining: null, alertLevel: "ok" };
  const now = /* @__PURE__ */ new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / 864e5);
  if (status === "Cancelled") return { daysRemaining: diffDays, alertLevel: "ok" };
  if (diffDays < 0 || status === "Expired") return { daysRemaining: diffDays, alertLevel: "expired" };
  if (diffDays <= 15) return { daysRemaining: diffDays, alertLevel: "expiring_15" };
  if (diffDays <= 30) return { daysRemaining: diffDays, alertLevel: "expiring_30" };
  return { daysRemaining: diffDays, alertLevel: "ok" };
}
function mapVisitRow(v) {
  return {
    id: v.id,
    contractId: v.contract_id,
    visitNumber: v.visit_number,
    scheduledDate: v.scheduled_date,
    actualVisitDate: v.actual_visit_date || null,
    serviceEngineer: v.service_engineer || "",
    equipmentCondition: v.equipment_condition || "",
    workPerformed: v.work_performed || "",
    sparePartsUsed: v.spare_parts_used || "",
    observations: v.observations || "",
    customerAcknowledgement: v.customer_acknowledgement || "",
    nextServiceDate: v.next_service_date || null,
    status: v.status,
    createdAt: v.created_at,
    updatedAt: v.updated_at
  };
}
function mapContractRow(c) {
  const db = getDb();
  const visits = db.prepare("SELECT * FROM amc_visits WHERE contract_id = ? ORDER BY visit_number ASC").all(c.id).map(mapVisitRow);
  const alert = computeAmcExpiryAlert(c.expiry_date, c.status);
  return {
    id: c.id,
    amcNumber: c.amc_number,
    documentId: c.document_id || null,
    customerId: c.customer_id || null,
    customerName: c.customer_name,
    equipmentDetails: c.equipment_details,
    equipmentLocation: c.equipment_location,
    capacityLabel: c.capacity_label,
    serialNumbers: c.serial_numbers,
    installationDate: c.installation_date || null,
    startDate: c.start_date,
    expiryDate: c.expiry_date,
    contractValue: round2(Number(c.contract_value) || 0),
    gstAmount: round2(Number(c.gst_amount) || 0),
    totalValue: round2(Number(c.total_value) || 0),
    paymentTerms: c.payment_terms || "",
    status: c.status,
    renewedFromId: c.renewed_from_id || null,
    notes: c.notes || "",
    daysRemaining: alert.daysRemaining,
    alertLevel: alert.alertLevel,
    visitStats: {
      total: visits.length,
      completed: visits.filter((v) => v.status === "Completed").length,
      overdue: visits.filter((v) => v.status === "Overdue").length,
      scheduled: visits.filter((v) => v.status === "Scheduled").length
    },
    visits,
    createdBy: c.created_by || null,
    createdAt: c.created_at,
    updatedAt: c.updated_at
  };
}
function generateDefaultVisits(contractId, startDateStr, visitCount = 4) {
  const db = getDb();
  const start = parseFlexibleDate(startDateStr) || /* @__PURE__ */ new Date();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const stepMonths = Math.max(1, Math.floor(12 / Math.max(1, visitCount)));
  const stmt = db.prepare(
    `INSERT INTO amc_visits (
      id, contract_id, visit_number, scheduled_date, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'Scheduled', ?, ?)`
  );
  for (let i = 1; i <= visitCount; i++) {
    const dt = new Date(start);
    dt.setMonth(dt.getMonth() + (i - 1) * stepMonths + 1);
    const id = `VST-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`;
    stmt.run(id, contractId, i, toIsoDate(dt), now, now);
  }
}
async function handleAmcRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/amc-contracts") {
    if (method === "GET") {
      requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const status = url.searchParams.get("status") || "all";
      const customerId = url.searchParams.get("customerId") || "";
      const db = getDb();
      const rows = db.prepare("SELECT * FROM amc_contracts ORDER BY expiry_date ASC").all();
      let list = rows.map(mapContractRow);
      if (status !== "all") list = list.filter((c) => c.status === status);
      if (customerId) list = list.filter((c) => c.customerId === customerId);
      if (search) {
        list = list.filter(
          (c) => c.amcNumber.toLowerCase().includes(search) || c.customerName.toLowerCase().includes(search) || c.equipmentDetails.toLowerCase().includes(search) || c.serialNumbers.toLowerCase().includes(search)
        );
      }
      sendJson(res, 200, list);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const customerName = String(body.customerName || "").trim();
      const startDate = String(body.startDate || "").trim();
      const expiryDate = String(body.expiryDate || "").trim();
      if (!customerName || !startDate || !expiryDate) {
        throw new HttpError(400, "customerName, startDate, and expiryDate are required");
      }
      const db = getDb();
      const id = `AMC-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let amcNumber = String(body.amcNumber || "").trim();
      const status = String(body.status || "Active");
      if (!VALID_CONTRACT_STATUSES.has(status)) {
        throw new HttpError(400, "Invalid AMC contract status");
      }
      const contractValue = round2(Number(body.contractValue) || 0);
      const gstAmount = round2(Number(body.gstAmount) || 0);
      if (contractValue < 0 || gstAmount < 0) {
        throw new HttpError(400, "AMC contract value and GST amount cannot be negative.");
      }
      const totalValue = body.totalValue !== void 0 && body.totalValue !== null && String(body.totalValue) !== "" ? round2(Number(body.totalValue)) : round2(contractValue + gstAmount);
      const visitsCount = Math.min(12, Math.max(1, Number(body.visitsCount) || 4));
      runInTransaction(() => {
        if (!amcNumber) {
          amcNumber = getNextAvailableDocumentNumber("amc").documentNumber;
        } else {
          const dup = db.prepare("SELECT id FROM amc_contracts WHERE amc_number = ?").get(amcNumber);
          if (dup) throw new HttpError(409, `AMC contract number "${amcNumber}" already exists.`);
        }
        db.prepare(
          `INSERT INTO amc_contracts (
            id, amc_number, document_id, customer_id, customer_name,
            equipment_details, equipment_location, capacity_label, serial_numbers,
            installation_date, start_date, expiry_date, contract_value, gst_amount,
            total_value, payment_terms, status, renewed_from_id, notes, created_by,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          amcNumber,
          body.documentId || null,
          body.customerId || null,
          customerName,
          String(body.equipmentDetails || "").trim(),
          String(body.equipmentLocation || "").trim(),
          String(body.capacityLabel || "").trim(),
          String(body.serialNumbers || "").trim(),
          body.installationDate ? String(body.installationDate).trim() : null,
          startDate,
          expiryDate,
          contractValue,
          gstAmount,
          totalValue,
          String(body.paymentTerms || "").trim(),
          status,
          body.renewedFromId || null,
          String(body.notes || "").trim(),
          user.username,
          now,
          now
        );
        if (Array.isArray(body.customVisits) && body.customVisits.length > 0) {
          const vStmt = db.prepare(
            `INSERT INTO amc_visits (id, contract_id, visit_number, scheduled_date, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'Scheduled', ?, ?)`
          );
          body.customVisits.forEach((v, idx) => {
            vStmt.run(
              `VST-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`,
              id,
              idx + 1,
              String(v.scheduledDate || startDate),
              now,
              now
            );
          });
        } else {
          generateDefaultVisits(id, startDate, visitsCount);
        }
        bumpSequencePast("amc", amcNumber);
      });
      logAudit(user, "amc_contract_created", "amc_contract", id, { amcNumber, customerName }, ip);
      const created = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      sendJson(res, 201, mapContractRow(created));
      return true;
    }
  }
  const renewMatch = pathname.match(/^\/api\/amc-contracts\/([^/]+)\/renew$/);
  if (renewMatch && method === "POST") {
    const user = requireRole(ctx, ["Administrator", "Manager"]);
    const id = decodeURIComponent(renewMatch[1]);
    const db = getDb();
    const oldContract = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
    if (!oldContract) throw new HttpError(404, "AMC contract not found");
    const body = await readJsonBody(req);
    const oldExp = parseFlexibleDate(oldContract.expiry_date) || /* @__PURE__ */ new Date();
    const newStart = new Date(oldExp.getTime() + 864e5);
    const newEnd = new Date(newStart);
    newEnd.setFullYear(newEnd.getFullYear() + 1);
    newEnd.setDate(newEnd.getDate() - 1);
    const startDate = String(body.startDate || toIsoDate(newStart));
    const expiryDate = String(body.expiryDate || toIsoDate(newEnd));
    const newId = `AMC-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let newNumber = String(body.amcNumber || "").trim();
    runInTransaction(() => {
      if (!newNumber) {
        newNumber = getNextAvailableDocumentNumber("amc").documentNumber;
      } else {
        const dup = db.prepare("SELECT id FROM amc_contracts WHERE amc_number = ?").get(newNumber);
        if (dup) throw new HttpError(409, `AMC contract number "${newNumber}" already exists.`);
      }
      const contractValue = round2(Number(body.contractValue ?? oldContract.contract_value));
      const gstAmount = round2(Number(body.gstAmount ?? oldContract.gst_amount));
      if (contractValue < 0 || gstAmount < 0) {
        throw new HttpError(400, "AMC contract value and GST cannot be negative.");
      }
      const totalValue = body.totalValue !== void 0 && body.totalValue !== null && String(body.totalValue) !== "" ? round2(Number(body.totalValue)) : round2(contractValue + gstAmount);
      db.prepare(
        `INSERT INTO amc_contracts (
          id, amc_number, document_id, customer_id, customer_name,
          equipment_details, equipment_location, capacity_label, serial_numbers,
          installation_date, start_date, expiry_date, contract_value, gst_amount,
          total_value, payment_terms, status, renewed_from_id, notes, created_by,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?)`
      ).run(
        newId,
        newNumber,
        oldContract.document_id,
        oldContract.customer_id,
        oldContract.customer_name,
        oldContract.equipment_details,
        oldContract.equipment_location,
        oldContract.capacity_label,
        oldContract.serial_numbers,
        oldContract.installation_date,
        startDate,
        expiryDate,
        contractValue,
        gstAmount,
        totalValue,
        oldContract.payment_terms,
        id,
        `Renewed from ${oldContract.amc_number}`,
        user.username,
        now,
        now
      );
      generateDefaultVisits(newId, startDate, 4);
      bumpSequencePast("amc", newNumber);
    });
    logAudit(user, "amc_contract_renewed", "amc_contract", newId, { renewedFrom: oldContract.amc_number }, ip);
    const created = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(newId);
    sendJson(res, 201, mapContractRow(created));
    return true;
  }
  const addVisitMatch = pathname.match(/^\/api\/amc-contracts\/([^/]+)\/visits$/);
  if (addVisitMatch && method === "POST") {
    const user = requireAuth(ctx);
    const contractId = decodeURIComponent(addVisitMatch[1]);
    const db = getDb();
    const contract = db.prepare("SELECT id FROM amc_contracts WHERE id = ?").get(contractId);
    if (!contract) throw new HttpError(404, "AMC contract not found");
    const body = await readJsonBody(req);
    const maxRow = db.prepare("SELECT COALESCE(MAX(visit_number), 0) AS max_num FROM amc_visits WHERE contract_id = ?").get(contractId);
    const visitNumber = maxRow.max_num + 1;
    const id = `VST-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `INSERT INTO amc_visits (id, contract_id, visit_number, scheduled_date, service_engineer, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'Scheduled', ?, ?)`
    ).run(
      id,
      contractId,
      visitNumber,
      String(body.scheduledDate || toIsoDate(/* @__PURE__ */ new Date())),
      String(body.serviceEngineer || "").trim(),
      now,
      now
    );
    logAudit(user, "amc_visit_added", "amc_visit", id, { contractId, visitNumber }, ip);
    const created = db.prepare("SELECT * FROM amc_visits WHERE id = ?").get(id);
    sendJson(res, 201, mapVisitRow(created));
    return true;
  }
  const contractMatch = pathname.match(/^\/api\/amc-contracts\/([^/]+)$/);
  if (contractMatch) {
    const id = decodeURIComponent(contractMatch[1]);
    const db = getDb();
    if (method === "GET") {
      requireAuth(ctx);
      const row = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      if (!row) throw new HttpError(404, "AMC contract not found");
      sendJson(res, 200, mapContractRow(row));
      return true;
    }
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "AMC contract not found");
      const body = await readJsonBody(req);
      const status = String(body.status ?? existing.status);
      if (!VALID_CONTRACT_STATUSES.has(status)) {
        throw new HttpError(400, "Invalid AMC contract status");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const contractValue = round2(Number(body.contractValue ?? existing.contract_value));
      const gstAmount = round2(Number(body.gstAmount ?? existing.gst_amount));
      if (contractValue < 0 || gstAmount < 0) {
        throw new HttpError(400, "AMC contract value and GST cannot be negative.");
      }
      const totalValue = body.totalValue !== void 0 && body.totalValue !== null && String(body.totalValue) !== "" ? round2(Number(body.totalValue)) : round2(contractValue + gstAmount);
      db.prepare(
        `UPDATE amc_contracts SET
          customer_name = ?, equipment_details = ?, equipment_location = ?,
          capacity_label = ?, serial_numbers = ?, installation_date = ?,
          start_date = ?, expiry_date = ?, contract_value = ?, gst_amount = ?,
          total_value = ?, payment_terms = ?, status = ?, notes = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        String(body.customerName ?? existing.customer_name).trim(),
        String(body.equipmentDetails ?? existing.equipment_details).trim(),
        String(body.equipmentLocation ?? existing.equipment_location).trim(),
        String(body.capacityLabel ?? existing.capacity_label).trim(),
        String(body.serialNumbers ?? existing.serial_numbers).trim(),
        body.installationDate !== void 0 ? body.installationDate : existing.installation_date,
        String(body.startDate ?? existing.start_date).trim(),
        String(body.expiryDate ?? existing.expiry_date).trim(),
        contractValue,
        gstAmount,
        totalValue,
        String(body.paymentTerms ?? existing.payment_terms).trim(),
        status,
        String(body.notes ?? existing.notes).trim(),
        now,
        id
      );
      logAudit(user, "amc_contract_updated", "amc_contract", id, { amcNumber: existing.amc_number }, ip);
      const updated = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      sendJson(res, 200, mapContractRow(updated));
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "AMC contract not found");
      db.prepare("DELETE FROM amc_contracts WHERE id = ?").run(id);
      logAudit(admin, "amc_contract_deleted", "amc_contract", id, { amcNumber: existing.amc_number }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  const visitMatch = pathname.match(/^\/api\/amc-visits\/([^/]+)$/);
  if (visitMatch && method === "PUT") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(visitMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM amc_visits WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "AMC visit not found");
    const body = await readJsonBody(req);
    const status = String(body.status ?? existing.status);
    if (!VALID_VISIT_STATUSES.has(status)) {
      throw new HttpError(400, "Invalid AMC visit status");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `UPDATE amc_visits SET
        scheduled_date = ?, actual_visit_date = ?, service_engineer = ?,
        equipment_condition = ?, work_performed = ?, spare_parts_used = ?,
        observations = ?, customer_acknowledgement = ?, next_service_date = ?,
        status = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      String(body.scheduledDate ?? existing.scheduled_date),
      body.actualVisitDate !== void 0 ? body.actualVisitDate : existing.actual_visit_date,
      String(body.serviceEngineer ?? existing.service_engineer).trim(),
      String(body.equipmentCondition ?? existing.equipment_condition).trim(),
      String(body.workPerformed ?? existing.work_performed).trim(),
      String(body.sparePartsUsed ?? existing.spare_parts_used).trim(),
      String(body.observations ?? existing.observations).trim(),
      String(body.customerAcknowledgement ?? existing.customer_acknowledgement).trim(),
      body.nextServiceDate !== void 0 ? body.nextServiceDate : existing.next_service_date,
      status,
      now,
      id
    );
    logAudit(user, "amc_visit_updated", "amc_visit", id, { status: body.status ?? existing.status }, ip);
    const updated = db.prepare("SELECT * FROM amc_visits WHERE id = ?").get(id);
    sendJson(res, 200, mapVisitRow(updated));
    return true;
  }
  return false;
}

// server/routes/serviceRoutes.ts
import crypto11 from "node:crypto";
var VALID_PRIORITIES = /* @__PURE__ */ new Set(["Low", "Medium", "High", "Critical"]);
var VALID_TICKET_STATUSES = /* @__PURE__ */ new Set([
  "New",
  "Assigned",
  "In Progress",
  "Waiting for Parts",
  "Resolved",
  "Closed"
]);
function mapTicketRow(row) {
  return {
    id: row.id,
    ticketNumber: row.ticket_number,
    customerId: row.customer_id || null,
    customerName: row.customer_name,
    equipment: row.equipment || "",
    siteAddress: row.site_address || "",
    complaintDate: row.complaint_date,
    complaintDescription: row.complaint_description,
    priority: row.priority,
    assignedEngineer: row.assigned_engineer || "",
    targetResolutionDate: row.target_resolution_date || null,
    status: row.status,
    diagnosis: row.diagnosis || "",
    workPerformed: row.work_performed || "",
    materialsUsed: row.materials_used || "",
    recommendations: row.recommendations || "",
    technicianSignature: row.technician_signature || "",
    customerAcknowledgement: row.customer_acknowledgement || "",
    resolvedAt: row.resolved_at || null,
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
async function handleServiceRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/service-tickets") {
    if (method === "GET") {
      requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const status = url.searchParams.get("status") || "all";
      const priority = url.searchParams.get("priority") || "all";
      const customerId = url.searchParams.get("customerId") || "";
      const db = getDb();
      const rows = db.prepare("SELECT * FROM service_tickets ORDER BY created_at DESC").all();
      let list = rows.map(mapTicketRow);
      if (status !== "all") list = list.filter((t) => t.status === status);
      if (priority !== "all") list = list.filter((t) => t.priority === priority);
      if (customerId) list = list.filter((t) => t.customerId === customerId);
      if (search) {
        list = list.filter(
          (t) => t.ticketNumber.toLowerCase().includes(search) || t.customerName.toLowerCase().includes(search) || t.equipment.toLowerCase().includes(search) || t.assignedEngineer.toLowerCase().includes(search) || t.complaintDescription.toLowerCase().includes(search)
        );
      }
      sendJson(res, 200, list);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const customerName = String(body.customerName || "").trim();
      const complaintDate = String(body.complaintDate || "").trim();
      const complaintDescription = String(body.complaintDescription || "").trim();
      const priority = String(body.priority || "Medium");
      const assignedEngineer = String(body.assignedEngineer || "").trim();
      const initialStatus = String(body.status || (assignedEngineer ? "Assigned" : "New"));
      if (!customerName || !complaintDate || !complaintDescription) {
        throw new HttpError(400, "customerName, complaintDate, and complaintDescription are required.");
      }
      if (!VALID_PRIORITIES.has(priority)) throw new HttpError(400, "Invalid priority");
      if (!VALID_TICKET_STATUSES.has(initialStatus)) throw new HttpError(400, "Invalid status");
      const db = getDb();
      const id = `TKT-${crypto11.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let ticketNumber = String(body.ticketNumber || "").trim();
      runInTransaction(() => {
        if (!ticketNumber) {
          ticketNumber = getNextAvailableDocumentNumber("service_ticket").documentNumber;
        } else {
          const dup = db.prepare("SELECT id FROM service_tickets WHERE ticket_number = ?").get(ticketNumber);
          if (dup) throw new HttpError(409, `Service ticket "${ticketNumber}" already exists.`);
        }
        db.prepare(
          `INSERT INTO service_tickets (
            id, ticket_number, customer_id, customer_name, equipment, site_address,
            complaint_date, complaint_description, priority, assigned_engineer,
            target_resolution_date, status, diagnosis, work_performed, materials_used,
            recommendations, technician_signature, customer_acknowledgement,
            created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          ticketNumber,
          body.customerId || null,
          customerName,
          String(body.equipment || "").trim(),
          String(body.siteAddress || "").trim(),
          complaintDate,
          complaintDescription,
          priority,
          assignedEngineer,
          body.targetResolutionDate ? String(body.targetResolutionDate).trim() : null,
          initialStatus,
          String(body.diagnosis || "").trim(),
          String(body.workPerformed || "").trim(),
          String(body.materialsUsed || "").trim(),
          String(body.recommendations || "").trim(),
          String(body.technicianSignature || "").trim(),
          String(body.customerAcknowledgement || "").trim(),
          user.username,
          now,
          now
        );
        bumpSequencePast("service_ticket", ticketNumber);
      });
      logAudit(user, "service_ticket_created", "service_ticket", id, { ticketNumber, priority }, ip);
      const created = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      sendJson(res, 201, mapTicketRow(created));
      return true;
    }
  }
  const ticketMatch = pathname.match(/^\/api\/service-tickets\/([^/]+)$/);
  if (ticketMatch) {
    const id = decodeURIComponent(ticketMatch[1]);
    const db = getDb();
    if (method === "GET") {
      requireAuth(ctx);
      const row = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      if (!row) throw new HttpError(404, "Service ticket not found");
      sendJson(res, 200, mapTicketRow(row));
      return true;
    }
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Service ticket not found");
      const body = await readJsonBody(req);
      const status = String(body.status ?? existing.status);
      const priority = String(body.priority ?? existing.priority);
      if (!VALID_TICKET_STATUSES.has(status)) throw new HttpError(400, "Invalid ticket status");
      if (!VALID_PRIORITIES.has(priority)) throw new HttpError(400, "Invalid priority");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const resolvedAt = (status === "Resolved" || status === "Closed") && !existing.resolved_at ? now : status !== "Resolved" && status !== "Closed" ? null : existing.resolved_at;
      db.prepare(
        `UPDATE service_tickets SET
          customer_id = ?, customer_name = ?, equipment = ?, site_address = ?,
          complaint_date = ?, complaint_description = ?, priority = ?, assigned_engineer = ?,
          target_resolution_date = ?, status = ?, diagnosis = ?, work_performed = ?,
          materials_used = ?, recommendations = ?, technician_signature = ?,
          customer_acknowledgement = ?, resolved_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        body.customerId !== void 0 ? body.customerId || null : existing.customer_id,
        String(body.customerName ?? existing.customer_name).trim(),
        String(body.equipment ?? existing.equipment).trim(),
        String(body.siteAddress ?? existing.site_address).trim(),
        String(body.complaintDate ?? existing.complaint_date).trim(),
        String(body.complaintDescription ?? existing.complaint_description).trim(),
        priority,
        String(body.assignedEngineer ?? existing.assigned_engineer).trim(),
        body.targetResolutionDate !== void 0 ? body.targetResolutionDate : existing.target_resolution_date,
        status,
        String(body.diagnosis ?? existing.diagnosis).trim(),
        String(body.workPerformed ?? existing.work_performed).trim(),
        String(body.materialsUsed ?? existing.materials_used).trim(),
        String(body.recommendations ?? existing.recommendations).trim(),
        String(body.technicianSignature ?? existing.technician_signature).trim(),
        String(body.customerAcknowledgement ?? existing.customer_acknowledgement).trim(),
        resolvedAt,
        now,
        id
      );
      logAudit(user, "service_ticket_updated", "service_ticket", id, { ticketNumber: existing.ticket_number, status }, ip);
      const updated = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      sendJson(res, 200, mapTicketRow(updated));
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Service ticket not found");
      db.prepare("DELETE FROM service_tickets WHERE id = ?").run(id);
      logAudit(admin, "service_ticket_deleted", "service_ticket", id, { ticketNumber: existing.ticket_number }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  return false;
}

// server/routes/inventoryRoutes.ts
import crypto12 from "node:crypto";
var VALID_MOVEMENT_TYPES = /* @__PURE__ */ new Set([
  "Stock In",
  "Stock Out",
  "Adjustment",
  "Purchase",
  "Service Consumption"
]);
function mapItemRow(r) {
  const currentStock = Number(r.current_stock) || 0;
  const minimumStock = Number(r.minimum_stock) || 0;
  const purchasePrice = round2(Number(r.purchase_price) || 0);
  const sellingPrice = round2(Number(r.selling_price) || 0);
  return {
    id: r.id,
    itemCode: r.item_code,
    itemName: r.item_name,
    category: r.category,
    manufacturer: r.manufacturer || "",
    model: r.model || "",
    unit: r.unit || "Nos",
    purchasePrice,
    sellingPrice,
    gstRate: Number(r.gst_rate) || 18,
    hsnCode: r.hsn_code || "84159000",
    currentStock,
    minimumStock,
    location: r.location || "Main Warehouse",
    isLowStock: currentStock <= minimumStock,
    stockValuePurchase: round2(currentStock * purchasePrice),
    stockValueSelling: round2(currentStock * sellingPrice),
    isActive: Boolean(r.is_active),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}
function mapMovementRow(m) {
  return {
    id: m.id,
    itemId: m.item_id,
    itemCode: m.item_code || "",
    itemName: m.item_name || "",
    movementType: m.movement_type,
    quantity: Number(m.quantity) || 0,
    previousStock: Number(m.previous_stock) || 0,
    newStock: Number(m.new_stock) || 0,
    unitCost: round2(Number(m.unit_cost) || 0),
    referenceType: m.reference_type || null,
    referenceId: m.reference_id || null,
    notes: m.notes || "",
    createdBy: m.created_by || null,
    createdAt: m.created_at
  };
}
async function handleInventoryRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/inventory/movements" && method === "GET") {
    requireAuth(ctx);
    const db = getDb();
    const rows = db.prepare(
      `SELECT m.*, i.item_code, i.item_name
         FROM stock_movements m
         JOIN inventory_items i ON i.id = m.item_id
         ORDER BY m.created_at DESC LIMIT 200`
    ).all();
    sendJson(res, 200, rows.map(mapMovementRow));
    return true;
  }
  if (pathname === "/api/inventory") {
    if (method === "GET") {
      requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const category = url.searchParams.get("category") || "all";
      const lowOnly = url.searchParams.get("lowStock") === "true";
      const db = getDb();
      const rows = db.prepare("SELECT * FROM inventory_items WHERE is_active = 1 ORDER BY item_name COLLATE NOCASE ASC").all();
      const allItems = rows.map(mapItemRow);
      let items = allItems;
      if (category !== "all") items = items.filter((i) => i.category === category);
      if (lowOnly) items = items.filter((i) => i.isLowStock);
      if (search) {
        items = items.filter(
          (i) => i.itemCode.toLowerCase().includes(search) || i.itemName.toLowerCase().includes(search) || i.manufacturer.toLowerCase().includes(search) || i.model.toLowerCase().includes(search) || i.hsnCode.toLowerCase().includes(search)
        );
      }
      const valuation = {
        totalItems: allItems.length,
        lowStockCount: allItems.filter((i) => i.isLowStock).length,
        totalPurchaseValue: round2(allItems.reduce((s, i) => s + i.stockValuePurchase, 0)),
        totalSellingValue: round2(allItems.reduce((s, i) => s + i.stockValueSelling, 0))
      };
      sendJson(res, 200, { items, valuation });
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const itemName = String(body.itemName || "").trim();
      if (!itemName) throw new HttpError(400, "Item name is required.");
      const db = getDb();
      const id = `INV-${crypto12.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let itemCode = String(body.itemCode || "").trim().toUpperCase();
      const rawInitStock = Number(body.currentStock ?? 0);
      const rawMinStock = Number(body.minimumStock ?? 0);
      const purchasePrice = round2(Number(body.purchasePrice) || 0);
      const sellingPrice = round2(Number(body.sellingPrice) || 0);
      if (!Number.isFinite(rawInitStock) || rawInitStock < 0) {
        throw new HttpError(400, "Opening stock cannot be negative.");
      }
      if (!Number.isFinite(rawMinStock) || rawMinStock < 0) {
        throw new HttpError(400, "Minimum alert stock cannot be negative.");
      }
      if (purchasePrice < 0 || sellingPrice < 0) {
        throw new HttpError(400, "Purchase and selling prices cannot be negative.");
      }
      const initialStock = round2(rawInitStock);
      const rawGst = body.gstRate;
      const gstRate = rawGst !== void 0 && rawGst !== null && String(rawGst) !== "" && Number(rawGst) >= 0 ? Number(rawGst) : 18;
      runInTransaction(() => {
        if (!itemCode) {
          itemCode = getNextAvailableDocumentNumber("inventory_item").documentNumber;
        } else {
          const dup = db.prepare("SELECT id FROM inventory_items WHERE item_code = ?").get(itemCode);
          if (dup) throw new HttpError(409, `Item code "${itemCode}" already exists.`);
        }
        db.prepare(
          `INSERT INTO inventory_items (
            id, item_code, item_name, category, manufacturer, model, unit,
            purchase_price, selling_price, gst_rate, hsn_code, current_stock,
            minimum_stock, location, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        ).run(
          id,
          itemCode,
          itemName,
          String(body.category || "Spare Parts").trim(),
          String(body.manufacturer || "").trim(),
          String(body.model || "").trim(),
          String(body.unit || "Nos").trim(),
          purchasePrice,
          sellingPrice,
          gstRate,
          String(body.hsnCode || "84159000").trim(),
          initialStock,
          round2(rawMinStock),
          String(body.location || "Main Warehouse").trim(),
          now,
          now
        );
        if (initialStock > 0) {
          db.prepare(
            `INSERT INTO stock_movements (
              id, item_id, movement_type, quantity, previous_stock, new_stock,
              unit_cost, notes, created_by, created_at
            ) VALUES (?, ?, 'Stock In', ?, 0, ?, ?, 'Opening stock entry', ?, ?)`
          ).run(
            `MOV-${crypto12.randomUUID().slice(0, 8).toUpperCase()}`,
            id,
            initialStock,
            initialStock,
            purchasePrice,
            user.username,
            now
          );
        }
        bumpSequencePast("inventory_item", itemCode);
      });
      logAudit(user, "inventory_item_created", "inventory_item", id, { itemCode, itemName }, ip);
      const created = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
      sendJson(res, 201, mapItemRow(created));
      return true;
    }
  }
  const moveMatch = pathname.match(/^\/api\/inventory\/([^/]+)\/movement$/);
  if (moveMatch && method === "POST") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(moveMatch[1]);
    const body = await readJsonBody(req);
    const movementType = String(body.movementType || "");
    const qty = Number(body.quantity);
    if (!VALID_MOVEMENT_TYPES.has(movementType)) {
      throw new HttpError(400, "Invalid movement type");
    }
    if (movementType !== "Adjustment" && (!Number.isFinite(qty) || qty <= 0)) {
      throw new HttpError(400, "Quantity must be positive");
    }
    if (movementType === "Adjustment" && body.newAbsoluteStock === void 0 && !Number.isFinite(qty)) {
      throw new HttpError(400, "Valid adjustment quantity or newAbsoluteStock is required");
    }
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const movId = `MOV-${crypto12.randomUUID().slice(0, 8).toUpperCase()}`;
    let itemCode = "";
    let prevStock = 0;
    let newStock = 0;
    runInTransaction(() => {
      const item = db.prepare("SELECT * FROM inventory_items WHERE id = ? AND is_active = 1").get(id);
      if (!item) throw new HttpError(404, "Inventory item not found");
      itemCode = item.item_code;
      prevStock = Number(item.current_stock) || 0;
      let loggedQty = qty;
      if (movementType === "Stock In" || movementType === "Purchase") {
        newStock = round2(prevStock + qty);
      } else if (movementType === "Stock Out" || movementType === "Service Consumption") {
        if (qty > prevStock) {
          throw new HttpError(400, `Insufficient stock (${prevStock} ${item.unit} available). Stock cannot become negative.`);
        }
        newStock = round2(prevStock - qty);
      } else if (movementType === "Adjustment") {
        if (body.newAbsoluteStock !== void 0) {
          const target = round2(Number(body.newAbsoluteStock));
          if (!Number.isFinite(target) || target < 0) {
            throw new HttpError(400, "Adjusted stock level cannot be negative.");
          }
          newStock = target;
          loggedQty = round2(newStock - prevStock);
        } else {
          const candidate = round2(prevStock + qty);
          if (candidate < 0) {
            throw new HttpError(400, `Adjustment would reduce stock below zero (${candidate}). Stock cannot become negative.`);
          }
          newStock = candidate;
        }
      }
      db.prepare("UPDATE inventory_items SET current_stock = ?, updated_at = ? WHERE id = ?").run(
        newStock,
        now,
        id
      );
      db.prepare(
        `INSERT INTO stock_movements (
          id, item_id, movement_type, quantity, previous_stock, new_stock,
          unit_cost, reference_type, reference_id, notes, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        movId,
        id,
        movementType,
        loggedQty,
        prevStock,
        newStock,
        Math.max(0, round2(Number(body.unitCost) || Number(item.purchase_price) || 0)),
        body.referenceType ? String(body.referenceType) : null,
        body.referenceId ? String(body.referenceId) : null,
        String(body.notes || "").trim(),
        user.username,
        now
      );
    });
    logAudit(
      user,
      "inventory_stock_movement",
      "inventory_item",
      id,
      { itemCode, movementType, prevStock, newStock },
      ip
    );
    const updated = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
    sendJson(res, 200, mapItemRow(updated));
    return true;
  }
  const itemMovementsMatch = pathname.match(/^\/api\/inventory\/([^/]+)\/movements$/);
  if (itemMovementsMatch && method === "GET") {
    requireAuth(ctx);
    const id = decodeURIComponent(itemMovementsMatch[1]);
    const db = getDb();
    const rows = db.prepare(
      `SELECT m.*, i.item_code, i.item_name
         FROM stock_movements m
         JOIN inventory_items i ON i.id = m.item_id
         WHERE m.item_id = ?
         ORDER BY m.created_at DESC`
    ).all(id);
    sendJson(res, 200, rows.map(mapMovementRow));
    return true;
  }
  const itemMatch = pathname.match(/^\/api\/inventory\/([^/]+)$/);
  if (itemMatch) {
    const id = decodeURIComponent(itemMatch[1]);
    const db = getDb();
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Inventory item not found");
      const body = await readJsonBody(req);
      const purchasePrice = round2(Number(body.purchasePrice ?? existing.purchase_price));
      const sellingPrice = round2(Number(body.sellingPrice ?? existing.selling_price));
      const gstRate = Number(body.gstRate ?? existing.gst_rate);
      const minimumStock = round2(Number(body.minimumStock ?? existing.minimum_stock));
      if (purchasePrice < 0 || sellingPrice < 0 || !Number.isFinite(gstRate) || gstRate < 0 || minimumStock < 0) {
        throw new HttpError(400, "Prices, GST rate, and minimum stock cannot be negative.");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare(
        `UPDATE inventory_items SET
          item_name = ?, category = ?, manufacturer = ?, model = ?, unit = ?,
          purchase_price = ?, selling_price = ?, gst_rate = ?, hsn_code = ?,
          minimum_stock = ?, location = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        String(body.itemName ?? existing.item_name).trim(),
        String(body.category ?? existing.category).trim(),
        String(body.manufacturer ?? existing.manufacturer).trim(),
        String(body.model ?? existing.model).trim(),
        String(body.unit ?? existing.unit).trim(),
        purchasePrice,
        sellingPrice,
        gstRate,
        String(body.hsnCode ?? existing.hsn_code).trim(),
        minimumStock,
        String(body.location ?? existing.location).trim(),
        now,
        id
      );
      logAudit(user, "inventory_item_updated", "inventory_item", id, { itemCode: existing.item_code }, ip);
      const updated = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
      sendJson(res, 200, mapItemRow(updated));
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Inventory item not found");
      db.prepare("DELETE FROM inventory_items WHERE id = ?").run(id);
      logAudit(admin, "inventory_item_deleted", "inventory_item", id, { itemCode: existing.item_code }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  return false;
}

// server/routes/reportsRoutes.ts
function isWithinFilters(dateStr, createdAt, dateFrom, dateTo, fy) {
  const dt = parseFlexibleDate(dateStr) || new Date(createdAt);
  if (isNaN(dt.getTime())) return true;
  if (dateFrom) {
    const fromDt = parseFlexibleDate(dateFrom);
    if (fromDt && dt < fromDt) return false;
  }
  if (dateTo) {
    const toDt = parseFlexibleDate(dateTo);
    if (toDt) {
      toDt.setHours(23, 59, 59, 999);
      if (dt > toDt) return false;
    }
  }
  if (fy && fy !== "all") {
    const parts = fy.split("-");
    if (parts.length === 2) {
      const startYr = 2e3 + Number(parts[0]);
      const endYr = 2e3 + Number(parts[1]);
      const fyStart = new Date(startYr, 3, 1);
      const fyEnd = new Date(endYr, 2, 31, 23, 59, 59, 999);
      if (dt < fyStart || dt > fyEnd) return false;
    }
  }
  return true;
}
async function handleReportsRoutes(ctx) {
  const { url, method, res } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/notifications" && method === "GET") {
    requireAuth(ctx);
    syncSystemNotifications();
    const db = getDb();
    const rows = db.prepare("SELECT * FROM notifications ORDER BY is_read ASC, created_at DESC LIMIT 80").all();
    const notifications = rows.map((r) => ({
      id: r.id,
      category: r.category,
      severity: r.severity,
      title: r.title,
      message: r.message,
      entityType: r.entity_type,
      entityId: r.entity_id,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at
    }));
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    sendJson(res, 200, { notifications, unreadCount });
    return true;
  }
  const readMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (readMatch && method === "PATCH") {
    requireAuth(ctx);
    const id = decodeURIComponent(readMatch[1]);
    const db = getDb();
    db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ?").run(id);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/notifications/mark-all-read" && method === "POST") {
    requireAuth(ctx);
    const db = getDb();
    db.prepare("UPDATE notifications SET is_read = 1 WHERE is_read = 0").run();
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/dashboard" && method === "GET") {
    requireAuth(ctx);
    syncSystemNotifications();
    const db = getDb();
    const allDocs = db.prepare("SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC").all().map(mapDocumentRow);
    const totalCustomersRow = db.prepare("SELECT COUNT(*) as cnt FROM customers WHERE deleted_at IS NULL").get();
    const quotations = allDocs.filter((d) => d.documentType === "quotation");
    const invoices = allDocs.filter((d) => d.documentType === "invoice");
    const totalQuotations = quotations.length;
    const approvedQuotations = quotations.filter(
      (q) => q.status === "Approved" || q.status === "Completed" || Boolean(q.convertedToId)
    ).length;
    const pendingQuotations = quotations.filter(
      (q) => q.status === "Draft" || q.status === "Sent"
    ).length;
    const convertedQuotations = quotations.filter((q) => Boolean(q.convertedToId)).length;
    const quotationConversionRate = totalQuotations > 0 ? round2(convertedQuotations / totalQuotations * 100) : 0;
    const activeInvoices = invoices.filter(
      (inv) => inv.status !== "Cancelled" && inv.status !== "Rejected"
    );
    const totalInvoices = invoices.length;
    const totalRevenueInvoiced = round2(
      activeInvoices.reduce((s, inv) => s + (inv.paymentSummary?.netInvoiceTotal ?? inv.totalAmount), 0)
    );
    const paymentsReceived = round2(
      activeInvoices.reduce((s, inv) => s + (inv.paymentSummary?.amountReceived ?? 0), 0)
    );
    const outstandingInvoiceAmount = round2(
      activeInvoices.reduce((s, inv) => s + (inv.paymentSummary?.outstandingBalance ?? inv.totalAmount), 0)
    );
    const overdueInvoices = activeInvoices.filter(
      (inv) => inv.paymentSummary?.paymentStatus === "Overdue"
    ).length;
    const amcContracts = db.prepare("SELECT * FROM amc_contracts").all();
    const now = /* @__PURE__ */ new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const in30Days = new Date(today.getTime() + 30 * 864e5);
    let activeAmcs = 0;
    let expiringAmcs = 0;
    for (const c of amcContracts) {
      if (c.status === "Cancelled" || c.status === "Draft") continue;
      const exp = parseFlexibleDate(c.expiry_date);
      if (c.status === "Active" || c.status === "Pending Renewal") {
        activeAmcs++;
      }
      if (exp && exp >= today && exp <= in30Days) {
        expiringAmcs++;
      }
    }
    const openTicketsRow = db.prepare(
      "SELECT COUNT(*) as cnt FROM service_tickets WHERE status IN ('New', 'Assigned', 'In Progress', 'Waiting for Parts')"
    ).get();
    const lowStockRow = db.prepare("SELECT COUNT(*) as cnt FROM inventory_items WHERE is_active = 1 AND current_stock <= minimum_stock").get();
    const unreadNotifRow = db.prepare("SELECT COUNT(*) as cnt FROM notifications WHERE is_read = 0").get();
    const recentHistoryRows = db.prepare(
      `SELECT h.*, d.document_number, d.document_type, d.customer_name
         FROM document_history h
         JOIN documents d ON d.id = h.document_id
         WHERE d.deleted_at IS NULL
         ORDER BY h.id DESC
         LIMIT 15`
    ).all();
    const recentHistory = recentHistoryRows.map((h) => ({
      id: h.id,
      documentId: h.document_id,
      action: h.action,
      previousStatus: h.previous_status,
      newStatus: h.new_status,
      note: h.note,
      createdAt: h.created_at,
      documentNumber: h.document_number,
      documentType: h.document_type,
      customerName: h.customer_name
    }));
    sendJson(res, 200, {
      totalCustomers: totalCustomersRow.cnt,
      totalQuotations,
      approvedQuotations,
      pendingQuotations,
      quotationConversionRate,
      totalInvoices,
      totalRevenueInvoiced,
      paymentsReceived,
      outstandingInvoiceAmount,
      overdueInvoices,
      activeAmcs,
      expiringAmcs,
      openServiceTickets: openTicketsRow.cnt,
      lowStockItems: lowStockRow.cnt,
      unreadNotifications: unreadNotifRow.cnt,
      recentDocuments: allDocs.slice(0, 10),
      recentHistory
    });
    return true;
  }
  if (pathname === "/api/reports" && method === "GET") {
    requireRole(ctx, ["Administrator", "Manager"]);
    const dateFrom = url.searchParams.get("dateFrom") || "";
    const dateTo = url.searchParams.get("dateTo") || "";
    const fy = url.searchParams.get("financialYear") || "all";
    const customerId = url.searchParams.get("customerId") || "";
    const db = getDb();
    const allDocs = db.prepare("SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC").all().map(mapDocumentRow).filter((d) => {
      if (customerId && d.customerId !== customerId) return false;
      return isWithinFilters(d.documentDate, d.createdAt, dateFrom, dateTo, fy);
    });
    const quotes = allDocs.filter((d) => d.documentType === "quotation");
    const invoices = allDocs.filter((d) => d.documentType === "invoice");
    const monthlyQuoteMap = {};
    for (const q of quotes) {
      const dt = parseFlexibleDate(q.documentDate) || new Date(q.createdAt);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      if (!monthlyQuoteMap[key]) monthlyQuoteMap[key] = { month: key, count: 0, approved: 0, totalValue: 0 };
      monthlyQuoteMap[key].count++;
      if (q.status === "Approved" || q.status === "Completed") monthlyQuoteMap[key].approved++;
      monthlyQuoteMap[key].totalValue = round2(monthlyQuoteMap[key].totalValue + q.totalAmount);
    }
    const monthlyInvMap = {};
    for (const inv of invoices.filter((i) => i.status !== "Cancelled" && i.status !== "Rejected")) {
      const dt = parseFlexibleDate(inv.documentDate) || new Date(inv.createdAt);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      if (!monthlyInvMap[key]) {
        monthlyInvMap[key] = { month: key, count: 0, taxableValue: 0, gstAmount: 0, totalValue: 0, collected: 0 };
      }
      monthlyInvMap[key].count++;
      const netTotal = inv.paymentSummary?.netInvoiceTotal ?? inv.totalAmount;
      const taxable = round2(netTotal - inv.gstAmount);
      monthlyInvMap[key].taxableValue = round2(monthlyInvMap[key].taxableValue + taxable);
      monthlyInvMap[key].gstAmount = round2(monthlyInvMap[key].gstAmount + inv.gstAmount);
      monthlyInvMap[key].totalValue = round2(monthlyInvMap[key].totalValue + netTotal);
      monthlyInvMap[key].collected = round2(monthlyInvMap[key].collected + (inv.paymentSummary?.amountReceived ?? 0));
    }
    const custSalesMap = {};
    for (const d of allDocs) {
      const key = d.customerId || d.customerName || "Unassigned";
      if (!custSalesMap[key]) {
        custSalesMap[key] = {
          customerId: d.customerId || "",
          customerName: d.customerName || "Unassigned",
          quotationCount: 0,
          invoiceCount: 0,
          totalInvoiced: 0,
          paymentsReceived: 0,
          outstandingAmount: 0
        };
      }
      if (d.documentType === "quotation") custSalesMap[key].quotationCount++;
      if (d.documentType === "invoice" && d.status !== "Cancelled" && d.status !== "Rejected") {
        custSalesMap[key].invoiceCount++;
        custSalesMap[key].totalInvoiced = round2(
          custSalesMap[key].totalInvoiced + (d.paymentSummary?.netInvoiceTotal ?? d.totalAmount)
        );
        custSalesMap[key].paymentsReceived = round2(
          custSalesMap[key].paymentsReceived + (d.paymentSummary?.amountReceived ?? 0)
        );
        custSalesMap[key].outstandingAmount = round2(
          custSalesMap[key].outstandingAmount + (d.paymentSummary?.outstandingBalance ?? d.totalAmount)
        );
      }
    }
    const outstandingInvoices = invoices.filter(
      (inv) => inv.status !== "Cancelled" && inv.status !== "Rejected" && (inv.paymentSummary?.outstandingBalance ?? 0) > 0.01
    ).map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.documentNumber,
      customerName: inv.customerName,
      documentDate: inv.documentDate,
      dueDate: inv.dueDate || "-",
      invoiceTotal: inv.paymentSummary?.netInvoiceTotal ?? inv.totalAmount,
      amountReceived: inv.paymentSummary?.amountReceived ?? 0,
      outstandingBalance: inv.paymentSummary?.outstandingBalance ?? inv.totalAmount,
      paymentStatus: inv.paymentSummary?.paymentStatus ?? "Unpaid"
    }));
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let totalGst = 0;
    for (const inv of invoices.filter((i) => i.status !== "Cancelled" && i.status !== "Rejected")) {
      const g = inv.gstDetails;
      const taxableVal = g?.subtotal !== void 0 && g?.subtotal !== null ? Number(g.subtotal) : Math.max(0, round2(inv.totalAmount - inv.gstAmount));
      totalTaxable = round2(totalTaxable + taxableVal);
      const hasSplit = g?.cgstAmount !== void 0 || g?.sgstAmount !== void 0 || g?.igstAmount !== void 0;
      if (hasSplit) {
        totalCgst = round2(totalCgst + (Number(g.cgstAmount) || 0));
        totalSgst = round2(totalSgst + (Number(g.sgstAmount) || 0));
        totalIgst = round2(totalIgst + (Number(g.igstAmount) || 0));
      } else if (g?.isInterState) {
        totalIgst = round2(totalIgst + inv.gstAmount);
      } else {
        const half = round2(inv.gstAmount / 2);
        totalCgst = round2(totalCgst + half);
        totalSgst = round2(totalSgst + round2(inv.gstAmount - half));
      }
      totalGst = round2(totalGst + inv.gstAmount);
    }
    const amcContracts = db.prepare("SELECT * FROM amc_contracts ORDER BY expiry_date ASC").all().filter((c) => {
      if (customerId && c.customer_id !== customerId) return false;
      return isWithinFilters(c.start_date, c.created_at, dateFrom, dateTo, fy);
    });
    const amcRevenue = {
      totalContracts: amcContracts.length,
      activeContracts: amcContracts.filter((c) => c.status === "Active" || c.status === "Pending Renewal").length,
      contractValueSubtotal: round2(amcContracts.reduce((s, c) => s + (Number(c.contract_value) || 0), 0)),
      totalGst: round2(amcContracts.reduce((s, c) => s + (Number(c.gst_amount) || 0), 0)),
      totalAmcValue: round2(amcContracts.reduce((s, c) => s + (Number(c.total_value) || 0), 0))
    };
    const now = /* @__PURE__ */ new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const amcExpiryList = amcContracts.map((c) => {
      const exp = parseFlexibleDate(c.expiry_date);
      const daysRemaining = exp ? Math.ceil((exp.getTime() - today.getTime()) / 864e5) : null;
      return {
        id: c.id,
        amcNumber: c.amc_number,
        customerName: c.customer_name,
        capacityLabel: c.capacity_label,
        startDate: c.start_date,
        expiryDate: c.expiry_date,
        totalValue: round2(Number(c.total_value) || 0),
        status: c.status,
        daysRemaining
      };
    });
    const tickets = db.prepare("SELECT * FROM service_tickets ORDER BY created_at DESC").all().filter((t) => {
      if (customerId && t.customer_id !== customerId) return false;
      return isWithinFilters(t.complaint_date, t.created_at, dateFrom, dateTo, fy);
    });
    const servicePerformance = {
      totalTickets: tickets.length,
      openTickets: tickets.filter((t) => !["Resolved", "Closed"].includes(t.status)).length,
      resolvedTickets: tickets.filter((t) => ["Resolved", "Closed"].includes(t.status)).length,
      criticalTickets: tickets.filter((t) => t.priority === "Critical" || t.priority === "High").length,
      byStatus: ["New", "Assigned", "In Progress", "Waiting for Parts", "Resolved", "Closed"].map((st) => ({
        status: st,
        count: tickets.filter((t) => t.status === st).length
      }))
    };
    const invItems = db.prepare("SELECT * FROM inventory_items WHERE is_active = 1 ORDER BY item_name ASC").all();
    const inventorySummary = {
      totalItems: invItems.length,
      lowStockItems: invItems.filter((i) => Number(i.current_stock) <= Number(i.minimum_stock)).length,
      totalPurchaseValuation: round2(
        invItems.reduce((s, i) => s + (Number(i.current_stock) || 0) * (Number(i.purchase_price) || 0), 0)
      ),
      totalSellingValuation: round2(
        invItems.reduce((s, i) => s + (Number(i.current_stock) || 0) * (Number(i.selling_price) || 0), 0)
      ),
      items: invItems.map((i) => ({
        itemCode: i.item_code,
        itemName: i.item_name,
        category: i.category,
        currentStock: Number(i.current_stock),
        minimumStock: Number(i.minimum_stock),
        unit: i.unit,
        purchaseValue: round2((Number(i.current_stock) || 0) * (Number(i.purchase_price) || 0)),
        sellingValue: round2((Number(i.current_stock) || 0) * (Number(i.selling_price) || 0))
      }))
    };
    sendJson(res, 200, {
      monthlyQuotations: Object.values(monthlyQuoteMap).sort((a, b) => a.month.localeCompare(b.month)),
      monthlyInvoices: Object.values(monthlyInvMap).sort((a, b) => a.month.localeCompare(b.month)),
      customerSales: Object.values(custSalesMap).sort((a, b) => b.totalInvoiced - a.totalInvoiced),
      outstandingPayments: outstandingInvoices,
      gstSummary: { totalTaxable, totalCgst, totalSgst, totalIgst, totalGst },
      amcRevenue,
      amcExpiryList,
      servicePerformance,
      inventorySummary
    });
    return true;
  }
  return false;
}

// server/index.ts
var PORT = Number(process.env.PORT || 3001);
var HOST = process.env.HOST || "127.0.0.1";
var DIST_DIR = path5.resolve(process.cwd(), "dist");
var CSRF_EXEMPT_PATHS = /* @__PURE__ */ new Set(["/api/auth/login", "/api/auth/setup", "/api/auth/logout"]);
var MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};
function applySecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
}
function serveStatic(res, urlObj) {
  if (!fs6.existsSync(DIST_DIR)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Frontend build not found. Run npm run build first, or use Vite dev server.");
    return;
  }
  let relPath;
  try {
    relPath = decodeURIComponent(urlObj.pathname);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }
  if (relPath === "/") relPath = "/index.html";
  const safePath = path5.normalize(path5.join(DIST_DIR, relPath));
  if (!safePath.startsWith(DIST_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }
  let filePath = safePath;
  if (!fs6.existsSync(filePath) || fs6.statSync(filePath).isDirectory()) {
    filePath = path5.join(DIST_DIR, "index.html");
  }
  const ext = path5.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=86400"
  });
  fs6.createReadStream(filePath).pipe(res);
}
async function routeApiRequest(ctx) {
  const { url, method, res, ip } = ctx;
  if (!checkRateLimit(`api:${ip}`, 300, 60 * 1e3)) {
    throw new HttpError(429, "Rate limit exceeded. Please slow down requests.");
  }
  if (url.pathname === "/api/health" && method === "GET") {
    const dbHealth = getDatabaseHealth();
    const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
    if (isProd && !dbHealth.connected) {
      sendJson(res, 503, {
        ok: false,
        service: "craft-comfort-hvac",
        environment: "production",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        database: dbHealth,
        error: dbHealth.error || "Production database unavailable"
      });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      service: "craft-comfort-hvac",
      environment: process.env.NODE_ENV || "development",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      database: dbHealth
    });
    return;
  }
  if (ctx.user && !CSRF_EXEMPT_PATHS.has(url.pathname) && method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    if (!verifyCsrfHeader(ctx)) {
      throw new HttpError(403, "CSRF validation failed. Please refresh and try again.");
    }
  }
  const handlers = [
    handleAuthRoutes,
    handleAdminRoutes,
    handleCrmRoutes,
    handleDocumentRoutes,
    handleFinanceRoutes,
    handleAmcRoutes,
    handleServiceRoutes,
    handleInventoryRoutes,
    handleReportsRoutes
  ];
  for (const handler2 of handlers) {
    if (await handler2(ctx)) {
      return;
    }
  }
  sendJson(res, 404, { error: "API route not found" });
}
var isServerlessInitialized = false;
async function ensureServerlessInitialized() {
  if (!isServerlessInitialized) {
    const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
    if (!isProd) {
      try {
        await runMigrations();
        seedAdminFromEnvIfEmpty();
      } catch (err) {
        console.error("[Craft Comfort API] Local initialization error:", err?.message || err);
      }
    }
    isServerlessInitialized = true;
  }
}
async function handleApiRequest(req, res) {
  applySecurityHeaders(res);
  await ensureServerlessInitialized();
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const method = req.method || "GET";
    const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
    if (isProd && url.pathname !== "/api/health" && !getDatabaseHealth().connected) {
      sendJson(res, 503, {
        error: "Production database unavailable. Supabase PostgreSQL connection is required. Ephemeral SQLite storage is strictly disabled.",
        code: "DATABASE_UNAVAILABLE"
      });
      return;
    }
    const ip = getClientIp(req);
    const sessionInfo = resolveSession(req);
    const ctx = {
      req,
      res,
      url,
      method,
      ip,
      user: sessionInfo.user,
      csrfToken: sessionInfo.csrfToken,
      sessionId: sessionInfo.sessionId
    };
    await routeApiRequest(ctx);
  } catch (err) {
    const statusCode = Number(err?.statusCode) || 500;
    if (statusCode >= 500) {
      console.error("[Craft Comfort API Error]", err?.message || err);
    }
    if (!res.headersSent) {
      const safeMessage = statusCode >= 500 ? "An unexpected internal error occurred. Please try again." : err?.message || "Request failed";
      sendJson(res, statusCode, { error: safeMessage });
    }
  }
}
async function initializeServerApp() {
  await runMigrations();
  seedAdminFromEnvIfEmpty();
  const server = http.createServer(async (req, res) => {
    applySecurityHeaders(res);
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
      if (url.pathname.startsWith("/api/")) {
        await handleApiRequest(req, res);
        return;
      }
      serveStatic(res, url);
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      if (!res.headersSent) {
        sendJson(res, statusCode, { error: err?.message || "Request failed" });
      }
    }
  });
  return server;
}
var isMainModule = Boolean(
  process.argv[1] && (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1].endsWith("index.ts") || process.argv[1].endsWith("server.ts"))
);
if (isMainModule) {
  initializeServerApp().then((server) => {
    startBackupScheduler();
    server.listen(PORT, HOST, () => {
      console.log(`[Craft Comfort API] Enterprise SQLite Server listening on http://${HOST}:${PORT}`);
    });
    const shutdown = () => {
      stopBackupScheduler();
      server.close(() => {
        closeDb();
        process.exit(0);
      });
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  }).catch((err) => {
    console.error("[Craft Comfort API] Fatal startup failure:", err);
    process.exit(1);
  });
}

// server/serverlessHandler.ts
async function handler(req, res) {
  await handleApiRequest(req, res);
}
export {
  handler as default
};
