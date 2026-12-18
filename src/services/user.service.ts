import crypto from 'crypto';
import { FilterQuery } from 'mongoose';
import { User, IUser, hashPassword, UserRole } from '../models/User';
import { ApprovalStatus } from '../models/User';
import { AppError } from '../utils/AppError';
import { getOrCreateWallet } from './wallet.service';
import { audit } from '../utils/audit';
import { notify } from './notification.service';
import { generateOperatorLoginId } from './settings.service';

interface Actor {
  id: string;
  role: UserRole;
  name: string;
}

const isElevated = (role: UserRole) => role === 'admin' || role === 'super_admin';

/** Enforces who may manage whom. Admins cannot touch admin/super_admin accounts. */
function assertCanManage(actor: Actor, targetRole: UserRole, desiredRole?: UserRole): void {
  if (actor.role === 'super_admin') return;
  if (isElevated(targetRole) || (desiredRole && isElevated(desiredRole))) {
    throw AppError.forbidden('Only a Super Admin can manage administrator accounts or assign elevated roles.');
  }
}

export async function listUsers(opts: { search?: string; role?: UserRole; approvalStatus?: ApprovalStatus; page: number; limit: number }) {
  const filter: FilterQuery<IUser> = {};
  if (opts.role) filter.role = opts.role;
  if (opts.approvalStatus) filter.approvalStatus = opts.approvalStatus;
  if (opts.search) {
    const rx = new RegExp(opts.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }
  const [docs, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((opts.page - 1) * opts.limit).limit(opts.limit),
    User.countDocuments(filter),
  ]);
  return { items: docs.map((d) => serializeUser(d)), total, page: opts.page, limit: opts.limit };
}

export async function getUser(id: string) {
  const user = await User.findById(id).select('+registrationPaymentProof +registrationDocuments');
  if (!user) throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  return serializeUser(user, true);
}

/** Adds a rupee view of the registration payment; includes the proof only when asked. */
function serializeUser(user: IUser, includeProof = false) {
  const json = user.toJSON() as Record<string, unknown>;
  if (user.registrationPaymentAmount != null) {
    json.registrationPaymentAmountRupees = user.registrationPaymentAmount / 100;
  }
  if (includeProof && user.registrationPaymentProof) {
    json.registrationPaymentProof = user.registrationPaymentProof;
  }
  return json;
}

/** Ensures the given login ID isn't already taken by another account. */
async function assertLoginIdFree(loginId: string, exceptUserId?: string): Promise<void> {
  const id = loginId.toLowerCase().trim();
  const clash = await User.findOne({ loginId: id });
  if (clash && clash.id !== exceptUserId) {
    throw AppError.conflict('This login ID is already in use. Please choose another.', 'LOGIN_ID_TAKEN', [
      { field: 'loginId', message: 'This login ID is already taken.' },
    ]);
  }
}

export async function adminCreateUser(actor: Actor, input: { name: string; email: string; loginId?: string; password: string; role: UserRole }) {
  assertCanManage(actor, input.role, input.role);
  const exists = await User.findOne({ email: input.email });
  if (exists) {
    throw AppError.conflict('An account with this email already exists.', 'EMAIL_TAKEN', [
      { field: 'email', message: 'This email is already registered.' },
    ]);
  }
  // Use the admin-provided login ID if given; otherwise auto-generate one for operators
  // using the admin-defined format (prefix + sequence).
  let loginId: string | undefined;
  if (input.loginId) {
    await assertLoginIdFree(input.loginId);
    loginId = input.loginId.toLowerCase().trim();
  } else if (input.role === 'operator') {
    loginId = await generateOperatorLoginId();
  }
  const user = await User.create({
    name: input.name,
    email: input.email,
    loginId,
    passwordHash: await hashPassword(input.password),
    role: input.role,
  });
  await getOrCreateWallet(user.id);
  await audit({ actorId: actor.id, actorName: actor.name, action: 'user.create', targetType: 'User', targetId: user.id, meta: { role: user.role } });
  return user.toJSON();
}

export async function updateUser(actor: Actor, id: string, patch: { name?: string; email?: string; mobile?: string; loginId?: string; role?: UserRole; isActive?: boolean }) {
  const user = await User.findById(id);
  if (!user) throw AppError.notFound('User not found.', 'USER_NOT_FOUND');

  const changingRoleOrStatus = patch.role !== undefined || patch.isActive !== undefined;
  if (id === actor.id && changingRoleOrStatus) {
    throw AppError.forbidden('You cannot change your own role or active status.');
  }
  assertCanManage(actor, user.role, patch.role);
  if (patch.loginId !== undefined) await assertLoginIdFree(patch.loginId, user.id);

  // A changed email must stay unique.
  if (patch.email !== undefined && patch.email.toLowerCase() !== user.email.toLowerCase()) {
    const dupe = await User.findOne({ email: patch.email, _id: { $ne: user._id } });
    if (dupe) {
      throw AppError.conflict('Another account already uses this email.', 'EMAIL_TAKEN', [
        { field: 'email', message: 'This email is already registered.' },
      ]);
    }
  }

  // Prevent removing the last active super admin.
  if ((patch.role && patch.role !== 'super_admin' && user.role === 'super_admin') || (patch.isActive === false && user.role === 'super_admin')) {
    const activeSupers = await User.countDocuments({ role: 'super_admin', isActive: true });
    if (activeSupers <= 1) {
      throw AppError.badRequest('At least one active Super Admin must remain.', 'LAST_SUPER_ADMIN');
    }
  }

  if (patch.name !== undefined) user.name = patch.name;
  if (patch.email !== undefined) user.email = patch.email;
  if (patch.mobile !== undefined) user.mobile = patch.mobile;
  if (patch.loginId !== undefined) user.loginId = patch.loginId.toLowerCase().trim();
  if (patch.role !== undefined) user.role = patch.role;
  if (patch.isActive !== undefined) user.isActive = patch.isActive;
  // Role/status changes revoke existing sessions for safety.
  if (changingRoleOrStatus) user.tokenVersion += 1;
  await user.save();

  await audit({ actorId: actor.id, actorName: actor.name, action: 'user.update', targetType: 'User', targetId: user.id, meta: patch });
  return user.toJSON();
}

export async function approveUser(actor: Actor, id: string, role?: UserRole) {
  const user = await User.findById(id);
  if (!user) throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  assertCanManage(actor, user.role, role);
  user.approvalStatus = 'approved';
  user.isActive = true;
  if (role) user.role = role;
  // Assign an auto-generated login ID on approval if this operator doesn't already have one.
  if (user.role === 'operator' && !user.loginId) {
    user.loginId = await generateOperatorLoginId();
  }
  await user.save();
  await audit({ actorId: actor.id, actorName: actor.name, action: 'user.approve', targetType: 'User', targetId: user.id, meta: { role: user.role, loginId: user.loginId } });
  await notify({ userId: user.id, type: 'registration_approved', title: 'Account approved', message: 'Your account has been approved. You can now sign in and use the services.' });
  return user.toJSON();
}

export async function rejectUser(actor: Actor, id: string) {
  const user = await User.findById(id);
  if (!user) throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  assertCanManage(actor, user.role);
  user.approvalStatus = 'rejected';
  user.isActive = false;
  await user.save();
  await audit({ actorId: actor.id, actorName: actor.name, action: 'user.reject', targetType: 'User', targetId: user.id });
  await notify({ userId: user.id, type: 'registration_rejected', title: 'Registration not approved', message: 'Your registration was not approved. Please contact the administrator.' });
  return user.toJSON();
}

export async function resetUserPassword(actor: Actor, id: string, newPassword: string) {
  const user = await User.findById(id);
  if (!user) throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  assertCanManage(actor, user.role);
  user.passwordHash = await hashPassword(newPassword);
  user.tokenVersion += 1; // force re-login everywhere
  await user.save();
  await audit({ actorId: actor.id, actorName: actor.name, action: 'user.reset_password', targetType: 'User', targetId: user.id });
  return { id: user.id };
}

// How long an admin-issued password-reset link stays valid.
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

/**
 * Admin-issued password reset. Generates a one-time token, stores only its hash,
 * and returns the raw token so the admin can share a reset link with the user.
 * The link lets the user set their own password without the admin ever seeing it.
 */
export async function createPasswordResetToken(actor: Actor, id: string) {
  const user = await User.findById(id);
  if (!user) throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  assertCanManage(actor, user.role);

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  user.resetTokenHash = sha256(token);
  user.resetTokenExpires = expiresAt;
  await user.save();

  await audit({ actorId: actor.id, actorName: actor.name, action: 'user.reset_link', targetType: 'User', targetId: user.id });
  return { token, expiresAt, user: { id: user.id, name: user.name, email: user.email } };
}

/**
 * Public: completes a password reset using the token from the admin-issued link.
 * Validates the token hash and expiry, sets the new password, invalidates the token,
 * and bumps tokenVersion so any existing sessions are logged out.
 */
export async function resetPasswordWithToken(token: string, newPassword: string) {
  const tokenHash = sha256(token);
  const user = await User.findOne({
    resetTokenHash: tokenHash,
    resetTokenExpires: { $gt: new Date() },
  }).select('+resetTokenHash +resetTokenExpires');

  if (!user) {
    throw AppError.badRequest('This reset link is invalid or has expired. Please ask the administrator for a new one.', 'RESET_TOKEN_INVALID');
  }

  user.passwordHash = await hashPassword(newPassword);
  user.resetTokenHash = undefined;
  user.resetTokenExpires = undefined;
  user.tokenVersion += 1; // force re-login everywhere
  await user.save();

  await audit({ actorName: user.name, action: 'user.password_reset_completed', targetType: 'User', targetId: user.id });
  return { id: user.id };
}
