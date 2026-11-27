/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminPanelView } from './components/AdminPanelView';
import { AdminTableTab, AdminTopNav } from './components/AdminTopNav';
import { GuestLookupView } from './components/GuestLookupView';
import { LoginGateScreen, LoginGateSubmitPayload } from './components/LoginGateScreen';
import { LogoutConfirmModal } from './components/LogoutConfirmModal';
import { ScheduleMealsView } from './components/ScheduleMealsView';
import { ActiveTab, TopNav } from './components/TopNav';
import { findEmailLockInRtdb } from './db/lockedEmails';
import { useRelationalDatabase } from './db/relationalEngine';
import { AccommodationGender, GuestRole } from './db/types';
import { isSafeImageUrl } from './utils/universityImageFetcher';

const PORTAL_SESSION_KEY = 'smart_guest_portal_session';

export interface GuestPortalSession {
  mode: 'guest';
  email: string;
  passcode: string;
  isAutoLogin?: boolean;
  role?: GuestRole;
  uniId: number;
  lockedUniId: number;
  lockedGender?: AccommodationGender;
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

function readStoredPortalSession(): PortalSession | null {
  try {
    const raw =
      window.localStorage.getItem(PORTAL_SESSION_KEY) ??
      window.sessionStorage.getItem(PORTAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

    if (parsed.mode === 'admin') {
      return {
        mode: 'admin',
        email: typeof parsed.email === 'string' ? parsed.email.trim() : '',
        loggedInAt: typeof parsed.loggedInAt === 'string' ? parsed.loggedInAt : '',
      };
    }

    const isAutoLogin = Boolean(parsed.isAutoLogin);
    const rawEmail = typeof parsed.email === 'string' ? parsed.email.trim() : '';
    if (!isAutoLogin && !rawEmail) {
      return null;
    }

    const parsedGender =
      parsed.lockedGender === 'Male' || parsed.lockedGender === 'Female'
        ? parsed.lockedGender
        : undefined;

    if (
      typeof parsed.uniId === 'number' &&
      typeof parsed.uniName === 'string' &&
      parsed.uniName.trim().length > 0 &&
      (isAutoLogin || parsedGender !== undefined)
    ) {
      const storedRole =
        parsed.role === 'Student' || parsed.role === 'Teacher' ? parsed.role : undefined;
      const storedLockedUniId =
        typeof parsed.lockedUniId === 'number' ? parsed.lockedUniId : parsed.uniId;
      return {
        mode: 'guest',
        email: isAutoLogin ? '' : rawEmail,
        passcode: isAutoLogin
          ? ''
          : typeof parsed.passcode === 'string'
            ? parsed.passcode.trim()
            : '',
        ...(isAutoLogin ? { isAutoLogin: true } : {}),
        ...(storedRole ? { role: storedRole } : {}),
        uniId: storedLockedUniId,
        lockedUniId: storedLockedUniId,
        ...(parsedGender ? { lockedGender: parsedGender } : {}),
        uniName: parsed.uniName.trim(),
        uniShortCode: typeof parsed.uniShortCode === 'string' ? parsed.uniShortCode : '',
        uniImageUrl: isSafeImageUrl(parsed.uniImageUrl) ? parsed.uniImageUrl : undefined,
        uniIsCustomImage: Boolean(parsed.uniIsCustomImage),
        loggedInAt: typeof parsed.loggedInAt === 'string' ? parsed.loggedInAt : '',
      };
    }

    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const [portalSession, setPortalSession] = useState<PortalSession | null>(() =>
    readStoredPortalSession()
  );
  const [isShowingStartScreen, setIsShowingStartScreen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('lookup');
  const [activeAdminTable, setActiveAdminTable] = useState<AdminTableTab>('universities');
  const [showAdminClearAllModal, setShowAdminClearAllModal] = useState(false);
  const [showAdminLoginModal, setShowAdminLoginModal] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showLogoutNotice, setShowLogoutNotice] = useState(false);

  useEffect(() => {
    if (!showLogoutNotice) return;
    const timer = setTimeout(() => {
      setShowLogoutNotice(false);
    }, 3500);
    return () => clearTimeout(timer);
  }, [showLogoutNotice]);

  // Verify any active regular guest session against live /Locked_Emails in Firebase RTDB
  useEffect(() => {
    if (!portalSession || portalSession.mode !== 'guest' || portalSession.isAutoLogin) return;
    let cancelled = false;

    const verifyGuestLock = async () => {
      try {
        const lockEntry = await findEmailLockInRtdb(portalSession.email);
        if (cancelled) return;
        if (
          !lockEntry ||
          lockEntry.record.uni_id !== portalSession.lockedUniId ||
          (lockEntry.record.gender &&
            portalSession.lockedGender &&
            lockEntry.record.gender !== portalSession.lockedGender)
        ) {
          try {
            window.localStorage.removeItem(PORTAL_SESSION_KEY);
            window.sessionStorage.removeItem(PORTAL_SESSION_KEY);
          } catch {
            // Ignore storage errors
          }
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
    portalSession?.mode === 'guest' ? portalSession.isAutoLogin : null,
    portalSession?.mode === 'guest' ? portalSession.lockedUniId : null,
    portalSession?.mode === 'guest' ? portalSession.lockedGender : null,
  ]);

  const {
    db,
    isLoading,
    dbError,
    clearAllEventData,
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
  } = useRelationalDatabase();

  const handlePortalLogin = ({
    email,
    university,
    gender,
    passcode,
    isAutoLogin,
  }: LoginGateSubmitPayload) => {
    const autoMode = Boolean(isAutoLogin);
    const session: GuestPortalSession = {
      mode: 'guest',
      email: autoMode ? '' : email.trim().toLowerCase(),
      passcode: autoMode ? '' : passcode.trim(),
      ...(autoMode ? { isAutoLogin: true } : {}),
      uniId: university.uni_id,
      lockedUniId: university.uni_id,
      ...(!autoMode && gender ? { lockedGender: gender } : {}),
      uniName: university.uni_name,
      uniShortCode: university.short_code,
      uniImageUrl: isSafeImageUrl(university.imageUrl) ? university.imageUrl : undefined,
      uniIsCustomImage: Boolean(university.isCustomImage),
      loggedInAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(session);
    try {
      window.localStorage.setItem(PORTAL_SESSION_KEY, serialized);
      window.sessionStorage.setItem(PORTAL_SESSION_KEY, serialized);
    } catch {
      // Ignore storage errors in restricted environments
    }
    setPortalSession(session);
    setIsShowingStartScreen(false);
    setShowLogoutNotice(false);
    setActiveTab('lookup');
  };

  const handleAdminLogin = (adminEmail: string) => {
    const session: AdminPortalSession = {
      mode: 'admin',
      email: adminEmail,
      loggedInAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(session);
    try {
      window.localStorage.setItem(PORTAL_SESSION_KEY, serialized);
      window.sessionStorage.setItem(PORTAL_SESSION_KEY, serialized);
    } catch {
      // Ignore storage errors in restricted environments
    }
    setShowAdminLoginModal(false);
    setShowLogoutNotice(false);
    setPortalSession(session);
    setIsShowingStartScreen(false);
  };

  const isInsidePortal = Boolean(portalSession) && !isShowingStartScreen;

  const handleNavigateBackToStart = useCallback(() => {
    setIsShowingStartScreen(true);
  }, []);

  const handleResumeSession = useCallback(() => {
    setIsShowingStartScreen(false);
  }, []);

  const isInsidePortalRef = useRef(isInsidePortal);
  isInsidePortalRef.current = isInsidePortal;
  const showLogoutConfirmRef = useRef(showLogoutConfirm);
  showLogoutConfirmRef.current = showLogoutConfirm;
  const showAdminClearAllModalRef = useRef(showAdminClearAllModal);
  showAdminClearAllModalRef.current = showAdminClearAllModal;
  const showAdminLoginModalRef = useRef(showAdminLoginModal);
  showAdminLoginModalRef.current = showAdminLoginModal;

  // Guard browser / Android hardware Back button so it never exits the tab or logs out
  useEffect(() => {
    try {
      const currentAppView = (window.history.state as { appView?: string } | null)?.appView;
      if (currentAppView !== 'guard' && currentAppView !== 'active') {
        window.history.pushState({ appView: 'guard' }, '', window.location.href);
      }
    } catch {
      // Ignore history API restrictions
    }

    const handlePopState = () => {
      try {
        if (showLogoutConfirmRef.current) {
          setShowLogoutConfirm(false);
          window.history.pushState({ appView: 'active' }, '', window.location.href);
          return;
        }
        if (showAdminClearAllModalRef.current) {
          setShowAdminClearAllModal(false);
          window.history.pushState({ appView: 'active' }, '', window.location.href);
          return;
        }
        if (showAdminLoginModalRef.current) {
          setShowAdminLoginModal(false);
          window.history.pushState({ appView: 'guard' }, '', window.location.href);
          return;
        }
        if (isInsidePortalRef.current) {
          window.history.pushState({ appView: 'guard' }, '', window.location.href);
          handleNavigateBackToStart();
          return;
        }
        window.history.pushState({ appView: 'guard' }, '', window.location.href);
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
    setShowAdminClearAllModal(false);
    setIsShowingStartScreen(false);
    setActiveTab('lookup');
    try {
      window.localStorage.removeItem(PORTAL_SESSION_KEY);
      window.sessionStorage.removeItem(PORTAL_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
    setPortalSession(null);
    setShowLogoutNotice(true);
  };

  if (!portalSession || isShowingStartScreen) {
    return (
      <>
        <LoginGateScreen
          universities={db.universities}
          isLoading={isLoading}
          dbError={dbError}
          activeSession={portalSession}
          onResumeSession={handleResumeSession}
          onLogin={handlePortalLogin}
          onOpenAdminLogin={() => {
            if (portalSession?.mode === 'admin') {
              handleResumeSession();
            } else {
              setShowAdminLoginModal(true);
            }
          }}
          logoutNotice={showLogoutNotice}
          onDismissLogoutNotice={() => setShowLogoutNotice(false)}
        />
        <AdminLoginModal
          isOpen={showAdminLoginModal}
          onClose={() => setShowAdminLoginModal(false)}
          onSuccess={handleAdminLogin}
        />
      </>
    );
  }

  if (portalSession.mode === 'admin') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-12">
        <AdminTopNav
          adminEmail={portalSession.email}
          activeTable={activeAdminTable}
          onSelectTable={setActiveAdminTable}
          counts={{
            universities: db.universities.length,
            guests: db.guestsTeams.length,
            accommodation: db.accommodations.length,
            meals: db.meals.length,
            events: db.eventsSchedule.length,
          }}
          onClearAllData={() => setShowAdminClearAllModal(true)}
          onBack={handleNavigateBackToStart}
          onLogout={handleRequestLogout}
        />

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <AdminPanelView
            db={db}
            isLoading={isLoading}
            dbError={dbError}
            activeTable={activeAdminTable}
            onSelectTable={setActiveAdminTable}
            showClearAllModal={showAdminClearAllModal}
            onOpenClearAllModal={() => setShowAdminClearAllModal(true)}
            onCloseClearAllModal={() => setShowAdminClearAllModal(false)}
            onClearAllData={clearAllEventData}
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
          />
        </main>

        <footer className="mx-auto mt-8 max-w-7xl border-t border-slate-200 px-4 pt-6 text-xs text-slate-500 sm:px-6 lg:px-8">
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
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-20 md:pb-12">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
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
          />
        )}

        {activeTab === 'schedule' && <ScheduleMealsView db={db} />}
      </main>

      <footer className="mx-auto mt-8 max-w-7xl border-t border-slate-200 px-4 pt-6 text-xs text-slate-500 sm:px-6 lg:px-8">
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
