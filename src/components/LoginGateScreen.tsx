import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { PortalSession } from '../App';
import {
  checkEmailLockForUniversity,
  formatLockedEmailBanner,
  generateFourDigitPin,
  isValidEmailFormat,
  lockEmailToUniversity,
  normalizeEmail,
} from '../db/lockedEmails';
import { AccommodationGender, University } from '../db/types';
import { sendVerificationPinEmail } from '../utils/emailPinService';
import { PresentationAutoLoginPanel } from './PresentationAutoLoginPanel';

export interface LoginGateSubmitPayload {
  email: string;
  university: University;
  gender?: AccommodationGender;
  passcode: string;
  isAutoLogin?: boolean;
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
  gender: AccommodationGender;
  passcode: string;
  generatedPin: string;
  isReturningLockedUser: boolean;
  expiresAt: number;
}

const PIN_TTL_MS = 5 * 60 * 1000;

function formatUniversityLabel(u: { uni_name: string; short_code?: string }): string {
  return u.short_code && u.short_code !== u.uni_name.toUpperCase()
    ? `${u.short_code} — ${u.uni_name}`
    : u.uni_name;
}

function resolveUniversityPasscodeGender(
  uni: University,
  rawPasscode: string
): AccommodationGender | null {
  const entered = rawPasscode.trim().toLowerCase();
  if (!entered) return null;
  const maleCode = (uni.malePasscode ?? '').trim().toLowerCase();
  const femaleCode = (uni.femalePasscode ?? '').trim().toLowerCase();
  if (maleCode && entered === maleCode) return 'Male';
  if (femaleCode && entered === femaleCode) return 'Female';
  return null;
}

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
  const initialGuestSession = activeSession?.mode === 'guest' ? activeSession : null;
  const initialMatchedUni = initialGuestSession
    ? universities.find((u) => u.uni_id === initialGuestSession.lockedUniId)
    : undefined;

  const [selectedUniId, setSelectedUniId] = useState<number | ''>(() =>
    initialGuestSession ? initialGuestSession.lockedUniId : ''
  );
  const [uniQuery, setUniQuery] = useState(() =>
    initialGuestSession
      ? initialMatchedUni
        ? formatUniversityLabel(initialMatchedUni)
        : formatUniversityLabel({
            uni_name: initialGuestSession.uniName,
            short_code: initialGuestSession.uniShortCode,
          })
      : ''
  );
  const [isUniDropdownOpen, setIsUniDropdownOpen] = useState(false);
  const [highlightedUniIndex, setHighlightedUniIndex] = useState(-1);
  const [passcode, setPasscode] = useState(() => {
    if (!initialGuestSession || initialGuestSession.isAutoLogin) return '';
    if (initialGuestSession.passcode) return initialGuestSession.passcode;
    if (initialMatchedUni) {
      return initialGuestSession.lockedGender === 'Female'
        ? initialMatchedUni.femalePasscode
        : initialMatchedUni.malePasscode;
    }
    return '';
  });
  const [showPasscode, setShowPasscode] = useState(false);
  const [email, setEmail] = useState(() =>
    initialGuestSession && !initialGuestSession.isAutoLogin ? initialGuestSession.email : ''
  );
  const [error, setError] = useState('');
  const [isCheckingLock, setIsCheckingLock] = useState(false);

  const uniComboboxRef = useRef<HTMLDivElement>(null);

  const formatUniLabel = (u: University) => formatUniversityLabel(u);

  const trimmedUniQuery = uniQuery.trim().toLowerCase();

  const matchingUniversities = useMemo(() => {
    if (!trimmedUniQuery) return [];
    const matches = universities.filter((u) => {
      const name = u.uni_name.toLowerCase();
      const code = (u.short_code || '').toLowerCase();
      const combined = `${code} ${name}`.trim();
      return (
        name.includes(trimmedUniQuery) ||
        code.includes(trimmedUniQuery) ||
        combined.includes(trimmedUniQuery)
      );
    });
    return [...matches].sort((a, b) => {
      const aStarts =
        a.uni_name.toLowerCase().startsWith(trimmedUniQuery) ||
        (a.short_code || '').toLowerCase().startsWith(trimmedUniQuery);
      const bStarts =
        b.uni_name.toLowerCase().startsWith(trimmedUniQuery) ||
        (b.short_code || '').toLowerCase().startsWith(trimmedUniQuery);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
      return a.uni_name.localeCompare(b.uni_name);
    });
  }, [universities, trimmedUniQuery]);

  const matchedPasscodeGender = useMemo(() => {
    if (selectedUniId === '') return null;
    const chosenUni = universities.find((u) => u.uni_id === selectedUniId);
    if (!chosenUni) return null;
    return resolveUniversityPasscodeGender(chosenUni, passcode);
  }, [universities, selectedUniId, passcode]);

  const isMatchingActiveGuestSession =
    activeSession?.mode === 'guest' &&
    !activeSession.isAutoLogin &&
    selectedUniId !== '' &&
    selectedUniId === activeSession.lockedUniId &&
    normalizeEmail(email) === normalizeEmail(activeSession.email) &&
    ((matchedPasscodeGender !== null &&
      matchedPasscodeGender === activeSession.lockedGender) ||
      (activeSession.passcode !== '' &&
        passcode.trim().toLowerCase() === activeSession.passcode.trim().toLowerCase()));

  const [pendingChallenge, setPendingChallenge] = useState<PendingPinChallenge | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);
  const [resendNotice, setResendNotice] = useState('');
  const pinInputRef = useRef<HTMLInputElement>(null);

  // Sync login form state when navigating Back (preserve verified guest credentials) vs Logout (clear all)
  useEffect(() => {
    if (activeSession?.mode === 'guest') {
      const matched = universities.find((u) => u.uni_id === activeSession.lockedUniId);
      setSelectedUniId(activeSession.lockedUniId);
      setUniQuery(
        matched
          ? formatUniversityLabel(matched)
          : formatUniversityLabel({
              uni_name: activeSession.uniName,
              short_code: activeSession.uniShortCode,
            })
      );
      if (activeSession.isAutoLogin) {
        setPasscode('');
        setEmail('');
      } else {
        setPasscode(
          activeSession.passcode ||
            (matched
              ? activeSession.lockedGender === 'Female'
                ? matched.femalePasscode
                : matched.malePasscode
              : '')
        );
        setEmail(activeSession.email);
      }
      setShowPasscode(false);
      setIsUniDropdownOpen(false);
      setHighlightedUniIndex(-1);
      setPendingChallenge(null);
      setPinInput('');
      setResendNotice('');
      setError('');
    } else {
      setSelectedUniId('');
      setUniQuery('');
      setPasscode('');
      setShowPasscode(false);
      setEmail('');
      setIsUniDropdownOpen(false);
      setHighlightedUniIndex(-1);
      setPendingChallenge(null);
      setPinInput('');
      setResendNotice('');
      setError('');
    }
  }, [activeSession]);

  // Close university dropdown when clicking outside
  useEffect(() => {
    if (!isUniDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (uniComboboxRef.current && !uniComboboxRef.current.contains(e.target as Node)) {
        setIsUniDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isUniDropdownOpen]);

  // Clear selection if chosen university was removed in Firebase (after initial load)
  useEffect(() => {
    if (isLoading || universities.length === 0) return;
    if (selectedUniId !== '' && !universities.some((u) => u.uni_id === selectedUniId)) {
      setSelectedUniId('');
      setUniQuery('');
    }
    if (
      pendingChallenge &&
      !universities.some((u) => u.uni_id === pendingChallenge.university.uni_id)
    ) {
      setPendingChallenge(null);
      setPinInput('');
    }
  }, [isLoading, universities, selectedUniId, pendingChallenge]);

  useEffect(() => {
    if (pendingChallenge) {
      const timer = setTimeout(() => {
        pinInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [pendingChallenge]);

  const startPinChallenge = async (
    targetUni: University,
    rawEmail: string,
    resolvedGender: AccommodationGender,
    resolvedPasscode: string
  ) => {
    if (isCheckingLock) return;
    const normalized = normalizeEmail(rawEmail);

    if (!normalized || !isValidEmailFormat(normalized)) {
      setError('Please enter a valid personal email address.');
      return;
    }

    // If this exact email + university + gender is already verified in the active session, resume immediately without a new PIN
    if (
      activeSession &&
      activeSession.mode === 'guest' &&
      !activeSession.isAutoLogin &&
      normalizeEmail(activeSession.email) === normalized &&
      activeSession.lockedUniId === targetUni.uni_id &&
      activeSession.lockedGender === resolvedGender &&
      onResumeSession
    ) {
      setError('');
      onResumeSession();
      return;
    }

    setIsCheckingLock(true);
    setError('');
    setResendNotice('');
    try {
      const lockCheck = await checkEmailLockForUniversity(
        normalized,
        targetUni.uni_id,
        resolvedGender
      );

      if (lockCheck.status === 'locked_other') {
        setError(formatLockedEmailBanner(lockCheck.record));
        return;
      }

      const generatedPin = generateFourDigitPin();
      const emailRes = await sendVerificationPinEmail({
        toEmail: normalized,
        pinCode: generatedPin,
        universityName: targetUni.uni_name,
      });

      if (!emailRes.ok) {
        setError(emailRes.error);
        return;
      }

      const isResend =
        pendingChallenge !== null &&
        pendingChallenge.email === normalized &&
        pendingChallenge.university.uni_id === targetUni.uni_id &&
        pendingChallenge.gender === resolvedGender;

      setPendingChallenge({
        email: normalized,
        university: targetUni,
        gender: resolvedGender,
        passcode: resolvedPasscode.trim(),
        generatedPin,
        isReturningLockedUser: lockCheck.status === 'locked_same',
        expiresAt: Date.now() + PIN_TTL_MS,
      });
      setPinInput('');
      if (isResend) {
        setResendNotice(`A new 4-digit PIN has been sent to ${normalized}.`);
      }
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

  const handleSelectUniversity = (uni: University) => {
    setSelectedUniId(uni.uni_id);
    setUniQuery(formatUniLabel(uni));
    setIsUniDropdownOpen(false);
    setHighlightedUniIndex(-1);
    if (error) setError('');
  };

  const handleRequestPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isMatchingActiveGuestSession && onResumeSession) {
      setError('');
      onResumeSession();
      return;
    }
    if (selectedUniId === '') {
      setError(
        trimmedUniQuery
          ? 'Please select a valid university from the matching suggestions.'
          : 'Please type and select your University first.'
      );
      return;
    }
    const chosenUni = universities.find((u) => u.uni_id === selectedUniId);
    if (!chosenUni) {
      setError('Selected university is no longer available. Please choose another.');
      return;
    }
    const resolvedGender = resolveUniversityPasscodeGender(chosenUni, passcode);
    if (!resolvedGender) {
      setError('Invalid passcode for the selected university.');
      return;
    }
    await startPinChallenge(chosenUni, email, resolvedGender, passcode);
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
        pendingChallenge.university,
        pendingChallenge.gender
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
        gender: pendingChallenge.gender,
        passcode: pendingChallenge.passcode,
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
          <div className="flex h-13 w-13 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            <img
              src="/assets/aistudio/logo_1c7b3ae3.jpeg"
              alt="BAUST Logo"
              className="h-full w-full object-contain"
            />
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

        {!pendingChallenge ? (
          /* Step 1: University Selection + Personal Email + /Locked_Emails Check */
          <form onSubmit={(e) => void handleRequestPinSubmit(e)} noValidate className="mt-6 space-y-4">
            {/* Searchable University Autocomplete Combobox */}
            <div ref={uniComboboxRef} className="relative">
              <label
                htmlFor="portal-login-university"
                className="block text-xs font-semibold text-slate-700"
              >
                University
              </label>
              <div className="relative mt-1.5">
                <input
                  id="portal-login-university"
                  type="text"
                  role="combobox"
                  aria-expanded={isUniDropdownOpen && trimmedUniQuery.length > 0 && selectedUniId === ''}
                  aria-controls="portal-login-university-listbox"
                  aria-autocomplete="list"
                  autoComplete="off"
                  value={uniQuery}
                  onFocus={() => {
                    if (trimmedUniQuery.length > 0 && selectedUniId === '') {
                      setIsUniDropdownOpen(true);
                    }
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setUniQuery(nextVal);
                    setSelectedUniId('');
                    setHighlightedUniIndex(0);
                    setIsUniDropdownOpen(nextVal.trim().length > 0);
                    if (error) setError('');
                  }}
                  onKeyDown={(e) => {
                    if (!isUniDropdownOpen || trimmedUniQuery.length === 0 || selectedUniId !== '') {
                      return;
                    }
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (matchingUniversities.length > 0) {
                        setHighlightedUniIndex((prev) =>
                          prev < matchingUniversities.length - 1 ? prev + 1 : 0
                        );
                      }
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      if (matchingUniversities.length > 0) {
                        setHighlightedUniIndex((prev) =>
                          prev > 0 ? prev - 1 : matchingUniversities.length - 1
                        );
                      }
                    } else if (e.key === 'Enter') {
                      if (
                        highlightedUniIndex >= 0 &&
                        highlightedUniIndex < matchingUniversities.length
                      ) {
                        e.preventDefault();
                        handleSelectUniversity(matchingUniversities[highlightedUniIndex]);
                      }
                    } else if (e.key === 'Escape') {
                      setIsUniDropdownOpen(false);
                    }
                  }}
                  placeholder={
                    isLoading
                      ? 'Loading universities from Firebase...'
                      : universities.length === 0
                        ? 'No universities available'
                        : 'Type your university name...'
                  }
                  className={`block min-h-[46px] w-full rounded-xl border py-2.5 pl-3.5 pr-11 text-sm transition-colors focus:outline-none focus:ring-2 ${
                    selectedUniId !== ''
                      ? 'border-[#2563EB] bg-blue-50/45 font-bold text-[#0B136B] focus:border-[#2563EB] focus:ring-blue-600/20'
                      : 'border-slate-300 bg-white font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-blue-600/20'
                  }`}
                />

                {uniQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUniQuery('');
                      setSelectedUniId('');
                      setIsUniDropdownOpen(false);
                      setHighlightedUniIndex(-1);
                      if (error) setError('');
                    }}
                    title={selectedUniId !== '' ? 'University selected (click to clear)' : 'Clear search'}
                    aria-label="Clear university search"
                    className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-xl text-slate-400 transition-colors hover:text-slate-700"
                  >
                    {selectedUniId !== '' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                    ) : (
                      <X className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400"
                  >
                    <Search className="h-4 w-4" />
                  </span>
                )}
              </div>

              {isUniDropdownOpen && trimmedUniQuery.length > 0 && selectedUniId === '' && (
                <div
                  id="portal-login-university-listbox"
                  role="listbox"
                  aria-label="Matching Universities"
                  className="absolute z-30 mt-1.5 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10"
                >
                  {isLoading ? (
                    <div className="px-3.5 py-3 text-xs font-medium text-slate-500">
                      Loading universities from Firebase...
                    </div>
                  ) : matchingUniversities.length === 0 ? (
                    <div className="px-3.5 py-3 text-xs font-semibold text-slate-500">
                      No matching university found
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {matchingUniversities.map((u, idx) => {
                        const isHighlighted = idx === highlightedUniIndex;
                        return (
                          <button
                            key={u.uni_id}
                            type="button"
                            role="option"
                            aria-selected={isHighlighted}
                            onMouseEnter={() => setHighlightedUniIndex(idx)}
                            onClick={() => handleSelectUniversity(u)}
                            className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3.5 py-3 text-left text-xs transition-colors ${
                              isHighlighted
                                ? 'bg-[#2563EB] text-white shadow-xs'
                                : 'text-slate-800 hover:bg-blue-50 hover:text-[#0B136B]'
                            }`}
                          >
                            <span
                              className={`font-bold leading-snug ${
                                isHighlighted ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              {u.uni_name}
                            </span>
                            {u.short_code && (
                              <span
                                className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                                  isHighlighted
                                    ? 'border border-white/25 bg-white/20 text-white'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {u.short_code}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* University Passcode Field */}
            <div>
              <label
                htmlFor="portal-login-passcode"
                className="block text-xs font-semibold text-slate-700"
              >
                University Passcode
              </label>
              <div className="relative mt-1.5">
                <input
                  id="portal-login-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  autoComplete="off"
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Enter your university gender passcode"
                  className="block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                  className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-xl text-slate-400 transition-colors hover:text-slate-700"
                >
                  {showPasscode ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Use the Male or Female passcode provided by your organizer.
              </p>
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
                  Once verified, your email is permanently locked to your chosen university and
                  gender.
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
              ) : isMatchingActiveGuestSession ? (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Continue to Portal</span>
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
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-2 py-0.5 text-[11px] font-bold text-white">
                    {pendingChallenge.university.short_code || 'University'}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                      pendingChallenge.gender === 'Male'
                        ? 'bg-indigo-100 text-indigo-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {pendingChallenge.gender} Wing
                  </span>
                </div>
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

            {/* Inbox Check Status Banner (Never reveal the PIN on screen) */}
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-950"
            >
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
              <div>
                <p className="font-semibold">Verification PIN Sent to Your Email</p>
                <p className="mt-0.5 leading-relaxed text-emerald-900">
                  {resendNotice ||
                    `Please check the inbox (and spam folder) for ${pendingChallenge.email} to retrieve your 4-digit PIN.`}
                </p>
              </div>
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
                  setResendNotice('');
                  setError('');
                }}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Change Email / Uni</span>
              </button>

              <button
                type="button"
                disabled={isVerifyingPin || isCheckingLock}
                onClick={() =>
                  void startPinChallenge(
                    pendingChallenge.university,
                    pendingChallenge.email,
                    pendingChallenge.gender,
                    pendingChallenge.passcode
                  )
                }
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 disabled:opacity-50"
              >
                {isCheckingLock ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isCheckingLock ? 'Sending...' : 'Resend PIN'}</span>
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
