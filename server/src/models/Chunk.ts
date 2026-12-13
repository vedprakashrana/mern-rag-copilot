import mongoose, { Document, Schema, Types } from 'mongoose';
import { DocumentSourceType } from './Document';

export interface IChunkMetadata {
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
}

export interface IChunk extends Document {
  workspaceId: Types.ObjectId;
  documentId: Types.ObjectId;
  content: string;
  chunkIndex: number;
  tokenCount: number;
  embedding: number[];
  metadata: IChunkMetadata;
  createdAt: Date;
  updatedAt: Date;
}

const chunkMetadataSchema = new Schema<IChunkMetadata>(
  {
    workspaceId: {
      type: String,
      required: true,
      index: true,
    },
    documentId: {
      type: String,
      required: true,
      index: true,
    },
    documentTitle: {
      type: String,
      required: true,
    },
    sourceType: {
      type: String,
      enum: ['file', 'github'],
      required: true,
    },
    filePath: String,
    sourceUrl: String,
    pageNumber: Number,
    startLine: Number,
    endLine: Number,
    section: String,
  },
  { _id: false }
);

const chunkSchema = new Schema<IChunk>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    content: {
      type: String,
      required: true,
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    tokenCount: {
      type: Number,
      required: true,
      min: 0,
    },
    embedding: {
      type: [Number],
      required: true,
    },
    metadata: {
      type: chunkMetadataSchema,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

chunkSchema.index({ workspaceId: 1, documentId: 1, chunkIndex: 1 });

export const ChunkModel = mongoose.model<IChunk>('Chunk', chunkSchema);
