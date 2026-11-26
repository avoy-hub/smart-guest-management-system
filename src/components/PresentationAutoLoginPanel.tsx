/**
 * PRESENTATION DEMO ONLY — SAFE TO DELETE THIS COMPONENT & ITS USAGE IN LoginGateScreen.tsx
 * Provides a single 1-click Auto Login button for live demonstrations.
 */
import React, { useState } from 'react';
import { Loader2, Zap } from 'lucide-react';
import { lockEmailToUniversity } from '../db/lockedEmails';
import { University } from '../db/types';

interface PresentationAutoLoginPanelProps {
  universities: University[];
  selectedUniId?: number | '';
  isLoading: boolean;
  onAutoGuestLogin: (payload: { email: string; university: University }) => void;
}

export const PresentationAutoLoginPanel: React.FC<PresentationAutoLoginPanelProps> = ({
  universities,
  selectedUniId = '',
  isLoading,
  onAutoGuestLogin,
}) => {
  const [isBusy, setIsBusy] = useState(false);
  const [panelError, setPanelError] = useState('');

  const handleAutoLogin = async () => {
    if (isBusy || isLoading) return;
    const targetUni =
      (selectedUniId !== ''
        ? universities.find((u) => u.uni_id === selectedUniId)
        : undefined) ?? universities[0];

    if (!targetUni) {
      setPanelError('No university available in Firebase yet.');
      return;
    }

    setIsBusy(true);
    setPanelError('');
    try {
      const codeSlug = (targetUni.short_code || `uni${targetUni.uni_id}`)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');
      const demoEmail = `demo.${codeSlug || targetUni.uni_id}@presentation.guest`;
      const lockRes = await lockEmailToUniversity(demoEmail, targetUni);
      if (!lockRes.ok) {
        setPanelError(lockRes.error);
        return;
      }
      onAutoGuestLogin({ email: lockRes.record.email || demoEmail, university: targetUni });
    } catch (err) {
      setPanelError(
        err instanceof Error ? err.message : 'Unable to complete auto-login.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <button
        type="button"
        disabled={isBusy || isLoading}
        onClick={() => void handleAutoLogin()}
        className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-[#2563EB] disabled:opacity-50"
      >
        {isBusy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>Auto Login</span>
      </button>

      {panelError && (
        <p role="alert" className="mt-2 text-center text-[11px] font-medium text-rose-700">
          {panelError}
        </p>
      )}
    </div>
  );
};
