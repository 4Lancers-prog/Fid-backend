import { Schema, model, Document } from 'mongoose';

// QR upload sessions that were ended early (e.g. after the documents were downloaded).
// Upload tokens are JWTs valid for 2 hours, so a record only needs to live that long.
export interface IExpiredUploadSession extends Document {
  sid: string;
  createdAt: Date;
}

const schema = new Schema<IExpiredUploadSession>(
  { sid: { type: String, required: true, unique: true } },
  { timestamps: { createdAt: true, updatedAt: false } },
);
schema.index({ createdAt: 1 }, { expireAfterSeconds: 2 * 60 * 60 });

export const ExpiredUploadSession = model<IExpiredUploadSession>('ExpiredUploadSession', schema);
