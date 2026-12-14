import React, { useState, useEffect, useRef } from 'react';
import { FolderArchive, GitBranch, Upload, X, Check, Loader2, FileCode, Layers, ArrowRight } from 'lucide-react';
import JSZip from 'jszip';
import { MAX_ANALYZE_CHARS } from '../lib/constants';

const MAX_ZIP_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ZIP_ENTRIES = 300;
const MAX_SINGLE_ENTRY_BYTES = 250 * 1024; // 250 KB uncompressed cap per entry

const VALID_SOURCE_EXTS = [
  '.js', '.jsx', '.ts', '.tsx', '.py', '.java',
  '.cpp', '.cc', '.cxx', '.c', '.h', '.hpp',
  '.go', '.rs', '.cs', '.kt', '.php', '.sql',
  '.html', '.css', '.json',
];

const IGNORED_PATH_SEGMENTS = ['node_modules/', '.git/', 'dist/', 'build/', '__pycache__/'];

function isIgnoredPath(filePath) {
  const lower = filePath.toLowerCase();
  return IGNORED_PATH_SEGMENTS.some((seg) => lower.includes(seg));
}

function hasValidSourceExt(filePath) {
  const lower = filePath.toLowerCase();
  return VALID_SOURCE_EXTS.some((ext) => lower.endsWith(ext));
}

export function parseGithubInput(rawInput) {
  if (typeof rawInput !== 'string') return null;
  let clean = rawInput.trim();
  if (!clean) return null;

  clean = clean.replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length < 2) return null;

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  if (!owner || !repo) return null;

  let branchHint = null;
  let subPath = '';
  if ((parts[2] === 'tree' || parts[2] === 'blob') && parts[3]) {
    branchHint = parts[3];
    if (parts.length > 4) {
      subPath = parts.slice(4).join('/').replace(/^\/+|\/+$/g, '');
    }
  }

  return { owner, repo, branchHint, subPath };
}

function formatGithubError(response, data) {
  if (response.status === 404) {
    return 'Repository or branch not found (or repository is private). Only public GitHub repositories are supported.';
  }
  if (response.status === 403 || response.status === 429) {
    const resetHeader = response.headers.get('x-ratelimit-reset');
    if (resetHeader) {
      const resetMs = Number.parseInt(resetHeader, 10) * 1000;
      if (Number.isFinite(resetMs) && resetMs > Date.now()) {
        const minsLeft = Math.max(1, Math.ceil((resetMs - Date.now()) / 60000));
        const resetTime = new Date(resetMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        return `GitHub API rate limit exceeded. Please try again at ${resetTime} (in ~${minsLeft} min).`;
      }
    }
    return 'GitHub API rate limit exceeded or repository access forbidden. Please try again later.';
  }
  return data?.message || `GitHub request failed (${response.status}).`;
}

export default function ProjectScannerModal({ isOpen, onClose, onImportCode }) {
  const [activeTab, setActiveTab] = useState('zip');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [scannedFiles, setScannedFiles] = useState([]);
  const [skippedFiles, setSkippedFiles] = useState([]);
  const [projectSummary, setProjectSummary] = useState(null);
  const modalRef = useRef(null);
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement;
    closeBtnRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
        return;
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusables = modalRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleZipUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    setError('');
    setScannedFiles([]);
    setSkippedFiles([]);
    setProjectSummary(null);

    try {
      if (file.size > MAX_ZIP_BYTES) {
        throw new Error('Zip archive exceeds the 5 MB size limit. Please upload a smaller archive.');
      }

      const zip = new JSZip();
      const contents = await zip.loadAsync(file);
      const entryKeys = Object.keys(contents.files);

      if (entryKeys.length > MAX_ZIP_ENTRIES) {
        throw new Error(`Zip archive contains ${entryKeys.length} entries (max ${MAX_ZIP_ENTRIES}). Please remove build/dependency folders.`);
      }

      const filesList = [];
      const skipped = [];
      let combinedCode = `// ===== MULTI-FILE PROJECT SCAN: ${file.name} =====\n\n`;
      let truncatedAny = false;

      for (const relativePath of entryKeys) {
        const zipObj = contents.files[relativePath];
        if (zipObj.dir) continue;
        if (isIgnoredPath(relativePath) || !hasValidSourceExt(relativePath)) {
          skipped.push(relativePath);
          continue;
        }

        const uncompressedSize = zipObj._data?.uncompressedSize ?? 0;
        if (uncompressedSize > MAX_SINGLE_ENTRY_BYTES) {
          skipped.push(`${relativePath} (>250 KB)`);
          continue;
        }

        const text = await zipObj.async('text');
        if (text.includes('\u0000')) {
          skipped.push(`${relativePath} (binary)`);
          continue;
        }

        const header = `// --------------------------------------------------\n// FILE: ${relativePath}\n// --------------------------------------------------\n`;
        const remainingBudget = MAX_ANALYZE_CHARS - combinedCode.length - header.length - 4;
        if (remainingBudget <= 200) {
          skipped.push(`${relativePath} (budget reached)`);
          truncatedAny = true;
          continue;
        }

        let contentToAppend = text;
        if (text.length > remainingBudget) {
          const suffix = '\n// ... [truncated to fit analysis budget]';
          contentToAppend = text.slice(0, Math.max(0, remainingBudget - suffix.length)) + suffix;
          truncatedAny = true;
        }

        combinedCode += `${header}${contentToAppend}\n\n`;
        filesList.push({
          path: relativePath,
          size: contentToAppend.length,
        });

        if (combinedCode.length >= MAX_ANALYZE_CHARS - 200) {
          truncatedAny = true;
          break;
        }
      }

      if (filesList.length === 0) {
        throw new Error('No readable source code files found in .zip archive.');
      }

      setScannedFiles(filesList);
      setSkippedFiles(skipped);
      setProjectSummary({
        projectName: file.name.replace(/\.zip$/i, ''),
        fileCount: filesList.length,
        truncated: truncatedAny,
        combinedCode: combinedCode.slice(0, MAX_ANALYZE_CHARS),
      });
    } catch (err) {
      setError(err.message || 'Failed to parse zip archive.');
    } finally {
      setLoading(false);
    }
  };

  const handleGithubFetch = async () => {
    const parsed = parseGithubInput(githubUrl);
    if (!parsed) {
      setError('Invalid GitHub repository format. Use owner/repo or a https://github.com/owner/repo URL.');
      return;
    }

    const { owner, repo, branchHint, subPath } = parsed;
    setLoading(true);
    setError('');
    setScannedFiles([]);
    setSkippedFiles([]);
    setProjectSummary(null);

    try {
      // 1. Fetch repository metadata to resolve default_branch
      const repoRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
      const repoData = await repoRes.json().catch(() => ({}));
      if (!repoRes.ok) {
        throw new Error(formatGithubError(repoRes, repoData));
      }

      const branch = branchHint || repoData.default_branch || 'main';

      // 2. Fetch tree for the resolved branch
      const treeRes = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`
      );
      const treeData = await treeRes.json().catch(() => ({}));
      if (!treeRes.ok) {
        throw new Error(formatGithubError(treeRes, treeData));
      }

      const prefix = subPath ? `${subPath}/` : '';
      const allBlobs = (treeData.tree || []).filter(
        (item) =>
          item.type === 'blob' &&
          (!prefix || item.path.startsWith(prefix)) &&
          !isIgnoredPath(item.path) &&
          hasValidSourceExt(item.path)
      );

      if (allBlobs.length === 0) {
        throw new Error('No supported source files found in that repository path.');
      }

      const selectedBlobs = allBlobs.slice(0, 12);
      const skipped = allBlobs.slice(12).map((b) => `${b.path} (file cap)`);
      const fetchedFiles = [];
      let combinedCode = `// ===== MULTI-FILE GITHUB SCAN: ${owner}/${repo} (${branch}) =====\n\n`;
      let truncatedAny = skipped.length > 0;

      for (const item of selectedBlobs) {
        if (item.size && item.size > MAX_SINGLE_ENTRY_BYTES) {
          skipped.push(`${item.path} (>250 KB)`);
          continue;
        }

        const encodedPath = item.path.split('/').map(encodeURIComponent).join('/');
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${encodedPath}`;
        const rawRes = await fetch(rawUrl);
        if (!rawRes.ok) {
          skipped.push(`${item.path} (HTTP ${rawRes.status})`);
          continue;
        }

        const text = await rawRes.text();
        if (!text || text.includes('\u0000')) {
          skipped.push(`${item.path} (empty/binary)`);
          continue;
        }

        const header = `// --------------------------------------------------\n// FILE: ${item.path}\n// --------------------------------------------------\n`;
        const remainingBudget = MAX_ANALYZE_CHARS - combinedCode.length - header.length - 4;
        if (remainingBudget <= 200) {
          skipped.push(`${item.path} (budget reached)`);
          truncatedAny = true;
          break;
        }

        let contentToAppend = text;
        if (text.length > remainingBudget) {
          const suffix = '\n// ... [truncated to fit analysis budget]';
          contentToAppend = text.slice(0, Math.max(0, remainingBudget - suffix.length)) + suffix;
          truncatedAny = true;
        }

        combinedCode += `${header}${contentToAppend}\n\n`;
        fetchedFiles.push({ path: item.path, size: contentToAppend.length });
      }

      if (fetchedFiles.length === 0) {
        throw new Error('Could not load any readable source files from this repository.');
      }

      setScannedFiles(fetchedFiles);
      setSkippedFiles(skipped);
      setProjectSummary({
        projectName: `${owner}/${repo}`,
        fileCount: fetchedFiles.length,
        truncated: truncatedAny,
        combinedCode: combinedCode.slice(0, MAX_ANALYZE_CHARS),
      });
    } catch (err) {
      setError(err.message || 'Failed to fetch GitHub repository.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmImport = () => {
    if (projectSummary?.combinedCode) {
      onImportCode(projectSummary.combinedCode);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="scanner-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="glass-card w-full max-w-xl rounded-2xl border border-border/80 bg-surface/95 shadow-2xl p-6 relative space-y-6 text-left max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-border/40 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accentCyan/10 border border-accentCyan/30 text-accentCyan">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h3 id="scanner-modal-title" className="font-heading text-base font-extrabold uppercase tracking-wider text-textMain">
                Multi-File Project Import
              </h3>
              <p className="text-xs text-mutedMain font-medium">
                Scan .zip archives (max 5 MB / 300 entries) or public GitHub repos
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close project import modal"
            className="p-1.5 rounded-lg border border-border/40 text-mutedMain hover:text-textMain hover:bg-surface2 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex border-b border-border/60 bg-surface2/30 rounded-xl p-1 gap-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'zip'}
            onClick={() => { setActiveTab('zip'); setError(''); }}
            className={`flex-1 py-2.5 px-4 rounded-lg font-heading text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'zip'
                ? 'bg-accentCyan/15 border border-accentCyan/30 text-accentCyan shadow-[0_0_12px_rgba(0,245,196,0.1)]'
                : 'text-mutedMain hover:text-textMain'
            }`}
          >
            <FolderArchive className="h-4 w-4" />
            <span>Upload .ZIP Archive</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'github'}
            onClick={() => { setActiveTab('github'); setError(''); }}
            className={`flex-1 py-2.5 px-4 rounded-lg font-heading text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'github'
                ? 'bg-accentPurple/15 border border-accentPurple/30 text-accentPurple shadow-[0_0_12px_rgba(124,109,250,0.1)]'
                : 'text-mutedMain hover:text-textMain'
            }`}
          >
            <GitBranch className="h-4 w-4" />
            <span>Import GitHub Repo</span>
          </button>
        </div>

        {activeTab === 'zip' && (
          <div className="space-y-4">
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-border/80 hover:border-accentCyan/50 rounded-2xl p-8 bg-surface2/20 hover:bg-surface2/40 transition-all cursor-pointer group">
              <Upload className="h-10 w-10 text-mutedMain group-hover:text-accentCyan group-hover:scale-110 transition-all mb-2" />
              <span className="text-xs font-bold uppercase tracking-wider text-textMain">Choose .zip file from your computer</span>
              <span className="text-[10px] text-mutedMain pt-1">Supports JS, TS, Python, Java, C/C++, Go, Rust, C#, Kotlin, PHP, SQL</span>
              <input type="file" accept=".zip" onChange={handleZipUpload} className="sr-only" />
            </label>
          </div>
        )}

        {activeTab === 'github' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="github-repo-input" className="text-xs font-bold uppercase tracking-wider text-mutedMain block">
                Public GitHub Repo URL, owner/repo, or /tree/branch/folder
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="github-repo-input"
                  type="text"
                  placeholder="e.g. owner/repo or https://github.com/owner/repo/tree/main/src"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  className="flex-1 bg-surface2/50 border border-border/80 rounded-xl px-4 py-2.5 text-xs text-textMain focus:outline-none focus:border-accentPurple"
                />
                <button
                  type="button"
                  onClick={handleGithubFetch}
                  disabled={loading || !githubUrl.trim()}
                  className="px-4 py-2.5 rounded-xl bg-accentPurple text-background font-heading text-xs font-extrabold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <span>Scan Repo</span>}
                </button>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-xs font-medium">
            {error}
          </div>
        )}

        {loading && (
          <div className="flex items-center justify-center py-6 text-accentCyan gap-2 text-xs font-bold font-mono">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Extracting multi-file import tree...</span>
          </div>
        )}

        {projectSummary && !loading && (
          <div className="space-y-3 rounded-xl border border-border/60 bg-background/60 p-4 animate-fade-in">
            <div className="flex items-center justify-between text-xs border-b border-border/40 pb-2 gap-2 flex-wrap">
              <span className="font-bold text-accentCyan uppercase tracking-wider flex items-center gap-1.5">
                <Check className="h-4 w-4 text-accentCyan" /> {projectSummary.projectName}
              </span>
              <span className="text-[10px] font-mono bg-accentCyan/10 text-accentCyan px-2 py-0.5 rounded font-bold">
                {projectSummary.fileCount} Files ({projectSummary.combinedCode.length.toLocaleString()} chars)
              </span>
            </div>

            {projectSummary.truncated && (
              <p className="text-[11px] text-accentYellow font-medium">
                Output trimmed to fit the {MAX_ANALYZE_CHARS.toLocaleString()}-character analysis budget.
              </p>
            )}

            <div className="max-h-36 overflow-y-auto space-y-1.5 pr-2 custom-scrollbar">
              {scannedFiles.map((f, idx) => (
                <div key={idx} className="flex items-center justify-between text-[11px] font-code py-1 px-2.5 rounded bg-surface2/40 border border-border/30">
                  <span className="text-textMain/90 flex items-center gap-1.5 truncate">
                    <FileCode className="h-3.5 w-3.5 text-accentPurple shrink-0" /> {f.path}
                  </span>
                  <span className="text-mutedMain text-[9px] shrink-0">{f.size} chars</span>
                </div>
              ))}
            </div>

            {skippedFiles.length > 0 && (
              <p className="text-[10px] text-mutedMain">
                Skipped {skippedFiles.length} item(s): {skippedFiles.slice(0, 4).join(', ')}
                {skippedFiles.length > 4 ? ` (+${skippedFiles.length - 4} more)` : ''}
              </p>
            )}

            <button
              type="button"
              onClick={handleConfirmImport}
              className="w-full py-3 rounded-xl bg-accentCyan text-background font-heading text-xs font-extrabold uppercase tracking-widest shadow-[0_0_20px_rgba(0,245,196,0.25)] hover:shadow-[0_0_30px_rgba(0,245,196,0.4)] transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              <span>Load Combined Multi-File Trace</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
