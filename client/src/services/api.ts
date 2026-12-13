import {
  AuthResponse,
  ChatMessage,
  ChunkDetail,
  User,
  Workspace,
  WorkspaceDocument,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';
const TOKEN_STORAGE_KEY = 'rag_copilot_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    const errorMsg =
      payload?.error ??
      (Array.isArray(payload?.details) && payload.details[0]?.message) ??
      `Request failed (${response.status})`;
    throw new ApiError(errorMsg, response.status);
  }

  return payload as T;
}

export const authApi = {
  register(data: { name: string; email: string; password: string }): Promise<AuthResponse> {
    return request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  login(data: { email: string; password: string }): Promise<AuthResponse> {
    return request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  me(): Promise<{ user: User }> {
    return request<{ user: User }>('/auth/me');
  },
};

export const workspaceApi = {
  list(): Promise<{ workspaces: Workspace[] }> {
    return request<{ workspaces: Workspace[] }>('/workspaces');
  },

  create(data: { name: string; description?: string }): Promise<{ workspace: Workspace }> {
    return request<{ workspace: Workspace }>('/workspaces', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  update(
    workspaceId: string,
    data: { name?: string; description?: string }
  ): Promise<{ workspace: Workspace }> {
    return request<{ workspace: Workspace }>(`/workspaces/${workspaceId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  remove(workspaceId: string): Promise<{ deleted: boolean }> {
    return request<{ deleted: boolean }>(`/workspaces/${workspaceId}`, {
      method: 'DELETE',
    });
  },
};

export const documentApi = {
  list(workspaceId: string): Promise<{ documents: WorkspaceDocument[] }> {
    return request<{ documents: WorkspaceDocument[] }>(`/workspaces/${workspaceId}/documents`);
  },

  uploadFile(workspaceId: string, file: File): Promise<{ document: WorkspaceDocument }> {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ document: WorkspaceDocument }>(
      `/workspaces/${workspaceId}/documents/upload`,
      {
        method: 'POST',
        body: formData,
      }
    );
  },

  ingestGithub(
    workspaceId: string,
    data: { repoUrl: string; branch?: string }
  ): Promise<{ document: WorkspaceDocument }> {
    return request<{ document: WorkspaceDocument }>(
      `/workspaces/${workspaceId}/documents/github`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  remove(workspaceId: string, documentId: string): Promise<{ deleted: boolean }> {
    return request<{ deleted: boolean }>(
      `/workspaces/${workspaceId}/documents/${documentId}`,
      {
        method: 'DELETE',
      }
    );
  },

  getChunkDetail(workspaceId: string, chunkId: string): Promise<{ chunk: ChunkDetail }> {
    return request<{ chunk: ChunkDetail }>(
      `/workspaces/${workspaceId}/chunks/${chunkId}`
    );
  },
};

export const chatApi = {
  history(workspaceId: string): Promise<{ messages: ChatMessage[] }> {
    return request<{ messages: ChatMessage[] }>(`/workspaces/${workspaceId}/chat/history`);
  },

  clearHistory(workspaceId: string): Promise<{ cleared: boolean }> {
    return request<{ cleared: boolean }>(`/workspaces/${workspaceId}/chat/history`, {
      method: 'DELETE',
    });
  },

  streamUrl(workspaceId: string): string {
    return `${API_BASE}/workspaces/${workspaceId}/chat/stream`;
  },
};
