import { DataSnapshot, get, ref, remove, set, update } from 'firebase/database';
import { rtdb } from './firebase';
import { AccommodationGender, University } from './types';

export const LOCKED_EMAILS_PATH = 'Locked_Emails';
export const VERIFIED_GUESTS_PATH = 'verified_guests';

export interface LockedEmailRecord {
  name?: string;
  email: string;
  uni_id: number;
  uni_name: string;
  short_code: string;
  gender?: AccommodationGender;
  otpVerified?: boolean;
  lockedAt: string;
  lastVerifiedAt: string;
}

export interface VerifiedGuestEntry {
  rtdbKey: string;
  record: LockedEmailRecord;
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

function parseLockedRecord(
  val: unknown,
  fallbackEmail: string
): LockedEmailRecord | null {
  if (!val || typeof val !== 'object') return null;
  const typed = val as Partial<LockedEmailRecord>;
  const recordEmail =
    typeof typed.email === 'string' && typed.email.trim()
      ? normalizeEmail(typed.email)
      : fallbackEmail;
  if (!recordEmail) return null;
  const parsedGender = normalizeGenderValue(typed.gender);
  const trimmedName = typeof typed.name === 'string' ? typed.name.trim() : '';
  return {
    ...(trimmedName ? { name: trimmedName } : {}),
    email: recordEmail,
    uni_id: Number(typed.uni_id) || 0,
    uni_name: String(typed.uni_name ?? ''),
    short_code: String(typed.short_code ?? ''),
    ...(parsedGender ? { gender: parsedGender } : {}),
    otpVerified: typed.otpVerified ?? true,
    lockedAt: String(typed.lockedAt ?? ''),
    lastVerifiedAt: String(typed.lastVerifiedAt ?? ''),
  };
}

export function parseVerifiedGuestsSnapshot(snap: DataSnapshot): VerifiedGuestEntry[] {
  const entries: VerifiedGuestEntry[] = [];
  if (!snap.exists()) return entries;

  snap.forEach((childSnap) => {
    if (!childSnap.key) return false;
    const parsed = parseLockedRecord(childSnap.val(), '');
    if (parsed) {
      entries.push({
        rtdbKey: childSnap.key,
        record: parsed,
      });
    }
    return false;
  });

  entries.sort((a, b) => {
    const timeA = Date.parse(a.record.lastVerifiedAt || a.record.lockedAt) || 0;
    const timeB = Date.parse(b.record.lastVerifiedAt || b.record.lockedAt) || 0;
    return timeB - timeA;
  });

  return entries;
}

export async function findEmailLockInRtdb(
  email: string
): Promise<{ record: LockedEmailRecord; rtdbKey: string } | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;

  const sanitizedKey = encodeEmailRtdbKey(normalized);

  // 1. Primary lookup: verified_guests/{sanitizedEmail}
  const directVerifiedSnap = await get(ref(rtdb, `${VERIFIED_GUESTS_PATH}/${sanitizedKey}`));
  if (directVerifiedSnap.exists()) {
    const parsed = parseLockedRecord(directVerifiedSnap.val(), normalized);
    if (parsed && parsed.email === normalized) {
      return { rtdbKey: sanitizedKey, record: parsed };
    }
  }

  // 2. Direct lookup fallback in Locked_Emails/{sanitizedEmail}
  const directLockedSnap = await get(ref(rtdb, `${LOCKED_EMAILS_PATH}/${sanitizedKey}`));
  if (directLockedSnap.exists()) {
    const parsed = parseLockedRecord(directLockedSnap.val(), normalized);
    if (parsed && parsed.email === normalized) {
      return { rtdbKey: sanitizedKey, record: parsed };
    }
  }

  // 3. Scan Locked_Emails in case a legacy entry used a non-standard key
  const snap = await get(ref(rtdb, LOCKED_EMAILS_PATH));
  if (!snap.exists()) return null;

  let matched: { record: LockedEmailRecord; rtdbKey: string } | null = null;
  snap.forEach((childSnap) => {
    const parsed = parseLockedRecord(childSnap.val(), '');
    if (parsed && parsed.email === normalized && childSnap.key) {
      matched = {
        rtdbKey: childSnap.key,
        record: parsed,
      };
      return true;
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

/**
 * Step 1 persistence: stores verified guest Name, Email, and University upon 4-digit OTP verification.
 */
export async function saveVerifiedGuestAfterOtp(
  name: string,
  email: string,
  university: University
): Promise<{ ok: true; record: LockedEmailRecord } | { ok: false; error: string }> {
  const normalizedEmail = normalizeEmail(email);
  const trimmedName = name.trim();
  const check = await checkEmailLockForUniversity(normalizedEmail, university.uni_id);

  if (check.status === 'locked_other') {
    return {
      ok: false,
      error: formatLockedEmailBanner(check.record),
    };
  }

  const now = new Date().toISOString();
  const sanitizedKey = encodeEmailRtdbKey(normalizedEmail);

  if (check.status === 'locked_same') {
    const resolvedName = trimmedName || check.record.name || '';
    const updatedRecord: LockedEmailRecord = {
      ...check.record,
      ...(resolvedName ? { name: resolvedName } : {}),
      email: normalizedEmail,
      uni_id: university.uni_id,
      uni_name: university.uni_name,
      short_code: university.short_code,
      otpVerified: true,
      lastVerifiedAt: now,
    };
    await Promise.all([
      set(ref(rtdb, `${VERIFIED_GUESTS_PATH}/${sanitizedKey}`), updatedRecord),
      update(ref(rtdb, `${LOCKED_EMAILS_PATH}/${check.rtdbKey}`), {
        ...(resolvedName ? { name: resolvedName } : {}),
        uni_name: updatedRecord.uni_name,
        short_code: updatedRecord.short_code,
        otpVerified: true,
        lastVerifiedAt: now,
      }),
    ]);
    return { ok: true, record: updatedRecord };
  }

  const newRecord: LockedEmailRecord = {
    ...(trimmedName ? { name: trimmedName } : {}),
    email: normalizedEmail,
    uni_id: university.uni_id,
    uni_name: university.uni_name,
    short_code: university.short_code,
    otpVerified: true,
    lockedAt: now,
    lastVerifiedAt: now,
  };

  await Promise.all([
    set(ref(rtdb, `${VERIFIED_GUESTS_PATH}/${sanitizedKey}`), newRecord),
    set(ref(rtdb, `${LOCKED_EMAILS_PATH}/${sanitizedKey}`), newRecord),
  ]);
  return { ok: true, record: newRecord };
}

/**
 * Step 2 persistence: permanently binds { name, email, uni_id, uni_name, gender } upon Login.
 */
export async function lockEmailToUniversity(
  email: string,
  university: University,
  gender: AccommodationGender,
  name?: string
): Promise<{ ok: true; record: LockedEmailRecord } | { ok: false; error: string }> {
  const normalizedEmail = normalizeEmail(email);
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  const check = await checkEmailLockForUniversity(normalizedEmail, university.uni_id, gender);

  if (check.status === 'locked_other') {
    return {
      ok: false,
      error: formatLockedEmailBanner(check.record),
    };
  }

  const now = new Date().toISOString();
  const sanitizedKey = encodeEmailRtdbKey(normalizedEmail);

  if (check.status === 'locked_same') {
    const resolvedGender = check.record.gender ?? gender;
    const resolvedName = trimmedName || check.record.name || '';
    const updatedRecord: LockedEmailRecord = {
      ...check.record,
      ...(resolvedName ? { name: resolvedName } : {}),
      email: normalizedEmail,
      uni_id: university.uni_id,
      uni_name: university.uni_name,
      short_code: university.short_code,
      gender: resolvedGender,
      otpVerified: true,
      lastVerifiedAt: now,
    };
    await Promise.all([
      set(ref(rtdb, `${VERIFIED_GUESTS_PATH}/${sanitizedKey}`), updatedRecord),
      update(ref(rtdb, `${LOCKED_EMAILS_PATH}/${check.rtdbKey}`), {
        ...(resolvedName ? { name: resolvedName } : {}),
        uni_name: updatedRecord.uni_name,
        short_code: updatedRecord.short_code,
        gender: updatedRecord.gender,
        otpVerified: true,
        lastVerifiedAt: updatedRecord.lastVerifiedAt,
      }),
    ]);
    return { ok: true, record: updatedRecord };
  }

  const newRecord: LockedEmailRecord = {
    ...(trimmedName ? { name: trimmedName } : {}),
    email: normalizedEmail,
    uni_id: university.uni_id,
    uni_name: university.uni_name,
    short_code: university.short_code,
    gender,
    otpVerified: true,
    lockedAt: now,
    lastVerifiedAt: now,
  };
  await Promise.all([
    set(ref(rtdb, `${VERIFIED_GUESTS_PATH}/${sanitizedKey}`), newRecord),
    set(ref(rtdb, `${LOCKED_EMAILS_PATH}/${sanitizedKey}`), newRecord),
  ]);
  return { ok: true, record: newRecord };
}

export async function removeLockedEmailsForUniversity(uniId: number): Promise<void> {
  const [lockedSnap, verifiedSnap] = await Promise.all([
    get(ref(rtdb, LOCKED_EMAILS_PATH)),
    get(ref(rtdb, VERIFIED_GUESTS_PATH)),
  ]);

  const removals: Promise<void>[] = [];

  if (lockedSnap.exists()) {
    lockedSnap.forEach((childSnap) => {
      const val = childSnap.val();
      if (
        val &&
        typeof val === 'object' &&
        Number((val as Partial<LockedEmailRecord>).uni_id) === uniId &&
        childSnap.key
      ) {
        removals.push(remove(ref(rtdb, `${LOCKED_EMAILS_PATH}/${childSnap.key}`)));
      }
      return false;
    });
  }

  if (verifiedSnap.exists()) {
    verifiedSnap.forEach((childSnap) => {
      const val = childSnap.val();
      if (
        val &&
        typeof val === 'object' &&
        Number((val as Partial<LockedEmailRecord>).uni_id) === uniId &&
        childSnap.key
      ) {
        removals.push(remove(ref(rtdb, `${VERIFIED_GUESTS_PATH}/${childSnap.key}`)));
      }
      return false;
    });
  }

  if (removals.length > 0) {
    await Promise.all(removals);
  }
}

export async function removeVerifiedGuestLock(
  rtdbKey: string,
  email?: string
): Promise<void> {
  const removals: Promise<void>[] = [
    remove(ref(rtdb, `${VERIFIED_GUESTS_PATH}/${rtdbKey}`)),
    remove(ref(rtdb, `${LOCKED_EMAILS_PATH}/${rtdbKey}`)),
  ];

  const normalized = email ? normalizeEmail(email) : '';
  if (normalized) {
    const encodedKey = encodeEmailRtdbKey(normalized);
    if (encodedKey !== rtdbKey) {
      removals.push(remove(ref(rtdb, `${VERIFIED_GUESTS_PATH}/${encodedKey}`)));
      removals.push(remove(ref(rtdb, `${LOCKED_EMAILS_PATH}/${encodedKey}`)));
    }
    const lockedSnap = await get(ref(rtdb, LOCKED_EMAILS_PATH));
    if (lockedSnap.exists()) {
      lockedSnap.forEach((childSnap) => {
        const val = childSnap.val();
        if (
          val &&
          typeof val === 'object' &&
          childSnap.key &&
          normalizeEmail(String((val as Partial<LockedEmailRecord>).email ?? '')) === normalized
        ) {
          removals.push(remove(ref(rtdb, `${LOCKED_EMAILS_PATH}/${childSnap.key}`)));
        }
        return false;
      });
    }
  }

  await Promise.all(removals);
}

