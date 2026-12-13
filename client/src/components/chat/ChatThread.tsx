import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  FileText,
  FolderGit2,
  Sparkles,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import { ChatMessage, Citation } from '../../types';
import { CitationBadge } from './CitationBadge';

interface ChatThreadProps {
  messages: ChatMessage[];
  isLoadingHistory: boolean;
  activeCitation: Citation | null;
  hasIndexedDocs: boolean;
  onSelectCitation: (citation: Citation) => void;
  onSuggestedPrompt: (prompt: string) => void;
}

const STARTER_PROMPTS = [
  'Summarize the architecture and key entrypoints of the indexed codebase.',
  'How are authentication, validation, and error handling implemented?',
  'Walk me through the core API endpoints and data models with file references.',
];

/**
 * Renders inline markdown (**bold**, `code`, [link](url)) and clickable [n] citation pills.
 */
function renderInlineWithCitations(
  text: string,
  citations: Citation[],
  activeCitation: Citation | null,
  onSelectCitation: (citation: Citation) => void
): React.ReactNode[] {
  const tokenRegex = /(\[\d+\]|`[^`]+`|\*\*[^*]+\*\*)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    const citationMatch = part.match(/^\[(\d+)\]$/);
    if (citationMatch) {
      const citationNumber = Number(citationMatch[1]);
      const found = citations.find((c) => c.index === citationNumber);
      if (found) {
        return (
          <CitationBadge
            key={`cit-${idx}-${citationNumber}`}
            citation={found}
            isActive={
              activeCitation?.chunkId === found.chunkId &&
              activeCitation?.index === found.index
            }
            onClick={onSelectCitation}
          />
        );
      }
      return (
        <span key={`cit-raw-${idx}`} className="font-mono text-xs text-slate-400">
          {part}
        </span>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={`code-${idx}`}
          className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[12px] text-indigo-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={`bold-${idx}`} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }

    return <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>;
  });
}

const CodeBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-3 py-1.5">
        <span className="font-mono text-[11px] text-slate-400">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-slate-200">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const MarkdownContent: React.FC<{
  content: string;
  citations: Citation[];
  activeCitation: Citation | null;
  onSelectCitation: (citation: Citation) => void;
}> = ({ content, citations, activeCitation, onSelectCitation }) => {
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-sm leading-relaxed text-slate-200">
      {segments.map((segment, segIdx) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const language =
            firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : '';
          const code =
            firstNewline !== -1 ? inner.slice(firstNewline + 1).trimEnd() : inner.trim();
          return <CodeBlock key={`cb-${segIdx}`} language={language} code={code} />;
        }

        const lines = segment.split('\n');
        return (
          <React.Fragment key={`seg-${segIdx}`}>
            {lines.map((line, lineIdx) => {
              const trimmed = line.trim();
              if (!trimmed) {
                return <div key={`sp-${lineIdx}`} className="h-1" />;
              }

              const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
              if (headingMatch) {
                const level = headingMatch[1].length;
                const headingText = headingMatch[2];
                const sizeClass =
                  level === 1
                    ? 'text-base font-bold text-white mt-3'
                    : level === 2
                      ? 'text-sm font-bold text-white mt-2.5'
                      : 'text-sm font-semibold text-indigo-200 mt-2';
                return (
                  <p key={`h-${lineIdx}`} className={sizeClass}>
                    {renderInlineWithCitations(
                      headingText,
                      citations,
                      activeCitation,
                      onSelectCitation
                    )}
                  </p>
                );
              }

              const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
              if (bulletMatch) {
                return (
                  <div key={`li-${lineIdx}`} className="flex gap-2 pl-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400" />
                    <div className="flex-1">
                      {renderInlineWithCitations(
                        bulletMatch[1],
                        citations,
                        activeCitation,
                        onSelectCitation
                      )}
                    </div>
                  </div>
                );
              }

              const numMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
              if (numMatch) {
                return (
                  <div key={`ol-${lineIdx}`} className="flex gap-2 pl-1">
                    <span className="font-mono text-xs font-semibold text-indigo-400">
                      {numMatch[1]}.
                    </span>
                    <div className="flex-1">
                      {renderInlineWithCitations(
                        numMatch[2],
                        citations,
                        activeCitation,
                        onSelectCitation
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <p key={`p-${lineIdx}`}>
                  {renderInlineWithCitations(
                    line,
                    citations,
                    activeCitation,
                    onSelectCitation
                  )}
                </p>
              );
            })}
          </React.Fragment>
        );
      })}
    </div>
  );
};

export const ChatThread: React.FC<ChatThreadProps> = ({
  messages,
  isLoadingHistory,
  activeCitation,
  hasIndexedDocs,
  onSelectCitation,
  onSuggestedPrompt,
}) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (isLoadingHistory) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
        Loading workspace conversation...
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/10">
          <Sparkles className="h-7 w-7 text-indigo-400" />
        </div>
        <h3 className="text-lg font-semibold text-white">
          Ask anything about this workspace
        </h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-400">
          Answers are strictly grounded in your workspace&apos;s indexed PDFs, Markdown docs, and GitHub repositories with clickable citations.
        </p>

        {hasIndexedDocs && (
          <div className="mt-6 grid w-full max-w-xl gap-2.5">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => onSuggestedPrompt(prompt)}
                className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-left text-xs text-slate-300 transition hover:border-indigo-500/50 hover:bg-slate-900 hover:text-white"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-6 overflow-y-auto px-4 py-6 sm:px-8">
      {messages.map((msg) => {
        const isUser = msg.role === 'user';
        return (
          <div
            key={msg.id}
            className={`mx-auto flex max-w-3xl gap-3.5 ${
              isUser ? 'justify-end' : 'justify-start'
            }`}
          >
            {!isUser && (
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
                <Bot className="h-4 w-4" />
              </div>
            )}

            <div
              className={`min-w-0 ${
                isUser
                  ? 'max-w-[82%] rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-3 text-sm text-white'
                  : 'flex-1 rounded-2xl border border-slate-800/90 bg-slate-900/70 px-5 py-4'
              }`}
            >
              {isUser ? (
                <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
              ) : (
                <>
                  {msg.content ? (
                    <MarkdownContent
                      content={msg.content}
                      citations={msg.citations}
                      activeCitation={activeCitation}
                      onSelectCitation={onSelectCitation}
                    />
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-400" />
                      Retrieving workspace context &amp; streaming answer...
                    </div>
                  )}

                  {msg.isStreaming && msg.content && (
                    <span className="mt-1 inline-block h-4 w-1.5 animate-pulse bg-indigo-400 align-middle" />
                  )}

                  {/* Sources Footer */}
                  {!msg.isStreaming && msg.citations.length > 0 && (
                    <div className="mt-4 border-t border-slate-800/80 pt-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                          Sources ({msg.citations.length})
                        </span>
                        {msg.cached && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            <Zap className="h-2.5 w-2.5" />
                            Redis Cache Hit
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.citations.map((cit) => {
                          const isSelected =
                            activeCitation?.chunkId === cit.chunkId &&
                            activeCitation?.index === cit.index;
                          return (
                            <button
                              key={`${msg.id}-src-${cit.index}`}
                              type="button"
                              onClick={() => onSelectCitation(cit)}
                              className={`inline-flex max-w-[240px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-left text-[11px] transition ${
                                isSelected
                                  ? 'border-indigo-400 bg-indigo-500/20 text-white'
                                  : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:text-white'
                              }`}
                            >
                              <span className="font-mono font-semibold text-indigo-300">
                                [{cit.index}]
                              </span>
                              {cit.sourceType === 'github' ? (
                                <FolderGit2 className="h-3 w-3 shrink-0 text-violet-400" />
                              ) : (
                                <FileText className="h-3 w-3 shrink-0 text-sky-400" />
                              )}
                              <span className="truncate">
                                {cit.filePath ?? cit.documentTitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {isUser && (
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300">
                <UserIcon className="h-4 w-4" />
              </div>
            )}
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
};
