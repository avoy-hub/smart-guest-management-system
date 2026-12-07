import { useCallback, useEffect, useRef, useState } from 'react';
import { DataSnapshot, get, onValue, ref, remove, set, update } from 'firebase/database';
import { deriveShortCode, isSafeImageUrl } from '../utils/universityImageFetcher';
import { rtdb } from './firebase';
import {
  parseVerifiedGuestsSnapshot,
  removeLockedEmailsForUniversity,
  removeVerifiedGuestLock,
  VERIFIED_GUESTS_PATH,
  VerifiedGuestEntry,
} from './lockedEmails';
import {
  Accommodation,
  AccommodationGender,
  DatabaseState,
  DbActionResult,
  EventSchedule,
  EventType,
  GuestLookupResult,
  GuestRole,
  GuestTeam,
  Meal,
  MealType,
  University,
} from './types';

const VALID_ROLES: GuestRole[] = ['Student', 'Teacher'];
const VALID_ACC_GENDERS: AccommodationGender[] = ['Male', 'Female'];
const VALID_MEAL_TYPES: MealType[] = ['Breakfast', 'Lunch', 'Snacks', 'Dinner'];
const VALID_EVENT_TYPES: EventType[] = ['Reporting', 'Contest', 'Ceremony'];

const RTDB_PATHS = {
  universities: 'universities',
  guestsTeams: 'guests_teams',
  accommodations: 'accommodation',
  meals: 'meals',
  eventsSchedule: 'events_schedule',
  eventState: '_event_state',
} as const;

type TableKeyMap = {
  universities: Map<number, string>;
  guestsTeams: Map<number, string>;
  accommodations: Map<number, string>;
  meals: Map<number, string>;
  eventsSchedule: Map<number, string>;
};

function createEmptyDbState(): DatabaseState {
  return {
    universities: [],
    guestsTeams: [],
    accommodations: [],
    meals: [],
    eventsSchedule: [],
    sequences: {
      uni_id: 0,
      guest_id: 0,
      acc_id: 0,
      meal_id: 0,
      event_id: 0,
    },
  };
}

function computeMaxId<T>(items: T[], getId: (item: T) => number): number {
  if (items.length === 0) return 0;
  return Math.max(...items.map((item) => Number(getId(item)) || 0), 0);
}

function computeNextId<T>(items: T[], getId: (item: T) => number): number {
  return items.length === 0
    ? 1
    : Math.max(...items.map((item) => Number(getId(item)) || 0), 0) + 1;
}

function parseUniversitiesSnapshot(snap: DataSnapshot): {
  items: University[];
  keyMap: Map<number, string>;
} {
  const items: University[] = [];
  const keyMap = new Map<number, string>();

  snap.forEach((childSnap) => {
    const raw = childSnap.val();
    if (raw && typeof raw === 'object') {
      const typed = raw as Partial<University>;
      const resolvedId = Number(typed.uni_id) || Number(childSnap.key) || 0;
      const safeUrl = isSafeImageUrl(typed.imageUrl) ? typed.imageUrl.trim() : undefined;
      const mapped: University = {
        uni_id: resolvedId,
        uni_name: String(typed.uni_name ?? ''),
        short_code: String(typed.short_code ?? ''),
        malePasscode: String(typed.malePasscode ?? '').trim(),
        femalePasscode: String(typed.femalePasscode ?? '').trim(),
        ...(safeUrl ? { imageUrl: safeUrl } : {}),
        ...(safeUrl && typed.isCustomImage ? { isCustomImage: true } : {}),
      };
      items.push(mapped);
      if (childSnap.key !== null) {
        keyMap.set(resolvedId, childSnap.key);
      }
    }
    return false;
  });

  items.sort((a, b) => (Number(a.uni_id) || 0) - (Number(b.uni_id) || 0));
  return { items, keyMap };
}

function extractSnapshotRows<T>(
  snap: DataSnapshot,
  getId: (item: T) => number,
  mapItem?: (item: T, childKey: string | null) => T
): { items: T[]; keyMap: Map<number, string> } {
  const items: T[] = [];
  const keyMap = new Map<number, string>();

  snap.forEach((childSnap) => {
    const raw = childSnap.val();
    if (raw && typeof raw === 'object') {
      const typed = raw as T;
      const mapped = mapItem ? mapItem(typed, childSnap.key) : typed;
      const id = Number(getId(mapped)) || Number(childSnap.key) || 0;
      items.push(mapped);
      if (childSnap.key !== null) {
        keyMap.set(id, childSnap.key);
      }
    }
    return false;
  });

  items.sort((a, b) => (Number(getId(a)) || 0) - (Number(getId(b)) || 0));
  return { items, keyMap };
}

function formatRtdbError(err: unknown): string {
  if (err instanceof Error && err.message) {
    return `Firebase Realtime Database error: ${err.message}`;
  }
  return 'Firebase Realtime Database operation failed. Please check your connection or database rules.';
}

export function buildGuestLookupSql(
  guestId: number,
  role: GuestRole,
  gender: AccommodationGender
): string {
  return `SELECT
    u.short_code, u.uni_name,
    gt.team_name, gt.coach_name, gt.contact_no,
    a.role, a.gender AS allocated_wing,
    a.rest_building, a.rest_room,
    a.night_building, a.night_floor, a.night_room,
    a.gate_direction, a.volunteer_name, a.volunteer_phone
FROM Guests_Teams gt
INNER JOIN Universities u
    ON gt.uni_id = u.uni_id
INNER JOIN Accommodation a
    ON a.uni_id = gt.uni_id
   AND (a.guest_id = gt.guest_id OR a.guest_id IS NULL)
WHERE gt.guest_id = ${guestId}
  AND a.role      = '${role}'
  AND a.gender    = '${gender}'
ORDER BY (a.guest_id IS NULL) ASC
LIMIT 1;`;
}

export function useRelationalDatabase() {
  const [db, setDb] = useState<DatabaseState>(() => createEmptyDbState());
  const [verifiedGuests, setVerifiedGuests] = useState<VerifiedGuestEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const dbRef = useRef<DatabaseState>(db);
  dbRef.current = db;
  const verifiedGuestsRef = useRef<VerifiedGuestEntry[]>(verifiedGuests);
  verifiedGuestsRef.current = verifiedGuests;

  const commitDb = useCallback(
    (updater: DatabaseState | ((prev: DatabaseState) => DatabaseState)) => {
      const next = typeof updater === 'function' ? updater(dbRef.current) : updater;
      dbRef.current = next;
      setDb(next);
    },
    []
  );

  const rtdbKeysRef = useRef<TableKeyMap>({
    universities: new Map(),
    guestsTeams: new Map(),
    accommodations: new Map(),
    meals: new Map(),
    eventsSchedule: new Map(),
  });

  // Fetch directly from Firebase Realtime Database on mount and subscribe via onValue.
  // Never auto-seeds or overwrites Firebase with seedData when empty.
  useEffect(() => {
    let cancelled = false;
    const unsubscribes: Array<() => void> = [];

    const parseGuests = (snap: DataSnapshot) =>
      extractSnapshotRows<GuestTeam>(snap, (g) => g.guest_id);

    const parseAccommodations = (snap: DataSnapshot) =>
      extractSnapshotRows<Accommodation>(
        snap,
        (a) => a.acc_id,
        (a) => ({ ...a, guest_id: a.guest_id ?? null })
      );

    const parseMeals = (snap: DataSnapshot) =>
      extractSnapshotRows<Meal>(snap, (m) => m.meal_id);

    const parseEvents = (snap: DataSnapshot) =>
      extractSnapshotRows<EventSchedule>(
        snap,
        (e) => e.event_id,
        (e) =>
          e.event_title === 'DBMS Project Showcase & Jury Viva'
            ? { ...e, event_title: 'DBMS Project Showcase & Presentation' }
            : e
      );

    const fetchInitialAndSubscribe = async () => {
      try {
        const [uniSnap, guestSnap, accSnap, mealSnap, eventSnap, verifiedSnap] = await Promise.all([
          get(ref(rtdb, RTDB_PATHS.universities)),
          get(ref(rtdb, RTDB_PATHS.guestsTeams)),
          get(ref(rtdb, RTDB_PATHS.accommodations)),
          get(ref(rtdb, RTDB_PATHS.meals)),
          get(ref(rtdb, RTDB_PATHS.eventsSchedule)),
          get(ref(rtdb, VERIFIED_GUESTS_PATH)),
        ]);
        if (cancelled) return;

        const parsedUnis = parseUniversitiesSnapshot(uniSnap);
        const parsedGuests = parseGuests(guestSnap);
        const parsedAcc = parseAccommodations(accSnap);
        const parsedMeals = parseMeals(mealSnap);
        const parsedEvents = parseEvents(eventSnap);
        const parsedVerified = parseVerifiedGuestsSnapshot(verifiedSnap);

        rtdbKeysRef.current = {
          universities: parsedUnis.keyMap,
          guestsTeams: parsedGuests.keyMap,
          accommodations: parsedAcc.keyMap,
          meals: parsedMeals.keyMap,
          eventsSchedule: parsedEvents.keyMap,
        };

        commitDb({
          universities: parsedUnis.items,
          guestsTeams: parsedGuests.items,
          accommodations: parsedAcc.items,
          meals: parsedMeals.items,
          eventsSchedule: parsedEvents.items,
          sequences: {
            uni_id: computeMaxId(parsedUnis.items, (u) => u.uni_id),
            guest_id: computeMaxId(parsedGuests.items, (g) => g.guest_id),
            acc_id: computeMaxId(parsedAcc.items, (a) => a.acc_id),
            meal_id: computeMaxId(parsedMeals.items, (m) => m.meal_id),
            event_id: computeMaxId(parsedEvents.items, (e) => e.event_id),
          },
        });
        setVerifiedGuests(parsedVerified);
        setDbError(null);
      } catch (err) {
        if (cancelled) return;
        console.error('Firebase RTDB initial fetch failed:', err);
        setDbError(formatRtdbError(err));
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }

      if (cancelled) return;

      unsubscribes.push(
        onValue(
          ref(rtdb, RTDB_PATHS.universities),
          (snap) => {
            const { items: universities, keyMap } = parseUniversitiesSnapshot(snap);
            rtdbKeysRef.current.universities = keyMap;
            setDbError(null);
            commitDb((prev) => ({
              ...prev,
              universities,
              sequences: {
                ...prev.sequences,
                uni_id: computeMaxId(universities, (u) => u.uni_id),
              },
            }));
          },
          (err) => {
            console.error('Firebase RTDB universities listener error:', err);
            setDbError(formatRtdbError(err));
          }
        )
      );

      unsubscribes.push(
        onValue(
          ref(rtdb, RTDB_PATHS.guestsTeams),
          (snap) => {
            const { items: guestsTeams, keyMap } = parseGuests(snap);
            rtdbKeysRef.current.guestsTeams = keyMap;
            setDbError(null);
            commitDb((prev) => ({
              ...prev,
              guestsTeams,
              sequences: {
                ...prev.sequences,
                guest_id: computeMaxId(guestsTeams, (g) => g.guest_id),
              },
            }));
          },
          (err) => {
            console.error('Firebase RTDB guests_teams listener error:', err);
            setDbError(formatRtdbError(err));
          }
        )
      );

      unsubscribes.push(
        onValue(
          ref(rtdb, RTDB_PATHS.accommodations),
          (snap) => {
            const { items: accommodations, keyMap } = parseAccommodations(snap);
            rtdbKeysRef.current.accommodations = keyMap;
            setDbError(null);
            commitDb((prev) => ({
              ...prev,
              accommodations,
              sequences: {
                ...prev.sequences,
                acc_id: computeMaxId(accommodations, (a) => a.acc_id),
              },
            }));
          },
          (err) => {
            console.error('Firebase RTDB accommodation listener error:', err);
            setDbError(formatRtdbError(err));
          }
        )
      );

      unsubscribes.push(
        onValue(
          ref(rtdb, RTDB_PATHS.meals),
          (snap) => {
            const { items: meals, keyMap } = parseMeals(snap);
            rtdbKeysRef.current.meals = keyMap;
            setDbError(null);
            commitDb((prev) => ({
              ...prev,
              meals,
              sequences: {
                ...prev.sequences,
                meal_id: computeMaxId(meals, (m) => m.meal_id),
              },
            }));
          },
          (err) => {
            console.error('Firebase RTDB meals listener error:', err);
            setDbError(formatRtdbError(err));
          }
        )
      );

      unsubscribes.push(
        onValue(
          ref(rtdb, RTDB_PATHS.eventsSchedule),
          (snap) => {
            const { items: eventsSchedule, keyMap } = parseEvents(snap);
            rtdbKeysRef.current.eventsSchedule = keyMap;
            setDbError(null);
            commitDb((prev) => ({
              ...prev,
              eventsSchedule,
              sequences: {
                ...prev.sequences,
                event_id: computeMaxId(eventsSchedule, (e) => e.event_id),
              },
            }));
          },
          (err) => {
            console.error('Firebase RTDB events_schedule listener error:', err);
            setDbError(formatRtdbError(err));
          }
        )
      );

      unsubscribes.push(
        onValue(
          ref(rtdb, VERIFIED_GUESTS_PATH),
          (snap) => {
            setVerifiedGuests(parseVerifiedGuestsSnapshot(snap));
          },
          (err) => {
            console.error('Firebase RTDB verified_guests listener error:', err);
          }
        )
      );
    };

    void fetchInitialAndSubscribe();

    return () => {
      cancelled = true;
      unsubscribes.forEach((unsub) => unsub());
    };
  }, [commitDb]);

  // --- Guest Lookup JOIN Query ---
  const lookupGuestDashboard = useCallback(
    (
      guestId: number,
      role: GuestRole,
      gender: AccommodationGender,
      allowedUniId?: number
    ): GuestLookupResult | null => {
      const guest = db.guestsTeams.find((g) => g.guest_id === guestId);
      if (!guest) return null;
      if (allowedUniId !== undefined && guest.uni_id !== allowedUniId) {
        return null;
      }
      const university = db.universities.find((u) => u.uni_id === guest.uni_id);
      if (!university) return null;
      if (allowedUniId !== undefined && university.uni_id !== allowedUniId) {
        return null;
      }

      const norm = (val?: string | null) => (val ?? '').trim().toLowerCase();
      const targetRole = norm(role);
      const targetGender = norm(gender);

      const teamOverride =
        db.accommodations.find(
          (a) =>
            a.uni_id === guest.uni_id &&
            a.guest_id === guest.guest_id &&
            norm(a.role) === targetRole &&
            norm(a.gender) === targetGender
        ) ?? null;

      const cohortAcc =
        db.accommodations.find(
          (a) =>
            (a.guest_id === null || a.guest_id === undefined) &&
            a.uni_id === guest.uni_id &&
            norm(a.role) === targetRole &&
            norm(a.gender) === targetGender
        ) ?? null;

      const accommodation = teamOverride ?? cohortAcc;

      const mealOrder: Record<MealType, number> = {
        Breakfast: 1,
        Lunch: 2,
        Snacks: 3,
        Dinner: 4,
      };
      const sortedMeals = [...db.meals].sort(
        (a, b) => (mealOrder[a.meal_type] ?? 9) - (mealOrder[b.meal_type] ?? 9)
      );

      return {
        university,
        guest,
        selectedRole: role,
        selectedGender: gender,
        accommodation,
        isTeamOverride: Boolean(teamOverride),
        meals: sortedMeals,
        events: [...db.eventsSchedule],
        executedSql: buildGuestLookupSql(guest.guest_id, role, gender),
      };
    },
    [db]
  );

  // --- Universities CRUD ---
  const createUniversity = useCallback(
    async (payload: {
      uni_name: string;
      short_code?: string;
      malePasscode: string;
      femalePasscode: string;
      imageUrl?: string;
      isCustomImage?: boolean;
    }): Promise<DbActionResult<University>> => {
      const current = dbRef.current;
      const uni_name = payload.uni_name.trim();
      const rawShortCode = payload.short_code?.trim().toUpperCase() ?? '';
      const short_code =
        rawShortCode ||
        deriveShortCode(
          uni_name,
          current.universities.map((u) => u.short_code)
        );
      const malePasscode = payload.malePasscode.trim();
      const femalePasscode = payload.femalePasscode.trim();
      if (!uni_name) {
        return {
          ok: false,
          error: 'NOT NULL violation: University name is required.',
        };
      }
      if (!malePasscode || !femalePasscode) {
        return {
          ok: false,
          error: 'NOT NULL violation: Both Male Passcode and Female Passcode are required.',
        };
      }
      if (malePasscode.toLowerCase() === femalePasscode.toLowerCase()) {
        return {
          ok: false,
          error:
            'CHECK constraint violation: Male Passcode and Female Passcode cannot be identical.',
        };
      }
      if (current.universities.some((u) => u.uni_name.toLowerCase() === uni_name.toLowerCase())) {
        return {
          ok: false,
          error: `UNIQUE constraint "universities_uni_name_key" violated: "${uni_name}" already exists.`,
        };
      }
      if (current.universities.some((u) => u.short_code.toLowerCase() === short_code.toLowerCase())) {
        return {
          ok: false,
          error: `UNIQUE constraint "universities_short_code_key" violated: "${short_code}" already exists.`,
        };
      }
      const nextId = computeNextId(current.universities, (u) => u.uni_id);
      const safeImageUrl = isSafeImageUrl(payload.imageUrl) ? payload.imageUrl : undefined;
      const created: University = {
        uni_id: nextId,
        uni_name,
        short_code,
        malePasscode,
        femalePasscode,
        ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
        ...(safeImageUrl && payload.isCustomImage ? { isCustomImage: true } : {}),
      };

      rtdbKeysRef.current.universities.set(nextId, String(nextId));
      commitDb((prev) => ({
        ...prev,
        universities: [...prev.universities, created],
        sequences: { ...prev.sequences, uni_id: nextId },
      }));
      try {
        await set(ref(rtdb, `${RTDB_PATHS.universities}/${nextId}`), created);
        return { ok: true, data: created };
      } catch (err) {
        rtdbKeysRef.current.universities.delete(nextId);
        commitDb(current);
        return { ok: false, error: formatRtdbError(err) };
      }
    },
    [commitDb]
  );

  const updateUniversity = useCallback(
    async (payload: University): Promise<DbActionResult<University>> => {
      const current = dbRef.current;
      const uni_name = payload.uni_name.trim();
      const rawShortCode = payload.short_code?.trim().toUpperCase() ?? '';
      const short_code =
        rawShortCode ||
        deriveShortCode(
          uni_name,
          current.universities
            .filter((u) => u.uni_id !== payload.uni_id)
            .map((u) => u.short_code)
        );
      const malePasscode = (payload.malePasscode ?? '').trim();
      const femalePasscode = (payload.femalePasscode ?? '').trim();
      if (!uni_name) {
        return {
          ok: false,
          error: 'NOT NULL violation: University name is required.',
        };
      }
      if (!malePasscode || !femalePasscode) {
        return {
          ok: false,
          error: 'NOT NULL violation: Both Male Passcode and Female Passcode are required.',
        };
      }
      if (malePasscode.toLowerCase() === femalePasscode.toLowerCase()) {
        return {
          ok: false,
          error:
            'CHECK constraint violation: Male Passcode and Female Passcode cannot be identical.',
        };
      }
      if (
        current.universities.some(
          (u) => u.uni_id !== payload.uni_id && u.uni_name.toLowerCase() === uni_name.toLowerCase()
        )
      ) {
        return {
          ok: false,
          error: `UNIQUE constraint "universities_uni_name_key" violated: "${uni_name}" already exists.`,
        };
      }
      if (
        current.universities.some(
          (u) =>
            u.uni_id !== payload.uni_id && u.short_code.toLowerCase() === short_code.toLowerCase()
        )
      ) {
        return {
          ok: false,
          error: `UNIQUE constraint "universities_short_code_key" violated: "${short_code}" already exists.`,
        };
      }
      const existing = current.universities.find((u) => u.uni_id === payload.uni_id);
      const resolvedImage =
        'imageUrl' in payload ? payload.imageUrl : existing?.imageUrl;
      const safeImageUrl = isSafeImageUrl(resolvedImage) ? resolvedImage.trim() : undefined;
      const resolvedIsCustom =
        payload.isCustomImage !== undefined ? Boolean(payload.isCustomImage) : Boolean(existing?.isCustomImage);
      const updated: University = {
        uni_id: payload.uni_id,
        uni_name,
        short_code,
        malePasscode,
        femalePasscode,
        ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
        ...(safeImageUrl && resolvedIsCustom ? { isCustomImage: true } : {}),
      };
      const key = rtdbKeysRef.current.universities.get(payload.uni_id) ?? String(payload.uni_id);

      commitDb((prev) => ({
        ...prev,
        universities: prev.universities.map((u) => (u.uni_id === payload.uni_id ? updated : u)),
      }));
      try {
        await update(ref(rtdb, `${RTDB_PATHS.universities}/${key}`), {
          uni_id: updated.uni_id,
          uni_name: updated.uni_name,
          short_code: updated.short_code,
          malePasscode: updated.malePasscode,
          femalePasscode: updated.femalePasscode,
          imageUrl: updated.imageUrl ?? null,
          isCustomImage: updated.isCustomImage ?? null,
        });
        return { ok: true, data: updated };
      } catch (err) {
        commitDb(current);
        return { ok: false, error: formatRtdbError(err) };
      }
    },
    [commitDb]
  );

  const deleteUniversity = useCallback(
    async (uniId: number, _cascade = false): Promise<DbActionResult> => {
      const current = dbRef.current;
      const targetUniId = Number(uniId);
      const prevKeys = {
        ...rtdbKeysRef.current,
        universities: new Map(rtdbKeysRef.current.universities),
      };

      const buildRestrictError = (teamCount: number, accCount: number) =>
        `Cannot delete this university because ${teamCount} linked team(s) and ${accCount} accommodation record(s) still exist. Please delete all associated teams and accommodations first before deleting this university.`;

      const linkedTeams = current.guestsTeams.filter((g) => Number(g.uni_id) === targetUniId);
      const linkedTeamIds = new Set(linkedTeams.map((g) => Number(g.guest_id)));
      const linkedAccommodations = current.accommodations.filter(
        (a) =>
          Number(a.uni_id) === targetUniId ||
          (a.guest_id !== null && a.guest_id !== undefined && linkedTeamIds.has(Number(a.guest_id)))
      );

      if (linkedTeams.length > 0 || linkedAccommodations.length > 0) {
        return {
          ok: false,
          error: buildRestrictError(linkedTeams.length, linkedAccommodations.length),
        };
      }

      try {
        // Double-check live Firebase RTDB before removing to guarantee zero linked children exist
        const [teamsSnap, accSnap] = await Promise.all([
          get(ref(rtdb, RTDB_PATHS.guestsTeams)),
          get(ref(rtdb, RTDB_PATHS.accommodations)),
        ]);

        const liveTeamIds = new Set<number>();
        let liveTeamCount = 0;
        teamsSnap.forEach((childSnap) => {
          const val = childSnap.val() as Partial<GuestTeam> | null;
          if (val && Number(val.uni_id) === targetUniId) {
            liveTeamCount += 1;
            const gId = Number(val.guest_id) || Number(childSnap.key);
            if (!Number.isNaN(gId)) {
              liveTeamIds.add(gId);
            }
          }
          return false;
        });

        let liveAccCount = 0;
        accSnap.forEach((childSnap) => {
          const val = childSnap.val() as Partial<Accommodation> | null;
          if (!val) return false;
          const hasMatchingUni = Number(val.uni_id) === targetUniId;
          const hasMatchingTeam =
            val.guest_id !== null &&
            val.guest_id !== undefined &&
            String(val.guest_id).trim() !== '' &&
            liveTeamIds.has(Number(val.guest_id));
          if (hasMatchingUni || hasMatchingTeam) {
            liveAccCount += 1;
          }
          return false;
        });

        if (liveTeamCount > 0 || liveAccCount > 0) {
          return {
            ok: false,
            error: buildRestrictError(liveTeamCount, liveAccCount),
          };
        }

        // Optimistic immediate React state removal with recalculated sequence (only when 0 linked children exist)
        commitDb((prev) => {
          const nextUniversities = prev.universities.filter((u) => Number(u.uni_id) !== targetUniId);
          return {
            ...prev,
            universities: nextUniversities,
            sequences: {
              ...prev.sequences,
              uni_id: computeMaxId(nextUniversities, (u) => u.uni_id),
            },
          };
        });

        const uniKey = rtdbKeysRef.current.universities.get(targetUniId) ?? String(targetUniId);
        rtdbKeysRef.current.universities.delete(targetUniId);
        await Promise.all([
          remove(ref(rtdb, `${RTDB_PATHS.universities}/${uniKey}`)),
          removeLockedEmailsForUniversity(targetUniId),
        ]);
        return { ok: true };
      } catch (err) {
        rtdbKeysRef.current.universities = prevKeys.universities;
        commitDb(current);
        return { ok: false, error: formatRtdbError(err) };
      }
    },
    [commitDb]
  );

  // --- Guests_Teams CRUD ---
  const createGuestTeam = useCallback(
    async (payload: Omit<GuestTeam, 'guest_id'>): Promise<DbActionResult<GuestTeam>> => {
      const current = dbRef.current;
      const team_name = payload.team_name.trim();
      const coach_name = payload.coach_name.trim();
      const contact_no = payload.contact_no.trim();
      if (!team_name || !coach_name || !contact_no) {
        return {
          ok: false,
          error: 'NOT NULL violation: Team name, coach name, and contact number are required.',
        };
      }
      if (!current.universities.some((u) => u.uni_id === payload.uni_id)) {
        return {
          ok: false,
          error: `FOREIGN KEY constraint violated: uni_id=${payload.uni_id} does not exist in Universities.`,
        };
      }
      const duplicate = current.guestsTeams.some(
        (g) => g.uni_id === payload.uni_id && g.team_name.toLowerCase() === team_name.toLowerCase()
      );
      if (duplicate) {
        return {
          ok: false,
          error: `UNIQUE constraint "uq_team_per_uni" violated: "${team_name}" already exists for this University.`,
        };
      }
      const nextId = computeNextId(current.guestsTeams, (g) => g.guest_id);
      const created: GuestTeam = {
        guest_id: nextId,
        uni_id: payload.uni_id,
        team_name,
        coach_name,
        contact_no,
      };

      rtdbKeysRef.current.guestsTeams.set(nextId, String(nextId));
      commitDb((prev) => ({
        ...prev,
        guestsTeams: [...prev.guestsTeams, created],
        sequences: { ...prev.sequences, guest_id: nextId },
      }));
      try {
        await set(ref(rtdb, `${RTDB_PATHS.guestsTeams}/${nextId}`), created);
        return { ok: true, data: created };
      } catch (err) {
        rtdbKeysRef.current.guestsTeams.delete(nextId);
        commitDb(current);
        return { ok: false, error: formatRtdbError(err) };
      }
    },
    [commitDb]
  );

  const updateGuestTeam = useCallback(
    async (payload: GuestTeam): Promise<DbActionResult<GuestTeam>> => {
      const current = dbRef.current;
      const team_name = payload.team_name.trim();
      const coach_name = payload.coach_name.trim();
      const contact_no = payload.contact_no.trim();
      if (!team_name || !coach_name || !contact_no) {
        return {
          ok: false,
          error: 'NOT NULL violation: Team name, coach name, and contact number are required.',
        };
      }
      if (!current.universities.some((u) => u.uni_id === payload.uni_id)) {
        return {
          ok: false,
          error: `FOREIGN KEY constraint violated: uni_id=${payload.uni_id} does not exist in Universities.`,
        };
      }
      const duplicate = current.guestsTeams.some(
        (g) =>
          g.guest_id !== payload.guest_id &&
          g.uni_id === payload.uni_id &&
          g.team_name.toLowerCase() === team_name.toLowerCase()
      );
      if (duplicate) {
        return {
          ok: false,
          error: `UNIQUE constraint "uq_team_per_uni" violated: "${team_name}" already exists for this University.`,
        };
      }
      const updated: GuestTeam = {
        ...payload,
        team_name,
        coach_name,
        contact_no,
      };
      const key = rtdbKeysRef.current.guestsTeams.get(payload.guest_id) ?? String(payload.guest_id);

      commitDb((prev) => ({
        ...prev,
        guestsTeams: prev.guestsTeams.map((g) => (g.guest_id === payload.guest_id ? updated : g)),
      }));
      try {
        await update(ref(rtdb, `${RTDB_PATHS.guestsTeams}/${key}`), updated);
        return { ok: true, data: updated };
      } catch (err) {
        commitDb(current);
        return { ok: false, error: formatRtdbError(err) };
      }
    },
    [commitDb]
  );

  const deleteGuestTeam = useCallback(async (guestId: number): Promise<DbActionResult> => {
    const current = dbRef.current;
    const targetGuestId = Number(guestId);
    const prevKeys = {
      ...rtdbKeysRef.current,
      guestsTeams: new Map(rtdbKeysRef.current.guestsTeams),
      accommodations: new Map(rtdbKeysRef.current.accommodations),
    };
    const isTeamSpecificOverride = (a: Accommodation) =>
      a.guest_id !== null && a.guest_id !== undefined && Number(a.guest_id) === targetGuestId;

    const linkedOverrides = current.accommodations.filter(isTeamSpecificOverride);

    // Optimistic immediate React state removal (ON DELETE CASCADE for team overrides; preserves guest_id === null defaults)
    commitDb((prev) => {
      const nextGuestsTeams = prev.guestsTeams.filter((g) => Number(g.guest_id) !== targetGuestId);
      const nextAccommodations = prev.accommodations.filter((a) => !isTeamSpecificOverride(a));
      return {
        ...prev,
        guestsTeams: nextGuestsTeams,
        accommodations: nextAccommodations,
        sequences: {
          ...prev.sequences,
          guest_id: computeMaxId(nextGuestsTeams, (g) => g.guest_id),
          acc_id: computeMaxId(nextAccommodations, (a) => a.acc_id),
        },
      };
    });

    try {
      const teamKey = rtdbKeysRef.current.guestsTeams.get(targetGuestId) ?? String(targetGuestId);
      rtdbKeysRef.current.guestsTeams.delete(targetGuestId);
      const removePromises: Promise<void>[] = [
        remove(ref(rtdb, `${RTDB_PATHS.guestsTeams}/${teamKey}`)),
      ];
      const accKeysToDelete = new Set<string>();
      linkedOverrides.forEach((acc) => {
        const accKey =
          rtdbKeysRef.current.accommodations.get(Number(acc.acc_id)) ?? String(acc.acc_id);
        rtdbKeysRef.current.accommodations.delete(Number(acc.acc_id));
        accKeysToDelete.add(accKey);
      });

      // Also verify directly against RTDB snapshot so zero orphaned team-specific accommodations remain
      const accSnap = await get(ref(rtdb, RTDB_PATHS.accommodations));
      accSnap.forEach((childSnap) => {
        const val = childSnap.val() as Partial<Accommodation> | null;
        if (
          val &&
          val.guest_id !== null &&
          val.guest_id !== undefined &&
          String(val.guest_id).trim() !== '' &&
          Number(val.guest_id) === targetGuestId &&
          childSnap.key !== null
        ) {
          const accId = Number(val.acc_id) || Number(childSnap.key);
          if (!Number.isNaN(accId)) {
            rtdbKeysRef.current.accommodations.delete(accId);
          }
          accKeysToDelete.add(childSnap.key);
        }
        return false;
      });

      accKeysToDelete.forEach((accKey) => {
        removePromises.push(remove(ref(rtdb, `${RTDB_PATHS.accommodations}/${accKey}`)));
      });

      await Promise.all(removePromises);
      return { ok: true };
    } catch (err) {
      rtdbKeysRef.current = prevKeys;
      commitDb(current);
      return { ok: false, error: formatRtdbError(err) };
    }
  }, [commitDb]);

  // --- Accommodation CRUD ---
  const validateAccommodation = useCallback(
    (payload: Omit<Accommodation, 'acc_id'>, excludeAccId?: number): string | null => {
      const current = dbRef.current;
      if (!current.universities.some((u) => u.uni_id === payload.uni_id)) {
        return `FOREIGN KEY constraint violated: uni_id=${payload.uni_id} does not exist in Universities.`;
      }
      if (payload.guest_id !== null) {
        const targetGuest = current.guestsTeams.find((g) => g.guest_id === payload.guest_id);
        if (!targetGuest) {
          return `FOREIGN KEY constraint violated: guest_id=${payload.guest_id} does not exist in Guests_Teams.`;
        }
        if (targetGuest.uni_id !== payload.uni_id) {
          return `Cohort Mismatch: Selected team belongs to a different university than uni_id=${payload.uni_id}.`;
        }
      }
      if (!VALID_ROLES.includes(payload.role) || !VALID_ACC_GENDERS.includes(payload.gender)) {
        return 'CHECK constraint violated: role must be Student/Teacher and accommodation gender must be Male or Female.';
      }
      const fields = [
        payload.rest_building,
        payload.rest_room,
        payload.night_building,
        payload.night_floor,
        payload.night_room,
        payload.gate_direction,
        payload.volunteer_name,
        payload.volunteer_phone,
      ];
      if (fields.some((f) => !f.trim())) {
        return 'NOT NULL violation: All rest, night stay, gate direction, and volunteer fields are required.';
      }

      if (payload.guest_id === null) {
        const duplicateCohort = current.accommodations.some(
          (a) =>
            a.acc_id !== excludeAccId &&
            (a.guest_id === null || a.guest_id === undefined) &&
            a.uni_id === payload.uni_id &&
            a.role === payload.role &&
            a.gender === payload.gender
        );
        if (duplicateCohort) {
          return `UNIQUE index "uq_acc_uni_cohort" violated: A university-wide ${payload.gender} ${payload.role} accommodation rule already exists. Edit the existing row or assign a team-specific override.`;
        }
      } else {
        const duplicateTeamRoleGender = current.accommodations.some(
          (a) =>
            a.acc_id !== excludeAccId &&
            a.guest_id === payload.guest_id &&
            a.role === payload.role &&
            a.gender === payload.gender
        );
        if (duplicateTeamRoleGender) {
          return `UNIQUE index "uq_acc_team_role_gender" violated: This team already has a ${payload.gender} ${payload.role} room override. Edit the existing row instead.`;
        }
      }

      const oppositeGender = payload.gender === 'Male' ? 'Female' : 'Male';
      const restBuildingNorm = payload.rest_building.trim().toLowerCase();
      const nightBuildingNorm = payload.night_building.trim().toLowerCase();
      const conflictOpposite = current.accommodations.find(
        (a) =>
          a.acc_id !== excludeAccId &&
          a.gender === oppositeGender &&
          (a.rest_building.trim().toLowerCase() === restBuildingNorm ||
            a.night_building.trim().toLowerCase() === nightBuildingNorm)
      );
      if (conflictOpposite) {
        return `Segregation Policy Violation: Building "${
          conflictOpposite.rest_building.trim().toLowerCase() === restBuildingNorm
            ? payload.rest_building.trim()
            : payload.night_building.trim()
        }" is already allocated to ${oppositeGender} guests. Male and Female rest & night stay buildings must remain strictly separate.`;
      }

      return null;
    },
    []
  );

  const createAccommodation = useCallback(
    async (payload: Omit<Accommodation, 'acc_id'>): Promise<DbActionResult<Accommodation>> => {
      const err = validateAccommodation(payload);
      if (err) return { ok: false, error: err };

      const current = dbRef.current;
      const nextId = computeNextId(current.accommodations, (a) => a.acc_id);
      const created: Accommodation = {
        acc_id: nextId,
        uni_id: payload.uni_id,
        guest_id: payload.guest_id ?? null,
        role: payload.role,
        gender: payload.gender,
        rest_building: payload.rest_building.trim(),
        rest_room: payload.rest_room.trim(),
        night_building: payload.night_building.trim(),
        night_floor: payload.night_floor.trim(),
        night_room: payload.night_room.trim(),
        gate_direction: payload.gate_direction.trim(),
        volunteer_name: payload.volunteer_name.trim(),
        volunteer_phone: payload.volunteer_phone.trim(),
      };

      rtdbKeysRef.current.accommodations.set(nextId, String(nextId));
      commitDb((prev) => ({
        ...prev,
        accommodations: [...prev.accommodations, created],
        sequences: { ...prev.sequences, acc_id: nextId },
      }));
      try {
        await set(ref(rtdb, `${RTDB_PATHS.accommodations}/${nextId}`), created);
        return { ok: true, data: created };
      } catch (writeErr) {
        rtdbKeysRef.current.accommodations.delete(nextId);
        commitDb(current);
        return { ok: false, error: formatRtdbError(writeErr) };
      }
    },
    [validateAccommodation, commitDb]
  );

  const updateAccommodation = useCallback(
    async (payload: Accommodation): Promise<DbActionResult<Accommodation>> => {
      const err = validateAccommodation(payload, payload.acc_id);
      if (err) return { ok: false, error: err };

      const current = dbRef.current;
      const updated: Accommodation = {
        ...payload,
        guest_id: payload.guest_id ?? null,
        rest_building: payload.rest_building.trim(),
        rest_room: payload.rest_room.trim(),
        night_building: payload.night_building.trim(),
        night_floor: payload.night_floor.trim(),
        night_room: payload.night_room.trim(),
        gate_direction: payload.gate_direction.trim(),
        volunteer_name: payload.volunteer_name.trim(),
        volunteer_phone: payload.volunteer_phone.trim(),
      };
      const key = rtdbKeysRef.current.accommodations.get(payload.acc_id) ?? String(payload.acc_id);

      commitDb((prev) => ({
        ...prev,
        accommodations: prev.accommodations.map((a) => (a.acc_id === payload.acc_id ? updated : a)),
      }));
      try {
        await update(ref(rtdb, `${RTDB_PATHS.accommodations}/${key}`), updated);
        return { ok: true, data: updated };
      } catch (writeErr) {
        commitDb(current);
        return { ok: false, error: formatRtdbError(writeErr) };
      }
    },
    [validateAccommodation, commitDb]
  );

  const deleteAccommodation = useCallback(async (accId: number): Promise<DbActionResult> => {
    const current = dbRef.current;
    const prevKey = rtdbKeysRef.current.accommodations.get(accId);
    commitDb((prev) => {
      const nextAccommodations = prev.accommodations.filter((a) => a.acc_id !== accId);
      return {
        ...prev,
        accommodations: nextAccommodations,
        sequences: {
          ...prev.sequences,
          acc_id: computeMaxId(nextAccommodations, (a) => a.acc_id),
        },
      };
    });
    try {
      const key = prevKey ?? String(accId);
      rtdbKeysRef.current.accommodations.delete(accId);
      await remove(ref(rtdb, `${RTDB_PATHS.accommodations}/${key}`));
      return { ok: true };
    } catch (err) {
      if (prevKey !== undefined) rtdbKeysRef.current.accommodations.set(accId, prevKey);
      commitDb(current);
      return { ok: false, error: formatRtdbError(err) };
    }
  }, [commitDb]);

  // --- Meals CRUD ---
  const createMeal = useCallback(
    async (payload: Omit<Meal, 'meal_id'>): Promise<DbActionResult<Meal>> => {
      if (!VALID_MEAL_TYPES.includes(payload.meal_type)) {
        return {
          ok: false,
          error: `CHECK constraint violated: meal_type must be Breakfast, Lunch, Snacks, or Dinner.`,
        };
      }
      if (!payload.meal_time.trim() || !payload.building_name.trim() || !payload.room_or_venue.trim()) {
        return { ok: false, error: 'NOT NULL violation: Time, building, and venue are required.' };
      }
      const current = dbRef.current;
      const nextId = computeNextId(current.meals, (m) => m.meal_id);
      const created: Meal = {
        meal_id: nextId,
        meal_type: payload.meal_type,
        meal_time: payload.meal_time.trim(),
        building_name: payload.building_name.trim(),
        room_or_venue: payload.room_or_venue.trim(),
      };

      rtdbKeysRef.current.meals.set(nextId, String(nextId));
      commitDb((prev) => ({
        ...prev,
        meals: [...prev.meals, created],
        sequences: { ...prev.sequences, meal_id: nextId },
      }));
      try {
        await set(ref(rtdb, `${RTDB_PATHS.meals}/${nextId}`), created);
        return { ok: true, data: created };
      } catch (err) {
        rtdbKeysRef.current.meals.delete(nextId);
        commitDb(current);
        return { ok: false, error: formatRtdbError(err) };
      }
    },
    [commitDb]
  );

  const updateMeal = useCallback(async (payload: Meal): Promise<DbActionResult<Meal>> => {
    if (!VALID_MEAL_TYPES.includes(payload.meal_type)) {
      return {
        ok: false,
        error: `CHECK constraint violated: meal_type must be Breakfast, Lunch, Snacks, or Dinner.`,
      };
    }
    if (!payload.meal_time.trim() || !payload.building_name.trim() || !payload.room_or_venue.trim()) {
      return { ok: false, error: 'NOT NULL violation: Time, building, and venue are required.' };
    }
    const current = dbRef.current;
    const updated: Meal = {
      ...payload,
      meal_time: payload.meal_time.trim(),
      building_name: payload.building_name.trim(),
      room_or_venue: payload.room_or_venue.trim(),
    };
    const key = rtdbKeysRef.current.meals.get(payload.meal_id) ?? String(payload.meal_id);

    commitDb((prev) => ({
      ...prev,
      meals: prev.meals.map((m) => (m.meal_id === payload.meal_id ? updated : m)),
    }));
    try {
      await update(ref(rtdb, `${RTDB_PATHS.meals}/${key}`), updated);
      return { ok: true, data: updated };
    } catch (err) {
      commitDb(current);
      return { ok: false, error: formatRtdbError(err) };
    }
  }, [commitDb]);

  const deleteMeal = useCallback(async (mealId: number): Promise<DbActionResult> => {
    const current = dbRef.current;
    const prevKey = rtdbKeysRef.current.meals.get(mealId);
    commitDb((prev) => {
      const nextMeals = prev.meals.filter((m) => m.meal_id !== mealId);
      return {
        ...prev,
        meals: nextMeals,
        sequences: {
          ...prev.sequences,
          meal_id: computeMaxId(nextMeals, (m) => m.meal_id),
        },
      };
    });
    try {
      const key = prevKey ?? String(mealId);
      rtdbKeysRef.current.meals.delete(mealId);
      await remove(ref(rtdb, `${RTDB_PATHS.meals}/${key}`));
      return { ok: true };
    } catch (err) {
      if (prevKey !== undefined) rtdbKeysRef.current.meals.set(mealId, prevKey);
      commitDb(current);
      return { ok: false, error: formatRtdbError(err) };
    }
  }, [commitDb]);

  // --- Events_Schedule CRUD ---
  const createEvent = useCallback(
    async (payload: Omit<EventSchedule, 'event_id'>): Promise<DbActionResult<EventSchedule>> => {
      if (!VALID_EVENT_TYPES.includes(payload.event_type)) {
        return {
          ok: false,
          error: `CHECK constraint violated: event_type must be Reporting, Contest, or Ceremony.`,
        };
      }
      if (
        !payload.event_title.trim() ||
        !payload.start_time.trim() ||
        !payload.building_name.trim() ||
        !payload.room_no.trim()
      ) {
        return { ok: false, error: 'NOT NULL violation: All event fields are required.' };
      }
      const current = dbRef.current;
      const nextId = computeNextId(current.eventsSchedule, (e) => e.event_id);
      const created: EventSchedule = {
        event_id: nextId,
        event_title: payload.event_title.trim(),
        event_type: payload.event_type,
        start_time: payload.start_time.trim(),
        building_name: payload.building_name.trim(),
        room_no: payload.room_no.trim(),
      };

      rtdbKeysRef.current.eventsSchedule.set(nextId, String(nextId));
      commitDb((prev) => ({
        ...prev,
        eventsSchedule: [...prev.eventsSchedule, created],
        sequences: { ...prev.sequences, event_id: nextId },
      }));
      try {
        await set(ref(rtdb, `${RTDB_PATHS.eventsSchedule}/${nextId}`), created);
        return { ok: true, data: created };
      } catch (err) {
        rtdbKeysRef.current.eventsSchedule.delete(nextId);
        commitDb(current);
        return { ok: false, error: formatRtdbError(err) };
      }
    },
    [commitDb]
  );

  const updateEvent = useCallback(async (payload: EventSchedule): Promise<DbActionResult<EventSchedule>> => {
    if (!VALID_EVENT_TYPES.includes(payload.event_type)) {
      return {
        ok: false,
        error: `CHECK constraint violated: event_type must be Reporting, Contest, or Ceremony.`,
      };
    }
    if (
      !payload.event_title.trim() ||
      !payload.start_time.trim() ||
      !payload.building_name.trim() ||
      !payload.room_no.trim()
    ) {
      return { ok: false, error: 'NOT NULL violation: All event fields are required.' };
    }
    const current = dbRef.current;
    const updated: EventSchedule = {
      ...payload,
      event_title: payload.event_title.trim(),
      start_time: payload.start_time.trim(),
      building_name: payload.building_name.trim(),
      room_no: payload.room_no.trim(),
    };
    const key = rtdbKeysRef.current.eventsSchedule.get(payload.event_id) ?? String(payload.event_id);

    commitDb((prev) => ({
      ...prev,
      eventsSchedule: prev.eventsSchedule.map((e) => (e.event_id === payload.event_id ? updated : e)),
    }));
    try {
      await update(ref(rtdb, `${RTDB_PATHS.eventsSchedule}/${key}`), updated);
      return { ok: true, data: updated };
    } catch (err) {
      commitDb(current);
      return { ok: false, error: formatRtdbError(err) };
    }
  }, [commitDb]);

  const deleteEvent = useCallback(async (eventId: number): Promise<DbActionResult> => {
    const current = dbRef.current;
    const prevKey = rtdbKeysRef.current.eventsSchedule.get(eventId);
    commitDb((prev) => {
      const nextEvents = prev.eventsSchedule.filter((e) => e.event_id !== eventId);
      return {
        ...prev,
        eventsSchedule: nextEvents,
        sequences: {
          ...prev.sequences,
          event_id: computeMaxId(nextEvents, (e) => e.event_id),
        },
      };
    });
    try {
      const key = prevKey ?? String(eventId);
      rtdbKeysRef.current.eventsSchedule.delete(eventId);
      await remove(ref(rtdb, `${RTDB_PATHS.eventsSchedule}/${key}`));
      return { ok: true };
    } catch (err) {
      if (prevKey !== undefined) rtdbKeysRef.current.eventsSchedule.set(eventId, prevKey);
      commitDb(current);
      return { ok: false, error: formatRtdbError(err) };
    }
  }, [commitDb]);

  const deleteVerifiedGuest = useCallback(
    async (rtdbKey: string, email?: string): Promise<DbActionResult> => {
      const prevVerified = verifiedGuestsRef.current;
      setVerifiedGuests((prev) => prev.filter((item) => item.rtdbKey !== rtdbKey));
      try {
        await removeVerifiedGuestLock(rtdbKey, email);
        return { ok: true };
      } catch (err) {
        setVerifiedGuests(prevVerified);
        return { ok: false, error: formatRtdbError(err) };
      }
    },
    []
  );

  return {
    db,
    verifiedGuests,
    isLoading,
    dbError,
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
    deleteVerifiedGuest,
  };
}
