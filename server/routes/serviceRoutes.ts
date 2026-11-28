import crypto from 'node:crypto';
import { bumpSequencePast, getDb, getNextAvailableDocumentNumber, runInTransaction } from '../db.ts';
import { logAudit, requireAuth, requireRole } from '../auth.ts';
import { HttpError, readJsonBody, sendJson } from '../httpUtils.ts';
import type { RequestContext } from '../types.ts';

const VALID_PRIORITIES = new Set(['Low', 'Medium', 'High', 'Critical']);
const VALID_TICKET_STATUSES = new Set([
  'New',
  'Assigned',
  'In Progress',
  'Waiting for Parts',
  'Resolved',
  'Closed',
]);

function mapTicketRow(row: any) {
  return {
    id: row.id,
    ticketNumber: row.ticket_number,
    customerId: row.customer_id || null,
    customerName: row.customer_name,
    equipment: row.equipment || '',
    siteAddress: row.site_address || '',
    complaintDate: row.complaint_date,
    complaintDescription: row.complaint_description,
    priority: row.priority,
    assignedEngineer: row.assigned_engineer || '',
    targetResolutionDate: row.target_resolution_date || null,
    status: row.status,
    diagnosis: row.diagnosis || '',
    workPerformed: row.work_performed || '',
    materialsUsed: row.materials_used || '',
    recommendations: row.recommendations || '',
    technicianSignature: row.technician_signature || '',
    customerAcknowledgement: row.customer_acknowledgement || '',
    resolvedAt: row.resolved_at || null,
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function handleServiceRoutes(ctx: RequestContext): Promise<boolean> {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;

  if (pathname === '/api/service-tickets') {
    if (method === 'GET') {
      requireAuth(ctx);
      const search = (url.searchParams.get('search') || '').trim().toLowerCase();
      const status = url.searchParams.get('status') || 'all';
      const priority = url.searchParams.get('priority') || 'all';
      const customerId = url.searchParams.get('customerId') || '';

      const db = getDb();
      const rows = db.prepare('SELECT * FROM service_tickets ORDER BY created_at DESC').all();
      let list = rows.map(mapTicketRow);

      if (status !== 'all') list = list.filter(t => t.status === status);
      if (priority !== 'all') list = list.filter(t => t.priority === priority);
      if (customerId) list = list.filter(t => t.customerId === customerId);
      if (search) {
        list = list.filter(
          t =>
            t.ticketNumber.toLowerCase().includes(search) ||
            t.customerName.toLowerCase().includes(search) ||
            t.equipment.toLowerCase().includes(search) ||
            t.assignedEngineer.toLowerCase().includes(search) ||
            t.complaintDescription.toLowerCase().includes(search)
        );
      }

      sendJson(res, 200, list);
      return true;
    }

    if (method === 'POST') {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const customerName = String(body.customerName || '').trim();
      const complaintDate = String(body.complaintDate || '').trim();
      const complaintDescription = String(body.complaintDescription || '').trim();
      const priority = String(body.priority || 'Medium');
      const assignedEngineer = String(body.assignedEngineer || '').trim();
      const initialStatus = String(body.status || (assignedEngineer ? 'Assigned' : 'New'));

      if (!customerName || !complaintDate || !complaintDescription) {
        throw new HttpError(400, 'customerName, complaintDate, and complaintDescription are required.');
      }
      if (!VALID_PRIORITIES.has(priority)) throw new HttpError(400, 'Invalid priority');
      if (!VALID_TICKET_STATUSES.has(initialStatus)) throw new HttpError(400, 'Invalid status');

      const db = getDb();
      const id = `TKT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();
      let ticketNumber = String(body.ticketNumber || '').trim();

      runInTransaction(() => {
        if (!ticketNumber) {
          ticketNumber = getNextAvailableDocumentNumber('service_ticket').documentNumber;
        } else {
          const dup = db.prepare('SELECT id FROM service_tickets WHERE ticket_number = ?').get(ticketNumber);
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
          String(body.equipment || '').trim(),
          String(body.siteAddress || '').trim(),
          complaintDate,
          complaintDescription,
          priority,
          assignedEngineer,
          body.targetResolutionDate ? String(body.targetResolutionDate).trim() : null,
          initialStatus,
          String(body.diagnosis || '').trim(),
          String(body.workPerformed || '').trim(),
          String(body.materialsUsed || '').trim(),
          String(body.recommendations || '').trim(),
          String(body.technicianSignature || '').trim(),
          String(body.customerAcknowledgement || '').trim(),
          user.username,
          now,
          now
        );

        bumpSequencePast('service_ticket', ticketNumber);
      });

      logAudit(user, 'service_ticket_created', 'service_ticket', id, { ticketNumber, priority }, ip);
      const created = db.prepare('SELECT * FROM service_tickets WHERE id = ?').get(id);
      sendJson(res, 201, mapTicketRow(created));
      return true;
    }
  }

  const ticketMatch = pathname.match(/^\/api\/service-tickets\/([^/]+)$/);
  if (ticketMatch) {
    const id = decodeURIComponent(ticketMatch[1]);
    const db = getDb();

    if (method === 'GET') {
      requireAuth(ctx);
      const row = db.prepare('SELECT * FROM service_tickets WHERE id = ?').get(id);
      if (!row) throw new HttpError(404, 'Service ticket not found');
      sendJson(res, 200, mapTicketRow(row));
      return true;
    }

    if (method === 'PUT') {
      const user = requireAuth(ctx);
      const existing = db.prepare('SELECT * FROM service_tickets WHERE id = ?').get(id) as any;
      if (!existing) throw new HttpError(404, 'Service ticket not found');

      const body = await readJsonBody(req);
      const status = String(body.status ?? existing.status);
      const priority = String(body.priority ?? existing.priority);
      if (!VALID_TICKET_STATUSES.has(status)) throw new HttpError(400, 'Invalid ticket status');
      if (!VALID_PRIORITIES.has(priority)) throw new HttpError(400, 'Invalid priority');

      const now = new Date().toISOString();
      const resolvedAt =
        (status === 'Resolved' || status === 'Closed') && !existing.resolved_at
          ? now
          : status !== 'Resolved' && status !== 'Closed'
          ? null
          : existing.resolved_at;

      db.prepare(
        `UPDATE service_tickets SET
          customer_id = ?, customer_name = ?, equipment = ?, site_address = ?,
          complaint_date = ?, complaint_description = ?, priority = ?, assigned_engineer = ?,
          target_resolution_date = ?, status = ?, diagnosis = ?, work_performed = ?,
          materials_used = ?, recommendations = ?, technician_signature = ?,
          customer_acknowledgement = ?, resolved_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        body.customerId !== undefined ? body.customerId || null : existing.customer_id,
        String(body.customerName ?? existing.customer_name).trim(),
        String(body.equipment ?? existing.equipment).trim(),
        String(body.siteAddress ?? existing.site_address).trim(),
        String(body.complaintDate ?? existing.complaint_date).trim(),
        String(body.complaintDescription ?? existing.complaint_description).trim(),
        priority,
        String(body.assignedEngineer ?? existing.assigned_engineer).trim(),
        body.targetResolutionDate !== undefined ? body.targetResolutionDate : existing.target_resolution_date,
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

      logAudit(user, 'service_ticket_updated', 'service_ticket', id, { ticketNumber: existing.ticket_number, status }, ip);
      const updated = db.prepare('SELECT * FROM service_tickets WHERE id = ?').get(id);
      sendJson(res, 200, mapTicketRow(updated));
      return true;
    }

    if (method === 'DELETE') {
      const admin = requireRole(ctx, ['Administrator']);
      const existing = db.prepare('SELECT * FROM service_tickets WHERE id = ?').get(id) as any;
      if (!existing) throw new HttpError(404, 'Service ticket not found');
      db.prepare('DELETE FROM service_tickets WHERE id = ?').run(id);
      logAudit(admin, 'service_ticket_deleted', 'service_ticket', id, { ticketNumber: existing.ticket_number }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }

  return false;
}
