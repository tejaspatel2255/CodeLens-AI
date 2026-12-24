import React, { createContext, useState, useEffect, useContext, useRef, useCallback } from 'react';
import { SAMPLE_ANALYSES } from '../lib/sampleAnalyses';
import { apiFetch, getApiBaseUrl, setUnauthorizedHandler } from '../lib/api';
import { safeStorage } from '../lib/safeStorage';
import ConfirmDialog from '../components/ConfirmDialog';
import ToastRegion from '../components/ToastRegion';

const AppContext = createContext();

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

export const AppProvider = ({ children }) => {
  const [sessionId, setSessionId] = useState('');
  const [user, setUser] = useState(null);
  const [currentAnalysis, setCurrentAnalysis] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyCursor, setHistoryCursor] = useState(null);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyError, setHistoryError] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Global accessible toast notifications
  const [toasts, setToasts] = useState([]);
  const notify = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Global accessible ConfirmDialog
  const [confirmState, setConfirmState] = useState({ open: false });
  const confirmResolverRef = useRef(null);

  const confirmAction = useCallback((options) => {
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmState({ open: true, ...options });
    });
  }, []);

  const handleConfirmResult = (result) => {
    setConfirmState({ open: false });
    confirmResolverRef.current?.(result);
    confirmResolverRef.current = null;
  };

  const getApiUrl = () => getApiBaseUrl();

  const buildSessionHeaders = useCallback(
    (overrideSessionId) => {
      const headers = {};
      const activeGuest = overrideSessionId || safeStorage.get('codelens_session') || sessionId;
      if (activeGuest) {
        headers['X-Session-Id'] = activeGuest;
      }
      return headers;
    },
    [sessionId]
  );

  const resetToGuestSession = useCallback(() => {
    safeStorage.remove('codelens_auth_token');
    setUser(null);
    let localGuest = safeStorage.get('codelens_session');
    if (!localGuest) {
      localGuest = crypto.randomUUID();
      safeStorage.set('codelens_session', localGuest);
    }
    setSessionId(localGuest);
  }, []);

  // Wire global 401 handler
  useEffect(() => {
    setUnauthorizedHandler(() => {
      resetToGuestSession();
      notify('Session expired. Please sign in again.', 'error');
    });
    return () => setUnauthorizedHandler(null);
  }, [resetToGuestSession, notify]);

  // Initialize Session ID and verify active JWT token
  useEffect(() => {
    let guestSession = safeStorage.get('codelens_session');
    if (!guestSession) {
      guestSession = crypto.randomUUID();
      safeStorage.set('codelens_session', guestSession);
    }
    setSessionId(guestSession);

    const token = safeStorage.get('codelens_auth_token');
    if (token) {
      apiFetch('/api/auth/me', { timeoutMs: 12000, skipUnauthorizedHandler: true })
        .then((data) => {
          if (data?.user) {
            setUser(data.user);
            setSessionId(data.user.id);
          }
        })
        .catch(() => {
          safeStorage.remove('codelens_auth_token');
        });
    }
  }, []);

  // Fetch Paginated History from API
  const fetchHistory = useCallback(
    async (customSessionId, { cursor = null, append = false } = {}) => {
      const activeSession = customSessionId || sessionId;
      if (!activeSession) return;

      if (append) {
        setHistoryLoadingMore(true);
      } else {
        setHistoryLoading(true);
      }
      setHistoryError(null);

      try {
        const params = new URLSearchParams({ limit: '20' });
        if (cursor) {
          params.set('cursor', cursor);
        }

        const data = await apiFetch(`/api/history/${activeSession}?${params.toString()}`, {
          headers: buildSessionHeaders(activeSession),
          timeoutMs: 15000,
        });

        const items = Array.isArray(data) ? data : data.items || [];
        setHistory((prev) => (append ? [...prev, ...items] : items));
        setHistoryCursor(data.nextCursor || null);
        setHistoryHasMore(Boolean(data.hasMore));
      } catch (err) {
        console.error('Fetch History Error:', err);
        setHistoryError(err.message || 'Unable to load history.');
      } finally {
        setHistoryLoading(false);
        setHistoryLoadingMore(false);
      }
    },
    [sessionId, buildSessionHeaders]
  );

  const loadMoreHistory = async () => {
    if (!historyHasMore || !historyCursor || historyLoadingMore) return;
    await fetchHistory(sessionId, { cursor: historyCursor, append: true });
  };

  const deleteHistoryItem = async (analysisId) => {
    await apiFetch(`/api/history/${analysisId}`, {
      method: 'DELETE',
      headers: buildSessionHeaders(),
      timeoutMs: 15000,
    });

    setHistory((prev) => prev.filter((item) => item.id !== analysisId));
    setCurrentAnalysis((prev) => (prev && prev.id === analysisId ? null : prev));
    return true;
  };

  const fetchAnalysisById = useCallback(
    async (analysisId) => {
      const sample = SAMPLE_ANALYSES.find((s) => s.id === analysisId);
      if (sample) return sample;

      try {
        const data = await apiFetch(`/api/history/detail/${analysisId}`, {
          headers: buildSessionHeaders(),
          timeoutMs: 15000,
        });

        return {
          id: data.id,
          language: data.language,
          summary: data.summary,
          steps: parseJsonField(data.steps, []),
          bugs: parseJsonField(data.bugs, []),
          optimizations: parseJsonField(data.optimizations, []),
          concepts: parseJsonField(data.concepts, []),
          flow: data.flow || '',
          complexity: parseJsonField(data.complexity, null),
          testCases: parseJsonField(data.testCases ?? data.test_cases, []),
          auditScorecard: parseJsonField(data.auditScorecard ?? data.audit_scorecard, null),
          original_code: data.original_code,
          created_at: data.created_at,
          isPublic: data.isPublic,
          saved: true,
        };
      } catch (err) {
        if (err.status === 404) {
          const notFound = new Error('This analysis was not found or is private.');
          notFound.statusCode = 404;
          throw notFound;
        }
        throw err;
      }
    },
    [buildSessionHeaders]
  );

  const shareAnalysis = async (analysisId, isPublic) => {
    const data = await apiFetch(`/api/history/${analysisId}/share`, {
      method: 'POST',
      headers: buildSessionHeaders(),
      body: { isPublic },
      timeoutMs: 15000,
    });

    setHistory((prev) =>
      prev.map((item) => (item.id === analysisId ? { ...item, is_public: data.isPublic } : item))
    );
    setCurrentAnalysis((prev) =>
      prev && prev.id === analysisId ? { ...prev, isPublic: data.isPublic } : prev
    );

    return data;
  };

  const claimGuestHistory = async (token, userId) => {
    const guestSessionId = safeStorage.get('codelens_session');
    if (!guestSessionId || guestSessionId === userId) return;

    try {
      await apiFetch('/api/history/claim', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: { guestSessionId },
        includeAuth: false,
        skipUnauthorizedHandler: true,
        timeoutMs: 12000,
      });
      safeStorage.remove('codelens_session');
    } catch {
      // Non-fatal
    }
  };

  const authenticateUser = async (token, userData) => {
    safeStorage.set('codelens_auth_token', token);
    await claimGuestHistory(token, userData.id);
    setUser(userData);
    setSessionId(userData.id);
  };

  const logout = async (everywhere = false) => {
    const token = safeStorage.get('codelens_auth_token');
    if (everywhere && token) {
      try {
        await apiFetch('/api/auth/logout-all', {
          method: 'POST',
          skipUnauthorizedHandler: true,
          timeoutMs: 10000,
        });
      } catch {
        // Non-fatal
      }
    }
    resetToGuestSession();
  };

  const deleteAccount = async (password) => {
    if (!safeStorage.get('codelens_auth_token')) {
      throw new Error('Authentication required.');
    }

    await apiFetch('/api/auth/account', {
      method: 'DELETE',
      body: { password },
      skipUnauthorizedHandler: true,
      timeoutMs: 15000,
    });

    safeStorage.remove('codelens_auth_token');
    setUser(null);
    setCurrentAnalysis(null);
    setHistory([]);
    const newGuest = crypto.randomUUID();
    safeStorage.set('codelens_session', newGuest);
    setSessionId(newGuest);
    return true;
  };

  useEffect(() => {
    if (sessionId) {
      fetchHistory(sessionId);
    }
  }, [sessionId, fetchHistory]);

  return (
    <AppContext.Provider
      value={{
        sessionId,
        user,
        logout,
        deleteAccount,
        authenticateUser,
        currentAnalysis,
        setCurrentAnalysis,
        history,
        setHistory,
        historyHasMore,
        historyLoading,
        historyLoadingMore,
        historyError,
        fetchHistory,
        loadMoreHistory,
        fetchAnalysisById,
        shareAnalysis,
        deleteHistoryItem,
        sidebarOpen,
        setSidebarOpen,
        getApiUrl,
        notify,
        confirmAction,
      }}
    >
      {children}
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        cancelLabel={confirmState.cancelLabel}
        destructive={confirmState.destructive}
        onConfirm={() => handleConfirmResult(true)}
        onCancel={() => handleConfirmResult(false)}
      />
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
