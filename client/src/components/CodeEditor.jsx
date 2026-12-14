import React, { useState, useEffect, useRef } from 'react';
import { FileCode, Clipboard, Copy, Trash2, Check, Sparkles, Terminal, RefreshCw, FolderArchive, Layers, Palette } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useNavigate } from 'react-router-dom';
import ProjectScannerModal from './ProjectScannerModal';

const EDITOR_THEMES = {
  'tokyo-night': {
    name: 'Tokyo Night',
    bg: 'bg-[#080c14]',
    panelBg: 'bg-surface/50',
    text: 'text-textMain',
    accent: 'text-accentCyan',
    activeLine: 'bg-accentCyan/15 text-accentCyan border-accentCyan',
    border: 'border-border/80'
  },
  'dracula': {
    name: 'Dracula',
    bg: 'bg-[#282a36]',
    panelBg: 'bg-[#44475a]/40',
    text: 'text-[#f8f8f2]',
    accent: 'text-[#ff79c6]',
    activeLine: 'bg-[#ff79c6]/20 text-[#ff79c6] border-[#ff79c6]',
    border: 'border-[#6272a4]/60'
  },
  'monokai': {
    name: 'Monokai',
    bg: 'bg-[#272822]',
    panelBg: 'bg-[#3e3d32]/40',
    text: 'text-[#f8f8f2]',
    accent: 'text-[#a6e22e]',
    activeLine: 'bg-[#a6e22e]/20 text-[#a6e22e] border-[#a6e22e]',
    border: 'border-[#49483e]'
  },
  'one-dark-pro': {
    name: 'One Dark Pro',
    bg: 'bg-[#282c34]',
    panelBg: 'bg-[#3e4451]/40',
    text: 'text-[#abb2bf]',
    accent: 'text-[#61afef]',
    activeLine: 'bg-[#61afef]/20 text-[#61afef] border-[#61afef]',
    border: 'border-[#4b5263]'
  },
  'github-dark': {
    name: 'GitHub Dark',
    bg: 'bg-[#0d1117]',
    panelBg: 'bg-[#161b22]/60',
    text: 'text-[#c9d1d9]',
    accent: 'text-[#58a6ff]',
    activeLine: 'bg-[#58a6ff]/20 text-[#58a6ff] border-[#58a6ff]',
    border: 'border-[#30363d]'
  }
};

const LANGUAGE_PILLS = [

  { name: 'C', ext: 'c', color: 'text-red-500 bg-red-500/15 border-red-500/30' },
  { name: 'C++', ext: 'cpp', color: 'text-rose-400 bg-rose-400/15 border-rose-400/30' },
  { name: 'Java', ext: 'java', color: 'text-orange-400 bg-orange-400/15 border-orange-400/30' },
  { name: 'Python', ext: 'py', color: 'text-yellow-400 bg-yellow-400/15 border-yellow-400/30' },
  { name: 'JavaScript', ext: 'js', color: 'text-green-400 bg-green-400/15 border-green-400/30' }
];

const MAX_ANALYZE_CHARS = Number.parseInt(import.meta.env.VITE_MAX_ANALYZE_CHARS, 10) || 15000;

export default function CodeEditor({ onAnalyze, loading, activeLine }) {
  const { currentAnalysis, setCurrentAnalysis, user, getApiUrl } = useApp();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const isOverLimit = code.length > MAX_ANALYZE_CHARS;
  const [theme, setTheme] = useState(() => localStorage.getItem('codelens_editor_theme') || 'tokyo-night');
  const [copied, setCopied] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [detectedLang, setDetectedLang] = useState('');
  const [manualLang, setManualLang] = useState('');
  const [converting, setConverting] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const textareaRef = useRef(null);

  const activeTheme = EDITOR_THEMES[theme] || EDITOR_THEMES['tokyo-night'];

  const handleSelectTheme = (tKey) => {
    setTheme(tKey);
    localStorage.setItem('codelens_editor_theme', tKey);
    showToast(`Editor theme changed to ${EDITOR_THEMES[tKey]?.name || tKey}`);
  };


  const handleConvertCode = async (targetLang) => {
    if (!code.trim()) return;
    if (isOverLimit) {
      showToast(`Code exceeds ${MAX_ANALYZE_CHARS.toLocaleString()} chars. Split it before converting.`);
      return;
    }
    setConverting(true);
    showToast(`Converting code to ${targetLang}...`);
    try {
      const token = localStorage.getItem('codelens_auth_token');
      const headers = { 'Content-Type': 'application/json' };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(`${getApiUrl()}/api/generate/convert`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          code,
          sourceLanguage: activeLang,
          targetLanguage: targetLang
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to convert');
      
      setCode(data.convertedCode);
      setManualLang(targetLang);
      showToast(`Successfully converted to ${targetLang}!`);
    } catch (err) {
      showToast(err.message || 'Conversion error');
    } finally {
      setConverting(false);
    }
  };


  // Auto-reload code when a history item is selected for re-use
  useEffect(() => {
    if (currentAnalysis && currentAnalysis.original_code) {
      setCode(currentAnalysis.original_code);
    } else {
      // Check for draft generated code passing through from Generate page
      const draftCode = localStorage.getItem('codelens_draft_code');
      const draftLang = localStorage.getItem('codelens_draft_lang');
      if (draftCode) {
        setCode(draftCode);
        if (draftLang) setManualLang(draftLang);
        // Clear it so it doesn't persist across random unmounts
        localStorage.removeItem('codelens_draft_code');
        localStorage.removeItem('codelens_draft_lang');
      }
    }
  }, [currentAnalysis]);

  // Line count generation for side indicator
  const lineCount = code.split('\n').length;
  const lineNumbers = Array.from({ length: Math.max(lineCount, 1) }, (_, i) => i + 1);

  // Live Auto-Detection of Programming Languages based on syntax keywords
  useEffect(() => {
    if (!code.trim()) {
      setDetectedLang('');
      return;
    }

    const lowerCode = code.toLowerCase();

    // C++ Detection (std:: namespace, streams cout/cin)
    if ((lowerCode.includes('#include') && (lowerCode.includes('std::') || lowerCode.includes('cout') || lowerCode.includes('cin'))) || lowerCode.includes('using namespace std')) {
      setDetectedLang('C++');
      return;
    }

    // C Detection (printf, scanf, standard procedurals)
    if (lowerCode.includes('#include') || lowerCode.includes('printf(') || lowerCode.includes('scanf(') || lowerCode.includes('int main(') || lowerCode.includes('void main(')) {
      setDetectedLang('C');
      return;
    }

    // Java Detection
    if (lowerCode.includes('public class') || lowerCode.includes('system.out.print') || lowerCode.includes('public static void main')) {
      setDetectedLang('Java');
      return;
    }

    // Python Detection
    if (lowerCode.includes('def ') || lowerCode.includes('elif ') || lowerCode.includes('import pandas') || lowerCode.includes('print(') && !lowerCode.includes('console.log')) {
      setDetectedLang('Python');
      return;
    }


    // Default fallback to JavaScript if common keywords are present
    if (lowerCode.includes('const ') || lowerCode.includes('let ') || lowerCode.includes('console.log') || lowerCode.includes('function ')) {
      setDetectedLang('JavaScript');
      return;
    }

    setDetectedLang('');
  }, [code]);

  // Determine active language
  const activeLang = manualLang || detectedLang || 'JavaScript';

  // Clipboard Paste Helper
  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setCode(text);
        setManualLang(''); // Reset manual selection to let auto-detect check it
        showToast("Code pasted successfully!");
      }
    } catch (err) {
      showToast("Clipboard read blocked. Paste using Ctrl+V directly.");
    }
  };

  // Clipboard Copy Helper
  const handleCopy = () => {
    if (!code.trim()) return;
    navigator.clipboard.writeText(code);
    setCopied(true);
    showToast("Code copied to clipboard!");
    setTimeout(() => setCopied(false), 2000);
  };

  // Keyboard shortcut handler (Ctrl + Enter)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (isOverLimit) {
          showToast(`Code exceeds ${MAX_ANALYZE_CHARS.toLocaleString()} chars. Please split it first.`);
          return;
        }
        if (code.trim() && !loading) {
          onAnalyze(code, activeLang);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [code, loading, onAnalyze, activeLang]);

  // Drag and Drop files handlers
  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      const filename = file.name;
      const extension = filename.split('.').pop().toLowerCase();

      const allowedExtensions = ['js', 'py', 'java', 'cpp', 'c', 'cs', 'ts', 'html', 'css', 'txt'];
      if (!allowedExtensions.includes(extension)) {
        showToast("Unsupported file extension. Try dropping JS, PY, Java, or CPP files.");
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        setCode(event.target.result);
        setManualLang(''); // Reset manual selection
        showToast(`Imported ${filename} successfully!`);
      };
      reader.readAsText(file);
    }
  };

  // Standard toast trigger utility
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  const showToast = (msg) => {
    setToastMessage(msg);
    setToastVisible(true);
  };

  useEffect(() => {
    if (toastVisible) {
      const timer = setTimeout(() => setToastVisible(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [toastVisible]);

  return (
    <div
      onDragEnter={handleDrag}
      onDragOver={handleDrag}
      onDragLeave={handleDrag}
      onDrop={handleDrop}
      className={`relative w-full rounded-2xl border transition-all duration-300 ${activeTheme.bg} ${activeTheme.text} ${dragActive
          ? 'border-accentCyan shadow-[0_0_25px_rgba(0,245,196,0.15)]'
          : code.trim()
            ? `border-accentCyan/45 shadow-[0_0_20px_rgba(0,245,196,0.02)]`
            : `${activeTheme.border} shadow-2xl`
        }`}
    >
      {/* Editor Header Tools */}
      <div className="flex items-center justify-between border-b border-border/80 px-3 sm:px-4 py-2.5 sm:py-3 bg-surface/50 rounded-t-2xl flex-wrap gap-2">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <div className="flex gap-1.5 shrink-0">
            <span className="h-3 w-3 rounded-full bg-accentRed/80 shadow-[0_0_8px_rgba(255,107,107,0.25)]"></span>
            <span className="h-3 w-3 rounded-full bg-accentYellow/80 shadow-[0_0_8px_rgba(255,217,61,0.25)]"></span>
            <span className="h-3 w-3 rounded-full bg-accentCyan/80 shadow-[0_0_8px_rgba(0,245,196,0.25)]"></span>
          </div>
          <span className="font-code text-xs text-mutedMain flex items-center gap-1.5 uppercase tracking-wider truncate">
            <FileCode className="h-3.5 w-3.5 shrink-0" /> Workspace.{activeLang ? activeLang.substring(0, 2).toLowerCase() : 'txt'}
          </span>
          {currentAnalysis && (
            <span className="text-[9px] px-2 py-0.5 rounded-full bg-accentCyan/10 border border-accentCyan/20 text-accentCyan font-sans font-extrabold uppercase tracking-widest flex items-center gap-1 shadow-sm select-none shrink-0">
              <span className="relative flex h-1 w-1">
                <span className="relative inline-flex rounded-full h-1 w-1 bg-accentCyan"></span>
              </span>
              UNDERSTANDING MODE
            </span>
          )}
        </div>

        {/* Action button tools */}
        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap shrink-0">

          {code.trim() && !currentAnalysis && (
            <div className="relative group">
              <button
                disabled={converting}
                className="px-2 py-1 rounded-lg bg-accentPurple/10 hover:bg-accentPurple/20 border border-accentPurple/30 text-accentPurple font-heading text-[10px] font-bold uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer disabled:opacity-40"
                title="Transpile code into another programming language"
              >
                <RefreshCw className={`h-3 w-3 ${converting ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Convert</span>
              </button>
              <div className="absolute right-0 top-full mt-1 w-36 bg-surface border border-border/80 rounded-xl shadow-2xl p-1 hidden group-hover:block z-30 animate-fade-in">
                <span className="text-[9px] uppercase font-mono font-bold text-mutedMain px-2 py-1 block border-b border-border/40">Convert To:</span>
                {['C++', 'Java', 'Python', 'JavaScript'].map((langOption) => (
                  <button
                    key={langOption}
                    onClick={() => handleConvertCode(langOption)}
                    disabled={activeLang === langOption || converting}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-code text-textMain hover:bg-accentPurple/15 hover:text-accentPurple disabled:opacity-30 transition-colors cursor-pointer"
                  >
                    {langOption}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Theme Selector Dropdown */}
          <div className="relative group">
            <button
              className="px-2 py-1 rounded-lg bg-surface2/80 hover:bg-surface border border-border/80 text-textMain font-heading text-[10px] font-bold uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer"
              title="Change Editor Theme (Tokyo Night, Dracula, Monokai, One Dark Pro, GitHub Dark)"
            >
              <Palette className="h-3 w-3 text-accentYellow" />
              <span className="hidden sm:inline">{activeTheme.name}</span>
            </button>
            <div className="absolute right-0 top-full mt-1 w-40 bg-surface border border-border/80 rounded-xl shadow-2xl p-1 hidden group-hover:block z-30 animate-fade-in">
              <span className="text-[9px] uppercase font-mono font-bold text-mutedMain px-2 py-1 block border-b border-border/40">Editor Themes:</span>
              {Object.entries(EDITOR_THEMES).map(([tKey, tObj]) => (
                <button
                  key={tKey}
                  onClick={() => handleSelectTheme(tKey)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-code flex items-center justify-between transition-colors cursor-pointer ${
                    theme === tKey
                      ? 'bg-accentCyan/15 text-accentCyan font-bold'
                      : 'text-textMain hover:bg-surface2/60'
                  }`}
                >
                  <span>{tObj.name}</span>
                  {theme === tKey && <Check className="h-3 w-3 text-accentCyan" />}
                </button>
              ))}
            </div>
          </div>



          <button
            onClick={handlePaste}
            className="p-1.5 rounded-lg text-mutedMain hover:text-textMain hover:bg-surface2 transition-all"
            title="Paste from clipboard"
          >
            <Clipboard className="h-4 w-4" />
          </button>


          <button
            onClick={handleCopy}
            disabled={!code.trim()}
            className="p-1.5 rounded-lg text-mutedMain hover:text-textMain hover:bg-surface2 transition-all disabled:opacity-30 disabled:hover:bg-transparent"
            title="Copy all code"
          >
            {copied ? <Check className="h-4 w-4 text-accentCyan" /> : <Copy className="h-4 w-4" />}
          </button>
          <button
            onClick={() => { setCode(''); setManualLang(''); showToast("Cleared workspace."); }}
            disabled={!code.trim()}
            className="p-1.5 rounded-lg text-mutedMain hover:text-accentRed hover:bg-accentRed/10 transition-all disabled:opacity-30 disabled:hover:bg-transparent"
            title="Clear all text"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Editor Body */}
      <div className="flex min-h-[400px] max-h-[550px] overflow-auto font-code text-sm leading-relaxed p-4">
        {/* Line Numbers column */}
        <div className="flex flex-col select-none text-mutedMain/50 font-mono pr-4 border-r border-border/40 min-w-[2.5rem] shrink-0">
          {lineNumbers.map((num) => (
            <div key={num} className="h-6 leading-6 flex items-center justify-end text-right">{num}</div>
          ))}
        </div>

        {/* Text Input Block */}
        <div className="flex-1 relative pl-4 select-text overflow-x-auto">
          {activeLine ? (
            <div className="flex flex-col w-full h-full min-h-[368px] bg-transparent text-textMain outline-none resize-none font-code border-0 p-0 leading-6 whitespace-pre overflow-x-auto">
              {code.split('\n').map((lineText, idx) => {
                // Check if this line is active
                const isActive = activeLine && lineText.trim() === activeLine.trim();
                return (
                  <div
                    key={idx}
                    className={`h-6 leading-6 flex items-center transition-all duration-300 w-full rounded whitespace-pre overflow-x-auto shrink-0 ${
                      isActive
                        ? 'bg-accentCyan/15 border-l-2 border-accentCyan text-accentCyan font-bold px-2.5 shadow-[0_0_15px_rgba(0,245,196,0.15)] animate-pulse'
                        : 'px-2.5 text-textMain/80 hover:bg-surface2/10'
                    }`}
                  >
                    {lineText || ' '}
                  </div>
                );
              })}
            </div>
          ) : (
            <textarea
              ref={textareaRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              wrap="off"
              placeholder="Paste your code here... supports C, C++, Java, Python, and JavaScript. Or drag and drop a source file directly."
              className={`w-full h-full min-h-[368px] bg-transparent text-textMain outline-none resize-none font-code border-0 p-0 focus:ring-0 placeholder:text-mutedMain/45 placeholder:italic leading-6 whitespace-pre overflow-x-auto ${currentAnalysis ? 'cursor-default select-text opacity-95 text-accentCyan/90' : ''}`}
              readOnly={!!currentAnalysis}
              style={{ tabSize: 4, whiteSpace: 'pre', wordWrap: 'normal' }}
            />
          )}
        </div>
      </div>

      {/* Footer Submit Bar */}
      <div className="border-t border-border/80 px-4 py-3 bg-surface/50 rounded-b-2xl flex flex-col sm:flex-row gap-4 sm:items-center justify-between animate-fade-in">

        {/* Interactive Language Selection Pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {LANGUAGE_PILLS.map((pill, pIdx) => {
            const isMatch = activeLang === pill.name;
            return (
              <button
                key={pIdx}
                onClick={() => {
                  setManualLang(pill.name);
                  showToast(`Selected language: ${pill.name}`);
                }}
                className={`px-2.5 py-1 rounded-xl border text-[10px] font-extrabold uppercase tracking-wider transition-all duration-300 cursor-pointer ${isMatch
                    ? `${pill.color} shadow-[0_0_15px_rgba(255,255,255,0.05)] scale-105 font-black border`
                    : 'text-mutedMain/40 border-border/40 bg-transparent hover:text-textMain hover:border-border'
                  }`}
              >
                {pill.name}
              </button>
            );
          })}
        </div>

        {/* Character counter & Primary Run Action Button */}
        <div className="flex items-center gap-3 flex-wrap justify-end">
          <span
            className={`text-[10px] font-mono font-semibold ${
              isOverLimit
                ? 'text-accentRed'
                : code.length > MAX_ANALYZE_CHARS * 0.85
                ? 'text-accentYellow'
                : 'text-mutedMain'
            }`}
          >
            {code.length.toLocaleString()} / {MAX_ANALYZE_CHARS.toLocaleString()} chars
            {isOverLimit ? ' (limit exceeded — split code)' : ''}
          </span>

        {currentAnalysis ? (
          <button
            onClick={() => {
              if (!user) {
                showToast("Sign in required to modify code or run analyses!");
                setTimeout(() => navigate('/auth?mode=login'), 1200);
                return;
              }
              setCurrentAnalysis(null);
            }}
            className="px-6 py-2 rounded-xl bg-surface border border-border/80 text-textMain hover:bg-surface2 hover:text-accentCyan font-heading text-xs font-black uppercase tracking-widest hover:scale-102 hover:shadow-[0_0_15px_rgba(0,245,196,0.05)] active:scale-98 transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <span>🔓 Modify / New Code</span>
          </button>
        ) : (
          <button
            onClick={() => {
              if (!user) {
                showToast("Sign in required to modify code or run analyses!");
                setTimeout(() => navigate('/auth?mode=login'), 1200);
                return;
              }
              if (isOverLimit) {
                showToast(`Code exceeds ${MAX_ANALYZE_CHARS.toLocaleString()} chars. Please split it.`);
                return;
              }
              onAnalyze(code, activeLang);
            }}
            disabled={loading || !code.trim() || isOverLimit}
            className="px-6 py-2 rounded-xl bg-gradient-to-r from-accentCyan to-accentPurple text-background font-heading text-xs font-black uppercase tracking-widest hover:scale-102 hover:shadow-[0_0_20px_rgba(0,245,196,0.25)] active:scale-98 transition-all disabled:opacity-40 disabled:hover:scale-100 disabled:hover:shadow-none cursor-pointer flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="h-4 w-4 border-2 border-background border-t-transparent rounded-full animate-spin" />
                <span>Analyzing...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Analyze Code</span>
              </>
            )}
          </button>
        )}
        </div>
      </div>

      {/* Floating Micro-Toast Notification */}
      {toastVisible && (
        <div className="absolute bottom-16 right-4 z-50 bg-background/90 border border-border/80 text-textMain px-3.5 py-1.5 rounded-xl font-heading text-[10px] uppercase font-bold tracking-wider shadow-2xl flex items-center gap-2 backdrop-blur-md animate-fade-in">
          <Terminal className="h-3.5 w-3.5 text-accentCyan" />
          <span>{toastMessage}</span>
        </div>
      )}
      {/* Multi-File Project Import & GitHub Zip Scanner Modal */}
      <ProjectScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onImportCode={(combinedCode) => {
          setCode(combinedCode);
          setManualLang('');
          showToast("Imported multi-file project workspace!");
        }}
      />
    </div>
  );
}

