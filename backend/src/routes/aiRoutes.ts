import { Router } from 'express';
import { z } from 'zod';
import { detectIssue, getModels } from '../controllers/aiController';
import { authenticate } from '../middleware/auth';
import { upload, validateImageContent } from '../middleware/upload';
import rateLimit from 'express-rate-limit';
import { sharedRateLimitStore } from '../middleware/rateLimiter';
import { AuthRequest } from '../middleware/auth';
import { reverseGeocode } from '../services/geocodingService';
import { ApiResponse } from '../utils/apiResponse';

const router = Router();

router.use(authenticate);
router.get('/models', getModels);
router.get('/reverse-geocode', async (req, res, next) => {
  try {
    const q = z.object({
      lat: z.coerce.number().finite().min(-90).max(90),
      lng: z.coerce.number().finite().min(-180).max(180),
    }).parse(req.query);
    res.json(new ApiResponse('Reverse geocode result', await reverseGeocode(q.lat, q.lng)));
  } catch (error) { next(error); }
});
const detectionLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20,
  standardHeaders: true, legacyHeaders: false, store: sharedRateLimitStore('ai-detection'),
  keyGenerator: req => String((req as AuthRequest).user!._id),
  message: { success: false, message: 'Too many image analyses. Please wait before trying again.' } });
router.post('/detect', detectionLimiter, upload.single('image'), validateImageContent, detectIssue);

export default router;
