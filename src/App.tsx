/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Lock, LogOut, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AdminPanelView } from './components/AdminPanelView';
import { GuestLookupView } from './components/GuestLookupView';
import { LogoutConfirmModal } from './components/LogoutConfirmModal';
import { PinLoginModal } from './components/PinLoginModal';
import { ScheduleMealsView } from './components/ScheduleMealsView';
import { SchemaViewerView } from './components/SchemaViewerView';
import { ActiveTab, TopNav } from './components/TopNav';
import { WelcomeIntroScreen } from './components/WelcomeIntroScreen';
import { useRelationalDatabase } from './db/relationalEngine';
import { COMPLETE_SCHEMA_SQL } from './db/schemaSqlText';

export default function App() {
  const [showIntro, setShowIntro] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('lookup');
  const [isOrganizerUnlocked, setIsOrganizerUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showLogoutNotice, setShowLogoutNotice] = useState(false);

  useEffect(() => {
    if (!showLogoutNotice) return;
    const timer = setTimeout(() => {
      setShowLogoutNotice(false);
    }, 3500);
    return () => clearTimeout(timer);
  }, [showLogoutNotice]);

  const handleDismissIntro = useCallback(() => {
    setShowIntro(false);
  }, []);

  const {
    db,
    resetToDemo,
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

  const handleDownloadSchema = () => {
    const blob = new Blob([COMPLETE_SCHEMA_SQL], { type: 'application/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'schema.sql';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLockOrganizer = () => {
    setShowLogoutConfirm(true);
  };

  const handleConfirmLogout = () => {
    setShowLogoutConfirm(false);
    setIsOrganizerUnlocked(false);
    if (activeTab === 'schema' || activeTab === 'admin') {
      setActiveTab('lookup');
    }
    setShowLogoutNotice(true);
  };

  const handleUnlockSuccess = () => {
    setIsOrganizerUnlocked(true);
    setShowPinModal(false);
    setShowLogoutNotice(false);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-20 md:pb-12">
      <AnimatePresence>
        {showIntro && <WelcomeIntroScreen onEnter={handleDismissIntro} />}
      </AnimatePresence>

      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isOrganizerUnlocked={isOrganizerUnlocked}
        onDownloadSchema={handleDownloadSchema}
        onLockOrganizer={handleLockOrganizer}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {activeTab === 'lookup' && (
          <GuestLookupView
            db={db}
            isOrganizerUnlocked={isOrganizerUnlocked}
            lookupGuestDashboard={lookupGuestDashboard}
            onNavigateToAdmin={() => setActiveTab('admin')}
          />
        )}

        {activeTab === 'schedule' && <ScheduleMealsView db={db} />}

        {activeTab === 'schema' && isOrganizerUnlocked && (
          <SchemaViewerView db={db} onDownloadSchema={handleDownloadSchema} />
        )}

        {activeTab === 'admin' && isOrganizerUnlocked && (
          <AdminPanelView
            db={db}
            isUnlocked={isOrganizerUnlocked}
            onUnlock={() => setIsOrganizerUnlocked(true)}
            onLock={handleLockOrganizer}
            onResetToDemo={resetToDemo}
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
        )}
      </main>

      <footer className="mx-auto mt-8 max-w-7xl border-t border-slate-200 px-4 pt-6 text-xs text-slate-500 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span>University Guest Management System · Campus Guest Guide</span>

          <div className="flex items-center gap-4">
            {!isOrganizerUnlocked ? (
              <button
                type="button"
                onClick={() => setShowPinModal(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-slate-500 transition-colors hover:text-slate-800"
              >
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span>Login</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('schema')}
                  className="hover:text-slate-900 hover:underline"
                >
                  Schema &amp; SQL
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  className="hover:text-slate-900 hover:underline"
                >
                  Admin Panel
                </button>
                <button
                  type="button"
                  onClick={handleLockOrganizer}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                >
                  <LogOut className="h-3 w-3" aria-hidden="true" />
                  <span>Logout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </footer>

      <PinLoginModal
        isOpen={showPinModal}
        onClose={() => setShowPinModal(false)}
        onSuccess={handleUnlockSuccess}
      />

      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        onCancel={() => setShowLogoutConfirm(false)}
        onConfirm={handleConfirmLogout}
      />

      <AnimatePresence>
        {showLogoutNotice && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-18 right-4 left-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-xs font-medium text-slate-800 shadow-lg md:bottom-6 md:left-auto md:right-6 md:mx-0"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
              <span>You have been logged out.</span>
            </div>
            <button
              type="button"
              onClick={() => setShowLogoutNotice(false)}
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
}
