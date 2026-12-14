import { useState, useRef } from 'react';
import { apiFetch } from '../lib/api';

export const useGenerate = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const generate = async (question, language) => {
    if (!question || !question.trim()) {
      setError('Please provide a question or constraints for code generation.');
      return null;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      return await apiFetch('/api/generate', {
        method: 'POST',
        body: { question, language },
        timeoutMs: 65000,
        signal: controller.signal,
      });
    } catch (err) {
      let msg = err.message || 'Failed to generate code. Please check your server connection.';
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
    generate,
    setError,
  };
};
