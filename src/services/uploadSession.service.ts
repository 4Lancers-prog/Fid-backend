import { TempUpload } from '../models/TempUpload';
import { ExpiredUploadSession } from '../models/ExpiredUploadSession';
import { User } from '../models/User';
import { AppError } from '../utils/AppError';
import { signUploadToken, verifyUploadToken } from '../utils/jwt';

/** Creates a short-lived token; the QR encodes a link carrying it. */
export function createSession(userId: string): { token: string; expiresInMinutes: number } {
  return { token: signUploadToken(userId), expiresInMinutes: 120 };
}

const EXPIRED_MSG = 'This upload link has expired. Please generate a new QR code.';

async function resolve(token: string): Promise<{ sub: string; sid: string }> {
  let payload: { sub: string; sid: string };
  try {
    payload = verifyUploadToken(token);
  } catch {
    throw AppError.unauthorized(EXPIRED_MSG, 'UPLOAD_TOKEN_INVALID');
  }
  // Sessions ended early (after download) are rejected even though the JWT is still valid.
  if (await ExpiredUploadSession.exists({ sid: payload.sid })) {
    throw AppError.unauthorized(EXPIRED_MSG, 'UPLOAD_TOKEN_INVALID');
  }
  return payload;
}

/** Public: the phone page + the website read the session's TEMPORARY uploads. */
export async function sessionInfo(token: string) {
  const { sub, sid } = await resolve(token);
  const user = await User.findById(sub).select('name');
  const docs = await TempUpload.find({ sessionId: sid }).sort({ createdAt: 1 });
  return {
    valid: true as const,
    userName: user?.name ?? 'Upload',
    documents: docs.map((d) => ({
      id: d._id.toString(),
      fileName: d.fileName,
      category: d.category,
      data: d.data,
      createdAt: d.createdAt,
    })),
  };
}

/** Public (token-authenticated): store a document TEMPORARILY for printing. */
export async function uploadViaToken(token: string, input: { fileName: string; data: string; category?: string }) {
  const { sid } = await resolve(token);
  if (!/^data:(image\/(png|jpe?g|webp)|application\/pdf);base64,/.test(input.data)) {
    throw AppError.badRequest('Unsupported file. Upload a JPG, PNG, WEBP or PDF.', 'INVALID_FILE');
  }
  const doc = await TempUpload.create({ sessionId: sid, fileName: input.fileName, data: input.data, category: input.category });
  return { id: doc._id.toString(), fileName: doc.fileName, category: doc.category };
}

/** Clears all temporary uploads for the session (e.g. after printing). */
export async function clearSession(token: string): Promise<{ removed: number }> {
  const { sid } = await resolve(token);
  const res = await TempUpload.deleteMany({ sessionId: sid });
  return { removed: res.deletedCount ?? 0 };
}

/**
 * Ends a QR session immediately (called after the documents are downloaded): the QR link stops
 * working on the phone and the temporary uploads are removed. Only the user who created it can.
 */
export async function expireSession(token: string, userId: string): Promise<{ expired: true; removed: number }> {
  const { sub, sid } = await resolve(token);
  if (sub !== userId) throw AppError.forbidden('You can only end your own upload session.', 'UPLOAD_SESSION_FORBIDDEN');
  await ExpiredUploadSession.updateOne({ sid }, { $setOnInsert: { sid } }, { upsert: true });
  const res = await TempUpload.deleteMany({ sessionId: sid });
  return { expired: true, removed: res.deletedCount ?? 0 };
}
