import express from 'express';
import { generateCode, convertCode } from '../controllers/generateController.js';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter, userAiLimiter } from '../middleware/rateLimiters.js';

const router = express.Router();

router.post('/', requireAuth, aiLimiter, userAiLimiter, generateCode);
router.post('/convert', requireAuth, aiLimiter, userAiLimiter, convertCode);

export default router;


