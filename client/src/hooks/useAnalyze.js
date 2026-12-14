import { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';

export const useAnalyze = () => {
  const { sessionId, setCurrentAnalysis, fetchHistory } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const analyze = async (code, language) => {
    if (!code || !code.trim()) {
      setError('Please provide code to analyze.');
      return null;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const data = await apiFetch('/api/analyze', {
        method: 'POST',
        body: { code, sessionId, language },
        timeoutMs: 50000,
        signal: controller.signal,
      });

      const enrichedData = {
        original_code: code,
        saved: data.saved !== false && Boolean(data.id),
        isPublic: false,
        ...data,
      };

      setCurrentAnalysis(enrichedData);

      if (sessionId && enrichedData.saved) {
        fetchHistory(sessionId);
      }

      return enrichedData;
    } catch (err) {
      let msg = err.message || 'Failed to analyze code. Please check your server connection.';
      if (err.code === 'RATE_LIMITED' && err.retryAfter) {
        msg = `${msg} (Retry in ~${err.retryAfter}s)`;
      }
      setError(msg);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return {
    loading,
    error,
    analyze,
    setError,
  };
};
