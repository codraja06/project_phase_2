import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorizeRoles } from '../middleware/rbac';
import { getConversation, sendChatMessage, clearConversation, submitChatFeedback } from '../controllers/chatController';
import { sharedRateLimitStore } from '../middleware/rateLimiter';

const router = Router();
router.use(authenticate, authorizeRoles('citizen'));
router.get('/conversation', getConversation);
router.delete('/conversation', clearConversation);
router.post('/feedback', submitChatFeedback);
router.post('/messages', rateLimit({ windowMs: 60000, max: 12, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => String((req as AuthRequest).user?._id || req.ip),
  store: sharedRateLimitStore('chat'),
  message: { success: false, message: 'Please wait a moment before sending another message.' } }), sendChatMessage);
export default router;
