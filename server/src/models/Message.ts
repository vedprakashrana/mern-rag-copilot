import mongoose, { Schema, Types } from 'mongoose';
import { DocumentSourceType } from './Document';

export interface ICitation {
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

export interface IMessage {
  workspaceId: Types.ObjectId;
  userId: Types.ObjectId;
  role: 'user' | 'assistant';
  content: string;
  citations: ICitation[];
  model?: string;
  cached?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const citationSchema = new Schema<ICitation>(
  {
    index: { type: Number, required: true },
    chunkId: { type: String, required: true },
    documentId: { type: String, required: true },
    documentTitle: { type: String, required: true },
    sourceType: { type: String, enum: ['file', 'github'], required: true },
    filePath: String,
    sourceUrl: String,
    pageNumber: Number,
    startLine: Number,
    endLine: Number,
    section: String,
    score: { type: Number, required: true },
    snippet: { type: String, required: true },
  },
  { _id: false }
);

const messageSchema = new Schema<IMessage>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    citations: {
      type: [citationSchema],
      default: [],
    },
    model: String,
    cached: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

messageSchema.index({ workspaceId: 1, createdAt: 1 });

export const MessageModel = mongoose.model<IMessage>('Message', messageSchema);
