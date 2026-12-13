import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const githubRepoRegex =
  /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/(?:tree|blob)\/([^/\s]+)(?:\/(.*))?)?\/?$/;

export const workspaceIdParamSchema = z.object({
  workspaceId: z.string().regex(objectIdRegex, 'Invalid workspaceId format'),
});

export const documentParamsSchema = z.object({
  workspaceId: z.string().regex(objectIdRegex, 'Invalid workspaceId format'),
  documentId: z.string().regex(objectIdRegex, 'Invalid documentId format'),
});

export const chunkParamsSchema = z.object({
  workspaceId: z.string().regex(objectIdRegex, 'Invalid workspaceId format'),
  chunkId: z.string().regex(objectIdRegex, 'Invalid chunkId format'),
});

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1, 'Workspace name is required').max(80, 'Name max 80 chars'),
  description: z.string().trim().max(500, 'Description max 500 chars').optional().default(''),
});

export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(500).optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: 'At least one field (name or description) must be provided',
  });

export const ingestGithubSchema = z.object({
  repoUrl: z
    .string()
    .trim()
    .regex(
      githubRepoRegex,
      'Must be a valid GitHub repository URL (e.g. https://github.com/owner/repo)'
    ),
  branch: z.string().trim().min(1).max(120).optional(),
});
