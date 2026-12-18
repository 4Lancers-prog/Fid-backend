import { ServiceSettings, IServiceSettings } from '../models/Settings';
import { User } from '../models/User';
import { AppError } from '../utils/AppError';

// Usha tailoring (trailer) and Loan leads are OFF by default — admin can enable them in Service Settings.
const ENABLED_DEFAULTS = { crop: true, vehicle: true, trailer: false, loan: false };
// Charges in paise. Default: Usha tailoring certificate ₹399; everything else free until the admin sets a price.
// `fid` = price of one FID card download/print (₹5 default).
const CHARGE_DEFAULTS = { crop: 0, vehicle: 0, trailer: 39900, loan: 0, fid: 500 };
// Operator login ID auto-generation defaults.
const LOGINID_DEFAULTS = { prefix: 'operator', padding: 3, next: 1 };

export interface LoginIdFormat {
  prefix: string;
  padding: number;
  next: number;
}

export async function getServiceSettings(): Promise<{
  enabledServices: Record<string, boolean>;
  serviceCharges: Record<string, number>;
  loginIdFormat: LoginIdFormat;
}> {
  const s = await ServiceSettings.findOne();
  return {
    enabledServices: { ...ENABLED_DEFAULTS, ...(s?.enabledServices ?? {}) },
    serviceCharges: { ...CHARGE_DEFAULTS, ...(s?.serviceCharges ?? {}) },
    loginIdFormat: {
      prefix: s?.loginIdPrefix ?? LOGINID_DEFAULTS.prefix,
      padding: s?.loginIdPadding ?? LOGINID_DEFAULTS.padding,
      next: s?.loginIdNext ?? LOGINID_DEFAULTS.next,
    },
  };
}

/**
 * Allocates the next operator login ID in the admin-defined format
 * (prefix + zero-padded sequence number), guaranteeing uniqueness by
 * skipping any number already taken, e.g. by a manually assigned ID.
 */
export async function generateOperatorLoginId(): Promise<string> {
  // Make sure a settings document exists so defaults (prefix/padding) are in place.
  await ServiceSettings.updateOne({}, { $setOnInsert: { loginIdNext: 1 } }, { upsert: true, setDefaultsOnInsert: true });
  for (let attempt = 0; attempt < 100; attempt++) {
    // Atomically consume the current counter value, then move it forward.
    const before = await ServiceSettings.findOneAndUpdate({}, { $inc: { loginIdNext: 1 } }, { new: false });
    const n = Math.max(1, before?.loginIdNext ?? 1);
    const prefix = (before?.loginIdPrefix || LOGINID_DEFAULTS.prefix).toLowerCase();
    const padding = Math.min(8, Math.max(1, before?.loginIdPadding || LOGINID_DEFAULTS.padding));
    const candidate = `${prefix}${String(n).padStart(padding, '0')}`;
    const clash = await User.findOne({ loginId: candidate });
    if (!clash) return candidate;
  }
  throw AppError.conflict('Could not allocate a unique login ID. Please adjust the login ID format.', 'LOGIN_ID_ALLOC_FAILED');
}

/** Charge (in paise) for a given service type, from admin settings. 0 means free. */
export async function getServiceCharge(serviceType: string): Promise<number> {
  const { serviceCharges } = await getServiceSettings();
  return serviceCharges[serviceType] ?? 0;
}

export async function updateServiceSettings(
  input: {
    enabledServices?: Partial<IServiceSettings['enabledServices']>;
    serviceCharges?: Partial<IServiceSettings['serviceCharges']>;
    loginIdFormat?: { prefix?: string; padding?: number };
  },
  adminId: string,
): Promise<{ enabledServices: Record<string, boolean>; serviceCharges: Record<string, number>; loginIdFormat: LoginIdFormat }> {
  const current = await ServiceSettings.findOne();
  const enabledServices = { ...ENABLED_DEFAULTS, ...(current?.enabledServices ?? {}), ...(input.enabledServices ?? {}) };
  // Sanitize charges: non-negative integers (paise) only.
  const rawCharges = { ...CHARGE_DEFAULTS, ...(current?.serviceCharges ?? {}), ...(input.serviceCharges ?? {}) };
  const serviceCharges = Object.fromEntries(
    Object.entries(rawCharges).map(([k, v]) => [k, Math.max(0, Math.round(Number(v) || 0))]),
  ) as Record<string, number>;

  const update: Record<string, unknown> = { enabledServices, serviceCharges, updatedBy: adminId };
  // Login ID format: sanitize prefix (letters/digits/._-, ≤20) and padding (1–8). The counter is left untouched.
  if (input.loginIdFormat) {
    if (input.loginIdFormat.prefix !== undefined) {
      const prefix = input.loginIdFormat.prefix.toLowerCase().trim().replace(/[^a-z0-9._-]/g, '').slice(0, 20) || LOGINID_DEFAULTS.prefix;
      update.loginIdPrefix = prefix;
    }
    if (input.loginIdFormat.padding !== undefined) {
      update.loginIdPadding = Math.min(8, Math.max(1, Math.round(Number(input.loginIdFormat.padding) || LOGINID_DEFAULTS.padding)));
    }
  }

  const s = await ServiceSettings.findOneAndUpdate({}, update, { new: true, upsert: true, setDefaultsOnInsert: true });
  return {
    enabledServices: s.enabledServices,
    serviceCharges: s.serviceCharges,
    loginIdFormat: { prefix: s.loginIdPrefix, padding: s.loginIdPadding, next: s.loginIdNext },
  };
}
