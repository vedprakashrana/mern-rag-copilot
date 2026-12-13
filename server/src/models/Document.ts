import mongoose, { Document, Schema, Types } from 'mongoose';

export type DocumentSourceType = 'file' | 'github';
export type DocumentStatus = 'queued' | 'processing' | 'indexed' | 'failed';

export interface IDocumentRecord extends Document {
  workspaceId: Types.ObjectId;
  uploadedBy: Types.ObjectId;
  title: string;
  sourceType: DocumentSourceType;
  fileExtension?: string;
  mimeType?: string;
  filePath?: string;
  sourceUrl?: string;
  fileSize: number;
  status: DocumentStatus;
  chunkCount: number;
  fileCount: number;
  errorMessage?: string;
  indexedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<IDocumentRecord>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    sourceType: {
      type: String,
      enum: ['file', 'github'],
      required: true,
    },
    fileExtension: {
      type: String,
      trim: true,
    },
    mimeType: {
      type: String,
      trim: true,
    },
    filePath: {
      type: String,
    },
    sourceUrl: {
      type: String,
      trim: true,
    },
    fileSize: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'indexed', 'failed'],
      default: 'queued',
      index: true,
    },
    chunkCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    fileCount: {
      type: Number,
      default: 1,
      min: 0,
    },
    errorMessage: {
      type: String,
    },
    indexedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

documentSchema.index({ workspaceId: 1, createdAt: -1 });

export const DocumentModel = mongoose.model<IDocumentRecord>('Document', documentSchema);
