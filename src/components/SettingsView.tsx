import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Loader2,
  LogOut,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import { useNavHistory } from '../context/NavHistoryContext';
import { ThemeMode, useTheme } from '../context/ThemeContext';
import {
  AdminLoginHistoryEntry,
  AuthorizedAdminEntry,
  createAuthorizedAdmin,
  removeSelfAuthorizedAdmin,
  subscribeAdminLoginHistory,
  subscribeAuthorizedAdmins,
  updateAuthorizedAdminPassword,
} from '../db/authorizedAdmins';
import { normalizeEmail } from '../db/lockedEmails';
import { AdminAvatar } from './AdminAvatar';

interface SettingsViewProps {
  onBack: () => void;
  backLabel?: string;
  isAdmin?: boolean;
  currentAdminEmail?: string;
  onSelfRemoved?: () => void;
}

function formatAuditDateTime(raw: string | null | undefined): string {
  if (!raw) return 'Never logged in yet';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const THEME_OPTIONS: {
  id: ThemeMode;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'light',
    label: 'Light Mode',
    description: 'Bright daylight surfaces with crisp dark typography and high-contrast borders.',
    icon: Sun,
  },
  {
    id: 'dark',
    label: 'Dark Mode',
    description: 'Low-glare dark slate palette designed for comfortable evening and low-light viewing.',
    icon: Moon,
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  onBack,
  backLabel = 'Back to Portal',
  isAdmin = false,
  currentAdminEmail = '',
  onSelfRemoved,
}) => {
  const { theme, setTheme } = useTheme();

  // Admin Access & Login Audit state (only active when isAdmin is true)
  const [authorizedAdmins, setAuthorizedAdmins] = useState<AuthorizedAdminEntry[]>([]);
  const [isLoadingAdmins, setIsLoadingAdmins] = useState<boolean>(isAdmin);
  const [loginHistory, setLoginHistory] = useState<AdminLoginHistoryEntry[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(isAdmin);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [isSavingAdmin, setIsSavingAdmin] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Inline password reset, self-removal confirmation, and login history state
  const [editingPasswordKey, setEditingPasswordKey] = useState<string | null>(null);
  const [replacementPassword, setReplacementPassword] = useState('');
  const [showReplacementPassword, setShowReplacementPassword] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [confirmRemoveKey, setConfirmRemoveKey] = useState<string | null>(null);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [expandedHistoryKey, setExpandedHistoryKey] = useState<string | null>(null);
  const [showAllHistoryPanel, setShowAllHistoryPanel] = useState(true);
  const [historyFilter, setHistoryFilter] = useState('');

  const subLayerTokenRef = useRef<number | undefined>(undefined);
  const { replaceTopLayer, dismissLayer, requestStepBack } = useNavHistory();

  useEffect(() => {
    if (!isAdmin) return;
    setIsLoadingAdmins(true);
    setIsLoadingHistory(true);

    const unsubAdmins = subscribeAuthorizedAdmins(
      (entries) => {
        setAuthorizedAdmins(entries);
        setIsLoadingAdmins(false);
      },
      (err) => {
        setIsLoadingAdmins(false);
        setAdminFeedback({
          type: 'err',
          text: err.message || 'Unable to load authorized admins from Firebase.',
        });
      }
    );

    const unsubHistory = subscribeAdminLoginHistory(
      (entries) => {
        setLoginHistory(entries);
        setIsLoadingHistory(false);
      },
      (err) => {
        setIsLoadingHistory(false);
        setAdminFeedback({
          type: 'err',
          text: err.message || 'Unable to load admin login history from Firebase.',
        });
      }
    );

    return () => {
      unsubAdmins();
      unsubHistory();
    };
  }, [isAdmin]);

  const handleAddAuthorizedAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingAdmin) return;
    setAdminFeedback(null);
    setIsSavingAdmin(true);
    try {
      const res = await createAuthorizedAdmin({
        name: adminName,
        email: adminEmail,
        password: adminPassword,
      });
      if (!res.ok) {
        setAdminFeedback({ type: 'err', text: res.error });
        return;
      }
      setAdminName('');
      setAdminEmail('');
      setAdminPassword('');
      setShowAddPassword(false);
      setAdminFeedback({
        type: 'ok',
        text: `Authorized admin ${res.data.record.email} added successfully.`,
      });
    } catch {
      setAdminFeedback({
        type: 'err',
        text: 'Failed to save authorized admin. Please try again.',
      });
    } finally {
      setIsSavingAdmin(false);
    }
  };

  const handleStartPasswordReset = (rtdbKey: string) => {
    setConfirmRemoveKey(null);
    setAdminFeedback(null);
    setEditingPasswordKey(rtdbKey);
    setReplacementPassword('');
    setShowReplacementPassword(false);
    subLayerTokenRef.current = replaceTopLayer('admin-settings-sub', 'admin-settings-sub', () => {
      subLayerTokenRef.current = undefined;
      setEditingPasswordKey(null);
      setReplacementPassword('');
    });
  };

  const handleSavePasswordReset = async (rtdbKey: string, email: string) => {
    if (isUpdatingPassword) return;
    setAdminFeedback(null);
    setIsUpdatingPassword(true);
    try {
      const res = await updateAuthorizedAdminPassword(rtdbKey, replacementPassword);
      if (!res.ok) {
        setAdminFeedback({ type: 'err', text: res.error });
        return;
      }
      setEditingPasswordKey(null);
      setReplacementPassword('');
      setShowReplacementPassword(false);
      if (subLayerTokenRef.current !== undefined) {
        dismissLayer('admin-settings-sub', subLayerTokenRef.current);
        subLayerTokenRef.current = undefined;
      }
      setAdminFeedback({
        type: 'ok',
        text: `Password updated for ${email}.`,
      });
    } catch {
      setAdminFeedback({
        type: 'err',
        text: 'Failed to update admin password.',
      });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleConfirmRemoveMyself = async (rtdbKey: string) => {
    if (removingKey) return;
    setAdminFeedback(null);
    setRemovingKey(rtdbKey);
    try {
      const res = await removeSelfAuthorizedAdmin(rtdbKey, currentAdminEmail);
      if (!res.ok) {
        setAdminFeedback({ type: 'err', text: res.error });
        return;
      }
      setConfirmRemoveKey(null);
      if (editingPasswordKey === rtdbKey) {
        setEditingPasswordKey(null);
      }
      subLayerTokenRef.current = undefined;
      onSelfRemoved?.();
    } catch {
      setAdminFeedback({
        type: 'err',
        text: 'Failed to remove your admin account.',
      });
    } finally {
      setRemovingKey(null);
    }
  };

  const normalizedCurrentAdmin = normalizeEmail(currentAdminEmail);

  const activeAdminEmailSet = useMemo(
    () => new Set(authorizedAdmins.map((entry) => entry.record.email)),
    [authorizedAdmins]
  );

  const historyByEmail = useMemo(() => {
    const map = new Map<string, AdminLoginHistoryEntry[]>();
    for (const item of loginHistory) {
      const list = map.get(item.record.email);
      if (list) {
        list.push(item);
      } else {
        map.set(item.record.email, [item]);
      }
    }
    return map;
  }, [loginHistory]);

  const filteredLoginHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return loginHistory;
    return loginHistory.filter(
      ({ record }) =>
        record.email.toLowerCase().includes(q) ||
        record.name.toLowerCase().includes(q)
    );
  }, [loginHistory, historyFilter]);

  return (
    <div className={`mx-auto space-y-6 ${isAdmin ? 'max-w-5xl' : 'max-w-3xl'}`}>
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Settings
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Customize how the portal looks on your device.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 sm:self-auto"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
      </div>

      {/* Appearance / Theme Card */}
      <section
        aria-labelledby="appearance-theme-heading"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6"
      >
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="appearance-theme-heading"
              className="font-display text-base font-bold text-slate-900 dark:text-white"
            >
              Appearance / Theme
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Choose between Light Mode and Dark Mode. Your preference is saved automatically.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#2563EB] dark:border-blue-500/30 dark:bg-blue-950/60 dark:text-blue-300">
            {theme === 'dark' ? (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Current: {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="Appearance Theme"
          className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const isActive = theme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => setTheme(option.id)}
                className={`group flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                  isActive
                    ? 'border-[#2563EB] bg-blue-50/70 ring-2 ring-blue-600/20 dark:border-blue-500 dark:bg-blue-950/40 dark:ring-blue-500/25'
                    : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-800/50 dark:hover:border-slate-600 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex w-full items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        isActive
                          ? 'bg-[#2563EB] text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <span
                        className={`block text-sm font-bold ${
                          isActive
                            ? 'text-[#0B136B] dark:text-white'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {option.label}
                      </span>
                      <span className="mt-0.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {isActive ? 'Active theme' : 'Click to switch'}
                      </span>
                    </div>
                  </div>

                  {isActive && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#2563EB] px-2 py-0.5 text-[11px] font-bold text-white">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>Active</span>
                    </span>
                  )}
                </div>

                {/* Mini visual preview bar */}
                <div
                  aria-hidden="true"
                  className={`mt-4 rounded-lg border p-2.5 ${
                    option.id === 'dark'
                      ? 'border-slate-700 bg-slate-950'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`h-2 w-16 rounded-full ${
                        option.id === 'dark' ? 'bg-slate-700' : 'bg-slate-200'
                      }`}
                    />
                    <span className="h-2 w-6 rounded-full bg-[#2563EB]" />
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span
                      className={`h-2 w-24 rounded-full ${
                        option.id === 'dark' ? 'bg-slate-800' : 'bg-slate-100'
                      }`}
                    />
                    <span
                      className={`h-2 w-10 rounded-full ${
                        option.id === 'dark' ? 'bg-slate-800' : 'bg-slate-100'
                      }`}
                    />
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {option.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Admin Access & Login Audit (Admin-only) */}
      {isAdmin && (
        <section
          aria-labelledby="authorized-admins-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6"
        >
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-400">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="authorized-admins-heading"
                  className="font-display text-base font-bold text-slate-900 dark:text-white"
                >
                  Admin Access &amp; Login Audit
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Manage Authorized Admins (email &amp; password) and monitor live Last Login timestamps.
                </p>
              </div>
            </div>

            <span className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 tabular-nums dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-300">
              <span>
                Authorized Admins ({authorizedAdmins.length})
              </span>
            </span>
          </div>

          {/* Add New Authorized Admin Form */}
          <form
            onSubmit={handleAddAuthorizedAdmin}
            noValidate
            className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Add Authorized Admin
            </h3>

            <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="new-admin-name"
                  className="block text-xs font-bold text-slate-800 dark:text-slate-200"
                >
                  Admin Name <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="new-admin-name"
                  type="text"
                  value={adminName}
                  onChange={(e) => {
                    setAdminName(e.target.value);
                    if (adminFeedback) setAdminFeedback(null);
                  }}
                  placeholder="e.g., Dr. Sarah Ahmed"
                  className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div>
                <label
                  htmlFor="new-admin-email"
                  className="block text-xs font-bold text-slate-800 dark:text-slate-200"
                >
                  Admin Email <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <input
                  id="new-admin-email"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  value={adminEmail}
                  onChange={(e) => {
                    setAdminEmail(e.target.value);
                    if (adminFeedback) setAdminFeedback(null);
                  }}
                  placeholder="admin@university.edu"
                  className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div>
                <label
                  htmlFor="new-admin-password"
                  className="block text-xs font-bold text-slate-800 dark:text-slate-200"
                >
                  Password <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="new-admin-password"
                    type={showAddPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={adminPassword}
                    onChange={(e) => {
                      setAdminPassword(e.target.value);
                      if (adminFeedback) setAdminFeedback(null);
                    }}
                    placeholder="Min. 4 characters"
                    className="block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-10 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAddPassword((prev) => !prev)}
                    aria-label={showAddPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-r-lg text-slate-400 transition-colors hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showAddPassword ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Passwords are salted &amp; hashed before saving to Firebase Realtime Database.
              </p>
              <button
                type="submit"
                disabled={isSavingAdmin}
                className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSavingAdmin ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isSavingAdmin ? 'Adding Admin...' : 'Add Authorized Admin'}</span>
              </button>
            </div>
          </form>

          {adminFeedback && (
            <div
              role={adminFeedback.type === 'err' ? 'alert' : 'status'}
              className={`mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                adminFeedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-200'
              }`}
            >
              {adminFeedback.type === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              )}
              <span>{adminFeedback.text}</span>
            </div>
          )}

          {/* Authorized Admins List & Last Login Audit (Zero Horizontal Scroll) */}
          <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="hidden border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-600 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_auto] lg:items-center lg:gap-4 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
              <span>Authorized Admin</span>
              <span>Last Login</span>
              <span className="text-right">Actions</span>
            </div>

            {isLoadingAdmins ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-[#059669]" aria-hidden="true" />
                  <span>Loading authorized admins...</span>
                </span>
              </div>
            ) : authorizedAdmins.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No authorized admins added yet. Add an admin above to enable email &amp; password login with Last Login tracking.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {authorizedAdmins.map(({ rtdbKey, record }) => {
                  const isCurrentSession =
                    normalizedCurrentAdmin !== '' && record.email === normalizedCurrentAdmin;
                  const isEditingPassword = editingPasswordKey === rtdbKey;
                  const isConfirmingLeave = confirmRemoveKey === rtdbKey;
                  const isHistoryExpanded = expandedHistoryKey === rtdbKey;
                  const rowHistory = historyByEmail.get(record.email) ?? [];

                  return (
                    <div
                      key={rtdbKey}
                      className="p-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex flex-col gap-3.5 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_auto] lg:items-center lg:gap-4">
                        {/* Admin Identity */}
                        <div className="flex min-w-0 items-start gap-3">
                          <AdminAvatar
                            name={record.name}
                            email={record.email}
                            photoUrl={record.photoUrl}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                {record.name || 'Authorized Admin'}
                              </span>
                              {isCurrentSession && (
                                <span className="inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                                  Current Session
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 break-all font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {record.email}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-400 dark:text-slate-500">
                              {record.createdAt && (
                                <span>Added {formatAuditDateTime(record.createdAt)}</span>
                              )}
                              <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                PW: ••••••••
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Last Login Audit */}
                        <div className="min-w-0">
                          {record.lastLoginAt ? (
                            <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-start lg:gap-1">
                              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 font-mono text-[11px] font-semibold text-emerald-800 tabular-nums dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300">
                                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{formatAuditDateTime(record.lastLoginAt)}</span>
                              </span>
                              <span className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                                {record.loginCount} {record.loginCount === 1 ? 'login' : 'logins'}
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-300">
                              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>Never logged in yet</span>
                            </span>
                          )}
                        </div>

                        {/* Row Actions */}
                        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHistoryKey((prev) =>
                                prev === rtdbKey ? null : rtdbKey
                              )
                            }
                            aria-expanded={isHistoryExpanded}
                            className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                              isHistoryExpanded
                                ? 'border-[#059669] bg-emerald-50 text-[#059669] dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Login History ({rowHistory.length})</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingPassword) {
                                if (!requestStepBack('admin-settings-sub')) {
                                  setEditingPasswordKey(null);
                                  setReplacementPassword('');
                                }
                              } else {
                                handleStartPasswordReset(rtdbKey);
                              }
                            }}
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Update Password</span>
                          </button>

                          {isCurrentSession && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPasswordKey(null);
                                if (confirmRemoveKey === rtdbKey) {
                                  if (!requestStepBack('admin-settings-sub')) {
                                    setConfirmRemoveKey(null);
                                  }
                                } else {
                                  setConfirmRemoveKey(rtdbKey);
                                  subLayerTokenRef.current = replaceTopLayer(
                                    'admin-settings-sub',
                                    'admin-settings-sub',
                                    () => {
                                      subLayerTokenRef.current = undefined;
                                      setConfirmRemoveKey(null);
                                    }
                                  );
                                }
                              }}
                              aria-expanded={isConfirmingLeave}
                              aria-label="Leave admin role"
                              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
                            >
                              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>Leave</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Confirmation Prompt for Leave */}
                      {isCurrentSession && isConfirmingLeave && (
                        <div
                          role="alertdialog"
                          aria-label="Confirm leaving admin role"
                          className="mt-3 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-rose-500/30 dark:bg-rose-950/40"
                        >
                          <div className="flex items-start gap-2.5">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                            <p className="text-xs font-medium text-rose-900 dark:text-rose-100">
                              Are you sure you want to leave as an admin? Your past login history will still remain saved.
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              disabled={removingKey === rtdbKey}
                              onClick={() => void handleConfirmRemoveMyself(rtdbKey)}
                              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-50"
                            >
                              {removingKey === rtdbKey ? 'Leaving...' : 'Confirm Leave'}
                            </button>
                            <button
                              type="button"
                              disabled={removingKey === rtdbKey}
                              onClick={() => {
                                if (!requestStepBack('admin-settings-sub')) {
                                  setConfirmRemoveKey(null);
                                }
                              }}
                              className="inline-flex min-h-[36px] cursor-pointer items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Expandable Per-Admin Login History */}
                      {isHistoryExpanded && (
                        <div className="mt-3 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 dark:border-emerald-500/20 dark:bg-emerald-950/20">
                          <div className="flex items-center justify-between gap-2 pb-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-200">
                              <History className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
                              <span>
                                Login History for {record.email} ({rowHistory.length}{' '}
                                {rowHistory.length === 1 ? 'record' : 'records'})
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setExpandedHistoryKey(null)}
                              className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                              Close
                            </button>
                          </div>
                          {rowHistory.length === 0 ? (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              No login timestamps recorded yet for this admin.
                            </p>
                          ) : (
                            <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto pt-1">
                              {rowHistory.map((item, idx) => (
                                <span
                                  key={item.id}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-700 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                >
                                  <span className="text-[10px] font-bold text-[#059669]">
                                    #{rowHistory.length - idx}
                                  </span>
                                  <span>{formatAuditDateTime(item.record.loggedAt)}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Inline Update Password Form */}
                      {isEditingPassword && (
                        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
                          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
                            <div className="flex-1 sm:max-w-xs">
                              <label
                                htmlFor={`reset-pw-${rtdbKey}`}
                                className="block text-[11px] font-bold text-slate-800 dark:text-slate-200"
                              >
                                New Password for {record.email}
                              </label>
                              <div className="relative mt-1">
                                <input
                                  id={`reset-pw-${rtdbKey}`}
                                  type={showReplacementPassword ? 'text' : 'password'}
                                  autoComplete="new-password"
                                  value={replacementPassword}
                                  onChange={(e) => setReplacementPassword(e.target.value)}
                                  placeholder="Enter new password (min. 4 chars)"
                                  className="block min-h-[38px] w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-3 pr-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowReplacementPassword((prev) => !prev)
                                  }
                                  aria-label={
                                    showReplacementPassword
                                      ? 'Hide new password'
                                      : 'Show new password'
                                  }
                                  className="absolute inset-y-0 right-0 flex w-9 cursor-pointer items-center justify-center rounded-r-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  {showReplacementPassword ? (
                                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isUpdatingPassword}
                                onClick={() =>
                                  void handleSavePasswordReset(rtdbKey, record.email)
                                }
                                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-50"
                              >
                                {isUpdatingPassword ? 'Saving...' : 'Save Password'}
                              </button>
                              <button
                                type="button"
                                disabled={isUpdatingPassword}
                                onClick={() => {
                                  if (!requestStepBack('admin-settings-sub')) {
                                    setEditingPasswordKey(null);
                                    setReplacementPassword('');
                                  }
                                }}
                                className="inline-flex min-h-[36px] cursor-pointer items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Complete Login History Audit (All Admins — Past & Present) */}
          <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/30">
            <button
              type="button"
              onClick={() => setShowAllHistoryPanel((prev) => !prev)}
              aria-expanded={showAllHistoryPanel}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/60"
            >
              <div className="flex items-center gap-2.5">
                <History className="h-4 w-4 shrink-0 text-[#059669] dark:text-emerald-400" aria-hidden="true" />
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Login History — All Admins (Past &amp; Present)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Permanent audit log of every admin login, including admins who left.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 shadow-2xs ring-1 ring-slate-200 tabular-nums dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700">
                  {loginHistory.length}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-slate-400 transition-transform duration-150 ${
                    showAllHistoryPanel ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </div>
            </button>

            {showAllHistoryPanel && (
              <div className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-2.5 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                  <div className="relative w-full sm:max-w-xs">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={historyFilter}
                      onChange={(e) => setHistoryFilter(e.target.value)}
                      placeholder="Filter history by name or email..."
                      aria-label="Filter admin login history"
                      className="block min-h-[36px] w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-8 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    {historyFilter && (
                      <button
                        type="button"
                        onClick={() => setHistoryFilter('')}
                        aria-label="Clear history filter"
                        className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                    Showing {filteredLoginHistory.length} of {loginHistory.length} login event
                    {loginHistory.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {isLoadingHistory ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      Loading login history...
                    </div>
                  ) : filteredLoginHistory.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      {loginHistory.length === 0
                        ? 'No admin login history entries recorded yet.'
                        : 'No login history entries match your filter.'}
                    </div>
                  ) : (
                    filteredLoginHistory.map(({ id, record }) => {
                      const isActive = activeAdminEmailSet.has(record.email);
                      return (
                        <div
                          key={id}
                          className="flex flex-col gap-1.5 px-4 py-3 text-xs hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between sm:gap-4 dark:hover:bg-slate-800/40"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {record.name || 'Authorized Admin'}
                              </span>
                              {isActive ? (
                                <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  Active Admin
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  Left / Past Admin
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 break-all font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {record.email}
                            </div>
                          </div>
                          <div className="shrink-0 font-mono text-[11px] text-slate-700 tabular-nums dark:text-slate-200">
                            {formatAuditDateTime(record.loggedAt)}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
