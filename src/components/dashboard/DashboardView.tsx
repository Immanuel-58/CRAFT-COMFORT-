import React, { useState, useMemo, useEffect } from 'react';
import type {
  DashboardMetrics,
  DocumentHistoryEntry,
  DocumentStatus,
  DocumentType,
  SavedDocumentRecord,
} from '../../types/documents';
import { DOCUMENT_STATUSES } from '../../types/documents';
import type { UserRole } from '../../types/auth';
import type { CompanyProfile } from '../../types/company';
import type { QuotationData } from '../../types/quotation';
import type { TaxInvoiceData } from '../../types/invoice';
import { api } from '../../services/api';
import { formatIndianCurrency } from '../../utils/calculations';
import {
  FileText,
  Receipt,
  FileCheck2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  IndianRupee,
  Search,
  Eye,
  Edit3,
  Copy,
  FileDown,
  FileSpreadsheet,
  Trash2,
  History,
  Plus,
  Activity,
  X,
  Users,
  TrendingUp,
  Wrench,
  PackageOpen,
  ArrowRightLeft,
  RotateCcw,
} from 'lucide-react';

interface DashboardViewProps {
  userRole: UserRole;
  metrics: DashboardMetrics | null;
  documents: SavedDocumentRecord[];
  company: CompanyProfile;
  onRefreshAll: () => Promise<void>;
  onOpenDocument: (doc: SavedDocumentRecord, mode: 'split' | 'preview') => void;
  onCreateNewDocument: (type: DocumentType) => void;
  onOpenPaymentsModal: (invoice: SavedDocumentRecord) => void;
  onConvertQuotation: (quote: SavedDocumentRecord) => Promise<void>;
}

const STATUS_BADGE_COLORS: Record<DocumentStatus, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-300',
  Sent: 'bg-blue-50 text-blue-700 border-blue-200',
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rejected: 'bg-red-50 text-red-700 border-red-200',
  Cancelled: 'bg-gray-100 text-gray-500 border-gray-300',
  Completed: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

const PRIVILEGED_STATUSES = new Set<DocumentStatus>(['Approved', 'Rejected', 'Cancelled']);

function parseSearchDate(str?: string | null): Date | null {
  if (!str) return null;
  const trimmed = str.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }
  const dmy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmy) {
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    return new Date(year, Number(dmy[2]) - 1, Number(dmy[1]));
  }
  const cleaned = trimmed.replace(/(\d+)(st|nd|rd|th)/i, '$1');
  const d = new Date(cleaned);
  return isNaN(d.getTime()) ? null : d;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  userRole,
  metrics,
  documents,
  company,
  onRefreshAll,
  onOpenDocument,
  onCreateNewDocument,
  onOpenPaymentsModal,
  onConvertQuotation,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<DocumentType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);
  const [docsWithDeleted, setDocsWithDeleted] = useState<SavedDocumentRecord[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [historyModal, setHistoryModal] = useState<{
    doc: SavedDocumentRecord;
    entries: DocumentHistoryEntry[];
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const isAdmin = userRole === 'Administrator';
  const canApproveOrConvert = userRole === 'Administrator' || userRole === 'Manager';

  useEffect(() => {
    if (isAdmin && showDeleted) {
      api.listDocuments({ includeDeleted: true }).then(setDocsWithDeleted).catch(() => {});
    } else {
      setDocsWithDeleted(null);
    }
  }, [isAdmin, showDeleted, documents]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const docSource = showDeleted && docsWithDeleted ? docsWithDeleted : documents;

  const filteredDocuments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromDt = dateFrom ? parseSearchDate(dateFrom) : null;
    const toDt = dateTo ? parseSearchDate(dateTo) : null;
    if (toDt) toDt.setHours(23, 59, 59, 999);

    return docSource.filter(doc => {
      if (typeFilter !== 'all' && doc.documentType !== typeFilter) return false;
      if (statusFilter !== 'all' && doc.status !== statusFilter) return false;

      if (q) {
        const hit =
          doc.documentNumber.toLowerCase().includes(q) ||
          doc.customerName.toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (fromDt || toDt) {
        const docDt = parseSearchDate(doc.documentDate) || new Date(doc.createdAt);
        if (fromDt && docDt < fromDt) return false;
        if (toDt && docDt > toDt) return false;
      }

      return true;
    });
  }, [docSource, search, typeFilter, statusFilter, dateFrom, dateTo]);

  const handleStatusChange = async (doc: SavedDocumentRecord, newStatus: DocumentStatus) => {
    setBusyId(doc.id);
    try {
      await api.updateDocumentStatus(doc.id, newStatus);
      await onRefreshAll();
      notify(`Updated ${doc.documentNumber} status to ${newStatus}`);
    } catch (err: any) {
      alert(err?.message || 'Failed to update status');
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (doc: SavedDocumentRecord) => {
    setBusyId(doc.id);
    try {
      const cloned = await api.duplicateDocument(doc.id);
      await onRefreshAll();
      notify(`Duplicated as ${cloned.documentNumber}`);
    } catch (err: any) {
      alert(err?.message || 'Failed to duplicate document');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (doc: SavedDocumentRecord) => {
    if (
      !window.confirm(
        `Archive/Delete ${doc.documentType.toUpperCase()} "${doc.documentNumber}"? Administrators can restore it later.`
      )
    ) {
      return;
    }
    setBusyId(doc.id);
    try {
      await api.deleteDocument(doc.id);
      await onRefreshAll();
      notify(`Deleted ${doc.documentNumber}`);
    } catch (err: any) {
      alert(err?.message || 'Failed to delete document');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (doc: SavedDocumentRecord) => {
    setBusyId(doc.id);
    try {
      await api.restoreDocument(doc.id);
      await onRefreshAll();
      notify(`Restored ${doc.documentNumber}`);
    } catch (err: any) {
      alert(err?.message || 'Failed to restore document');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadPdf = async (doc: SavedDocumentRecord) => {
    setBusyId(doc.id);
    try {
      const { exportDocumentToPdf } = await import('../../utils/pdfExport');
      const filename = await exportDocumentToPdf({
        documentType: doc.documentType,
        data: doc.data,
        company: doc.companySnapshot || company,
        documentNumber: doc.documentNumber,
      });
      await api.logDocumentHistory(doc.id, 'exported_pdf', `Exported ${filename}`);
      await onRefreshAll();
      notify(`Downloaded ${filename}`);
    } catch (err: any) {
      alert(err?.message || 'Failed to export PDF');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportExcel = async (doc: SavedDocumentRecord) => {
    if (doc.documentType === 'amc') return;
    setBusyId(doc.id);
    try {
      const { exportQuotationToExcel, exportInvoiceToExcel } = await import('../../utils/excelExport');
      const effectiveCompany = doc.companySnapshot || company;
      const filename =
        doc.documentType === 'quotation'
          ? await exportQuotationToExcel(doc.data as QuotationData, effectiveCompany)
          : await exportInvoiceToExcel(doc.data as TaxInvoiceData, effectiveCompany);
      await api.logDocumentHistory(doc.id, 'exported_excel', `Exported ${filename}`);
      await onRefreshAll();
      notify(`Exported ${filename}`);
    } catch (err: any) {
      alert(err?.message || 'Failed to export Excel');
    } finally {
      setBusyId(null);
    }
  };

  const handleViewHistory = async (doc: SavedDocumentRecord) => {
    try {
      const detail = await api.getDocument(doc.id);
      setHistoryModal({ doc, entries: detail.history });
    } catch (err: any) {
      alert(err?.message || 'Failed to load history');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-100 p-6">
      <div className="max-w-[1650px] mx-auto space-y-6">
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold border border-slate-700">
            {toast}
          </div>
        )}

        {/* Top Header & Quick Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Enterprise Business &amp; Operations Dashboard
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time metrics across Quotations, Invoices, Collections, AMC Operations, Service Calls &amp; Inventory
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onCreateNewDocument('quotation')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-3.5 h-3.5" /> New Quotation
            </button>
            <button
              type="button"
              onClick={() => onCreateNewDocument('invoice')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-3.5 h-3.5" /> New Tax Invoice
            </button>
            <button
              type="button"
              onClick={() => onCreateNewDocument('amc')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-3.5 h-3.5" /> New AMC Agreement
            </button>
          </div>
        </div>

        {/* All 12 Enterprise KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Customers</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">{metrics?.totalCustomers ?? 0}</div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Quotations</span>
              <FileText className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">{metrics?.totalQuotations ?? 0}</div>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Approved: {metrics?.approvedQuotations ?? 0} · Pending: {metrics?.pendingQuotations ?? 0}
            </p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Quote Conversion</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-extrabold text-emerald-700">
              {metrics?.quotationConversionRate ?? 0}%
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Tax Invoices</span>
              <Receipt className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">{metrics?.totalInvoices ?? 0}</div>
            <p className="text-[10px] text-rose-600 font-semibold mt-0.5">
              Overdue: {metrics?.overdueInvoices ?? 0}
            </p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Total Invoiced</span>
              <CheckCircle2 className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-lg font-extrabold text-slate-900 truncate">
              {formatIndianCurrency(metrics?.totalRevenueInvoiced ?? 0)}
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Collected</span>
              <IndianRupee className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-lg font-extrabold text-emerald-700 truncate">
              {formatIndianCurrency(metrics?.paymentsReceived ?? 0)}
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Outstanding</span>
              <Clock className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-lg font-extrabold text-rose-700 truncate">
              {formatIndianCurrency(metrics?.outstandingInvoiceAmount ?? 0)}
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Active AMCs</span>
              <FileCheck2 className="w-4 h-4 text-purple-600" />
            </div>
            <div className="text-2xl font-extrabold text-purple-700">{metrics?.activeAmcs ?? 0}</div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Expiring AMCs</span>
              <AlertTriangle className="w-4 h-4 text-orange-600" />
            </div>
            <div className="text-2xl font-extrabold text-orange-600">{metrics?.expiringAmcs ?? 0}</div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Open Service Calls</span>
              <Wrench className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-extrabold text-blue-700">
              {metrics?.openServiceTickets ?? 0}
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Low Stock SKUs</span>
              <PackageOpen className="w-4 h-4 text-amber-600" />
            </div>
            <div
              className={`text-2xl font-extrabold ${
                (metrics?.lowStockItems ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {metrics?.lowStockItems ?? 0}
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[10.5px] font-semibold uppercase">Pending Quotes</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-extrabold text-amber-700">
              {metrics?.pendingQuotations ?? 0}
            </div>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-9 bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-bold text-slate-900 text-sm">
                  Saved Documents ({filteredDocuments.length})
                </h2>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="relative w-52">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="Doc no. or customer..."
                      className="w-full pl-8 pr-2.5 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <select
                    value={typeFilter}
                    onChange={e => setTypeFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white font-medium"
                  >
                    <option value="all">All Types</option>
                    <option value="quotation">Quotations</option>
                    <option value="invoice">Tax Invoices</option>
                    <option value="amc">AMC Agreements</option>
                  </select>

                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white font-medium"
                  >
                    <option value="all">All Statuses</option>
                    {DOCUMENT_STATUSES.map(st => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  <input
                    type="date"
                    value={dateFrom}
                    onChange={e => setDateFrom(e.target.value)}
                    className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                    title="From date"
                  />
                  <span className="text-slate-400">to</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={e => setDateTo(e.target.value)}
                    className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                    title="To date"
                  />

                  {isAdmin && (
                    <label className="inline-flex items-center gap-1 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showDeleted}
                        onChange={e => setShowDeleted(e.target.checked)}
                      />
                      <span>Archived</span>
                    </label>
                  )}

                  {(search || typeFilter !== 'all' || statusFilter !== 'all' || dateFrom || dateTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setTypeFilter('all');
                        setStatusFilter('all');
                        setDateFrom('');
                        setDateTo('');
                      }}
                      className="text-xs text-blue-600 hover:underline font-medium"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            {filteredDocuments.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500">
                <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="font-semibold text-slate-700">No documents found</p>
                <p className="mt-1">
                  Create and save a Quotation, Tax Invoice, or AMC Agreement to see it listed here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10.5px]">
                      <th className="py-2.5 px-3">Doc Number</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3 text-right">Amount / Due</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDocuments.map(doc => {
                      const isBusy = busyId === doc.id;
                      const isDeleted = Boolean(doc.deletedAt);
                      return (
                        <tr
                          key={doc.id}
                          className={`transition ${
                            isDeleted ? 'bg-rose-50/40 opacity-75' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                            <div>{doc.documentNumber}</div>
                            {(doc.revisionNumber || 1) > 1 && (
                              <span className="text-[10px] text-indigo-700 font-semibold">
                                Rev {doc.revisionNumber}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold uppercase ${
                                doc.documentType === 'quotation'
                                  ? 'bg-blue-50 text-blue-700'
                                  : doc.documentType === 'invoice'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-purple-50 text-purple-700'
                              }`}
                            >
                              {doc.documentType}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-800 max-w-[190px] truncate">
                            {doc.customerName || <span className="text-slate-400 italic">No customer</span>}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {doc.documentDate}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                            <div>{formatIndianCurrency(doc.totalAmount)}</div>
                            {doc.documentType === 'invoice' && doc.paymentSummary && (
                              <span
                                className={`text-[10px] font-semibold ${
                                  doc.paymentSummary.paymentStatus === 'Paid'
                                    ? 'text-emerald-700'
                                    : doc.paymentSummary.paymentStatus === 'Overdue'
                                    ? 'text-rose-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {doc.paymentSummary.paymentStatus}
                                {doc.paymentSummary.outstandingBalance > 0
                                  ? ` (${formatIndianCurrency(doc.paymentSummary.outstandingBalance)})`
                                  : ''}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <select
                              disabled={isBusy || isDeleted}
                              value={doc.status}
                              onChange={e => handleStatusChange(doc, e.target.value as DocumentStatus)}
                              className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${
                                STATUS_BADGE_COLORS[doc.status]
                              }`}
                            >
                              {DOCUMENT_STATUSES.map(st => {
                                const disabledOpt =
                                  PRIVILEGED_STATUSES.has(st) && !canApproveOrConvert;
                                return (
                                  <option key={st} value={st} disabled={disabledOpt}>
                                    {st}
                                  </option>
                                );
                              })}
                            </select>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {isDeleted ? (
                              isAdmin && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRestore(doc)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded text-[11px] font-semibold"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" /> Restore
                                </button>
                              )
                            ) : (
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => onOpenDocument(doc, 'preview')}
                                  className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                                  title="View A4 Preview"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => onOpenDocument(doc, 'split')}
                                  className="p-1.5 text-slate-600 hover:text-amber-600 hover:bg-amber-50 rounded transition"
                                  title="Edit Document"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {doc.documentType === 'quotation' && canApproveOrConvert && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => onConvertQuotation(doc)}
                                    className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded transition"
                                    title="Convert Quotation to Tax Invoice"
                                  >
                                    <ArrowRightLeft className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {doc.documentType === 'invoice' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => onOpenPaymentsModal(doc)}
                                    className="p-1.5 text-amber-600 hover:bg-amber-50 rounded transition"
                                    title="Record / View Payments"
                                  >
                                    <IndianRupee className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDuplicate(doc)}
                                  className="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 rounded transition"
                                  title="Duplicate Document"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDownloadPdf(doc)}
                                  className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                  title="Download PDF"
                                >
                                  <FileDown className="w-3.5 h-3.5" />
                                </button>
                                {doc.documentType !== 'amc' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleExportExcel(doc)}
                                    className="p-1.5 text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 rounded transition"
                                    title="Export Excel (.xlsx)"
                                  >
                                    <FileSpreadsheet className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleViewHistory(doc)}
                                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition"
                                  title="Audit History"
                                >
                                  <History className="w-3.5 h-3.5" />
                                </button>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDelete(doc)}
                                    className="p-1.5 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded transition"
                                    title="Archive / Delete (Admin Only)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Activity Sidebar */}
          <div className="xl:col-span-3 bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex flex-col">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200 mb-3">
              <Activity className="w-4 h-4 text-blue-600" />
              <h2 className="font-bold text-slate-900 text-sm">Recent Activity</h2>
            </div>

            {!metrics || metrics.recentHistory.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-6 text-center">
                No recent activity logged yet.
              </p>
            ) : (
              <div className="space-y-3 overflow-y-auto max-h-[500px] pr-1">
                {metrics.recentHistory.map(item => (
                  <div
                    key={item.id}
                    className="text-xs border-l-2 border-blue-500 pl-3 py-1 space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{item.documentNumber}</span>
                      <span className="text-[10px] uppercase font-semibold text-slate-400">
                        {item.action.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-slate-700 font-medium truncate">
                      {item.customerName || 'Unassigned Customer'}
                    </p>
                    {item.note && <p className="text-[11px] text-slate-500">{item.note}</p>}
                    <p className="text-[10px] text-slate-400">
                      {new Date(item.createdAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Document History Modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 no-print">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Audit History — {historyModal.doc.documentNumber}</h3>
                <p className="text-[11px] text-slate-400">
                  {historyModal.doc.customerName || 'No customer'} • Status: {historyModal.doc.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-3 text-xs">
              {historyModal.entries.length === 0 ? (
                <p className="text-slate-500 italic">No history entries.</p>
              ) : (
                historyModal.entries.map(entry => (
                  <div key={entry.id} className="p-2.5 bg-slate-50 rounded border border-slate-200">
                    <div className="flex justify-between font-bold text-slate-900">
                      <span className="uppercase">{entry.action.replace('_', ' ')}</span>
                      <span className="text-[10px] font-normal text-slate-500">
                        {new Date(entry.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    {entry.note && <p className="text-slate-700 mt-1">{entry.note}</p>}
                    {entry.previousStatus && entry.newStatus && entry.previousStatus !== entry.newStatus && (
                      <p className="text-[11px] text-blue-700 mt-0.5 font-semibold">
                        {entry.previousStatus} → {entry.newStatus}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
