import express from 'express';
import { analyzeCode, askAssistant } from '../controllers/analyzeController.js';
import { optionalAuth } from '../middleware/auth.js';
import { aiLimiter, userAiLimiter } from '../middleware/rateLimiters.js';

const router = express.Router();

router.post('/', optionalAuth, aiLimiter, userAiLimiter, analyzeCode);
router.post('/ask', optionalAuth, aiLimiter, userAiLimiter, askAssistant);

export default router;


