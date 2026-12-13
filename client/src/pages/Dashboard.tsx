import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Code2,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { ChatInput } from '../components/chat/ChatInput';
import { ChatThread } from '../components/chat/ChatThread';
import { CitationDrawer } from '../components/citations/CitationDrawer';
import { UploadModal } from '../components/workspace/UploadModal';
import { WorkspaceSwitcher } from '../components/workspace/WorkspaceSwitcher';
import { useStreamingChat } from '../hooks/useStreamingChat';
import { documentApi, workspaceApi } from '../services/api';
import { Citation, User, Workspace, WorkspaceDocument } from '../types';

interface DashboardProps {
  user: User;
  onLogout: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ user, onLogout }) => {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const {
    messages,
    isLoadingHistory,
    isStreaming,
    error: chatError,
    sendMessage,
    stopStreaming,
    clearHistory,
    dismissError,
  } = useStreamingChat(activeWorkspaceId);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId]
  );

  const hasIndexedDocs = useMemo(
    () => documents.some((d) => d.status === 'indexed'),
    [documents]
  );

  const hasPendingDocs = useMemo(
    () => documents.some((d) => d.status === 'queued' || d.status === 'processing'),
    [documents]
  );

  const loadWorkspaces = useCallback(async () => {
    try {
      const res = await workspaceApi.list();
      setWorkspaces(res.workspaces);
      setActiveWorkspaceId((current) => {
        if (current && res.workspaces.some((w) => w.id === current)) {
          return current;
        }
        return res.workspaces[0]?.id ?? null;
      });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load workspaces');
    }
  }, []);

  const loadDocuments = useCallback(async (wsId: string, showSpinner = true) => {
    if (showSpinner) setIsLoadingDocs(true);
    try {
      const res = await documentApi.list(wsId);
      setDocuments(res.documents);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load documents');
    } finally {
      if (showSpinner) setIsLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  useEffect(() => {
    setActiveCitation(null);
    if (!activeWorkspaceId) {
      setDocuments([]);
      return;
    }
    void loadDocuments(activeWorkspaceId, true);
  }, [activeWorkspaceId, loadDocuments]);

  // Poll BullMQ ingestion progress while documents are queued or processing
  useEffect(() => {
    if (!activeWorkspaceId || !hasPendingDocs) return;

    const timer = setInterval(() => {
      void loadDocuments(activeWorkspaceId, false);
      void loadWorkspaces();
    }, 2500);

    return () => clearInterval(timer);
  }, [activeWorkspaceId, hasPendingDocs, loadDocuments, loadWorkspaces]);

  const handleCreateWorkspace = async (name: string, description: string) => {
    const res = await workspaceApi.create({ name, description });
    setWorkspaces((prev) => [res.workspace, ...prev]);
    setActiveWorkspaceId(res.workspace.id);
  };

  const handleDeleteWorkspace = async (workspaceId: string) => {
    await workspaceApi.remove(workspaceId);
    setWorkspaces((prev) => {
      const remaining = prev.filter((w) => w.id !== workspaceId);
      if (activeWorkspaceId === workspaceId) {
        setActiveWorkspaceId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleUploadFile = async (file: File) => {
    if (!activeWorkspaceId) return;
    const res = await documentApi.uploadFile(activeWorkspaceId, file);
    setDocuments((prev) => [res.document, ...prev]);
    void loadWorkspaces();
  };

  const handleIngestGithub = async (repoUrl: string, branch?: string) => {
    if (!activeWorkspaceId) return;
    const res = await documentApi.ingestGithub(activeWorkspaceId, { repoUrl, branch });
    setDocuments((prev) => [res.document, ...prev]);
    void loadWorkspaces();
  };

  const handleDeleteDocument = async (documentId: string) => {
    if (!activeWorkspaceId) return;
    await documentApi.remove(activeWorkspaceId, documentId);
    setDocuments((prev) => prev.filter((d) => d.id !== documentId));
    if (activeCitation?.documentId === documentId) {
      setActiveCitation(null);
    }
    void loadWorkspaces();
  };

  const combinedError = bannerError ?? chatError;

  return (
    <div className="flex h-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/70 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-800/90 bg-slate-900/95 transition-transform lg:static lg:translate-x-0 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600/20 text-indigo-400">
              <Code2 className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-bold text-white">DevDocs Copilot</span>
              <p className="text-[10px] text-slate-400">MERN + Atlas Vector RAG</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Workspaces & Sources */}
        <div className="min-h-0 flex-1 overflow-hidden">
          <WorkspaceSwitcher
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            documents={documents}
            isLoadingDocs={isLoadingDocs}
            onSelectWorkspace={(wsId) => {
              setActiveWorkspaceId(wsId);
              setIsSidebarOpen(false);
            }}
            onCreateWorkspace={handleCreateWorkspace}
            onDeleteWorkspace={handleDeleteWorkspace}
            onDeleteDocument={handleDeleteDocument}
            onOpenUploadModal={() => setIsUploadOpen(true)}
          />
        </div>

        {/* User Footer */}
        <div className="flex items-center justify-between border-t border-slate-800/80 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-200">{user.name}</p>
            <p className="truncate text-[11px] text-slate-400">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Main Chat Pane */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex items-center justify-between border-b border-slate-800/80 bg-slate-950/90 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              className="rounded-lg border border-slate-800 p-1.5 text-slate-300 hover:bg-slate-900 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-semibold text-white">
                  {activeWorkspace?.name ?? 'Select a Workspace'}
                </h2>
                {activeWorkspace && (
                  <span className="hidden rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 sm:inline-block">
                    {activeWorkspace.chunkCount} vectors
                  </span>
                )}
              </div>
              {activeWorkspace?.description && (
                <p className="truncate text-xs text-slate-400">
                  {activeWorkspace.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsUploadOpen(true)}
              disabled={!activeWorkspaceId}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500/60 hover:bg-slate-800 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5 text-indigo-400" />
              Add Source
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => void clearHistory()}
                title="Clear conversation"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1.5 text-xs text-slate-400 transition hover:bg-slate-900 hover:text-slate-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
          </div>
        </header>

        {/* Error Banner */}
        {combinedError && (
          <div className="flex items-center justify-between border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200 sm:px-6">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{combinedError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setBannerError(null);
                dismissError();
              }}
              className="rounded p-1 hover:bg-rose-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Messages + Input */}
        <ChatThread
          messages={messages}
          isLoadingHistory={isLoadingHistory}
          activeCitation={activeCitation}
          hasIndexedDocs={hasIndexedDocs}
          onSelectCitation={(cit) => setActiveCitation(cit)}
          onSuggestedPrompt={(prompt) => void sendMessage(prompt)}
        />

        <ChatInput
          disabled={!activeWorkspaceId}
          isStreaming={isStreaming}
          hasIndexedDocs={hasIndexedDocs}
          onSend={(q) => void sendMessage(q)}
          onStop={stopStreaming}
        />
      </main>

      {/* Right-side Source Inspection Drawer */}
      <CitationDrawer
        workspaceId={activeWorkspaceId}
        citation={activeCitation}
        onClose={() => setActiveCitation(null)}
      />

      {/* Upload / GitHub Repo Modal */}
      <UploadModal
        isOpen={isUploadOpen}
        workspaceName={activeWorkspace?.name ?? 'Workspace'}
        onClose={() => setIsUploadOpen(false)}
        onUploadFile={handleUploadFile}
        onIngestGithub={handleIngestGithub}
      />
    </div>
  );
};
