-- ============================================================================
-- CRAFT COMFORT HVAC BUSINESS PLATFORM — SUPABASE POSTGRESQL SCHEMA
-- Migration: 20261128000001_initial_schema.sql
-- Project Reference: davxrgngdzfhaeutbfgn
-- ============================================================================

-- 1. Users Table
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
  locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Sessions Table
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- 3. Audit Logs Table
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id TEXT,
  actor_username TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

-- 4. Company Settings Table (Singleton ID=1)
CREATE TABLE IF NOT EXISTS company_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data_json TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Customers Table
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Commercial',
  billing_address TEXT NOT NULL DEFAULT '',
  shipping_address TEXT NOT NULL DEFAULT '',
  gstin TEXT NOT NULL DEFAULT '',
  pan TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'Andhra Pradesh',
  state_code TEXT NOT NULL DEFAULT '37',
  contact_person TEXT NOT NULL DEFAULT '',
  designation TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  secondary_contact TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
CREATE INDEX IF NOT EXISTS idx_customers_deleted ON customers(deleted_at);

-- 6. Documents Table (Quotations, Tax Invoices & AMC)
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  document_number TEXT NOT NULL,
  document_type TEXT NOT NULL CHECK (document_type IN ('quotation', 'invoice', 'amc')),
  UNIQUE(document_type, document_number),
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  document_date TEXT NOT NULL,
  valid_until TEXT,
  due_date TEXT,
  total_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  gst_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  additional_charges NUMERIC(15,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(15,2) NOT NULL DEFAULT 0,
  gst_details_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'Draft',
  revision_number INTEGER NOT NULL DEFAULT 1,
  parent_document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
  converted_to_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
  company_snapshot_json TEXT,
  data_json TEXT NOT NULL,
  created_by TEXT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_docs_type ON documents(document_type);
CREATE INDEX IF NOT EXISTS idx_docs_customer ON documents(customer_id);
CREATE INDEX IF NOT EXISTS idx_docs_status ON documents(status);
CREATE INDEX IF NOT EXISTS idx_docs_parent ON documents(parent_document_id);

-- 7. Document Revisions Table
CREATE TABLE IF NOT EXISTS document_history (
  id SERIAL PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_history_doc ON document_history(document_id);

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Document Revisions Table
CREATE TABLE IF NOT EXISTS document_revisions (
  id BIGSERIAL PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL,
  total_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  data_json TEXT NOT NULL,
  change_summary TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_doc_revisions_doc ON document_revisions(document_id);

-- 8. Document Sequences Table
CREATE TABLE IF NOT EXISTS document_sequences (
  doc_type TEXT PRIMARY KEY CHECK (doc_type IN ('quotation', 'invoice', 'amc', 'service_ticket', 'credit_note', 'debit_note', 'inventory_item')),
  prefix TEXT NOT NULL,
  next_number INTEGER NOT NULL DEFAULT 1,
  financial_year TEXT NOT NULL,
  padding INTEGER NOT NULL DEFAULT 3,
  format_pattern TEXT NOT NULL DEFAULT '{PREFIX}{NUM}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Payments Table
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  payment_date TEXT NOT NULL,
  amount NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL,
  reference_number TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  recorded_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);

-- 10. Adjustment Notes Table (Credit & Debit Notes)
CREATE TABLE IF NOT EXISTS adjustment_notes (
  id TEXT PRIMARY KEY,
  note_number TEXT NOT NULL UNIQUE,
  note_type TEXT NOT NULL CHECK (note_type IN ('credit_note', 'debit_note')),
  invoice_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  note_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  subtotal NUMERIC(15,2) NOT NULL DEFAULT 0,
  gst_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  is_inter_state INTEGER NOT NULL DEFAULT 0,
  items_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'Issued',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_adj_notes_invoice ON adjustment_notes(invoice_id);

-- 11. AMC Contracts Table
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
  contract_value NUMERIC(15,2) NOT NULL DEFAULT 0,
  gst_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_value NUMERIC(15,2) NOT NULL DEFAULT 0,
  payment_terms TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Draft', 'Active', 'Pending Renewal', 'Expired', 'Cancelled')) DEFAULT 'Active',
  renewed_from_id TEXT REFERENCES amc_contracts(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_amc_contracts_customer ON amc_contracts(customer_id);
CREATE INDEX IF NOT EXISTS idx_amc_contracts_expiry ON amc_contracts(expiry_date);

-- 12. AMC Visits Table (Quarterly Visits)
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_amc_visits_contract ON amc_visits(contract_id);
CREATE INDEX IF NOT EXISTS idx_amc_visits_scheduled ON amc_visits(scheduled_date);

-- 13. Service Tickets Table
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
  resolved_at TIMESTAMPTZ,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_service_tickets_customer ON service_tickets(customer_id);
CREATE INDEX IF NOT EXISTS idx_service_tickets_status ON service_tickets(status);

-- 14. Inventory Items Table
CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  item_code TEXT NOT NULL UNIQUE,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Spare Parts',
  manufacturer TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'Nos',
  purchase_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  selling_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18,
  hsn_code TEXT NOT NULL DEFAULT '84159000',
  current_stock NUMERIC(12,2) NOT NULL DEFAULT 0,
  minimum_stock NUMERIC(12,2) NOT NULL DEFAULT 0,
  location TEXT NOT NULL DEFAULT 'Main Warehouse',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_inventory_code ON inventory_items(item_code);

-- 15. Stock Movements Table
CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('Stock In', 'Stock Out', 'Adjustment', 'Purchase', 'Service Consumption')),
  quantity NUMERIC(12,2) NOT NULL,
  previous_stock NUMERIC(12,2) NOT NULL,
  new_stock NUMERIC(12,2) NOT NULL,
  unit_cost NUMERIC(15,2) NOT NULL DEFAULT 0,
  reference_type TEXT,
  reference_id TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements(item_id);

-- 16. Notifications Table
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(is_read);

-- 17. Backup History Table
CREATE TABLE IF NOT EXISTS backup_history (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  file_path TEXT NOT NULL,
  backup_type TEXT NOT NULL CHECK (backup_type IN ('manual', 'scheduled', 'pre_migration')),
  size_bytes BIGINT NOT NULL DEFAULT 0,
  checksum TEXT NOT NULL,
  integrity_status TEXT NOT NULL DEFAULT 'ok',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. Backup Settings Table (Singleton ID=1)
CREATE TABLE IF NOT EXISTS backup_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  auto_daily_enabled INTEGER NOT NULL DEFAULT 1,
  retention_days INTEGER NOT NULL DEFAULT 14,
  last_auto_backup_at TIMESTAMPTZ,
  email_notifications_json TEXT NOT NULL DEFAULT '{"enabled":false,"smtpHost":"","fromAddress":""}'
);

-- Default Backup Settings Seed
INSERT INTO backup_settings (id, auto_daily_enabled, retention_days)
VALUES (1, 1, 14)
ON CONFLICT (id) DO NOTHING;

-- Default Company Profile Seed
INSERT INTO company_settings (id, data_json, updated_at)
VALUES (
  1,
  '{"name":"CRAFT COMFORT","legalEntityName":"CRAFT COMFORT HVAC Solutions","divisionSubtitle":"HVAC Solutions, Air Conditioning, Ventilation System, Fresh Air/Exhaust Systems","serviceDescription":"Supply, Installation & Commissioning of Air Conditioning Systems","address":"09-07-4/2, MD ALI Street, Gandhi nagar, KAKINADA-533004 KAKINADA.Dt.","phone":"9849562336","email":"craftcomfort.kakinada@gmail.com","gstin":"37AMPPP7762B1ZM","pan":"","state":"Andhra Pradesh","stateCode":"37","documentFooter":"Prepared by Craft Comfort HVAC Team","signatureDetails":"Authorized Signatory","bankDetails":{"beneficiaryName":"CRAFT COMFORT","bankName":"ICICI Bank, KAKINADA","accountType":"Current Account","accountNumber":"028005001850","ifscCode":"ICIC0000280","branchAddress":"Suryarao peta, KAKINADA"},"branding":{"mitsubishiLogoUrl":"/assets/mitsubishi_logo_xl.png","stampImageUrl":"/assets/craft_comfort_stamp.png","signatureImageUrl":"","showStamp":true,"showMitsubishiLogo":true,"authorizedSignatoryLabel":"for CRAFT COMFORT HVAC Solutions"}}',
  NOW()
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE adjustment_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE amc_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE amc_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_settings ENABLE ROW LEVEL SECURITY;

-- Allow service_role full access to all tables (bypasses RLS for backend API)
-- Authenticated users policy: Allow authenticated backend service role execution
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS service_role_all ON %I;', tbl);
    EXECUTE format('CREATE POLICY service_role_all ON %I FOR ALL TO service_role USING (true) WITH CHECK (true);', tbl);
  END LOOP;
END
$$;
