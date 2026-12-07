import {
  DataSnapshot,
  get,
  onValue,
  push,
  ref,
  remove,
  runTransaction,
  set,
  update,
} from 'firebase/database';
import { rtdb } from './firebase';
import { encodeEmailRtdbKey, isValidEmailFormat, normalizeEmail } from './lockedEmails';
import { isSafeImageUrl } from '../utils/universityImageFetcher';

export const AUTHORIZED_ADMINS_PATH = 'authorized_admins';
export const ADMIN_LOGIN_HISTORY_PATH = 'admin_login_history';

const PBKDF2_PREFIX = 'pbkdf2_sha256$';
const PBKDF2_ITERATIONS = 100_000;

export interface AuthorizedAdminRecord {
  name: string;
  email: string;
  password: string;
  photoUrl?: string;
  createdAt: string;
  lastLoginAt: string | null;
  loginCount: number;
}

export interface AuthorizedAdminEntry {
  rtdbKey: string;
  record: AuthorizedAdminRecord;
}

export interface AdminLoginHistoryRecord {
  email: string;
  name: string;
  loggedAt: string;
}

export interface AdminLoginHistoryEntry {
  id: string;
  record: AdminLoginHistoryRecord;
}

export type AdminActionResult<T = void> =
  | ([T] extends [void] ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: string };

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2Bits(password: string, salt: Uint8Array): Promise<Uint8Array> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('Secure browser cryptography is unavailable in this environment.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBuffer = new Uint8Array(salt).buffer;
  const derived = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(derived);
}

export async function hashAdminPassword(plainPassword: string): Promise<string> {
  const salt = new Uint8Array(16);
  window.crypto.getRandomValues(salt);
  const derived = await derivePbkdf2Bits(plainPassword, salt);
  return `${PBKDF2_PREFIX}${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

export async function verifyAdminPassword(
  candidatePassword: string,
  storedPassword: string
): Promise<boolean> {
  if (!storedPassword) return false;

  if (storedPassword.startsWith(PBKDF2_PREFIX)) {
    const rest = storedPassword.slice(PBKDF2_PREFIX.length);
    const parts = rest.split('$');
    if (parts.length !== 2) return false;
    const saltBytes = hexToBytes(parts[0]);
    const expectedHash = hexToBytes(parts[1]);
    if (!saltBytes || !expectedHash) return false;
    const candidateHash = await derivePbkdf2Bits(candidatePassword, saltBytes);
    return constantTimeEqual(candidateHash, expectedHash);
  }

  // Legacy/manual RTDB fallback comparison
  const encoder = new TextEncoder();
  return constantTimeEqual(encoder.encode(candidatePassword), encoder.encode(storedPassword));
}

function parseAuthorizedAdminRecord(
  val: unknown,
  fallbackEmail = ''
): AuthorizedAdminRecord | null {
  if (!val || typeof val !== 'object') return null;
  const raw = val as Partial<AuthorizedAdminRecord>;
  const email =
    typeof raw.email === 'string' && raw.email.trim()
      ? normalizeEmail(raw.email)
      : normalizeEmail(fallbackEmail);
  if (!email) return null;

  const lastLoginRaw =
    typeof raw.lastLoginAt === 'string' && raw.lastLoginAt.trim().length > 0
      ? raw.lastLoginAt.trim()
      : null;

  const parsedCount = Number(raw.loginCount);
  const loginCount =
    Number.isFinite(parsedCount) && parsedCount >= 0 ? Math.floor(parsedCount) : 0;

  const safePhotoUrl = isSafeImageUrl(raw.photoUrl) ? raw.photoUrl.trim() : undefined;

  return {
    name: typeof raw.name === 'string' ? raw.name.trim() : '',
    email,
    password: typeof raw.password === 'string' ? raw.password : '',
    ...(safePhotoUrl ? { photoUrl: safePhotoUrl } : {}),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    lastLoginAt: lastLoginRaw,
    loginCount,
  };
}

export function parseAuthorizedAdminsSnapshot(snap: DataSnapshot): AuthorizedAdminEntry[] {
  const list: AuthorizedAdminEntry[] = [];
  if (!snap.exists()) return list;

  snap.forEach((childSnap) => {
    if (!childSnap.key) return false;
    const parsed = parseAuthorizedAdminRecord(childSnap.val());
    if (parsed) {
      list.push({
        rtdbKey: childSnap.key,
        record: parsed,
      });
    }
    return false;
  });

  list.sort((a, b) => {
    const loginA = a.record.lastLoginAt ? Date.parse(a.record.lastLoginAt) || 0 : 0;
    const loginB = b.record.lastLoginAt ? Date.parse(b.record.lastLoginAt) || 0 : 0;
    if (loginB !== loginA) return loginB - loginA;
    const createdA = Date.parse(a.record.createdAt) || 0;
    const createdB = Date.parse(b.record.createdAt) || 0;
    return createdB - createdA;
  });

  return list;
}

export function subscribeAuthorizedAdmins(
  onData: (entries: AuthorizedAdminEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const adminsRef = ref(rtdb, AUTHORIZED_ADMINS_PATH);
  return onValue(
    adminsRef,
    (snap) => {
      onData(parseAuthorizedAdminsSnapshot(snap));
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function parseAdminLoginHistorySnapshot(snap: DataSnapshot): AdminLoginHistoryEntry[] {
  const history: AdminLoginHistoryEntry[] = [];
  if (!snap.exists()) return history;

  snap.forEach((childSnap) => {
    if (!childSnap.key) return false;
    const raw = childSnap.val();
    if (!raw || typeof raw !== 'object') return false;
    const typed = raw as Partial<AdminLoginHistoryRecord>;
    const email = typeof typed.email === 'string' ? normalizeEmail(typed.email) : '';
    const loggedAt = typeof typed.loggedAt === 'string' ? typed.loggedAt.trim() : '';
    if (!email || !loggedAt) return false;

    history.push({
      id: childSnap.key,
      record: {
        email,
        name: typeof typed.name === 'string' ? typed.name.trim() : '',
        loggedAt,
      },
    });
    return false;
  });

  history.sort((a, b) => {
    const timeA = Date.parse(a.record.loggedAt) || 0;
    const timeB = Date.parse(b.record.loggedAt) || 0;
    return timeB - timeA;
  });

  return history;
}

export function subscribeAdminLoginHistory(
  onData: (entries: AdminLoginHistoryEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const historyRef = ref(rtdb, ADMIN_LOGIN_HISTORY_PATH);
  return onValue(
    historyRef,
    (snap) => {
      onData(parseAdminLoginHistorySnapshot(snap));
    },
    (err) => {
      onError?.(err);
    }
  );
}

async function findAuthorizedAdminByEmail(
  email: string
): Promise<{ entry: AuthorizedAdminEntry | null; hasAnyAdmins: boolean }> {
  const normalized = normalizeEmail(email);
  if (!normalized) return { entry: null, hasAnyAdmins: false };

  const sanitizedKey = encodeEmailRtdbKey(normalized);
  const directSnap = await get(ref(rtdb, `${AUTHORIZED_ADMINS_PATH}/${sanitizedKey}`));
  if (directSnap.exists()) {
    const parsed = parseAuthorizedAdminRecord(directSnap.val(), normalized);
    if (parsed && parsed.email === normalized) {
      return {
        entry: { rtdbKey: sanitizedKey, record: parsed },
        hasAnyAdmins: true,
      };
    }
  }

  const allSnap = await get(ref(rtdb, AUTHORIZED_ADMINS_PATH));
  if (!allSnap.exists()) {
    return { entry: null, hasAnyAdmins: false };
  }

  let hasAnyAdmins = false;
  let matched: AuthorizedAdminEntry | null = null;
  allSnap.forEach((childSnap) => {
    if (!childSnap.key) return false;
    const parsed = parseAuthorizedAdminRecord(childSnap.val());
    if (parsed) {
      hasAnyAdmins = true;
      if (parsed.email === normalized) {
        matched = { rtdbKey: childSnap.key, record: parsed };
        return true;
      }
    }
    return false;
  });

  return { entry: matched, hasAnyAdmins };
}

export async function findAuthorizedAdminEntry(
  email: string
): Promise<AuthorizedAdminEntry | null> {
  const { entry } = await findAuthorizedAdminByEmail(email);
  return entry;
}

export async function isAuthorizedAdminEmail(email: string): Promise<boolean> {
  const entry = await findAuthorizedAdminEntry(email);
  return entry !== null;
}

export async function createAuthorizedAdmin(params: {
  name?: string;
  email: string;
  password: string;
}): Promise<AdminActionResult<AuthorizedAdminEntry>> {
  const trimmedEmail = params.email.trim();
  const normalizedEmail = normalizeEmail(trimmedEmail);
  const trimmedName = (params.name ?? '').trim();
  const rawPassword = params.password;

  if (!normalizedEmail || !isValidEmailFormat(normalizedEmail)) {
    return { ok: false, error: 'Please enter a valid admin email address.' };
  }
  if (!rawPassword || rawPassword.trim().length < 4) {
    return { ok: false, error: 'Password must be at least 4 characters long.' };
  }

  const existing = await findAuthorizedAdminByEmail(normalizedEmail);
  if (existing.entry) {
    return {
      ok: false,
      error: `An authorized admin with ${normalizedEmail} already exists.`,
    };
  }

  const sanitizedKey = encodeEmailRtdbKey(normalizedEmail);
  const hashedPassword = await hashAdminPassword(rawPassword);
  const nowIso = new Date().toISOString();

  const record: AuthorizedAdminRecord = {
    name: trimmedName,
    email: normalizedEmail,
    password: hashedPassword,
    createdAt: nowIso,
    lastLoginAt: null,
    loginCount: 0,
  };

  await set(ref(rtdb, `${AUTHORIZED_ADMINS_PATH}/${sanitizedKey}`), record);

  return {
    ok: true,
    data: {
      rtdbKey: sanitizedKey,
      record,
    },
  };
}

export async function updateAuthorizedAdminPassword(
  rtdbKey: string,
  newPassword: string
): Promise<AdminActionResult> {
  if (!rtdbKey) {
    return { ok: false, error: 'Invalid authorized admin record.' };
  }
  if (!newPassword || newPassword.trim().length < 4) {
    return { ok: false, error: 'New password must be at least 4 characters long.' };
  }

  const hashedPassword = await hashAdminPassword(newPassword);
  await update(ref(rtdb, `${AUTHORIZED_ADMINS_PATH}/${rtdbKey}`), {
    password: hashedPassword,
  });

  return { ok: true };
}

export async function updateAuthorizedAdminPhoto(
  rtdbKey: string,
  photoUrl: string | null
): Promise<AdminActionResult> {
  if (!rtdbKey) {
    return { ok: false, error: 'Invalid authorized admin record.' };
  }

  if (!photoUrl || !photoUrl.trim()) {
    await update(ref(rtdb, `${AUTHORIZED_ADMINS_PATH}/${rtdbKey}`), {
      photoUrl: null,
    });
    return { ok: true };
  }

  const trimmed = photoUrl.trim();
  if (!isSafeImageUrl(trimmed)) {
    return { ok: false, error: 'Please provide a valid image file or URL.' };
  }
  if (trimmed.length > 450_000) {
    return { ok: false, error: 'Profile image is too large to save.' };
  }

  await update(ref(rtdb, `${AUTHORIZED_ADMINS_PATH}/${rtdbKey}`), {
    photoUrl: trimmed,
  });

  return { ok: true };
}

export async function removeSelfAuthorizedAdmin(
  rtdbKey: string,
  currentAdminEmail: string
): Promise<AdminActionResult> {
  const normalizedCurrent = normalizeEmail(currentAdminEmail);
  if (!rtdbKey || !normalizedCurrent) {
    return { ok: false, error: 'Only the currently signed-in admin can remove themselves.' };
  }

  const targetRef = ref(rtdb, `${AUTHORIZED_ADMINS_PATH}/${rtdbKey}`);
  const snap = await get(targetRef);
  if (!snap.exists()) {
    return { ok: false, error: 'Authorized admin record no longer exists.' };
  }
  const parsed = parseAuthorizedAdminRecord(snap.val());
  if (!parsed || parsed.email !== normalizedCurrent) {
    return { ok: false, error: 'You can only remove your own admin account.' };
  }

  // Delete only from authorized_admins; preserve admin_login_history intact
  await remove(targetRef);
  return { ok: true };
}

export async function authenticateAuthorizedAdmin(
  email: string,
  password: string
): Promise<
  AdminActionResult<{
    email: string;
    name: string;
    lastLoginAt: string;
    loginCount: number;
  }>
> {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !isValidEmailFormat(normalizedEmail)) {
    return { ok: false, error: 'Please enter a valid Admin Email address.' };
  }
  if (!password.trim()) {
    return { ok: false, error: 'Please enter your Admin Password.' };
  }

  const { entry, hasAnyAdmins } = await findAuthorizedAdminByEmail(normalizedEmail);
  if (!entry) {
    if (!hasAnyAdmins) {
      return {
        ok: false,
        error: 'No authorized admin accounts have been configured yet.',
      };
    }
    return {
      ok: false,
      error: 'Invalid admin email or password.',
    };
  }

  const passwordValid = await verifyAdminPassword(password, entry.record.password);
  if (!passwordValid) {
    return {
      ok: false,
      error: 'Invalid admin email or password.',
    };
  }

  const nowIso = new Date().toISOString();
  let updatedCount = entry.record.loginCount + 1;

  await Promise.all([
    runTransaction(
      ref(rtdb, `${AUTHORIZED_ADMINS_PATH}/${entry.rtdbKey}`),
      (currentVal) => {
        if (!currentVal || typeof currentVal !== 'object') {
          return currentVal;
        }
        const typed = currentVal as Partial<AuthorizedAdminRecord>;
        const prevCount = Number(typed.loginCount);
        const nextCount = Number.isFinite(prevCount) && prevCount >= 0 ? Math.floor(prevCount) + 1 : 1;
        updatedCount = nextCount;
        return {
          ...typed,
          lastLoginAt: nowIso,
          loginCount: nextCount,
        };
      }
    ),
    push(ref(rtdb, ADMIN_LOGIN_HISTORY_PATH), {
      email: entry.record.email,
      name: entry.record.name,
      loggedAt: nowIso,
    }),
  ]);

  return {
    ok: true,
    data: {
      email: entry.record.email,
      name: entry.record.name,
      lastLoginAt: nowIso,
      loginCount: updatedCount,
    },
  };
}
