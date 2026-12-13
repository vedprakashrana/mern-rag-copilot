import React, { useRef, useState } from 'react';
import {
  FileUp,
  FolderGit2,
  Loader2,
  UploadCloud,
  X,
} from 'lucide-react';

interface UploadModalProps {
  isOpen: boolean;
  workspaceName: string;
  onClose: () => void;
  onUploadFile: (file: File) => Promise<void>;
  onIngestGithub: (repoUrl: string, branch?: string) => Promise<void>;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  workspaceName,
  onClose,
  onUploadFile,
  onIngestGithub,
}) => {
  const [activeTab, setActiveTab] = useState<'file' | 'github'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const validateAndSelectFile = (file: File) => {
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!['.pdf', '.md', '.txt'].includes(ext)) {
      setError('Unsupported file format. Please select a .pdf, .md, or .txt file.');
      return;
    }
    setError(null);
    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) validateAndSelectFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      if (activeTab === 'file') {
        if (!selectedFile) {
          setError('Please select a document to upload.');
          setIsSubmitting(false);
          return;
        }
        await onUploadFile(selectedFile);
        setSelectedFile(null);
      } else {
        if (!repoUrl.trim()) {
          setError('Please enter a GitHub repository URL.');
          setIsSubmitting(false);
          return;
        }
        await onIngestGithub(repoUrl.trim(), branch.trim() || undefined);
        setRepoUrl('');
        setBranch('');
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to queue ingestion job');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">Add Knowledge Source</h2>
            <p className="text-xs text-slate-400">
              Indexed asynchronously into <span className="text-indigo-300">{workspaceName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-2 border-b border-slate-800 px-6 py-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab('file');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition ${
              activeTab === 'file'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <FileUp className="h-4 w-4" />
            Upload Document
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('github');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition ${
              activeTab === 'github'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <FolderGit2 className="h-4 w-4" />
            GitHub Repository
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {activeTab === 'file' ? (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.md,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) validateAndSelectFile(file);
                }}
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
                  isDragging
                    ? 'border-indigo-400 bg-indigo-500/10'
                    : 'border-slate-700 bg-slate-950/60 hover:border-slate-600'
                }`}
              >
                <UploadCloud className="mb-3 h-9 w-9 text-indigo-400" />
                {selectedFile ? (
                  <div>
                    <p className="text-sm font-medium text-white">{selectedFile.name}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {(selectedFile.size / 1024).toFixed(1)} KB · Click to replace
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm font-medium text-slate-200">
                      Drop your file here or click to browse
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Supports <code className="text-indigo-300">.pdf</code>,{' '}
                      <code className="text-indigo-300">.md</code>, and{' '}
                      <code className="text-indigo-300">.txt</code> (max 20 MB)
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Public GitHub Repository URL
                </label>
                <input
                  type="url"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/expressjs/express"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Branch <span className="text-slate-500">(optional, defaults to repo default)</span>
                </label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="main"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-slate-400">
                Indexes up to 80 documentation and source files via GitHub API in a background BullMQ worker.
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {activeTab === 'file' ? 'Upload & Index' : 'Queue Repository'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
