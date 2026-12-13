import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  FileText,
  FolderGit2,
  Hash,
  Loader2,
  X,
} from 'lucide-react';
import { documentApi } from '../../services/api';
import { ChunkDetail, Citation } from '../../types';

interface CitationDrawerProps {
  workspaceId: string | null;
  citation: Citation | null;
  onClose: () => void;
}

export const CitationDrawer: React.FC<CitationDrawerProps> = ({
  workspaceId,
  citation,
  onClose,
}) => {
  const [detail, setDetail] = useState<ChunkDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workspaceId || !citation) {
      setDetail(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);

    documentApi
      .getChunkDetail(workspaceId, citation.chunkId)
      .then((res) => {
        if (!cancelled) {
          setDetail(res.chunk);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to fetch full source chunk');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [workspaceId, citation]);

  if (!citation) return null;

  return (
    <aside className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-800 bg-slate-900 shadow-2xl lg:static lg:z-0 lg:w-96 lg:shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <span className="rounded bg-indigo-500/20 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-300">
            Source [{citation.index}]
          </span>
          <span className="text-xs text-slate-400">
            {Math.round(citation.score * 100)}% similarity
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close source drawer"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Metadata */}
      <div className="space-y-2 border-b border-slate-800 bg-slate-950/60 px-4 py-3">
        <div className="flex items-start gap-2">
          {citation.sourceType === 'github' ? (
            <FolderGit2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
          ) : (
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">
              {citation.documentTitle}
            </p>
            {citation.filePath && citation.filePath !== citation.documentTitle && (
              <p className="truncate font-mono text-xs text-indigo-300">
                {citation.filePath}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          {citation.pageNumber !== undefined && (
            <span className="rounded bg-slate-800 px-2 py-0.5">
              Page {citation.pageNumber}
            </span>
          )}
          {citation.startLine !== undefined && citation.endLine !== undefined && (
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono">
              Lines {citation.startLine}–{citation.endLine}
            </span>
          )}
          {citation.section && (
            <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5">
              <Hash className="h-3 w-3 text-indigo-400" />
              {citation.section}
            </span>
          )}
          {citation.sourceUrl && (
            <a
              href={citation.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300"
            >
              Open on GitHub
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* Content Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            Loading full chunk &amp; adjacent context...
          </div>
        ) : (
          <>
            {error && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                {error}. Showing retrieved snippet instead.
              </div>
            )}

            {detail?.previousContent && (
              <div>
                <p className="mb-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                  Previous Context
                </p>
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800/70 bg-slate-950/40 p-3 font-mono text-[11px] leading-relaxed text-slate-400">
                  {detail.previousContent}
                </pre>
              </div>
            )}

            <div>
              <div className="mb-1 flex items-center justify-between">
                <p className="text-[10px] font-semibold tracking-wider text-indigo-300 uppercase">
                  Matched Chunk {detail ? `#${detail.chunkIndex + 1}` : ''}
                </p>
                {detail && (
                  <span className="font-mono text-[10px] text-slate-500">
                    ~{detail.tokenCount} tokens
                  </span>
                )}
              </div>
              <pre className="whitespace-pre-wrap rounded-xl border border-indigo-500/40 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100">
                {detail?.content ?? citation.snippet}
              </pre>
            </div>

            {detail?.nextContent && (
              <div>
                <p className="mb-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                  Following Context
                </p>
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800/70 bg-slate-950/40 p-3 font-mono text-[11px] leading-relaxed text-slate-400">
                  {detail.nextContent}
                </pre>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
