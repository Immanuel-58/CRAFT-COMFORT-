import React from 'react';
import type { CustomSection } from '../../types/documents';
import { Plus, Trash2, Copy, ArrowUp, ArrowDown } from 'lucide-react';

const SECTION_PRESETS: Array<{ label: string; title: string; content: string }> = [
  { label: '+ Additional Description', title: 'Additional Description', content: '' },
  { label: '+ Work Details', title: 'Additional Work Details', content: '' },
  { label: '+ Special Conditions', title: 'Special Conditions', content: '' },
  { label: '+ Customer Instructions', title: 'Customer Instructions', content: '' },
  { label: '+ Technical Specs', title: 'Technical Specifications', content: '' },
  { label: '+ Payment Terms', title: 'Additional Payment Terms', content: '' },
  { label: '+ Notes', title: 'Notes', content: '' },
];

interface CustomSectionsEditorProps {
  sections: CustomSection[];
  onChange: (sections: CustomSection[]) => void;
}

export const CustomSectionsEditor: React.FC<CustomSectionsEditorProps> = ({
  sections,
  onChange,
}) => {
  const addSection = (title = 'Custom Section', content = '') => {
    const newSec: CustomSection = {
      id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      content,
      widthPercent: 100,
      minHeightPx: 72,
      placement: 'after_table',
    };
    onChange([...sections, newSec]);
  };

  const updateSection = (id: string, patch: Partial<CustomSection>) => {
    onChange(sections.map(s => (s.id === id ? { ...s, ...patch } : s)));
  };

  const duplicateSection = (idx: number) => {
    const src = sections[idx];
    const copy: CustomSection = {
      ...src,
      id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${src.title} (Copy)`,
    };
    const next = [...sections];
    next.splice(idx + 1, 0, copy);
    onChange(next);
  };

  const removeSection = (id: string) => {
    onChange(sections.filter(s => s.id !== id));
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChange(next);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Additional Sections & Custom Text Boxes
          </h3>
          <p className="text-[11px] text-slate-500">
            Insert, resize, reorder, duplicate, or edit custom sections without breaking A4 layout.
          </p>
        </div>
        <button
          type="button"
          onClick={() => addSection()}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition"
        >
          <Plus className="w-3.5 h-3.5" /> Add Text Box
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SECTION_PRESETS.map(preset => (
          <button
            key={preset.title}
            type="button"
            onClick={() => addSection(preset.title, preset.content)}
            className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 rounded border border-slate-200 transition"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {sections.length === 0 ? (
        <p className="text-xs text-slate-400 italic py-2">
          No custom sections added yet. Use the buttons above to insert a custom section.
        </p>
      ) : (
        <div className="space-y-3">
          {sections.map((sec, idx) => (
            <div
              key={sec.id}
              className="border border-slate-200 rounded-lg p-3 bg-slate-50/70 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={sec.title}
                  onChange={e => updateSection(sec.id, { title: e.target.value })}
                  placeholder="Section Heading"
                  className="flex-1 min-w-[180px] px-2.5 py-1 text-xs font-bold border border-slate-300 rounded bg-white"
                />
                <div className="flex items-center gap-1">
                  <select
                    value={sec.placement || 'after_table'}
                    onChange={e =>
                      updateSection(sec.id, {
                        placement: e.target.value as CustomSection['placement'],
                      })
                    }
                    className="px-2 py-1 text-[11px] border border-slate-300 rounded bg-white"
                    title="Placement in Document"
                  >
                    <option value="before_table">Before Table</option>
                    <option value="after_table">After Table</option>
                    <option value="before_signature">Before Signature</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => moveSection(idx, -1)}
                    disabled={idx === 0}
                    className="p-1 text-slate-500 hover:text-slate-800 disabled:opacity-30"
                    title="Move Up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(idx, 1)}
                    disabled={idx === sections.length - 1}
                    className="p-1 text-slate-500 hover:text-slate-800 disabled:opacity-30"
                    title="Move Down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateSection(idx)}
                    className="p-1 text-slate-500 hover:text-blue-600"
                    title="Duplicate Section"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSection(sec.id)}
                    className="p-1 text-slate-500 hover:text-red-600"
                    title="Delete Section"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                value={sec.content}
                onChange={e => updateSection(sec.id, { content: e.target.value })}
                rows={3}
                placeholder="Enter multiline text, specifications, or conditions..."
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white resize-y"
                style={{ minHeight: `${sec.minHeightPx || 72}px` }}
              />

              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                <label className="flex items-center gap-2">
                  <span>Width: {sec.widthPercent || 100}%</span>
                  <input
                    type="range"
                    min={50}
                    max={100}
                    step={5}
                    value={sec.widthPercent || 100}
                    onChange={e =>
                      updateSection(sec.id, { widthPercent: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span>Min Height: {sec.minHeightPx || 72}px</span>
                  <input
                    type="range"
                    min={40}
                    max={300}
                    step={8}
                    value={sec.minHeightPx || 72}
                    onChange={e =>
                      updateSection(sec.id, { minHeightPx: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
