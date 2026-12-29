import { Schema, model, Document, Types } from 'mongoose';
import { APPLICATION_STATUSES } from '../constants/status';

export interface ISubmissionDoc {
  fieldKey?: string;
  label?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  data: string; // data URL
}

export interface IApplicationSubmission extends Document {
  _id: Types.ObjectId;
  applicationType: Types.ObjectId;
  typeName: string; // snapshot of the type name at submission time
  typeSlug: string;
  values: Record<string, unknown>;
  documents: ISubmissionDoc[];
  // Certificate/result file the admin uploads when processing the application.
  certificate?: { fileName?: string; mimeType?: string; data?: string; uploadedAt?: Date };
  // Fee handling: amount charged at submit time, and whether it has been refunded (on rejection).
  chargedPaise: number;
  refunded: boolean;
  refundedAt?: Date;
  status: string;
  remarks?: string;
  // Non-refundable fee (paise) kept if this application is rejected/cancelled. Snapshot from the type at submit.
  rejectionFeePaise: number;
  // When the application reached a terminal state (completed/rejected/cancelled). Drives the 48h auto-hide.
  decidedAt?: Date;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const subDocSchema = new Schema<ISubmissionDoc>(
  {
    fieldKey: { type: String },
    label: { type: String },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    data: { type: String, required: true },
  },
  { _id: false },
);

const schema = new Schema<IApplicationSubmission>(
  {
    applicationType: { type: Schema.Types.ObjectId, ref: 'ApplicationType', required: true, index: true },
    typeName: { type: String, required: true },
    typeSlug: { type: String, required: true, index: true },
    values: { type: Schema.Types.Mixed, default: {} },
    documents: { type: [subDocSchema], default: [] },
    certificate: {
      fileName: { type: String },
      mimeType: { type: String },
      data: { type: String }, // data URL
      uploadedAt: { type: Date },
    },
    chargedPaise: { type: Number, default: 0 },
    rejectionFeePaise: { type: Number, default: 0 },
    refunded: { type: Boolean, default: false },
    refundedAt: { type: Date },
    status: { type: String, enum: APPLICATION_STATUSES, default: 'pending', index: true },
    remarks: { type: String, trim: true },
    decidedAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { timestamps: true },
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
schema.set('toJSON', {
  transform: (_doc, ret: Record<string, any>) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const ApplicationSubmission = model<IApplicationSubmission>('ApplicationSubmission', schema);
