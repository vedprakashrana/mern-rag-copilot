import { useCallback, useEffect, useRef, useState } from 'react';
import { chatApi, getStoredToken } from '../services/api';
import { ChatMessage, Citation } from '../types';

interface UseStreamingChatResult {
  messages: ChatMessage[];
  isLoadingHistory: boolean;
  isStreaming: boolean;
  error: string | null;
  sendMessage: (question: string) => Promise<void>;
  stopStreaming: () => void;
  clearHistory: () => Promise<void>;
  dismissError: () => void;
}

export function useStreamingChat(workspaceId: string | null): UseStreamingChatResult {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setError(null);

    if (!workspaceId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    setIsLoadingHistory(true);

    chatApi
      .history(workspaceId)
      .then((res) => {
        if (!cancelled) {
          setMessages(res.messages);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load chat history');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingHistory(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((msg) => (msg.isStreaming ? { ...msg, isStreaming: false } : msg))
    );
  }, []);

  const clearHistory = useCallback(async () => {
    if (!workspaceId) return;
    stopStreaming();
    await chatApi.clearHistory(workspaceId);
    setMessages([]);
  }, [workspaceId, stopStreaming]);

  const sendMessage = useCallback(
    async (question: string) => {
      if (!workspaceId || !question.trim() || isStreaming) return;

      const trimmed = question.trim();
      setError(null);

      const userMessageId = `temp-user-${Date.now()}`;
      const assistantMessageId = `temp-assistant-${Date.now() + 1}`;
      const nowIso = new Date().toISOString();

      setMessages((prev) => [
        ...prev,
        {
          id: userMessageId,
          workspaceId,
          role: 'user',
          content: trimmed,
          citations: [],
          createdAt: nowIso,
        },
        {
          id: assistantMessageId,
          workspaceId,
          role: 'assistant',
          content: '',
          citations: [],
          isStreaming: true,
          createdAt: nowIso,
        },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      try {
        const token = getStoredToken();
        const response = await fetch(chatApi.streamUrl(workspaceId), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ question: trimmed, topK: 6, useCache: true }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errPayload = await response.json().catch(() => null);
          throw new Error(
            errPayload?.error ?? `Chat request failed (${response.status})`
          );
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('Streaming response body unavailable');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        const processEventBlock = (block: string) => {
          const lines = block.split('\n');
          let eventName = 'message';
          let dataStr = '';

          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataStr += line.slice(5).trim();
            }
          }

          if (!dataStr) return;
          const payload = JSON.parse(dataStr) as {
            citations?: Citation[];
            token?: string;
            messageId?: string;
            cached?: boolean;
            model?: string;
            error?: string;
          };

          if (eventName === 'citations') {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMessageId
                  ? {
                      ...msg,
                      citations: payload.citations ?? [],
                      cached: payload.cached,
                    }
                  : msg
              )
            );
          } else if (eventName === 'token' && payload.token) {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMessageId
                  ? { ...msg, content: msg.content + payload.token }
                  : msg
              )
            );
          } else if (eventName === 'done') {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMessageId
                  ? {
                      ...msg,
                      id: payload.messageId ?? msg.id,
                      citations: payload.citations ?? msg.citations,
                      cached: payload.cached ?? msg.cached,
                      model: payload.model,
                      isStreaming: false,
                    }
                  : msg
              )
            );
          } else if (eventName === 'error') {
            throw new Error(payload.error ?? 'Streaming error');
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';

          for (const block of blocks) {
            if (block.trim()) {
              processEventBlock(block);
            }
          }
        }

        if (buffer.trim()) {
          processEventBlock(buffer);
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          const msgText = err instanceof Error ? err.message : 'Streaming failed';
          setError(msgText);
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMessageId
                ? {
                    ...msg,
                    content:
                      msg.content ||
                      `⚠️ Unable to complete response: ${msgText}`,
                    isStreaming: false,
                  }
                : msg
            )
          );
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId ? { ...msg, isStreaming: false } : msg
          )
        );
      }
    },
    [workspaceId, isStreaming]
  );

  return {
    messages,
    isLoadingHistory,
    isStreaming,
    error,
    sendMessage,
    stopStreaming,
    clearHistory,
    dismissError: () => setError(null),
  };
}
