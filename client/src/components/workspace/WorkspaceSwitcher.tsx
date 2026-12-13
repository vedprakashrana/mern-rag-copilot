import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileText,
  FolderGit2,
  FolderPlus,
  Layers,
  Loader2,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Workspace, WorkspaceDocument } from '../../types';

interface WorkspaceSwitcherProps {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  documents: WorkspaceDocument[];
  isLoadingDocs: boolean;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name: string, description: string) => Promise<void>;
  onDeleteWorkspace: (workspaceId: string) => Promise<void>;
  onDeleteDocument: (documentId: string) => Promise<void>;
  onOpenUploadModal: () => void;
}

export const WorkspaceSwitcher: React.FC<WorkspaceSwitcherProps> = ({
  workspaces,
  activeWorkspaceId,
  documents,
  isLoadingDocs,
  onSelectWorkspace,
  onCreateWorkspace,
  onDeleteWorkspace,
  onDeleteDocument,
  onOpenUploadModal,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreateWorkspace(newName.trim(), newDescription.trim());
      setNewName('');
      setNewDescription('');
      setIsCreating(false);
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusBadge = (doc: WorkspaceDocument) => {
    switch (doc.status) {
      case 'indexed':
        return (
          <span
            title={`Indexed (${doc.chunkCount} chunks)`}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300"
          >
            <CheckCircle2 className="h-3 w-3" />
            {doc.chunkCount} chunks
          </span>
        );
      case 'processing':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
            <Loader2 className="h-3 w-3 animate-spin" />
            Indexing
          </span>
        );
      case 'queued':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
            <Clock className="h-3 w-3" />
            Queued
          </span>
        );
      case 'failed':
        return (
          <span
            title={doc.errorMessage ?? 'Ingestion failed'}
            className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300"
          >
            <XCircle className="h-3 w-3" />
            Failed
          </span>
        );
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Workspaces Header */}
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">
          <Layers className="h-3.5 w-3.5 text-indigo-400" />
          Workspaces
        </div>
        <button
          type="button"
          onClick={() => setIsCreating((v) => !v)}
          title="New workspace"
          className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
        >
          <FolderPlus className="h-3.5 w-3.5 text-indigo-400" />
          New
        </button>
      </div>

      {/* Inline Create Workspace Form */}
      {isCreating && (
        <form
          onSubmit={handleCreate}
          className="mx-3 mb-3 space-y-2 rounded-lg border border-slate-800 bg-slate-900/90 p-3"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Workspace name (e.g. Payments API)"
            className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            required
          />
          <input
            type="text"
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Optional description"
            className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="rounded-md px-2.5 py-1 text-xs text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !newName.trim()}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3 w-3 animate-spin" />}
              Create
            </button>
          </div>
        </form>
      )}

      {/* Workspace List */}
      <div className="max-h-52 space-y-1 overflow-y-auto px-3">
        {workspaces.map((ws) => {
          const isActive = ws.id === activeWorkspaceId;
          return (
            <div
              key={ws.id}
              onClick={() => onSelectWorkspace(ws.id)}
              className={`group flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 transition ${
                isActive
                  ? 'border border-indigo-500/40 bg-indigo-500/15 text-white'
                  : 'border border-transparent text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{ws.name}</p>
                <p className="truncate text-[11px] text-slate-400">
                  {ws.documentCount} docs · {ws.chunkCount} chunks
                </p>
              </div>
              {workspaces.length > 1 && (
                <button
                  type="button"
                  title="Delete workspace"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onDeleteWorkspace(ws.id);
                  }}
                  className="ml-2 hidden rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300 group-hover:block"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Knowledge Sources Section */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 px-4 pt-4 pb-2">
        <span className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
          Sources ({documents.length})
        </span>
        <button
          type="button"
          onClick={onOpenUploadModal}
          disabled={!activeWorkspaceId}
          className="inline-flex items-center gap-1 rounded-md bg-indigo-600/20 px-2 py-1 text-xs font-medium text-indigo-300 transition hover:bg-indigo-600/30 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Source
        </button>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-4">
        {isLoadingDocs ? (
          <div className="flex items-center gap-2 px-2 py-4 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            Loading workspace sources...
          </div>
        ) : documents.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/40 p-4 text-center">
            <p className="text-xs text-slate-400">No documents indexed yet.</p>
            <button
              type="button"
              onClick={onOpenUploadModal}
              disabled={!activeWorkspaceId}
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              <Plus className="h-3.5 w-3.5" />
              Upload docs or GitHub repo
            </button>
          </div>
        ) : (
          documents.map((doc) => (
            <div
              key={doc.id}
              className="group rounded-lg border border-slate-800/80 bg-slate-900/60 p-2.5 transition hover:border-slate-700"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  {doc.sourceType === 'github' ? (
                    <FolderGit2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
                  ) : (
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-200" title={doc.title}>
                      {doc.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {renderStatusBadge(doc)}
                      {doc.sourceType === 'github' && doc.fileCount > 0 && (
                        <span className="text-[11px] text-slate-500">
                          {doc.fileCount} files
                        </span>
                      )}
                    </div>
                    {doc.status === 'failed' && doc.errorMessage && (
                      <p className="mt-1 line-clamp-2 text-[11px] text-rose-400">
                        {doc.errorMessage}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  title="Remove source"
                  onClick={() => void onDeleteDocument(doc.id)}
                  className="shrink-0 rounded p-1 text-slate-500 opacity-0 transition hover:bg-rose-500/20 hover:text-rose-300 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
