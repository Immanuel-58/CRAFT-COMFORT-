import React, { useState } from 'react';
import type { GstMode } from '../../types/documents';
import { formatIndianCurrency } from '../../utils/calculations';

const PRESET_RATES = [0, 5, 12, 18, 24];

interface GstConfigPanelProps {
  gstMode: GstMode;
  onGstModeChange: (mode: GstMode) => void;
  gstRate: number;
  onGstRateChange: (rate: number) => void;
  isInterState: boolean;
  onInterStateChange: (isInterState: boolean) => void;
  taxableAmount: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalGst: number;
  grandTotal: number;
  rateLabel?: string;
}

export const GstConfigPanel: React.FC<GstConfigPanelProps> = ({
  gstMode,
  onGstModeChange,
  gstRate,
  onGstRateChange,
  isInterState,
  onInterStateChange,
  taxableAmount,
  totalCgst,
  totalSgst,
  totalIgst,
  totalGst,
  grandTotal,
  rateLabel = 'Default GST Rate (%)',
}) => {
  const isCustomRate = !PRESET_RATES.includes(gstRate);
  const [showCustomInput, setShowCustomInput] = useState(isCustomRate);

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
          GST Calculation Mode
        </span>
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
          {(
            [
              { id: 'exclusive', label: 'GST Exclusive' },
              { id: 'inclusive', label: 'GST Inclusive' },
              { id: 'none', label: 'Without GST' },
            ] as const
          ).map(opt => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onGstModeChange(opt.id)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                gstMode === opt.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {gstMode !== 'none' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {rateLabel}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_RATES.map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setShowCustomInput(false);
                    onGstRateChange(r);
                  }}
                  className={`px-2 py-1 text-xs font-semibold rounded border transition ${
                    !showCustomInput && gstRate === r
                      ? 'bg-blue-50 border-blue-500 text-blue-700'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {r}%
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowCustomInput(true)}
                className={`px-2 py-1 text-xs font-semibold rounded border transition ${
                  showCustomInput || isCustomRate
                    ? 'bg-blue-50 border-blue-500 text-blue-700'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Custom
              </button>
              {(showCustomInput || isCustomRate) && (
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={gstRate}
                  onChange={e => onGstRateChange(Math.max(0, Number(e.target.value) || 0))}
                  className="w-16 px-2 py-1 text-xs font-semibold border border-blue-400 rounded bg-white"
                  aria-label="Custom GST Rate"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Tax Supply Type
            </label>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
              <button
                type="button"
                onClick={() => onInterStateChange(false)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                  !isInterState
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Intra-State (CGST + SGST)
              </button>
              <button
                type="button"
                onClick={() => onInterStateChange(true)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                  isInterState
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Inter-State (IGST)
              </button>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
          Without GST mode active — no CGST, SGST, or IGST will be charged or added.
        </p>
      )}

      {/* Live Financial Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-xs">
        <div>
          <span className="text-slate-500 block text-[10px] uppercase">Taxable Value</span>
          <strong className="text-slate-900">{formatIndianCurrency(taxableAmount)}</strong>
        </div>
        {gstMode === 'none' ? (
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">Tax Treatment</span>
            <strong className="text-slate-700">Without GST (₹0.00)</strong>
          </div>
        ) : isInterState ? (
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">IGST</span>
            <strong className="text-slate-900">{formatIndianCurrency(totalIgst)}</strong>
          </div>
        ) : (
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">CGST + SGST</span>
            <strong className="text-slate-900">
              {formatIndianCurrency(totalCgst)} + {formatIndianCurrency(totalSgst)}
            </strong>
          </div>
        )}
        <div>
          <span className="text-slate-500 block text-[10px] uppercase">Total GST</span>
          <strong className="text-slate-900">{formatIndianCurrency(totalGst)}</strong>
        </div>
        <div>
          <span className="text-slate-500 block text-[10px] uppercase">Grand Total</span>
          <strong className="text-blue-700 text-sm">{formatIndianCurrency(grandTotal)}</strong>
        </div>
      </div>
    </div>
  );
};
