import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IWorkspace extends Document {
  name: string;
  description: string;
  ownerId: Types.ObjectId;
  documentCount: number;
  chunkCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const workspaceSchema = new Schema<IWorkspace>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 80,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    documentCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    chunkCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

workspaceSchema.index({ ownerId: 1, createdAt: -1 });

export const WorkspaceModel = mongoose.model<IWorkspace>('Workspace', workspaceSchema);
