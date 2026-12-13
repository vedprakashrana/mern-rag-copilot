import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';
import { ICitation } from '../../models/Message';
import { RetrievedChunk } from './retriever.service';

let genAIClient: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing. Configure it in your environment.');
  }
  if (!genAIClient) {
    genAIClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }
  return genAIClient;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

export function buildCitationsFromChunks(chunks: RetrievedChunk[]): ICitation[] {
  return chunks.map((chunk, idx) => ({
    index: idx + 1,
    chunkId: chunk.chunkId,
    documentId: chunk.documentId,
    documentTitle: chunk.metadata.documentTitle,
    sourceType: chunk.metadata.sourceType,
    filePath: chunk.metadata.filePath,
    sourceUrl: chunk.metadata.sourceUrl,
    pageNumber: chunk.metadata.pageNumber,
    startLine: chunk.metadata.startLine,
    endLine: chunk.metadata.endLine,
    section: chunk.metadata.section,
    score: Number(chunk.score.toFixed(4)),
    snippet: chunk.content.slice(0, 360),
  }));
}

function formatSourceLocation(chunk: RetrievedChunk): string {
  const parts: string[] = [chunk.metadata.documentTitle];
  if (chunk.metadata.filePath && chunk.metadata.filePath !== chunk.metadata.documentTitle) {
    parts.push(`file: ${chunk.metadata.filePath}`);
  }
  if (chunk.metadata.pageNumber) {
    parts.push(`page ${chunk.metadata.pageNumber}`);
  }
  if (chunk.metadata.startLine && chunk.metadata.endLine) {
    parts.push(`lines ${chunk.metadata.startLine}-${chunk.metadata.endLine}`);
  }
  if (chunk.metadata.section) {
    parts.push(`section "${chunk.metadata.section}"`);
  }
  return parts.join(' | ');
}

function buildContextPrompt(
  question: string,
  chunks: RetrievedChunk[],
  history: ConversationTurn[]
): string {
  const contextBlocks = chunks
    .map(
      (chunk, idx) =>
        `[Source ${idx + 1}] (${formatSourceLocation(chunk)})\n\`\`\`\n${chunk.content}\n\`\`\``
    )
    .join('\n\n');

  const historyBlock =
    history.length > 0
      ? history
          .slice(-6)
          .map((turn) => `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.content}`)
          .join('\n\n')
      : '';

  return [
    historyBlock ? `Recent Conversation:\n${historyBlock}\n` : '',
    `Retrieved Workspace Context:\n${contextBlocks}`,
    `\nUser Question:\n${question}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

const SYSTEM_INSTRUCTION = `You are a Senior Software Engineer and Technical Documentation Copilot.
Answer the user's question strictly using ONLY the provided "Retrieved Workspace Context" sources.

Rules you MUST follow:
1. Ground every technical claim, symbol name, configuration detail, and code snippet in the retrieved sources.
2. Cite sources inline immediately after the relevant sentence or clause using bracketed numbers like [1], [2], or [1][3] matching the [Source N] index.
3. Never fabricate file paths, API endpoints, functions, or behaviors not explicitly present in the retrieved sources.
4. If the retrieved sources do not contain enough information to fully answer the question, state clearly what is missing and only answer the parts supported by the sources.
5. Format responses cleanly with Markdown headings, bullet points, and fenced code blocks with language tags where helpful.`;

export async function streamGroundedAnswer(params: {
  question: string;
  chunks: RetrievedChunk[];
  history?: ConversationTurn[];
  onToken: (token: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const { question, chunks, history = [], onToken, signal } = params;

  if (chunks.length === 0) {
    const emptyMsg =
      'I could not find any indexed documents or code chunks in this workspace matching your question. Upload a `.pdf`, `.md`, `.txt` file or index a GitHub repository first.';
    onToken(emptyMsg);
    return emptyMsg;
  }

  const ai = getClient();
  const prompt = buildContextPrompt(question, chunks, history);

  const stream = await ai.models.generateContentStream({
    model: env.GENERATION_MODEL,
    contents: prompt,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.2,
    },
  });

  let fullText = '';

  for await (const chunk of stream) {
    if (signal?.aborted) {
      break;
    }
    const text = chunk.text ?? '';
    if (text) {
      fullText += text;
      onToken(text);
    }
  }

  return fullText;
}
