import crypto from 'node:crypto';
import { getDb } from './db.ts';
import { parseFlexibleDate } from './httpUtils.ts';

function upsertNotification(
  ruleKey: string,
  category: string,
  severity: 'info' | 'warning' | 'critical',
  title: string,
  message: string,
  entityType: string,
  entityId: string
): void {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM notifications WHERE rule_key = ?').get(ruleKey);
  if (existing) return;

  db.prepare(
    `INSERT INTO notifications (id, rule_key, category, severity, title, message, entity_type, entity_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    ruleKey,
    category,
    severity,
    title,
    message,
    entityType,
    entityId,
    new Date().toISOString()
  );
}

export function createImmediateNotification(
  category: string,
  severity: 'info' | 'warning' | 'critical',
  title: string,
  message: string,
  entityType: string = 'system',
  entityId: string = ''
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO notifications (id, rule_key, category, severity, title, message, entity_type, entity_id, is_read, created_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    category,
    severity,
    title,
    message,
    entityType,
    entityId,
    new Date().toISOString()
  );
}

export function syncSystemNotifications(): void {
  const db = getDb();
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const in7Days = new Date(todayMidnight.getTime() + 7 * 86400000);
  const in15Days = new Date(todayMidnight.getTime() + 15 * 86400000);
  const in30Days = new Date(todayMidnight.getTime() + 30 * 86400000);

  // 1. Quotation expiry checks
  const quotes = db
    .prepare(
      `SELECT id, document_number, customer_name, valid_until, status
       FROM documents
       WHERE document_type = 'quotation' AND deleted_at IS NULL AND status IN ('Draft', 'Sent') AND valid_until IS NOT NULL`
    )
    .all() as any[];

  for (const q of quotes) {
    const exp = parseFlexibleDate(q.valid_until);
    if (!exp) continue;
    if (exp < todayMidnight) {
      upsertNotification(
        `quote-expired-${q.id}`,
        'Quotation Expiry',
        'warning',
        `Quotation ${q.document_number} Expired`,
        `Quotation for ${q.customer_name || 'Customer'} expired on ${q.valid_until}.`,
        'quotation',
        q.id
      );
    } else if (exp <= in7Days) {
      upsertNotification(
        `quote-expiring-${q.id}`,
        'Quotation Expiry',
        'info',
        `Quotation ${q.document_number} Expiring Soon`,
        `Quotation for ${q.customer_name || 'Customer'} is valid until ${q.valid_until}.`,
        'quotation',
        q.id
      );
    }
  }

  // 2. Invoice due dates & overdue receivables
  const invoices = db
    .prepare(
      `SELECT d.id, d.document_number, d.customer_name, d.due_date, d.total_amount, d.status,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = d.id), 0) AS paid_amount,
              COALESCE((SELECT SUM(CASE WHEN a.note_type = 'credit_note' THEN -a.total_amount ELSE a.total_amount END)
                        FROM adjustment_notes a WHERE a.invoice_id = d.id AND a.status != 'Cancelled'), 0) AS adj_net
       FROM documents d
       WHERE d.document_type = 'invoice' AND d.deleted_at IS NULL AND d.status NOT IN ('Cancelled', 'Rejected')`
    )
    .all() as any[];

  for (const inv of invoices) {
    const netTotal = Math.max(0, Number(inv.total_amount) + Number(inv.adj_net));
    const balance = Math.max(0, netTotal - Number(inv.paid_amount));
    if (balance <= 0.01 || !inv.due_date) continue;

    const due = parseFlexibleDate(inv.due_date);
    if (!due) continue;
    if (due < todayMidnight) {
      upsertNotification(
        `inv-overdue-${inv.id}`,
        'Overdue Payment',
        'critical',
        `Invoice ${inv.document_number} Overdue`,
        `${inv.customer_name || 'Customer'} has ₹${balance.toLocaleString('en-IN')} overdue since ${inv.due_date}.`,
        'invoice',
        inv.id
      );
    } else if (due <= in7Days) {
      upsertNotification(
        `inv-due-soon-${inv.id}`,
        'Invoice Due',
        'warning',
        `Invoice ${inv.document_number} Due Soon`,
        `₹${balance.toLocaleString('en-IN')} due from ${inv.customer_name || 'Customer'} on ${inv.due_date}.`,
        'invoice',
        inv.id
      );
    }
  }

  // 3. AMC Contracts expiring & status checks
  const contracts = db
    .prepare("SELECT * FROM amc_contracts WHERE status IN ('Active', 'Pending Renewal', 'Expired')")
    .all() as any[];

  for (const c of contracts) {
    const exp = parseFlexibleDate(c.expiry_date);
    if (!exp) continue;
    if (exp < todayMidnight && c.status !== 'Expired') {
      db.prepare("UPDATE amc_contracts SET status = 'Expired', updated_at = ? WHERE id = ?").run(
        now.toISOString(),
        c.id
      );
      upsertNotification(
        `amc-expired-${c.id}`,
        'AMC Expiry',
        'critical',
        `AMC ${c.amc_number} Expired`,
        `Contract for ${c.customer_name} expired on ${c.expiry_date}. Renewal opportunity available.`,
        'amc_contract',
        c.id
      );
    } else if (exp >= todayMidnight && exp <= in15Days) {
      if (c.status === 'Active') {
        db.prepare("UPDATE amc_contracts SET status = 'Pending Renewal', updated_at = ? WHERE id = ?").run(
          now.toISOString(),
          c.id
        );
      }
      upsertNotification(
        `amc-exp-15-${c.id}`,
        'AMC Expiry',
        'critical',
        `AMC ${c.amc_number} Expiring in ≤15 Days`,
        `Contract for ${c.customer_name} expires on ${c.expiry_date}.`,
        'amc_contract',
        c.id
      );
    } else if (exp > in15Days && exp <= in30Days) {
      upsertNotification(
        `amc-exp-30-${c.id}`,
        'AMC Expiry',
        'warning',
        `AMC ${c.amc_number} Expiring in ≤30 Days`,
        `Contract for ${c.customer_name} expires on ${c.expiry_date}. Prepare renewal offer.`,
        'amc_contract',
        c.id
      );
    }
  }

  // 4. AMC Maintenance Visits (upcoming & overdue)
  const visits = db
    .prepare(
      `SELECT v.*, c.amc_number, c.customer_name
       FROM amc_visits v
       JOIN amc_contracts c ON c.id = v.contract_id
       WHERE v.status IN ('Scheduled', 'Overdue') AND c.status IN ('Active', 'Pending Renewal')`
    )
    .all() as any[];

  for (const v of visits) {
    const sched = parseFlexibleDate(v.scheduled_date);
    if (!sched) continue;
    if (sched < todayMidnight) {
      if (v.status === 'Scheduled') {
        db.prepare("UPDATE amc_visits SET status = 'Overdue', updated_at = ? WHERE id = ?").run(
          now.toISOString(),
          v.id
        );
      }
      upsertNotification(
        `amc-visit-overdue-${v.id}`,
        'AMC Maintenance',
        'critical',
        `Overdue PM Visit #${v.visit_number} (${v.amc_number})`,
        `${v.customer_name} visit scheduled on ${v.scheduled_date} is overdue.`,
        'amc_visit',
        v.contract_id
      );
    } else if (sched <= in15Days) {
      upsertNotification(
        `amc-visit-upcoming-${v.id}`,
        'AMC Maintenance',
        'info',
        `Upcoming PM Visit #${v.visit_number} (${v.amc_number})`,
        `${v.customer_name} scheduled maintenance visit on ${v.scheduled_date}.`,
        'amc_visit',
        v.contract_id
      );
    }
  }

  // 5. Open High/Critical Service Calls
  const tickets = db
    .prepare(
      "SELECT * FROM service_tickets WHERE status IN ('New', 'Assigned', 'In Progress', 'Waiting for Parts') AND priority IN ('High', 'Critical')"
    )
    .all() as any[];

  for (const t of tickets) {
    upsertNotification(
      `svc-open-${t.id}`,
      'Service Call',
      t.priority === 'Critical' ? 'critical' : 'warning',
      `${t.priority} Ticket ${t.ticket_number}`,
      `${t.customer_name}: ${t.complaint_description.slice(0, 90)}`,
      'service_ticket',
      t.id
    );
  }

  // 6. Low Inventory Stock
  const lowItems = db
    .prepare('SELECT * FROM inventory_items WHERE is_active = 1 AND current_stock <= minimum_stock')
    .all() as any[];

  for (const item of lowItems) {
    upsertNotification(
      `inv-low-${item.id}-${item.current_stock}`,
      'Low Inventory',
      item.current_stock <= 0 ? 'critical' : 'warning',
      `Low Stock: ${item.item_name}`,
      `Code ${item.item_code} stock is ${item.current_stock} ${item.unit} (Min: ${item.minimum_stock}).`,
      'inventory_item',
      item.id
    );
  }
}
