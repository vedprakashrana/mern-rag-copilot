# DevDocs Copilot

Multi-workspace RAG assistant for querying uploaded technical documents (`.pdf`, `.md`, `.txt`) and public GitHub repositories with streaming answers and line/page-level citations.

**Live Demo:** https://client-production-b3e079cf.up.railway.app/

## What It Solves

Developer teams often juggle architecture notes, API docs, and multiple repositories across separate projects. DevDocs Copilot isolates indexed sources per workspace at the vector-filter level so queries only retrieve chunks from the active workspace, grounding every claim in inline `[n]` citations linked directly to the underlying snippet, file path, line range, or PDF page.

## System Architecture

```text
+-----------------------+       HTTPS / SSE        +-----------------------------------+
|  React + Vite Client  | <----------------------> |  Express API (Node.js + TS)       |
|  - Workspace switcher |   JWT + POST /stream     |  - Zod request validation         |
|  - Streaming chat UI  |                          |  - Redis sliding rate limiter     |
|  - Citation drawer    |                          |  - Versioned Redis response cache |
+-----------------------+                          +-----------------+-----------------+
                                                                     |
                        +--------------------------------------------+
                        |                                            |
                        v (enqueue job)                              v (retrieve & generate)
+---------------------------------------+          +-----------------------------------+
|  BullMQ Worker (Redis-backed queue)   |          |  RAG Retrieval & Generation       |
|  - Parse PDF / Markdown / GitHub repo |          |  - Embed query (768-dim cosine)   |
|  - Line-aware overlapping chunker     |          |  - MongoDB $vectorSearch          |
|  - Batch embeddings + 250-doc inserts |          |    (filter: metadata.workspaceId) |
|  - Bump workspace cache version       |          |  - Gemini 3.5 Flash Lite stream   |
+-------------------+-------------------+          +-----------------+-----------------+
                    |                                                |
                    +-----------------------+------------------------+
                                            v
                   +-------------------------------------------------+
                   |  MongoDB (Atlas Vector Search / Standalone)     |
                   |  - users, workspaces, documents, messages       |
                   |  - chunks (768-dim embedding + metadata.*)      |
                   +-------------------------------------------------+
```

## Key Engineering Decisions

- **Workspace Isolation at the Vector Index:** The `chunks` vector search index pre-filters on `metadata.workspaceId` inside `$vectorSearch` (and scopes queries by `workspaceId` in the standalone cosine fallback) so cross-workspace context leakage is prevented at retrieval time.
- **Asynchronous BullMQ Ingestion Pipeline:** File uploads (up to 20 MB via `multer`) and GitHub repository imports return `202 Accepted` and run in a BullMQ worker (`concurrency: 2`). Documents are parsed, split into ~1200-char line-aware overlapping chunks (`200`-char overlap), embedded in batches of 20, and inserted in 250-document batches to stay under MongoDB's 16 MB BSON limit.
- **Grounded Generation with Cosine Fallback:** Retrieved top-K chunks (default `6`, configurable `1–12`) are injected with source locations into a `temperature: 0.2` prompt requiring inline `[n]` citations and explicit reporting when context is missing. If `$vectorSearch` is unavailable (e.g., standalone `mongod`), retrieval automatically falls back to workspace-scoped cosine similarity.
- **Versioned Workspace Cache Invalidation:** Chat responses are cached in Redis for 24 hours under `rag:ws:<workspaceId>:v<version>:<sha256(question)>`. Whenever a document finishes indexing or is deleted, `INCR rag:ws_ver:<workspaceId>` invalidates the workspace's cached answers in O(1) without scanning Redis keys.
- **Per-User Redis Rate Limiting:** Auth, ingestion, and chat endpoints enforce atomic `INCR` + `EXPIRE` rate limits per user/IP and fail open if Redis is temporarily unreachable.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons |
| Backend | Node.js 22, Express 4, TypeScript, Zod, JWT (`jsonwebtoken`), `bcryptjs`, `multer` |
| Database & Vector Search | MongoDB 8, Mongoose 8, MongoDB Atlas Vector Search (`$vectorSearch`, 768 dims, cosine) |
| Queue, Cache & Rate Limit | Redis 7/8, `ioredis`, BullMQ 5 |
| AI & Parsing | `@google/genai` (`gemini-embedding-001`, `gemini-3.5-flash-lite`), `pdf-parse`, GitHub REST/Tarball APIs |

## Local Development Setup

### Prerequisites

- Node.js 20+ and npm
- Docker Desktop (for local MongoDB Atlas Local + Redis)
- A Google Gemini API key

### 1. Start MongoDB & Redis

```bash
docker compose up -d
docker ps
```

Wait until both `rag-copilot-mongodb` (`mongodb/mongodb-atlas-local:latest`) and `rag-copilot-redis` (`redis:7-alpine`) report `healthy`.

### 2. Configure Environment Variables

```bash
cp .env.example .env
```

Update `.env` with a 32+ character `JWT_SECRET` and your `GEMINI_API_KEY`:

```env
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
MONGODB_URI=mongodb://localhost:27017/rag_copilot?directConnection=true
MONGODB_VECTOR_INDEX=vector_index
REDIS_URL=redis://localhost:6379
JWT_SECRET=your-32-plus-char-random-secret
GEMINI_API_KEY=your-gemini-api-key
EMBEDDING_MODEL=gemini-embedding-001
GENERATION_MODEL=gemini-3.5-flash-lite
```

### 3. Vector Search Index Definition

On startup, `ensureVectorSearchIndex()` automatically creates the `vector_index` search index on the `chunks` collection when connected to Atlas or `mongodb-atlas-local`. If configuring manually in MongoDB Atlas UI, use:

```json
{
  "name": "vector_index",
  "type": "vectorSearch",
  "definition": {
    "fields": [
      {
        "type": "vector",
        "path": "embedding",
        "numDimensions": 768,
        "similarity": "cosine"
      },
      {
        "type": "filter",
        "path": "metadata.workspaceId"
      },
      {
        "type": "filter",
        "path": "metadata.documentId"
      }
    ]
  }
}
```

### 4. Install Dependencies & Run

```bash
cd server && npm install && cd ..
cd client && npm install && cd ..
```

Run the backend API + BullMQ worker (terminal 1) and Vite frontend (terminal 2):

```bash
npm run dev:server
```

```bash
npm run dev:client
```

- Frontend: `http://localhost:5173` (proxies `/api` to `http://localhost:5000`)
- Backend health: `http://localhost:5000/api/health`

## API Endpoints Reference

All routes except `/api/health`, `/api/auth/register`, and `/api/auth/login` require `Authorization: Bearer <token>`.

| Category | Method & Path | Description |
|---|---|---|
| Health | `GET /api/health` | Service status check |
| Auth | `POST /api/auth/register` | Create user account + default workspace |
| Auth | `POST /api/auth/login` | Authenticate and return JWT |
| Auth | `GET /api/auth/me` | Return authenticated user profile |
| Workspaces | `GET /api/workspaces` | List user's workspaces |
| Workspaces | `POST /api/workspaces` | Create a workspace |
| Workspaces | `GET /api/workspaces/:workspaceId` | Fetch workspace metadata |
| Workspaces | `PATCH /api/workspaces/:workspaceId` | Update workspace name/description |
| Workspaces | `DELETE /api/workspaces/:workspaceId` | Delete workspace, docs, chunks, and messages |
| Ingestion | `GET /api/workspaces/:workspaceId/documents` | List indexed/queued sources |
| Ingestion | `POST /api/workspaces/:workspaceId/documents/upload` | Queue `.pdf`, `.md`, or `.txt` upload (`202`) |
| Ingestion | `POST /api/workspaces/:workspaceId/documents/github` | Queue public GitHub repo ingestion (`202`) |
| Ingestion | `DELETE /api/workspaces/:workspaceId/documents/:documentId` | Delete source, chunks, and bump cache version |
| Citations | `GET /api/workspaces/:workspaceId/chunks/:chunkId` | Fetch full chunk content & metadata for drawer |
| Chat | `GET /api/workspaces/:workspaceId/chat/history` | Load workspace conversation history |
| Chat | `DELETE /api/workspaces/:workspaceId/chat/history` | Clear workspace conversation history |
| Chat | `POST /api/workspaces/:workspaceId/chat/stream` | Stream grounded answer over SSE (`citations`, `token`, `done`, `error`) |
