import crypto from 'node:crypto';
import { getDb, runInTransaction } from '../db.ts';
import { logAudit, requireAuth, requireRole } from '../auth.ts';
import { HttpError, readJsonBody, round2, sendJson } from '../httpUtils.ts';
import type { RequestContext } from '../types.ts';

export function mapCustomerRow(row: any) {
  return {
    id: row.id,
    name: row.name,
    category: row.category || 'Commercial',
    billingAddress: row.billing_address || '',
    shippingAddress: row.shipping_address || '',
    gstin: row.gstin || '',
    pan: row.pan || '',
    state: row.state || 'Andhra Pradesh',
    stateCode: row.state_code || '37',
    contactPerson: row.contact_person || '',
    designation: row.designation || '',
    phone: row.phone || '',
    email: row.email || '',
    secondaryContact: row.secondary_contact || '',
    city: row.city || '',
    notes: row.notes || '',
    deletedAt: row.deleted_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getCustomerCrmStats(customerId: string) {
  const db = getDb();
  const docs = db
    .prepare(
      `SELECT id, document_type, status, total_amount, updated_at
       FROM documents WHERE customer_id = ? AND deleted_at IS NULL`
    )
    .all(customerId) as any[];

  const quotes = docs.filter(d => d.document_type === 'quotation');
  const invoices = docs.filter(d => d.document_type === 'invoice' && d.status !== 'Cancelled' && d.status !== 'Rejected');

  const totalInvoiced = round2(invoices.reduce((sum, inv) => sum + (Number(inv.total_amount) || 0), 0));

  const paidRow = db
    .prepare(
      `SELECT COALESCE(SUM(p.amount), 0) AS total_paid
       FROM payments p
       JOIN documents d ON d.id = p.invoice_id
       WHERE d.customer_id = ? AND d.deleted_at IS NULL AND d.status NOT IN ('Cancelled', 'Rejected')`
    )
    .get(customerId) as { total_paid: number };

  const adjRow = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN a.note_type = 'credit_note' THEN -a.total_amount ELSE a.total_amount END), 0) AS net_adj
       FROM adjustment_notes a
       JOIN documents d ON d.id = a.invoice_id
       WHERE d.customer_id = ? AND d.deleted_at IS NULL AND a.status != 'Cancelled'`
    )
    .get(customerId) as { net_adj: number };

  const netInvoiced = Math.max(0, round2(totalInvoiced + (Number(adjRow.net_adj) || 0)));
  const totalPaid = round2(Number(paidRow.total_paid) || 0);
  const outstandingBalance = Math.max(0, round2(netInvoiced - totalPaid));

  const amcRow = db
    .prepare("SELECT COUNT(*) as cnt FROM amc_contracts WHERE customer_id = ? AND status IN ('Active', 'Pending Renewal')")
    .get(customerId) as { cnt: number };

  const ticketRow = db
    .prepare("SELECT COUNT(*) as cnt FROM service_tickets WHERE customer_id = ? AND status NOT IN ('Resolved', 'Closed')")
    .get(customerId) as { cnt: number };

  const latestDates = [
    ...docs.map(d => d.updated_at),
  ].filter(Boolean);
  latestDates.sort((a, b) => (a > b ? -1 : 1));

  return {
    totalQuotations: quotes.length,
    approvedQuotations: quotes.filter(q => q.status === 'Approved' || q.status === 'Completed').length,
    totalInvoiced: netInvoiced,
    totalPaid,
    outstandingBalance,
    activeAmcs: amcRow.cnt,
    openTickets: ticketRow.cnt,
    lastInteraction: latestDates[0] || null,
  };
}

export async function handleCrmRoutes(ctx: RequestContext): Promise<boolean> {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;

  // Export Customers CSV
  if (pathname === '/api/customers/export' && method === 'GET') {
    const user = requireAuth(ctx);
    const db = getDb();
    const rows = db.prepare('SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE ASC').all();
    const customers = rows.map(mapCustomerRow);
    const headers = [
      'id',
      'name',
      'category',
      'gstin',
      'pan',
      'contactPerson',
      'designation',
      'phone',
      'email',
      'secondaryContact',
      'city',
      'state',
      'stateCode',
      'billingAddress',
      'shippingAddress',
      'notes',
    ];
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(','),
      ...customers.map(c => headers.map(h => escapeCsv((c as any)[h])).join(',')),
    ];
    logAudit(user, 'customers_exported', 'customer', null, { count: customers.length }, ip);
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="craft-comfort-customers.csv"',
      'Cache-Control': 'no-store',
    });
    res.end(lines.join('\r\n'));
    return true;
  }

  // Import Customers (Administrator / Manager)
  if (pathname === '/api/customers/import' && method === 'POST') {
    const user = requireRole(ctx, ['Administrator', 'Manager']);
    const body = await readJsonBody(req);
    const records = Array.isArray(body.customers) ? body.customers : [];
    if (records.length === 0) {
      throw new HttpError(400, 'No customer records provided for import.');
    }

    const db = getDb();
    const now = new Date().toISOString();
    let importedCount = 0;

    runInTransaction(() => {
      const insertStmt = db.prepare(
        `INSERT INTO customers (
          id, name, category, billing_address, shipping_address, gstin, pan, state, state_code,
          contact_person, designation, phone, email, secondary_contact, city, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const rec of records) {
        const name = String(rec.name || '').trim();
        if (!name) continue;
        const id = `CUST-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        const billing = String(rec.billingAddress || '').trim();
        const shipping = String(rec.shippingAddress || billing).trim();
        insertStmt.run(
          id,
          name,
          String(rec.category || 'Commercial').trim(),
          billing,
          shipping,
          String(rec.gstin || '').trim().toUpperCase(),
          String(rec.pan || '').trim().toUpperCase(),
          String(rec.state || 'Andhra Pradesh').trim(),
          String(rec.stateCode || '37').trim(),
          String(rec.contactPerson || '').trim(),
          String(rec.designation || '').trim(),
          String(rec.phone || '').trim(),
          String(rec.email || '').trim(),
          String(rec.secondaryContact || '').trim(),
          String(rec.city || '').trim(),
          String(rec.notes || '').trim(),
          now,
          now
        );
        importedCount++;
      }
    });

    logAudit(user, 'customers_imported', 'customer', null, { importedCount }, ip);
    sendJson(res, 201, { importedCount });
    return true;
  }

  // Customers Collection
  if (pathname === '/api/customers') {
    if (method === 'GET') {
      const user = requireAuth(ctx);
      const search = (url.searchParams.get('search') || '').trim().toLowerCase();
      const category = (url.searchParams.get('category') || 'all').trim();
      const includeDeleted = url.searchParams.get('includeDeleted') === 'true' && user.role === 'Administrator';

      const db = getDb();
      const sql = includeDeleted
        ? 'SELECT * FROM customers ORDER BY name COLLATE NOCASE ASC'
        : 'SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE ASC';

      const rows = db.prepare(sql).all();
      let customers = rows.map(r => {
        const c = mapCustomerRow(r);
        return {
          ...c,
          crm: getCustomerCrmStats(c.id),
        };
      });

      if (category !== 'all') {
        customers = customers.filter(c => c.category === category);
      }
      if (search) {
        customers = customers.filter(
          c =>
            c.name.toLowerCase().includes(search) ||
            c.gstin.toLowerCase().includes(search) ||
            c.pan.toLowerCase().includes(search) ||
            c.phone.toLowerCase().includes(search) ||
            c.city.toLowerCase().includes(search) ||
            c.contactPerson.toLowerCase().includes(search)
        );
      }

      sendJson(res, 200, customers);
      return true;
    }

    if (method === 'POST') {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      if (!name) {
        throw new HttpError(400, 'Customer name is required');
      }

      const id = `CUST-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();
      const billing = String(body.billingAddress || '').trim();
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
        String(body.category || 'Commercial').trim(),
        billing,
        shipping,
        String(body.gstin || '').trim().toUpperCase(),
        String(body.pan || '').trim().toUpperCase(),
        String(body.state || 'Andhra Pradesh').trim(),
        String(body.stateCode || '37').trim(),
        String(body.contactPerson || '').trim(),
        String(body.designation || '').trim(),
        String(body.phone || '').trim(),
        String(body.email || '').trim(),
        String(body.secondaryContact || '').trim(),
        String(body.city || '').trim(),
        String(body.notes || '').trim(),
        now,
        now
      );

      logAudit(user, 'customer_created', 'customer', id, { name }, ip);
      const created = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
      sendJson(res, 201, { ...mapCustomerRow(created), crm: getCustomerCrmStats(id) });
      return true;
    }
  }

  // Restore Soft-deleted Customer (Administrator ONLY)
  const restoreMatch = pathname.match(/^\/api\/customers\/([^/]+)\/restore$/);
  if (restoreMatch && method === 'POST') {
    const admin = requireRole(ctx, ['Administrator']);
    const id = decodeURIComponent(restoreMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as any;
    if (!existing) throw new HttpError(404, 'Customer not found');

    db.prepare('UPDATE customers SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      id
    );
    logAudit(admin, 'customer_restored', 'customer', id, { name: existing.name }, ip);
    const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    sendJson(res, 200, mapCustomerRow(updated));
    return true;
  }

  // Single Customer
  const custMatch = pathname.match(/^\/api\/customers\/([^/]+)$/);
  if (custMatch) {
    const id = decodeURIComponent(custMatch[1]);
    const db = getDb();

    if (method === 'GET') {
      const user = requireAuth(ctx);
      const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as any;
      if (!row || (row.deleted_at && user.role !== 'Administrator')) {
        throw new HttpError(404, 'Customer not found');
      }

      const docs = db
        .prepare('SELECT * FROM documents WHERE customer_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC')
        .all(id)
        .map((r: any) => ({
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
              return JSON.parse(r.data_json || '{}');
            } catch {
              return {};
            }
          })(),
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        }));

      const payments = db
        .prepare('SELECT * FROM payments WHERE customer_id = ? ORDER BY payment_date DESC')
        .all(id)
        .map((p: any) => ({
          id: p.id,
          invoiceId: p.invoice_id,
          customerId: p.customer_id,
          paymentDate: p.payment_date,
          amount: Number(p.amount) || 0,
          paymentMethod: p.payment_method,
          referenceNumber: p.reference_number,
          notes: p.notes,
          createdAt: p.created_at,
        }));

      const contracts = db
        .prepare('SELECT * FROM amc_contracts WHERE customer_id = ? ORDER BY expiry_date DESC')
        .all(id);

      const tickets = db
        .prepare('SELECT * FROM service_tickets WHERE customer_id = ? ORDER BY created_at DESC')
        .all(id);

      const crmStats = getCustomerCrmStats(id);
      sendJson(res, 200, {
        customer: { ...mapCustomerRow(row), crm: crmStats },
        crm: crmStats,
        documents: docs,
        payments,
        amcContracts: contracts,
        contracts,
        serviceTickets: tickets,
        tickets,
      });
      return true;
    }

    if (method === 'PUT') {
      const user = requireAuth(ctx);
      const existing = db.prepare('SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL').get(id);
      if (!existing) throw new HttpError(404, 'Customer not found');

      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      if (!name) throw new HttpError(400, 'Customer name is required');

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE customers SET
          name = ?, category = ?, billing_address = ?, shipping_address = ?, gstin = ?, pan = ?,
          state = ?, state_code = ?, contact_person = ?, designation = ?, phone = ?, email = ?,
          secondary_contact = ?, city = ?, notes = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        name,
        String(body.category || 'Commercial').trim(),
        String(body.billingAddress || '').trim(),
        String(body.shippingAddress || '').trim(),
        String(body.gstin || '').trim().toUpperCase(),
        String(body.pan || '').trim().toUpperCase(),
        String(body.state || 'Andhra Pradesh').trim(),
        String(body.stateCode || '37').trim(),
        String(body.contactPerson || '').trim(),
        String(body.designation || '').trim(),
        String(body.phone || '').trim(),
        String(body.email || '').trim(),
        String(body.secondaryContact || '').trim(),
        String(body.city || '').trim(),
        String(body.notes || '').trim(),
        now,
        id
      );

      logAudit(user, 'customer_updated', 'customer', id, { name }, ip);
      const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
      sendJson(res, 200, { ...mapCustomerRow(updated), crm: getCustomerCrmStats(id) });
      return true;
    }

    if (method === 'DELETE') {
      const admin = requireRole(ctx, ['Administrator']);
      const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as any;
      if (!existing) throw new HttpError(404, 'Customer not found');

      db.prepare('UPDATE customers SET deleted_at = ?, updated_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        new Date().toISOString(),
        id
      );
      logAudit(admin, 'customer_deleted', 'customer', id, { name: existing.name }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }

  return false;
}
