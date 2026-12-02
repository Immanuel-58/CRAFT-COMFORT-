import React, { useState } from 'react';
import {
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  type DocumentRevision,
  type DocumentStatus,
  type DocumentType,
  type SavedDocumentRecord,
} from '../../types/documents';
import type { UserRole } from '../../types/auth';
import type { QuotationData } from '../../types/quotation';
import type { TaxInvoiceData } from '../../types/invoice';
import type { AmcData } from '../../types/amc';
import type { CompanyProfile } from '../../types/company';
import type { Customer } from '../../types/customer';
import { QuotationDocument } from '../documents/QuotationDocument';
import { TaxInvoiceDocument } from '../documents/TaxInvoiceDocument';
import { AmcDocument } from '../documents/AmcDocument';
import { QuotationEditor } from '../editors/QuotationEditor';
import { TaxInvoiceEditor } from '../editors/TaxInvoiceEditor';
import { AmcEditor } from '../editors/AmcEditor';
import { formatIndianCurrency } from '../../utils/calculations';
import {
  ZoomIn,
  ZoomOut,
  Database,
  Save,
  FileDown,
  FileSpreadsheet,
  Printer,
  BookOpen,
  RotateCcw,
  Columns,
  Eye,
  Edit3,
  History,
  ArrowRightLeft,
  IndianRupee,
  FileMinus2,
  ShieldPlus,
  GitBranch,
  X,
  Lock,
  FileText,
  Presentation,
  Copy,
  FilePlus2,
} from 'lucide-react';

interface DocumentWorkspaceProps {
  activeType: DocumentType;
  userRole: UserRole;
  quotation: QuotationData;
  setQuotation: (q: QuotationData) => void;
  invoice: TaxInvoiceData;
  setInvoice: (i: TaxInvoiceData) => void;
  amc: AmcData;
  setAmc: (a: AmcData) => void;
  company: CompanyProfile;
  setCompany: (c: CompanyProfile) => void;
  customers: Customer[];
  onCustomerCreated: (customer: Customer) => void;
  viewMode: 'split' | 'preview' | 'editor';
  onViewModeChange: (mode: 'split' | 'preview' | 'editor') => void;
  savedDocId: string | null;
  savedRecord: SavedDocumentRecord | null;
  revisions?: DocumentRevision[];
  docStatus: DocumentStatus;
  hasUnsavedChanges?: boolean;
  onStatusChange: (status: DocumentStatus) => void;
  onSaveDocument: () => void;
  onSaveAsNewDocument?: () => void;
  onDuplicateDocument?: () => void;
  onSaveRevision?: (summary: string) => void;
  onLoadRevisionIntoEditor?: (rev: DocumentRevision) => void;
  onConvertToInvoice?: () => void;
  onOpenPayments?: () => void;
  onOpenAdjustments?: () => void;
  onCreateAmcContractFromDoc?: () => void;
  onDownloadPdf: () => void;
  onExportWord: () => void;
  onExportExcel: () => void;
  onExportPptx: () => void;
  onPrint: () => void;
  onLoadReference: () => void;
  onReset: () => void;
  isSaving?: boolean;
  isExporting?: boolean;
}

const PRIVILEGED_STATUSES = new Set<DocumentStatus>(['Approved', 'Rejected', 'Cancelled']);

export const DocumentWorkspace: React.FC<DocumentWorkspaceProps> = ({
  activeType,
  userRole,
  quotation,
  setQuotation,
  invoice,
  setInvoice,
  amc,
  setAmc,
  company,
  setCompany,
  customers,
  onCustomerCreated,
  viewMode,
  onViewModeChange,
  savedDocId,
  savedRecord,
  revisions = [],
  docStatus,
  hasUnsavedChanges = false,
  onStatusChange,
  onSaveDocument,
  onSaveAsNewDocument,
  onDuplicateDocument,
  onSaveRevision,
  onLoadRevisionIntoEditor,
  onConvertToInvoice,
  onOpenPayments,
  onOpenAdjustments,
  onCreateAmcContractFromDoc,
  onDownloadPdf,
  onExportWord,
  onExportExcel,
  onExportPptx,
  onPrint,
  onLoadReference,
  onReset,
  isSaving = false,
  isExporting = false,
}) => {
  const [zoomScale, setZoomScale] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 1400 ? 0.78 : 0.90
  );
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);
  const [revisionSummaryInput, setRevisionSummaryInput] = useState('');

  const zoomIn = () => setZoomScale(prev => Math.min(prev + 0.1, 1.3));
  const zoomOut = () => setZoomScale(prev => Math.max(prev - 0.1, 0.55));
  const resetZoom = () => setZoomScale(0.90);

  const activeDocMeta = DOCUMENT_TYPES[activeType];
  const previewCompany = savedRecord?.companySnapshot || company;
  const canApproveOrConvert = userRole === 'Administrator' || userRole === 'Manager';
  const paySummary = activeType === 'invoice' ? savedRecord?.paymentSummary : undefined;

  const handleSaveNewRevision = () => {
    if (!onSaveRevision) return;
    const summary = revisionSummaryInput.trim() || `Revision ${(savedRecord?.revisionNumber || 1) + 1}`;
    onSaveRevision(summary);
    setRevisionSummaryInput('');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-100 print-container-reset">
      {/* Document Subheader / Action Toolbar */}
      <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 no-print shadow-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-slate-900 text-sm">{activeDocMeta.title}</span>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
              savedDocId
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            <Database className="w-3 h-3" />
            {savedDocId ? `Saved (Rev ${savedRecord?.revisionNumber || 1})` : `Unsaved Draft`}
          </span>

          {savedRecord?.companySnapshot && (
            <span
              className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200"
              title="This issued document preserves the historical Company Settings active when it was issued"
            >
              <Lock className="w-3 h-3" /> Historical Snapshot
            </span>
          )}

          {paySummary && (
            <span
              className={`inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                paySummary.paymentStatus === 'Paid'
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  : paySummary.paymentStatus === 'Overdue'
                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                  : paySummary.paymentStatus === 'Partially Paid'
                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                  : 'bg-blue-100 text-blue-800 border-blue-200'
              }`}
            >
              {paySummary.paymentStatus} · Due {formatIndianCurrency(paySummary.outstandingBalance)}
            </span>
          )}

          {/* View Mode Toggle */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => onViewModeChange('editor')}
              className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 font-semibold transition ${
                viewMode === 'editor'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Editor Only"
            >
              <Edit3 className="w-3 h-3" />
              <span className="hidden sm:inline">Edit</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('split')}
              className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 font-semibold transition ${
                viewMode === 'split'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Split View (Editor + Live Preview)"
            >
              <Columns className="w-3 h-3" />
              <span className="hidden sm:inline">Split</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('preview')}
              className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 font-semibold transition ${
                viewMode === 'preview'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Full Document Preview"
            >
              <Eye className="w-3 h-3" />
              <span className="hidden sm:inline">Preview</span>
            </button>
          </div>
        </div>

        {/* Right Actions: Status, Save, Revisions, Conversion, Payments, Notes, PDF, Excel, Print, Sample, New */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <select
            value={docStatus}
            onChange={e => onStatusChange(e.target.value as DocumentStatus)}
            className="bg-slate-50 border border-slate-300 text-slate-800 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
            title="Document Status"
          >
            {DOCUMENT_STATUSES.map(st => {
              const disabled = PRIVILEGED_STATUSES.has(st) && !canApproveOrConvert;
              return (
                <option key={st} value={st} disabled={disabled}>
                  {st}
                  {disabled ? ' (Mgr+)' : ''}
                </option>
              );
            })}
          </select>

          <button
            type="button"
            onClick={onSaveDocument}
            disabled={isSaving}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition"
            title={savedDocId ? 'Update saved document in database' : 'Save document to database'}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'Saving...' : savedDocId ? 'Update' : 'Save'}</span>
            {hasUnsavedChanges && (
              <span className="w-2 h-2 rounded-full bg-amber-300 ml-0.5" title="Unsaved changes" />
            )}
          </button>

          {savedDocId && onSaveAsNewDocument && (
            <button
              type="button"
              onClick={onSaveAsNewDocument}
              disabled={isSaving}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-semibold transition"
              title="Save a copy as a brand-new document"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Save As New</span>
            </button>
          )}

          {savedDocId && onDuplicateDocument && (
            <button
              type="button"
              onClick={onDuplicateDocument}
              disabled={isSaving}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-semibold transition"
              title="Duplicate document with a fresh sequence number"
            >
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Duplicate</span>
            </button>
          )}

          {savedDocId && onSaveRevision && (
            <button
              type="button"
              onClick={() => setRevisionModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-semibold transition"
              title="Manage Document Revisions"
            >
              <History className="w-3.5 h-3.5 text-indigo-600" />
              <span>Rev ({revisions.length || 1})</span>
            </button>
          )}

          {activeType === 'quotation' && savedDocId && canApproveOrConvert && onConvertToInvoice && (
            <button
              type="button"
              onClick={onConvertToInvoice}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition"
              title="Convert Quotation into a Tax Invoice (preserves original Quotation)"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Convert to Invoice</span>
            </button>
          )}

          {activeType === 'invoice' && savedDocId && onOpenPayments && (
            <button
              type="button"
              onClick={onOpenPayments}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition"
              title="Record & Track Invoice Payments"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              <span>Payments</span>
            </button>
          )}

          {activeType === 'invoice' && savedDocId && canApproveOrConvert && onOpenAdjustments && (
            <button
              type="button"
              onClick={onOpenAdjustments}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-xs transition"
              title="Credit Notes & Debit Notes"
            >
              <FileMinus2 className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden md:inline">CN / DN</span>
            </button>
          )}

          {activeType === 'amc' && savedDocId && onCreateAmcContractFromDoc && (
            <button
              type="button"
              onClick={onCreateAmcContractFromDoc}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition"
              title="Activate Operational AMC Contract & Schedule 4 PM Visits"
            >
              <ShieldPlus className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Activate Contract</span>
            </button>
          )}

          <button
            type="button"
            onClick={onDownloadPdf}
            disabled={isExporting}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition"
            title="Download A4 PDF"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>

          <button
            type="button"
            onClick={onExportWord}
            disabled={isExporting}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition"
            title="Download Editable Microsoft Word (.docx)"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Word</span>
          </button>

          <button
            type="button"
            onClick={onExportExcel}
            disabled={isExporting}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition"
            title="Export Excel (.xlsx) with live formulas"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>

          <button
            type="button"
            onClick={onExportPptx}
            disabled={isExporting}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition"
            title="Download Editable PowerPoint (.pptx)"
          >
            <Presentation className="w-3.5 h-3.5" />
            <span>PPTX</span>
          </button>

          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition"
            title="Print Dialog"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Print</span>
          </button>

          <button
            type="button"
            onClick={onLoadReference}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-medium transition"
            title={`Load reference sample from ${activeDocMeta.referenceFile}`}
          >
            <BookOpen className="w-3.5 h-3.5 text-blue-600" />
            <span className="hidden xl:inline">Load Sample</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-medium transition"
            title="New blank document with next sequence number"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New</span>
          </button>

          {/* Zoom controls */}
          {viewMode !== 'editor' && (
            <div className="hidden xl:flex items-center gap-0.5 bg-slate-100 rounded-lg p-0.5 border border-slate-200 ml-0.5">
              <button
                type="button"
                onClick={zoomOut}
                className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded transition"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                className="px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:text-slate-900"
                title="Reset Zoom"
              >
                {Math.round(zoomScale * 100)}%
              </button>
              <button
                type="button"
                onClick={zoomIn}
                className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded transition"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Split Content Area */}
      <div className="flex-1 flex overflow-hidden print-container-reset">
        {viewMode !== 'preview' && (
          <div
            className={`${
              viewMode === 'editor' ? 'w-full' : 'w-full lg:w-[46%] xl:w-[44%]'
            } flex flex-col border-r border-slate-200 bg-slate-50/70 overflow-y-auto no-print`}
          >
            <div className="p-5 max-w-3xl mx-auto w-full">
              {activeType === 'quotation' && (
                <QuotationEditor
                  data={quotation}
                  onChange={setQuotation}
                  company={company}
                  onCompanyChange={setCompany}
                  customers={customers}
                  onCustomerCreated={onCustomerCreated}
                />
              )}

              {activeType === 'invoice' && (
                <TaxInvoiceEditor
                  data={invoice}
                  onChange={setInvoice}
                  company={company}
                  onCompanyChange={setCompany}
                  customers={customers}
                  onCustomerCreated={onCustomerCreated}
                />
              )}

              {activeType === 'amc' && (
                <AmcEditor
                  data={amc}
                  onChange={setAmc}
                  company={company}
                  onCompanyChange={setCompany}
                  customers={customers}
                  onCustomerCreated={onCustomerCreated}
                />
              )}
            </div>
          </div>
        )}

        {viewMode !== 'editor' && (
          <div
            className={`${
              viewMode === 'preview' ? 'w-full flex' : 'hidden lg:flex flex-1'
            } bg-slate-300/70 overflow-auto p-6 justify-center items-start print-container-reset`}
          >
            <div
              className="origin-top transition-transform duration-150 print-container-reset"
              style={{ transform: `scale(${zoomScale})` }}
            >
              {activeType === 'quotation' && (
                <QuotationDocument data={quotation} company={previewCompany} />
              )}

              {activeType === 'invoice' && (
                <TaxInvoiceDocument data={invoice} company={previewCompany} />
              )}

              {activeType === 'amc' && (
                <AmcDocument data={amc} company={previewCompany} />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Document Revisions Modal */}
      {revisionModalOpen && savedDocId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-bold">
                  Revision History — {savedRecord?.documentNumber}
                </h3>
              </div>
              <button
                onClick={() => setRevisionModalOpen(false)}
                className="p-1 rounded hover:bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {onSaveRevision && (
                <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-xl space-y-2">
                  <p className="text-xs font-bold text-indigo-900">
                    Create New Snapshot Revision (Rev {(savedRecord?.revisionNumber || 1) + 1})
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={revisionSummaryInput}
                      onChange={e => setRevisionSummaryInput(e.target.value)}
                      placeholder="Change summary (e.g. Revised compressor capacity & discount)"
                      className="flex-1 px-3 py-1.5 text-xs border border-indigo-200 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleSaveNewRevision}
                      disabled={isSaving}
                      className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg"
                    >
                      Save Revision
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {revisions.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    No prior revisions recorded yet.
                  </p>
                ) : (
                  revisions.map(rev => (
                    <div
                      key={rev.id}
                      className="p-3 border border-slate-200 rounded-xl flex items-center justify-between gap-3 bg-white"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10.5px] font-bold">
                            Rev {rev.revisionNumber}
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            {formatIndianCurrency(rev.totalAmount)}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(rev.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          {rev.changeSummary || 'Snapshot saved'} · By {rev.createdBy || 'System'}
                        </p>
                      </div>
                      {onLoadRevisionIntoEditor && (
                        <button
                          type="button"
                          onClick={() => {
                            onLoadRevisionIntoEditor(rev);
                            setRevisionModalOpen(false);
                          }}
                          className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg shrink-0"
                        >
                          Load into Editor
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
