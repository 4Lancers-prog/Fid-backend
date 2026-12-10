import { FilterQuery, Model, isValidObjectId } from 'mongoose';
import { AppError } from '../utils/AppError';
import { APPLICATION_STATUSES, ApplicationStatus } from '../constants/status';

interface ListParams {
  search?: string;
  status?: string;
  page: number;
  limit: number;
  restrictToUserId?: string; // when set, only this creator's records are returned
}

interface CrudConfig<TDoc> {
  model: Model<TDoc>;
  label: string;
  /** Fields matched (case-insensitive regex) when a search term is supplied. */
  searchFields: string[];
  /** Shapes a document for API responses (e.g. masking sensitive fields). */
  serialize: (doc: TDoc) => unknown;
  /** Optional transform of validated input into the stored document shape. */
  mapCreate?: (input: Record<string, unknown>) => Record<string, unknown>;
  notFoundCode: string;
}

function assertId(id: string, label: string): void {
  if (!id || !isValidObjectId(id)) {
    throw AppError.badRequest(`Invalid ${label.toLowerCase()} ID. Refresh the page and try again.`, 'INVALID_ID');
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a standard create / list / get / update / updateStatus service for an
 * application-style collection, keeping each module thin and consistent.
 */
export function makeCrudService<TDoc>(config: CrudConfig<TDoc>) {
  const { model, label, searchFields, mapCreate, notFoundCode } = config;

  // Vehicle / trailer / loan models don't expose an `id` in toJSON (only `_id`). The frontend
  // uses `id` in URLs (e.g. PATCH /vehicle-applications/:id/status), so always include it.
  const serialize = (doc: TDoc): unknown => {
    const out = config.serialize(doc);
    const rawId = (doc as unknown as { _id?: { toString(): string } })._id;
    if (out && typeof out === 'object' && rawId && (out as { id?: unknown }).id == null) {
      (out as { id?: string }).id = rawId.toString();
    }
    return out;
  };

  async function create(input: Record<string, unknown>, userId: string) {
    const payload = mapCreate ? mapCreate(input) : input;
    const doc = await model.create({ ...payload, createdBy: userId });
    return serialize(doc);
  }

  async function list(params: ListParams) {
    const filter: FilterQuery<TDoc> = {};
    if (params.status) {
      if (!APPLICATION_STATUSES.includes(params.status as ApplicationStatus)) {
        throw AppError.badRequest('Unknown status filter.', 'INVALID_STATUS');
      }
      (filter as Record<string, unknown>).status = params.status;
    }
    if (params.restrictToUserId) {
      (filter as Record<string, unknown>).createdBy = params.restrictToUserId;
    }
    if (params.search && searchFields.length) {
      const rx = new RegExp(escapeRegex(params.search), 'i');
      (filter as Record<string, unknown>).$or = searchFields.map((f) => ({ [f]: rx }));
    }
    const [docs, total] = await Promise.all([
      model
        .find(filter)
        .select('-certificate.data') // keep heavy certificate file out of list responses
        .sort({ createdAt: -1 })
        .skip((params.page - 1) * params.limit)
        .limit(params.limit),
      model.countDocuments(filter),
    ]);
    return { items: docs.map(serialize), total, page: params.page, limit: params.limit };
  }

  async function getOne(id: string, restrictToUserId?: string) {
    assertId(id, label);
    // Populate attached documents (including file data) so reviewers can open the files and full details.
    const doc = await model.findById(id).populate({ path: 'documents', select: '+data' });
    if (!doc) throw AppError.notFound(`${label} not found.`, notFoundCode);
    // Operators may only open their own records.
    if (restrictToUserId) {
      const owner = (doc as unknown as { createdBy?: { toString(): string } }).createdBy?.toString?.();
      if (owner !== restrictToUserId) throw AppError.notFound(`${label} not found.`, notFoundCode);
    }
    return serialize(doc);
  }

  async function update(id: string, input: Record<string, unknown>, userId: string) {
    assertId(id, label);
    const doc = await model.findByIdAndUpdate(
      id,
      { ...input, updatedBy: userId },
      { new: true, runValidators: true },
    );
    if (!doc) throw AppError.notFound(`${label} not found.`, notFoundCode);
    return serialize(doc);
  }

  async function updateStatus(
    id: string,
    status: ApplicationStatus,
    remarks: string | undefined,
    userId: string,
    certificate?: { fileName: string; mimeType: string; data: string },
  ) {
    assertId(id, label);
    const doc = await model.findByIdAndUpdate(
      id,
      {
        status,
        ...(remarks !== undefined ? { remarks } : {}),
        ...(certificate ? { certificate: { ...certificate, uploadedAt: new Date() } } : {}),
        updatedBy: userId,
      },
      { new: true, runValidators: true },
    );
    if (!doc) throw AppError.notFound(`${label} not found.`, notFoundCode);
    return serialize(doc);
  }

  return { create, list, getOne, update, updateStatus };
}

export type CrudService = ReturnType<typeof makeCrudService>;
