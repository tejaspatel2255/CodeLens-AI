import React, { createContext, useState, useEffect, useContext } from 'react';
import { SAMPLE_ANALYSES } from '../lib/sampleAnalyses';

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

  const getApiUrl = () => import.meta.env.VITE_API_URL || 'http://localhost:5000';

  const buildSessionHeaders = (overrideSessionId) => {
    const headers = {};
    const token = localStorage.getItem('codelens_auth_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const activeGuest = overrideSessionId || localStorage.getItem('codelens_session') || sessionId;
    if (activeGuest) {
      headers['X-Session-Id'] = activeGuest;
    }
    return headers;
  };

  // Initialize Session ID and Custom JWT Auth Listening
  useEffect(() => {
    let guestSession = localStorage.getItem('codelens_session');
    if (!guestSession) {
      guestSession = crypto.randomUUID();
      localStorage.setItem('codelens_session', guestSession);
    }
    setSessionId(guestSession);

    const token = localStorage.getItem('codelens_auth_token');
    if (token) {
      fetch(`${getApiUrl()}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })
        .then((res) => {
          if (!res.ok) throw new Error('Session expired or invalid');
          return res.json();
        })
        .then((data) => {
          if (data.user) {
            setUser(data.user);
            setSessionId(data.user.id);
          }
        })
        .catch((err) => {
          console.warn('Auth Auto-login Check failed:', err.message);
          localStorage.removeItem('codelens_auth_token');
        });
    }
  }, []);

  // Fetch Paginated History from API
  const fetchHistory = async (customSessionId, { cursor = null, append = false } = {}) => {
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

      const response = await fetch(`${getApiUrl()}/api/history/${activeSession}?${params.toString()}`, {
        headers: buildSessionHeaders(activeSession),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to retrieve history logs');
      }

      const data = await response.json();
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
  };

  const loadMoreHistory = async () => {
    if (!historyHasMore || !historyCursor || historyLoadingMore) return;
    await fetchHistory(sessionId, { cursor: historyCursor, append: true });
  };

  // Delete History Item
  const deleteHistoryItem = async (analysisId) => {
    try {
      const response = await fetch(`${getApiUrl()}/api/history/${analysisId}`, {
        method: 'DELETE',
        headers: buildSessionHeaders(),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to delete history item');
      }

      setHistory((prev) => prev.filter((item) => item.id !== analysisId));
      setCurrentAnalysis((prev) => (prev && prev.id === analysisId ? null : prev));
      return true;
    } catch (err) {
      console.error('Delete History Item Error:', err);
      throw err;
    }
  };

  // Fetch full analysis by DB row ID (or local sample)
  const fetchAnalysisById = async (analysisId) => {
    const sample = SAMPLE_ANALYSES.find((s) => s.id === analysisId);
    if (sample) {
      return sample;
    }

    try {
      const response = await fetch(`${getApiUrl()}/api/history/detail/${analysisId}`, {
        headers: buildSessionHeaders(),
      });

      if (response.status === 404) {
        const err = new Error('This analysis was not found or is private.');
        err.statusCode = 404;
        throw err;
      }

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load analysis.');
      }

      const data = await response.json();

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
      console.error('Fetch Analysis Detail Error:', err);
      throw err;
    }
  };

  // Share or Unshare an owned analysis
  const shareAnalysis = async (analysisId, isPublic) => {
    const response = await fetch(`${getApiUrl()}/api/history/${analysisId}/share`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildSessionHeaders(),
      },
      body: JSON.stringify({ isPublic }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Failed to update sharing status.');
    }

    setHistory((prev) =>
      prev.map((item) => (item.id === analysisId ? { ...item, is_public: data.isPublic } : item))
    );
    setCurrentAnalysis((prev) =>
      prev && prev.id === analysisId ? { ...prev, isPublic: data.isPublic } : prev
    );

    return data;
  };

  // Claim guest analyses into newly authenticated account
  const claimGuestHistory = async (token, userId) => {
    const guestSessionId = localStorage.getItem('codelens_session');
    if (!guestSessionId || guestSessionId === userId) return;

    try {
      const res = await fetch(`${getApiUrl()}/api/history/claim`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ guestSessionId }),
      });
      if (res.ok) {
        localStorage.removeItem('codelens_session');
      }
    } catch (err) {
      console.warn('Guest history claim skipped:', err?.message);
    }
  };

  // Set active user session and migrate guest rows if any exist
  const authenticateUser = async (token, userData) => {
    localStorage.setItem('codelens_auth_token', token);
    await claimGuestHistory(token, userData.id);
    setUser(userData);
    setSessionId(userData.id);
  };

  // Sign out user cleanly (optionally revoking all sessions via server token_version bump)
  const logout = async (everywhere = false) => {
    const token = localStorage.getItem('codelens_auth_token');
    if (everywhere && token) {
      try {
        await fetch(`${getApiUrl()}/api/auth/logout-all`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
      } catch (err) {
        console.warn('Sign out everywhere request failed:', err?.message);
      }
    }

    localStorage.removeItem('codelens_auth_token');
    setUser(null);
    let localGuest = localStorage.getItem('codelens_session');
    if (!localGuest) {
      localGuest = crypto.randomUUID();
      localStorage.setItem('codelens_session', localGuest);
    }
    setSessionId(localGuest);
  };

  // Permanently delete account and all saved data
  const deleteAccount = async (password) => {
    const token = localStorage.getItem('codelens_auth_token');
    if (!token) {
      throw new Error('Authentication required.');
    }

    const res = await fetch(`${getApiUrl()}/api/auth/account`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ password }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to delete account.');
    }

    localStorage.removeItem('codelens_auth_token');
    setUser(null);
    setCurrentAnalysis(null);
    setHistory([]);
    const newGuest = crypto.randomUUID();
    localStorage.setItem('codelens_session', newGuest);
    setSessionId(newGuest);
    return true;
  };

  // Trigger history fetch when session becomes active
  useEffect(() => {
    if (sessionId) {
      fetchHistory(sessionId);
    }
  }, [sessionId]);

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
      }}
    >
      {children}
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
