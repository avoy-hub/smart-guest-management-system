import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BedDouble,
  CalendarClock,
  Camera,
  ChevronDown,
  Clock,
  GraduationCap,
  Loader2,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { compressAvatarImageFile } from '../utils/adminAvatarUtils';
import { AdminAvatar } from './AdminAvatar';

export type AdminTableTab =
  | 'universities'
  | 'guests'
  | 'accommodation'
  | 'meals'
  | 'events'
  | 'verified_guests';

interface AdminTopNavProps {
  adminEmail: string;
  adminName?: string;
  adminPhotoUrl?: string;
  adminLastLoginAt?: string | null;
  adminLoginCount?: number;
  onUpdateAdminPhoto?: (photoUrl: string | null) => Promise<{ ok: boolean; error?: string }>;
  activeTable: AdminTableTab;
  isSettingsActive?: boolean;
  onSelectTable: (tab: AdminTableTab) => void;
  onOpenSettings?: () => void;
  counts: Record<AdminTableTab, number>;
  onBack: () => void;
  onLogout: () => void;
}

const ADMIN_NAV_ITEMS: {
  id: AdminTableTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'universities', label: 'Universities', icon: GraduationCap },
  { id: 'guests', label: 'Guests_Teams', icon: Users },
  { id: 'accommodation', label: 'Accommodation', icon: BedDouble },
  { id: 'meals', label: 'Meals', icon: Utensils },
  { id: 'events', label: 'Events_Schedule', icon: CalendarClock },
  { id: 'verified_guests', label: 'Verified_Guests', icon: UserCheck },
];

function formatProfileLastLogin(raw?: string | null): string {
  if (!raw) return 'Active session';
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

export const AdminTopNav: React.FC<AdminTopNavProps> = ({
  adminEmail,
  adminName = '',
  adminPhotoUrl,
  adminLastLoginAt = null,
  adminLoginCount,
  onUpdateAdminPhoto,
  activeTable,
  isSettingsActive = false,
  onSelectTable,
  onOpenSettings,
  counts,
  onBack,
  onLogout,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [isUpdatingPhoto, setIsUpdatingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);

  const trimmedEmail = adminEmail.trim();
  const trimmedName = adminName.trim();
  const displayLabel = trimmedName || trimmedEmail || 'Admin';

  useEffect(() => {
    if (!menuOpen && !profileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen, profileOpen]);

  const handleSelectSection = (tab: AdminTableTab) => {
    onSelectTable(tab);
    setMenuOpen(false);
    setProfileOpen(false);
  };

  const handleOpenSettings = () => {
    setMenuOpen(false);
    setProfileOpen(false);
    onOpenSettings?.();
  };

  const handleBack = () => {
    setMenuOpen(false);
    setProfileOpen(false);
    onBack();
  };

  const handleLogout = () => {
    setMenuOpen(false);
    setProfileOpen(false);
    onLogout();
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpdateAdminPhoto) return;

    setPhotoError('');
    setIsUpdatingPhoto(true);
    try {
      const compressedDataUrl = await compressAvatarImageFile(file);
      const res = await onUpdateAdminPhoto(compressedDataUrl);
      if (!res.ok) {
        setPhotoError(res.error ?? 'Could not save profile photo.');
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setIsUpdatingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!onUpdateAdminPhoto || isUpdatingPhoto) return;
    setPhotoError('');
    setIsUpdatingPhoto(true);
    try {
      const res = await onUpdateAdminPhoto(null);
      if (!res.ok) {
        setPhotoError(res.error ?? 'Could not remove profile photo.');
      }
    } catch {
      setPhotoError('Could not remove profile photo.');
    } finally {
      setIsUpdatingPhoto(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-blue-500 to-teal-500"
        />
        <div className="relative mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span className="font-display text-base sm:text-lg font-bold tracking-tight bg-gradient-to-r from-blue-700 to-teal-600 bg-clip-text text-transparent whitespace-nowrap dark:from-blue-400 dark:to-teal-300">
              CampusGuest
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#2563EB] whitespace-nowrap dark:bg-blue-950/60 dark:text-blue-300">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Admin</span>
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            {/* Hidden file input for Change Photo */}
            <input
              ref={photoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handlePhotoFileSelected}
              className="hidden"
              aria-hidden="true"
            />

            {/* Admin Profile Avatar & Dropdown Trigger */}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setPhotoError('');
                setProfileOpen((prev) => !prev);
              }}
              aria-expanded={profileOpen}
              aria-controls="admin-profile-popover"
              aria-label="Open admin profile menu"
              title={trimmedEmail || 'Admin Profile'}
              className={`inline-flex min-h-[38px] max-w-[180px] cursor-pointer items-center gap-2 rounded-full border py-1 pl-1 pr-2.5 text-left transition-colors sm:max-w-[260px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669] ${
                profileOpen
                  ? 'border-[#059669] bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/40'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-600 dark:hover:bg-slate-700'
              }`}
            >
              <AdminAvatar
                name={trimmedName}
                email={trimmedEmail}
                photoUrl={adminPhotoUrl}
                size="xs"
              />
              <span className="hidden min-w-0 truncate text-xs font-semibold text-slate-700 dark:text-slate-200 sm:inline">
                {displayLabel}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
                  profileOpen ? 'rotate-180 text-[#059669]' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                setMenuOpen((prev) => !prev);
              }}
              aria-expanded={menuOpen}
              aria-controls="admin-nav-drawer"
              aria-label={menuOpen ? 'Close admin menu' : 'Open admin menu'}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Profile Dropdown / Popover */}
          <AnimatePresence>
            {profileOpen && (
              <motion.div
                id="admin-profile-popover"
                role="dialog"
                aria-label="Admin Profile Details"
                initial={{ opacity: 0, y: -8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-x-4 top-[calc(100%+8px)] z-40 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:inset-x-auto sm:right-6 sm:w-80 lg:right-8"
              >
                <div className="flex items-start gap-3.5 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div className="relative shrink-0">
                    <AdminAvatar
                      name={trimmedName}
                      email={trimmedEmail}
                      photoUrl={adminPhotoUrl}
                      size="lg"
                    />
                    {trimmedEmail && onUpdateAdminPhoto && (
                      <button
                        type="button"
                        disabled={isUpdatingPhoto}
                        onClick={() => photoInputRef.current?.click()}
                        title="Change Photo"
                        aria-label="Change profile photo"
                        className="absolute -right-1 -bottom-1 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-[#059669] text-white shadow-sm transition-colors hover:bg-[#047857] disabled:opacity-60 dark:border-slate-900"
                      >
                        {isUpdatingPhoto ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {trimmedName || (trimmedEmail ? 'Authorized Admin' : 'Admin Session')}
                    </p>
                    <p
                      title={trimmedEmail || 'Quick Auto Login'}
                      className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400"
                    >
                      {trimmedEmail || 'Quick Auto Login'}
                    </p>

                    {trimmedEmail && onUpdateAdminPhoto && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isUpdatingPhoto}
                          onClick={() => photoInputRef.current?.click()}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#059669] transition-colors hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/80"
                        >
                          <Camera className="h-3 w-3" aria-hidden="true" />
                          <span>{isUpdatingPhoto ? 'Saving...' : 'Change Photo'}</span>
                        </button>
                        {adminPhotoUrl && (
                          <button
                            type="button"
                            disabled={isUpdatingPhoto}
                            onClick={() => void handleRemovePhoto()}
                            title="Remove custom photo"
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-rose-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {photoError && (
                  <p
                    role="alert"
                    className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    {photoError}
                  </p>
                )}

                <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
                      <Clock className="h-3.5 w-3.5 text-[#059669] dark:text-emerald-400" aria-hidden="true" />
                      <span>Last Login</span>
                    </span>
                    {typeof adminLoginCount === 'number' && adminLoginCount > 0 && (
                      <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 tabular-nums dark:bg-emerald-950/70 dark:text-emerald-300">
                        {adminLoginCount} {adminLoginCount === 1 ? 'login' : 'logins'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-slate-700 tabular-nums dark:text-slate-200">
                    {formatProfileLastLogin(adminLastLoginAt)}
                  </p>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  {onOpenSettings ? (
                    <button
                      type="button"
                      onClick={handleOpenSettings}
                      className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Settings</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setProfileOpen(false)}
                      className="inline-flex min-h-[38px] cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Close
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Responsive Hamburger Dropdown / Drawer (Phone & Desktop) */}
          <AnimatePresence>
            {menuOpen && (
              <motion.nav
                id="admin-nav-drawer"
                aria-label="Admin Navigation Menu"
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-x-0 top-full z-40 border-b border-slate-200 bg-white px-4 py-3 shadow-xl dark:border-slate-800 dark:bg-slate-900 md:inset-x-auto md:right-6 md:top-[calc(100%+8px)] md:w-80 md:rounded-xl md:border lg:right-8"
              >
                {trimmedEmail ? (
                  <div className="mb-2 border-b border-slate-100 px-2 pb-2.5 dark:border-slate-800">
                    <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      Signed in as
                    </p>
                    <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {trimmedEmail}
                    </p>
                  </div>
                ) : null}

                <div className="flex flex-col gap-1">
                  {ADMIN_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isActive = !isSettingsActive && activeTable === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectSection(item.id)}
                        className={`flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                          isActive
                            ? 'bg-blue-50 font-semibold text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400'
                            : 'font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="font-mono">{item.label}</span>
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                          {counts[item.id]}
                        </span>
                      </button>
                    );
                  })}

                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={handleOpenSettings}
                      className={`mt-1 flex min-h-[40px] w-full cursor-pointer items-center gap-2.5 rounded-lg border-t border-slate-100 px-3 py-2 pt-2.5 text-left text-xs transition-colors dark:border-slate-800 ${
                        isSettingsActive
                          ? 'bg-blue-50 font-semibold text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400'
                          : 'font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white'
                      }`}
                    >
                      <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Settings</span>
                    </button>
                  )}
                </div>

                <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Back</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                    >
                      <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              </motion.nav>
            )}
          </AnimatePresence>
        </div>
      </header>

      <AnimatePresence>
        {(menuOpen || profileOpen) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => {
              setMenuOpen(false);
              setProfileOpen(false);
            }}
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-slate-950/35 backdrop-blur-[1px] dark:bg-slate-950/60"
          />
        )}
      </AnimatePresence>
    </>
  );
};
