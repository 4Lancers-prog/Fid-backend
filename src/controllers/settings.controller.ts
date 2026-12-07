import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import * as settingsService from '../services/settings.service';

export const get = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ success: true, data: await settingsService.getServiceSettings() });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const enabledServices = (req.body?.enabledServices ?? undefined) as Record<string, boolean> | undefined;
  const serviceCharges = (req.body?.serviceCharges ?? undefined) as Record<string, number> | undefined;
  const loginIdFormat = (req.body?.loginIdFormat ?? undefined) as { prefix?: string; padding?: number } | undefined;
  res.json({ success: true, data: await settingsService.updateServiceSettings({ enabledServices, serviceCharges, loginIdFormat }, req.user!.id) });
});
