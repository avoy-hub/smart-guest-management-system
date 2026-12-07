import React, { useEffect, useState } from 'react';
import { getAdminInitials, getGravatarUrl } from '../utils/adminAvatarUtils';
import { isSafeImageUrl } from '../utils/universityImageFetcher';

interface AdminAvatarProps {
  name?: string;
  email?: string;
  photoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AdminAvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-16 w-16 text-xl',
};

type AvatarStage = 'custom' | 'gravatar' | 'initials';

export const AdminAvatar: React.FC<AdminAvatarProps> = ({
  name,
  email,
  photoUrl,
  size = 'sm',
  className = '',
}) => {
  const safeCustomUrl = isSafeImageUrl(photoUrl) ? photoUrl.trim() : '';
  const gravatarUrl = getGravatarUrl(email, size === 'lg' ? 240 : 128);
  const initials = getAdminInitials(name, email);

  const getInitialStage = (): AvatarStage => {
    if (safeCustomUrl) return 'custom';
    if (gravatarUrl) return 'gravatar';
    return 'initials';
  };

  const [stage, setStage] = useState<AvatarStage>(getInitialStage);

  useEffect(() => {
    if (safeCustomUrl) {
      setStage('custom');
    } else if (gravatarUrl) {
      setStage('gravatar');
    } else {
      setStage('initials');
    }
  }, [safeCustomUrl, gravatarUrl]);

  const sizeClass = SIZE_CLASSES[size];
  const label = name?.trim() || email?.trim() || 'Admin';

  if (stage === 'custom' && safeCustomUrl) {
    return (
      <span
        className={`relative inline-flex shrink-0 overflow-hidden rounded-full border border-emerald-200 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-950 ${sizeClass} ${className}`}
      >
        <img
          src={safeCustomUrl}
          alt={`${label} profile`}
          referrerPolicy="no-referrer"
          onError={() => setStage(gravatarUrl ? 'gravatar' : 'initials')}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  if (stage === 'gravatar' && gravatarUrl) {
    return (
      <span
        className={`relative inline-flex shrink-0 overflow-hidden rounded-full border border-emerald-200 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-950 ${sizeClass} ${className}`}
      >
        <img
          src={gravatarUrl}
          alt={`${label} profile`}
          referrerPolicy="no-referrer"
          onError={() => setStage('initials')}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      aria-label={`${label} initials avatar`}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full bg-gradient-to-br from-[#059669] to-[#0f766e] font-bold tracking-tight text-white shadow-xs ring-1 ring-emerald-700/15 dark:ring-emerald-400/20 ${sizeClass} ${className}`}
    >
      {initials}
    </span>
  );
};
