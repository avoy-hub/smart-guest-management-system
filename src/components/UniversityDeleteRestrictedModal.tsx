import React, { useEffect, useRef } from 'react';
import { ShieldAlert } from 'lucide-react';
import { University } from '../db/types';

interface UniversityDeleteRestrictedModalProps {
  university: University | null;
  linkedTeamsCount: number;
  linkedAccommodationsCount: number;
  onClose: () => void;
}

export const UniversityDeleteRestrictedModal: React.FC<
  UniversityDeleteRestrictedModalProps
> = ({ university, linkedTeamsCount, linkedAccommodationsCount, onClose }) => {
  const okButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!university) return;
    const timer = setTimeout(() => {
      okButtonRef.current?.focus();
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [university]);

  if (!university) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="uni-delete-restricted-title"
      aria-describedby="uni-delete-restricted-desc"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl dark:border-rose-500/30 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950/70 dark:text-rose-400">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="uni-delete-restricted-title"
              className="font-display text-base font-bold text-slate-900 dark:text-white"
            >
              Deletion Restricted (ON DELETE RESTRICT)
            </h2>
            <p
              id="uni-delete-restricted-desc"
              className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300"
            >
              Cannot delete{' '}
              <strong className="text-slate-900 dark:text-white">{university.uni_name}</strong>{' '}
              because it currently has{' '}
              <strong className="text-rose-700 dark:text-rose-400">
                {linkedTeamsCount} linked team(s)
              </strong>{' '}
              and{' '}
              <strong className="text-rose-700 dark:text-rose-400">
                {linkedAccommodationsCount} accommodation record(s)
              </strong>
              . Please delete all linked teams and accommodation records first before deleting this
              university.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-rose-200/80 bg-rose-50/70 px-3.5 py-2.5 text-[11px] font-medium text-rose-900 dark:border-rose-500/25 dark:bg-rose-950/35 dark:text-rose-200">
          Delete all {linkedTeamsCount} team(s) under <span className="font-mono font-semibold">Guests_Teams</span> and{' '}
          {linkedAccommodationsCount} record(s) under{' '}
          <span className="font-mono font-semibold">Accommodation</span> to unlock deletion for{' '}
          <span className="font-mono font-semibold">{university.short_code}</span>.
        </div>

        <div className="mt-5 flex justify-end">
          <button
            ref={okButtonRef}
            type="button"
            onClick={onClose}
            className="min-h-[40px] cursor-pointer rounded-xl bg-slate-900 px-6 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
};
