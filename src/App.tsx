/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminPanelView } from './components/AdminPanelView';
import { AdminTableTab, AdminTopNav } from './components/AdminTopNav';
import { GuestLookupView } from './components/GuestLookupView';
import { LoginGateScreen, LoginGateSubmitPayload } from './components/LoginGateScreen';
import { LogoutConfirmModal } from './components/LogoutConfirmModal';
import { ScheduleMealsView } from './components/ScheduleMealsView';
import { SettingsView } from './components/SettingsView';
import { ActiveTab, TopNav } from './components/TopNav';
import { NavHistoryProvider, useNavHistory } from './context/NavHistoryContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import {
  AuthorizedAdminEntry,
  findAuthorizedAdminEntry,
  subscribeAuthorizedAdmins,
  updateAuthorizedAdminPhoto,
} from './db/authorizedAdmins';
import { encodeEmailRtdbKey, findEmailLockInRtdb, normalizeEmail } from './db/lockedEmails';
import { useRelationalDatabase } from './db/relationalEngine';
import { AccommodationGender, GuestRole, University } from './db/types';
import { isSafeImageUrl } from './utils/universityImageFetcher';

const PORTAL_SESSION_KEY = 'smart_guest_portal_session';

function isAdminPathname(pathname: string): boolean {
  return pathname.toLowerCase().startsWith('/admin');
}

export interface GuestPortalSession {
  mode: 'guest';
  name?: string;
  email: string;
  passcode: string;
  isAdminPreview?: boolean;
  role?: GuestRole;
  uniId: number;
  lockedUniId: number;
  lockedGender: AccommodationGender;
  uniName: string;
  uniShortCode: string;
  uniImageUrl?: string;
  uniIsCustomImage?: boolean;
  loggedInAt: string;
}

export interface AdminPortalSession {
  mode: 'admin';
  email: string;
  loggedInAt: string;
}

export type PortalSession = GuestPortalSession | AdminPortalSession;

function clearStoredPortalSession(): void {
  try {
    window.localStorage.removeItem(PORTAL_SESSION_KEY);
    window.sessionStorage.removeItem(PORTAL_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

function saveStoredPortalSession(session: PortalSession): void {
  try {
    if (session.mode === 'admin') {
      const payload: AdminPortalSession = {
        mode: 'admin',
        email: normalizeEmail(session.email),
        loggedInAt: session.loggedInAt,
      };
      window.localStorage.setItem(PORTAL_SESSION_KEY, JSON.stringify(payload));
      return;
    }

    // Omit sensitive passcode from localStorage while persisting active guest dashboard session
    const payload: GuestPortalSession = {
      mode: 'guest',
      ...(session.name ? { name: session.name } : {}),
      email: normalizeEmail(session.email),
      passcode: '',
      ...(session.isAdminPreview ? { isAdminPreview: true } : {}),
      ...(session.role ? { role: session.role } : {}),
      uniId: session.uniId,
      lockedUniId: session.lockedUniId,
      lockedGender: session.lockedGender,
      uniName: session.uniName,
      uniShortCode: session.uniShortCode,
      ...(session.uniImageUrl && isSafeImageUrl(session.uniImageUrl)
        ? { uniImageUrl: session.uniImageUrl }
        : {}),
      ...(session.uniIsCustomImage ? { uniIsCustomImage: true } : {}),
      loggedInAt: session.loggedInAt,
    };
    window.localStorage.setItem(PORTAL_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors (e.g., private browsing quota)
  }
}

function readStoredPortalSession(): PortalSession | null {
  try {
    const raw = window.localStorage.getItem(PORTAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') {
      clearStoredPortalSession();
      return null;
    }

    // Reject any legacy auto-login payload
    if (parsed.isAutoLogin === true) {
      clearStoredPortalSession();
      return null;
    }

    if (parsed.mode === 'admin') {
      const email = typeof parsed.email === 'string' ? normalizeEmail(parsed.email) : '';
      const loggedInAt = typeof parsed.loggedInAt === 'string' ? parsed.loggedInAt.trim() : '';
      if (!email || !loggedInAt) {
        clearStoredPortalSession();
        return null;
      }
      return {
        mode: 'admin',
        email,
        loggedInAt,
      };
    }

    if (parsed.mode === 'guest') {
      const email = typeof parsed.email === 'string' ? normalizeEmail(parsed.email) : '';
      const lockedUniId = Number(parsed.lockedUniId);
      const uniId = Number(parsed.uniId ?? parsed.lockedUniId);
      const lockedGender = parsed.lockedGender;
      const uniName = typeof parsed.uniName === 'string' ? parsed.uniName.trim() : '';
      const uniShortCode =
        typeof parsed.uniShortCode === 'string' ? parsed.uniShortCode.trim() : '';
      const loggedInAt = typeof parsed.loggedInAt === 'string' ? parsed.loggedInAt.trim() : '';

      if (
        !email ||
        !Number.isFinite(lockedUniId) ||
        (lockedGender !== 'Male' && lockedGender !== 'Female') ||
        !uniName ||
        !loggedInAt
      ) {
        clearStoredPortalSession();
        return null;
      }

      const role =
        parsed.role === 'Student' || parsed.role === 'Teacher' ? parsed.role : undefined;
      const safeImage =
        typeof parsed.uniImageUrl === 'string' && isSafeImageUrl(parsed.uniImageUrl)
          ? parsed.uniImageUrl
          : undefined;

      return {
        mode: 'guest',
        ...(typeof parsed.name === 'string' && parsed.name.trim()
          ? { name: parsed.name.trim() }
          : {}),
        email,
        passcode: '',
        ...(parsed.isAdminPreview === true ? { isAdminPreview: true } : {}),
        ...(role ? { role } : {}),
        uniId: Number.isFinite(uniId) ? uniId : lockedUniId,
        lockedUniId,
        lockedGender,
        uniName,
        uniShortCode,
        ...(safeImage ? { uniImageUrl: safeImage } : {}),
        ...(parsed.uniIsCustomImage === true ? { uniIsCustomImage: true } : {}),
        loggedInAt,
      };
    }

    clearStoredPortalSession();
    return null;
  } catch {
    clearStoredPortalSession();
    return null;
  }
}

function AppContent() {
  const [initialSession] = useState<PortalSession | null>(() => readStoredPortalSession());
  const [portalSession, setPortalSession] = useState<PortalSession | null>(initialSession);
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname);
  const [cameFromAdmin, setCameFromAdmin] = useState<boolean>(false);
  const [isShowingStartScreen, setIsShowingStartScreen] = useState<boolean>(
    () => initialSession === null
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('lookup');
  const [previousGuestTab, setPreviousGuestTab] = useState<'lookup' | 'schedule'>('lookup');
  const [activeAdminTable, setActiveAdminTable] = useState<AdminTableTab>('universities');
  const [isAdminSettingsOpen, setIsAdminSettingsOpen] = useState(false);
  const [currentAdminEntry, setCurrentAdminEntry] = useState<AuthorizedAdminEntry | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showLogoutNotice, setShowLogoutNotice] = useState(false);

  const {
    pushLayer,
    replaceTopLayer,
    requestStepBack,
    resetLayers,
    setRootPopHandler,
  } = useNavHistory();

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const previousGuestTabRef = useRef(previousGuestTab);
  previousGuestTabRef.current = previousGuestTab;
  const activeAdminTableRef = useRef(activeAdminTable);
  activeAdminTableRef.current = activeAdminTable;
  const isAdminSettingsOpenRef = useRef(isAdminSettingsOpen);
  isAdminSettingsOpenRef.current = isAdminSettingsOpen;
  const currentPathRef = useRef(currentPath);
  currentPathRef.current = currentPath;

  const isAdminRoute = isAdminPathname(currentPath);

  useEffect(() => {
    setRootPopHandler(() => {
      setCurrentPath(window.location.pathname);
    });
    return () => setRootPopHandler(null);
  }, [setRootPopHandler]);

  const handleSelectGuestTab = useCallback(
    (nextTab: ActiveTab) => {
      const prevTab = activeTabRef.current;
      if (nextTab === prevTab) {
        if (nextTab === 'lookup') {
          requestStepBack('guest-team');
        }
        return;
      }
      if (nextTab === 'settings' && prevTab !== 'settings') {
        setPreviousGuestTab(prevTab);
      }
      setActiveTab(nextTab);
      replaceTopLayer(['guest-team', 'guest-switcher'], 'guest-tab', () => {
        setActiveTab(prevTab);
      });
    },
    [replaceTopLayer, requestStepBack]
  );

  const handleSelectAdminTable = useCallback(
    (nextTab: AdminTableTab) => {
      const prevTab = activeAdminTableRef.current;
      const wasSettings = isAdminSettingsOpenRef.current;
      if (!wasSettings && prevTab === nextTab) return;

      setIsAdminSettingsOpen(false);
      setActiveAdminTable(nextTab);
      replaceTopLayer(
        ['admin-form', 'admin-modal', 'admin-settings-sub'],
        'admin-tab',
        () => {
          setActiveAdminTable(prevTab);
          setIsAdminSettingsOpen(wasSettings);
        }
      );
    },
    [replaceTopLayer]
  );

  const handleOpenAdminSettings = useCallback(() => {
    if (isAdminSettingsOpenRef.current) return;
    setIsAdminSettingsOpen(true);
    replaceTopLayer(['admin-form', 'admin-modal'], 'admin-settings', () => {
      setIsAdminSettingsOpen(false);
    });
  }, [replaceTopLayer]);

  useEffect(() => {
    if (!showLogoutNotice) return;
    const timer = setTimeout(() => {
      setShowLogoutNotice(false);
    }, 3500);
    return () => clearTimeout(timer);
  }, [showLogoutNotice]);

  // Verify any active regular guest session against live verified_guests / Locked_Emails in Firebase RTDB
  useEffect(() => {
    if (
      !portalSession ||
      portalSession.mode !== 'guest' ||
      portalSession.isAdminPreview
    ) {
      return;
    }
    let cancelled = false;

    const verifyGuestLock = async () => {
      try {
        const lockEntry = await findEmailLockInRtdb(portalSession.email);
        if (cancelled) return;
        if (
          !lockEntry ||
          lockEntry.record.uni_id !== portalSession.lockedUniId ||
          (lockEntry.record.gender &&
            lockEntry.record.gender !== portalSession.lockedGender)
        ) {
          clearStoredPortalSession();
          setIsShowingStartScreen(true);
          setPortalSession(null);
        }
      } catch {
        // Keep current session on transient network failure; runtime UI still filters strictly by lockedUniId & lockedGender
      }
    };

    void verifyGuestLock();
    return () => {
      cancelled = true;
    };
  }, [
    portalSession?.mode,
    portalSession?.email,
    portalSession?.mode === 'guest' ? portalSession.isAdminPreview : null,
    portalSession?.mode === 'guest' ? portalSession.lockedUniId : null,
    portalSession?.mode === 'guest' ? portalSession.lockedGender : null,
  ]);

  // Live revocation: if an admin in Universal Guest Preview leaves authorized_admins, revoke preview access immediately
  useEffect(() => {
    if (!portalSession || portalSession.mode !== 'guest' || !portalSession.isAdminPreview) {
      return;
    }
    const targetEmail = normalizeEmail(portalSession.email);
    let cancelled = false;

    const unsubscribe = subscribeAuthorizedAdmins((entries) => {
      if (cancelled) return;
      const stillAdmin = entries.some((entry) => entry.record.email === targetEmail);
      if (stillAdmin) return;

      void (async () => {
        try {
          const lockEntry = await findEmailLockInRtdb(targetEmail);
          if (cancelled) return;
          if (
            lockEntry &&
            lockEntry.record.uni_id === portalSession.lockedUniId &&
            (!lockEntry.record.gender ||
              lockEntry.record.gender === portalSession.lockedGender)
          ) {
            const downgradedSession: GuestPortalSession = {
              ...portalSession,
              isAdminPreview: false,
            };
            saveStoredPortalSession(downgradedSession);
            setPortalSession(downgradedSession);
            return;
          }
        } catch {
          // Fall through to full sign-out on revocation
        }

        if (cancelled) return;
        clearStoredPortalSession();
        resetLayers('public', '/');
        setIsShowingStartScreen(true);
        setPortalSession(null);
      })();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [
    portalSession?.mode,
    portalSession?.email,
    portalSession?.mode === 'guest' ? portalSession.isAdminPreview : null,
    portalSession?.mode === 'guest' ? portalSession.lockedUniId : null,
    portalSession?.mode === 'guest' ? portalSession.lockedGender : null,
    resetLayers,
  ]);

  // Keep active Admin's profile synced live from authorized_admins and revoke if removed
  const activeAdminEmail =
    portalSession?.mode === 'admin' ? normalizeEmail(portalSession.email) : '';
  useEffect(() => {
    if (!activeAdminEmail) {
      setCurrentAdminEntry(null);
      return;
    }
    let cancelled = false;
    const unsubscribe = subscribeAuthorizedAdmins((entries) => {
      if (cancelled) return;
      const matched = entries.find((entry) => entry.record.email === activeAdminEmail) ?? null;
      if (matched) {
        setCurrentAdminEntry(matched);
        return;
      }

      void (async () => {
        try {
          const confirmed = await findAuthorizedAdminEntry(activeAdminEmail);
          if (cancelled) return;
          if (confirmed) {
            setCurrentAdminEntry(confirmed);
            return;
          }
          clearStoredPortalSession();
          setIsAdminSettingsOpen(false);
          setIsShowingStartScreen(true);
          resetLayers('public', isAdminPathname(currentPathRef.current) ? '/admin' : '/');
          setPortalSession(null);
        } catch {
          // Preserve session on transient read failure
        }
      })();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [activeAdminEmail, resetLayers]);

  const handleUpdateCurrentAdminPhoto = useCallback(
    async (photoUrl: string | null) => {
      if (!activeAdminEmail) {
        return { ok: false, error: 'Profile photos are available for Authorized Admin accounts.' };
      }
      const targetKey = currentAdminEntry?.rtdbKey ?? encodeEmailRtdbKey(activeAdminEmail);
      return updateAuthorizedAdminPhoto(targetKey, photoUrl);
    },
    [activeAdminEmail, currentAdminEntry?.rtdbKey]
  );

  const {
    db,
    verifiedGuests,
    isLoading,
    dbError,
    lookupGuestDashboard,
    createUniversity,
    updateUniversity,
    deleteUniversity,
    createGuestTeam,
    updateGuestTeam,
    deleteGuestTeam,
    createAccommodation,
    updateAccommodation,
    deleteAccommodation,
    createMeal,
    updateMeal,
    deleteMeal,
    createEvent,
    updateEvent,
    deleteEvent,
    deleteVerifiedGuest,
  } = useRelationalDatabase();

  const handlePortalLogin = ({
    name,
    email,
    university,
    gender,
    passcode,
    isAdminPreview,
  }: LoginGateSubmitPayload) => {
    const resolvedGender: AccommodationGender = gender ?? 'Male';
    const trimmedName = typeof name === 'string' ? name.trim() : '';
    const session: GuestPortalSession = {
      mode: 'guest',
      ...(trimmedName ? { name: trimmedName } : {}),
      email: email.trim().toLowerCase(),
      passcode: passcode.trim(),
      ...(isAdminPreview ? { isAdminPreview: true } : {}),
      uniId: university.uni_id,
      lockedUniId: university.uni_id,
      lockedGender: resolvedGender,
      uniName: university.uni_name,
      uniShortCode: university.short_code,
      uniImageUrl: isSafeImageUrl(university.imageUrl) ? university.imageUrl : undefined,
      uniIsCustomImage: Boolean(university.isCustomImage),
      loggedInAt: new Date().toISOString(),
    };
    saveStoredPortalSession(session);
    resetLayers('guest', '/');
    setCurrentPath('/');
    setPortalSession(session);
    setIsShowingStartScreen(false);
    setShowLogoutNotice(false);
    setActiveTab('lookup');
  };

  const handleAdminSwitchPreview = useCallback(
    async ({
      university,
      gender,
      passcode,
    }: {
      university: University;
      gender: AccommodationGender;
      passcode: string;
    }): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!portalSession || portalSession.mode !== 'guest' || !portalSession.isAdminPreview) {
        return { ok: false, error: 'Universal preview switching is only available to authorized admins.' };
      }

      const activeAdmin = await findAuthorizedAdminEntry(portalSession.email);
      if (!activeAdmin) {
        clearStoredPortalSession();
        resetLayers('public', '/');
        setIsShowingStartScreen(true);
        setPortalSession(null);
        return {
          ok: false,
          error: 'Your admin authorization was removed. Universal guest access has been revoked.',
        };
      }

      const enteredPasscode = passcode.trim();
      if (!enteredPasscode) {
        return {
          ok: false,
          error: `Please enter the ${gender} passcode for ${university.uni_name}.`,
        };
      }

      const expectedPasscode = (
        gender === 'Male' ? university.malePasscode : university.femalePasscode
      ).trim();

      if (!expectedPasscode) {
        return {
          ok: false,
          error: `No ${gender} passcode is configured for ${university.uni_name}.`,
        };
      }

      if (enteredPasscode.toLowerCase() !== expectedPasscode.toLowerCase()) {
        const oppositeGender: AccommodationGender = gender === 'Male' ? 'Female' : 'Male';
        const oppositePasscode = (
          oppositeGender === 'Male' ? university.malePasscode : university.femalePasscode
        ).trim();
        if (oppositePasscode && enteredPasscode.toLowerCase() === oppositePasscode.toLowerCase()) {
          return {
            ok: false,
            error: `That passcode is for the ${oppositeGender} Wing. Please enter the ${gender} passcode for ${university.uni_name}.`,
          };
        }
        return {
          ok: false,
          error: `Invalid ${gender} passcode for ${university.uni_name}.`,
        };
      }

      const updatedSession: GuestPortalSession = {
        ...portalSession,
        isAdminPreview: true,
        uniId: university.uni_id,
        lockedUniId: university.uni_id,
        lockedGender: gender,
        passcode: enteredPasscode,
        uniName: university.uni_name,
        uniShortCode: university.short_code,
        uniImageUrl: isSafeImageUrl(university.imageUrl) ? university.imageUrl : undefined,
        uniIsCustomImage: Boolean(university.isCustomImage),
        loggedInAt: new Date().toISOString(),
      };

      saveStoredPortalSession(updatedSession);
      setPortalSession(updatedSession);
      return { ok: true };
    },
    [portalSession, resetLayers]
  );

  const handleAdminLogin = (adminEmail: string) => {
    const session: AdminPortalSession = {
      mode: 'admin',
      email: adminEmail,
      loggedInAt: new Date().toISOString(),
    };
    saveStoredPortalSession(session);
    resetLayers('admin', window.location.pathname);
    setShowLogoutNotice(false);
    setActiveAdminTable('universities');
    setIsAdminSettingsOpen(false);
    setPortalSession(session);
    setIsShowingStartScreen(false);
  };

  const isInsidePortal = Boolean(portalSession) && !isShowingStartScreen;
  const isAuthenticatedInnerView =
    isInsidePortal && (!isAdminRoute || portalSession?.mode === 'admin');
  const { setThemeEnabled } = useTheme();

  useLayoutEffect(() => {
    setThemeEnabled(isAuthenticatedInnerView);
  }, [isAuthenticatedInnerView, setThemeEnabled]);

  const handleHeaderStepBack = useCallback(() => {
    if (requestStepBack()) return;
    if (portalSession?.mode === 'admin') {
      if (isAdminSettingsOpenRef.current) {
        setIsAdminSettingsOpen(false);
        return;
      }
      if (activeAdminTableRef.current !== 'universities') {
        setActiveAdminTable('universities');
      }
      return;
    }
    if (activeTabRef.current === 'settings') {
      setActiveTab(previousGuestTabRef.current);
      return;
    }
    if (activeTabRef.current !== 'lookup') {
      setActiveTab('lookup');
    }
  }, [portalSession?.mode, requestStepBack]);

  const handleBackToGuestLogin = useCallback(() => {
    setCameFromAdmin(true);
    setShowLogoutNotice(false);
    if (requestStepBack('admin-login')) {
      return;
    }
    resetLayers('public', '/');
    setCurrentPath('/');
  }, [requestStepBack, resetLayers]);

  const handleNavigateToAdminLogin = useCallback(() => {
    setCameFromAdmin(true);
    setShowLogoutNotice(false);
    setCurrentPath('/admin');
    pushLayer(
      'admin-login',
      () => {
        setCurrentPath('/');
      },
      { url: '/admin' }
    );
  }, [pushLayer]);

  const handleRequestLogout = () => {
    setShowLogoutConfirm(true);
    pushLayer('logout-modal', () => {
      setShowLogoutConfirm(false);
    });
  };

  const handleCancelLogout = () => {
    if (!requestStepBack('logout-modal')) {
      setShowLogoutConfirm(false);
    }
  };

  const handleConfirmLogout = () => {
    setShowLogoutConfirm(false);
    setIsAdminSettingsOpen(false);
    setIsShowingStartScreen(true);
    setActiveTab('lookup');
    setActiveAdminTable('universities');
    clearStoredPortalSession();
    const targetUrl = isAdminPathname(currentPathRef.current) ? '/admin' : '/';
    if (!isAdminPathname(currentPathRef.current)) {
      setCameFromAdmin(false);
    }
    resetLayers('public', targetUrl);
    setPortalSession(null);
    setShowLogoutNotice(true);
  };

  if (isAdminRoute && (portalSession?.mode !== 'admin' || isShowingStartScreen)) {
    return (
      <AdminLoginModal
        isOpen={true}
        variant="page"
        onClose={handleBackToGuestLogin}
        onSuccess={handleAdminLogin}
        onBackToGuestLogin={handleBackToGuestLogin}
        initialEmail=""
        logoutNotice={showLogoutNotice}
        onDismissLogoutNotice={() => setShowLogoutNotice(false)}
      />
    );
  }

  if (!portalSession || isShowingStartScreen) {
    return (
      <LoginGateScreen
        universities={db.universities}
        isLoading={isLoading}
        dbError={dbError}
        activeSession={null}
        onLogin={handlePortalLogin}
        onAdminLogin={handleNavigateToAdminLogin}
        showContinueToAdminLogin={cameFromAdmin}
        onContinueToAdminLogin={handleNavigateToAdminLogin}
        logoutNotice={showLogoutNotice}
        onDismissLogoutNotice={() => setShowLogoutNotice(false)}
      />
    );
  }

  if (portalSession.mode === 'admin') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] pb-12 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
        <AdminTopNav
          adminEmail={portalSession.email}
          adminName={currentAdminEntry?.record.name ?? ''}
          adminPhotoUrl={currentAdminEntry?.record.photoUrl}
          adminLastLoginAt={currentAdminEntry?.record.lastLoginAt ?? portalSession.loggedInAt}
          adminLoginCount={currentAdminEntry?.record.loginCount}
          onUpdateAdminPhoto={activeAdminEmail ? handleUpdateCurrentAdminPhoto : undefined}
          activeTable={activeAdminTable}
          isSettingsActive={isAdminSettingsOpen}
          onSelectTable={handleSelectAdminTable}
          onOpenSettings={handleOpenAdminSettings}
          counts={{
            universities: db.universities.length,
            guests: db.guestsTeams.length,
            accommodation: db.accommodations.length,
            meals: db.meals.length,
            events: db.eventsSchedule.length,
            verified_guests: verifiedGuests.length,
          }}
          onBack={handleHeaderStepBack}
          onLogout={handleRequestLogout}
        />

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {isAdminSettingsOpen ? (
            <SettingsView
              isAdmin={true}
              currentAdminEmail={portalSession.email}
              onSelfRemoved={handleConfirmLogout}
              onBack={() => {
                if (!requestStepBack('admin-settings')) {
                  setIsAdminSettingsOpen(false);
                }
              }}
              backLabel="Back to Admin"
            />
          ) : (
            <AdminPanelView
              db={db}
              verifiedGuests={verifiedGuests}
              isLoading={isLoading}
              dbError={dbError}
              activeTable={activeAdminTable}
              onSelectTable={handleSelectAdminTable}
              createUniversity={createUniversity}
              updateUniversity={updateUniversity}
              deleteUniversity={deleteUniversity}
              createGuestTeam={createGuestTeam}
              updateGuestTeam={updateGuestTeam}
              deleteGuestTeam={deleteGuestTeam}
              createAccommodation={createAccommodation}
              updateAccommodation={updateAccommodation}
              deleteAccommodation={deleteAccommodation}
              createMeal={createMeal}
              updateMeal={updateMeal}
              deleteMeal={deleteMeal}
              createEvent={createEvent}
              updateEvent={updateEvent}
              deleteEvent={deleteEvent}
              deleteVerifiedGuest={deleteVerifiedGuest}
            />
          )}
        </main>

        <footer className="mx-auto mt-8 max-w-7xl border-t border-slate-200 px-4 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:px-6 lg:px-8">
          <span>University Guest Management System · Admin Database Manager</span>
        </footer>

        <LogoutConfirmModal
          isOpen={showLogoutConfirm}
          onCancel={handleCancelLogout}
          onConfirm={handleConfirmLogout}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-20 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100 md:pb-12">
      <TopNav
        activeTab={activeTab}
        onSelectTab={handleSelectGuestTab}
        onBack={handleHeaderStepBack}
        onLogout={handleRequestLogout}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {activeTab === 'lookup' && (
          <GuestLookupView
            db={db}
            isLoading={isLoading}
            portalSession={portalSession}
            lookupGuestDashboard={lookupGuestDashboard}
            onAdminSwitchPreview={
              portalSession.isAdminPreview ? handleAdminSwitchPreview : undefined
            }
          />
        )}

        {activeTab === 'schedule' && <ScheduleMealsView db={db} />}

        {activeTab === 'settings' && (
          <SettingsView
            onBack={() => {
              if (!requestStepBack('guest-tab')) {
                setActiveTab(previousGuestTab);
              }
            }}
            backLabel={previousGuestTab === 'schedule' ? 'Back to Meals & Events' : 'Back to Guest Lookup'}
          />
        )}
      </main>

      <footer className="mx-auto mt-8 max-w-7xl border-t border-slate-200 px-4 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:px-6 lg:px-8">
        <span>University Guest Management System · Campus Guest Guide</span>
      </footer>

      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        onCancel={handleCancelLogout}
        onConfirm={handleConfirmLogout}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <NavHistoryProvider>
        <AppContent />
      </NavHistoryProvider>
    </ThemeProvider>
  );
}
