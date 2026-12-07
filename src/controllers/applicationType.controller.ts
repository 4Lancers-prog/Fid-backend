import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import * as typeService from '../services/applicationType.service';

const actor = (req: Request) => ({ id: req.user!.id, name: req.user!.name });
const isPrivileged = (req: Request) => req.user!.role === 'admin' || req.user!.role === 'super_admin';

// Operators see only enabled types; admins see all.
export const list = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await typeService.listTypes(!isPrivileged(req)) });
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await typeService.getType(req.params.id) });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json({ success: true, data: await typeService.createType(req.body, actor(req)) });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await typeService.updateType(req.params.id, req.body, actor(req)) });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await typeService.deleteType(req.params.id, actor(req)) });
});
