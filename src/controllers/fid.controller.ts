import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import * as fidService from '../services/fid.service';

// Admins/super admins see every FID record; operators only their own.
const ownerScope = (req: Request): string | undefined =>
  req.user!.role === 'admin' || req.user!.role === 'super_admin' ? undefined : req.user!.id;

export const generate = asyncHandler(async (req: Request, res: Response) => {
  const record = await fidService.generateFid(req.body.farmerId, req.user!.id, req.body.photo);
  res.status(201).json({ success: true, data: record });
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const { search, page, limit } = req.query as unknown as { search?: string; page: number; limit: number };
  const result = await fidService.listFid({ search, page, limit, restrictToUserId: ownerScope(req) });
  res.json({ success: true, data: result });
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  const record = await fidService.getFid(req.params.id, ownerScope(req));
  res.json({ success: true, data: record });
});

export const fee = asyncHandler(async (_req: Request, res: Response) => {
  const feePaise = await fidService.getFidFeePaise();
  res.json({ success: true, data: { feePaise, feeRupees: feePaise / 100 } });
});

export const charge = asyncHandler(async (req: Request, res: Response) => {
  const data = await fidService.chargeForPrint(req.user!.id, req.body?.label);
  res.json({ success: true, data });
});
