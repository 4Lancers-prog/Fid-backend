import { z } from 'zod';
import { USER_ROLES, APPROVAL_STATUSES } from '../models/User';

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
  .regex(/\d/, 'Password must contain at least one number.');

// Admin-assigned sign-in ID: 3–32 chars, letters/digits/._- (stored lowercase).
// An empty string is treated as "not provided" so the field can be left blank.
const loginId = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{3,32}$/, 'Login ID must be 3–32 characters: letters, digits, dot, underscore or hyphen.')
  .optional()
  .or(z.literal('').transform(() => undefined));

export const adminCreateUserSchema = z.object({
  name: z.string().trim().min(2, "Please enter the user's name."),
  email: z.string().trim().email('Enter a valid email address.'),
  loginId,
  password,
  role: z.enum(USER_ROLES, { message: 'Please select a role.' }),
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2, "Please enter the user's name.").optional(),
    email: z.string().trim().email('Enter a valid email address.').optional(),
    mobile: z
      .string()
      .trim()
      .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number.')
      .optional()
      .or(z.literal('').transform(() => undefined)),
    loginId,
    role: z.enum(USER_ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (v) => v.name !== undefined || v.email !== undefined || v.mobile !== undefined || v.loginId !== undefined || v.role !== undefined || v.isActive !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export const resetPasswordSchema = z.object({ password });

export const listUsersSchema = z.object({
  search: z.string().trim().optional(),
  role: z.enum(USER_ROLES).optional(),
  approvalStatus: z.enum(APPROVAL_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const approveUserSchema = z.object({
  role: z.enum(USER_ROLES).optional(),
});
