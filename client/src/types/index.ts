export interface User {
  id: string;
  name: string;
  email: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  documentCount: number;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export type DocumentSourceType = 'file' | 'github';
export type DocumentStatus = 'queued' | 'processing' | 'indexed' | 'failed';

export interface WorkspaceDocument {
  id: string;
  workspaceId: string;
  title: string;
  sourceType: DocumentSourceType;
  fileExtension?: string;
  sourceUrl?: string;
  fileSize: number;
  status: DocumentStatus;
  chunkCount: number;
  fileCount: number;
  errorMessage?: string;
  indexedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Citation {
  index: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  sourceType: DocumentSourceType;
  filePath?: string;
  sourceUrl?: string;
  pageNumber?: number;
  startLine?: number;
  endLine?: number;
  section?: string;
  score: number;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  workspaceId: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  model?: string;
  cached?: boolean;
  isStreaming?: boolean;
  createdAt: string;
}

export interface ChunkDetail {
  id: string;
  documentId: string;
  chunkIndex: number;
  tokenCount: number;
  content: string;
  metadata: {
    workspaceId: string;
    documentId: string;
    documentTitle: string;
    sourceType: DocumentSourceType;
    filePath?: string;
    sourceUrl?: string;
    pageNumber?: number;
    startLine?: number;
    endLine?: number;
    section?: string;
  };
  previousContent: string | null;
  nextContent: string | null;
}
