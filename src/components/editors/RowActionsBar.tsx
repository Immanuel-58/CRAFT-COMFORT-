import React from 'react';
import { ArrowUp, ArrowDown, Copy, Trash2, ArrowUpFromLine, ArrowDownFromLine } from 'lucide-react';

interface RowActionsBarProps {
  index: number;
  totalRows: number;
  minRows?: number;
  onInsertAbove: () => void;
  onInsertBelow: () => void;
  onDuplicate: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}

export const RowActionsBar: React.FC<RowActionsBarProps> = ({
  index,
  totalRows,
  minRows = 1,
  onInsertAbove,
  onInsertBelow,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  onDelete,
}) => (
  <div className="flex items-center gap-0.5">
    <button
      type="button"
      onClick={onInsertAbove}
      className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded"
      title="Insert Row Above"
    >
      <ArrowUpFromLine className="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onClick={onInsertBelow}
      className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded"
      title="Insert Row Below"
    >
      <ArrowDownFromLine className="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onClick={onDuplicate}
      className="p-1 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded"
      title="Duplicate Row"
    >
      <Copy className="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onClick={onMoveUp}
      disabled={index === 0}
      className="p-1 text-slate-500 hover:text-slate-800 disabled:opacity-30 rounded"
      title="Move Row Up"
    >
      <ArrowUp className="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onClick={onMoveDown}
      disabled={index === totalRows - 1}
      className="p-1 text-slate-500 hover:text-slate-800 disabled:opacity-30 rounded"
      title="Move Row Down"
    >
      <ArrowDown className="w-3.5 h-3.5" />
    </button>
    {totalRows > minRows && (
      <button
        type="button"
        onClick={onDelete}
        className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
        title="Delete Row"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    )}
  </div>
);
