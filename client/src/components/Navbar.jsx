import React, { useState, useRef, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  History,
  Menu,
  X,
  LogOut,
  LogIn,
  ChevronDown,
  ShieldCheck,
  Copy,
  Check,
  Zap,
  FolderClock
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { safeCopy } from '../lib/clipboard';

export default function Navbar() {
  const { sidebarOpen, setSidebarOpen, user, logout, deleteAccount, notify, confirmAction } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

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

  const handleLogout = async (everywhere = false) => {
    if (everywhere) {
      const ok = await confirmAction({
        title: 'Sign out of all devices?',
        message: 'This will revoke every active session on all browsers and devices.',
        confirmLabel: 'Sign out of all devices',
        cancelLabel: 'Cancel',
        destructive: true,
      });
      if (!ok) return;
    }
    await logout(everywhere);
    setUserDropdownOpen(false);
    setMobileMenuOpen(false);
    if (everywhere) {
      notify('Signed out of all devices.', 'info');
    }
    navigate('/');
  };

  const handleOpenDeleteModal = () => {
    setUserDropdownOpen(false);
    setMobileMenuOpen(false);
    setDeletePassword('');
    setDeleteError(null);
    setDeleteModalOpen(true);
  };

  const handleConfirmDeleteAccount = async (e) => {
    e.preventDefault();
    if (!deletePassword) {
      setDeleteError('Please enter your current password.');
      return;
    }
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      await deleteAccount(deletePassword);
      setDeleteModalOpen(false);
      navigate('/');
    } catch (err) {
      setDeleteError(err.message || 'Unable to delete account.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleCopyEmail = async () => {
    if (user?.email) {
      const res = await safeCopy(user.email);
      if (res.ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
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
    <nav className="sticky top-0 z-50 w-full bg-background/85 backdrop-blur-xl border-b border-border/80 shadow-lg transition-all">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-4">

          {/* 1. Logo / Branding (Never wraps) */}
          <div className="flex items-center shrink-0">
            <Link to="/" className="flex items-center gap-2.5 group whitespace-nowrap">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accentCyan to-accentPurple p-[1px] shadow-lg shadow-accentCyan/20 transition-transform duration-300 group-hover:scale-105">
                <div className="flex h-full w-full items-center justify-center rounded-[11px] bg-background/90 overflow-hidden backdrop-blur-sm p-1">
                  <img src="/codelens_logo.svg" alt="CodeLens Logo" className="h-full w-full object-contain transition-transform group-hover:scale-110" />
                </div>
              </div>
              <span className="font-heading text-lg font-black tracking-wide text-textMain group-hover:text-accentCyan transition-colors flex items-center gap-1.5">
                CodeLens <span className="text-accentCyan font-body font-light">AI</span>
              </span>
            </Link>
          </div>

          {/* 2. Desktop Center Navigation & Indicators */}
          <div className="hidden md:flex items-center gap-4 lg:gap-6">
            <div className="flex items-center space-x-1">
              {navigation.map((item) => (
                <NavLink
                  key={item.name}
                  to={item.href}
                  className={({ isActive }) =>
                    `px-3.5 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 whitespace-nowrap ${
                      isActive
                        ? 'text-accentCyan bg-accentCyan/10 border border-accentCyan/30 shadow-[0_0_12px_rgba(0,245,196,0.1)]'
                        : 'text-mutedMain hover:text-textMain hover:bg-surface/60 border border-transparent'
                    }`
                  }
                >
                  {item.name}
                </NavLink>
              ))}
            </div>

            {/* AI Voice Tutor Indicator Pill */}
            <div className="hidden lg:flex items-center gap-1.5 px-3 py-1 rounded-full bg-accentPurple/10 border border-accentPurple/25 text-accentPurple text-[10px] font-black uppercase tracking-wider select-none whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-accentPurple shadow-[0_0_8px_rgba(124,109,250,0.8)] animate-pulse"></span>
              Voice Tutor
            </div>
          </div>

          {/* 3. Desktop Right Controls & Auth Profile */}
          <div className="hidden md:flex items-center gap-3 shrink-0">
            
            {/* Quick Drawer History Toggle */}
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold uppercase tracking-wider transition-all duration-200 cursor-pointer whitespace-nowrap ${
                sidebarOpen
                  ? 'bg-accentCyan/15 border-accentCyan text-accentCyan shadow-[0_0_12px_rgba(0,245,196,0.15)]'
                  : 'bg-surface/80 border-border/80 text-mutedMain hover:text-textMain hover:border-accentCyan/40 hover:bg-surface2'
              }`}
              title="Toggle Quick Drawer Logs"
            >
              <FolderClock className="h-3.5 w-3.5" />
              <span>Logs</span>
            </button>

            {/* User Profile Pill & Dropdown */}
            {user ? (
              <div className="relative" ref={dropdownRef}>
                <button
                  onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                  className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl border transition-all duration-200 cursor-pointer ${
                    userDropdownOpen
                      ? 'bg-surface2 border-accentCyan/50 shadow-[0_0_15px_rgba(0,245,196,0.15)]'
                      : 'bg-surface2/70 border-border/80 hover:border-accentCyan/40 hover:bg-surface2'
                  }`}
                >
                  {/* Avatar circle with online status */}
                  <div className="relative">
                    <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-accentCyan/20 to-accentPurple/20 border border-accentCyan/60 flex items-center justify-center text-xs font-black text-accentCyan select-none uppercase shadow-sm">
                      {user.email ? user.email[0] : 'U'}
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-2 w-2">
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400 border border-background"></span>
                    </span>
                  </div>

                  <span className="text-xs font-bold text-textMain max-w-[110px] truncate font-mono">
                    {user.email?.split('@')[0]}
                  </span>

                  <ChevronDown className={`h-3.5 w-3.5 text-mutedMain transition-transform duration-200 ${userDropdownOpen ? 'rotate-180 text-accentCyan' : ''}`} />
                </button>

                {/* Dropdown Card */}
                <AnimatePresence>
                  {userDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15, ease: "easeOut" }}
                      className="absolute right-0 mt-2.5 w-72 rounded-2xl glass-card border border-border/90 bg-background/95 p-4 shadow-2xl backdrop-blur-xl z-50 space-y-4"
                    >
                      {/* User Info Header */}
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/50 text-left">
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-accentCyan/30 to-accentPurple/30 border border-accentCyan flex items-center justify-center text-sm font-black text-accentCyan uppercase shrink-0 shadow-inner">
                            {user.email ? user.email[0] : 'U'}
                          </div>
                          <div className="flex flex-col overflow-hidden">
                            <div className="flex items-center gap-1">
                              <span className="text-xs font-bold text-textMain font-mono truncate">
                                {user.email?.split('@')[0]}
                              </span>
                              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            </div>
                            <span className="text-[10px] text-mutedMain truncate" title={user.email}>
                              {user.email}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleCopyEmail}
                          aria-label="Copy email address"
                          className="p-1.5 rounded-lg border border-border/60 bg-surface/60 hover:bg-surface2 text-mutedMain hover:text-accentCyan transition-colors cursor-pointer shrink-0"
                          title="Copy Email Address"
                        >
                          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>

                      {/* Account Badges */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                          <div className="flex flex-col text-left">
                            <span className="text-[9px] font-mono text-mutedMain uppercase">Status</span>
                            <span className="text-[10px] font-extrabold text-emerald-400 uppercase tracking-tight">Verified</span>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl bg-accentPurple/10 border border-accentPurple/20 flex items-center gap-2">
                          <Zap className="h-3.5 w-3.5 text-accentPurple shrink-0" />
                          <div className="flex flex-col text-left">
                            <span className="text-[9px] font-mono text-mutedMain uppercase">Tier</span>
                            <span className="text-[10px] font-extrabold text-accentPurple uppercase tracking-tight">Pro Cloud</span>
                          </div>
                        </div>
                      </div>

                      {/* Trace History Navigation Link */}
                      <div className="pt-1">
                        <Link
                          to="/history"
                          onClick={() => setUserDropdownOpen(false)}
                          className="flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-textMain bg-surface/40 hover:bg-surface2 hover:text-accentCyan border border-border/40 transition-colors group cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <History className="h-4 w-4 text-mutedMain group-hover:text-accentCyan transition-colors" />
                            <span>Saved Trace History</span>
                          </div>
                          <span className="text-[9px] font-mono font-bold text-accentCyan bg-accentCyan/10 px-2 py-0.5 rounded-md">View</span>
                        </Link>
                      </div>

                      {/* Sign Out Buttons */}
                      <div className="pt-2 border-t border-border/50 space-y-2">
                        <button
                          onClick={() => handleLogout(false)}
                          className="w-full py-2.5 px-3 rounded-xl bg-accentRed/10 border border-accentRed/30 hover:bg-accentRed/20 hover:border-accentRed/50 text-accentRed font-heading text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2 shadow-md shadow-accentRed/5"
                        >
                          <LogOut className="h-4 w-4 text-accentRed" />
                          <span>Sign Out Session</span>
                        </button>
                        <button
                          onClick={() => handleLogout(true)}
                          className="w-full py-2 px-3 rounded-xl bg-surface/60 border border-border/60 hover:border-accentRed/40 hover:text-accentRed text-mutedMain font-heading text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Sign out of all devices</span>
                        </button>
                        <button
                          onClick={handleOpenDeleteModal}
                          className="w-full py-1.5 px-3 rounded-xl text-accentRed/80 hover:text-accentRed hover:bg-accentRed/10 font-heading text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer text-center"
                        >
                          Delete my account
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <Link
                to="/auth"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-accentCyan/40 bg-accentCyan/10 hover:border-accentCyan hover:bg-accentCyan hover:text-background text-xs font-heading font-black uppercase tracking-wider transition-all duration-200 shadow-md shadow-accentCyan/5 cursor-pointer whitespace-nowrap"
              >
                <LogIn className="h-4 w-4" />
                <span>Sign In</span>
              </Link>
            )}
          </div>

          {/* Mobile Menu & Drawer Buttons */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-lg text-mutedMain hover:text-textMain hover:bg-surface border border-border/50"
              aria-label="Toggle history sidebar"
            >
              <History className="h-5 w-5" />
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-mutedMain hover:text-textMain hover:bg-surface border border-border/50"
              aria-label="Toggle mobile menu"
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-border bg-background/95 backdrop-blur-lg px-3 pt-2 pb-4 space-y-2 shadow-2xl">
          {navigation.map((item) => (
            <NavLink
              key={item.name}
              to={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block px-4 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  isActive
                    ? 'text-accentCyan bg-accentCyan/10 border border-accentCyan/30'
                    : 'text-mutedMain hover:text-textMain hover:bg-surface'
                }`
              }
            >
              {item.name}
            </NavLink>
          ))}

          <div className="h-[1px] bg-border/40 my-2"></div>

          {user ? (
            <div className="p-3 flex flex-col gap-3 rounded-2xl bg-surface/60 border border-border/70 text-left">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-accentPurple/25 border border-accentPurple flex items-center justify-center text-sm font-black text-accentPurple uppercase shrink-0">
                  {user.email ? user.email[0] : 'U'}
                </div>
                <div className="flex flex-col overflow-hidden">
                  <div className="flex items-center gap-1">
                    <span className="text-sm font-bold text-textMain font-mono truncate">{user.email?.split('@')[0]}</span>
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  </div>
                  <span className="text-[10px] text-mutedMain truncate">{user.email}</span>
                </div>
              </div>

              <button
                onClick={() => handleLogout(false)}
                className="w-full py-2.5 rounded-xl border border-accentRed/30 bg-accentRed/10 text-accentRed font-heading text-xs font-black uppercase tracking-wider text-center cursor-pointer flex items-center justify-center gap-2"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out Account</span>
              </button>
              <button
                onClick={() => handleLogout(true)}
                className="w-full py-2 rounded-xl border border-border/60 bg-surface/60 text-mutedMain hover:text-accentRed font-heading text-[10px] font-bold uppercase tracking-wider text-center cursor-pointer flex items-center justify-center gap-1.5"
              >
                <LogOut className="h-3 w-3" />
                <span>Sign out of all devices</span>
              </button>
              <button
                onClick={handleOpenDeleteModal}
                className="w-full py-1.5 rounded-xl text-accentRed/80 hover:text-accentRed hover:bg-accentRed/10 font-heading text-[10px] font-bold uppercase tracking-wider text-center cursor-pointer"
              >
                Delete my account
              </button>
            </div>
          ) : (
            <div className="pt-1">
              <Link
                to="/auth"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full py-3 rounded-xl bg-gradient-to-r from-accentCyan to-accentPurple text-background font-heading text-xs font-black uppercase tracking-widest text-center shadow-lg shadow-accentCyan/10 cursor-pointer"
              >
                Sign In Cloud
              </Link>
            </div>
          )}
        </div>
      )}
      {/* Delete Account Password Confirmation Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm px-4"
          onClick={() => !deletingAccount && setDeleteModalOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !deletingAccount) setDeleteModalOpen(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmDeleteAccount}
            className="w-full max-w-md rounded-2xl border border-accentRed/40 bg-surface p-6 shadow-2xl space-y-4 text-left"
          >
            <h3 id="delete-account-title" className="font-heading text-base font-black uppercase tracking-wider text-accentRed">
              Delete Account &amp; Data
            </h3>
            <p className="text-xs text-mutedMain leading-relaxed">
              This permanently deletes your CodeLens account, OTP records, and all saved code analyses. Enter your current password to confirm.
            </p>
            {deleteError && (
              <div role="alert" className="rounded-xl border border-accentRed/30 bg-accentRed/10 p-3 text-xs text-accentRed">
                {deleteError}
              </div>
            )}
            <label htmlFor="delete-account-password" className="sr-only">Current password</label>
            <input
              id="delete-account-password"
              type="password"
              autoFocus
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Enter current password"
              className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-xs text-textMain outline-none focus:border-accentRed"
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                disabled={deletingAccount}
                className="px-4 py-2 rounded-xl border border-border text-xs font-bold text-mutedMain hover:text-textMain cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={deletingAccount}
                className="px-4 py-2 rounded-xl bg-accentRed text-white font-heading text-xs font-black uppercase tracking-wider hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {deletingAccount ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </form>
        </div>
      )}
    </nav>
  );
}
