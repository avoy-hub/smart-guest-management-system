import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BedDouble,
  CalendarClock,
  GraduationCap,
  LogOut,
  Menu,
  ShieldCheck,
  Trash2,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export type AdminTableTab = 'universities' | 'guests' | 'accommodation' | 'meals' | 'events';

interface AdminTopNavProps {
  adminEmail: string;
  activeTable: AdminTableTab;
  onSelectTable: (tab: AdminTableTab) => void;
  counts: Record<AdminTableTab, number>;
  onClearAllData: () => void;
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
];

export const AdminTopNav: React.FC<AdminTopNavProps> = ({
  adminEmail,
  activeTable,
  onSelectTable,
  counts,
  onClearAllData,
  onBack,
  onLogout,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const trimmedEmail = adminEmail.trim();

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  const handleSelectSection = (tab: AdminTableTab) => {
    onSelectTable(tab);
    setMenuOpen(false);
  };

  const handleClearAll = () => {
    setMenuOpen(false);
    onClearAllData();
  };

  const handleBack = () => {
    setMenuOpen(false);
    onBack();
  };

  const handleLogout = () => {
    setMenuOpen(false);
    onLogout();
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-blue-500 to-teal-500"
        />
        <div className="relative mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span className="font-display text-base sm:text-lg font-bold tracking-tight bg-gradient-to-r from-blue-700 to-teal-600 bg-clip-text text-transparent whitespace-nowrap">
              CampusGuest
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#2563EB] whitespace-nowrap">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Admin</span>
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            {trimmedEmail ? (
              <span
                title={trimmedEmail}
                className="max-w-[140px] truncate text-xs font-medium text-slate-500 sm:max-w-[260px]"
              >
                {trimmedEmail}
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="admin-nav-drawer"
              aria-label={menuOpen ? 'Close admin menu' : 'Open admin menu'}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>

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
                className="absolute inset-x-0 top-full z-40 border-b border-slate-200 bg-white px-4 py-3 shadow-xl md:inset-x-auto md:right-6 md:top-[calc(100%+8px)] md:w-80 md:rounded-xl md:border lg:right-8"
              >
                {trimmedEmail ? (
                  <div className="mb-2 border-b border-slate-100 px-2 pb-2.5">
                    <p className="text-[11px] font-medium text-slate-400">Signed in as</p>
                    <p className="truncate text-xs font-semibold text-slate-800">{trimmedEmail}</p>
                  </div>
                ) : null}

                <div className="flex flex-col gap-1">
                  {ADMIN_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTable === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectSection(item.id)}
                        className={`flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                          isActive
                            ? 'bg-blue-50 font-semibold text-[#2563EB]'
                            : 'font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="font-mono">{item.label}</span>
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 tabular-nums">
                          {counts[item.id]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Clear All Event Data</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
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
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-slate-950/35 backdrop-blur-[1px]"
          />
        )}
      </AnimatePresence>
    </>
  );
};
