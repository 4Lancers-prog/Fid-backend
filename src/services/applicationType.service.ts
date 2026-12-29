import { ApplicationType, IApplicationType, FIELD_TYPES } from '../models/ApplicationType';
import { AppError } from '../utils/AppError';
import { audit } from '../utils/audit';

interface Actor { id: string; name: string }

interface FieldInput {
  key?: string;
  label: string;
  type: string;
  required?: boolean;
  options?: string[];
  placeholder?: string;
}

interface TypeInput {
  name: string;
  description?: string;
  category?: string;
  fields: FieldInput[];
  requiredDocuments?: string[];
  chargeRupees?: number;
  rejectionFeeRupees?: number;
  enabled?: boolean;
}

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'type';

const keyify = (label: string, i: number) =>
  label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || `field_${i + 1}`;

function normaliseFields(fields: FieldInput[]) {
  const seen = new Set<string>();
  return fields.map((f, i) => {
    if (!FIELD_TYPES.includes(f.type as (typeof FIELD_TYPES)[number])) {
      throw AppError.badRequest(`Unknown field type: ${f.type}`, 'INVALID_FIELD_TYPE');
    }
    let key = f.key ? keyify(f.key, i) : keyify(f.label, i);
    while (seen.has(key)) key = `${key}_${i}`;
    seen.add(key);
    return {
      key,
      label: f.label,
      type: f.type,
      required: !!f.required,
      options: f.type === 'select' ? (f.options ?? []).filter(Boolean) : undefined,
      placeholder: f.placeholder,
    };
  });
}

async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
  let slug = base;
  let n = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const existing = await ApplicationType.findOne({ slug });
    if (!existing || existing.id === excludeId) return slug;
    slug = `${base}-${++n}`;
  }
}

export async function createType(input: TypeInput, actor: Actor) {
  if (!input.name?.trim()) throw AppError.badRequest('A name is required.', 'NAME_REQUIRED');
  if (!input.fields?.length) throw AppError.badRequest('Add at least one field.', 'FIELDS_REQUIRED');
  const slug = await uniqueSlug(slugify(input.name));
  const doc = await ApplicationType.create({
    name: input.name.trim(),
    slug,
    description: input.description?.trim(),
    category: input.category?.trim() || undefined,
    fields: normaliseFields(input.fields),
    requiredDocuments: (input.requiredDocuments ?? []).filter(Boolean),
    chargePaise: Math.max(0, Math.round((input.chargeRupees ?? 0) * 100)),
    rejectionFeePaise: Math.max(0, Math.round((input.rejectionFeeRupees ?? 0) * 100)),
    enabled: input.enabled !== false,
    createdBy: actor.id,
  });
  await audit({ actorId: actor.id, actorName: actor.name, action: 'application_type.create', targetType: 'ApplicationType', targetId: doc.id, meta: { name: doc.name } });
  return doc.toJSON();
}

export async function updateType(id: string, input: Partial<TypeInput>, actor: Actor) {
  const doc = await ApplicationType.findById(id);
  if (!doc) throw AppError.notFound('Application type not found.', 'TYPE_NOT_FOUND');
  if (input.name !== undefined) doc.name = input.name.trim();
  if (input.description !== undefined) doc.description = input.description?.trim();
  if (input.category !== undefined) doc.category = input.category?.trim() || undefined;
  if (input.fields !== undefined) doc.fields = normaliseFields(input.fields) as IApplicationType['fields'];
  if (input.requiredDocuments !== undefined) doc.requiredDocuments = input.requiredDocuments.filter(Boolean);
  if (input.chargeRupees !== undefined) doc.chargePaise = Math.max(0, Math.round(input.chargeRupees * 100));
  if (input.rejectionFeeRupees !== undefined) doc.rejectionFeePaise = Math.max(0, Math.round(input.rejectionFeeRupees * 100));
  if (input.enabled !== undefined) doc.enabled = input.enabled;
  await doc.save();
  await audit({ actorId: actor.id, actorName: actor.name, action: 'application_type.update', targetType: 'ApplicationType', targetId: doc.id });
  return doc.toJSON();
}

export async function deleteType(id: string, actor: Actor) {
  const doc = await ApplicationType.findByIdAndDelete(id);
  if (!doc) throw AppError.notFound('Application type not found.', 'TYPE_NOT_FOUND');
  await audit({ actorId: actor.id, actorName: actor.name, action: 'application_type.delete', targetType: 'ApplicationType', targetId: id, meta: { name: doc.name } });
  return { id };
}

/** Admins see all types; operators only enabled ones. */
export async function listTypes(onlyEnabled: boolean) {
  const filter = onlyEnabled ? { enabled: true } : {};
  const docs = await ApplicationType.find(filter).sort({ createdAt: -1 });
  return docs.map((d) => d.toJSON());
}

export async function getType(id: string) {
  const doc = await ApplicationType.findById(id);
  if (!doc) throw AppError.notFound('Application type not found.', 'TYPE_NOT_FOUND');
  return doc.toJSON();
}
