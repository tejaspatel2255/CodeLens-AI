import { useState } from 'react';
import { useApp } from '../context/AppContext';

export const useAnalyze = () => {
  const { sessionId, setCurrentAnalysis, fetchHistory } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const analyze = async (code, language) => {
    if (!code || !code.trim()) {
      setError('Please provide code to analyze.');
      return null;
    }

    setLoading(true);
    setError(null);

    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
      const token = localStorage.getItem('codelens_auth_token');
      const headers = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(`${apiUrl}/api/analyze`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ code, sessionId, language }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        let msg = errorData.error || 'An unexpected server error occurred.';
        if (errorData.code === 'RATE_LIMITED' && errorData.retryAfter) {
          msg = `${msg} (Retry in ~${errorData.retryAfter}s)`;
        }
        throw new Error(msg);
      }

      const data = await response.json();
      
      // Inject original_code and normalize persistence/ownership flags
      const enrichedData = {
        original_code: code,
        saved: data.saved !== false && Boolean(data.id),
        isPublic: false,
        ...data,
      };

      setCurrentAnalysis(enrichedData);

      // Refresh the session history only when persisted
      if (sessionId && enrichedData.saved) {
        fetchHistory(sessionId);
      }
      
      return enrichedData;
    } catch (err) {
      console.error('UseAnalyze Hook Error:', err);
      setError(err.message || 'Failed to analyze code. Please check your server connection.');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return {
    loading,
    error,
    analyze,
    setError
  };
};
