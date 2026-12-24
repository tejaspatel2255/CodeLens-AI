import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { SAMPLE_ANALYSES } from '../lib/sampleAnalyses';
import { Calendar, Filter, Terminal, ChevronRight, Inbox, RefreshCw, Share2, Lock, Loader2 } from 'lucide-react';

export default function History() {
  const {
    user,
    history,
    historyHasMore,
    historyLoading,
    historyLoadingMore,
    historyError,
    fetchHistory,
    loadMoreHistory,
    fetchAnalysisById,
    shareAnalysis,
    setCurrentAnalysis,
    sessionId,
    confirmAction,
    notify,
  } = useApp();

  const navigate = useNavigate();
  const [selectedLanguage, setSelectedLanguage] = useState('All');
  const [filteredHistory, setFilteredHistory] = useState([]);
  const [openingId, setOpeningId] = useState(null);
  const [sharingId, setSharingId] = useState(null);
  const [actionMsg, setActionMsg] = useState(null);

  useEffect(() => {
    if (sessionId) {
      fetchHistory(sessionId);
    }
  }, [sessionId, fetchHistory]);

  const uniqueLanguages = ['All', ...new Set(history.map((item) => item.language || 'Plain Text'))];

  useEffect(() => {
    if (selectedLanguage === 'All') {
      setFilteredHistory(history);
    } else {
      setFilteredHistory(history.filter((item) => (item.language || 'Plain Text') === selectedLanguage));
    }
  }, [selectedLanguage, history]);

  const handleViewAnalysis = async (item) => {
    setOpeningId(item.id);
    setActionMsg(null);
    try {
      const fullItem = item.isSample ? item : await fetchAnalysisById(item.id);
      setCurrentAnalysis(fullItem);
      navigate('/analyze');
    } catch (err) {
      setActionMsg(err.message || 'Unable to load full analysis details.');
    } finally {
      setOpeningId(null);
    }
  };

  const handleShareToggle = async (e, item) => {
    e.stopPropagation();
    const desiredPublic = !item.is_public;
    if (desiredPublic) {
      const confirmed = await confirmAction({
        title: 'Make Analysis Public?',
        message: 'Anyone with the link can view this code.',
        confirmLabel: 'Make Public & Copy Link',
      });
      if (!confirmed) return;
    }

    setSharingId(item.id);
    setActionMsg(null);
    try {
      const res = await shareAnalysis(item.id, desiredPublic);
      if (res.isPublic) {
        const shareUrl = `${window.location.origin}${res.shareUrl || `/analyze?id=${item.id}`}`;
        const copyRes = await import('../lib/clipboard').then((m) => m.safeCopy(shareUrl));
        setActionMsg(
          copyRes.ok
            ? 'Analysis made public and share link copied to clipboard!'
            : 'Analysis made public. Copy the link from the trace view.'
        );
      } else {
        setActionMsg('Analysis is now private.');
      }
    } catch (err) {
      notify?.(err.message || 'Unable to update sharing status.', 'error');
      setActionMsg(err.message || 'Unable to update sharing status.');
    } finally {
      setSharingId(null);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const SkeletonGridCard = () => (
    <div className="glass-card rounded-2xl p-6 border border-border/40 bg-surface2/30 animate-pulse space-y-4 text-left">
      <div className="flex justify-between items-center">
        <div className="h-5 w-16 bg-border/60 rounded" />
        <div className="h-4 w-20 bg-border/40 rounded" />
      </div>
      <div className="space-y-2">
        <div className="h-4.5 w-full bg-border/60 rounded" />
        <div className="h-4.5 w-5/6 bg-border/60 rounded" />
      </div>
      <div className="pt-2 border-t border-border/30 flex justify-between items-center">
        <div className="h-3 w-16 bg-border/30 rounded" />
        <div className="h-8 w-24 bg-border/50 rounded-lg" />
      </div>
    </div>
  );

  const showGuestSamples = !user && !historyLoading && history.length === 0;

  return (
    <div className="relative min-h-[calc(100vh-4rem)] w-full py-12 bg-background text-left">
      <div className="absolute h-96 w-96 rounded-full bg-accentCyan/2 blur-[120px] top-20 left-10 pointer-events-none" />
      <div className="absolute h-96 w-96 rounded-full bg-accentPurple/2 blur-[120px] bottom-10 right-10 pointer-events-none" />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10 border-b border-border/40 pb-8">
          <div>
            <h1 className="font-heading text-xl sm:text-2xl lg:text-3xl font-black uppercase tracking-wide flex items-center gap-2">
              <Terminal className="h-6 w-6 sm:h-7 sm:w-7 text-accentCyan shrink-0" /> <span>Scanned Archives</span>
            </h1>
            <p className="text-xs text-textMain/75 mt-1 font-medium">
              Browse through your past step-by-step code explainers and bug reports.
            </p>
          </div>

          {history.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold uppercase tracking-wider text-accentCyan flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-accentCyan" /> Filter:
              </span>
              <div className="relative">
                <select
                  value={selectedLanguage}
                  onChange={(e) => setSelectedLanguage(e.target.value)}
                  className="appearance-none bg-surface border border-border px-4 py-2 pr-10 rounded-xl text-xs font-semibold uppercase tracking-wider text-textMain outline-none focus:border-accentCyan/60 transition-all cursor-pointer shadow-md min-w-[140px]"
                >
                  {uniqueLanguages.map((lang, idx) => (
                    <option key={idx} value={lang} className="bg-surface2 text-textMain uppercase">
                      {lang === 'All' ? 'All Languages' : lang}
                    </option>
                  ))}
                </select>
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none border-l border-border pl-2 text-mutedMain">
                  <ChevronRight className="h-3.5 w-3.5 rotate-90" />
                </div>
              </div>

              <button
                onClick={() => fetchHistory(sessionId)}
                disabled={historyLoading}
                className="p-2 rounded-xl border border-border bg-surface hover:bg-surface2 text-mutedMain hover:text-textMain transition-all disabled:opacity-35 cursor-pointer"
                title="Refresh logs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>

        {historyError && (
          <div className="mb-6 rounded-xl border border-accentRed/30 bg-accentRed/5 p-4 text-sm text-accentRed shadow-sm">
            <span className="font-bold">⚠️ Warning:</span> {historyError}
          </div>
        )}

        {actionMsg && (
          <div className="mb-6 rounded-xl border border-accentCyan/30 bg-accentCyan/5 p-4 text-xs font-semibold text-accentCyan shadow-sm">
            {actionMsg}
          </div>
        )}

        {historyLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <SkeletonGridCard />
            <SkeletonGridCard />
            <SkeletonGridCard />
          </div>
        ) : filteredHistory.length > 0 ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredHistory.map((item) => (
                <div
                  key={item.id}
                  className="glass-card rounded-2xl p-6 border border-border/80 bg-surface flex flex-col justify-between transition-all duration-300 group hover:border-accentCyan/30 relative overflow-hidden shadow-md"
                >
                  <div className="absolute -top-10 -right-10 h-20 w-20 rounded-full bg-accentCyan/2 blur-lg group-hover:bg-accentCyan/5 transition-all" />

                  <div>
                    <div className="flex justify-between items-center mb-4">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-md border border-accentCyan/30 bg-accentCyan/10 text-[9px] uppercase font-code font-bold tracking-widest text-accentCyan">
                          {item.language || 'Plain Text'}
                        </span>
                        {item.is_public && (
                          <span className="px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-[9px] uppercase font-mono font-bold text-emerald-400">
                            Public
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-textMain/70 flex items-center gap-1 font-semibold">
                        <Calendar className="h-3 w-3 text-accentCyan/80" />
                        {formatDate(item.created_at)}
                      </span>
                    </div>

                    <h3 className="font-heading text-xs uppercase font-extrabold tracking-wider text-accentCyan/90 mb-2 text-left">
                      Explanation Summary
                    </h3>
                    <p className="text-sm text-textMain leading-relaxed font-body line-clamp-3 text-left">
                      {item.summary || 'No summary generated'}
                    </p>
                  </div>

                  <div className="pt-4 mt-6 border-t border-border/40 flex justify-between items-center gap-2">
                    <button
                      onClick={(e) => handleShareToggle(e, item)}
                      disabled={sharingId === item.id}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[10px] font-heading font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-40 ${
                        item.is_public
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400 hover:border-accentRed/40 hover:text-accentRed'
                          : 'border-border/60 bg-surface2/50 text-mutedMain hover:text-accentCyan hover:border-accentCyan/40'
                      }`}
                      title={item.is_public ? 'Make Private (Unshare)' : 'Share Public Link'}
                    >
                      {item.is_public ? <Lock className="h-3 w-3" /> : <Share2 className="h-3 w-3" />}
                      <span>{sharingId === item.id ? 'Updating...' : item.is_public ? 'Unshare' : 'Share'}</span>
                    </button>

                    <button
                      onClick={() => handleViewAnalysis(item)}
                      disabled={openingId === item.id}
                      className="inline-flex items-center gap-1.5 px-4.5 py-1.5 rounded-lg border border-accentCyan/50 bg-accentCyan/10 hover:border-accentCyan hover:bg-accentCyan text-accentCyan hover:text-background font-heading text-[10px] font-black uppercase tracking-widest transition-all shadow-[0_0_10px_rgba(0,245,196,0.1)] hover:shadow-[0_0_15px_rgba(0,245,196,0.3)] cursor-pointer disabled:opacity-50"
                    >
                      {openingId === item.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <>
                          <span>View Trace</span>
                          <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {historyHasMore && (
              <div className="mt-8 flex justify-center">
                <button
                  onClick={loadMoreHistory}
                  disabled={historyLoadingMore}
                  className="px-6 py-2.5 rounded-xl border border-accentCyan/40 bg-accentCyan/10 hover:bg-accentCyan hover:text-background text-accentCyan font-heading text-xs font-black uppercase tracking-widest transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {historyLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{historyLoadingMore ? 'Loading...' : 'Load More'}</span>
                </button>
              </div>
            )}
          </>
        ) : showGuestSamples ? (
          <div className="space-y-8">
            <div className="rounded-xl border border-accentPurple/30 bg-accentPurple/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-heading font-bold uppercase tracking-wider text-accentPurple">
                  Sample Traces (Local Demo)
                </p>
                <p className="text-xs text-mutedMain mt-0.5">
                  You don't have any saved guest traces yet. Explore these sample traces or run your own analysis.
                </p>
              </div>
              <button
                onClick={() => navigate('/analyze')}
                className="px-4 py-2 rounded-xl bg-accentCyan text-background font-heading text-xs font-black uppercase tracking-wider cursor-pointer shrink-0"
              >
                Analyze Code
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {SAMPLE_ANALYSES.map((item) => (
                <div
                  key={item.id}
                  className="glass-card rounded-2xl p-6 border border-border/80 bg-surface flex flex-col justify-between"
                >
                  <div>
                    <div className="flex justify-between items-center mb-3">
                      <span className="px-2.5 py-0.5 rounded-md border border-accentCyan/30 bg-accentCyan/10 text-[9px] uppercase font-code font-bold tracking-widest text-accentCyan">
                        {item.language}
                      </span>
                      <span className="text-[9px] uppercase font-mono font-bold text-accentPurple bg-accentPurple/10 px-2 py-0.5 rounded">
                        Sample Demo
                      </span>
                    </div>
                    <p className="text-sm text-textMain leading-relaxed font-body">{item.summary}</p>
                  </div>
                  <div className="pt-4 mt-5 border-t border-border/40 flex justify-end">
                    <button
                      onClick={() => handleViewAnalysis(item)}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg border border-accentCyan/50 bg-accentCyan/10 hover:bg-accentCyan text-accentCyan hover:text-background font-heading text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer"
                    >
                      <span>Open Sample</span>
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : !user ? (
          <div className="glass-card rounded-2xl border border-border p-12 text-center flex flex-col items-center justify-center min-h-[380px] max-w-2xl mx-auto">
            <div className="h-16 w-16 rounded-2xl bg-surface2 border border-border/60 flex items-center justify-center text-mutedMain/40 mb-6 shadow-inner">
              <Terminal className="h-8 w-8 text-accentCyan" />
            </div>
            <h3 className="font-heading text-lg font-extrabold text-textMain/90 uppercase tracking-wide">
              Sign In Required
            </h3>
            <p className="text-sm text-mutedMain mt-2 max-w-sm leading-relaxed font-body">
              Please sign into your CodeLens Cloud account to access your saved execution traces and debugging history.
            </p>
            <button
              onClick={() => navigate('/auth?mode=login')}
              className="mt-8 inline-flex items-center justify-center gap-2.5 px-6 py-2.5 rounded-xl font-heading text-xs font-extrabold uppercase tracking-widest text-background bg-accentCyan hover:opacity-90 active:scale-95 transition-all shadow-md cursor-pointer"
            >
              <span>Sign In to View History</span>
            </button>
          </div>
        ) : (
          <div className="glass-card rounded-2xl border border-border p-12 text-center flex flex-col items-center justify-center min-h-[380px] max-w-2xl mx-auto">
            <div className="h-16 w-16 rounded-2xl bg-surface2 border border-border/60 flex items-center justify-center text-mutedMain/40 mb-6 shadow-inner">
              <Inbox className="h-8 w-8 text-mutedMain/60" />
            </div>
            <h3 className="font-heading text-lg font-extrabold text-textMain/90 uppercase tracking-wide">
              No History Logs Found
            </h3>
            <p className="text-sm text-mutedMain mt-2 max-w-sm leading-relaxed font-body">
              {selectedLanguage !== 'All'
                ? `You don't have any code explanation archives saved under the language "${selectedLanguage}".`
                : "You haven't run any code analyses yet. Head over to the editor workspace to scan your first code block!"}
            </p>
            <button
              onClick={() => (selectedLanguage !== 'All' ? setSelectedLanguage('All') : navigate('/analyze'))}
              className="mt-8 inline-flex items-center justify-center gap-2.5 px-6 py-2.5 rounded-xl font-heading text-xs font-extrabold uppercase tracking-widest text-background bg-accentCyan hover:opacity-90 active:scale-95 transition-all shadow-md cursor-pointer"
            >
              <span>{selectedLanguage !== 'All' ? 'Clear Filters' : 'Run First Analysis'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
