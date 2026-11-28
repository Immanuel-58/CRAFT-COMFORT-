import React, { useEffect, useState } from 'react';
import { X, IndianRupee, Plus, Trash2, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';
import type { SavedDocumentRecord } from '../../types/documents';
import { PAYMENT_METHODS, type PaymentRecord } from '../../types/invoice';
import { formatIndianCurrency } from '../../utils/calculations';

interface PaymentsModalProps {
  isOpen: boolean;
  invoice: SavedDocumentRecord | null;
  canDelete: boolean;
  onClose: () => void;
  onUpdated: (updatedInvoice: SavedDocumentRecord) => void;
}

export const PaymentsModal: React.FC<PaymentsModalProps> = ({
  isOpen,
  invoice,
  canDelete,
  onClose,
  onUpdated,
}) => {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<string>('NEFT / RTGS');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');

  const summary = invoice?.paymentSummary;

  const loadPayments = async () => {
    if (!invoice) return;
    setLoading(true);
    try {
      const list = await api.listPayments(invoice.id);
      setPayments(list);
    } catch (err: any) {
      setError(err?.message || 'Failed to load payments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && invoice) {
      setError(null);
      setSuccessMsg(null);
      const balance = invoice.paymentSummary?.outstandingBalance ?? invoice.totalAmount;
      setAmount(balance > 0 ? String(Number(balance.toFixed(2))) : '');
      setPaymentDate(new Date().toISOString().slice(0, 10));
      setReferenceNumber('');
      setNotes('');
      loadPayments();
    }
  }, [isOpen, invoice?.id]);

  if (!isOpen || !invoice) return null;

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      setError('Enter a valid payment amount greater than 0.');
      return;
    }

    setSaving(true);
    try {
      await api.recordPayment({
        invoiceId: invoice.id,
        amount: numericAmount,
        paymentDate,
        paymentMethod,
        referenceNumber: referenceNumber.trim(),
        notes: notes.trim(),
      });
      const refreshed = await api.getDocument(invoice.id);
      setSuccessMsg(`Recorded payment of ${formatIndianCurrency(numericAmount)}.`);
      setReferenceNumber('');
      setNotes('');
      const remaining = refreshed.document.paymentSummary?.outstandingBalance ?? 0;
      setAmount(remaining > 0 ? String(Number(remaining.toFixed(2))) : '');
      onUpdated(refreshed.document);
      await loadPayments();
    } catch (err: any) {
      setError(err?.message || 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!window.confirm('Remove this recorded payment entry?')) return;
    setError(null);
    try {
      await api.deletePayment(paymentId);
      const refreshed = await api.getDocument(invoice.id);
      onUpdated(refreshed.document);
      await loadPayments();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete payment.');
    }
  };

  const statusBadgeColor = (st?: string) => {
    switch (st) {
      case 'Paid':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'Partially Paid':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'Overdue':
        return 'bg-rose-100 text-rose-800 border-rose-200';
      case 'Cancelled':
        return 'bg-slate-200 text-slate-600 border-slate-300';
      default:
        return 'bg-blue-100 text-blue-800 border-blue-200';
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <IndianRupee className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">
                Invoice Payments &amp; Receivables — {invoice.documentNumber}
              </h3>
              <p className="text-xs text-slate-400">{invoice.customerName}</p>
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
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div>
              <p className="text-[11px] text-slate-500">Net Invoice Total</p>
              <p className="text-sm font-bold text-slate-900">
                {formatIndianCurrency(summary?.netInvoiceTotal ?? invoice.totalAmount)}
              </p>
              {summary && summary.netAdjustments !== 0 && (
                <p className="text-[10px] text-slate-500">
                  Adj: {summary.netAdjustments > 0 ? '+' : ''}
                  {formatIndianCurrency(summary.netAdjustments)}
                </p>
              )}
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Received</p>
              <p className="text-sm font-bold text-emerald-700">
                {formatIndianCurrency(summary?.amountReceived ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Balance Due</p>
              <p className="text-sm font-bold text-rose-700">
                {formatIndianCurrency(summary?.outstandingBalance ?? invoice.totalAmount)}
              </p>
            </div>
            <div className="flex flex-col justify-center items-start sm:items-end">
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full border ${statusBadgeColor(
                  summary?.paymentStatus
                )}`}
              >
                {summary?.paymentStatus || 'Unpaid'}
              </span>
            </div>
          </div>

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

          {/* Record Payment Form */}
          {(summary?.outstandingBalance ?? invoice.totalAmount) > 0.01 &&
            summary?.paymentStatus !== 'Cancelled' && (
              <form
                onSubmit={handleRecordPayment}
                className="p-4 border border-slate-200 rounded-xl space-y-3 bg-white"
              >
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-blue-600" />
                  Record New Receipt
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Amount (INR) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={amount}
                      onChange={e => setAmount(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Payment Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={paymentDate}
                      onChange={e => setPaymentDate(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Method
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={e => setPaymentMethod(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {PAYMENT_METHODS.map(m => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Reference / UTR / Cheque No.
                    </label>
                    <input
                      type="text"
                      value={referenceNumber}
                      onChange={e => setReferenceNumber(e.target.value)}
                      placeholder="UTR / Cheque Ref"
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Notes / Remarks
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder="Optional note"
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg shadow-sm disabled:opacity-50"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Save Receipt
                  </button>
                </div>
              </form>
            )}

          {/* Recorded Payments Ledger */}
          <div>
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">
              Payment History ({payments.length})
            </h4>
            {loading ? (
              <p className="text-xs text-slate-500 py-4 text-center">Loading payment receipts...</p>
            ) : payments.length === 0 ? (
              <p className="text-xs text-slate-500 py-5 text-center border border-dashed border-slate-200 rounded-xl">
                No payments recorded for this invoice yet.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Method &amp; Ref</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                      <th className="py-2 px-3">Recorded By</th>
                      {canDelete && <th className="py-2 px-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.map(p => (
                      <tr key={p.id}>
                        <td className="py-2 px-3 font-medium text-slate-900">{p.paymentDate}</td>
                        <td className="py-2 px-3">
                          <span className="font-semibold text-slate-800">{p.paymentMethod}</span>
                          {p.referenceNumber && (
                            <span className="block text-[11px] text-slate-500 font-mono">
                              Ref: {p.referenceNumber}
                            </span>
                          )}
                          {p.notes && (
                            <span className="block text-[11px] text-slate-400">{p.notes}</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-emerald-700">
                          {formatIndianCurrency(p.amount)}
                        </td>
                        <td className="py-2 px-3 text-slate-500">{p.recordedBy || '-'}</td>
                        {canDelete && (
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeletePayment(p.id)}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                              title="Remove Payment Entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
