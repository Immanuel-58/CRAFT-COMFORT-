import crypto from 'node:crypto';
import {
  bumpSequencePast,
  getDb,
  getNextAvailableDocumentNumber,
  runInTransaction,
} from '../db.ts';
import { logAudit, requireAuth, requireRole } from '../auth.ts';
import { HttpError, readJsonBody, round2, sendJson } from '../httpUtils.ts';
import type { RequestContext } from '../types.ts';

function mapPaymentRow(row: any) {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number || '',
    customerId: row.customer_id,
    customerName: row.customer_name || '',
    paymentDate: row.payment_date,
    amount: round2(Number(row.amount) || 0),
    paymentMethod: row.payment_method,
    referenceNumber: row.reference_number || '',
    notes: row.notes || '',
    recordedBy: row.recorded_by || null,
    createdAt: row.created_at,
  };
}

function mapAdjustmentNoteRow(row: any) {
  return {
    id: row.id,
    noteNumber: row.note_number,
    noteType: row.note_type,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number || '',
    customerId: row.customer_id,
    customerName: row.customer_name || '',
    noteDate: row.note_date,
    reason: row.reason,
    subtotal: round2(Number(row.subtotal) || 0),
    gstAmount: round2(Number(row.gst_amount) || 0),
    totalAmount: round2(Number(row.total_amount) || 0),
    isInterState: Boolean(row.is_inter_state),
    items: (() => {
      try {
        return JSON.parse(row.items_json || '[]');
      } catch {
        return [];
      }
    })(),
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export async function handleFinanceRoutes(ctx: RequestContext): Promise<boolean> {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;

  // Payments
  if (pathname === '/api/payments') {
    if (method === 'GET') {
      requireAuth(ctx);
      const invoiceId = url.searchParams.get('invoiceId') || '';
      const customerId = url.searchParams.get('customerId') || '';
      const db = getDb();

      const rows = db
        .prepare(
          `SELECT p.*, d.document_number AS invoice_number, d.customer_name
           FROM payments p
           JOIN documents d ON d.id = p.invoice_id
           WHERE d.deleted_at IS NULL
           ORDER BY p.payment_date DESC, p.created_at DESC`
        )
        .all() as any[];

      let list = rows.map(mapPaymentRow);
      if (invoiceId) list = list.filter(p => p.invoiceId === invoiceId);
      if (customerId) list = list.filter(p => p.customerId === customerId);

      sendJson(res, 200, list);
      return true;
    }

    if (method === 'POST') {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const invoiceId = String(body.invoiceId || '').trim();
      const amount = round2(Number(body.amount));
      const paymentDate = String(body.paymentDate || '').trim();
      const paymentMethod = String(body.paymentMethod || 'NEFT / RTGS').trim();
      const referenceNumber = String(body.referenceNumber || '').trim();
      const notes = String(body.notes || '').trim();

      if (!invoiceId) throw new HttpError(400, 'invoiceId is required');
      if (!paymentDate) throw new HttpError(400, 'paymentDate is required');
      if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'Payment amount must be greater than 0');

      const db = getDb();
      const id = `PAY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();
      let invoiceNumber = '';

      runInTransaction(() => {
        const inv = db
          .prepare("SELECT * FROM documents WHERE id = ? AND document_type = 'invoice' AND deleted_at IS NULL")
          .get(invoiceId) as any;
        if (!inv) throw new HttpError(404, 'Tax invoice not found');
        if (inv.status === 'Cancelled' || inv.status === 'Rejected') {
          throw new HttpError(400, 'Cannot record payment against a cancelled or rejected invoice.');
        }

        const paidRow = db
          .prepare('SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE invoice_id = ?')
          .get(invoiceId) as { total_paid: number };
        const adjRow = db
          .prepare(
            `SELECT COALESCE(SUM(CASE WHEN note_type = 'credit_note' THEN -total_amount ELSE total_amount END), 0) AS net_adj
             FROM adjustment_notes WHERE invoice_id = ? AND status != 'Cancelled'`
          )
          .get(invoiceId) as { net_adj: number };

        const netTotal = Math.max(0, round2(Number(inv.total_amount) + Number(adjRow.net_adj)));
        const alreadyPaid = round2(Number(paidRow.total_paid));
        const remaining = round2(netTotal - alreadyPaid);

        if (amount > remaining + 0.01) {
          throw new HttpError(
            400,
            `Payment amount ₹${amount} exceeds remaining invoice balance ₹${Math.max(0, remaining)}.`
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
          `Recorded payment ${id}: ₹${amount} via ${paymentMethod}${referenceNumber ? ` (Ref: ${referenceNumber})` : ''}`,
          now
        );
      });

      logAudit(user, 'payment_recorded', 'payment', id, { invoiceId, invoiceNumber, amount }, ip);
      const created = db
        .prepare(
          `SELECT p.*, d.document_number AS invoice_number, d.customer_name
           FROM payments p
           JOIN documents d ON d.id = p.invoice_id
           WHERE p.id = ?`
        )
        .get(id);
      sendJson(res, 201, mapPaymentRow(created));
      return true;
    }
  }

  const payDeleteMatch = pathname.match(/^\/api\/payments\/([^/]+)$/);
  if (payDeleteMatch && method === 'DELETE') {
    const admin = requireRole(ctx, ['Administrator']);
    const id = decodeURIComponent(payDeleteMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM payments WHERE id = ?').get(id) as any;
    if (!existing) throw new HttpError(404, 'Payment record not found');

    runInTransaction(() => {
      db.prepare('DELETE FROM payments WHERE id = ?').run(id);
      db.prepare(
        `INSERT INTO document_history (document_id, action, note, created_at)
         VALUES (?, 'payment_deleted', ?, ?)`
      ).run(existing.invoice_id, `Payment ${id} (₹${existing.amount}) removed by ${admin.username}`, new Date().toISOString());
    });

    logAudit(admin, 'payment_deleted', 'payment', id, { invoiceId: existing.invoice_id, amount: existing.amount }, ip);
    sendJson(res, 200, { deleted: true, id });
    return true;
  }

  // Credit Notes & Debit Notes
  if (pathname === '/api/adjustment-notes') {
    if (method === 'GET') {
      requireAuth(ctx);
      const invoiceId = url.searchParams.get('invoiceId') || '';
      const customerId = url.searchParams.get('customerId') || '';
      const db = getDb();
      const rows = db
        .prepare(
          `SELECT a.*, d.document_number AS invoice_number
           FROM adjustment_notes a
           JOIN documents d ON d.id = a.invoice_id
           WHERE d.deleted_at IS NULL
           ORDER BY a.created_at DESC`
        )
        .all() as any[];

      let list = rows.map(mapAdjustmentNoteRow);
      if (invoiceId) list = list.filter(a => a.invoiceId === invoiceId);
      if (customerId) list = list.filter(a => a.customerId === customerId);
      sendJson(res, 200, list);
      return true;
    }

    if (method === 'POST') {
      const user = requireRole(ctx, ['Administrator', 'Manager']);
      const body = await readJsonBody(req);
      const noteType = String(body.noteType || '') as 'credit_note' | 'debit_note';
      const invoiceId = String(body.invoiceId || '').trim();
      const noteDate = String(body.noteDate || '').trim();
      const reason = String(body.reason || '').trim();
      const items = Array.isArray(body.items) ? body.items : [];

      if (noteType !== 'credit_note' && noteType !== 'debit_note') {
        throw new HttpError(400, 'noteType must be credit_note or debit_note');
      }
      if (!invoiceId || !noteDate || !reason) {
        throw new HttpError(400, 'invoiceId, noteDate, and reason are required');
      }

      const db = getDb();
      const inv = db
        .prepare("SELECT * FROM documents WHERE id = ? AND document_type = 'invoice' AND deleted_at IS NULL")
        .get(invoiceId) as any;
      if (!inv) throw new HttpError(404, 'Target invoice not found');
      if (inv.status === 'Cancelled' || inv.status === 'Rejected') {
        throw new HttpError(400, 'Cannot issue Credit/Debit Note against a cancelled or rejected invoice.');
      }

      let subtotal = 0;
      let gstAmount = 0;
      const normalizedItems = items.map((item: any, idx: number) => {
        const qty =
          item.quantity !== undefined && item.quantity !== null && String(item.quantity) !== ''
            ? Number(item.quantity)
            : 1;
        const rate = round2(Number(item.rate) || 0);
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate < 0) {
          throw new HttpError(400, 'Adjustment item quantity must be positive and rate cannot be negative.');
        }
        const rawGstRate = item.gstRate;
        const gstRate =
          rawGstRate !== undefined && rawGstRate !== null && String(rawGstRate) !== '' && Number(rawGstRate) >= 0
            ? Number(rawGstRate)
            : 18;
        const lineSub = round2(qty * rate);
        const lineGst = round2((lineSub * gstRate) / 100);
        subtotal = round2(subtotal + lineSub);
        gstAmount = round2(gstAmount + lineGst);
        return {
          sNo: idx + 1,
          description: String(item.description || ''),
          hsn: String(item.hsn || '84151010'),
          gstRate,
          quantity: qty,
          rate,
          amount: lineSub,
        };
      });

      if (normalizedItems.length === 0) {
        subtotal = round2(Number(body.subtotal) || 0);
        gstAmount = round2(Number(body.gstAmount) || 0);
        if (subtotal < 0 || gstAmount < 0) {
          throw new HttpError(400, 'Adjustment subtotal and GST cannot be negative.');
        }
      }

      const totalAmount = round2(subtotal + gstAmount);
      if (totalAmount <= 0) {
        throw new HttpError(400, 'Adjustment note total must be greater than 0');
      }

      const invData = JSON.parse(inv.data_json || '{}');
      const isInterState = Boolean(body.isInterState ?? invData.isInterState);
      const id = `${noteType === 'credit_note' ? 'CN' : 'DN'}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();

      let noteNumber = String(body.noteNumber || '').trim();
      runInTransaction(() => {
        if (!noteNumber) {
          noteNumber = getNextAvailableDocumentNumber(noteType).documentNumber;
        } else {
          const dup = db.prepare('SELECT id FROM adjustment_notes WHERE note_number = ?').get(noteNumber);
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
          `Issued ${noteType === 'credit_note' ? 'Credit Note' : 'Debit Note'} ${noteNumber} for ₹${totalAmount}: ${reason}`,
          now
        );
      });

      logAudit(user, `${noteType}_created`, 'adjustment_note', id, { noteNumber, invoiceId, totalAmount }, ip);
      const created = db
        .prepare(
          `SELECT a.*, d.document_number AS invoice_number
           FROM adjustment_notes a
           JOIN documents d ON d.id = a.invoice_id
           WHERE a.id = ?`
        )
        .get(id);
      sendJson(res, 201, mapAdjustmentNoteRow(created));
      return true;
    }
  }

  const adjCancelMatch = pathname.match(/^\/api\/adjustment-notes\/([^/]+)\/cancel$/);
  if (adjCancelMatch && method === 'PATCH') {
    const user = requireRole(ctx, ['Administrator', 'Manager']);
    const id = decodeURIComponent(adjCancelMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM adjustment_notes WHERE id = ?').get(id) as any;
    if (!existing) throw new HttpError(404, 'Adjustment note not found');

    db.prepare("UPDATE adjustment_notes SET status = 'Cancelled' WHERE id = ?").run(id);
    logAudit(user, 'adjustment_note_cancelled', 'adjustment_note', id, { noteNumber: existing.note_number }, ip);
    sendJson(res, 200, { ok: true, id, status: 'Cancelled' });
    return true;
  }

  return false;
}
