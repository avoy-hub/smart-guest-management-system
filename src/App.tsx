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

const LEGACY_PORTAL_SESSION_KEY = 'smart_guest_portal_session';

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

function clearLegacyStoredSession(): null {
  try {
    window.localStorage.removeItem(LEGACY_PORTAL_SESSION_KEY);
    window.sessionStorage.removeItem(LEGACY_PORTAL_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
  return null;
}

function AppContent() {
  const [portalSession, setPortalSession] = useState<PortalSession | null>(() =>
    clearLegacyStoredSession()
  );
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname);
  const [cameFromAdmin, setCameFromAdmin] = useState<boolean>(false);
  const [isShowingStartScreen, setIsShowingStartScreen] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('lookup');
  const [previousGuestTab, setPreviousGuestTab] = useState<'lookup' | 'schedule'>('lookup');
  const [activeAdminTable, setActiveAdminTable] = useState<AdminTableTab>('universities');
  const [isAdminSettingsOpen, setIsAdminSettingsOpen] = useState(false);
  const [currentAdminEntry, setCurrentAdminEntry] = useState<AuthorizedAdminEntry | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showLogoutNotice, setShowLogoutNotice] = useState(false);

  const handleSelectGuestTab = useCallback((nextTab: ActiveTab) => {
    setActiveTab((prev) => {
      if (nextTab === 'settings' && prev !== 'settings') {
        setPreviousGuestTab(prev);
      }
      return nextTab;
    });
  }, []);

  const isAdminRoute = isAdminPathname(currentPath);

  useEffect(() => {
    if (!showLogoutNotice) return;
    const timer = setTimeout(() => {
      setShowLogoutNotice(false);
    }, 3500);
    return () => clearTimeout(timer);
  }, [showLogoutNotice]);

  // Verify any active regular guest session against live /Locked_Emails in Firebase RTDB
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
            setPortalSession({
              ...portalSession,
              isAdminPreview: false,
            });
            return;
          }
        } catch {
          // Fall through to full sign-out on revocation
        }

        if (cancelled) return;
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
  ]);

  // Keep active Admin's profile (name, photoUrl, lastLoginAt, loginCount) synced live from authorized_admins
  const activeAdminEmail =
    portalSession?.mode === 'admin' ? normalizeEmail(portalSession.email) : '';
  useEffect(() => {
    if (!activeAdminEmail) {
      setCurrentAdminEntry(null);
      return;
    }
    const unsubscribe = subscribeAuthorizedAdmins((entries) => {
      const matched = entries.find((entry) => entry.record.email === activeAdminEmail) ?? null;
      setCurrentAdminEntry(matched);
    });
    return () => unsubscribe();
  }, [activeAdminEmail]);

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

      setPortalSession(updatedSession);
      return { ok: true };
    },
    [portalSession]
  );

  const handleAdminLogin = (adminEmail: string) => {
    const session: AdminPortalSession = {
      mode: 'admin',
      email: adminEmail,
      loggedInAt: new Date().toISOString(),
    };
    setShowLogoutNotice(false);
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

  const handleNavigateBackToStart = useCallback(() => {
    setIsAdminSettingsOpen(false);
    setIsShowingStartScreen(true);
    setPortalSession(null);
  }, []);

  const navigateTo = useCallback(
    (path: string, fromAdmin = false) => {
      setCurrentPath(path);
      setCameFromAdmin(fromAdmin);
      setShowLogoutNotice(false);
      if (portalSession) {
        setIsShowingStartScreen(true);
      }
      try {
        window.history.pushState({ appView: 'guard', fromAdmin }, '', path);
      } catch {
        // Ignore history API restrictions
      }
    },
    [portalSession]
  );

  const handleBackToGuestLogin = useCallback(() => {
    navigateTo('/', true);
  }, [navigateTo]);

  const handleNavigateToAdminLogin = useCallback(() => {
    navigateTo('/admin', true);
  }, [navigateTo]);

  const isInsidePortalRef = useRef(isInsidePortal);
  isInsidePortalRef.current = isInsidePortal;
  const currentPathRef = useRef(currentPath);
  currentPathRef.current = currentPath;
  const cameFromAdminRef = useRef(cameFromAdmin);
  cameFromAdminRef.current = cameFromAdmin;
  const navigateToRef = useRef(navigateTo);
  navigateToRef.current = navigateTo;
  const showLogoutConfirmRef = useRef(showLogoutConfirm);
  showLogoutConfirmRef.current = showLogoutConfirm;

  // Guard browser / Android hardware Back button and keep / vs /admin routing synced
  useEffect(() => {
    try {
      const currentAppView = (window.history.state as { appView?: string } | null)?.appView;
      if (currentAppView !== 'guard' && currentAppView !== 'active') {
        window.history.pushState(
          { appView: 'guard', fromAdmin: cameFromAdminRef.current },
          '',
          window.location.href
        );
      }
    } catch {
      // Ignore history API restrictions
    }

    const handlePopState = (event: PopStateEvent) => {
      try {
        if (showLogoutConfirmRef.current) {
          setShowLogoutConfirm(false);
          window.history.pushState(
            { appView: 'active', fromAdmin: cameFromAdminRef.current },
            '',
            window.location.href
          );
          return;
        }
        if (isInsidePortalRef.current) {
          window.history.pushState(
            { appView: 'guard', fromAdmin: cameFromAdminRef.current },
            '',
            window.location.href
          );
          handleNavigateBackToStart();
          return;
        }

        const prevPath = currentPathRef.current;
        const nextPath = window.location.pathname;
        const popStateObj = event.state as { fromAdmin?: boolean } | null;

        if (isAdminPathname(prevPath) && !isAdminPathname(nextPath)) {
          setCurrentPath(nextPath);
          setCameFromAdmin(true);
          window.history.pushState({ appView: 'guard', fromAdmin: true }, '', nextPath);
          return;
        }

        if (isAdminPathname(prevPath) && isAdminPathname(nextPath)) {
          navigateToRef.current('/', true);
          return;
        }

        const preservedFromAdmin = Boolean(popStateObj?.fromAdmin) || cameFromAdminRef.current;
        setCurrentPath(nextPath);
        setCameFromAdmin(preservedFromAdmin);
        window.history.pushState(
          { appView: 'guard', fromAdmin: preservedFromAdmin },
          '',
          window.location.href
        );
      } catch {
        // Ignore history API restrictions
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [handleNavigateBackToStart]);

  // Push guarded active history state whenever entering the Guest Portal or Admin view
  useEffect(() => {
    if (!isInsidePortal) return;
    try {
      const currentAppView = (window.history.state as { appView?: string } | null)?.appView;
      if (currentAppView !== 'active') {
        window.history.pushState({ appView: 'active' }, '', window.location.href);
      }
    } catch {
      // Ignore history API restrictions
    }
  }, [isInsidePortal, portalSession?.mode, portalSession?.loggedInAt]);

  const handleRequestLogout = () => {
    setShowLogoutConfirm(true);
  };

  const handleConfirmLogout = () => {
    setShowLogoutConfirm(false);
    setIsAdminSettingsOpen(false);
    setIsShowingStartScreen(true);
    setActiveTab('lookup');
    clearLegacyStoredSession();
    if (!isAdminRoute) {
      setCameFromAdmin(false);
    }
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
          onSelectTable={(tab) => {
            setIsAdminSettingsOpen(false);
            setActiveAdminTable(tab);
          }}
          onOpenSettings={() => setIsAdminSettingsOpen(true)}
          counts={{
            universities: db.universities.length,
            guests: db.guestsTeams.length,
            accommodation: db.accommodations.length,
            meals: db.meals.length,
            events: db.eventsSchedule.length,
            verified_guests: verifiedGuests.length,
          }}
          onBack={handleNavigateBackToStart}
          onLogout={handleRequestLogout}
        />

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {isAdminSettingsOpen ? (
            <SettingsView
              isAdmin={true}
              currentAdminEmail={portalSession.email}
              onSelfRemoved={handleConfirmLogout}
              onBack={() => setIsAdminSettingsOpen(false)}
              backLabel="Back to Admin"
            />
          ) : (
            <AdminPanelView
              db={db}
              verifiedGuests={verifiedGuests}
              isLoading={isLoading}
              dbError={dbError}
              activeTable={activeAdminTable}
              onSelectTable={setActiveAdminTable}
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
          onCancel={() => setShowLogoutConfirm(false)}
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
        onBack={handleNavigateBackToStart}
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
            onBack={() => setActiveTab(previousGuestTab)}
            backLabel={previousGuestTab === 'schedule' ? 'Back to Meals & Events' : 'Back to Guest Lookup'}
          />
        )}
      </main>

      <footer className="mx-auto mt-8 max-w-7xl border-t border-slate-200 px-4 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:px-6 lg:px-8">
        <span>University Guest Management System · Campus Guest Guide</span>
      </footer>

      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        onCancel={() => setShowLogoutConfirm(false)}
        onConfirm={handleConfirmLogout}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}
