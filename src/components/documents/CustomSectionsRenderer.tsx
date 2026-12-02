import React from 'react';
import type { CustomSection } from '../../types/documents';

interface CustomSectionsRendererProps {
  sections?: CustomSection[];
  placement: 'before_table' | 'after_table' | 'before_signature';
}

export const CustomSectionsRenderer: React.FC<CustomSectionsRendererProps> = ({
  sections,
  placement,
}) => {
  if (!sections || sections.length === 0) return null;
  const matching = sections.filter(s => (s.placement || 'after_table') === placement);
  if (matching.length === 0) return null;

  return (
    <div className="space-y-2.5 my-3">
      {matching.map(sec => {
        const widthPct = Math.min(100, Math.max(50, sec.widthPercent || 100));
        return (
          <div
            key={sec.id}
            className="border border-gray-300 bg-gray-50/70 p-2.5 rounded-sm text-[11px] leading-relaxed avoid-break"
            style={{
              width: `${widthPct}%`,
              minHeight: sec.minHeightPx ? `${sec.minHeightPx}px` : undefined,
              wordBreak: 'break-word',
              overflowWrap: 'anywhere',
            }}
          >
            {sec.title && (
              <div className="font-bold text-[#1f4e78] uppercase text-[11px] mb-1 border-b border-gray-200 pb-0.5">
                {sec.title}
              </div>
            )}
            <div className="whitespace-pre-wrap text-gray-900">{sec.content}</div>
          </div>
        );
      })}
    </div>
  );
};
