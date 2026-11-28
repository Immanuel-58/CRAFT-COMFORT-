import React, { useEffect, useState, useMemo } from 'react';
import {
  Wrench,
  Plus,
  Search,
  FileDown,
  Edit3,
  Trash2,
  X,
  Eye,
  Printer,
  Loader2,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  SERVICE_PRIORITIES,
  SERVICE_TICKET_STATUSES,
  type ServicePriority,
  type ServiceTicket,
  type ServiceTicketStatus,
} from '../../types/service';
import type { Customer } from '../../types/customer';
import type { CompanyProfile } from '../../types/company';
import type { UserRole } from '../../types/auth';
import { ServiceReportDocument } from '../documents/ServiceReportDocument';
import { exportReactElementToPdf } from '../../utils/pdfExport';

interface ServiceTicketsViewProps {
  userRole: UserRole;
  customers: Customer[];
  company: CompanyProfile;
  onNotify?: () => void;
}

export const ServiceTicketsView: React.FC<ServiceTicketsViewProps> = ({
  userRole,
  customers,
  company,
  onNotify,
}) => {
  const [tickets, setTickets] = useState<ServiceTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceTicket | null>(null);
  const [previewTicket, setPreviewTicket] = useState<ServiceTicket | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    customerId: '',
    customerName: '',
    equipment: '',
    siteAddress: '',
    complaintDate: new Date().toISOString().slice(0, 10),
    complaintDescription: '',
    priority: 'Medium' as ServicePriority,
    assignedEngineer: '',
    targetResolutionDate: '',
    status: 'New' as ServiceTicketStatus,
    diagnosis: '',
    workPerformed: '',
    materialsUsed: '',
    recommendations: '',
    technicianSignature: '',
    customerAcknowledgement: '',
  });

  const isAdmin = userRole === 'Administrator';

  const loadTickets = async () => {
    setLoading(true);
    try {
      const data = await api.listServiceTickets();
      setTickets(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load service tickets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTickets();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter(t => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.equipment.toLowerCase().includes(q) ||
        t.assignedEngineer.toLowerCase().includes(q) ||
        t.complaintDescription.toLowerCase().includes(q)
      );
    });
  }, [tickets, search, statusFilter, priorityFilter]);

  const openNew = () => {
    setEditing(null);
    setError(null);
    setForm({
      customerId: '',
      customerName: '',
      equipment: '',
      siteAddress: '',
      complaintDate: new Date().toISOString().slice(0, 10),
      complaintDescription: '',
      priority: 'Medium',
      assignedEngineer: '',
      targetResolutionDate: '',
      status: 'New',
      diagnosis: '',
      workPerformed: '',
      materialsUsed: '',
      recommendations: '',
      technicianSignature: '',
      customerAcknowledgement: '',
    });
    setModalOpen(true);
  };

  const openEdit = (t: ServiceTicket) => {
    setEditing(t);
    setError(null);
    setForm({
      customerId: t.customerId || '',
      customerName: t.customerName,
      equipment: t.equipment,
      siteAddress: t.siteAddress,
      complaintDate: t.complaintDate,
      complaintDescription: t.complaintDescription,
      priority: t.priority,
      assignedEngineer: t.assignedEngineer,
      targetResolutionDate: t.targetResolutionDate || '',
      status: t.status,
      diagnosis: t.diagnosis,
      workPerformed: t.workPerformed,
      materialsUsed: t.materialsUsed,
      recommendations: t.recommendations,
      technicianSignature: t.technicianSignature,
      customerAcknowledgement: t.customerAcknowledgement,
    });
    setModalOpen(true);
  };

  const handleCustomerPick = (cid: string) => {
    const c = customers.find(x => x.id === cid);
    if (c) {
      setForm(prev => ({
        ...prev,
        customerId: c.id,
        customerName: c.name,
        siteAddress: prev.siteAddress || c.shippingAddress || c.billingAddress,
      }));
    } else {
      setForm(prev => ({ ...prev, customerId: '' }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.customerName.trim() || !form.complaintDescription.trim()) {
      setError('Customer name and complaint description are required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        customerId: form.customerId || null,
        targetResolutionDate: form.targetResolutionDate || null,
      };
      if (editing) {
        await api.updateServiceTicket(editing.id, payload);
      } else {
        await api.createServiceTicket(payload);
      }
      setModalOpen(false);
      await loadTickets();
      onNotify?.();
    } catch (err: any) {
      setError(err?.message || 'Failed to save service ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async (ticket: ServiceTicket) => {
    setExportingId(ticket.id);
    try {
      const cleanNum = ticket.ticketNumber.replace(/[^a-zA-Z0-9]+/g, '-');
      const filename = `CC-SERVICE-${cleanNum}.pdf`;
      await exportReactElementToPdf(
        React.createElement(ServiceReportDocument, { ticket, company }),
        filename,
        `${company.name} | Service Report: ${ticket.ticketNumber}`
      );
    } finally {
      setExportingId(null);
    }
  };

  const handleDelete = async (t: ServiceTicket) => {
    if (!window.confirm(`Delete service ticket "${t.ticketNumber}"?`)) return;
    await api.deleteServiceTicket(t.id);
    await loadTickets();
  };

  const priorityBadge = (p: ServicePriority) => {
    switch (p) {
      case 'Critical':
        return 'bg-rose-100 text-rose-800 border-rose-200';
      case 'High':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'Medium':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-100 p-6">
      <div className="max-w-[1600px] mx-auto space-y-5">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="w-5 h-5 text-blue-600" />
              Service Call &amp; Work Order Management
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Complaint logging, engineer dispatch, repair resolution &amp; printable A4 PDF service reports
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search SR no, customer, unit..."
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs"
              />
            </div>

            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white"
            >
              <option value="all">All Statuses</option>
              {SERVICE_TICKET_STATUSES.map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={e => setPriorityFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white"
            >
              <option value="all">All Priorities</option>
              {SERVICE_PRIORITIES.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs"
            >
              <Plus className="w-4 h-4" />
              New Service Call
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 no-print">
            {error}
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
            Loading service calls...
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-xs">
            <Wrench className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-slate-800">No service tickets recorded</h3>
            <p className="text-xs text-slate-500 mt-1">
              Click &ldquo;New Service Call&rdquo; to register an installation breakdown or service request.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden no-print">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                    <th className="py-3 px-4">Ticket No &amp; Date</th>
                    <th className="py-3 px-4">Customer &amp; Equipment</th>
                    <th className="py-3 px-4">Complaint</th>
                    <th className="py-3 px-4">Engineer &amp; Priority</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Report &amp; Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map(t => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 align-top">
                        <span className="font-mono font-bold text-slate-900">{t.ticketNumber}</span>
                        <span className="block text-[11px] text-slate-500 mt-0.5">{t.complaintDate}</span>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <span className="font-bold text-slate-900 block">{t.customerName}</span>
                        <span className="text-slate-600">{t.equipment || '-'}</span>
                      </td>
                      <td className="py-3 px-4 align-top max-w-xs">
                        <p className="text-slate-700 line-clamp-2">{t.complaintDescription}</p>
                      </td>
                      <td className="py-3 px-4 align-top space-y-1">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${priorityBadge(t.priority)}`}>
                          {t.priority}
                        </span>
                        <div className="text-slate-700 font-medium">
                          {t.assignedEngineer || <span className="text-slate-400 italic">Unassigned</span>}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                            t.status === 'Resolved' || t.status === 'Closed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : t.status === 'Waiting for Parts'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewTicket(t)}
                            className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded"
                            title="Preview Printable Service Report"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={exportingId === t.id}
                            onClick={() => handleDownloadPdf(t)}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-semibold"
                            title="Download Service Report PDF"
                          >
                            {exportingId === t.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <FileDown className="w-3 h-3" />
                            )}
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(t)}
                            className="p-1.5 text-slate-600 hover:text-amber-600 hover:bg-amber-50 rounded"
                            title="Update Ticket / Work Order"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDelete(t)}
                              className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded"
                              title="Delete Ticket (Admin Only)"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Ticket Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editing ? `Update Service Ticket ${editing.ticketNumber}` : 'Register New Service Call'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-300 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Link Customer</label>
                  <select
                    value={form.customerId}
                    onChange={e => handleCustomerPick(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Select Customer --</option>
                    {customers.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={form.customerName}
                    onChange={e => setForm({ ...form, customerName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Equipment / Model</label>
                  <input
                    type="text"
                    value={form.equipment}
                    onChange={e => setForm({ ...form, equipment: e.target.value })}
                    placeholder="e.g. VRF ODU-2 / Cassette AC 3.0TR"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Site Address</label>
                  <input
                    type="text"
                    value={form.siteAddress}
                    onChange={e => setForm({ ...form, siteAddress: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Complaint Date *</label>
                  <input
                    type="date"
                    required
                    value={form.complaintDate}
                    onChange={e => setForm({ ...form, complaintDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Priority</label>
                  <select
                    value={form.priority}
                    onChange={e => setForm({ ...form, priority: e.target.value as ServicePriority })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    {SERVICE_PRIORITIES.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Workflow Status</label>
                  <select
                    value={form.status}
                    onChange={e => setForm({ ...form, status: e.target.value as ServiceTicketStatus })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    {SERVICE_TICKET_STATUSES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assigned Engineer</label>
                  <input
                    type="text"
                    value={form.assignedEngineer}
                    onChange={e => setForm({ ...form, assignedEngineer: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Complaint Description *</label>
                <textarea
                  rows={2}
                  required
                  value={form.complaintDescription}
                  onChange={e => setForm({ ...form, complaintDescription: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Diagnosis</label>
                  <textarea
                    rows={2}
                    value={form.diagnosis}
                    onChange={e => setForm({ ...form, diagnosis: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Work Performed</label>
                  <textarea
                    rows={2}
                    value={form.workPerformed}
                    onChange={e => setForm({ ...form, workPerformed: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Materials / Spares Used</label>
                  <input
                    type="text"
                    value={form.materialsUsed}
                    onChange={e => setForm({ ...form, materialsUsed: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Recommendations</label>
                  <input
                    type="text"
                    value={form.recommendations}
                    onChange={e => setForm({ ...form, recommendations: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-1.5 border border-slate-300 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
                >
                  {editing ? 'Update Work Order' : 'Create Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable A4 Service Report Preview Modal */}
      {previewTicket && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 overflow-y-auto p-4 flex flex-col items-center">
          <div className="w-full max-w-4xl bg-slate-900 text-white px-4 py-2.5 rounded-t-xl flex items-center justify-between no-print">
            <span className="text-xs font-bold">
              Service Report Preview — {previewTicket.ticketNumber}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadPdf(previewTicket)}
                className="inline-flex items-center gap-1 px-3 py-1 bg-rose-600 hover:bg-rose-700 rounded text-xs font-semibold"
              >
                <FileDown className="w-3.5 h-3.5" /> Download PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
              <button
                type="button"
                onClick={() => setPreviewTicket(null)}
                className="p-1 hover:bg-slate-800 rounded text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="bg-slate-300 p-6 w-full max-w-4xl flex justify-center print:p-0 print:bg-white">
            <ServiceReportDocument ticket={previewTicket} company={company} />
          </div>
        </div>
      )}
    </div>
  );
};
