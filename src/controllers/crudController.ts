import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../utils/AppError';
import { APPLICATION_STATUSES, ApplicationStatus } from '../constants/status';
import type { CrudService } from '../services/crudFactory';
import { getServiceSettings, getServiceCharge } from '../services/settings.service';
import { notify, notifyAdmins } from '../services/notification.service';
import * as walletService from '../services/wallet.service';

/** Produces thin Express handlers bound to a CRUD service. */
export function makeCrudController(service: CrudService, serviceType?: string) {
  // Admins and super admins have full visibility; operators are scoped to their own records.
  const isPrivileged = (role: string) => role === 'admin' || role === 'super_admin';

  const create = asyncHandler(async (req: Request, res: Response) => {
    // Operators may only create application types an admin has enabled, and are charged the admin-set fee.
    if (serviceType && !isPrivileged(req.user!.role)) {
      const { enabledServices } = await getServiceSettings();
      if (!enabledServices[serviceType]) {
        throw AppError.forbidden('This service is not currently available for new applications.', 'SERVICE_DISABLED');
      }
      // Deduct the admin-configured charge from the operator's wallet (throws 402 if balance is too low).
      const charge = await getServiceCharge(serviceType);
      if (charge > 0) {
        const labels: Record<string, string> = { crop: 'Crop insurance', vehicle: 'Vehicle insurance', trailer: 'Usha tailoring certificate', loan: 'Loan' };
        await walletService.debit(req.user!.id, charge, {
          reason: `${labels[serviceType] ?? serviceType} application fee`,
          reference: serviceType,
          idempotencyKey: `appfee:${serviceType}:${req.user!.id}:${Date.now()}:${Math.random().toString(36).slice(2)}`,
        });
      }
    }
    const doc = await service.create(req.body, req.user!.id);
    if (serviceType) {
      const labels: Record<string, string> = { crop: 'Crop insurance', vehicle: 'Vehicle insurance', trailer: 'Usha tailoring certificate', loan: 'Loan' };
      const label = labels[serviceType] ?? serviceType;
      // When an operator submits, confirm to them and alert admins so they can review the documents/details.
      if (!isPrivileged(req.user!.role)) {
        await notify({ userId: req.user!.id, type: 'application_created', title: 'Application received', message: `Your ${label} application has been submitted and is awaiting review.` });
        await notifyAdmins({ type: 'application_new', title: 'New application', message: `${req.user!.name} submitted a new ${label} application to review.` });
      }
    }
    res.status(201).json({ success: true, data: doc });
  });

  const list = asyncHandler(async (req: Request, res: Response) => {
    const { search, status, page, limit } = req.query as unknown as {
      search?: string;
      status?: string;
      page: number;
      limit: number;
    };
    // Operators only see their own applications; admins/super admins see everything.
    const restrictToUserId = isPrivileged(req.user!.role) ? undefined : req.user!.id;
    const result = await service.list({ search, status, page, limit, restrictToUserId });
    res.json({ success: true, data: result });
  });

  const getOne = asyncHandler(async (req: Request, res: Response) => {
    const restrictToUserId = isPrivileged(req.user!.role) ? undefined : req.user!.id;
    res.json({ success: true, data: await service.getOne(req.params.id, restrictToUserId) });
  });

  const update = asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, data: await service.update(req.params.id, req.body, req.user!.id) });
  });

  const updateStatus = asyncHandler(async (req: Request, res: Response) => {
    const { status, remarks } = req.body as { status?: string; remarks?: string };
    if (!status || !APPLICATION_STATUSES.includes(status as ApplicationStatus)) {
      throw AppError.badRequest('Please provide a valid status.', 'INVALID_STATUS', [
        { field: 'status', message: 'Select a valid status.' },
      ]);
    }
    const doc = await service.updateStatus(req.params.id, status as ApplicationStatus, remarks, req.user!.id);
    if (serviceType) {
      const labels: Record<string, string> = { crop: 'Crop insurance', vehicle: 'Vehicle insurance', trailer: 'Usha tailoring certificate', loan: 'Loan' };
      const createdBy = (doc as { createdBy?: { toString(): string } }).createdBy?.toString?.();
      if (createdBy && createdBy !== req.user!.id) {
        await notify({
          userId: createdBy,
          type: 'application_status',
          title: 'Application updated',
          message: `Your ${labels[serviceType] ?? serviceType} application is now "${status.replace('_', ' ')}".`,
        });
      }
    }
    res.json({ success: true, data: doc });
  });

  return { create, list, getOne, update, updateStatus };
}
