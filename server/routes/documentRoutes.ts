import crypto from 'node:crypto';
import {
  bumpSequencePast,
  getDb,
  getNextAvailableDocumentNumber,
  runInTransaction,
} from '../db.ts';
import { logAudit, requireAuth, requireRole } from '../auth.ts';
import { HttpError, parseFlexibleDate, readJsonBody, round2, sendJson } from '../httpUtils.ts';
import type { RequestContext } from '../types.ts';

const VALID_DOC_TYPES = new Set(['quotation', 'invoice', 'amc']);
const VALID_STATUSES = new Set(['Draft', 'Sent', 'Approved', 'Rejected', 'Cancelled', 'Completed']);
const PRIVILEGED_STATUSES = new Set(['Approved', 'Rejected', 'Cancelled']);
const ISSUED_STATUSES = new Set(['Sent', 'Approved', 'Completed']);

function computeInvoicePaymentSummary(row: any) {
  if (row.document_type !== 'invoice') return undefined;
  const db = getDb();

  const paidRow = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE invoice_id = ?')
    .get(row.id) as { total_paid: number };

  const adjRow = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN note_type = 'credit_note' THEN -total_amount ELSE total_amount END), 0) AS net_adj
       FROM adjustment_notes WHERE invoice_id = ? AND status != 'Cancelled'`
    )
    .get(row.id) as { net_adj: number };

  const grossAmount = round2(Number(row.total_amount) || 0);
  const netAdjustments = round2(Number(adjRow.net_adj) || 0);
  const netTotal = Math.max(0, round2(grossAmount + netAdjustments));
  const amountReceived = round2(Number(paidRow.total_paid) || 0);
  const outstandingBalance = Math.max(0, round2(netTotal - amountReceived));

  let paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Cancelled' = 'Unpaid';
  if (row.status === 'Cancelled' || row.status === 'Rejected') {
    paymentStatus = 'Cancelled';
  } else if (outstandingBalance <= 0.01 && netTotal > 0) {
    paymentStatus = 'Paid';
  } else if (amountReceived > 0 && outstandingBalance > 0.01) {
    paymentStatus = 'Partially Paid';
  } else if (row.due_date) {
    const due = parseFlexibleDate(row.due_date);
    const today = new Date();
    const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (due && due < todayMidnight && outstandingBalance > 0.01) {
      paymentStatus = 'Overdue';
    }
  }

  return {
    invoiceAmount: grossAmount,
    netAdjustments,
    netInvoiceTotal: netTotal,
    amountReceived,
    outstandingBalance,
    paymentStatus,
  };
}

function safeParseJson<T = Record<string, any>>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapDocumentRow(row: any) {
  const parsedData = safeParseJson<Record<string, any>>(row.data_json, {});
  const parsedGst = safeParseJson<Record<string, any>>(row.gst_details_json, {});
  const companySnapshot = row.company_snapshot_json
    ? safeParseJson<Record<string, any> | null>(row.company_snapshot_json, null)
    : null;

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
    updatedAt: row.updated_at,
  };
}

function getCurrentCompanySnapshotJson(): string {
  const db = getDb();
  const row = db.prepare('SELECT data_json FROM company_settings WHERE id = 1').get() as
    | { data_json: string }
    | undefined;
  return row?.data_json || '{}';
}

function recordDocHistory(
  documentId: string,
  action: string,
  previousStatus: string | null,
  newStatus: string | null,
  note: string | null
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO document_history (document_id, action, previous_status, new_status, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(documentId, action, previousStatus, newStatus, note, new Date().toISOString());
}

export async function handleDocumentRoutes(ctx: RequestContext): Promise<boolean> {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;

  if (pathname === '/api/documents') {
    if (method === 'GET') {
      const user = requireAuth(ctx);
      const search = (url.searchParams.get('search') || '').trim().toLowerCase();
      const docType = url.searchParams.get('documentType') || 'all';
      const status = url.searchParams.get('status') || 'all';
      const customerId = url.searchParams.get('customerId') || '';
      const dateFrom = url.searchParams.get('dateFrom') || '';
      const dateTo = url.searchParams.get('dateTo') || '';
      const includeDeleted = url.searchParams.get('includeDeleted') === 'true' && user.role === 'Administrator';

      const db = getDb();
      const sql = includeDeleted
        ? 'SELECT * FROM documents ORDER BY updated_at DESC'
        : 'SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC';
      const rows = db.prepare(sql).all();
      let docs = rows.map(mapDocumentRow);

      if (docType !== 'all' && VALID_DOC_TYPES.has(docType)) {
        docs = docs.filter(d => d.documentType === docType);
      }
      if (status !== 'all' && VALID_STATUSES.has(status)) {
        docs = docs.filter(d => d.status === status);
      }
      if (customerId) {
        docs = docs.filter(d => d.customerId === customerId);
      }
      if (search) {
        docs = docs.filter(
          d =>
            d.documentNumber.toLowerCase().includes(search) ||
            d.customerName.toLowerCase().includes(search) ||
            JSON.stringify(d.data).toLowerCase().includes(search)
        );
      }
      if (dateFrom || dateTo) {
        const fromDt = parseFlexibleDate(dateFrom);
        const toDt = parseFlexibleDate(dateTo);
        if (toDt) toDt.setHours(23, 59, 59, 999);
        docs = docs.filter(d => {
          const docDt = parseFlexibleDate(d.documentDate) || new Date(d.createdAt);
          if (fromDt && docDt < fromDt) return false;
          if (toDt && docDt > toDt) return false;
          return true;
        });
      }

      sendJson(res, 200, docs);
      return true;
    }

    if (method === 'POST') {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const documentType = String(body.documentType || '');
      const documentNumber = String(body.documentNumber || '').trim();
      const status = String(body.status || 'Draft');

      if (!VALID_DOC_TYPES.has(documentType)) {
        throw new HttpError(400, 'Invalid documentType');
      }
      if (!documentNumber) {
        throw new HttpError(400, 'Document number is required');
      }
      if (!VALID_STATUSES.has(status)) {
        throw new HttpError(400, 'Invalid document status');
      }
      if (PRIVILEGED_STATUSES.has(status) && user.role === 'Staff') {
        throw new HttpError(403, `Forbidden: Staff cannot directly set status to ${status}`);
      }

      const db = getDb();
      const customerId = body.customerId ? String(body.customerId) : null;
      const id = `DOC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();
      const snapshotJson = ISSUED_STATUSES.has(status) ? getCurrentCompanySnapshotJson() : null;

      runInTransaction(() => {
        const duplicate = db
          .prepare('SELECT id FROM documents WHERE document_type = ? AND document_number = ?')
          .get(documentType, documentNumber);
        if (duplicate) {
          throw new HttpError(
            409,
            `Document number "${documentNumber}" already exists for ${documentType}. Please use a unique number.`
          );
        }

        if (customerId) {
          const custExists = db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId);
          if (!custExists) {
            throw new HttpError(400, 'Referenced customerId does not exist');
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
          String(body.customerName || '').trim(),
          String(body.documentDate || '').trim(),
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
          'Initial version',
          user.username,
          now
        );

        bumpSequencePast(documentType as 'quotation' | 'invoice' | 'amc', documentNumber);
        recordDocHistory(id, 'created', null, status, `Created ${documentType} ${documentNumber} by ${user.username}`);
      });

      logAudit(user, 'document_created', documentType, id, { documentNumber, status }, ip);
      const created = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
      sendJson(res, 201, mapDocumentRow(created));
      return true;
    }
  }

  // Convert Quotation to Tax Invoice (preserving original quotation!)
  const convertMatch = pathname.match(/^\/api\/documents\/([^/]+)\/convert-to-invoice$/);
  if (convertMatch && method === 'POST') {
    const user = requireRole(ctx, ['Administrator', 'Manager']);
    const quoteId = decodeURIComponent(convertMatch[1]);
    const db = getDb();
    const quoteRow = db.prepare('SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL').get(quoteId) as any;
    if (!quoteRow) throw new HttpError(404, 'Quotation not found');
    if (quoteRow.document_type !== 'quotation') {
      throw new HttpError(400, 'Only quotations can be converted into a Tax Invoice.');
    }

    const qData = JSON.parse(quoteRow.data_json || '{}');
    const newInvoiceId = `DOC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();
    const todayFormatted = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');

    // Look up customer & company for state/address enrichment
    const cust = quoteRow.customer_id
      ? (db.prepare('SELECT * FROM customers WHERE id = ?').get(quoteRow.customer_id) as any)
      : null;
    const companyJson = getCurrentCompanySnapshotJson();
    const companyObj = JSON.parse(companyJson);
    const companyStateCode = String(companyObj.stateCode || '37').trim();
    const custStateCode = String(cust?.state_code || qData.customer?.stateCode || '37').trim();
    const isInterState = Boolean(custStateCode && companyStateCode && custStateCode !== companyStateCode);

    let createdInvoiceRow: any;

    runInTransaction(() => {
      const freshQuote = db
        .prepare('SELECT converted_to_id FROM documents WHERE id = ? AND deleted_at IS NULL')
        .get(quoteId) as { converted_to_id: string | null } | undefined;
      if (!freshQuote) {
        throw new HttpError(404, 'Quotation not found');
      }
      if (freshQuote.converted_to_id) {
        const existingInv = db
          .prepare("SELECT id, document_number, status FROM documents WHERE id = ? AND deleted_at IS NULL AND status != 'Cancelled'")
          .get(freshQuote.converted_to_id) as { id: string; document_number: string; status: string } | undefined;
        if (existingInv) {
          throw new HttpError(
            409,
            `Quotation is already converted to Tax Invoice "${existingInv.document_number}".`
          );
        }
      }

      const { documentNumber } = getNextAvailableDocumentNumber('invoice');
      const eqItems = Array.isArray(qData.equipmentItems) ? qData.equipmentItems : [];
      const rawRate = qData.gstInclusiveRate;
      const gstRate =
        rawRate !== undefined && rawRate !== null && rawRate !== '' && Number.isFinite(Number(rawRate))
          ? Math.max(0, Number(rawRate))
          : 18;

      // In quotations, prices are GST-inclusive; convert cleanly to pre-tax base rates for GST Tax Invoice
      const invoiceItems = eqItems.map((item: any, idx: number) => {
        const qty =
          item.quantity !== undefined && item.quantity !== null && String(item.quantity) !== ''
            ? Math.max(0, Number(item.quantity) || 0)
            : 1;
        const hasSpl =
          item.specialPrice !== undefined && item.specialPrice !== null && String(item.specialPrice) !== '';
        const inclusiveUnit = hasSpl ? Number(item.specialPrice) || 0 : Number(item.price) || 0;
        const baseRate = round2(inclusiveUnit / (1 + gstRate / 100));
        return {
          id: `item-conv-${idx + 1}-${Date.now()}`,
          sNo: idx + 1,
          description: item.description || 'HVAC Equipment',
          hsn: '84151010',
          gstRate,
          uom: 'Nos',
          quantity: qty,
          rate: baseRate,
          amount: round2(qty * baseRate),
        };
      });

      const subtotal = round2(invoiceItems.reduce((sum: number, i: any) => sum + i.amount, 0));
      let cgstAmount = 0;
      let sgstAmount = 0;
      let igstAmount = 0;
      for (const i of invoiceItems) {
        if (isInterState) {
          igstAmount = round2(igstAmount + round2((i.amount * i.gstRate) / 100));
        } else {
          cgstAmount = round2(cgstAmount + round2((i.amount * (i.gstRate / 2)) / 100));
          sgstAmount = round2(sgstAmount + round2((i.amount * (i.gstRate / 2)) / 100));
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
        dueDate: '',
        poReference: `Converted from ${quoteRow.document_number}`,
        isInterState,
        customerId: quoteRow.customer_id || undefined,
        parentQuotationId: quoteRow.id,
        billedTo: {
          name: cust?.name || qData.customer?.name || quoteRow.customer_name,
          address: cust?.billing_address || qData.customer?.address || '',
          phone: cust?.phone || qData.customer?.phone || '',
          city: cust?.city || qData.customer?.city || '',
          state: cust?.state || qData.customer?.state || 'Andhra Pradesh',
          stateCode: custStateCode,
          gstin: cust?.gstin || qData.customer?.gstin || '',
        },
        shippedTo: {
          name: cust?.name || qData.customer?.name || quoteRow.customer_name,
          address: cust?.shipping_address || cust?.billing_address || qData.customer?.address || '',
          phone: cust?.phone || qData.customer?.phone || '',
          city: cust?.city || qData.customer?.city || '',
          state: cust?.state || qData.customer?.state || 'Andhra Pradesh',
          stateCode: custStateCode,
          gstin: cust?.gstin || qData.customer?.gstin || '',
        },
        items: invoiceItems,
        discountAmount,
        additionalCharges,
        roundOff: autoRoundOff,
        authorizedSignatoryText: `for ${companyObj.name || 'CRAFTCOMFORT'}`,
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

      bumpSequencePast('invoice', documentNumber);
      recordDocHistory(
        quoteRow.id,
        'converted_to_invoice',
        quoteRow.status,
        'Completed',
        `Converted to Tax Invoice ${documentNumber}`
      );
      recordDocHistory(
        newInvoiceId,
        'created_from_quotation',
        null,
        'Draft',
        `Created from Quotation ${quoteRow.document_number}`
      );

      createdInvoiceRow = db.prepare('SELECT * FROM documents WHERE id = ?').get(newInvoiceId);
    });

    logAudit(
      user,
      'quotation_converted_to_invoice',
      'quotation',
      quoteRow.id,
      { quotationNumber: quoteRow.document_number, invoiceId: newInvoiceId },
      ip
    );
    sendJson(res, 201, mapDocumentRow(createdInvoiceRow));
    return true;
  }

  // Explicit Revision Snapshot Endpoint
  const reviseMatch = pathname.match(/^\/api\/documents\/([^/]+)\/revise$/);
  if (reviseMatch && method === 'POST') {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(reviseMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL').get(id) as any;
    if (!existing) throw new HttpError(404, 'Document not found');
    if (PRIVILEGED_STATUSES.has(existing.status) && user.role === 'Staff') {
      throw new HttpError(403, `Forbidden: Staff cannot revise a document with status ${existing.status}`);
    }

    const body = await readJsonBody(req);
    const nextRev = (Number(existing.revision_number) || 1) + 1;
    const now = new Date().toISOString();

    runInTransaction(() => {
      const updatedData = body.data ?? JSON.parse(existing.data_json || '{}');
      updatedData.revisionNumber = nextRev;
      const totalAmount =
        body.totalAmount !== undefined ? round2(Number(body.totalAmount) || 0) : existing.total_amount;

      db.prepare(
        `UPDATE documents SET
          revision_number = ?, total_amount = ?, gst_amount = ?,
          discount_amount = ?, additional_charges = ?, round_off = ?,
          valid_until = ?, data_json = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextRev,
        totalAmount,
        body.gstAmount !== undefined ? round2(Number(body.gstAmount) || 0) : existing.gst_amount,
        body.discountAmount !== undefined ? round2(Number(body.discountAmount) || 0) : existing.discount_amount,
        body.additionalCharges !== undefined ? round2(Number(body.additionalCharges) || 0) : existing.additional_charges,
        body.roundOff !== undefined ? round2(Number(body.roundOff) || 0) : existing.round_off,
        body.validUntil !== undefined ? body.validUntil : existing.valid_until,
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
        'revision_created',
        existing.status,
        existing.status,
        `Saved Revision #${nextRev}: ${String(body.changeSummary || 'Updated commercial terms')}`
      );
    });

    logAudit(user, 'document_revised', existing.document_type, id, { revisionNumber: nextRev }, ip);
    const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
    sendJson(res, 200, mapDocumentRow(updated));
    return true;
  }

  // Restore Soft-Deleted Document (Administrator ONLY)
  const docRestoreMatch = pathname.match(/^\/api\/documents\/([^/]+)\/restore$/);
  if (docRestoreMatch && method === 'POST') {
    const admin = requireRole(ctx, ['Administrator']);
    const id = decodeURIComponent(docRestoreMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as any;
    if (!existing) throw new HttpError(404, 'Document not found');

    db.prepare('UPDATE documents SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      id
    );
    recordDocHistory(id, 'restored', existing.status, existing.status, `Restored by ${admin.username}`);
    logAudit(admin, 'document_restored', existing.document_type, id, { documentNumber: existing.document_number }, ip);
    const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
    sendJson(res, 200, mapDocumentRow(updated));
    return true;
  }

  // Single Document CRUD
  const docMatch = pathname.match(/^\/api\/documents\/([^/]+)$/);
  if (docMatch) {
    const id = decodeURIComponent(docMatch[1]);
    const db = getDb();

    if (method === 'GET') {
      const user = requireAuth(ctx);
      const row = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as any;
      if (!row || (row.deleted_at && user.role !== 'Administrator')) {
        throw new HttpError(404, 'Document not found');
      }

      const history = db
        .prepare('SELECT * FROM document_history WHERE document_id = ? ORDER BY id DESC')
        .all(id)
        .map((h: any) => ({
          id: h.id,
          documentId: h.document_id,
          action: h.action,
          previousStatus: h.previous_status,
          newStatus: h.new_status,
          note: h.note,
          createdAt: h.created_at,
        }));

      const revisions = db
        .prepare('SELECT * FROM document_revisions WHERE document_id = ? ORDER BY revision_number DESC')
        .all(id)
        .map((r: any) => ({
          id: r.id,
          documentId: r.document_id,
          revisionNumber: r.revision_number,
          totalAmount: round2(Number(r.total_amount) || 0),
          data: safeParseJson(r.data_json, {}),
          changeSummary: r.change_summary,
          createdBy: r.created_by,
          createdAt: r.created_at,
        }));

      sendJson(res, 200, { document: mapDocumentRow(row), history, revisions });
      return true;
    }

    if (method === 'PUT') {
      const user = requireAuth(ctx);
      const existing = db.prepare('SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL').get(id) as any;
      if (!existing) throw new HttpError(404, 'Document not found');

      const body = await readJsonBody(req);
      if (body.expectedUpdatedAt && String(body.expectedUpdatedAt) !== String(existing.updated_at)) {
        throw new HttpError(
          409,
          'This document was modified in another session or tab since you opened it. Please reopen the latest version or use "Save As New" to avoid overwriting changes.'
        );
      }
      const documentNumber = String(body.documentNumber || existing.document_number).trim();
      const status = String(body.status || existing.status);

      if (!documentNumber) throw new HttpError(400, 'Document number is required');
      if (!VALID_STATUSES.has(status)) throw new HttpError(400, 'Invalid status');
      if ((PRIVILEGED_STATUSES.has(status) || PRIVILEGED_STATUSES.has(existing.status)) && user.role === 'Staff') {
        throw new HttpError(403, `Forbidden: Staff cannot modify or set privileged status (${existing.status} -> ${status})`);
      }

      const customerId =
        body.customerId !== undefined ? (body.customerId ? String(body.customerId) : null) : existing.customer_id;
      const now = new Date().toISOString();

      // Automatically record a revision if updating an already-issued quotation
      const wasIssuedQuote =
        existing.document_type === 'quotation' && ISSUED_STATUSES.has(existing.status);
      let nextRev = Number(existing.revision_number) || 1;
      if (wasIssuedQuote && body.data !== undefined) {
        nextRev += 1;
      }

      // Freeze company snapshot on transition to issued state without overwriting already-frozen snapshot
      let snapshotJson = existing.company_snapshot_json;
      if (!snapshotJson && ISSUED_STATUSES.has(status)) {
        snapshotJson = getCurrentCompanySnapshotJson();
      }

      runInTransaction(() => {
        const duplicate = db
          .prepare('SELECT id FROM documents WHERE document_type = ? AND document_number = ? AND id != ?')
          .get(existing.document_type, documentNumber, id);
        if (duplicate) {
          throw new HttpError(
            409,
            `Document number "${documentNumber}" is already assigned to another ${existing.document_type}.`
          );
        }

        const nextTotal =
          body.totalAmount !== undefined ? round2(Number(body.totalAmount) || 0) : existing.total_amount;
        const nextData = body.data !== undefined ? body.data : JSON.parse(existing.data_json || '{}');
        if (wasIssuedQuote && body.data !== undefined) {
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
          body.validUntil !== undefined ? (body.validUntil ? String(body.validUntil).trim() : null) : existing.valid_until,
          body.dueDate !== undefined ? (body.dueDate ? String(body.dueDate).trim() : null) : existing.due_date,
          nextTotal,
          body.gstAmount !== undefined ? round2(Number(body.gstAmount) || 0) : existing.gst_amount,
          body.discountAmount !== undefined ? round2(Number(body.discountAmount) || 0) : existing.discount_amount,
          body.additionalCharges !== undefined ? round2(Number(body.additionalCharges) || 0) : existing.additional_charges,
          body.roundOff !== undefined ? round2(Number(body.roundOff) || 0) : existing.round_off,
          body.gstDetails !== undefined ? JSON.stringify(body.gstDetails) : existing.gst_details_json,
          status,
          nextRev,
          snapshotJson,
          JSON.stringify(nextData),
          now,
          id
        );

        if (wasIssuedQuote && body.data !== undefined) {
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
            'status_changed',
            existing.status,
            status,
            `Status updated to ${status} by ${user.username}`
          );
        } else {
          recordDocHistory(
            id,
            'updated',
            existing.status,
            status,
            `Updated ${existing.document_type} ${documentNumber} by ${user.username}`
          );
        }
      });

      logAudit(user, 'document_updated', existing.document_type, id, { documentNumber, status }, ip);
      const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
      sendJson(res, 200, mapDocumentRow(updated));
      return true;
    }

    if (method === 'DELETE') {
      const admin = requireRole(ctx, ['Administrator']);
      const existing = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as any;
      if (!existing) throw new HttpError(404, 'Document not found');

      const now = new Date().toISOString();
      db.prepare('UPDATE documents SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
      recordDocHistory(id, 'deleted', existing.status, existing.status, `Soft-deleted by ${admin.username}`);
      logAudit(admin, 'document_deleted', existing.document_type, id, { documentNumber: existing.document_number }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }

  // Document Status Patch
  const statusMatch = pathname.match(/^\/api\/documents\/([^/]+)\/status$/);
  if (statusMatch && method === 'PATCH') {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(statusMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL').get(id) as any;
    if (!existing) throw new HttpError(404, 'Document not found');

    const body = await readJsonBody(req);
    const status = String(body.status || '');
    if (!VALID_STATUSES.has(status)) throw new HttpError(400, 'Invalid status value');
    if ((PRIVILEGED_STATUSES.has(status) || PRIVILEGED_STATUSES.has(existing.status)) && user.role === 'Staff') {
      throw new HttpError(403, `Forbidden: Staff cannot change status (${existing.status} -> ${status})`);
    }

    const now = new Date().toISOString();
    const snapshotJson =
      !existing.company_snapshot_json && ISSUED_STATUSES.has(status)
        ? getCurrentCompanySnapshotJson()
        : existing.company_snapshot_json;

    runInTransaction(() => {
      db.prepare('UPDATE documents SET status = ?, company_snapshot_json = ?, updated_at = ? WHERE id = ?').run(
        status,
        snapshotJson,
        now,
        id
      );
      recordDocHistory(
        id,
        'status_changed',
        existing.status,
        status,
        body.note ? String(body.note) : `Changed status from ${existing.status} to ${status} (${user.username})`
      );
    });

    logAudit(user, 'document_status_changed', existing.document_type, id, { from: existing.status, to: status }, ip);
    const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
    sendJson(res, 200, mapDocumentRow(updated));
    return true;
  }

  // Document Duplicate
  const dupMatch = pathname.match(/^\/api\/documents\/([^/]+)\/duplicate$/);
  if (dupMatch && method === 'POST') {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(dupMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL').get(id) as any;
    if (!existing) throw new HttpError(404, 'Document not found');

    const docType = existing.document_type as 'quotation' | 'invoice' | 'amc';
    const newId = `DOC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();

    let clonedDoc: any;
    runInTransaction(() => {
      const { documentNumber } = getNextAvailableDocumentNumber(docType);
      const parsedData = JSON.parse(existing.data_json);
      if (docType === 'quotation') parsedData.quotationNumber = documentNumber;
      else if (docType === 'invoice') parsedData.invoiceNumber = documentNumber;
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
      recordDocHistory(newId, 'duplicated', null, 'Draft', `Duplicated from ${existing.document_number}`);
      clonedDoc = db.prepare('SELECT * FROM documents WHERE id = ?').get(newId);
    });

    logAudit(user, 'document_duplicated', docType, newId, { sourceId: id }, ip);
    sendJson(res, 201, mapDocumentRow(clonedDoc));
    return true;
  }

  // Document History Logging
  const histMatch = pathname.match(/^\/api\/documents\/([^/]+)\/history$/);
  if (histMatch && method === 'POST') {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(histMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT status FROM documents WHERE id = ? AND deleted_at IS NULL').get(id) as any;
    if (!existing) throw new HttpError(404, 'Document not found');

    const body = await readJsonBody(req);
    recordDocHistory(
      id,
      String(body.action || 'exported'),
      existing.status,
      existing.status,
      body.note ? `${String(body.note)} (${user.username})` : `By ${user.username}`
    );
    sendJson(res, 201, { logged: true });
    return true;
  }

  return false;
}
