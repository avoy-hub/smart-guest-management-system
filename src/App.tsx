/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminPanelView } from './components/AdminPanelView';
import { GuestLookupView } from './components/GuestLookupView';
import { LoginGateScreen, LoginGateSubmitPayload } from './components/LoginGateScreen';
import { LogoutConfirmModal } from './components/LogoutConfirmModal';
import { ScheduleMealsView } from './components/ScheduleMealsView';
import { ActiveTab, TopNav } from './components/TopNav';
import { findEmailLockInRtdb } from './db/lockedEmails';
import { useRelationalDatabase } from './db/relationalEngine';
import { GuestRole } from './db/types';
import { isSafeImageUrl } from './utils/universityImageFetcher';

const PORTAL_SESSION_KEY = 'smart_guest_portal_session';

export interface GuestPortalSession {
  mode: 'guest';
  email: string;
  role?: GuestRole;
  uniId: number;
  lockedUniId: number;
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
    const raw = window.localStorage.getItem(PORTAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.email !== 'string' || !parsed.email.trim()) {
      return null;
    }

    if (parsed.mode === 'admin') {
      return {
        mode: 'admin',
        email: parsed.email.trim(),
        loggedInAt: typeof parsed.loggedInAt === 'string' ? parsed.loggedInAt : '',
      };
    }

    if (
      typeof parsed.uniId === 'number' &&
      typeof parsed.uniName === 'string' &&
      parsed.uniName.trim().length > 0
    ) {
      const storedRole =
        parsed.role === 'Student' || parsed.role === 'Teacher' ? parsed.role : undefined;
      const storedLockedUniId =
        typeof parsed.lockedUniId === 'number' ? parsed.lockedUniId : parsed.uniId;
      return {
        mode: 'guest',
        email: parsed.email.trim(),
        ...(storedRole ? { role: storedRole } : {}),
        uniId: storedLockedUniId,
        lockedUniId: storedLockedUniId,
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

  // Verify any active guest session against live /Locked_Emails in Firebase RTDB
  useEffect(() => {
    if (!portalSession || portalSession.mode !== 'guest') return;
    let cancelled = false;

    const verifyGuestLock = async () => {
      try {
        const lockEntry = await findEmailLockInRtdb(portalSession.email);
        if (cancelled) return;
        if (!lockEntry || lockEntry.record.uni_id !== portalSession.lockedUniId) {
          try {
            window.localStorage.removeItem(PORTAL_SESSION_KEY);
          } catch {
            // Ignore storage errors
          }
          setPortalSession(null);
        }
      } catch {
        // Keep current session on transient network failure; runtime UI still filters strictly by lockedUniId
      }
    };

    void verifyGuestLock();
    return () => {
      cancelled = true;
    };
  }, [portalSession?.mode, portalSession?.email, portalSession?.mode === 'guest' ? portalSession.lockedUniId : null]);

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

  const handlePortalLogin = ({ email, university }: LoginGateSubmitPayload) => {
    const session: GuestPortalSession = {
      mode: 'guest',
      email,
      uniId: university.uni_id,
      lockedUniId: university.uni_id,
      uniName: university.uni_name,
      uniShortCode: university.short_code,
      uniImageUrl: isSafeImageUrl(university.imageUrl) ? university.imageUrl : undefined,
      uniIsCustomImage: Boolean(university.isCustomImage),
      loggedInAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(PORTAL_SESSION_KEY, JSON.stringify(session));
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
    try {
      window.localStorage.setItem(PORTAL_SESSION_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage errors in restricted environments
    }
    setShowAdminLoginModal(false);
    setShowLogoutNotice(false);
    setPortalSession(session);
    setIsShowingStartScreen(false);
  };

  const handleNavigateBackToStart = () => {
    setIsShowingStartScreen(true);
  };

  const handleResumeSession = () => {
    setIsShowingStartScreen(false);
  };

  const handleRequestLogout = () => {
    setShowLogoutConfirm(true);
  };

  const handleConfirmLogout = () => {
    setShowLogoutConfirm(false);
    setIsShowingStartScreen(false);
    setActiveTab('lookup');
    try {
      window.localStorage.removeItem(PORTAL_SESSION_KEY);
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
          onOpenAdminLogin={() => setShowAdminLoginModal(true)}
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
        <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
          <div
            aria-hidden="true"
            className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-blue-500 to-teal-500"
          />
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <span className="font-display text-base sm:text-lg font-bold tracking-tight bg-gradient-to-r from-blue-700 to-teal-600 bg-clip-text text-transparent whitespace-nowrap">
                CampusGuest
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#2563EB]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Organizer Console</span>
              </span>
            </div>
            <span className="hidden text-xs font-medium text-slate-500 sm:inline">
              {portalSession.email}
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <AdminPanelView
            db={db}
            isLoading={isLoading}
            dbError={dbError}
            onBack={handleNavigateBackToStart}
            onLock={handleRequestLogout}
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
          <span>University Guest Management System · Organizer Console</span>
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
