import { get, ref, remove, set, update } from 'firebase/database';
import { rtdb } from './firebase';
import { AccommodationGender, University } from './types';

export const LOCKED_EMAILS_PATH = 'Locked_Emails';

export interface LockedEmailRecord {
  email: string;
  uni_id: number;
  uni_name: string;
  short_code: string;
  gender?: AccommodationGender;
  lockedAt: string;
  lastVerifiedAt: string;
}

export type EmailLockCheckResult =
  | {
      status: 'unlocked';
      normalizedEmail: string;
    }
  | {
      status: 'locked_same';
      normalizedEmail: string;
      record: LockedEmailRecord;
      rtdbKey: string;
    }
  | {
      status: 'locked_other';
      normalizedEmail: string;
      record: LockedEmailRecord;
      rtdbKey: string;
    };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function encodeEmailRtdbKey(email: string): string {
  const normalized = normalizeEmail(email);
  return normalized
    .replace(/_/g, '_5F')
    .replace(/\./g, '_2E')
    .replace(/#/g, '_23')
    .replace(/\$/g, '_24')
    .replace(/\[/g, '_5B')
    .replace(/\]/g, '_5D')
    .replace(/\//g, '_2F');
}

export function generateFourDigitPin(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return String(1000 + (arr[0] % 9000));
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

function normalizeGenderValue(val: unknown): AccommodationGender | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().toLowerCase();
  if (trimmed === 'male') return 'Male';
  if (trimmed === 'female') return 'Female';
  return undefined;
}

export function formatLockedEmailBanner(record: LockedEmailRecord): string {
  const uniLabel = record.uni_name || record.short_code || `University #${record.uni_id}`;
  const genderLabel = record.gender ? ` (${record.gender})` : '';
  return `This email is permanently locked to ${uniLabel}${genderLabel}.`;
}

export async function findEmailLockInRtdb(
  email: string
): Promise<{ record: LockedEmailRecord; rtdbKey: string } | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;

  const snap = await get(ref(rtdb, LOCKED_EMAILS_PATH));
  if (!snap.exists()) return null;

  let matched: { record: LockedEmailRecord; rtdbKey: string } | null = null;
  snap.forEach((childSnap) => {
    const val = childSnap.val();
    if (val && typeof val === 'object') {
      const typed = val as Partial<LockedEmailRecord>;
      const recordEmail = typeof typed.email === 'string' ? normalizeEmail(typed.email) : '';
      if (recordEmail === normalized && childSnap.key) {
        const parsedGender = normalizeGenderValue(typed.gender);
        matched = {
          rtdbKey: childSnap.key,
          record: {
            email: recordEmail,
            uni_id: Number(typed.uni_id) || 0,
            uni_name: String(typed.uni_name ?? ''),
            short_code: String(typed.short_code ?? ''),
            ...(parsedGender ? { gender: parsedGender } : {}),
            lockedAt: String(typed.lockedAt ?? ''),
            lastVerifiedAt: String(typed.lastVerifiedAt ?? ''),
          },
        };
        return true;
      }
    }
    return false;
  });

  return matched;
}

export async function checkEmailLockForUniversity(
  email: string,
  targetUniId: number,
  targetGender?: AccommodationGender
): Promise<EmailLockCheckResult> {
  const normalizedEmail = normalizeEmail(email);
  const existing = await findEmailLockInRtdb(normalizedEmail);

  if (!existing) {
    return { status: 'unlocked', normalizedEmail };
  }

  const sameUniversity = existing.record.uni_id === targetUniId;
  const sameGender =
    !targetGender ||
    !existing.record.gender ||
    existing.record.gender === targetGender;

  if (sameUniversity && sameGender) {
    return {
      status: 'locked_same',
      normalizedEmail,
      record: existing.record,
      rtdbKey: existing.rtdbKey,
    };
  }

  return {
    status: 'locked_other',
    normalizedEmail,
    record: existing.record,
    rtdbKey: existing.rtdbKey,
  };
}

export async function lockEmailToUniversity(
  email: string,
  university: University,
  gender: AccommodationGender
): Promise<{ ok: true; record: LockedEmailRecord } | { ok: false; error: string }> {
  const normalizedEmail = normalizeEmail(email);
  const check = await checkEmailLockForUniversity(normalizedEmail, university.uni_id, gender);

  if (check.status === 'locked_other') {
    return {
      ok: false,
      error: formatLockedEmailBanner(check.record),
    };
  }

  const now = new Date().toISOString();

  if (check.status === 'locked_same') {
    const resolvedGender = check.record.gender ?? gender;
    const updatedRecord: LockedEmailRecord = {
      ...check.record,
      uni_name: university.uni_name,
      short_code: university.short_code,
      gender: resolvedGender,
      lastVerifiedAt: now,
    };
    await update(ref(rtdb, `${LOCKED_EMAILS_PATH}/${check.rtdbKey}`), {
      uni_name: updatedRecord.uni_name,
      short_code: updatedRecord.short_code,
      gender: updatedRecord.gender,
      lastVerifiedAt: updatedRecord.lastVerifiedAt,
    });
    return { ok: true, record: updatedRecord };
  }

  const rtdbKey = encodeEmailRtdbKey(normalizedEmail);
  const newRecord: LockedEmailRecord = {
    email: normalizedEmail,
    uni_id: university.uni_id,
    uni_name: university.uni_name,
    short_code: university.short_code,
    gender,
    lockedAt: now,
    lastVerifiedAt: now,
  };
  await set(ref(rtdb, `${LOCKED_EMAILS_PATH}/${rtdbKey}`), newRecord);
  return { ok: true, record: newRecord };
}

export async function removeLockedEmailsForUniversity(uniId: number): Promise<void> {
  const snap = await get(ref(rtdb, LOCKED_EMAILS_PATH));
  if (!snap.exists()) return;

  const removals: Promise<void>[] = [];
  snap.forEach((childSnap) => {
    const val = childSnap.val();
    if (val && typeof val === 'object' && Number((val as Partial<LockedEmailRecord>).uni_id) === uniId) {
      if (childSnap.key) {
        removals.push(remove(ref(rtdb, `${LOCKED_EMAILS_PATH}/${childSnap.key}`)));
      }
    }
    return false;
  });

  if (removals.length > 0) {
    await Promise.all(removals);
  }
}

export async function clearAllLockedEmails(): Promise<void> {
  await remove(ref(rtdb, LOCKED_EMAILS_PATH));
}
