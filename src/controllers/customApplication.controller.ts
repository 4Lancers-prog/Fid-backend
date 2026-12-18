import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import * as appService from '../services/customApplication.service';

const actor = (req: Request) => ({ id: req.user!.id, name: req.user!.name, role: req.user!.role });
// Operators only see their own submissions; admins/super admins see all.
const ownerScope = (req: Request): string | undefined =>
  req.user!.role === 'admin' || req.user!.role === 'super_admin' ? undefined : req.user!.id;

export const submit = asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json({ success: true, data: await appService.submit(req.params.typeId, req.body, actor(req)) });
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const { typeSlug, status, page, limit } = req.query as unknown as { typeSlug?: string; status?: string; page: number; limit: number };
  res.json({ success: true, data: await appService.list({ typeSlug, status, page, limit, restrictToUserId: ownerScope(req) }) });
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await appService.getOne(req.params.id, ownerScope(req)) });
});

export const updateStatus = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await appService.updateStatus(req.params.id, req.body.status, req.body.remarks, actor(req), req.body.certificate) });
});
