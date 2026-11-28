import React, { useEffect, useState } from 'react';
import { X, FileMinus2, Plus, Ban, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';
import type { SavedDocumentRecord } from '../../types/documents';
import type { AdjustmentNote } from '../../types/invoice';
import { formatIndianCurrency } from '../../utils/calculations';

interface AdjustmentNoteModalProps {
  isOpen: boolean;
  invoice: SavedDocumentRecord | null;
  canManage: boolean;
  onClose: () => void;
  onUpdated: (updatedInvoice: SavedDocumentRecord) => void;
}

export const AdjustmentNoteModal: React.FC<AdjustmentNoteModalProps> = ({
  isOpen,
  invoice,
  canManage,
  onClose,
  onUpdated,
}) => {
  const [notesList, setNotesList] = useState<AdjustmentNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [noteType, setNoteType] = useState<'credit_note' | 'debit_note'>('credit_note');
  const [noteDate, setNoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [subtotal, setSubtotal] = useState('');
  const [gstRate, setGstRate] = useState('18');

  const loadNotes = async () => {
    if (!invoice) return;
    setLoading(true);
    try {
      const list = await api.listAdjustmentNotes(invoice.id);
      setNotesList(list);
    } catch (err: any) {
      setError(err?.message || 'Failed to load credit/debit notes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && invoice) {
      setError(null);
      setSuccessMsg(null);
      setNoteType('credit_note');
      setNoteDate(new Date().toISOString().slice(0, 10));
      setReason('');
      setSubtotal('');
      setGstRate('18');
      loadNotes();
    }
  }, [isOpen, invoice?.id]);

  if (!isOpen || !invoice) return null;

  const numSub = Number(subtotal) || 0;
  const numRate = Number(gstRate) || 0;
  const computedGst = Number(((numSub * numRate) / 100).toFixed(2));
  const computedTotal = Number((numSub + computedGst).toFixed(2));
  const isInterState = Boolean(invoice.gstDetails?.isInterState);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!reason.trim() || numSub <= 0) {
      setError('Reason and positive taxable amount are required.');
      return;
    }

    setSaving(true);
    try {
      const created = await api.createAdjustmentNote({
        noteType,
        invoiceId: invoice.id,
        noteDate,
        reason: reason.trim(),
        subtotal: numSub,
        gstAmount: computedGst,
        totalAmount: computedTotal,
        isInterState,
        items: [
          {
            sNo: 1,
            description: reason.trim(),
            hsn: '998599',
            gstRate: numRate,
            quantity: 1,
            rate: numSub,
            amount: numSub,
          },
        ],
      });
      const refreshed = await api.getDocument(invoice.id);
      setSuccessMsg(`Created ${created.noteNumber} (${formatIndianCurrency(computedTotal)}).`);
      setReason('');
      setSubtotal('');
      onUpdated(refreshed.document);
      await loadNotes();
    } catch (err: any) {
      setError(err?.message || 'Failed to issue adjustment note.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelNote = async (id: string) => {
    if (!window.confirm('Cancel this adjustment note? Invoice net balance will recalculate.')) return;
    setError(null);
    try {
      await api.cancelAdjustmentNote(id);
      const refreshed = await api.getDocument(invoice.id);
      onUpdated(refreshed.document);
      await loadNotes();
    } catch (err: any) {
      setError(err?.message || 'Failed to cancel adjustment note.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileMinus2 className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-sm font-bold">
                Credit Notes &amp; Debit Notes — {invoice.documentNumber}
              </h3>
              <p className="text-xs text-slate-400">
                Original Issued Total: {formatIndianCurrency(invoice.totalAmount)} · Net Adjusted:{' '}
                {formatIndianCurrency(invoice.paymentSummary?.netInvoiceTotal ?? invoice.totalAmount)}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
            GST compliance rule: Original Tax Invoice values stay intact. Post-billing reductions use a{' '}
            <strong>Credit Note</strong> and additional billing uses a <strong>Debit Note</strong>.
          </p>

          {error && (
            <div className="flex items-center gap-2 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {canManage && (
            <form
              onSubmit={handleCreateNote}
              className="p-4 border border-slate-200 rounded-xl space-y-3 bg-white"
            >
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-blue-600" />
                Issue Credit / Debit Note
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Note Type
                  </label>
                  <select
                    value={noteType}
                    onChange={e => setNoteType(e.target.value as 'credit_note' | 'debit_note')}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    <option value="credit_note">Credit Note (-)</option>
                    <option value="debit_note">Debit Note (+)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={noteDate}
                    onChange={e => setNoteDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    GST Rate (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="28"
                    step="0.5"
                    value={gstRate}
                    onChange={e => setGstRate(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Adjustment Reason *
                  </label>
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    placeholder="e.g. Post-delivery quantity revision / extra copper piping"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Taxable Value (INR) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={subtotal}
                    onChange={e => setSubtotal(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-semibold"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-slate-600">
                  GST ({numRate}% {isInterState ? 'IGST' : 'CGST+SGST'}):{' '}
                  <strong>{formatIndianCurrency(computedGst)}</strong> · Note Total:{' '}
                  <strong className="text-slate-900">{formatIndianCurrency(computedTotal)}</strong>
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg shadow-sm disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Issue Note
                </button>
              </div>
            </form>
          )}

          {/* Notes List */}
          <div>
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">
              Issued Notes ({notesList.length})
            </h4>
            {loading ? (
              <p className="text-xs text-slate-500 py-4 text-center">Loading adjustment notes...</p>
            ) : notesList.length === 0 ? (
              <p className="text-xs text-slate-500 py-5 text-center border border-dashed border-slate-200 rounded-xl">
                No Credit Notes or Debit Notes linked to this invoice.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Note No</th>
                      <th className="py-2 px-3">Date &amp; Reason</th>
                      <th className="py-2 px-3 text-right">Total</th>
                      <th className="py-2 px-3">Status</th>
                      {canManage && <th className="py-2 px-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {notesList.map(n => (
                      <tr key={n.id} className={n.status === 'Cancelled' ? 'opacity-50' : ''}>
                        <td className="py-2 px-3">
                          <span className="font-mono font-bold text-slate-900">{n.noteNumber}</span>
                          <span
                            className={`block text-[10px] font-bold uppercase ${
                              n.noteType === 'credit_note' ? 'text-rose-700' : 'text-blue-700'
                            }`}
                          >
                            {n.noteType === 'credit_note' ? 'Credit Note' : 'Debit Note'}
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <span className="text-slate-900">{n.reason}</span>
                          <span className="block text-[11px] text-slate-500">{n.noteDate}</span>
                        </td>
                        <td className="py-2 px-3 text-right font-bold">
                          {n.noteType === 'credit_note' ? '-' : '+'}
                          {formatIndianCurrency(n.totalAmount)}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              n.status === 'Cancelled'
                                ? 'bg-slate-200 text-slate-600'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {n.status}
                          </span>
                        </td>
                        {canManage && (
                          <td className="py-2 px-3 text-right">
                            {n.status !== 'Cancelled' && (
                              <button
                                type="button"
                                onClick={() => handleCancelNote(n.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-50 rounded"
                              >
                                <Ban className="w-3 h-3" /> Cancel
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
