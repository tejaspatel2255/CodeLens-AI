import express from 'express';
import {
  getHistory,
  getAnalysisById,
  shareAnalysis,
  deleteAnalysis,
  claimGuestHistory,
} from '../controllers/historyController.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', optionalAuth, getHistory);
router.post('/claim', requireAuth, claimGuestHistory);
router.get('/detail/:id', optionalAuth, getAnalysisById);
router.post('/:id/share', optionalAuth, shareAnalysis);
// @deprecated Use GET /api/history with X-Session-Id header or Bearer token
router.get('/:sessionId', optionalAuth, getHistory);
router.delete('/:id', optionalAuth, deleteAnalysis);

export default router;
