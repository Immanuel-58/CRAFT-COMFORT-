import React, { useState } from 'react';
import type { TableConfig } from '../../types/documents';
import { Columns, Plus, Trash2, ChevronDown, ChevronUp } from 'lucide-react';

interface TableConfigBarProps {
  title?: string;
  config: TableConfig;
  onChange: (next: TableConfig) => void;
  editableColumns: Array<{ key: string; defaultLabel: string; defaultWidthPx?: number }>;
}

export const TableConfigBar: React.FC<TableConfigBarProps> = ({
  title = 'Customize Columns & Layout',
  config,
  onChange,
  editableColumns,
}) => {
  const [open, setOpen] = useState(false);

  const columnLabels = config.columnLabels || {};
  const columnWidths = config.columnWidths || {};
  const customColumns = config.customColumns || [];

  const addCustomColumn = () => {
    const id = `col_${Date.now().toString(36)}`;
    onChange({
      ...config,
      customColumns: [...customColumns, { id, label: 'Custom Field', widthPx: 90 }],
    });
  };

  const updateCustomColumn = (id: string, patch: { label?: string; widthPx?: number }) => {
    onChange({
      ...config,
      customColumns: customColumns.map(c => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const removeCustomColumn = (id: string) => {
    onChange({
      ...config,
      customColumns: customColumns.filter(c => c.id !== id),
    });
  };

  return (
    <div className="border border-slate-200 rounded-lg bg-slate-50/80">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-slate-900"
      >
        <span className="inline-flex items-center gap-1.5">
          <Columns className="w-3.5 h-3.5 text-blue-600" />
          {title}
        </span>
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div className="px-3 pb-3 pt-1 border-t border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {editableColumns.map(col => (
              <div key={col.key} className="flex items-center gap-1.5 bg-white p-1.5 rounded border border-slate-200">
                <input
                  type="text"
                  value={columnLabels[col.key] ?? col.defaultLabel}
                  onChange={e =>
                    onChange({
                      ...config,
                      columnLabels: { ...columnLabels, [col.key]: e.target.value },
                    })
                  }
                  placeholder={col.defaultLabel}
                  className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-200 rounded"
                />
                {col.defaultWidthPx !== undefined && (
                  <input
                    type="number"
                    min={32}
                    max={400}
                    value={columnWidths[col.key] ?? col.defaultWidthPx}
                    onChange={e =>
                      onChange({
                        ...config,
                        columnWidths: {
                          ...columnWidths,
                          [col.key]: Math.max(32, Number(e.target.value) || col.defaultWidthPx || 80),
                        },
                      })
                    }
                    className="w-16 px-1.5 py-1 text-xs border border-slate-200 rounded text-right"
                    title="Column width (px)"
                  />
                )}
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700 uppercase">
                Custom Table Columns ({customColumns.length})
              </span>
              <button
                type="button"
                onClick={addCustomColumn}
                className="inline-flex items-center gap-1 px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold rounded"
              >
                <Plus className="w-3 h-3" /> Add Column
              </button>
            </div>
            {customColumns.map(cc => (
              <div key={cc.id} className="flex items-center gap-2">
                <input
                  type="text"
                  value={cc.label}
                  onChange={e => updateCustomColumn(cc.id, { label: e.target.value })}
                  className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                  placeholder="Column Heading"
                />
                <input
                  type="number"
                  min={40}
                  max={240}
                  value={cc.widthPx || 90}
                  onChange={e =>
                    updateCustomColumn(cc.id, {
                      widthPx: Math.max(40, Number(e.target.value) || 90),
                    })
                  }
                  className="w-16 px-2 py-1 text-xs border border-slate-300 rounded bg-white text-right"
                  title="Width (px)"
                />
                <button
                  type="button"
                  onClick={() => removeCustomColumn(cc.id)}
                  className="p-1 text-red-500 hover:text-red-700"
                  title="Remove Column"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
