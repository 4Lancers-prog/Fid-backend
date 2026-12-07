import { z } from 'zod';
import { FIELD_TYPES } from '../models/ApplicationType';
import { APPLICATION_STATUSES } from '../constants/status';

const fieldSchema = z.object({
  key: z.string().trim().optional(),
  label: z.string().trim().min(1, 'Field label is required.'),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().optional(),
  options: z.array(z.string()).optional(),
  placeholder: z.string().optional(),
});

export const createTypeSchema = z.object({
  name: z.string().trim().min(2, 'Give the application a name.'),
  description: z.string().trim().optional(),
  fields: z.array(fieldSchema).min(1, 'Add at least one field.'),
  requiredDocuments: z.array(z.string().trim()).optional(),
  chargeRupees: z.number().min(0).optional(),
  enabled: z.boolean().optional(),
});

export const updateTypeSchema = z.object({
  name: z.string().trim().min(2).optional(),
  description: z.string().trim().optional(),
  fields: z.array(fieldSchema).min(1).optional(),
  requiredDocuments: z.array(z.string().trim()).optional(),
  chargeRupees: z.number().min(0).optional(),
  enabled: z.boolean().optional(),
});

export const submitSchema = z.object({
  values: z.record(z.string(), z.unknown()).default({}),
  documents: z
    .array(
      z.object({
        fieldKey: z.string().optional(),
        label: z.string().optional(),
        fileName: z.string().min(1),
        data: z.string().min(1),
      }),
    )
    .optional(),
});

export const submissionStatusSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  remarks: z.string().trim().optional(),
});

export const submissionListQuerySchema = z.object({
  typeSlug: z.string().trim().optional(),
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
