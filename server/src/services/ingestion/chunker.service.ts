import { ParsedSection } from './parser.service';

export interface TextChunk {
  content: string;
  chunkIndex: number;
  tokenCount: number;
  filePath?: string;
  sourceUrl?: string;
  pageNumber?: number;
  startLine?: number;
  endLine?: number;
  section?: string;
}

export interface ChunkOptions {
  maxChars?: number;
  overlapChars?: number;
}

const DEFAULT_MAX_CHARS = 1200;
const DEFAULT_OVERLAP_CHARS = 200;

function estimateTokenCount(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function detectMarkdownHeading(lines: string[]): string | undefined {
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    const match = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (match) {
      return match[1].trim().slice(0, 120);
    }
  }
  return undefined;
}

/**
 * Splits line-oriented text/code into overlapping chunks while preserving line ranges
 * and the most recent Markdown heading context.
 */
function chunkByLines(
  section: ParsedSection,
  maxChars: number,
  overlapChars: number,
  startChunkIndex: number
): TextChunk[] {
  const normalized = section.content.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const chunks: TextChunk[] = [];

  let lineCursor = 0;
  let chunkIndex = startChunkIndex;
  let lastHeading: string | undefined;

  while (lineCursor < lines.length) {
    let charCount = 0;
    const chunkLines: string[] = [];
    const startLine = lineCursor + 1;

    while (lineCursor < lines.length) {
      const line = lines[lineCursor];
      const nextLen = charCount + line.length + 1;

      if (chunkLines.length > 0 && nextLen > maxChars) {
        break;
      }

      // If a single line exceeds maxChars (e.g. minified code or dense PDF paragraph),
      // slice it into character windows cleanly.
      if (chunkLines.length === 0 && line.length > maxChars) {
        for (let offset = 0; offset < line.length; offset += maxChars - overlapChars) {
          const slice = line.slice(offset, offset + maxChars).trim();
          if (slice) {
            chunks.push({
              content: slice,
              chunkIndex: chunkIndex++,
              tokenCount: estimateTokenCount(slice),
              filePath: section.filePath,
              sourceUrl: section.sourceUrl,
              pageNumber: section.pageNumber,
              startLine,
              endLine: startLine,
              section: lastHeading,
            });
          }
          if (offset + maxChars >= line.length) break;
        }
        lineCursor++;
        break;
      }

      chunkLines.push(line);
      charCount = nextLen;
      lineCursor++;
    }

    if (chunkLines.length === 0) {
      continue;
    }

    const detectedHeading = detectMarkdownHeading(chunkLines);
    if (detectedHeading) {
      lastHeading = detectedHeading;
    }

    const content = chunkLines.join('\n').trim();
    if (content.length > 0) {
      const endLine = startLine + chunkLines.length - 1;
      chunks.push({
        content,
        chunkIndex: chunkIndex++,
        tokenCount: estimateTokenCount(content),
        filePath: section.filePath,
        sourceUrl: section.sourceUrl,
        pageNumber: section.pageNumber,
        startLine: section.pageNumber ? undefined : startLine,
        endLine: section.pageNumber ? undefined : endLine,
        section: lastHeading,
      });
    }

    if (lineCursor >= lines.length) {
      break;
    }

    // Backtrack for overlap
    let overlapBudget = overlapChars;
    let backSteps = 0;
    while (
      backSteps < chunkLines.length - 1 &&
      overlapBudget > 0 &&
      lineCursor - backSteps - 1 > 0
    ) {
      overlapBudget -= chunkLines[chunkLines.length - 1 - backSteps].length + 1;
      backSteps++;
    }

    if (backSteps > 0) {
      lineCursor -= backSteps;
    }
  }

  return chunks;
}

export function chunkParsedSections(
  sections: ParsedSection[],
  options: ChunkOptions = {}
): TextChunk[] {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  const overlapChars = options.overlapChars ?? DEFAULT_OVERLAP_CHARS;
  const allChunks: TextChunk[] = [];

  for (const section of sections) {
    if (!section.content.trim()) continue;
    const sectionChunks = chunkByLines(section, maxChars, overlapChars, allChunks.length);
    allChunks.push(...sectionChunks);
  }

  return allChunks;
}
