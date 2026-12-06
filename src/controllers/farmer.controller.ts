import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import * as farmerService from '../services/farmer.service';

const actor = (req: Request) => ({ id: req.user!.id, name: req.user!.name });

// Admins/super admins see everything; operators are scoped to their own records.
const ownerScope = (req: Request): string | undefined =>
  req.user!.role === 'admin' || req.user!.role === 'super_admin' ? undefined : req.user!.id;

export const create = asyncHandler(async (req: Request, res: Response) => {
  const farmer = await farmerService.createFarmer(req.body, actor(req));
  res.status(201).json({ success: true, data: farmer });
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const { search, page, limit } = req.query as unknown as { search?: string; page: number; limit: number };
  res.json({ success: true, data: await farmerService.listFarmers({ search, page, limit, restrictToUserId: ownerScope(req) }) });
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await farmerService.getFarmer(req.params.id, ownerScope(req)) });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await farmerService.updateFarmer(req.params.id, req.body, actor(req)) });
});

export const history = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await farmerService.getFarmerHistory(req.params.id, ownerScope(req)) });
});

export const lookup = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await farmerService.lookupByAadhaar(req.body.aadhaar) });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await farmerService.deleteFarmer(req.params.id) });
});

export const revealAadhaar = asyncHandler(async (req: Request, res: Response) => {
  const aadhaar = await farmerService.getFullAadhaar(req.params.id);
  res.json({ success: true, data: { aadhaar } });
});
