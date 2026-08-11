import React, { useState, useRef, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Terminal, 
  History, 
  Menu, 
  X, 
  Sparkles, 
  User, 
  LogOut, 
  LogIn,
  ChevronDown,
  ShieldCheck,
  Copy,
  Check,
  KeyRound,
  Zap
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export default function Navbar() {
  const { sidebarOpen, setSidebarOpen, user, logout } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const dropdownRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();

  // Close user profile dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = () => {
    logout();
    setUserDropdownOpen(false);
    setMobileMenuOpen(false);
    navigate('/');
  };

  const handleCopyEmail = () => {
    if (user?.email) {
      navigator.clipboard.writeText(user.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (location.pathname === '/auth') {
    return null;
  }

  const navigation = [
    { name: 'Home', href: '/' },
    { name: 'Analyze Code', href: '/analyze' },
    { name: 'Generate Code', href: '/generate' },
    { name: 'History', href: '/history' },
  ];

  return (
    <nav className="sticky top-0 z-40 w-full glass-card border-t-0 border-x-0 border-b border-border/80 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo / Branding */}
          <div className="flex items-center">
            <Link to="/" className="flex items-center gap-2 sm:gap-2.5 group">
              <div className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-gradient-to-br from-accentCyan to-accentPurple p-[1px] shadow-lg shadow-accentCyan/20 transition-all duration-300 group-hover:scale-105">
                <div className="flex h-full w-full items-center justify-center rounded-[11px] bg-background/90 overflow-hidden backdrop-blur-sm p-1">
                  <img src="/codelens_logo.svg" alt="CodeLens Logo" className="h-full w-full object-contain transition-transform group-hover:scale-110" />
                </div>
              </div>
              <span className="font-heading text-base sm:text-xl font-extrabold tracking-wide bg-gradient-to-r from-accentCyan via-textMain to-accentPurple bg-clip-text text-transparent group-hover:opacity-90 transition-opacity">
                CodeLens <span className="text-accentCyan font-body font-light">AI</span>
              </span>
            </Link>
          </div>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center gap-6">
            <div className="flex space-x-1">
              {navigation.map((item) => (
                <NavLink
                  key={item.name}
                  to={item.href}
                  className={({ isActive }) =>
                    `px-3 py-2 rounded-md text-sm font-medium transition-all duration-250 ${
                      isActive
                        ? 'text-accentCyan bg-surface2/80 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] border border-border/40'
                        : 'text-mutedMain hover:text-textMain hover:bg-surface/50 border border-transparent'
                    }`
                  }
                >
                  {item.name}
                </NavLink>
              ))}
            </div>

            {/* Auditory Learning / AI Voice Tutor Indicator */}
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-accentPurple/10 border border-accentPurple/20 text-accentPurple text-[10px] font-black uppercase tracking-wider select-none animate-pulse">
              <span className="h-1.5 w-1.5 rounded-full bg-accentPurple shadow-[0_0_8px_rgba(124,109,250,0.8)]"></span>
              Voice Tutor Active
            </div>

            <div className="h-4 w-[1px] bg-border/50"></div>

            {/* Sidebar Toggle Button */}
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className={`flex items-center gap-2 px-4 py-1.5 rounded-lg border text-xs font-semibold uppercase tracking-wider transition-all duration-300 cursor-pointer ${
                sidebarOpen
                  ? 'bg-accentCyan/10 border-accentCyan text-accentCyan shadow-[0_0_15px_rgba(0,245,196,0.15)]'
                  : 'bg-surface border-border text-textMain hover:border-accentCyan/50 hover:bg-surface2 hover:shadow-[0_0_10px_rgba(0,245,196,0.05)]'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>History</span>
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accentCyan opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-accentCyan"></span>
              </span>
            </button>

            {/* Desktop Auth Section */}
            {user ? (
              <div className="relative pl-2 border-l border-border/50" ref={dropdownRef}>
                {/* Profile Trigger Button Pill */}
                <button
                  onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                  className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl border transition-all duration-300 cursor-pointer ${
                    userDropdownOpen
                      ? 'bg-surface2 border-accentCyan/50 shadow-[0_0_15px_rgba(0,245,196,0.15)]'
                      : 'bg-surface2/60 border-border/80 hover:border-accentCyan/40 hover:bg-surface2'
                  }`}
                >
                  <div className="relative">
                    <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-accentCyan/20 to-accentPurple/20 border border-accentCyan/60 flex items-center justify-center text-xs font-black text-accentCyan select-none uppercase shadow-sm">
                      {user.email ? user.email[0] : 'U'}
                    </div>
                    {/* Live Status Indicator Dot */}
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 border border-background"></span>
                    </span>
                  </div>

                  <div className="flex flex-col text-left">
                    <span className="text-xs font-bold text-textMain max-w-[100px] truncate font-mono">
                      {user.email?.split('@')[0]}
                    </span>
                    <span className="text-[9px] font-mono text-accentCyan uppercase tracking-tight">
                      Verified User
                    </span>
                  </div>

                  <ChevronDown className={`h-3.5 w-3.5 text-mutedMain transition-transform duration-300 ${userDropdownOpen ? 'rotate-180 text-accentCyan' : ''}`} />
                </button>

                {/* Sleek Floating Profile Dropdown Card */}
                <AnimatePresence>
                  {userDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.2, ease: "easeOut" }}
                      className="absolute right-0 mt-2.5 w-72 rounded-2xl glass-card border border-border/90 bg-background/95 p-4 shadow-2xl backdrop-blur-xl z-50 space-y-4"
                    >
                      {/* User Header & Badge info */}
                      <div className="flex items-start justify-between gap-2 pb-3 border-b border-border/50 text-left">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-accentCyan/30 to-accentPurple/30 border border-accentCyan flex items-center justify-center text-sm font-black text-accentCyan uppercase shadow-inner">
                            {user.email ? user.email[0] : 'U'}
                          </div>
                          <div className="flex flex-col overflow-hidden">
                            <div className="flex items-center gap-1">
                              <span className="text-xs font-bold text-textMain font-mono truncate">
                                {user.email?.split('@')[0]}
                              </span>
                              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 flex-shrink-0" />
                            </div>
                            <span className="text-[10px] text-mutedMain truncate max-w-[140px]" title={user.email}>
                              {user.email}
                            </span>
                          </div>
                        </div>

                        <button
                          onClick={handleCopyEmail}
                          className="p-1.5 rounded-lg border border-border/60 bg-surface/60 hover:bg-surface2 text-mutedMain hover:text-accentCyan transition-colors cursor-pointer"
                          title="Copy Email Address"
                        >
                          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>

                      {/* Account Badges & Status */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                          <div className="flex flex-col text-left">
                            <span className="text-[9px] font-mono text-mutedMain uppercase">Status</span>
                            <span className="text-[10px] font-extrabold text-emerald-400 uppercase tracking-tight">Verified</span>
                          </div>
                        </div>

                        <div className="p-2 rounded-xl bg-accentPurple/10 border border-accentPurple/20 flex items-center gap-2">
                          <Zap className="h-3.5 w-3.5 text-accentPurple" />
                          <div className="flex flex-col text-left">
                            <span className="text-[9px] font-mono text-mutedMain uppercase">Sandbox Tier</span>
                            <span className="text-[10px] font-extrabold text-accentPurple uppercase tracking-tight">Pro Cloud</span>
                          </div>
                        </div>
                      </div>

                      {/* Quick Navigation Links */}
                      <div className="space-y-1 pt-1">
                        <Link
                          to="/history"
                          onClick={() => setUserDropdownOpen(false)}
                          className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-textMain hover:bg-surface2 hover:text-accentCyan transition-colors group cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <History className="h-4 w-4 text-mutedMain group-hover:text-accentCyan transition-colors" />
                            <span>Saved Trace History</span>
                          </div>
                          <span className="text-[9px] font-mono font-bold text-accentCyan bg-accentCyan/10 px-2 py-0.5 rounded-md">View</span>
                        </Link>

                        <Link
                          to="/auth?mode=forgot_email"
                          onClick={() => setUserDropdownOpen(false)}
                          className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-textMain hover:bg-surface2 hover:text-accentCyan transition-colors group cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <KeyRound className="h-4 w-4 text-mutedMain group-hover:text-accentCyan transition-colors" />
                            <span>Reset Account Password</span>
                          </div>
                        </Link>
                      </div>

                      {/* Sign Out Action Button */}
                      <div className="pt-2 border-t border-border/50">
                        <button
                          onClick={handleLogout}
                          className="w-full py-2.5 px-3 rounded-xl bg-accentRed/10 border border-accentRed/30 hover:bg-accentRed/20 hover:border-accentRed/50 text-accentRed font-heading text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-accentRed/5"
                        >
                          <LogOut className="h-4 w-4 text-accentRed" />
                          <span>Sign Out Session</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <Link
                to="/auth"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl border border-accentCyan/30 bg-accentCyan/10 hover:border-accentCyan/60 hover:bg-accentCyan hover:text-background text-[10px] font-heading font-black uppercase tracking-widest transition-all duration-300 shadow-md shadow-accentCyan/5 cursor-pointer"
              >
                <LogIn className="h-4 w-4" />
                <span>Sign In</span>
              </Link>
            )}
          </div>

          {/* Mobile Menu & Sidebar Buttons */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-md text-mutedMain hover:text-textMain hover:bg-surface"
              aria-label="Toggle history sidebar"
            >
              <History className="h-5 w-5" />
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-md text-mutedMain hover:text-textMain hover:bg-surface border border-transparent"
              aria-label="Toggle mobile menu"
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-border bg-background/95 backdrop-blur-lg px-2 pt-2 pb-4 space-y-2 shadow-2xl">
          {navigation.map((item) => (
            <NavLink
              key={item.name}
              to={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block px-4 py-2.5 rounded-lg text-base font-medium transition-all ${
                  isActive
                    ? 'text-accentCyan bg-surface2 border border-border/50'
                    : 'text-mutedMain hover:text-textMain hover:bg-surface'
                }`
              }
            >
              {item.name}
            </NavLink>
          ))}

          <div className="h-[1px] bg-border/40 my-2 mx-2"></div>

          {/* Mobile Auth Sections */}
          {user ? (
            <div className="px-4 py-3 flex flex-col gap-3 rounded-2xl bg-surface/50 border border-border/60 m-2 text-left">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-accentPurple/25 border border-accentPurple flex items-center justify-center text-xs font-black text-accentPurple uppercase">
                    {user.email ? user.email[0] : 'U'}
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-semibold text-textMain font-mono">{user.email?.split('@')[0]}</span>
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    </div>
                    <span className="text-[10px] text-mutedMain truncate max-w-[170px]">{user.email}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1 border-t border-border/30">
                <Link
                  to="/history"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex-1 py-2 px-3 rounded-xl bg-surface2 border border-border text-[10px] font-bold text-textMain text-center hover:text-accentCyan transition-colors"
                >
                  History
                </Link>
                <Link
                  to="/auth?mode=forgot_email"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex-1 py-2 px-3 rounded-xl bg-surface2 border border-border text-[10px] font-bold text-textMain text-center hover:text-accentCyan transition-colors"
                >
                  Password Reset
                </Link>
              </div>

              <button
                onClick={handleLogout}
                className="w-full py-2.5 rounded-xl border border-accentRed/30 bg-accentRed/10 text-accentRed font-heading text-xs font-black uppercase tracking-wider text-center cursor-pointer flex items-center justify-center gap-2"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out Account</span>
              </button>
            </div>
          ) : (
            <div className="px-2 pt-1">
              <Link
                to="/auth"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full py-3 rounded-xl bg-gradient-to-r from-accentCyan to-accentPurple text-background font-heading text-xs font-black uppercase tracking-widest text-center shadow-lg shadow-accentCyan/5 cursor-pointer"
              >
                Sign In Cloud
              </Link>
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
