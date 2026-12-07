import { Router } from 'express';
import * as c from '../controllers/applicationType.controller';
import * as sub from '../controllers/customApplication.controller';
import { validate } from '../middleware/validate';
import { authenticate } from '../middleware/auth';
import { authorize } from '../middleware/authorize';
import { createTypeSchema, updateTypeSchema, submitSchema } from '../validators/applicationType.validator';

const router = Router();
router.use(authenticate);

// Reading the catalogue: operators see enabled types, admins see all.
router.get('/', authorize('admin', 'operator'), c.list);
router.get('/:id', authorize('admin', 'operator'), c.getOne);

// Managing types: admins / super admins only.
router.post('/', authorize('super_admin', 'admin'), validate(createTypeSchema), c.create);
router.patch('/:id', authorize('super_admin', 'admin'), validate(updateTypeSchema), c.update);
router.delete('/:id', authorize('super_admin', 'admin'), c.remove);

// Submitting an application of a given type (operators + admins).
router.post('/:typeId/submissions', authorize('admin', 'operator'), validate(submitSchema), sub.submit);

export default router;
