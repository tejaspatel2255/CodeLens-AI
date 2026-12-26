import { supabase } from '../lib/supabase.js';
import { verifySessionWithDb, isValidUuidV4 } from '../middleware/auth.js';
import { logger } from '../lib/logger.js';

const DEFAULT_HISTORY_LIMIT = 20;
const MAX_HISTORY_LIMIT = 50;

function parseJsonField(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return val;
}

function getGuestHeaderSessionId(req) {
  const raw = req.headers['x-session-id'];
  return typeof raw === 'string' ? raw.trim() : '';
}

export const getHistory = async (req, res) => {
  const sessionId = req.params.sessionId || req.user?.id || getGuestHeaderSessionId(req);

  if (!isValidUuidV4(sessionId)) {
    return res.status(400).json({ error: 'Valid session ID (UUID v4) is required.' });
  }

  let limit = DEFAULT_HISTORY_LIMIT;
  if (req.query.limit !== undefined) {
    const parsedLimit = parseInt(String(req.query.limit), 10);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
      return res.status(400).json({ error: 'Limit must be a positive integer.' });
    }
    limit = Math.min(parsedLimit, MAX_HISTORY_LIMIT);
  }

  let cursor = null;
  if (req.query.cursor !== undefined && String(req.query.cursor).trim() !== '') {
    const rawCursor = String(req.query.cursor).trim();
    const parsedDate = new Date(rawCursor);
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: 'Invalid pagination cursor.' });
    }
    cursor = parsedDate.toISOString();
  }

  try {
    // 1. Check if this sessionId belongs to a registered user
    const { data: userRecord, error: userErr } = await supabase
      .from('codelens_users')
      .select('id')
      .eq('id', sessionId)
      .maybeSingle();

    if (userErr) throw userErr;

    if (userRecord) {
      let decoded = req.user;
      if (!decoded) {
        try {
          decoded = await verifySessionWithDb(req.headers.authorization);
        } catch (err) {
          return res.status(err.statusCode || 401).json({
            error: err.message || 'Access Denied: Authentication session token required.',
          });
        }
      }
      if (decoded.id !== sessionId) {
        return res.status(403).json({ error: 'Access Denied: You are not authorized to view this trace history.' });
      }
    }

    // 2. Fetch lightweight paginated history rows
    let query = supabase
      .from('code_analyses')
      .select('id, language, summary, created_at, is_public')
      .eq('user_session', sessionId)
      .order('created_at', { ascending: false })
      .limit(limit + 1);

    if (cursor) {
      query = query.lt('created_at', cursor);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];
    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const items = sliced.map((row) => ({
      id: row.id,
      language: row.language || 'Plain Text',
      summary: row.summary || '',
      created_at: row.created_at,
      is_public: Boolean(row.is_public),
    }));

    const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].created_at : null;

    return res.status(200).json({ items, nextCursor, hasMore });
  } catch (error) {
    (req.log || logger).error({ err: error?.message }, 'History Controller Error');
    return res.status(500).json({ error: 'An error occurred while fetching analysis history.' });
  }
};

export const getAnalysisById = async (req, res) => {
  const { id } = req.params;

  if (!isValidUuidV4(id)) {
    return res.status(400).json({ error: 'Valid analysis ID (UUID v4) is required.' });
  }

  try {
    const { data, error } = await supabase
      .from('code_analyses')
      .select(
        'id, user_session, language, summary, steps, bugs, optimizations, concepts, flow, complexity, test_cases, audit_scorecard, original_code, is_public, created_at'
      )
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return res.status(404).json({ error: 'Analysis not found' });
    }

    // Determine whether requester is the verified owner (JWT or matching non-user X-Session-Id)
    let isOwner = false;
    if (req.user?.id && req.user.id === data.user_session) {
      isOwner = true;
    } else {
      const guestSessionId = getGuestHeaderSessionId(req);
      if (isValidUuidV4(guestSessionId) && guestSessionId === data.user_session) {
        const { data: registeredOwner } = await supabase
          .from('codelens_users')
          .select('id')
          .eq('id', data.user_session)
          .maybeSingle();
        if (!registeredOwner) {
          isOwner = true;
        }
      }
    }

    // Private rows for non-owners return identical 404 to prevent ID probing
    if (!data.is_public && !isOwner) {
      return res.status(404).json({ error: 'Analysis not found' });
    }

    if (!data.is_public) {
      res.setHeader('Cache-Control', 'no-store');
    }

    const payload = {
      id: data.id,
      language: data.language || 'Plain Text',
      summary: data.summary || '',
      steps: parseJsonField(data.steps, []),
      bugs: parseJsonField(data.bugs, []),
      optimizations: parseJsonField(data.optimizations, []),
      concepts: parseJsonField(data.concepts, []),
      flow: data.flow || '',
      complexity: parseJsonField(data.complexity, null),
      testCases: parseJsonField(data.test_cases, []),
      auditScorecard: parseJsonField(data.audit_scorecard, null),
      original_code: data.original_code || '',
      created_at: data.created_at,
    };

    if (isOwner) {
      payload.isPublic = Boolean(data.is_public);
    }

    return res.status(200).json(payload);
  } catch (error) {
    (req.log || logger).error({ err: error?.message }, 'Fetch Analysis by ID Error');
    return res.status(500).json({ error: 'An error occurred while fetching the analysis.' });
  }
};

export const shareAnalysis = async (req, res) => {
  const { id } = req.params;
  const { isPublic } = req.body || {};

  if (!isValidUuidV4(id)) {
    return res.status(400).json({ error: 'Valid analysis ID (UUID v4) is required.' });
  }

  if (typeof isPublic !== 'boolean') {
    return res.status(400).json({ error: 'isPublic boolean flag is required.' });
  }

  try {
    const { data: analysis, error: fetchErr } = await supabase
      .from('code_analyses')
      .select('id, user_session')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!analysis) {
      return res.status(404).json({ error: 'Analysis not found' });
    }

    const ownerSession = analysis.user_session;
    const { data: userRecord, error: userErr } = await supabase
      .from('codelens_users')
      .select('id')
      .eq('id', ownerSession)
      .maybeSingle();

    if (userErr) throw userErr;

    if (userRecord) {
      let decoded = req.user;
      if (!decoded) {
        try {
          decoded = await verifySessionWithDb(req.headers.authorization);
        } catch (err) {
          return res.status(err.statusCode || 401).json({
            error: err.message || 'Authentication required to manage sharing.',
          });
        }
      }
      if (decoded.id !== ownerSession) {
        return res.status(403).json({ error: 'Access Denied: You do not own this analysis.' });
      }
    } else {
      const guestSessionId = getGuestHeaderSessionId(req);
      if (!isValidUuidV4(guestSessionId) || guestSessionId !== ownerSession) {
        return res.status(403).json({ error: 'Access Denied: Session does not match analysis owner.' });
      }
    }

    const { error: updateErr } = await supabase
      .from('code_analyses')
      .update({ is_public: isPublic })
      .eq('id', id);

    if (updateErr) throw updateErr;

    return res.status(200).json({
      isPublic,
      shareUrl: `/analyze?id=${id}`,
    });
  } catch (error) {
    (req.log || logger).error({ err: error?.message }, 'Share Analysis Error');
    return res.status(500).json({ error: 'Unable to update sharing settings.' });
  }
};

export const deleteAnalysis = async (req, res) => {
  const { id } = req.params;
  const reqSessionId = getGuestHeaderSessionId(req) || req.body?.sessionId || req.query?.sessionId;

  if (!id) {
    return res.status(400).json({ error: 'Analysis ID is required' });
  }

  if (reqSessionId && !isValidUuidV4(reqSessionId)) {
    return res.status(400).json({ error: 'Valid session ID (UUID v4) is required.' });
  }

  try {
    if (id.startsWith('mock-')) {
      return res.status(200).json({ success: true, message: 'Sample template dismissed locally.' });
    }

    if (!isValidUuidV4(id)) {
      return res.status(400).json({ error: 'Valid analysis ID (UUID v4) is required.' });
    }

    const { data: analysis, error: fetchErr } = await supabase
      .from('code_analyses')
      .select('user_session')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!analysis) {
      return res.status(404).json({ error: 'Analysis log not found.' });
    }

    const sessionId = analysis.user_session;

    const { data: userRecord, error: userErr } = await supabase
      .from('codelens_users')
      .select('id')
      .eq('id', sessionId)
      .maybeSingle();

    if (userErr) throw userErr;

    if (userRecord) {
      let decoded = req.user;
      if (!decoded) {
        try {
          decoded = await verifySessionWithDb(req.headers.authorization);
        } catch (err) {
          return res.status(err.statusCode || 401).json({
            error: err.message || 'Access Denied: Authentication session token required to delete logs.',
          });
        }
      }
      if (decoded.id !== sessionId) {
        return res.status(403).json({ error: 'Access Denied: You are not authorized to delete this trace history.' });
      }
    } else {
      if (!reqSessionId || reqSessionId !== sessionId) {
        return res.status(403).json({ error: 'Access Denied: Session ID does not match analysis owner.' });
      }
    }

    const { error: deleteErr } = await supabase
      .from('code_analyses')
      .delete()
      .eq('id', id);

    if (deleteErr) throw deleteErr;

    return res.status(200).json({ message: 'Analysis history log deleted successfully!' });
  } catch (error) {
    (req.log || logger).error({ err: error?.message }, 'Delete Analysis Error');
    return res.status(500).json({ error: 'An error occurred while deleting the analysis.' });
  }
};

export const claimGuestHistory = async (req, res) => {
  const { guestSessionId } = req.body || {};

  if (!isValidUuidV4(guestSessionId)) {
    return res.status(400).json({ error: 'Valid guestSessionId (UUID v4) is required.' });
  }

  if (guestSessionId === req.user.id) {
    return res.status(200).json({ claimed: 0 });
  }

  try {
    // Ensure guestSessionId does not belong to another registered user
    const { data: registeredUser, error: userErr } = await supabase
      .from('codelens_users')
      .select('id')
      .eq('id', guestSessionId)
      .maybeSingle();

    if (userErr) throw userErr;

    if (registeredUser) {
      return res.status(403).json({ error: 'Cannot claim history belonging to another registered account.' });
    }

    const { data: updated, error: updateErr } = await supabase
      .from('code_analyses')
      .update({ user_session: req.user.id })
      .eq('user_session', guestSessionId)
      .select('id');

    if (updateErr) throw updateErr;

    return res.status(200).json({ claimed: Array.isArray(updated) ? updated.length : 0 });
  } catch (error) {
    (req.log || logger).error({ err: error?.message }, 'Claim Guest History Error');
    return res.status(500).json({ error: 'Unable to migrate guest history.' });
  }
};
