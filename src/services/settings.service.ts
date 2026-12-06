import { ServiceSettings, IServiceSettings } from '../models/Settings';

const ENABLED_DEFAULTS = { crop: true, vehicle: true, trailer: true, loan: true };
// Charges in paise. Default: Usha tailoring certificate ₹399; everything else free until the admin sets a price.
const CHARGE_DEFAULTS = { crop: 0, vehicle: 0, trailer: 39900, loan: 0 };

export async function getServiceSettings(): Promise<{
  enabledServices: Record<string, boolean>;
  serviceCharges: Record<string, number>;
}> {
  const s = await ServiceSettings.findOne();
  return {
    enabledServices: { ...ENABLED_DEFAULTS, ...(s?.enabledServices ?? {}) },
    serviceCharges: { ...CHARGE_DEFAULTS, ...(s?.serviceCharges ?? {}) },
  };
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
  },
  adminId: string,
): Promise<{ enabledServices: Record<string, boolean>; serviceCharges: Record<string, number> }> {
  const current = await ServiceSettings.findOne();
  const enabledServices = { ...ENABLED_DEFAULTS, ...(current?.enabledServices ?? {}), ...(input.enabledServices ?? {}) };
  // Sanitize charges: non-negative integers (paise) only.
  const rawCharges = { ...CHARGE_DEFAULTS, ...(current?.serviceCharges ?? {}), ...(input.serviceCharges ?? {}) };
  const serviceCharges = Object.fromEntries(
    Object.entries(rawCharges).map(([k, v]) => [k, Math.max(0, Math.round(Number(v) || 0))]),
  ) as Record<string, number>;
  const s = await ServiceSettings.findOneAndUpdate(
    {},
    { enabledServices, serviceCharges, updatedBy: adminId },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
  return { enabledServices: s.enabledServices, serviceCharges: s.serviceCharges };
}
