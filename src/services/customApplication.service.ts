import { ApplicationType } from '../models/ApplicationType';
import { ApplicationSubmission, ISubmissionDoc } from '../models/ApplicationSubmission';
import { AppError } from '../utils/AppError';
import { audit } from '../utils/audit';
import { validateDocumentDataUrl } from '../utils/documentValidation';
import * as walletService from '../services/wallet.service';
import { notify, notifyAdmins } from './notification.service';

interface Actor { id: string; name: string; role: string }

const isPrivileged = (role: string) => role === 'admin' || role === 'super_admin';

// Statuses that count as a finished decision. Used for the 48h auto-hide and the decidedAt stamp.
const TERMINAL_STATUSES = ['completed', 'rejected', 'cancelled'];
const HIDE_AFTER_MS = 48 * 60 * 60 * 1000;

/**
 * Convert a submission doc (with createdBy optionally populated) to JSON that always exposes
 * the operator who applied as operatorName/operatorPhone, while keeping createdBy as a plain id.
 */
function shapeSubmission(doc: { toJSON: () => Record<string, unknown> }): Record<string, unknown> {
  const json = doc.toJSON();
  const cb = json.createdBy as unknown;
  if (cb && typeof cb === 'object') {
    const op = cb as { id?: string; _id?: { toString(): string }; name?: string; mobile?: string };
    json.operatorName = op.name;
    json.operatorPhone = op.mobile;
    json.createdBy = op.id ?? op._id?.toString();
  }
  return json;
}

interface DocInput { fieldKey?: string; label?: string; fileName: string; data: string }

interface SubmitInput {
  values: Record<string, unknown>;
  documents?: DocInput[];
}

export async function submit(typeId: string, input: SubmitInput, actor: Actor) {
  const type = await ApplicationType.findById(typeId);
  if (!type) throw AppError.notFound('Application type not found.', 'TYPE_NOT_FOUND');
  if (!type.enabled && !isPrivileged(actor.role)) {
    throw AppError.forbidden('This application is not currently available.', 'TYPE_DISABLED');
  }

  // Validate required fields.
  const values = input.values ?? {};
  for (const f of type.fields) {
    if (f.required) {
      const v = values[f.key];
      const empty = v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
      if (empty && f.type !== 'file') {
        throw AppError.badRequest(`"${f.label}" is required.`, 'FIELD_REQUIRED', [{ field: f.key, message: `${f.label} is required.` }]);
      }
    }
  }

  // Validate + normalise documents.
  const docs: ISubmissionDoc[] = [];
  for (const d of input.documents ?? []) {
    const check = validateDocumentDataUrl(d.data);
    if (!check.ok) throw AppError.badRequest(check.message!, 'INVALID_DOCUMENT');
    docs.push({ fieldKey: d.fieldKey, label: d.label, fileName: d.fileName, mimeType: check.mime!, sizeBytes: check.bytes!, data: d.data });
  }

  // Required documents check (by label).
  for (const label of type.requiredDocuments ?? []) {
    if (!docs.some((x) => (x.label ?? '').toLowerCase() === label.toLowerCase())) {
      throw AppError.badRequest(`Please attach the required document: ${label}.`, 'DOCUMENT_REQUIRED');
    }
  }

  // Charge the operator's wallet (admins are not charged).
  let chargedPaise = 0;
  if (!isPrivileged(actor.role) && type.chargePaise > 0) {
    await walletService.debit(actor.id, type.chargePaise, {
      reason: `${type.name} application fee`,
      reference: type.slug,
      idempotencyKey: `customapp:${type.slug}:${actor.id}:${Date.now()}:${Math.random().toString(36).slice(2)}`,
    });
    chargedPaise = type.chargePaise;
  }

  const doc = await ApplicationSubmission.create({
    applicationType: type._id,
    typeName: type.name,
    typeSlug: type.slug,
    values,
    documents: docs,
    chargedPaise,
    rejectionFeePaise: type.rejectionFeePaise ?? 0, // snapshot: non-refundable on rejection
    status: 'pending',
    createdBy: actor.id,
  });

  await audit({ actorId: actor.id, actorName: actor.name, action: 'application.submit', targetType: 'ApplicationSubmission', targetId: doc.id, meta: { type: type.name } });
  if (!isPrivileged(actor.role)) {
    await notify({ userId: actor.id, type: 'application_created', title: 'Application received', message: `Your ${type.name} application has been submitted and is awaiting review.` });
    await notifyAdmins({ type: 'application_new', title: 'New application', message: `${actor.name} submitted a new ${type.name} application to review.` });
  }
  return doc.toJSON();
}

export async function list(opts: { typeSlug?: string; status?: string; page: number; limit: number; restrictToUserId?: string }) {
  const filter: Record<string, unknown> = {};
  if (opts.typeSlug) filter.typeSlug = opts.typeSlug;
  if (opts.status) filter.status = opts.status;
  if (opts.restrictToUserId) filter.createdBy = opts.restrictToUserId;

  // Auto-hide decided applications 48h after the decision. They stay in the database (getOne still
  // works), they just drop off the lists. Uses decidedAt when present, else updatedAt as a fallback.
  const cutoff = new Date(Date.now() - HIDE_AFTER_MS);
  filter.$expr = {
    $or: [
      { $not: [{ $in: ['$status', TERMINAL_STATUSES] }] },
      { $gt: [{ $ifNull: ['$decidedAt', '$updatedAt'] }, cutoff] },
    ],
  };

  const page = Math.max(1, opts.page || 1);
  const limit = Math.min(100, Math.max(1, opts.limit || 20));
  const [items, total] = await Promise.all([
    ApplicationSubmission.find(filter)
      .select('-documents.data -certificate.data') // keep list light; full data comes from getOne
      .populate('createdBy', 'name mobile') // show the admin which operator applied
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ApplicationSubmission.countDocuments(filter),
  ]);
  return { items: items.map(shapeSubmission), total, page, limit };
}

export async function getOne(id: string, restrictToUserId?: string) {
  const doc = await ApplicationSubmission.findById(id).populate('createdBy', 'name mobile');
  if (!doc) throw AppError.notFound('Application not found.', 'APPLICATION_NOT_FOUND');
  const ownerId = (doc.createdBy as unknown as { id?: string; _id?: { toString(): string } });
  const ownerIdStr = ownerId?.id ?? ownerId?._id?.toString() ?? String(doc.createdBy);
  if (restrictToUserId && ownerIdStr !== restrictToUserId) {
    throw AppError.notFound('Application not found.', 'APPLICATION_NOT_FOUND');
  }
  return shapeSubmission(doc);
}

interface CertInput { fileName?: string; mimeType?: string; data: string }

export async function updateStatus(
  id: string,
  status: string,
  remarks: string | undefined,
  actor: Actor,
  certificate?: CertInput | null,
) {
  const doc = await ApplicationSubmission.findById(id);
  if (!doc) throw AppError.notFound('Application not found.', 'APPLICATION_NOT_FOUND');
  doc.status = status;
  if (remarks !== undefined) doc.remarks = remarks;

  // Stamp (or clear) the decision time that drives the 48h auto-hide.
  if (TERMINAL_STATUSES.includes(status)) doc.decidedAt = new Date();
  else doc.decidedAt = undefined;

  // Admin can attach (or replace) the certificate on any application, or clear it with null.
  let certUploaded = false;
  if (certificate === null) {
    doc.certificate = undefined;
  } else if (certificate && certificate.data) {
    const check = validateDocumentDataUrl(certificate.data);
    if (!check.ok) throw AppError.badRequest(check.message!, 'INVALID_CERTIFICATE');
    doc.certificate = {
      fileName: certificate.fileName || 'certificate',
      mimeType: certificate.mimeType || check.mime || 'application/octet-stream',
      data: certificate.data,
      uploadedAt: new Date(),
    };
    certUploaded = true;
  }

  // Refund the fee to the operator's wallet when the application is rejected or cancelled
  // (only once, and only if a fee was actually charged).
  let refundedPaise = 0;
  let feeKeptPaise = 0;
  const isRefundStatus = status === 'rejected' || status === 'cancelled';
  if (isRefundStatus && !doc.refunded && doc.chargedPaise > 0) {
    // Keep the service's non-refundable fee (set per service by the admin) and refund the rest.
    // Use the fee snapshotted at submit; if none (older applications), fall back to the service's current fee.
    let feeBasis = doc.rejectionFeePaise ?? 0;
    if (feeBasis <= 0) {
      const liveType = await ApplicationType.findOne({ slug: doc.typeSlug });
      feeBasis = liveType?.rejectionFeePaise ?? 0;
    }
    feeKeptPaise = Math.min(Math.max(0, feeBasis), doc.chargedPaise);
    refundedPaise = doc.chargedPaise - feeKeptPaise;
    if (refundedPaise > 0) {
      await walletService.credit(doc.createdBy.toString(), refundedPaise, {
        reason: feeKeptPaise > 0
          ? `${doc.typeName} partial refund (${status}, ₹${(feeKeptPaise / 100).toFixed(2)} fee retained)`
          : `${doc.typeName} application fee refund (${status})`,
        reference: doc.typeSlug,
        idempotencyKey: `customapp-refund:${doc.id}`,
      });
    }
    doc.refunded = true;
    doc.refundedAt = new Date();
  }

  await doc.save();
  await audit({ actorId: actor.id, actorName: actor.name, action: 'application.status', targetType: 'ApplicationSubmission', targetId: doc.id, meta: { status, certificate: certUploaded, refundedPaise } });
  await notify({
    userId: doc.createdBy.toString(),
    type: 'application_status',
    title: refundedPaise > 0 ? 'Application rejected — fee refunded' : certUploaded ? 'Certificate ready' : 'Application updated',
    message: `Your ${doc.typeName} application is now "${status}".`
      + (refundedPaise > 0 ? ` ₹${(refundedPaise / 100).toFixed(2)} has been refunded to your wallet.` : '')
      + (feeKeptPaise > 0 ? ` A ₹${(feeKeptPaise / 100).toFixed(2)} processing fee was retained.` : '')
      + (certUploaded ? ' The certificate is ready — open the application to download it.' : ''),
  });
  return doc.toJSON();
}
