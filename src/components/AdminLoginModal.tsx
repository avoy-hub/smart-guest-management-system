import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { authenticateAuthorizedAdmin } from '../db/authorizedAdmins';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (adminEmail: string) => void;
  variant?: 'modal' | 'page';
  onBackToGuestLogin?: () => void;
  initialEmail?: string;
  logoutNotice?: boolean;
  onDismissLogoutNotice?: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  variant = 'modal',
  onBackToGuestLogin,
  initialEmail = '',
  logoutNotice = false,
  onDismissLogoutNotice,
}) => {
  const [email, setEmail] = useState(() => initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setEmail(initialEmail);
    setPassword('');
    setShowPassword(false);
    setIsSubmitting(false);
    setError('');
    const timer = setTimeout(() => {
      emailInputRef.current?.focus();
    }, 50);
    if (variant === 'modal') {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onClose();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
    return () => {
      clearTimeout(timer);
    };
  }, [isOpen, variant, initialEmail, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please enter a valid Admin Email address.');
      return;
    }
    if (!password.trim()) {
      setError('Please enter your Admin Password.');
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      const result = await authenticateAuthorizedAdmin(trimmedEmail, password);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onSuccess(result.data.email);
    } catch {
      setError('Unable to verify admin credentials right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formBody = (
    <>
      {variant === 'page' ? (
        <div className="flex items-center justify-center gap-3.5 border-b border-slate-100 pb-6">
          <div className="flex h-13 w-13 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            <img
              src="/assets/aistudio/logo_1c7b3ae3.jpeg"
              alt="BAUST Logo"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="text-left">
            <h1 className="font-display text-2xl font-extrabold leading-none tracking-tight text-[#064e3b]">
              SMART GUEST
            </h1>
            <p className="mt-1.5 text-[11px] font-semibold tracking-[0.16em] text-slate-500">
              ADMIN LOGIN
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#064e3b] text-white shadow-xs">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="admin-login-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                Admin Login
              </h2>
              <p className="text-xs text-slate-500">
                Admin Database Manager
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin login modal"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <div>
          <label
            htmlFor="admin-login-email"
            className="block text-[13px] font-bold! text-[#0f172a]"
          >
            Admin Email
          </label>
          <div className="relative mt-1.5">
            <input
              ref={emailInputRef}
              id="admin-login-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
              }}
              placeholder="admin@university.edu"
              className="block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400"
            >
              <Mail className="h-4 w-4" />
            </span>
          </div>
        </div>

        <div>
          <label
            htmlFor="admin-login-password"
            className="block text-[13px] font-bold! text-[#0f172a]"
          >
            Password <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <div className="relative mt-1.5">
            <input
              id="admin-login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter admin password"
              className="block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-xl text-slate-400 transition-colors hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#059669]"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-[44px] min-w-[110px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669]"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isSubmitting ? 'Verifying...' : 'Login'}</span>
          </button>
          {variant === 'modal' && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] cursor-pointer rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {onBackToGuestLogin && (
        <div className="mt-5 border-t border-slate-100 pt-4 text-center">
          <button
            type="button"
            onClick={onBackToGuestLogin}
            className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#064e3b]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Guest Login</span>
          </button>
        </div>
      )}
    </>
  );

  if (variant === 'page') {
    return (
      <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-[linear-gradient(135deg,#064e3b_0%,#0f766e_100%)] px-4 pt-20 pb-8 sm:px-6 sm:py-12">
        {onBackToGuestLogin && (
          <div className="absolute left-4 top-4 z-20 sm:left-6 sm:top-6">
            <button
              type="button"
              onClick={onBackToGuestLogin}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-white/30 bg-white/[0.12] px-4 py-2 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <ArrowLeft className="h-4 w-4 text-emerald-200" aria-hidden="true" />
              <span>Back to Guest Login</span>
            </button>
          </div>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(16,185,129,0.2),transparent_62%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom_right,rgba(20,184,166,0.16),transparent_55%)]"
        />

        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="login-card relative z-10 w-full max-w-[460px] rounded-2xl bg-white p-7 shadow-2xl shadow-slate-950/50 sm:p-9"
        >
          {formBody}
        </motion.div>

        <AnimatePresence>
          {logoutNotice && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="fixed bottom-6 right-4 left-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-xs font-medium text-slate-800 shadow-lg md:left-auto md:right-6 md:mx-0"
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
                <span>You have been logged out.</span>
              </div>
              {onDismissLogoutNotice && (
                <button
                  type="button"
                  onClick={onDismissLogoutNotice}
                  aria-label="Dismiss notification"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-modal-title"
    >
      <div
        className="login-card w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        {formBody}
      </div>
    </div>
  );
};
