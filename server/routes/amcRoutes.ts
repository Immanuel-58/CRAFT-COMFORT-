import crypto from 'node:crypto';
import { bumpSequencePast, getDb, getNextAvailableDocumentNumber, runInTransaction } from '../db.ts';
import { logAudit, requireAuth, requireRole } from '../auth.ts';
import { HttpError, parseFlexibleDate, readJsonBody, round2, sendJson, toIsoDate } from '../httpUtils.ts';
import type { RequestContext } from '../types.ts';

const VALID_CONTRACT_STATUSES = new Set(['Draft', 'Active', 'Pending Renewal', 'Expired', 'Cancelled']);
const VALID_VISIT_STATUSES = new Set(['Scheduled', 'Completed', 'Overdue', 'Cancelled']);

function computeAmcExpiryAlert(expiryDateStr: string, status: string) {
  const exp = parseFlexibleDate(expiryDateStr);
  if (!exp) return { daysRemaining: null, alertLevel: 'ok' as const };
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / 86400000);

  if (status === 'Cancelled') return { daysRemaining: diffDays, alertLevel: 'ok' as const };
  if (diffDays < 0 || status === 'Expired') return { daysRemaining: diffDays, alertLevel: 'expired' as const };
  if (diffDays <= 15) return { daysRemaining: diffDays, alertLevel: 'expiring_15' as const };
  if (diffDays <= 30) return { daysRemaining: diffDays, alertLevel: 'expiring_30' as const };
  return { daysRemaining: diffDays, alertLevel: 'ok' as const };
}

function mapVisitRow(v: any) {
  return {
    id: v.id,
    contractId: v.contract_id,
    visitNumber: v.visit_number,
    scheduledDate: v.scheduled_date,
    actualVisitDate: v.actual_visit_date || null,
    serviceEngineer: v.service_engineer || '',
    equipmentCondition: v.equipment_condition || '',
    workPerformed: v.work_performed || '',
    sparePartsUsed: v.spare_parts_used || '',
    observations: v.observations || '',
    customerAcknowledgement: v.customer_acknowledgement || '',
    nextServiceDate: v.next_service_date || null,
    status: v.status,
    createdAt: v.created_at,
    updatedAt: v.updated_at,
  };
}

function mapContractRow(c: any) {
  const db = getDb();
  const visits = db
    .prepare('SELECT * FROM amc_visits WHERE contract_id = ? ORDER BY visit_number ASC')
    .all(c.id)
    .map(mapVisitRow);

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
    paymentTerms: c.payment_terms || '',
    status: c.status,
    renewedFromId: c.renewed_from_id || null,
    notes: c.notes || '',
    daysRemaining: alert.daysRemaining,
    alertLevel: alert.alertLevel,
    visitStats: {
      total: visits.length,
      completed: visits.filter(v => v.status === 'Completed').length,
      overdue: visits.filter(v => v.status === 'Overdue').length,
      scheduled: visits.filter(v => v.status === 'Scheduled').length,
    },
    visits,
    createdBy: c.created_by || null,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  };
}

function generateDefaultVisits(contractId: string, startDateStr: string, visitCount: number = 4) {
  const db = getDb();
  const start = parseFlexibleDate(startDateStr) || new Date();
  const now = new Date().toISOString();
  const stepMonths = Math.max(1, Math.floor(12 / Math.max(1, visitCount)));

  const stmt = db.prepare(
    `INSERT INTO amc_visits (
      id, contract_id, visit_number, scheduled_date, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'Scheduled', ?, ?)`
  );

  for (let i = 1; i <= visitCount; i++) {
    const dt = new Date(start);
    dt.setMonth(dt.getMonth() + (i - 1) * stepMonths + 1);
    const id = `VST-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    stmt.run(id, contractId, i, toIsoDate(dt), now, now);
  }
}

export async function handleAmcRoutes(ctx: RequestContext): Promise<boolean> {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;

  if (pathname === '/api/amc-contracts') {
    if (method === 'GET') {
      requireAuth(ctx);
      const search = (url.searchParams.get('search') || '').trim().toLowerCase();
      const status = url.searchParams.get('status') || 'all';
      const customerId = url.searchParams.get('customerId') || '';

      const db = getDb();
      const rows = db.prepare('SELECT * FROM amc_contracts ORDER BY expiry_date ASC').all();
      let list = rows.map(mapContractRow);

      if (status !== 'all') list = list.filter(c => c.status === status);
      if (customerId) list = list.filter(c => c.customerId === customerId);
      if (search) {
        list = list.filter(
          c =>
            c.amcNumber.toLowerCase().includes(search) ||
            c.customerName.toLowerCase().includes(search) ||
            c.equipmentDetails.toLowerCase().includes(search) ||
            c.serialNumbers.toLowerCase().includes(search)
        );
      }

      sendJson(res, 200, list);
      return true;
    }

    if (method === 'POST') {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const customerName = String(body.customerName || '').trim();
      const startDate = String(body.startDate || '').trim();
      const expiryDate = String(body.expiryDate || '').trim();

      if (!customerName || !startDate || !expiryDate) {
        throw new HttpError(400, 'customerName, startDate, and expiryDate are required');
      }

      const db = getDb();
      const id = `AMC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();
      let amcNumber = String(body.amcNumber || '').trim();

      const status = String(body.status || 'Active');
      if (!VALID_CONTRACT_STATUSES.has(status)) {
        throw new HttpError(400, 'Invalid AMC contract status');
      }

      const contractValue = round2(Number(body.contractValue) || 0);
      const gstAmount = round2(Number(body.gstAmount) || 0);
      if (contractValue < 0 || gstAmount < 0) {
        throw new HttpError(400, 'AMC contract value and GST amount cannot be negative.');
      }
      const totalValue =
        body.totalValue !== undefined && body.totalValue !== null && String(body.totalValue) !== ''
          ? round2(Number(body.totalValue))
          : round2(contractValue + gstAmount);
      const visitsCount = Math.min(12, Math.max(1, Number(body.visitsCount) || 4));

      runInTransaction(() => {
        if (!amcNumber) {
          amcNumber = getNextAvailableDocumentNumber('amc').documentNumber;
        } else {
          const dup = db.prepare('SELECT id FROM amc_contracts WHERE amc_number = ?').get(amcNumber);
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
          String(body.equipmentDetails || '').trim(),
          String(body.equipmentLocation || '').trim(),
          String(body.capacityLabel || '').trim(),
          String(body.serialNumbers || '').trim(),
          body.installationDate ? String(body.installationDate).trim() : null,
          startDate,
          expiryDate,
          contractValue,
          gstAmount,
          totalValue,
          String(body.paymentTerms || '').trim(),
          status,
          body.renewedFromId || null,
          String(body.notes || '').trim(),
          user.username,
          now,
          now
        );

        if (Array.isArray(body.customVisits) && body.customVisits.length > 0) {
          const vStmt = db.prepare(
            `INSERT INTO amc_visits (id, contract_id, visit_number, scheduled_date, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'Scheduled', ?, ?)`
          );
          body.customVisits.forEach((v: any, idx: number) => {
            vStmt.run(
              `VST-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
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

        bumpSequencePast('amc', amcNumber);
      });

      logAudit(user, 'amc_contract_created', 'amc_contract', id, { amcNumber, customerName }, ip);
      const created = db.prepare('SELECT * FROM amc_contracts WHERE id = ?').get(id);
      sendJson(res, 201, mapContractRow(created));
      return true;
    }
  }

  // Renew AMC Contract
  const renewMatch = pathname.match(/^\/api\/amc-contracts\/([^/]+)\/renew$/);
  if (renewMatch && method === 'POST') {
    const user = requireRole(ctx, ['Administrator', 'Manager']);
    const id = decodeURIComponent(renewMatch[1]);
    const db = getDb();
    const oldContract = db.prepare('SELECT * FROM amc_contracts WHERE id = ?').get(id) as any;
    if (!oldContract) throw new HttpError(404, 'AMC contract not found');

    const body = await readJsonBody(req);
    const oldExp = parseFlexibleDate(oldContract.expiry_date) || new Date();
    const newStart = new Date(oldExp.getTime() + 86400000);
    const newEnd = new Date(newStart);
    newEnd.setFullYear(newEnd.getFullYear() + 1);
    newEnd.setDate(newEnd.getDate() - 1);

    const startDate = String(body.startDate || toIsoDate(newStart));
    const expiryDate = String(body.expiryDate || toIsoDate(newEnd));
    const newId = `AMC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();
    let newNumber = String(body.amcNumber || '').trim();

    runInTransaction(() => {
      if (!newNumber) {
        newNumber = getNextAvailableDocumentNumber('amc').documentNumber;
      } else {
        const dup = db.prepare('SELECT id FROM amc_contracts WHERE amc_number = ?').get(newNumber);
        if (dup) throw new HttpError(409, `AMC contract number "${newNumber}" already exists.`);
      }
      const contractValue = round2(Number(body.contractValue ?? oldContract.contract_value));
      const gstAmount = round2(Number(body.gstAmount ?? oldContract.gst_amount));
      if (contractValue < 0 || gstAmount < 0) {
        throw new HttpError(400, 'AMC contract value and GST cannot be negative.');
      }
      const totalValue =
        body.totalValue !== undefined && body.totalValue !== null && String(body.totalValue) !== ''
          ? round2(Number(body.totalValue))
          : round2(contractValue + gstAmount);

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
      bumpSequencePast('amc', newNumber);
    });

    logAudit(user, 'amc_contract_renewed', 'amc_contract', newId, { renewedFrom: oldContract.amc_number }, ip);
    const created = db.prepare('SELECT * FROM amc_contracts WHERE id = ?').get(newId);
    sendJson(res, 201, mapContractRow(created));
    return true;
  }

  // Add Visit to Contract
  const addVisitMatch = pathname.match(/^\/api\/amc-contracts\/([^/]+)\/visits$/);
  if (addVisitMatch && method === 'POST') {
    const user = requireAuth(ctx);
    const contractId = decodeURIComponent(addVisitMatch[1]);
    const db = getDb();
    const contract = db.prepare('SELECT id FROM amc_contracts WHERE id = ?').get(contractId);
    if (!contract) throw new HttpError(404, 'AMC contract not found');

    const body = await readJsonBody(req);
    const maxRow = db
      .prepare('SELECT COALESCE(MAX(visit_number), 0) AS max_num FROM amc_visits WHERE contract_id = ?')
      .get(contractId) as { max_num: number };
    const visitNumber = maxRow.max_num + 1;
    const id = `VST-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO amc_visits (id, contract_id, visit_number, scheduled_date, service_engineer, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'Scheduled', ?, ?)`
    ).run(
      id,
      contractId,
      visitNumber,
      String(body.scheduledDate || toIsoDate(new Date())),
      String(body.serviceEngineer || '').trim(),
      now,
      now
    );

    logAudit(user, 'amc_visit_added', 'amc_visit', id, { contractId, visitNumber }, ip);
    const created = db.prepare('SELECT * FROM amc_visits WHERE id = ?').get(id);
    sendJson(res, 201, mapVisitRow(created));
    return true;
  }

  // Single Contract
  const contractMatch = pathname.match(/^\/api\/amc-contracts\/([^/]+)$/);
  if (contractMatch) {
    const id = decodeURIComponent(contractMatch[1]);
    const db = getDb();

    if (method === 'GET') {
      requireAuth(ctx);
      const row = db.prepare('SELECT * FROM amc_contracts WHERE id = ?').get(id);
      if (!row) throw new HttpError(404, 'AMC contract not found');
      sendJson(res, 200, mapContractRow(row));
      return true;
    }

    if (method === 'PUT') {
      const user = requireAuth(ctx);
      const existing = db.prepare('SELECT * FROM amc_contracts WHERE id = ?').get(id) as any;
      if (!existing) throw new HttpError(404, 'AMC contract not found');

      const body = await readJsonBody(req);
      const status = String(body.status ?? existing.status);
      if (!VALID_CONTRACT_STATUSES.has(status)) {
        throw new HttpError(400, 'Invalid AMC contract status');
      }
      const now = new Date().toISOString();
      const contractValue = round2(Number(body.contractValue ?? existing.contract_value));
      const gstAmount = round2(Number(body.gstAmount ?? existing.gst_amount));
      if (contractValue < 0 || gstAmount < 0) {
        throw new HttpError(400, 'AMC contract value and GST cannot be negative.');
      }
      const totalValue =
        body.totalValue !== undefined && body.totalValue !== null && String(body.totalValue) !== ''
          ? round2(Number(body.totalValue))
          : round2(contractValue + gstAmount);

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
        body.installationDate !== undefined ? body.installationDate : existing.installation_date,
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

      logAudit(user, 'amc_contract_updated', 'amc_contract', id, { amcNumber: existing.amc_number }, ip);
      const updated = db.prepare('SELECT * FROM amc_contracts WHERE id = ?').get(id);
      sendJson(res, 200, mapContractRow(updated));
      return true;
    }

    if (method === 'DELETE') {
      const admin = requireRole(ctx, ['Administrator']);
      const existing = db.prepare('SELECT * FROM amc_contracts WHERE id = ?').get(id) as any;
      if (!existing) throw new HttpError(404, 'AMC contract not found');
      db.prepare('DELETE FROM amc_contracts WHERE id = ?').run(id);
      logAudit(admin, 'amc_contract_deleted', 'amc_contract', id, { amcNumber: existing.amc_number }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }

  // Update AMC Maintenance Visit
  const visitMatch = pathname.match(/^\/api\/amc-visits\/([^/]+)$/);
  if (visitMatch && method === 'PUT') {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(visitMatch[1]);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM amc_visits WHERE id = ?').get(id) as any;
    if (!existing) throw new HttpError(404, 'AMC visit not found');

    const body = await readJsonBody(req);
    const status = String(body.status ?? existing.status);
    if (!VALID_VISIT_STATUSES.has(status)) {
      throw new HttpError(400, 'Invalid AMC visit status');
    }
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE amc_visits SET
        scheduled_date = ?, actual_visit_date = ?, service_engineer = ?,
        equipment_condition = ?, work_performed = ?, spare_parts_used = ?,
        observations = ?, customer_acknowledgement = ?, next_service_date = ?,
        status = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      String(body.scheduledDate ?? existing.scheduled_date),
      body.actualVisitDate !== undefined ? body.actualVisitDate : existing.actual_visit_date,
      String(body.serviceEngineer ?? existing.service_engineer).trim(),
      String(body.equipmentCondition ?? existing.equipment_condition).trim(),
      String(body.workPerformed ?? existing.work_performed).trim(),
      String(body.sparePartsUsed ?? existing.spare_parts_used).trim(),
      String(body.observations ?? existing.observations).trim(),
      String(body.customerAcknowledgement ?? existing.customer_acknowledgement).trim(),
      body.nextServiceDate !== undefined ? body.nextServiceDate : existing.next_service_date,
      status,
      now,
      id
    );

    logAudit(user, 'amc_visit_updated', 'amc_visit', id, { status: body.status ?? existing.status }, ip);
    const updated = db.prepare('SELECT * FROM amc_visits WHERE id = ?').get(id);
    sendJson(res, 200, mapVisitRow(updated));
    return true;
  }

  return false;
}
