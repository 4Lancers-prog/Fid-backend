import { z } from 'zod';
import { USER_ROLES } from '../models/User';

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Please enter the user's name."),
  email: z.string().trim().email('Enter a valid email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
    .regex(/\d/, 'Password must contain at least one number.'),
  role: z.enum(USER_ROLES).optional(),
});

// Documents an applicant attaches at registration (ID proof, photo, etc.). Each file is a
// data URL; capped in size and count so a signup payload stays reasonable.
const registrationDocument = z.object({
  label: z.string().trim().max(60).optional(),
  fileName: z.string().min(1).max(200),
  mimeType: z.string().optional(),
  data: z.string().min(1).max(11_000_000, 'Each document must be under ~8 MB.'),
});
export const registrationDocumentsField = z.array(registrationDocument).max(8, 'You can attach up to 8 documents.').optional();

// A rejected applicant corrects their details and resubmits. They authenticate with their
// existing email + password; the registration payment already on file is reused, so no new
// payment is required (paymentUtr/proof are optional, only for correcting a wrong payment).
export const registerResubmitSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Please enter your password.'),
  name: z.string().trim().min(2, 'Please enter your full name.'),
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number.'),
  paymentUtr: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6,32}$/, 'Enter the payment reference / UTR (6–32 letters or digits).')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  paymentAmountRupees: z.coerce.number().positive('Enter the amount you paid.').max(1000000).optional(),
  paymentProof: z.string().optional(),
  documents: registrationDocumentsField,
});

export const publicRegisterSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name.'),
  email: z.string().trim().email('Enter a valid email address.'),
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
    .regex(/\d/, 'Password must contain at least one number.'),
  // Registration-fee payment captured on the last signup step (after scanning the admin QR).
  paymentUtr: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6,32}$/, 'Enter the payment reference / UTR (6–32 letters or digits).')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  paymentAmountRupees: z.coerce.number().positive('Enter the amount you paid.').max(1000000).optional(),
  paymentProof: z.string().optional(),
  documents: registrationDocumentsField,
});

export const loginSchema = z.object({
  // Either an email address or an admin-assigned login ID.
  identifier: z.string().trim().min(1, 'Please enter your email or login ID.'),
  password: z.string().min(1, 'Please enter your password.'),
});

// Public "forgot password" request — just an email; admins are notified to issue a link.
export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
});

// Public password-reset completion (token comes from the admin-issued link).
export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'Invalid reset link.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
    .regex(/\d/, 'Password must contain at least one number.'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
