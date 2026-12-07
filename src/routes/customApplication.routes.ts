import { Router } from 'express';
import * as c from '../controllers/customApplication.controller';
import { validate } from '../middleware/validate';
import { authenticate } from '../middleware/auth';
import { authorize } from '../middleware/authorize';
import { submissionStatusSchema, submissionListQuerySchema } from '../validators/applicationType.validator';

const router = Router();
router.use(authenticate);

// Operators see only their own submissions; admins see all.
router.get('/', authorize('admin', 'operator'), validate(submissionListQuerySchema, 'query'), c.list);
router.get('/:id', authorize('admin', 'operator'), c.getOne);

// Reviewing / updating status: admins only.
router.patch('/:id/status', authorize('super_admin', 'admin'), validate(submissionStatusSchema), c.updateStatus);

export default router;
