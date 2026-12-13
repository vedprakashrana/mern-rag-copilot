import React from 'react';
import { Citation } from '../../types';

interface CitationBadgeProps {
  citation: Citation;
  isActive?: boolean;
  onClick: (citation: Citation) => void;
}

export const CitationBadge: React.FC<CitationBadgeProps> = ({
  citation,
  isActive = false,
  onClick,
}) => {
  const locationHint = citation.filePath ?? citation.documentTitle;
  const lineHint =
    citation.pageNumber !== undefined
      ? `p.${citation.pageNumber}`
      : citation.startLine !== undefined
        ? `L${citation.startLine}`
        : '';

  return (
    <button
      type="button"
      onClick={() => onClick(citation)}
      title={`${locationHint}${lineHint ? ` (${lineHint})` : ''} — ${Math.round(citation.score * 100)}% match`}
      className={`mx-0.5 inline-flex items-center justify-center rounded px-1.5 py-0.5 align-baseline font-mono text-[11px] font-semibold transition ${
        isActive
          ? 'bg-indigo-500 text-white ring-2 ring-indigo-300/60'
          : 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/35 hover:text-white'
      }`}
    >
      [{citation.index}]
    </button>
  );
};
