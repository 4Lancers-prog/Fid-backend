import { Router } from 'express';
import * as fidController from '../controllers/fid.controller';
import { validate } from '../middleware/validate';
import { authenticate } from '../middleware/auth';
import { authorize } from '../middleware/authorize';
import { createFidSchema, listFidSchema } from '../validators/fid.validator';

const router = Router();
router.use(authenticate);

router.get('/fee', fidController.fee);
router.post('/charge', authorize('admin', 'operator'), fidController.charge); // quick-print: debit fee, save nothing
router.post('/', authorize('admin', 'operator'), validate(createFidSchema), fidController.generate);
router.get('/', authorize('admin', 'operator'), validate(listFidSchema, 'query'), fidController.list);
router.get('/:id', authorize('admin', 'operator'), fidController.getOne);

export default router;
