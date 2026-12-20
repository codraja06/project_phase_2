import { Router } from 'express';
import {
  createComplaint,
  getMyComplaints,
  getComplaintById,
  submitFeedback,
  requestReopen,
} from '../controllers/complaintController';
import { authenticate } from '../middleware/auth';
import { authorizeRoles } from '../middleware/rbac';
import { upload, validateImageContent } from '../middleware/upload';

import { updateComplaintStatus } from '../controllers/authorityController';

const router = Router();

router.use(authenticate);

router.post('/', authorizeRoles('citizen', 'authority'), createComplaint);
router.get('/my', authorizeRoles('citizen', 'authority'), getMyComplaints);
router.get('/:id', getComplaintById);
router.post('/:id/feedback', authorizeRoles('citizen'), upload.single('image'), (req, res, next) => req.file ? validateImageContent(req, res, next) : next(), submitFeedback);
router.post('/:id/reopen-request', authorizeRoles('citizen'), requestReopen);
router.patch('/:id/status', authorizeRoles('authority'), updateComplaintStatus);

export default router;
