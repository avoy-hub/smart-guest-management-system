import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { PortalSession } from '../App';
import {
  checkEmailLockForUniversity,
  generateFourDigitPin,
  isValidEmailFormat,
  lockEmailToUniversity,
  normalizeEmail,
} from '../db/lockedEmails';
import { University } from '../db/types';
import { PresentationAutoLoginPanel } from './PresentationAutoLoginPanel';

export interface LoginGateSubmitPayload {
  email: string;
  university: University;
}

interface LoginGateScreenProps {
  universities: University[];
  isLoading?: boolean;
  dbError?: string | null;
  activeSession?: PortalSession | null;
  onResumeSession?: () => void;
  onLogin: (payload: LoginGateSubmitPayload) => void;
  onOpenAdminLogin: () => void;
  logoutNotice: boolean;
  onDismissLogoutNotice: () => void;
}

interface PendingPinChallenge {
  email: string;
  university: University;
  generatedPin: string;
  isReturningLockedUser: boolean;
  expiresAt: number;
}

const PIN_TTL_MS = 5 * 60 * 1000;

export const LoginGateScreen: React.FC<LoginGateScreenProps> = ({
  universities,
  isLoading = false,
  dbError = null,
  activeSession = null,
  onResumeSession,
  onLogin,
  onOpenAdminLogin,
  logoutNotice,
  onDismissLogoutNotice,
}) => {
  const [selectedUniId, setSelectedUniId] = useState<number | ''>('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isCheckingLock, setIsCheckingLock] = useState(false);

  const [pendingChallenge, setPendingChallenge] = useState<PendingPinChallenge | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);
  const pinInputRef = useRef<HTMLInputElement>(null);

  // Clear selection if chosen university was removed in Firebase
  useEffect(() => {
    if (selectedUniId !== '' && !universities.some((u) => u.uni_id === selectedUniId)) {
      setSelectedUniId('');
    }
    if (
      pendingChallenge &&
      !universities.some((u) => u.uni_id === pendingChallenge.university.uni_id)
    ) {
      setPendingChallenge(null);
      setPinInput('');
    }
  }, [universities, selectedUniId, pendingChallenge]);

  useEffect(() => {
    if (pendingChallenge) {
      const timer = setTimeout(() => {
        pinInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [pendingChallenge]);

  const startPinChallenge = async (targetUni: University, rawEmail: string) => {
    if (isCheckingLock) return;
    const normalized = normalizeEmail(rawEmail);

    if (!normalized || !isValidEmailFormat(normalized)) {
      setError('Please enter a valid personal email address.');
      return;
    }

    // If this exact email + university is already verified in the active session, resume immediately without a new PIN
    if (
      activeSession &&
      activeSession.mode === 'guest' &&
      normalizeEmail(activeSession.email) === normalized &&
      activeSession.lockedUniId === targetUni.uni_id &&
      onResumeSession
    ) {
      setError('');
      onResumeSession();
      return;
    }

    setIsCheckingLock(true);
    setError('');
    try {
      const lockCheck = await checkEmailLockForUniversity(normalized, targetUni.uni_id);

      if (lockCheck.status === 'locked_other') {
        const lockedLabel =
          lockCheck.record.short_code ||
          lockCheck.record.uni_name ||
          `University #${lockCheck.record.uni_id}`;
        const chosenLabel = targetUni.short_code || targetUni.uni_name;
        setError(
          `Blocked: ${normalized} is permanently locked to ${lockedLabel}. You cannot request a PIN or log in to ${chosenLabel} with this email.`
        );
        return;
      }

      const generatedPin = generateFourDigitPin();
      setPendingChallenge({
        email: normalized,
        university: targetUni,
        generatedPin,
        isReturningLockedUser: lockCheck.status === 'locked_same',
        expiresAt: Date.now() + PIN_TTL_MS,
      });
      setPinInput('');
    } catch (err) {
      setError(
        err instanceof Error
          ? `Unable to verify email lock in Firebase: ${err.message}`
          : 'Unable to check Firebase email lock status. Please try again.'
      );
    } finally {
      setIsCheckingLock(false);
    }
  };

  const handleRequestPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedUniId === '') {
      setError('Please select your University first.');
      return;
    }
    const chosenUni = universities.find((u) => u.uni_id === selectedUniId);
    if (!chosenUni) {
      setError('Selected university is no longer available. Please choose another.');
      return;
    }
    await startPinChallenge(chosenUni, email);
  };

  const handleVerifyPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingChallenge || isVerifyingPin) return;

    const cleanPin = pinInput.replace(/\D/g, '').trim();
    if (cleanPin.length !== 4) {
      setError('Please enter the 4-digit verification PIN.');
      return;
    }

    if (Date.now() > pendingChallenge.expiresAt) {
      setError('Your 4-digit PIN has expired. Please click "Resend PIN" to generate a new one.');
      return;
    }

    if (cleanPin !== pendingChallenge.generatedPin) {
      setError('Incorrect 4-digit PIN. Please check your verification code and try again.');
      return;
    }

    setIsVerifyingPin(true);
    setError('');
    try {
      const lockRes = await lockEmailToUniversity(
        pendingChallenge.email,
        pendingChallenge.university
      );
      if (!lockRes.ok) {
        setError(lockRes.error);
        setPendingChallenge(null);
        setPinInput('');
        return;
      }
      onLogin({
        email: lockRes.record.email,
        university: pendingChallenge.university,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? `Failed to lock email in Firebase: ${err.message}`
          : 'Failed to verify and lock email in Firebase. Please try again.'
      );
    } finally {
      setIsVerifyingPin(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-[#0B136B] px-4 pt-16 pb-8 sm:px-6 sm:py-10">
      {/* Top-right Admin Login Trigger */}
      <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
        <button
          type="button"
          onClick={onOpenAdminLogin}
          className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <ShieldCheck className="h-4 w-4 text-blue-200" aria-hidden="true" />
          <span>Admin Login</span>
        </button>
      </div>

      {/* Subtle atmospheric lighting over #0B136B */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.28),transparent_62%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom_right,rgba(20,184,166,0.14),transparent_55%)]"
      />

      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-[460px] rounded-2xl bg-white p-7 shadow-2xl shadow-slate-950/50 sm:p-9"
      >
        {/* Top Emblem + SMART GUEST Header */}
        <div className="flex items-center justify-center gap-3.5 border-b border-slate-100 pb-6">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0B136B] text-white shadow-sm">
            <GraduationCap className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="text-left">
            <h1 className="font-display text-2xl font-extrabold leading-none tracking-tight text-[#0B136B]">
              SMART GUEST
            </h1>
            <p className="mt-1.5 text-[11px] font-semibold tracking-[0.16em] text-slate-500">
              GUEST MANAGEMENT PORTAL
            </p>
          </div>
        </div>

        {activeSession && onResumeSession && !pendingChallenge && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/90 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#059669]" aria-hidden="true" />
                  <span>Verified Session Active</span>
                </p>
                <p className="mt-1 truncate text-xs font-semibold text-slate-900">
                  {activeSession.mode === 'admin'
                    ? 'Organizer Console (Admin)'
                    : `${activeSession.uniShortCode ? `${activeSession.uniShortCode} — ` : ''}${activeSession.uniName}`}
                </p>
                <p className="truncate font-mono text-[11px] text-slate-600">
                  {activeSession.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onResumeSession}
              className="mt-3 inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-emerald-700"
            >
              <span>
                {activeSession.mode === 'admin'
                  ? 'Return to Organizer Console'
                  : `Continue to ${activeSession.uniShortCode || activeSession.uniName}`}
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {!pendingChallenge ? (
          /* Step 1: University Selection + Personal Email + /Locked_Emails Check */
          <form onSubmit={(e) => void handleRequestPinSubmit(e)} noValidate className="mt-6 space-y-4">
            {/* Dynamic Firebase University Dropdown */}
            <div>
              <label
                htmlFor="portal-login-university"
                className="block text-xs font-semibold text-slate-700"
              >
                University
              </label>
              <select
                id="portal-login-university"
                value={selectedUniId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedUniId(val === '' ? '' : Number(val));
                  if (error) setError('');
                }}
                className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="">
                  {isLoading
                    ? 'Loading universities from Firebase...'
                    : universities.length === 0
                      ? 'No universities available'
                      : 'Select University'}
                </option>
                {universities.map((u) => (
                  <option key={u.uni_id} value={u.uni_id}>
                    {u.short_code && u.short_code !== u.uni_name.toUpperCase()
                      ? `${u.short_code} — ${u.uni_name}`
                      : u.uni_name}
                  </option>
                ))}
              </select>
            </div>

            {/* Personal Email Field */}
            <div>
              <label
                htmlFor="portal-login-email"
                className="block text-xs font-semibold text-slate-700"
              >
                Personal Email
              </label>
              <div className="relative mt-1.5">
                <input
                  id="portal-login-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Enter your personal email"
                  className="block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400"
                >
                  <Mail className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                <Lock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                <span>
                  Once verified, your email is permanently locked to your chosen university.
                </span>
              </p>
            </div>

            {(error || dbError) && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                <span>{error || dbError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isCheckingLock}
              className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              {isCheckingLock ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Checking Email Lock &amp; Sending PIN...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>Send 4-Digit Verification PIN</span>
                </>
              )}
            </button>
          </form>
        ) : (
          /* Step 2: 4-Digit PIN Verification & Permanent Email Lock */
          <form onSubmit={(e) => void handleVerifyPinSubmit(e)} noValidate className="mt-6 space-y-4">
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-2 py-0.5 text-[11px] font-bold text-white">
                  {pendingChallenge.university.short_code || 'University'}
                </span>
                <span className="text-[11px] font-semibold text-blue-900">
                  {pendingChallenge.isReturningLockedUser
                    ? 'Locked Email Match'
                    : 'First-Time Verification'}
                </span>
              </div>
              <p className="mt-1.5 text-xs font-semibold text-slate-900">
                {pendingChallenge.university.uni_name}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-600">
                {pendingChallenge.email}
              </p>
            </div>

            {/* Sent PIN Preview Banner */}
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5"
            >
              <div className="text-xs text-emerald-950">
                <p className="font-semibold">4-Digit Verification PIN Sent</p>
                <p className="mt-0.5 text-[11px] text-emerald-800">
                  Enter this code below to verify &amp; lock your email:
                </p>
              </div>
              <span className="rounded-lg border border-emerald-300 bg-white px-3 py-1 font-mono text-base font-extrabold tracking-[0.2em] text-emerald-700 shadow-2xs tabular-nums">
                {pendingChallenge.generatedPin}
              </span>
            </div>

            <div>
              <label
                htmlFor="portal-login-pin"
                className="block text-xs font-semibold text-slate-700"
              >
                Enter 4-Digit PIN
              </label>
              <input
                ref={pinInputRef}
                id="portal-login-pin"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                  if (error) setError('');
                }}
                placeholder="0000"
                className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center font-mono text-xl font-bold tracking-[0.45em] text-slate-900 placeholder:tracking-[0.45em] placeholder:text-slate-300 transition-colors focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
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

            <button
              type="submit"
              disabled={isVerifyingPin}
              className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
            >
              {isVerifyingPin ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Verifying &amp; Locking Email...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Verify PIN &amp; Login</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={isVerifyingPin || isCheckingLock}
                onClick={() => {
                  setPendingChallenge(null);
                  setPinInput('');
                  setError('');
                }}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Change Email / Uni</span>
              </button>

              <button
                type="button"
                disabled={isVerifyingPin || isCheckingLock}
                onClick={() =>
                  void startPinChallenge(pendingChallenge.university, pendingChallenge.email)
                }
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resend PIN</span>
              </button>
            </div>
          </form>
        )}

        {/* Easy-to-remove 1-click Auto Login button */}
        <PresentationAutoLoginPanel
          universities={universities}
          selectedUniId={selectedUniId}
          isLoading={isLoading}
          onAutoGuestLogin={onLogin}
        />
      </motion.div>

      {/* Logout Confirmation Toast */}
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
            <button
              type="button"
              onClick={onDismissLogoutNotice}
              aria-label="Dismiss notification"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
