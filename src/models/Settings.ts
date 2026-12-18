import { Schema, model, Document, Types } from 'mongoose';

export interface IServiceSettings extends Document {
  _id: Types.ObjectId;
  enabledServices: { crop: boolean; vehicle: boolean; trailer: boolean; loan: boolean };
  // Amount (in paise) deducted from the operator's wallet when they submit each service. 0 = free.
  serviceCharges: { crop: number; vehicle: number; trailer: number; loan: number; fid: number };
  // Admin-defined format for auto-generated operator login IDs (e.g. prefix "operator" + 3 digits → operator001).
  loginIdPrefix: string;
  loginIdPadding: number; // number of zero-padded digits
  loginIdNext: number;    // next sequence number to assign
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IServiceSettings>(
  {
    // Which application types operators are allowed to create.
    enabledServices: {
      crop: { type: Boolean, default: true },
      vehicle: { type: Boolean, default: true },
      trailer: { type: Boolean, default: false }, // Usha tailoring certificate — off until admin enables
      loan: { type: Boolean, default: false },    // Loan leads — off until admin enables
    },
    // Admin-configured charges (paise) deducted from the operator's wallet on submission.
    serviceCharges: {
      crop: { type: Number, default: 0, min: 0 },
      vehicle: { type: Number, default: 0, min: 0 },
      trailer: { type: Number, default: 39900, min: 0 }, // ₹399 for the Usha tailoring certificate
      loan: { type: Number, default: 0, min: 0 },
      fid: { type: Number, default: 500, min: 0 }, // ₹5 per FID card download/print
    },
    // Operator login ID auto-generation format.
    loginIdPrefix: { type: String, default: 'operator', trim: true, lowercase: true },
    loginIdPadding: { type: Number, default: 3, min: 1, max: 8 },
    loginIdNext: { type: Number, default: 1, min: 1 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const ServiceSettings = model<IServiceSettings>('ServiceSettings', schema);
