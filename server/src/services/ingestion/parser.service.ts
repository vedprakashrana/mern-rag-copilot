import fs from 'fs/promises';
import path from 'path';
import pdfParse from 'pdf-parse';
import { env } from '../../config/env';

export interface ParsedSection {
  content: string;
  filePath?: string;
  sourceUrl?: string;
  pageNumber?: number;
}

export interface ParsedDocumentResult {
  title: string;
  sections: ParsedSection[];
  fileCount: number;
  totalBytes: number;
}

const ALLOWED_TEXT_EXTENSIONS = new Set([
  '.md',
  '.mdx',
  '.txt',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.rb',
  '.php',
  '.c',
  '.cpp',
  '.h',
  '.hpp',
  '.cs',
  '.sql',
  '.sh',
  '.bash',
  '.yaml',
  '.yml',
  '.toml',
  '.json',
  '.env.example',
]);

const ALLOWED_FILENAMES = new Set(['Dockerfile', 'Makefile', 'README', 'LICENSE']);

const IGNORED_PATH_SEGMENTS = [
  'node_modules/',
  '.git/',
  'dist/',
  'build/',
  '.next/',
  'coverage/',
  'vendor/',
  '__pycache__/',
  '.venv/',
  'venv/',
];

const IGNORED_FILENAMES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lockb',
  'Cargo.lock',
  'poetry.lock',
]);

const MAX_GITHUB_FILES = 80;
const MAX_GITHUB_FILE_BYTES = 200_000;

export async function parseUploadedFile(
  filePath: string,
  originalName: string
): Promise<ParsedDocumentResult> {
  const ext = path.extname(originalName).toLowerCase();
  const stat = await fs.stat(filePath);

  if (ext === '.pdf') {
    const buffer = await fs.readFile(filePath);
    const pageTexts: string[] = [];

    const pdfData = await pdfParse(buffer, {
      pagerender: async (pageData) => {
        const textContent = await pageData.getTextContent();
        const strings = textContent.items.map((item: unknown) =>
          typeof item === 'object' && item !== null && 'str' in item && typeof item.str === 'string'
            ? item.str
            : ''
        );
        const pageText = strings.join(' ').replace(/\s+/g, ' ').trim();
        pageTexts.push(pageText);
        return pageText;
      },
    });

    const sections: ParsedSection[] =
      pageTexts.length > 0
        ? pageTexts
            .map((text, idx) => ({
              content: text,
              filePath: originalName,
              pageNumber: idx + 1,
            }))
            .filter((s) => s.content.length > 0)
        : [
            {
              content: pdfData.text.trim(),
              filePath: originalName,
              pageNumber: 1,
            },
          ];

    return {
      title: originalName,
      sections,
      fileCount: 1,
      totalBytes: stat.size,
    };
  }

  const rawText = await fs.readFile(filePath, 'utf-8');
  return {
    title: originalName,
    sections: [
      {
        content: rawText,
        filePath: originalName,
      },
    ],
    fileCount: 1,
    totalBytes: stat.size,
  };
}

interface GitHubTreeItem {
  path: string;
  mode: string;
  type: 'blob' | 'tree';
  size?: number;
}

function buildGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'mern-rag-copilot',
  };
  if (env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }
  return headers;
}

function isSupportedRepoFile(item: GitHubTreeItem): boolean {
  if (item.type !== 'blob') return false;
  if ((item.size ?? 0) === 0 || (item.size ?? 0) > MAX_GITHUB_FILE_BYTES) return false;

  const lowerPath = item.path.toLowerCase();
  if (IGNORED_PATH_SEGMENTS.some((seg) => lowerPath.includes(seg))) return false;

  const baseName = path.posix.basename(item.path);
  if (IGNORED_FILENAMES.has(baseName)) return false;
  if (ALLOWED_FILENAMES.has(baseName)) return true;

  const ext = path.posix.extname(baseName).toLowerCase();
  return ALLOWED_TEXT_EXTENSIONS.has(ext);
}

function scoreRepoFilePriority(filePath: string): number {
  const lower = filePath.toLowerCase();
  if (lower.includes('readme')) return 0;
  if (lower.endsWith('.md') || lower.endsWith('.mdx')) return 1;
  if (lower.startsWith('docs/') || lower.includes('/docs/')) return 2;
  if (lower.startsWith('src/') || lower.includes('/src/')) return 3;
  return 4;
}

export function parseGitHubUrlParts(repoUrl: string): {
  owner: string;
  repo: string;
  branch?: string;
  subPath?: string;
} {
  const match = repoUrl
    .trim()
    .match(
      /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/(?:tree|blob)\/([^/\s]+)(?:\/(.*))?)?\/?$/
    );

  if (!match) {
    throw new Error(`Invalid GitHub repository URL: ${repoUrl}`);
  }

  return {
    owner: match[1],
    repo: match[2].replace(/\.git$/, ''),
    branch: match[3],
    subPath: match[4],
  };
}

export async function parseGitHubRepository(
  repoUrl: string,
  explicitBranch?: string
): Promise<ParsedDocumentResult> {
  const { owner, repo, branch: urlBranch, subPath } = parseGitHubUrlParts(repoUrl);
  const headers = buildGitHubHeaders();

  let targetBranch = explicitBranch ?? urlBranch;
  if (!targetBranch) {
    const repoResp = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
    if (!repoResp.ok) {
      throw new Error(
        `GitHub API error (${repoResp.status}) fetching repository ${owner}/${repo}`
      );
    }
    const repoJson = (await repoResp.json()) as { default_branch?: string };
    targetBranch = repoJson.default_branch ?? 'main';
  }

  const treeResp = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(
      targetBranch
    )}?recursive=1`,
    { headers }
  );

  if (!treeResp.ok) {
    throw new Error(
      `GitHub API error (${treeResp.status}) fetching tree for ${owner}/${repo}@${targetBranch}`
    );
  }

  const treeJson = (await treeResp.json()) as { tree?: GitHubTreeItem[] };
  const allItems = treeJson.tree ?? [];

  const candidates = allItems
    .filter((item) => {
      if (!isSupportedRepoFile(item)) return false;
      if (subPath && !item.path.startsWith(subPath)) return false;
      return true;
    })
    .sort((a, b) => scoreRepoFilePriority(a.path) - scoreRepoFilePriority(b.path))
    .slice(0, MAX_GITHUB_FILES);

  if (candidates.length === 0) {
    throw new Error(
      `No supported documentation or source files found in ${owner}/${repo}@${targetBranch}`
    );
  }

  const sections: ParsedSection[] = [];
  let totalBytes = 0;
  const concurrency = 6;

  for (let i = 0; i < candidates.length; i += concurrency) {
    const batch = candidates.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (item) => {
        const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(
          targetBranch!
        )}/${item.path}`;
        const resp = await fetch(rawUrl, { headers });
        if (!resp.ok) return null;
        const content = await resp.text();
        if (!content.trim()) return null;

        return {
          content,
          filePath: item.path,
          sourceUrl: `https://github.com/${owner}/${repo}/blob/${targetBranch}/${item.path}`,
          bytes: Buffer.byteLength(content, 'utf-8'),
        };
      })
    );

    for (const res of results) {
      if (res) {
        totalBytes += res.bytes;
        sections.push({
          content: res.content,
          filePath: res.filePath,
          sourceUrl: res.sourceUrl,
        });
      }
    }
  }

  return {
    title: `${owner}/${repo}`,
    sections,
    fileCount: sections.length,
    totalBytes,
  };
}
