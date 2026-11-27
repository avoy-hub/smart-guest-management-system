/**
 * PRESENTATION DEMO ONLY — SAFE TO DELETE THIS COMPONENT & ITS USAGE IN LoginGateScreen.tsx
 * Provides a single 1-click Auto Login button for live demonstrations.
 */
import React, { useEffect, useState } from 'react';
import { Zap } from 'lucide-react';
import { University } from '../db/types';

interface PresentationAutoLoginPanelProps {
  universities: University[];
  selectedUniId?: number | '';
  isLoading: boolean;
  onAutoGuestLogin: (payload: {
    email: string;
    university: University;
    isAutoLogin: true;
    passcode: string;
  }) => void;
}

export const PresentationAutoLoginPanel: React.FC<PresentationAutoLoginPanelProps> = ({
  universities,
  selectedUniId = '',
  isLoading,
  onAutoGuestLogin,
}) => {
  const [panelError, setPanelError] = useState('');

  useEffect(() => {
    if (selectedUniId !== '' && panelError) {
      setPanelError('');
    }
  }, [selectedUniId, panelError]);

  const handleAutoLogin = () => {
    if (isLoading) return;
    if (selectedUniId === '') {
      setPanelError('Please select a university first.');
      return;
    }

    const targetUni = universities.find((u) => u.uni_id === selectedUniId);
    if (!targetUni) {
      setPanelError('Please select a valid university from the dropdown first.');
      return;
    }

    setPanelError('');
    onAutoGuestLogin({
      email: '',
      university: targetUni,
      isAutoLogin: true,
      passcode: '',
    });
  };

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <button
        type="button"
        disabled={isLoading}
        onClick={handleAutoLogin}
        className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-[#2563EB] disabled:opacity-50"
      >
        <Zap className="h-3.5 w-3.5" aria-hidden="true" />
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
