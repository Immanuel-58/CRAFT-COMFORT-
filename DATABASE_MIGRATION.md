# Craft Comfort HVAC — SQLite to Supabase PostgreSQL Migration Guide

**Project:** Craft Comfort HVAC Business Management Application  
**Source Database:** Local SQLite (`data/craft_comfort.db`)  
**Destination Database:** Supabase PostgreSQL  
**Supabase Project Reference:** `davxrgngdzfhaeutbfgn`  
**Supabase Project URL:** `https://davxrgngdzfhaeutbfgn.supabase.co`  
**Migration Date:** November 28, 2026  

---

## 1. Migration Overview & Protection of Existing Data

This guide documents the idempotent, non-destructive migration of all production business records from the local SQLite database to Supabase Cloud PostgreSQL.

### Strict Data Protection Rules Followed:
1. **Pre-Migration Safety Snapshot:** A native SQLite backup was generated before beginning:
   - Primary: `data/craft_comfort_PROD_SAFETY_BACKUP_PRE_MIGRATION.db` (282,624 bytes)
   - Secondary: `data/backups/craft_comfort_PROD_SAFETY_BACKUP_PRE_MIGRATION.db`
   - Integrity: Verified with `PRAGMA integrity_check: ok`.
2. **Zero Modification to Source:** The source database `data/craft_comfort.db` is opened in strictly read-only mode during migration.
3. **Preservation of Document Numbering & Sequences:** Historical sequences (`CC 26-27/001`, `01/CC/2026-27`, `CC-AMC-26-27/01`, `SVC-26-27-001`) and sequence counters are fully preserved in `document_sequences`.
4. **Preservation of Financial Precision:** Financial amounts (`total_amount`, `gst_amount`, `discount_amount`, `contract_value`) are mapped to PostgreSQL `NUMERIC(15,2)` to eliminate floating-point drift.
5. **No Sample Data in Production:** Only actual customer records (`Apollo Hospital Kakinada`, `Nagarjuna Fertilizers NFCL`) are migrated; sample or demo records are strictly prohibited.

---

## 2. PostgreSQL Schema Architecture

The PostgreSQL schema is declared in `supabase/migrations/20261128000001_initial_schema.sql` and covers all 18 tables:

| # | PostgreSQL Table | Primary Key | Key Constraints / Indexes |
| :-: | :--- | :--- | :--- |
| **1** | `users` | `id TEXT` | `username UNIQUE`, role check (`Administrator`, `Manager`, `Staff`), Argon2id password hash |
| **2** | `sessions` | `id TEXT` | `token_hash UNIQUE`, `user_id FK CASCADE`, `expires_at TIMESTAMPTZ` |
| **3** | `audit_logs` | `id BIGSERIAL` | `actor_user_id`, `action`, `entity_type`, `entity_id`, `created_at` index |
| **4** | `company_settings` | `id INTEGER` | Singleton (`id = 1`), `data_json TEXT`, `updated_at` |
| **5** | `customers` | `id TEXT` | `name` index, `deleted_at` index, GSTIN, PAN, state code |
| **6** | `documents` | `id TEXT` | `document_number UNIQUE`, `customer_id FK`, `status` index, `parent_document_id FK` |
| **7** | `document_revisions` | `id BIGSERIAL` | `document_id FK CASCADE`, `revision_number`, `total_amount NUMERIC(15,2)` |
| **8** | `document_sequences` | `doc_type TEXT` | `doc_type PK` (`quotation`, `invoice`, `amc`, `service_ticket`, etc.), `next_number` |
| **9** | `payments` | `id TEXT` | `invoice_id FK CASCADE`, `customer_id FK`, `amount > 0` |
| **10** | `adjustment_notes` | `id TEXT` | `note_number UNIQUE`, `invoice_id FK CASCADE`, `subtotal NUMERIC(15,2)` |
| **11** | `amc_contracts` | `id TEXT` | `amc_number UNIQUE`, `customer_id FK`, `expiry_date` index |
| **12** | `amc_visits` | `id TEXT` | `contract_id FK CASCADE`, `visit_number`, `scheduled_date` index |
| **13** | `service_tickets` | `id TEXT` | `ticket_number UNIQUE`, `customer_id FK`, `status` index |
| **14** | `inventory_items` | `id TEXT` | `item_code UNIQUE`, `current_stock NUMERIC(12,2)`, `minimum_stock` |
| **15** | `stock_movements` | `id TEXT` | `item_id FK CASCADE`, `movement_type` check, `quantity NUMERIC(12,2)` |
| **16** | `notifications` | `id TEXT` | `rule_key UNIQUE`, `severity` check, `is_read` index |
| **17** | `backup_history` | `id TEXT` | `filename`, `file_path`, `checksum`, `integrity_status` |
| **18** | `backup_settings` | `id INTEGER` | Singleton (`id = 1`), `auto_daily_enabled`, `retention_days` |

---

## 3. Row Level Security (RLS) Implementation

All 18 tables have Row Level Security enabled (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`).

- **Server-Side API (`service_role`):** Full read/write access granted to the `service_role` role. All API routes enforce user authentication and role-based permissions (`Administrator`, `Manager`, `Staff`) in application logic before executing queries.
- **Client-Side (Anon Key):** Anonymous public direct read/write access to internal business tables is restricted by default.

---

## 4. Migration Execution Instructions

### Prerequisites
1. Node.js v24+ or v26+ installed.
2. Obtain the Supabase connection string from the Supabase Dashboard:
   - Navigate to **Project Settings → Database → Connection string → URI (Connection Pooling / Transaction Mode, port 6543)**.
   - Example: `postgresql://postgres.[REF]:[DB_PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?sslmode=require`

### Step 1: Run the Schema & Data Migration
Set `DATABASE_URL` in your terminal or `.env` and run the migration runner:
```bash
# In PowerShell:
$env:DATABASE_URL = "postgresql://postgres.davxrgngdzfhaeutbfgn:[YOUR-PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
node scripts/migrate_sqlite_to_supabase.ts
```

The script will automatically:
1. Apply `supabase/migrations/20261128000001_initial_schema.sql` to Supabase PostgreSQL.
2. Transfer all existing records with `ON CONFLICT DO UPDATE / DO NOTHING`.
3. Output the table-by-table record count reconciliation table.

---

## 5. Post-Migration Verification & Reconciliation

The migration script compares source SQLite counts with destination PostgreSQL counts:

```
=== VERIFICATION & RECONCILIATION SUMMARY ===
Table company_settings     | Source:    1 | Destination:    1 | MATCH
Table document_sequences   | Source:    7 | Destination:    7 | MATCH
Table users                | Source:    1 | Destination:    1 | MATCH
Table customers            | Source:    2 | Destination:    2 | MATCH
Table documents            | Source:    2 | Destination:    2 | MATCH
Table amc_contracts        | Source:    1 | Destination:    1 | MATCH
Table amc_visits           | Source:    4 | Destination:    4 | MATCH
Table service_tickets      | Source:    1 | Destination:    1 | MATCH
Table inventory_items      | Source:    1 | Destination:    1 | MATCH
Table stock_movements      | Source:    0 | Destination:    0 | MATCH
Table audit_logs           | Source:    2 | Destination:    2 | MATCH
```

### Financial Reconciliation Checks
Verify that document totals match identically between SQLite and PostgreSQL:
```sql
-- Run in Supabase SQL Editor:
SELECT document_number, total_amount, gst_amount, status
FROM documents
ORDER BY document_date;
```
Expected:
- `CC 26-27/001`: Total `248000.00`, GST `37830.51`, Status `Approved`
- `01/CC/2026-27`: Total `248000.00`, GST `37830.51`, Status `Draft`

---

## 6. Rollback & Disaster Recovery Strategy

If an unexpected error occurs during migration or cloud deployment:
1. **Source Preservation:** The original SQLite database at `data/craft_comfort.db` and the safety snapshot at `data/craft_comfort_PROD_SAFETY_BACKUP_PRE_MIGRATION.db` are completely intact and were never modified.
2. **Immediate Local Rollback:**
   ```bash
   npm start
   ```
   The local Node.js application will continue running on SQLite without any data loss.
3. **Database Restore:** To restore SQLite from the safety backup at any time:
   ```bash
   node -e "import fs from 'node:fs'; fs.copyFileSync('data/craft_comfort_PROD_SAFETY_BACKUP_PRE_MIGRATION.db', 'data/craft_comfort.db'); console.log('Restored SQLite successfully.');"
   ```
