import React, { useState, useMemo, useEffect } from 'react';
import { CUSTOMER_CATEGORIES, type Customer, type CustomerInput } from '../../types/customer';
import type { DocumentType, SavedDocumentRecord } from '../../types/documents';
import type { UserRole } from '../../types/auth';
import type { PaymentRecord } from '../../types/invoice';
import { api } from '../../services/api';
import { formatIndianCurrency } from '../../utils/calculations';
import { CustomerFormModal } from './CustomerFormModal';
import {
  Search,
  UserPlus,
  Edit3,
  Trash2,
  Eye,
  Phone,
  Mail,
  MapPin,
  FileText,
  Receipt,
  FileCheck2,
  X,
  Building2,
  ArrowUpRight,
  Download,
  Upload,
  RotateCcw,
} from 'lucide-react';

interface CustomerManagementViewProps {
  userRole: UserRole;
  customers: Customer[];
  onRefreshCustomers: () => Promise<void>;
  onCreateDocumentForCustomer: (type: DocumentType, customer: Customer) => void;
  onOpenDocument: (doc: SavedDocumentRecord) => void;
}

function parseCsvRows(csvText: string): Partial<CustomerInput>[] {
  const lines = csvText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  return lines.slice(1).map(line => {
    const vals = splitLine(line);
    const get = (aliases: string[]) => {
      const idx = headers.findIndex(h => aliases.includes(h));
      return idx >= 0 ? vals[idx] || '' : '';
    };
    return {
      name: get(['name', 'companyname', 'customername', 'company']),
      category: get(['category', 'type']) || 'Commercial',
      gstin: get(['gstin', 'gst']),
      pan: get(['pan']),
      state: get(['state']) || 'Andhra Pradesh',
      stateCode: get(['statecode', 'code']) || '37',
      contactPerson: get(['contactperson', 'contact']),
      designation: get(['designation', 'title']),
      phone: get(['phone', 'mobile', 'mobilenumber']),
      email: get(['email']),
      secondaryContact: get(['secondarycontact', 'altphone']),
      billingAddress: get(['billingaddress', 'address']),
      shippingAddress: get(['shippingaddress', 'siteaddress']),
      city: get(['city', 'location']),
      notes: get(['notes', 'remarks']),
    };
  });
}

export const CustomerManagementView: React.FC<CustomerManagementViewProps> = ({
  userRole,
  customers,
  onRefreshCustomers,
  onCreateDocumentForCustomer,
  onOpenDocument,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showDeleted, setShowDeleted] = useState(false);
  const [allCustomersWithDeleted, setAllCustomersWithDeleted] = useState<Customer[] | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [viewingDetail, setViewingDetail] = useState<{
    customer: Customer;
    documents: SavedDocumentRecord[];
    payments?: PaymentRecord[];
    contracts?: any[];
    tickets?: any[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const isAdmin = userRole === 'Administrator';

  useEffect(() => {
    if (isAdmin && showDeleted) {
      api.listCustomers(undefined, 'all', true).then(setAllCustomersWithDeleted).catch(() => {});
    } else {
      setAllCustomersWithDeleted(null);
    }
  }, [isAdmin, showDeleted, customers]);

  const sourceList = showDeleted && allCustomersWithDeleted ? allCustomersWithDeleted : customers;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sourceList.filter(c => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q) ||
        (c.pan || '').toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.contactPerson.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
      );
    });
  }, [sourceList, search, categoryFilter]);

  const handleViewCustomer = async (customer: Customer) => {
    setLoadingDetail(true);
    try {
      const detail = await api.getCustomer(customer.id);
      setViewingDetail(detail);
    } catch {
      setViewingDetail({ customer, documents: [] });
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDeleteCustomer = async (customer: Customer) => {
    if (
      !window.confirm(
        `Archive/Delete customer "${customer.name}"? Existing saved documents keep their historical customer snapshot.`
      )
    ) {
      return;
    }
    await api.deleteCustomer(customer.id);
    if (viewingDetail?.customer.id === customer.id) {
      setViewingDetail(null);
    }
    await onRefreshCustomers();
  };

  const handleRestoreCustomer = async (customer: Customer) => {
    await api.restoreCustomer(customer.id);
    await onRefreshCustomers();
  };

  const handleExportCsv = async () => {
    const res = await fetch(api.exportCustomersCsvUrl(), { credentials: 'same-origin' });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `craft-comfort-customers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus(null);
    try {
      const text = await file.text();
      let rows: Partial<CustomerInput>[] = [];
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text);
        rows = Array.isArray(parsed) ? parsed : [];
      } else {
        rows = parseCsvRows(text);
      }
      if (rows.length === 0) {
        setImportStatus('No valid customer records found in the uploaded file.');
        return;
      }
      const res = await api.importCustomers(rows);
      setImportStatus(`Successfully imported ${res.importedCount} customer record(s).`);
      await onRefreshCustomers();
    } catch (err: any) {
      setImportStatus(`Import error: ${err?.message || 'Invalid file format'}`);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-100 p-6">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* Header & Search */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-blue-600" />
              Customer Relationship Management (CRM)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Independent HVAC client accounts, GST/PAN profiles, receivables &amp; service history ({customers.length} active)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-56 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search name, GSTIN, PAN, phone..."
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white"
            >
              <option value="all">All Categories</option>
              {CUSTOMER_CATEGORIES.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {isAdmin && (
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDeleted}
                  onChange={e => setShowDeleted(e.target.checked)}
                />
                <span>Archived</span>
              </label>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>

            <button
              type="button"
              onClick={() => {
                setImportStatus(null);
                setImportOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition"
            >
              <Upload className="w-3.5 h-3.5" />
              Import
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingCustomer(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              Add Customer
            </button>
          </div>
        </div>

        {/* Customers Table / Empty State */}
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-xs">
            <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-slate-800">
              {customers.length === 0 ? 'No customers saved yet' : 'No customers match your filter'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Add any Craft Comfort HVAC customer (e.g. LFC, NFCL, Paytm) to track quotes, invoices, AMCs &amp; service calls.
            </p>
            {customers.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setEditingCustomer(null);
                  setFormOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
              >
                <UserPlus className="w-4 h-4" />
                Create First Customer
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                    <th className="py-3 px-4">Customer &amp; Category</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Tax IDs &amp; State</th>
                    <th className="py-3 px-4">CRM Summary</th>
                    <th className="py-3 px-4 text-right">Quick Document</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map(cust => {
                    const isDeleted = Boolean(cust.deletedAt);
                    return (
                      <tr
                        key={cust.id}
                        className={`transition ${
                          isDeleted ? 'bg-rose-50/40 opacity-75' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-4 align-top">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 text-sm">{cust.name}</span>
                            {isDeleted && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                                Archived
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                              {cust.category || 'Commercial'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400">{cust.id}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top space-y-0.5">
                          {cust.contactPerson && (
                            <div className="font-medium text-slate-800">
                              {cust.contactPerson}
                              {cust.designation ? ` (${cust.designation})` : ''}
                            </div>
                          )}
                          {cust.phone && (
                            <div className="text-slate-600 flex items-center gap-1">
                              <Phone className="w-3 h-3 text-slate-400" />
                              {cust.phone}
                            </div>
                          )}
                          {cust.email && (
                            <div className="text-slate-500 flex items-center gap-1">
                              <Mail className="w-3 h-3 text-slate-400" />
                              {cust.email}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top">
                          {cust.gstin ? (
                            <span className="font-mono font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                              {cust.gstin}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Unregistered</span>
                          )}
                          {cust.pan && (
                            <div className="text-[10.5px] font-mono text-slate-500 mt-0.5">
                              PAN: {cust.pan}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {cust.city ? `${cust.city}, ` : ''}
                            {cust.state} ({cust.stateCode})
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top">
                          {cust.crm ? (
                            <div className="space-y-0.5 text-[11px]">
                              <div className="text-slate-700">
                                Invoiced:{' '}
                                <strong className="text-slate-900">
                                  {formatIndianCurrency(cust.crm.totalInvoiced)}
                                </strong>
                              </div>
                              <div
                                className={
                                  cust.crm.outstandingBalance > 0
                                    ? 'text-rose-700 font-semibold'
                                    : 'text-emerald-700'
                                }
                              >
                                Due: {formatIndianCurrency(cust.crm.outstandingBalance)}
                              </div>
                              <div className="text-slate-500">
                                Quotes: {cust.crm.totalQuotations} · AMCs: {cust.crm.activeAmcs} · Tickets:{' '}
                                {cust.crm.openTickets}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top text-right">
                          {!isDeleted && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onCreateDocumentForCustomer('quotation', cust)}
                                className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-[11px] font-semibold transition"
                              >
                                + Quote
                              </button>
                              <button
                                type="button"
                                onClick={() => onCreateDocumentForCustomer('invoice', cust)}
                                className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded text-[11px] font-semibold transition"
                              >
                                + Invoice
                              </button>
                              <button
                                type="button"
                                onClick={() => onCreateDocumentForCustomer('amc', cust)}
                                className="px-2 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded text-[11px] font-semibold transition"
                              >
                                + AMC
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleViewCustomer(cust)}
                              className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                              title="View CRM 360 profile"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {!isDeleted && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCustomer(cust);
                                  setFormOpen(true);
                                }}
                                className="p-1.5 text-slate-600 hover:text-amber-600 hover:bg-amber-50 rounded transition"
                                title="Edit customer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            {isAdmin && !isDeleted && (
                              <button
                                type="button"
                                onClick={() => handleDeleteCustomer(cust)}
                                className="p-1.5 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded transition"
                                title="Archive / Delete customer (Admin Only)"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                            {isAdmin && isDeleted && (
                              <button
                                type="button"
                                onClick={() => handleRestoreCustomer(cust)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded text-[11px] font-semibold"
                                title="Restore customer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" /> Restore
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      <CustomerFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        initialCustomer={editingCustomer}
        onSaved={async () => {
          await onRefreshCustomers();
          if (viewingDetail && editingCustomer && viewingDetail.customer.id === editingCustomer.id) {
            handleViewCustomer(editingCustomer);
          }
        }}
      />

      {/* Import CSV / JSON Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Upload className="w-4 h-4 text-blue-400" />
                Import Customers (CSV or JSON)
              </h3>
              <button
                onClick={() => setImportOpen(false)}
                className="text-slate-300 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-600">
              <p>
                Upload a <strong>.csv</strong> (columns: <code>name, category, gstin, pan, state, stateCode, contactPerson, designation, phone, email, billingAddress, city</code>) or a <strong>.json</strong> array of customer objects.
              </p>
              <input
                type="file"
                accept=".csv,.json"
                onChange={handleImportFile}
                className="w-full p-2 border border-dashed border-slate-300 rounded-lg text-xs"
              />
              {importStatus && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 font-medium text-slate-800">
                  {importStatus}
                </div>
              )}
              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setImportOpen(false)}
                  className="px-4 py-1.5 bg-slate-900 text-white rounded-lg font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CRM 360 Detail Modal */}
      {(viewingDetail || loadingDetail) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 no-print">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden border border-slate-200">
            {loadingDetail ? (
              <div className="p-12 text-center text-sm text-slate-500">Loading CRM profile...</div>
            ) : (
              viewingDetail && (
                <>
                  <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold">{viewingDetail.customer.name}</h2>
                        <span className="text-[11px] bg-blue-600 px-2 py-0.5 rounded font-semibold">
                          {viewingDetail.customer.category}
                        </span>
                        <span className="text-[11px] font-mono bg-slate-800 px-2 py-0.5 rounded text-blue-300">
                          {viewingDetail.customer.id}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {viewingDetail.customer.gstin ? `GSTIN: ${viewingDetail.customer.gstin}` : 'No GSTIN'}
                        {viewingDetail.customer.pan ? ` · PAN: ${viewingDetail.customer.pan}` : ''} ·{' '}
                        {viewingDetail.customer.state} ({viewingDetail.customer.stateCode})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewingDetail(null)}
                      className="text-slate-400 hover:text-white p-1 rounded"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-700">
                    {/* CRM Transaction Summary Bar */}
                    {viewingDetail.customer.crm && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
                          <span className="text-[10.5px] text-blue-700 font-semibold">Total Invoiced</span>
                          <p className="text-sm font-bold text-slate-900 mt-0.5">
                            {formatIndianCurrency(viewingDetail.customer.crm.totalInvoiced)}
                          </p>
                        </div>
                        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                          <span className="text-[10.5px] text-emerald-700 font-semibold">Payments Received</span>
                          <p className="text-sm font-bold text-emerald-800 mt-0.5">
                            {formatIndianCurrency(viewingDetail.customer.crm.totalPaid)}
                          </p>
                        </div>
                        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg">
                          <span className="text-[10.5px] text-rose-700 font-semibold">Outstanding</span>
                          <p className="text-sm font-bold text-rose-800 mt-0.5">
                            {formatIndianCurrency(viewingDetail.customer.crm.outstandingBalance)}
                          </p>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                          <span className="text-[10.5px] text-slate-600 font-semibold">AMC &amp; Tickets</span>
                          <p className="text-sm font-bold text-slate-900 mt-0.5">
                            {viewingDetail.customer.crm.activeAmcs} AMC · {viewingDetail.customer.crm.openTickets} Open
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5 mb-1">
                          <MapPin className="w-3.5 h-3.5 text-blue-600" />
                          Billing Address
                        </div>
                        <p className="whitespace-pre-line text-slate-700">
                          {viewingDetail.customer.billingAddress || 'Not specified'}
                        </p>
                      </div>

                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5 mb-1">
                          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                          Shipping Address
                        </div>
                        <p className="whitespace-pre-line text-slate-700">
                          {viewingDetail.customer.shippingAddress || 'Same as billing'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <div>
                        <span className="text-slate-500 block">Contact Person</span>
                        <span className="font-semibold text-slate-900">
                          {viewingDetail.customer.contactPerson || '-'}
                          {viewingDetail.customer.designation ? ` (${viewingDetail.customer.designation})` : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Mobile</span>
                        <span className="font-semibold text-slate-900">
                          {viewingDetail.customer.phone || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Alt Contact</span>
                        <span className="font-semibold text-slate-900">
                          {viewingDetail.customer.secondaryContact || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Email</span>
                        <span className="font-semibold text-slate-900 break-all">
                          {viewingDetail.customer.email || '-'}
                        </span>
                      </div>
                    </div>

                    {viewingDetail.customer.notes && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                        <span className="font-bold text-amber-900 block mb-0.5">Customer Notes</span>
                        <p className="text-amber-950 whitespace-pre-line">{viewingDetail.customer.notes}</p>
                      </div>
                    )}

                    {/* Quick Create Buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <span className="font-bold text-slate-900">Create New Document:</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onCreateDocumentForCustomer('quotation', viewingDetail.customer);
                            setViewingDetail(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          New Quotation
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onCreateDocumentForCustomer('invoice', viewingDetail.customer);
                            setViewingDetail(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          New Tax Invoice
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onCreateDocumentForCustomer('amc', viewingDetail.customer);
                            setViewingDetail(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-semibold"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          New AMC
                        </button>
                      </div>
                    </div>

                    {/* Linked Documents */}
                    <div>
                      <h3 className="font-bold text-slate-900 mb-2">
                        Saved Documents ({viewingDetail.documents.length})
                      </h3>
                      {viewingDetail.documents.length === 0 ? (
                        <p className="text-slate-500 italic p-3 bg-slate-50 rounded border border-slate-200">
                          No documents saved for this customer yet.
                        </p>
                      ) : (
                        <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                          {viewingDetail.documents.map(doc => (
                            <div
                              key={doc.id}
                              className="p-2.5 flex items-center justify-between hover:bg-slate-50"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-slate-900">{doc.documentNumber}</span>
                                  <span className="uppercase text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                    {doc.documentType}
                                  </span>
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                                    {doc.status}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Date: {doc.documentDate} · Total: {formatIndianCurrency(doc.totalAmount)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenDocument(doc);
                                  setViewingDetail(null);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-blue-600 hover:bg-blue-50 rounded font-semibold"
                              >
                                Open <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};
