import React, { useEffect, useState } from 'react';
import { CalendarDays, Database, Download, LogOut, Menu, Search, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export type ActiveTab = 'lookup' | 'schedule' | 'schema' | 'admin';

interface TopNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  isOrganizerUnlocked: boolean;
  onDownloadSchema: () => void;
  onLockOrganizer: () => void;
}

interface NavItem {
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  organizerOnly?: boolean;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { id: 'lookup', label: 'Guest Lookup', mobileLabel: 'Lookup', icon: Search },
  { id: 'schedule', label: 'Meals & Events', mobileLabel: 'Venue', icon: CalendarDays },
  { id: 'schema', label: 'Schema & SQL', mobileLabel: 'Schema', icon: Database, organizerOnly: true },
  { id: 'admin', label: 'Admin Panel', mobileLabel: 'Admin', icon: ShieldCheck, organizerOnly: true },
];

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  isOrganizerUnlocked,
  onDownloadSchema,
  onLockOrganizer,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleItems = ALL_NAV_ITEMS.filter(
    (item) => !item.organizerOnly || isOrganizerUnlocked
  );

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleMobileSelect = (tab: ActiveTab) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  const handleMobileDownload = () => {
    onDownloadSchema();
    setMobileMenuOpen(false);
  };

  const handleMobileLogout = () => {
    setMobileMenuOpen(false);
    onLockOrganizer();
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-blue-500 to-teal-500"
        />
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 md:h-15 lg:gap-8 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleMobileSelect('lookup')}
            className="font-display text-base sm:text-lg font-bold tracking-tight bg-gradient-to-r from-blue-700 to-teal-600 bg-clip-text text-transparent whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB]"
          >
            CampusGuest
          </button>

          {/* Zone 2: Concise single-line navigation links (Desktop & Tablet md+) */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-3.5 lg:gap-7">
            {visibleItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-1.5 text-xs lg:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB] ${
                    isActive
                      ? 'text-[#2563EB]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[15px] h-0.5 rounded-full bg-[#2563EB]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3 (Desktop md+): Revealed only after Admin unlock */}
          {isOrganizerUnlocked ? (
            <div className="hidden md:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onDownloadSchema}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#2563EB] px-3 lg:px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline">Download schema.sql</span>
                <span className="lg:hidden">schema.sql</span>
              </button>
              <button
                type="button"
                onClick={onLockOrganizer}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                title="Logout"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          ) : (
            <div className="hidden md:block shrink-0" aria-hidden="true" />
          )}

          {/* Mobile Hamburger Menu Toggle (< md) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Mobile Dropdown Drawer (< md) */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.nav
              id="mobile-nav-drawer"
              aria-label="Mobile Menu"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-x-0 top-full z-40 border-b border-slate-200 bg-white px-4 py-3 shadow-lg md:hidden"
            >
              <div className="flex flex-col gap-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleMobileSelect(item.id)}
                      className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                        isActive
                          ? 'bg-blue-50 font-semibold text-[#2563EB]'
                          : 'font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {isOrganizerUnlocked && (
                <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={handleMobileDownload}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Download schema.sql</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleMobileLogout}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
                  >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-slate-950/35 backdrop-blur-[1px] md:hidden"
          />
        )}
      </AnimatePresence>

      {/* Mobile Bottom Tab Bar (Thumb Zone, within 15% sticky height cap) */}
      <nav
        aria-label="Mobile Navigation"
        className={`fixed bottom-0 left-0 right-0 z-30 grid h-14 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden ${
          isOrganizerUnlocked ? 'grid-cols-4' : 'grid-cols-2'
        }`}
      >
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleMobileSelect(item.id)}
              className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 px-1 transition-colors whitespace-nowrap ${
                isActive ? 'text-[#2563EB] font-semibold' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full text-[11px] leading-tight tracking-tight">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
