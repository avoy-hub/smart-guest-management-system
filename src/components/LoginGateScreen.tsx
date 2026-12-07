import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { PortalSession } from '../App';
import { useNavHistory } from '../context/NavHistoryContext';
import {
  AuthorizedAdminEntry,
  findAuthorizedAdminEntry,
} from '../db/authorizedAdmins';
import {
  findEmailLockInRtdb,
  formatLockedEmailBanner,
  generateFourDigitPin,
  isValidEmailFormat,
  lockEmailToUniversity,
  LockedEmailRecord,
  normalizeEmail,
  saveVerifiedGuestAfterOtp,
} from '../db/lockedEmails';
import { AccommodationGender, University } from '../db/types';
import { sendVerificationPinEmail } from '../utils/emailPinService';

export interface LoginGateSubmitPayload {
  name?: string;
  email: string;
  university: University;
  gender?: AccommodationGender;
  passcode: string;
  isAdminPreview?: boolean;
}

interface LoginGateScreenProps {
  universities: University[];
  isLoading?: boolean;
  dbError?: string | null;
  activeSession?: PortalSession | null;
  onLogin: (payload: LoginGateSubmitPayload) => void;
  onAdminLogin?: () => void;
  showContinueToAdminLogin?: boolean;
  onContinueToAdminLogin?: () => void;
  logoutNotice: boolean;
  onDismissLogoutNotice: () => void;
}

interface PendingOtpChallenge {
  name: string;
  email: string;
  university: University;
  generatedPin: string;
  expiresAt: number;
  isAdminUniversal?: boolean;
}

interface VerifiedStep2Context {
  name: string;
  email: string;
  university: University;
  lockedGender?: AccommodationGender;
  isAdminUniversal?: boolean;
}

const PIN_TTL_MS = 5 * 60 * 1000;

function formatUniversityLabel(u: { uni_name: string; short_code?: string }): string {
  return u.short_code && u.short_code !== u.uni_name.toUpperCase()
    ? `${u.short_code} — ${u.uni_name}`
    : u.uni_name;
}

export const LoginGateScreen: React.FC<LoginGateScreenProps> = ({
  universities,
  isLoading = false,
  dbError = null,
  activeSession = null,
  onLogin,
  onAdminLogin,
  onContinueToAdminLogin,
  logoutNotice,
  onDismissLogoutNotice,
}) => {
  const initialGuestSession = activeSession?.mode === 'guest' ? activeSession : null;
  const initialMatchedUni = initialGuestSession
    ? universities.find((u) => u.uni_id === initialGuestSession.lockedUniId)
    : undefined;

  // Step 1 fields: Name -> Email -> University -> inline 4-digit OTP
  const [fullName, setFullName] = useState(() =>
    initialGuestSession ? (initialGuestSession.name ?? '') : ''
  );
  const [email, setEmail] = useState(() =>
    initialGuestSession ? initialGuestSession.email : ''
  );
  const [selectedUniId, setSelectedUniId] = useState<number | ''>(() =>
    initialGuestSession ? initialGuestSession.lockedUniId : ''
  );

  // Lock status from Firebase RTDB verified_guests/{sanitizedEmail} & Admin check in authorized_admins
  const [lockedRecord, setLockedRecord] = useState<LockedEmailRecord | null>(null);
  const [matchedAdminEntry, setMatchedAdminEntry] = useState<AuthorizedAdminEntry | null>(null);
  const [isLookingUpEmail, setIsLookingUpEmail] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);

  // Inline Step 1 4-digit OTP verification
  const [pendingOtp, setPendingOtp] = useState<PendingOtpChallenge | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [resendNotice, setResendNotice] = useState('');

  // Step 2: Gender selection + Passcode + Login
  const [step2Context, setStep2Context] = useState<VerifiedStep2Context | null>(null);
  const [selectedGender, setSelectedGender] = useState<AccommodationGender | ''>(() =>
    initialGuestSession?.lockedGender ?? ''
  );
  const [passcode, setPasscode] = useState(() => {
    if (!initialGuestSession) return '';
    if (initialGuestSession.passcode) return initialGuestSession.passcode;
    if (initialMatchedUni) {
      return initialGuestSession.lockedGender === 'Female'
        ? initialMatchedUni.femalePasscode
        : initialMatchedUni.malePasscode;
    }
    return '';
  });
  const [showPasscode, setShowPasscode] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [error, setError] = useState('');

  const pinInputRef = useRef<HTMLInputElement>(null);
  const passcodeInputRef = useRef<HTMLInputElement>(null);
  const lastLookedUpEmailRef = useRef<string>('');
  const emailLookupCounterRef = useRef(0);
  const otpLayerTokenRef = useRef<number | undefined>(undefined);
  const step2LayerTokenRef = useRef<number | undefined>(undefined);
  const { pushLayer, replaceTopLayer, dismissLayer, requestStepBack } = useNavHistory();

  const sortedUniversities = useMemo(
    () => [...universities].sort((a, b) => a.uni_name.localeCompare(b.uni_name)),
    [universities]
  );

  const isAuthorizedAdminActive =
    matchedAdminEntry !== null &&
    normalizeEmail(email) === normalizeEmail(matchedAdminEntry.record.email);

  const isUniversityLocked =
    !isAuthorizedAdminActive &&
    lockedRecord !== null &&
    normalizeEmail(email) === normalizeEmail(lockedRecord.email);

  // Sync form state when returning via Back button vs Logging Out
  useEffect(() => {
    if (activeSession?.mode === 'guest') {
      const matched = universities.find((u) => u.uni_id === activeSession.lockedUniId);
      setSelectedUniId(activeSession.lockedUniId);
      setFullName(activeSession.name ?? '');
      setEmail(activeSession.email);
      setSelectedGender(activeSession.lockedGender ?? '');
      setPasscode(
        activeSession.passcode ||
          (matched
            ? activeSession.lockedGender === 'Female'
              ? matched.femalePasscode
              : matched.malePasscode
            : '')
      );
      setStep2Context(null);
      setPendingOtp(null);
      setPinInput('');
      setResendNotice('');
      setShowPasscode(false);
      setError('');
    } else {
      setFullName('');
      setEmail('');
      setSelectedUniId('');
      setLockedRecord(null);
      setMatchedAdminEntry(null);
      lastLookedUpEmailRef.current = '';
      setPendingOtp(null);
      setPinInput('');
      setResendNotice('');
      setStep2Context(null);
      setSelectedGender('');
      setPasscode('');
      setShowPasscode(false);
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession]);

  // Clear selection if chosen university was deleted from Firebase
  useEffect(() => {
    if (isLoading || universities.length === 0) return;
    if (selectedUniId !== '' && !universities.some((u) => u.uni_id === selectedUniId)) {
      setSelectedUniId('');
    }
    if (pendingOtp && !universities.some((u) => u.uni_id === pendingOtp.university.uni_id)) {
      setPendingOtp(null);
      setPinInput('');
      dismissLayer('login-otp', otpLayerTokenRef.current);
      otpLayerTokenRef.current = undefined;
    }
    if (step2Context && !universities.some((u) => u.uni_id === step2Context.university.uni_id)) {
      setStep2Context(null);
      dismissLayer('login-step2', step2LayerTokenRef.current);
      step2LayerTokenRef.current = undefined;
    }
  }, [isLoading, universities, selectedUniId, pendingOtp, step2Context, dismissLayer]);

  useEffect(() => {
    if (pendingOtp) {
      const timer = setTimeout(() => {
        pinInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [pendingOtp]);

  useEffect(() => {
    if (step2Context) {
      const timer = setTimeout(() => {
        passcodeInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [step2Context]);

  const applyLockedRecordToStep1 = (record: LockedEmailRecord) => {
    setLockedRecord(record);
    if (record.name && !fullName.trim()) {
      setFullName(record.name);
    } else if (record.name) {
      setFullName(record.name);
    }
    setSelectedUniId(record.uni_id);
    if (record.gender) {
      setSelectedGender(record.gender);
    }
  };

  // Auto-check authorized_admins first, then verified_guests/{sanitizedEmail} when a valid email is entered
  const runEmailLockLookup = async (rawEmail: string, autoFillUniversity: boolean) => {
    const normalized = normalizeEmail(rawEmail);
    if (!normalized || !isValidEmailFormat(normalized)) {
      return null;
    }
    if (lastLookedUpEmailRef.current === normalized) {
      if (matchedAdminEntry && normalizeEmail(matchedAdminEntry.record.email) === normalized) {
        return null;
      }
      if (lockedRecord && normalizeEmail(lockedRecord.email) === normalized) {
        return lockedRecord;
      }
    }

    const requestId = ++emailLookupCounterRef.current;
    setIsLookingUpEmail(true);
    try {
      // 1. Check active Authorized Admins first (Universal Guest View bypasses verified_guests locks)
      const adminEntry = await findAuthorizedAdminEntry(normalized);
      if (requestId !== emailLookupCounterRef.current) {
        return null;
      }

      if (adminEntry) {
        lastLookedUpEmailRef.current = normalized;
        setMatchedAdminEntry(adminEntry);
        setLockedRecord(null);
        if (autoFillUniversity && !fullName.trim() && adminEntry.record.name) {
          setFullName(adminEntry.record.name);
        }
        return null;
      }

      setMatchedAdminEntry(null);

      // 2. Non-admin guest: check permanent lock in verified_guests/{sanitizedEmail}
      const found = await findEmailLockInRtdb(normalized);
      if (requestId !== emailLookupCounterRef.current) {
        return null;
      }
      lastLookedUpEmailRef.current = normalized;

      if (!found) {
        setLockedRecord(null);
        return null;
      }

      const record = found.record;
      setLockedRecord(record);

      if (autoFillUniversity) {
        // If the user hadn't chosen a different university yet, auto-fill & lock their saved Name + University
        if (selectedUniId === '' || selectedUniId === record.uni_id) {
          applyLockedRecordToStep1(record);
        } else {
          setError(
            `${formatLockedEmailBanner(record)} You cannot select a different university with this email.`
          );
        }
      }
      return record;
    } catch {
      return null;
    } finally {
      if (requestId === emailLookupCounterRef.current) {
        setIsLookingUpEmail(false);
      }
    }
  };

  useEffect(() => {
    const normalized = normalizeEmail(email);
    if (!normalized || !isValidEmailFormat(normalized) || pendingOtp || step2Context) {
      return undefined;
    }
    if (lastLookedUpEmailRef.current === normalized) {
      return undefined;
    }
    const timer = setTimeout(() => {
      void runEmailLockLookup(normalized, true);
    }, 380);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email, pendingOtp, step2Context]);

  const handleUniversityDropdownChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const raw = e.target.value;
    const nextUniId = raw === '' ? '' : Number(raw);
    if (isUniversityLocked && lockedRecord && nextUniId !== lockedRecord.uni_id) {
      setError(
        `${formatLockedEmailBanner(lockedRecord)} You cannot switch to a different university.`
      );
      return;
    }
    setSelectedUniId(nextUniId);
    if (error) setError('');
  };

  const resolveUniversityForRecord = (record: LockedEmailRecord): University => {
    const matched = universities.find((u) => u.uni_id === record.uni_id);
    if (matched) return matched;
    return {
      uni_id: record.uni_id,
      uni_name: record.uni_name || `University #${record.uni_id}`,
      short_code: record.short_code || '',
      malePasscode: '',
      femalePasscode: '',
    };
  };

  const sendOtpForNewGuest = async (
    trimmedName: string,
    normalizedEmail: string,
    chosenUni: University,
    isAdminUniversal = false
  ) => {
    const generatedPin = generateFourDigitPin();
    const emailRes = await sendVerificationPinEmail({
      toEmail: normalizedEmail,
      pinCode: generatedPin,
      universityName: chosenUni.uni_name,
    });

    if (!emailRes.ok) {
      setError(emailRes.error);
      return;
    }

    const isResend =
      pendingOtp !== null &&
      pendingOtp.email === normalizedEmail &&
      pendingOtp.university.uni_id === chosenUni.uni_id;

    setPendingOtp({
      name: trimmedName,
      email: normalizedEmail,
      university: chosenUni,
      generatedPin,
      expiresAt: Date.now() + PIN_TTL_MS,
      ...(isAdminUniversal ? { isAdminUniversal: true } : {}),
    });
    if (!pendingOtp) {
      otpLayerTokenRef.current = pushLayer('login-otp', () => {
        otpLayerTokenRef.current = undefined;
        setPendingOtp(null);
        setPinInput('');
        setResendNotice('');
        setError('');
      });
    }
    setPinInput('');
    setResendNotice(
      isResend ? `A new 4-digit OTP code has been sent to ${normalizedEmail}.` : ''
    );
  };

  // Step 1 Submit: Check authorized_admins first (Universal Access), otherwise check verified_guests lock or send 4-digit OTP
  const handleStep1Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingOtp || isLookingUpEmail) return;

    const trimmedName = fullName.trim();
    const normalizedEmail = normalizeEmail(email);

    if (!trimmedName) {
      setError('Please enter your Full Name.');
      return;
    }

    if (!normalizedEmail || !isValidEmailFormat(normalizedEmail)) {
      setError('Please enter a valid Personal Email address.');
      return;
    }

    setIsSendingOtp(true);
    setError('');
    setResendNotice('');

    try {
      // 1. Check active Authorized Admins first (Universal Guest View bypasses verified_guests locks)
      const adminEntry = await findAuthorizedAdminEntry(normalizedEmail);
      if (adminEntry) {
        setMatchedAdminEntry(adminEntry);
        setLockedRecord(null);
        lastLookedUpEmailRef.current = normalizedEmail;

        if (selectedUniId === '') {
          setError('Please select any University from the dropdown to preview.');
          return;
        }

        const chosenUni = universities.find((u) => u.uni_id === selectedUniId);
        if (!chosenUni) {
          setError('Selected university is no longer available. Please choose another.');
          return;
        }

        await sendOtpForNewGuest(trimmedName, normalizedEmail, chosenUni, true);
        return;
      }

      setMatchedAdminEntry(null);

      // 2. Non-admin guest: check Firebase Realtime Database verified_guests/{sanitizedEmail}
      const existing = await findEmailLockInRtdb(normalizedEmail);

      if (existing) {
        const record = existing.record;
        setLockedRecord(record);
        lastLookedUpEmailRef.current = normalizedEmail;

        // Block if the user attempted to pick a different university
        if (selectedUniId !== '' && selectedUniId !== record.uni_id) {
          setError(
            `${formatLockedEmailBanner(record)} Please use your locked university (${record.uni_name}) or a different email.`
          );
          return;
        }

        const lockedUni = resolveUniversityForRecord(record);
        if (!universities.some((u) => u.uni_id === record.uni_id)) {
          setError('Your registered university is currently unavailable. Please contact an organizer.');
          return;
        }

        const effectiveName = record.name?.trim() || trimmedName;
        applyLockedRecordToStep1(record);

        if (record.gender) {
          setSelectedGender(record.gender);
        } else {
          setSelectedGender('');
        }

        setStep2Context({
          name: effectiveName,
          email: normalizedEmail,
          university: lockedUni,
          ...(record.gender ? { lockedGender: record.gender } : {}),
        });
        step2LayerTokenRef.current = pushLayer('login-step2', () => {
          step2LayerTokenRef.current = undefined;
          setStep2Context(null);
          setPasscode('');
          setShowPasscode(false);
          setError('');
        });
        return;
      }

      // New guest: must select a university before sending OTP
      if (selectedUniId === '') {
        setError('Please select your University from the dropdown.');
        return;
      }

      const chosenUni = universities.find((u) => u.uni_id === selectedUniId);
      if (!chosenUni) {
        setError('Selected university is no longer available. Please choose another.');
        return;
      }

      await sendOtpForNewGuest(trimmedName, normalizedEmail, chosenUni, false);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Unable to verify email lock in Firebase: ${err.message}`
          : 'Unable to check Firebase email lock status. Please try again.'
      );
    } finally {
      setIsSendingOtp(false);
    }
  };

  // Step 1 Inline OTP Verify: Admins bypass verified_guests write; regular guests persist Name/Email/University in RTDB
  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingOtp || isVerifyingOtp) return;

    const cleanPin = pinInput.replace(/\D/g, '').trim();
    if (cleanPin.length !== 4) {
      setError('Please enter the 4-digit OTP code sent to your email.');
      return;
    }

    if (Date.now() > pendingOtp.expiresAt) {
      setError('Your 4-digit OTP has expired. Please click "Resend OTP" to get a new code.');
      return;
    }

    if (cleanPin !== pendingOtp.generatedPin) {
      setError('Incorrect 4-digit OTP code. Please check your email and try again.');
      return;
    }

    setIsVerifyingOtp(true);
    setError('');

    try {
      // Re-verify live admin authorization in case they left authorized_admins before OTP submit
      const activeAdmin = await findAuthorizedAdminEntry(pendingOtp.email);
      if (activeAdmin) {
        setMatchedAdminEntry(activeAdmin);
        setLockedRecord(null);
        lastLookedUpEmailRef.current = activeAdmin.record.email;
        setPendingOtp(null);
        otpLayerTokenRef.current = undefined;
        setPinInput('');
        setResendNotice('');
        setSelectedGender('');
        setStep2Context({
          name: pendingOtp.name || activeAdmin.record.name || 'Authorized Admin',
          email: activeAdmin.record.email,
          university: pendingOtp.university,
          isAdminUniversal: true,
        });
        step2LayerTokenRef.current = replaceTopLayer('login-otp', 'login-step2', () => {
          step2LayerTokenRef.current = undefined;
          setStep2Context(null);
          setPasscode('');
          setShowPasscode(false);
          setError('');
        });
        return;
      }

      setMatchedAdminEntry(null);

      const saveRes = await saveVerifiedGuestAfterOtp(
        pendingOtp.name,
        pendingOtp.email,
        pendingOtp.university
      );
      if (!saveRes.ok) {
        setError(saveRes.error);
        setPendingOtp(null);
        setPinInput('');
        dismissLayer('login-otp', otpLayerTokenRef.current);
        otpLayerTokenRef.current = undefined;
        return;
      }

      const savedRecord = saveRes.record;
      setLockedRecord(savedRecord);
      lastLookedUpEmailRef.current = savedRecord.email;
      setPendingOtp(null);
      otpLayerTokenRef.current = undefined;
      setPinInput('');
      setResendNotice('');

      if (savedRecord.gender) {
        setSelectedGender(savedRecord.gender);
      } else {
        setSelectedGender('');
      }

      setStep2Context({
        name: savedRecord.name || pendingOtp.name,
        email: savedRecord.email,
        university: pendingOtp.university,
        ...(savedRecord.gender ? { lockedGender: savedRecord.gender } : {}),
      });
      step2LayerTokenRef.current = replaceTopLayer('login-otp', 'login-step2', () => {
        step2LayerTokenRef.current = undefined;
        setStep2Context(null);
        setPasscode('');
        setShowPasscode(false);
        setError('');
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? `Failed to store verified guest in Firebase: ${err.message}`
          : 'Failed to store verified guest in Firebase. Please try again.'
      );
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleSelectStep2Gender = (gender: AccommodationGender) => {
    if (!step2Context) return;
    if (step2Context.lockedGender && gender !== step2Context.lockedGender) {
      setError(
        `This email is permanently locked to ${step2Context.university.uni_name} (${step2Context.lockedGender}). You cannot switch to ${gender}.`
      );
      return;
    }
    setSelectedGender(gender);
    if (error) setError('');
  };

  // Step 2 Login Submit: Validate Gender + Passcode; admins skip verified_guests lock, regular guests bind permanently
  const handleStep2LoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!step2Context || isLoggingIn) return;

    const activeGender = step2Context.lockedGender ?? selectedGender;
    if (!activeGender) {
      setError('Please select your Gender (Male or Female).');
      return;
    }

    if (step2Context.lockedGender && activeGender !== step2Context.lockedGender) {
      setError(
        `This email is permanently locked to ${step2Context.university.uni_name} (${step2Context.lockedGender}).`
      );
      return;
    }

    const enteredPasscode = passcode.trim();
    if (!enteredPasscode) {
      setError(`Please enter your ${activeGender} University Passcode.`);
      return;
    }

    const expectedPasscode = (
      activeGender === 'Male'
        ? step2Context.university.malePasscode
        : step2Context.university.femalePasscode
    ).trim();

    if (!expectedPasscode) {
      setError(
        `No ${activeGender} passcode is configured for ${step2Context.university.uni_name}. Please contact the organizer.`
      );
      return;
    }

    if (enteredPasscode.toLowerCase() !== expectedPasscode.toLowerCase()) {
      const oppositeGender: AccommodationGender = activeGender === 'Male' ? 'Female' : 'Male';
      const oppositePasscode = (
        oppositeGender === 'Male'
          ? step2Context.university.malePasscode
          : step2Context.university.femalePasscode
      ).trim();

      if (oppositePasscode && enteredPasscode.toLowerCase() === oppositePasscode.toLowerCase()) {
        setError(
          `That passcode is for the ${oppositeGender} Wing. Please enter the ${activeGender} passcode for ${step2Context.university.uni_name}.`
        );
      } else {
        setError(
          `Invalid ${activeGender} passcode for ${step2Context.university.uni_name}.`
        );
      }
      return;
    }

    setIsLoggingIn(true);
    setError('');
    try {
      // Re-check live authorized_admins status right before completing login
      const activeAdmin = await findAuthorizedAdminEntry(step2Context.email);
      if (activeAdmin) {
        onLogin({
          name: step2Context.name || activeAdmin.record.name,
          email: activeAdmin.record.email,
          university: step2Context.university,
          gender: activeGender,
          passcode: enteredPasscode,
          isAdminPreview: true,
        });
        return;
      }

      const lockRes = await lockEmailToUniversity(
        step2Context.email,
        step2Context.university,
        activeGender,
        step2Context.name
      );

      if (!lockRes.ok) {
        setError(lockRes.error);
        return;
      }

      onLogin({
        name: lockRes.record.name || step2Context.name,
        email: lockRes.record.email,
        university: step2Context.university,
        gender: activeGender,
        passcode: enteredPasscode,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? `Failed to complete login in Firebase: ${err.message}`
          : 'Failed to lock your profile in Firebase. Please try again.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAdminButtonClick = onAdminLogin ?? onContinueToAdminLogin;

  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-[linear-gradient(135deg,#064e3b_0%,#0f766e_100%)] px-4 pt-20 pb-8 sm:px-6 sm:py-12">
      {/* Top-right Admin Login Trigger */}
      {handleAdminButtonClick && (
        <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
          <button
            type="button"
            onClick={handleAdminButtonClick}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-white/30 bg-white/[0.12] px-4 py-2 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-200" aria-hidden="true" />
            <span>Admin Login</span>
          </button>
        </div>
      )}

      {/* Subtle atmospheric lighting over Deep Emerald gradient */}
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
        {/* Top Emblem + SMART GUEST Header */}
        <div className="flex items-center justify-center gap-3.5 border-b border-slate-100 pb-5">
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
              GUEST MANAGEMENT PORTAL
            </p>
          </div>
        </div>

        {!step2Context ? (
          /* STEP 1: Full Name, Personal Email, University Selection & Inline 4-Digit OTP */
          <div className="mt-5 space-y-4">
            <form onSubmit={(e) => void handleStep1Submit(e)} noValidate className="space-y-4">
              {/* 1. Full Name */}
              <div>
                <label
                  htmlFor="portal-login-name"
                  className="block text-[13px] font-bold! text-[#0f172a]"
                >
                  Full Name
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="portal-login-name"
                    type="text"
                    autoComplete="name"
                    readOnly={Boolean(pendingOtp) || Boolean(isUniversityLocked && lockedRecord?.name)}
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Enter your full name"
                    className={`block min-h-[46px] w-full rounded-xl border py-2.5 pl-3.5 pr-11 text-sm transition-colors focus:outline-none focus:ring-2 ${
                      pendingOtp || (isUniversityLocked && lockedRecord?.name)
                        ? 'border-emerald-200 bg-emerald-50/40 font-semibold text-[#064e3b]'
                        : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:ring-emerald-600/20'
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400"
                  >
                    <User className="h-4 w-4" />
                  </span>
                </div>
              </div>

              {/* 2. Personal Email */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="portal-login-email"
                    className="block text-[13px] font-bold! text-[#0f172a]"
                  >
                    Personal Email
                  </label>
                  {isUniversityLocked && !pendingOtp && (
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('');
                        setLockedRecord(null);
                        lastLookedUpEmailRef.current = '';
                        setSelectedUniId('');
                        setSelectedGender('');
                        setError('');
                      }}
                      className="cursor-pointer text-[11px] font-semibold text-[#059669] hover:underline"
                    >
                      Use another email
                    </button>
                  )}
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="portal-login-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    readOnly={Boolean(pendingOtp)}
                    value={email}
                    onBlur={() => {
                      if (!pendingOtp && isValidEmailFormat(email)) {
                        void runEmailLockLookup(email, true);
                      }
                    }}
                    onChange={(e) => {
                      const nextEmail = e.target.value;
                      setEmail(nextEmail);
                      if (
                        lockedRecord &&
                        normalizeEmail(nextEmail) !== normalizeEmail(lockedRecord.email)
                      ) {
                        setLockedRecord(null);
                        lastLookedUpEmailRef.current = '';
                        setSelectedGender('');
                      }
                      if (
                        matchedAdminEntry &&
                        normalizeEmail(nextEmail) !== normalizeEmail(matchedAdminEntry.record.email)
                      ) {
                        setMatchedAdminEntry(null);
                        lastLookedUpEmailRef.current = '';
                      }
                      if (error) setError('');
                    }}
                    placeholder="Enter your personal email"
                    className={`block min-h-[46px] w-full rounded-xl border py-2.5 pl-3.5 pr-11 text-sm transition-colors focus:outline-none focus:ring-2 ${
                      pendingOtp
                        ? 'border-emerald-200 bg-emerald-50/40 font-medium text-[#064e3b]'
                        : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:ring-emerald-600/20'
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400"
                  >
                    {isLookingUpEmail ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#059669]" />
                    ) : (
                      <Mail className="h-4 w-4" />
                    )}
                  </span>
                </div>
              </div>

              {/* 3. University Selection Dropdown */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="portal-login-university"
                    className="block text-[13px] font-bold! text-[#0f172a]"
                  >
                    University
                  </label>
                  {isUniversityLocked && lockedRecord && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669]">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      <span>Locked</span>
                    </span>
                  )}
                </div>
                <div className="relative mt-1.5">
                  <select
                    id="portal-login-university"
                    value={selectedUniId}
                    disabled={
                      Boolean(pendingOtp) ||
                      isUniversityLocked ||
                      isLoading ||
                      universities.length === 0
                    }
                    onChange={handleUniversityDropdownChange}
                    className={`block min-h-[46px] w-full appearance-none rounded-xl border py-2.5 pl-3.5 pr-11 text-sm transition-colors focus:outline-none focus:ring-2 ${
                      isUniversityLocked
                        ? 'cursor-not-allowed border-[#059669] bg-emerald-50/70 font-bold text-[#064e3b]'
                        : selectedUniId !== ''
                          ? 'cursor-pointer border-[#059669] bg-emerald-50/45 font-bold text-[#064e3b] focus:border-[#059669] focus:ring-emerald-600/20'
                          : 'cursor-pointer border-slate-300 bg-white font-normal text-slate-900 focus:border-[#059669] focus:ring-emerald-600/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400'
                    }`}
                  >
                    <option value="">
                      {isLoading
                        ? 'Loading universities from Firebase...'
                        : universities.length === 0
                          ? 'No universities available'
                          : '-- Select your university --'}
                    </option>
                    {sortedUniversities.map((u) => (
                      <option key={u.uni_id} value={u.uni_id}>
                        {formatUniversityLabel(u)}
                      </option>
                    ))}
                  </select>

                  {isUniversityLocked ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (lockedRecord) {
                          setError(
                            `${formatLockedEmailBanner(lockedRecord)} You cannot change the registered university.`
                          );
                        }
                      }}
                      title="University permanently locked to verified email"
                      aria-label="University locked"
                      className="absolute inset-y-0 right-0 flex w-11 cursor-not-allowed items-center justify-center rounded-r-xl text-[#059669]"
                    >
                      <Lock className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </span>
                  )}
                </div>
              </div>

              {/* Authorized Admin Universal Guest Access Notice */}
              {isAuthorizedAdminActive && !pendingOtp && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950"
                >
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Admin Universal Guest Access</p>
                    <p className="mt-0.5 leading-relaxed text-emerald-900">
                      Your authorized admin email bypasses permanent locks. Pick any University,
                      verify your OTP, and enter that university&apos;s passcode to preview either
                      wing.
                    </p>
                  </div>
                </div>
              )}

              {/* Permanent Lock Notice when returning verified guest is detected */}
              {isUniversityLocked && lockedRecord && !pendingOtp && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950"
                >
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Verified &amp; Locked Email</p>
                    <p className="mt-0.5 leading-relaxed text-emerald-900">
                      {formatLockedEmailBanner(lockedRecord)} Proceed to Step 2 to enter your
                      passcode.
                    </p>
                  </div>
                </div>
              )}

              {!pendingOtp && (error || dbError) && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>{error || dbError}</span>
                </div>
              )}

              {!pendingOtp && (
                <button
                  type="submit"
                  disabled={isSendingOtp || isLookingUpEmail}
                  className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#047857] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669]"
                >
                  {isSendingOtp ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Checking &amp; Sending OTP...</span>
                    </>
                  ) : isUniversityLocked ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Continue to Passcode &amp; Login</span>
                    </>
                  ) : (
                    <>
                      <Mail className="h-4 w-4" aria-hidden="true" />
                      <span>Send OTP</span>
                    </>
                  )}
                </button>
              )}
            </form>

            {/* Inline 4-Digit OTP Verification Box for New Guests */}
            {pendingOtp && (
              <form
                onSubmit={(e) => void handleVerifyOtpSubmit(e)}
                noValidate
                className="space-y-3.5 rounded-xl border border-emerald-200 bg-emerald-50/75 p-4"
              >
                <div
                  role="status"
                  className="flex items-start gap-2.5 text-xs text-emerald-950"
                >
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">4-Digit OTP Sent</p>
                    <p className="mt-0.5 leading-relaxed text-emerald-900">
                      {resendNotice ||
                        `Enter the 4-digit OTP sent to ${pendingOtp.email} to verify your identity.`}
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="portal-login-pin"
                    className="block text-[13px] font-bold! text-[#0f172a]"
                  >
                    4-Digit OTP Code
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
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center font-mono text-xl font-bold tracking-[0.45em] text-slate-900 placeholder:tracking-[0.45em] placeholder:text-slate-300 transition-colors focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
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
                  disabled={isVerifyingOtp}
                  className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#047857] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669]"
                >
                  {isVerifyingOtp ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Verifying OTP...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Verify OTP &amp; Continue</span>
                    </>
                  )}
                </button>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={isVerifyingOtp || isSendingOtp}
                    onClick={() => {
                      if (!requestStepBack('login-otp')) {
                        setPendingOtp(null);
                        setPinInput('');
                        setResendNotice('');
                        setError('');
                      }
                    }}
                    className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-white/80 hover:text-slate-900 disabled:opacity-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit Details</span>
                  </button>

                  <button
                    type="button"
                    disabled={isVerifyingOtp || isSendingOtp}
                    onClick={async () => {
                      if (!pendingOtp) return;
                      setIsSendingOtp(true);
                      setError('');
                      try {
                        await sendOtpForNewGuest(
                          pendingOtp.name,
                          pendingOtp.email,
                          pendingOtp.university,
                          Boolean(pendingOtp.isAdminUniversal)
                        );
                      } finally {
                        setIsSendingOtp(false);
                      }
                    }}
                    className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#059669] hover:bg-emerald-100/70 disabled:opacity-50"
                  >
                    {isSendingOtp ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{isSendingOtp ? 'Sending...' : 'Resend OTP'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          /* STEP 2: Gender Selection, Passcode & Login */
          <form
            onSubmit={(e) => void handleStep2LoginSubmit(e)}
            noValidate
            className="mt-5 space-y-4"
          >
            {/* Verified Identity Summary */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-[#059669] px-2 py-0.5 text-[11px] font-bold text-white">
                  {step2Context.university.short_code || 'University'}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
                  <span>
                    {step2Context.isAdminUniversal
                      ? 'Admin Universal Access'
                      : step2Context.lockedGender
                        ? `Locked (${step2Context.lockedGender})`
                        : 'OTP Verified'}
                  </span>
                </span>
              </div>
              <p className="mt-2 text-xs font-bold text-slate-900">{step2Context.name}</p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-600">{step2Context.email}</p>
              <p className="mt-1 text-xs font-semibold text-[#064e3b]">
                {step2Context.university.uni_name}
              </p>
            </div>

            {/* Gender Selection */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[13px] font-bold! text-[#0f172a]">
                  Gender
                </label>
                {step2Context.lockedGender && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669]">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span>Locked to {step2Context.lockedGender}</span>
                  </span>
                )}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Gender">
                {(['Male', 'Female'] as AccommodationGender[]).map((genderOption) => {
                  const activeGender = step2Context.lockedGender ?? selectedGender;
                  const isSelected = activeGender === genderOption;
                  const isLockedOut =
                    Boolean(step2Context.lockedGender) &&
                    step2Context.lockedGender !== genderOption;

                  return (
                    <button
                      key={genderOption}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      aria-disabled={isLockedOut}
                      onClick={() => handleSelectStep2Gender(genderOption)}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-all ${
                        isSelected
                          ? 'cursor-pointer border-[#059669] bg-emerald-50 text-[#064e3b] ring-2 ring-emerald-600/20'
                          : isLockedOut
                            ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-70'
                            : 'cursor-pointer border-slate-300 bg-white text-slate-700 hover:border-[#059669] hover:bg-emerald-50/40'
                      }`}
                    >
                      {isLockedOut ? (
                        <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      ) : isSelected ? (
                        <CheckCircle2 className="h-4 w-4 text-[#059669]" aria-hidden="true" />
                      ) : null}
                      <span>{genderOption}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Passcode Field */}
            <div>
              <label
                htmlFor="portal-login-passcode"
                className="block text-[13px] font-bold! text-[#0f172a]"
              >
                University Passcode
              </label>
              <div className="relative mt-1.5">
                <input
                  ref={passcodeInputRef}
                  id="portal-login-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  autoComplete="off"
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={
                    (step2Context.lockedGender ?? selectedGender)
                      ? `Enter ${step2Context.lockedGender ?? selectedGender} passcode`
                      : 'Enter your university gender passcode'
                  }
                  className="block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 transition-colors focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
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
              disabled={isLoggingIn}
              className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#047857] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669]"
            >
              {isLoggingIn ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Logging in...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>Login</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-start pt-0.5">
              <button
                type="button"
                disabled={isLoggingIn}
                onClick={() => {
                  if (!requestStepBack('login-step2')) {
                    setStep2Context(null);
                    setPasscode('');
                    setShowPasscode(false);
                    setError('');
                  }
                }}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to Step 1</span>
              </button>
            </div>
          </form>
        )}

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
