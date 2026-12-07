import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useNavHistory } from '../context/NavHistoryContext';
import { VerifiedGuestEntry } from '../db/lockedEmails';
import { AdminTableTab } from './AdminTopNav';
import { TypedDeleteConfirmModal } from './TypedDeleteConfirmModal';
import { UniversityDeleteRestrictedModal } from './UniversityDeleteRestrictedModal';
import {
  Accommodation,
  AccommodationGender,
  DatabaseState,
  DbActionResult,
  EventSchedule,
  EventType,
  GuestRole,
  GuestTeam,
  Meal,
  MealType,
  University,
} from '../db/types';
import {
  fetchUniversityCampusImage,
  generateCampusIllustrationDataUrl,
  isSafeImageUrl,
  resolveUniversityDisplayImage,
} from '../utils/universityImageFetcher';

interface AdminPanelViewProps {
  db: DatabaseState;
  verifiedGuests?: VerifiedGuestEntry[];
  isLoading?: boolean;
  dbError?: string | null;
  activeTable?: AdminTableTab;
  onSelectTable?: (tab: AdminTableTab) => void;
  createUniversity: (p: {
    uni_name: string;
    short_code?: string;
    malePasscode: string;
    femalePasscode: string;
    imageUrl?: string;
    isCustomImage?: boolean;
  }) => Promise<DbActionResult<University>>;
  updateUniversity: (p: University) => Promise<DbActionResult<University>>;
  deleteUniversity: (id: number, cascade?: boolean) => Promise<DbActionResult>;
  createGuestTeam: (p: Omit<GuestTeam, 'guest_id'>) => Promise<DbActionResult<GuestTeam>>;
  updateGuestTeam: (p: GuestTeam) => Promise<DbActionResult<GuestTeam>>;
  deleteGuestTeam: (id: number) => Promise<DbActionResult>;
  createAccommodation: (p: Omit<Accommodation, 'acc_id'>) => Promise<DbActionResult<Accommodation>>;
  updateAccommodation: (p: Accommodation) => Promise<DbActionResult<Accommodation>>;
  deleteAccommodation: (id: number) => Promise<DbActionResult>;
  createMeal: (p: Omit<Meal, 'meal_id'>) => Promise<DbActionResult<Meal>>;
  updateMeal: (p: Meal) => Promise<DbActionResult<Meal>>;
  deleteMeal: (id: number) => Promise<DbActionResult>;
  createEvent: (p: Omit<EventSchedule, 'event_id'>) => Promise<DbActionResult<EventSchedule>>;
  updateEvent: (p: EventSchedule) => Promise<DbActionResult<EventSchedule>>;
  deleteEvent: (id: number) => Promise<DbActionResult>;
  deleteVerifiedGuest?: (rtdbKey: string, email?: string) => Promise<DbActionResult>;
}

const buildUniversityDeleteRestrictError = (
  uni: University,
  teamCount: number,
  accCount: number
) =>
  `Cannot delete ${uni.uni_name} because it currently has ${teamCount} linked team(s) and ${accCount} accommodation record(s). Please delete all linked teams and accommodation records first before deleting this university.`;

const ADD_NEW_LABEL_BY_TAB: Record<Exclude<AdminTableTab, 'verified_guests'>, string> = {
  universities: 'Add New University',
  guests: 'Add New Team',
  accommodation: 'Add New Accommodation',
  meals: 'Add New Meal',
  events: 'Add New Event',
};

const formatVerifiedDateTime = (raw: string): string => {
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  db,
  verifiedGuests = [],
  isLoading = false,
  dbError = null,
  activeTable: controlledTable,
  onSelectTable,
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
}) => {
  const [internalTable, setInternalTable] = useState<AdminTableTab>('universities');
  const activeTable = controlledTable ?? internalTable;
  const setActiveTable = (nextTab: AdminTableTab) => {
    if (onSelectTable) {
      onSelectTable(nextTab);
    } else {
      setInternalTable(nextTab);
    }
  };
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pendingUniDelete, setPendingUniDelete] = useState<{
    uni: University;
    teamCount: number;
    accCount: number;
  } | null>(null);
  const [restrictedUniDelete, setRestrictedUniDelete] = useState<{
    uni: University;
    teamCount: number;
    accCount: number;
  } | null>(null);
  const [pendingRowDelete, setPendingRowDelete] = useState<{
    rowKey: string;
    recordSummary: string;
    requiredPhrase: string;
    extraWarning?: string;
    action: () => Promise<DbActionResult>;
    successMsg: string;
  } | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  // --- Form States ---
  const [showForm, setShowForm] = useState(false);

  // University Form & Passcode Display Controls
  const [editingUniId, setEditingUniId] = useState<number | null>(null);
  const [uniName, setUniName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [malePasscode, setMalePasscode] = useState('');
  const [femalePasscode, setFemalePasscode] = useState('');
  const [customPhotoUrl, setCustomPhotoUrl] = useState('');
  const [isSavingUni, setIsSavingUni] = useState(false);
  const [showUniPasscodes, setShowUniPasscodes] = useState(true);
  const [copiedPasscodeKey, setCopiedPasscodeKey] = useState<string | null>(null);

  // GuestTeam Form
  const [editingGuestId, setEditingGuestId] = useState<number | null>(null);
  const [guestUniId, setGuestUniId] = useState<number | ''>('');
  const [teamName, setTeamName] = useState('');
  const [coachName, setCoachName] = useState('');
  const [contactNo, setContactNo] = useState('');

  // Accommodation Form
  const [editingAccId, setEditingAccId] = useState<number | null>(null);
  const [accUniId, setAccUniId] = useState<number | ''>('');
  const [accGuestId, setAccGuestId] = useState<number | ''>('');
  const [accRole, setAccRole] = useState<GuestRole | ''>('');
  const [accGender, setAccGender] = useState<AccommodationGender | ''>('');
  const [restBuilding, setRestBuilding] = useState('');
  const [restRoom, setRestRoom] = useState('');
  const [nightBuilding, setNightBuilding] = useState('');
  const [nightFloor, setNightFloor] = useState('');
  const [nightRoom, setNightRoom] = useState('');
  const [gateDirection, setGateDirection] = useState('');
  const [volunteerName, setVolunteerName] = useState('');
  const [volunteerPhone, setVolunteerPhone] = useState('');

  // Meal Form
  const [editingMealId, setEditingMealId] = useState<number | null>(null);
  const [mealType, setMealType] = useState<MealType | ''>('');
  const [mealTime, setMealTime] = useState('');
  const [mealBuilding, setMealBuilding] = useState('');
  const [mealVenue, setMealVenue] = useState('');

  // Event Form
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [eventTitle, setEventTitle] = useState('');
  const [eventType, setEventType] = useState<EventType | ''>('');
  const [eventTime, setEventTime] = useState('');
  const [eventBuilding, setEventBuilding] = useState('');
  const [eventRoom, setEventRoom] = useState('');

  // Verified_Guests filter
  const [verifiedGuestQuery, setVerifiedGuestQuery] = useState('');

  const effectiveGuestUniId: number | '' =
    guestUniId !== '' && db.universities.some((u) => u.uni_id === guestUniId)
      ? guestUniId
      : '';

  const effectiveAccUniId: number | '' =
    accUniId !== '' && db.universities.some((u) => u.uni_id === accUniId)
      ? accUniId
      : '';

  const availableTeamsForAcc = useMemo(() => {
    if (effectiveAccUniId === '') return [];
    return db.guestsTeams.filter((g) => g.uni_id === effectiveAccUniId);
  }, [db.guestsTeams, effectiveAccUniId]);

  const filteredVerifiedGuests = useMemo(() => {
    const q = verifiedGuestQuery.trim().toLowerCase();
    if (!q) return verifiedGuests;
    return verifiedGuests.filter(({ record }) => {
      const matchedUni = db.universities.find((u) => u.uni_id === record.uni_id);
      const uniCode = (record.short_code || matchedUni?.short_code || '').toLowerCase();
      const uniNameVal = (record.uni_name || matchedUni?.uni_name || '').toLowerCase();
      const guestNameVal = (record.name || '').toLowerCase();
      const guestEmailVal = (record.email || '').toLowerCase();
      return (
        guestNameVal.includes(q) ||
        guestEmailVal.includes(q) ||
        uniCode.includes(q) ||
        uniNameVal.includes(q)
      );
    });
  }, [verifiedGuests, verifiedGuestQuery, db.universities]);

  const formLayerTokenRef = useRef<number | undefined>(undefined);
  const modalLayerTokenRef = useRef<number | undefined>(undefined);
  const { pushLayer, replaceTopLayer, dismissLayer, requestStepBack } = useNavHistory();

  const closeFormStateOnly = useCallback(() => {
    setShowForm(false);
    setEditingUniId(null);
    setUniName('');
    setShortCode('');
    setMalePasscode('');
    setFemalePasscode('');
    setCustomPhotoUrl('');
    setEditingGuestId(null);
    setEditingAccId(null);
    setEditingMealId(null);
    setEditingEventId(null);
  }, []);

  const closeFormViaBack = () => {
    if (!requestStepBack('admin-form')) {
      closeFormStateOnly();
    }
  };

  const closeFormAndDismiss = () => {
    closeFormStateOnly();
    if (formLayerTokenRef.current !== undefined) {
      dismissLayer('admin-form', formLayerTokenRef.current);
      formLayerTokenRef.current = undefined;
    }
  };

  const openFormLayer = () => {
    if (!showForm) {
      setShowForm(true);
      formLayerTokenRef.current = pushLayer('admin-form', () => {
        formLayerTokenRef.current = undefined;
        closeFormStateOnly();
      });
    } else {
      setShowForm(true);
    }
  };

  useEffect(() => {
    closeFormStateOnly();
    formLayerTokenRef.current = undefined;
    modalLayerTokenRef.current = undefined;
    setFeedback(null);
  }, [activeTable, closeFormStateOnly]);

  const handleActionResult = async (
    resPromise: Promise<DbActionResult<unknown>> | DbActionResult<unknown>,
    successMsg: string
  ) => {
    const res = await resPromise;
    if (res.ok) {
      setFeedback({ type: 'ok', text: successMsg });
      closeFormAndDismiss();
    } else {
      setFeedback({ type: 'err', text: res.error ?? 'Database constraint error.' });
    }
  };

  const handleConfirmRowDelete = async () => {
    if (!pendingRowDelete || deletingKey) return;
    const { rowKey, action, successMsg } = pendingRowDelete;
    setDeletingKey(rowKey);
    try {
      const res = await action();
      if (res.ok) {
        setFeedback({ type: 'ok', text: successMsg });
        setPendingRowDelete(null);
        if (modalLayerTokenRef.current !== undefined) {
          dismissLayer('admin-modal', modalLayerTokenRef.current);
          modalLayerTokenRef.current = undefined;
        }
      } else {
        setFeedback({ type: 'err', text: res.error ?? 'Database constraint error.' });
      }
    } finally {
      setDeletingKey(null);
    }
  };

  const getLinkedChildrenForUniversity = (uniId: number) => {
    const targetUniId = Number(uniId);
    const linkedTeams = db.guestsTeams.filter((g) => Number(g.uni_id) === targetUniId);
    const linkedTeamIds = new Set(linkedTeams.map((g) => Number(g.guest_id)));
    const linkedAccommodations = db.accommodations.filter(
      (a) =>
        Number(a.uni_id) === targetUniId ||
        (a.guest_id !== null && a.guest_id !== undefined && linkedTeamIds.has(Number(a.guest_id)))
    );
    return { linkedTeams, linkedAccommodations };
  };

  const openRowDeleteModal = (payload: NonNullable<typeof pendingRowDelete>) => {
    setPendingRowDelete(payload);
    modalLayerTokenRef.current = pushLayer('admin-modal', () => {
      modalLayerTokenRef.current = undefined;
      setPendingRowDelete(null);
    });
  };

  const handleOpenUniversityDelete = (uni: University) => {
    const { linkedTeams, linkedAccommodations } = getLinkedChildrenForUniversity(uni.uni_id);
    if (linkedTeams.length > 0 || linkedAccommodations.length > 0) {
      setPendingUniDelete(null);
      setRestrictedUniDelete({
        uni,
        teamCount: linkedTeams.length,
        accCount: linkedAccommodations.length,
      });
      modalLayerTokenRef.current = pushLayer('admin-modal', () => {
        modalLayerTokenRef.current = undefined;
        setRestrictedUniDelete(null);
      });
      setFeedback({
        type: 'err',
        text: buildUniversityDeleteRestrictError(
          uni,
          linkedTeams.length,
          linkedAccommodations.length
        ),
      });
      return;
    }
    setRestrictedUniDelete(null);
    setPendingUniDelete({
      uni,
      teamCount: 0,
      accCount: 0,
    });
    modalLayerTokenRef.current = pushLayer('admin-modal', () => {
      modalLayerTokenRef.current = undefined;
      setPendingUniDelete(null);
    });
  };

  const handleConfirmUniversityDelete = async () => {
    if (!pendingUniDelete || deletingKey) return;
    const { uni } = pendingUniDelete;
    const { linkedTeams, linkedAccommodations } = getLinkedChildrenForUniversity(uni.uni_id);
    if (linkedTeams.length > 0 || linkedAccommodations.length > 0) {
      setPendingUniDelete(null);
      setRestrictedUniDelete({
        uni,
        teamCount: linkedTeams.length,
        accCount: linkedAccommodations.length,
      });
      modalLayerTokenRef.current = replaceTopLayer('admin-modal', 'admin-modal', () => {
        modalLayerTokenRef.current = undefined;
        setRestrictedUniDelete(null);
      });
      setFeedback({
        type: 'err',
        text: buildUniversityDeleteRestrictError(
          uni,
          linkedTeams.length,
          linkedAccommodations.length
        ),
      });
      return;
    }
    setDeletingKey(`uni-${uni.uni_id}`);
    try {
      const sqlNote = `DELETE FROM Universities WHERE uni_id=${uni.uni_id};`;
      const res = await deleteUniversity(uni.uni_id, false);
      if (res.ok) {
        setFeedback({ type: 'ok', text: sqlNote });
        setPendingUniDelete(null);
        if (modalLayerTokenRef.current !== undefined) {
          dismissLayer('admin-modal', modalLayerTokenRef.current);
          modalLayerTokenRef.current = undefined;
        }
      } else {
        setFeedback({ type: 'err', text: res.error ?? 'Database constraint error.' });
      }
    } finally {
      setDeletingKey(null);
    }
  };

  const handleCopyPasscode = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedPasscodeKey(key);
      setTimeout(() => {
        setCopiedPasscodeKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  // --- Open Create / Edit Helpers ---
  const openCreateForm = () => {
    if (activeTable === 'verified_guests') return;
    setFeedback(null);
    if (activeTable === 'universities') {
      setEditingUniId(null);
      setUniName('');
      setShortCode('');
      setMalePasscode('');
      setFemalePasscode('');
      setCustomPhotoUrl('');
    } else if (activeTable === 'guests') {
      setEditingGuestId(null);
      setGuestUniId('');
      setTeamName('');
      setCoachName('');
      setContactNo('');
    } else if (activeTable === 'accommodation') {
      setEditingAccId(null);
      setAccUniId('');
      setAccGuestId('');
      setAccRole('');
      setAccGender('');
      setRestBuilding('');
      setRestRoom('');
      setNightBuilding('');
      setNightFloor('');
      setNightRoom('');
      setGateDirection('');
      setVolunteerName('');
      setVolunteerPhone('');
    } else if (activeTable === 'meals') {
      setEditingMealId(null);
      setMealType('');
      setMealTime('');
      setMealBuilding('');
      setMealVenue('');
    } else if (activeTable === 'events') {
      setEditingEventId(null);
      setEventTitle('');
      setEventType('');
      setEventTime('');
      setEventBuilding('');
      setEventRoom('');
    }
    openFormLayer();
  };

  const startEditUni = (u: University) => {
    setFeedback(null);
    setEditingUniId(u.uni_id);
    setUniName(u.uni_name);
    setShortCode(u.short_code);
    setMalePasscode(u.malePasscode ?? '');
    setFemalePasscode(u.femalePasscode ?? '');
    setCustomPhotoUrl(u.imageUrl ?? '');
    openFormLayer();
  };

  const startEditGuest = (g: GuestTeam) => {
    setFeedback(null);
    setEditingGuestId(g.guest_id);
    setGuestUniId(g.uni_id);
    setTeamName(g.team_name);
    setCoachName(g.coach_name);
    setContactNo(g.contact_no);
    openFormLayer();
  };

  const startEditAcc = (a: Accommodation) => {
    setFeedback(null);
    setEditingAccId(a.acc_id);
    setAccUniId(a.uni_id);
    setAccGuestId(a.guest_id ?? '');
    setAccRole(a.role);
    setAccGender(a.gender);
    setRestBuilding(a.rest_building);
    setRestRoom(a.rest_room);
    setNightBuilding(a.night_building);
    setNightFloor(a.night_floor);
    setNightRoom(a.night_room);
    setGateDirection(a.gate_direction);
    setVolunteerName(a.volunteer_name);
    setVolunteerPhone(a.volunteer_phone);
    openFormLayer();
  };

  const startEditMeal = (m: Meal) => {
    setFeedback(null);
    setEditingMealId(m.meal_id);
    setMealType(m.meal_type);
    setMealTime(m.meal_time);
    setMealBuilding(m.building_name);
    setMealVenue(m.room_or_venue);
    openFormLayer();
  };

  const startEditEvent = (ev: EventSchedule) => {
    setFeedback(null);
    setEditingEventId(ev.event_id);
    setEventTitle(ev.event_title);
    setEventType(ev.event_type);
    setEventTime(ev.start_time);
    setEventBuilding(ev.building_name);
    setEventRoom(ev.room_no);
    openFormLayer();
  };

  const tabs: { id: AdminTableTab; label: string; count: number }[] = [
    { id: 'universities', label: 'Universities', count: db.universities.length },
    { id: 'guests', label: 'Guests_Teams', count: db.guestsTeams.length },
    { id: 'accommodation', label: 'Accommodation', count: db.accommodations.length },
    { id: 'meals', label: 'Meals', count: db.meals.length },
    { id: 'events', label: 'Events_Schedule', count: db.eventsSchedule.length },
    { id: 'verified_guests', label: 'Verified_Guests', count: verifiedGuests.length },
  ];

  const getUniCode = (uniId: number) =>
    db.universities.find((u) => u.uni_id === uniId)?.short_code ?? `ID:${uniId}`;

  const getTeamName = (guestId: number | null) => {
    if (guestId === null) return 'All Teams (Cohort Default)';
    return db.guestsTeams.find((g) => g.guest_id === guestId)?.team_name ?? `Team #${guestId}`;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-slate-200 pb-6 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Admin Database Manager
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Manage Universities, Teams &amp; Coaches, and strictly segregated Male &amp; Female
            Student/Teacher Rest &amp; Night Stay records (university-wide or team-specific).
          </p>
        </div>
      </div>

      {/* Entity Switcher + Add Row Action */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:border dark:border-slate-800 dark:bg-slate-900">
          {tabs.map((t) => {
            const active = activeTable === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTable(t.id);
                  closeFormStateOnly();
                  setFeedback(null);
                }}
                className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <span className="font-mono">{t.label}</span> ({t.count})
              </button>
            );
          })}
        </div>

        {activeTable !== 'verified_guests' && (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{ADD_NEW_LABEL_BY_TAB[activeTable]}</span>
          </button>
        )}
      </div>

      {isLoading && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-200"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#2563EB] dark:text-blue-400" aria-hidden="true" />
          <span>Loading live records from Firebase Realtime Database...</span>
        </div>
      )}

      {dbError && !feedback && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" aria-hidden="true" />
          <span>{dbError}</span>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" aria-hidden="true" />
            )}
            <span className={feedback.type === 'err' ? 'font-medium leading-relaxed' : 'font-mono leading-relaxed'}>
              {feedback.text}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Expandable Insert / Update Form */}
      {showForm && (
        <div className="rounded-xl border border-slate-300 bg-white p-5 transition-colors sm:p-6 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {activeTable === 'universities' &&
                (editingUniId ? `UPDATE Universities (uni_id=${editingUniId})` : 'INSERT INTO Universities')}
              {activeTable === 'guests' &&
                (editingGuestId ? `UPDATE Guests_Teams (guest_id=${editingGuestId})` : 'INSERT INTO Guests_Teams')}
              {activeTable === 'accommodation' &&
                (editingAccId ? `UPDATE Accommodation (acc_id=${editingAccId})` : 'INSERT INTO Accommodation')}
              {activeTable === 'meals' &&
                (editingMealId ? `UPDATE Meals (meal_id=${editingMealId})` : 'INSERT INTO Meals')}
              {activeTable === 'events' &&
                (editingEventId ? `UPDATE Events_Schedule (event_id=${editingEventId})` : 'INSERT INTO Events_Schedule')}
            </h2>
            <button
              type="button"
              onClick={closeFormViaBack}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Universities Form */}
          {activeTable === 'universities' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (isSavingUni) return;
                const trimmedName = uniName.trim();
                const trimmedMalePass = malePasscode.trim();
                const trimmedFemalePass = femalePasscode.trim();
                const trimmedCustomPhoto = customPhotoUrl.trim();
                if (!trimmedName) {
                  setFeedback({
                    type: 'err',
                    text: 'Please enter a University Name.',
                  });
                  return;
                }
                if (!trimmedMalePass || !trimmedFemalePass) {
                  setFeedback({
                    type: 'err',
                    text: 'Both Male Passcode and Female Passcode are required.',
                  });
                  return;
                }
                if (trimmedMalePass.toLowerCase() === trimmedFemalePass.toLowerCase()) {
                  setFeedback({
                    type: 'err',
                    text: 'Male Passcode and Female Passcode cannot be identical. Please use two distinct passcodes.',
                  });
                  return;
                }
                if (trimmedCustomPhoto && !isSafeImageUrl(trimmedCustomPhoto)) {
                  setFeedback({
                    type: 'err',
                    text: 'Please enter a valid https:// (or /assets/) URL for Custom Real Photo URL.',
                  });
                  return;
                }
                setIsSavingUni(true);
                try {
                  const hasCustomPhoto = Boolean(trimmedCustomPhoto);
                  const resolvedImageUrl = hasCustomPhoto
                    ? trimmedCustomPhoto
                    : await fetchUniversityCampusImage(trimmedName);

                  if (editingUniId !== null) {
                    await handleActionResult(
                      updateUniversity({
                        uni_id: editingUniId,
                        uni_name: trimmedName,
                        short_code: shortCode,
                        malePasscode: trimmedMalePass,
                        femalePasscode: trimmedFemalePass,
                        imageUrl: resolvedImageUrl ?? '',
                        isCustomImage: hasCustomPhoto,
                      }),
                      `UPDATE Universities SET uni_name='${trimmedName}', malePasscode='${trimmedMalePass}', femalePasscode='${trimmedFemalePass}' WHERE uni_id=${editingUniId};`
                    );
                  } else {
                    await handleActionResult(
                      createUniversity({
                        uni_name: trimmedName,
                        malePasscode: trimmedMalePass,
                        femalePasscode: trimmedFemalePass,
                        ...(resolvedImageUrl ? { imageUrl: resolvedImageUrl } : {}),
                        isCustomImage: hasCustomPhoto,
                      }),
                      `INSERT INTO Universities (uni_name, malePasscode, femalePasscode) VALUES ('${trimmedName}', '${trimmedMalePass}', '${trimmedFemalePass}');`
                    );
                  }
                } finally {
                  setIsSavingUni(false);
                }
              }}
              className="mt-4 space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <label htmlFor="admin-uni-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    University Name
                  </label>
                  <input
                    id="admin-uni-name"
                    type="text"
                    required
                    disabled={isSavingUni}
                    value={uniName}
                    onChange={(e) => setUniName(e.target.value)}
                    placeholder="e.g. Khulna University of Engineering and Technology"
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800/50"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Automatically searches Wikimedia Commons for a real campus photograph and saves
                    it to Firebase in real time.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="admin-uni-custom-photo"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Custom Real Photo URL{' '}
                    <span className="font-normal text-slate-400 dark:text-slate-500">(Optional)</span>
                  </label>
                  <input
                    id="admin-uni-custom-photo"
                    type="text"
                    inputMode="url"
                    disabled={isSavingUni}
                    value={customPhotoUrl}
                    onChange={(e) => setCustomPhotoUrl(e.target.value)}
                    placeholder="https://upload.wikimedia.org/wikipedia/commons/... (leave blank to auto-fetch)"
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800/50"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Paste a direct real campus photo URL here to override automatic search.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/40">
                <div>
                  <label
                    htmlFor="admin-uni-male-passcode"
                    className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900 dark:text-indigo-300"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    <span>Male Passcode</span>
                  </label>
                  <input
                    id="admin-uni-male-passcode"
                    type="text"
                    required
                    disabled={isSavingUni}
                    value={malePasscode}
                    onChange={(e) => {
                      setMalePasscode(e.target.value);
                      if (feedback?.type === 'err') setFeedback(null);
                    }}
                    placeholder="e.g. BUET-M26"
                    className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-50 dark:border-indigo-500/40 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800/50"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Locks guest login sessions to Male Wing rooms only.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="admin-uni-female-passcode"
                    className="flex items-center gap-1.5 text-xs font-semibold text-rose-900 dark:text-rose-300"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                    <span>Female Passcode</span>
                  </label>
                  <input
                    id="admin-uni-female-passcode"
                    type="text"
                    required
                    disabled={isSavingUni}
                    value={femalePasscode}
                    onChange={(e) => {
                      setFemalePasscode(e.target.value);
                      if (feedback?.type === 'err') setFeedback(null);
                    }}
                    placeholder="e.g. BUET-F26"
                    className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-rose-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20 disabled:bg-slate-50 dark:border-rose-500/40 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800/50"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Locks guest login sessions to Female Wing rooms only.
                  </p>
                </div>

                {malePasscode.trim() &&
                  femalePasscode.trim() &&
                  malePasscode.trim().toLowerCase() === femalePasscode.trim().toLowerCase() && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 sm:col-span-2 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                      <span>
                        Male Passcode and Female Passcode must be different (case-insensitive).
                      </span>
                    </div>
                  )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isSavingUni}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isSavingUni && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  <span>
                    {isSavingUni
                      ? customPhotoUrl.trim()
                        ? editingUniId !== null
                          ? 'Saving Changes...'
                          : 'Adding University...'
                        : editingUniId !== null
                          ? 'Fetching Real Photo & Updating...'
                          : 'Fetching Real Photo & Adding...'
                      : editingUniId !== null
                        ? 'Save Changes'
                        : 'Add University'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isSavingUni}
                  onClick={closeFormViaBack}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Guests_Teams Form */}
          {activeTable === 'guests' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (effectiveGuestUniId === '') {
                  setFeedback({
                    type: 'err',
                    text: 'Please select a University before saving this team.',
                  });
                  return;
                }
                if (editingGuestId !== null) {
                  handleActionResult(
                    updateGuestTeam({
                      guest_id: editingGuestId,
                      uni_id: effectiveGuestUniId,
                      team_name: teamName,
                      coach_name: coachName,
                      contact_no: contactNo,
                    }),
                    `UPDATE Guests_Teams SET team_name='${teamName.trim()}', coach_name='${coachName.trim()}' WHERE guest_id=${editingGuestId};`
                  );
                } else {
                  handleActionResult(
                    createGuestTeam({
                      uni_id: effectiveGuestUniId,
                      team_name: teamName,
                      coach_name: coachName,
                      contact_no: contactNo,
                    }),
                    `INSERT INTO Guests_Teams (uni_id, team_name, coach_name, contact_no) VALUES (${effectiveGuestUniId}, '${teamName.trim()}', '${coachName.trim()}', '${contactNo.trim()}');`
                  );
                }
              }}
              className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  University (FK: uni_id)
                </label>
                <select
                  value={effectiveGuestUniId}
                  onChange={(e) => {
                    setGuestUniId(e.target.value === '' ? '' : Number(e.target.value));
                    if (feedback?.type === 'err') setFeedback(null);
                  }}
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">Select University</option>
                  {db.universities.map((u) => (
                    <option key={u.uni_id} value={u.uni_id}>
                      {u.short_code} — {u.uni_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Team Name
                </label>
                <input
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g. KUET_ByteForce"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Coach / Faculty Lead Name
                </label>
                <input
                  type="text"
                  required
                  value={coachName}
                  onChange={(e) => setCoachName(e.target.value)}
                  placeholder="e.g. Dr. Kamrul Hasan"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Contact No</label>
                <input
                  type="text"
                  required
                  value={contactNo}
                  onChange={(e) => setContactNo(e.target.value)}
                  placeholder="+88017..."
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {editingGuestId !== null ? 'Save Changes' : 'Insert Team'}
                </button>
                <button
                  type="button"
                  onClick={closeFormViaBack}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Accommodation Form */}
          {activeTable === 'accommodation' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (effectiveAccUniId === '') {
                  setFeedback({
                    type: 'err',
                    text: 'Please select a University before saving this accommodation record.',
                  });
                  return;
                }
                if (accRole === '') {
                  setFeedback({
                    type: 'err',
                    text: 'Please select a Role (Student or Teacher) before saving.',
                  });
                  return;
                }
                if (accGender === '') {
                  setFeedback({
                    type: 'err',
                    text: 'Please select a Wing Gender (Male or Female) before saving.',
                  });
                  return;
                }
                const payload = {
                  uni_id: effectiveAccUniId,
                  guest_id: accGuestId === '' ? null : Number(accGuestId),
                  role: accRole,
                  gender: accGender,
                  rest_building: restBuilding,
                  rest_room: restRoom,
                  night_building: nightBuilding,
                  night_floor: nightFloor,
                  night_room: nightRoom,
                  gate_direction: gateDirection,
                  volunteer_name: volunteerName,
                  volunteer_phone: volunteerPhone,
                };
                if (editingAccId !== null) {
                  handleActionResult(
                    updateAccommodation({ acc_id: editingAccId, ...payload }),
                    `UPDATE Accommodation SET rest_room='${restRoom.trim()}', night_room='${nightRoom.trim()}' WHERE acc_id=${editingAccId};`
                  );
                } else {
                  handleActionResult(
                    createAccommodation(payload),
                    `INSERT INTO Accommodation (uni_id, guest_id, role, gender, ...) VALUES (${effectiveAccUniId}, ${
                      payload.guest_id ?? 'NULL'
                    }, '${accRole}', '${accGender}', ...);`
                  );
                }
              }}
              className="mt-4 space-y-4"
            >
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                Assign separate Male and Female records for Student or Teacher cohorts in each
                university, or pick a specific team to assign a custom room override.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    University (FK: uni_id)
                  </label>
                  <select
                    value={effectiveAccUniId}
                    onChange={(e) => {
                      setAccUniId(e.target.value === '' ? '' : Number(e.target.value));
                      setAccGuestId('');
                      if (feedback?.type === 'err') setFeedback(null);
                    }}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Select University</option>
                    {db.universities.map((u) => (
                      <option key={u.uni_id} value={u.uni_id}>
                        {u.short_code} — {u.uni_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Role</label>
                  <select
                    value={accRole}
                    onChange={(e) => {
                      setAccRole(e.target.value as GuestRole | '');
                      if (feedback?.type === 'err') setFeedback(null);
                    }}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Select Role</option>
                    <option value="Student">Student</option>
                    <option value="Teacher">Teacher</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Team Scope (Optional FK)
                  </label>
                  <select
                    value={accGuestId}
                    disabled={effectiveAccUniId === ''}
                    onChange={(e) =>
                      setAccGuestId(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-800/50 dark:disabled:text-slate-500"
                  >
                    <option value="">
                      {effectiveAccUniId === ''
                        ? 'Select Team (Pick University first)'
                        : 'Select Team (Optional — All Teams in Cohort)'}
                    </option>
                    {availableTeamsForAcc.map((t) => (
                      <option key={t.guest_id} value={t.guest_id}>
                        Override: {t.team_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Wing Gender (CHECK)
                  </label>
                  <select
                    value={accGender}
                    onChange={(e) => {
                      const next = e.target.value as AccommodationGender | '';
                      setAccGender(next);
                      if (feedback?.type === 'err') setFeedback(null);
                      if (editingAccId === null) {
                        if (next === 'Female') {
                          setRestBuilding('Rose Pavilion (South Female Wing)');
                          setNightBuilding('Sufia Kamal Hall (Female)');
                        } else if (next === 'Male') {
                          setRestBuilding('Academic Annex (North Male Wing)');
                          setNightBuilding('Shaheed Abdur Rab Hall (Male)');
                        } else {
                          setRestBuilding('');
                          setNightBuilding('');
                        }
                      }
                    }}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Select Wing Gender</option>
                    <option value="Male">Male Wing</option>
                    <option value="Female">Female Wing</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Journey Rest Building
                  </label>
                  <input
                    type="text"
                    required
                    value={restBuilding}
                    onChange={(e) => setRestBuilding(e.target.value)}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Rest Room No</label>
                  <input
                    type="text"
                    required
                    value={restRoom}
                    onChange={(e) => setRestRoom(e.target.value)}
                    placeholder="e.g. M-112"
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Night Stay Building
                  </label>
                  <input
                    type="text"
                    required
                    value={nightBuilding}
                    onChange={(e) => setNightBuilding(e.target.value)}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Night Floor</label>
                  <input
                    type="text"
                    required
                    value={nightFloor}
                    onChange={(e) => setNightFloor(e.target.value)}
                    placeholder="e.g. 2nd Floor"
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Night Room No</label>
                  <input
                    type="text"
                    required
                    value={nightRoom}
                    onChange={(e) => setNightRoom(e.target.value)}
                    placeholder="e.g. 214-A"
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Volunteer Name</label>
                  <input
                    type="text"
                    required
                    value={volunteerName}
                    onChange={(e) => setVolunteerName(e.target.value)}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Volunteer Phone
                  </label>
                  <input
                    type="text"
                    required
                    value={volunteerPhone}
                    onChange={(e) => setVolunteerPhone(e.target.value)}
                    placeholder="+88017..."
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Direction from Main Gate
                </label>
                <textarea
                  rows={2}
                  required
                  value={gateDirection}
                  onChange={(e) => setGateDirection(e.target.value)}
                  placeholder="Clear walking directions from the campus Main Gate..."
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700"
                >
                  {editingAccId !== null ? 'Save Allocation' : 'Insert Accommodation'}
                </button>
                <button
                  type="button"
                  onClick={closeFormViaBack}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Meals Form */}
          {activeTable === 'meals' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (mealType === '') {
                  setFeedback({
                    type: 'err',
                    text: 'Please select a Meal Type before saving.',
                  });
                  return;
                }
                if (editingMealId !== null) {
                  handleActionResult(
                    updateMeal({
                      meal_id: editingMealId,
                      meal_type: mealType,
                      meal_time: mealTime,
                      building_name: mealBuilding,
                      room_or_venue: mealVenue,
                    }),
                    `UPDATE Meals SET meal_time='${mealTime.trim()}' WHERE meal_id=${editingMealId};`
                  );
                } else {
                  handleActionResult(
                    createMeal({
                      meal_type: mealType,
                      meal_time: mealTime,
                      building_name: mealBuilding,
                      room_or_venue: mealVenue,
                    }),
                    `INSERT INTO Meals (meal_type, meal_time, building_name, room_or_venue) VALUES ('${mealType}', ...);`
                  );
                }
              }}
              className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Meal Type (CHECK)
                </label>
                <select
                  value={mealType}
                  onChange={(e) => {
                    setMealType(e.target.value as MealType | '');
                    if (feedback?.type === 'err') setFeedback(null);
                  }}
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">Select Meal Type</option>
                  <option value="Breakfast">Breakfast</option>
                  <option value="Lunch">Lunch</option>
                  <option value="Snacks">Snacks</option>
                  <option value="Dinner">Dinner</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Meal Time</label>
                <input
                  type="text"
                  required
                  value={mealTime}
                  onChange={(e) => setMealTime(e.target.value)}
                  placeholder="01:15 PM – 02:30 PM"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Building Name</label>
                <input
                  type="text"
                  required
                  value={mealBuilding}
                  onChange={(e) => setMealBuilding(e.target.value)}
                  placeholder="Central Cafeteria Complex"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Room / Venue</label>
                <input
                  type="text"
                  required
                  value={mealVenue}
                  onChange={(e) => setMealVenue(e.target.value)}
                  placeholder="Main Dining Hall"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700"
                >
                  {editingMealId !== null ? 'Save Meal' : 'Insert Meal'}
                </button>
                <button
                  type="button"
                  onClick={closeFormViaBack}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Events Form */}
          {activeTable === 'events' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (eventType === '') {
                  setFeedback({
                    type: 'err',
                    text: 'Please select an Event Type before saving.',
                  });
                  return;
                }
                if (editingEventId !== null) {
                  handleActionResult(
                    updateEvent({
                      event_id: editingEventId,
                      event_title: eventTitle,
                      event_type: eventType,
                      start_time: eventTime,
                      building_name: eventBuilding,
                      room_no: eventRoom,
                    }),
                    `UPDATE Events_Schedule SET event_title='${eventTitle.trim()}' WHERE event_id=${editingEventId};`
                  );
                } else {
                  handleActionResult(
                    createEvent({
                      event_title: eventTitle,
                      event_type: eventType,
                      start_time: eventTime,
                      building_name: eventBuilding,
                      room_no: eventRoom,
                    }),
                    `INSERT INTO Events_Schedule (event_title, event_type, ...) VALUES ('${eventTitle.trim()}', '${eventType}', ...);`
                  );
                }
              }}
              className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Event Title</label>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="e.g. Closing Ceremony & Prize Distribution"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Event Type (CHECK)
                </label>
                <select
                  value={eventType}
                  onChange={(e) => {
                    setEventType(e.target.value as EventType | '');
                    if (feedback?.type === 'err') setFeedback(null);
                  }}
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">Select Event Type</option>
                  <option value="Reporting">Reporting</option>
                  <option value="Contest">Contest</option>
                  <option value="Ceremony">Ceremony</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Start Time</label>
                <input
                  type="text"
                  required
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  placeholder="06:00 PM – 07:45 PM"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Building Name</label>
                <input
                  type="text"
                  required
                  value={eventBuilding}
                  onChange={(e) => setEventBuilding(e.target.value)}
                  placeholder="Central Auditorium"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Room / Hall No</label>
                <input
                  type="text"
                  required
                  value={eventRoom}
                  onChange={(e) => setEventRoom(e.target.value)}
                  placeholder="Main Hall"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700"
                >
                  {editingEventId !== null ? 'Save Event' : 'Insert Event'}
                </button>
                <button
                  type="button"
                  onClick={closeFormViaBack}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Data Tables */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          {activeTable === 'universities' && (
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <th className="px-4 py-3 font-mono font-semibold">uni_id (PK)</th>
                  <th className="px-4 py-3 font-mono font-semibold">short_code</th>
                  <th className="px-4 py-3 font-mono font-semibold">uni_name &amp; campus photo</th>
                  <th className="px-4 py-3 font-semibold">
                    <div className="flex items-center gap-2">
                      <span>Passcodes (Male / Female)</span>
                      <button
                        type="button"
                        onClick={() => setShowUniPasscodes((prev) => !prev)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                        aria-label={showUniPasscodes ? 'Hide passcodes' : 'Show passcodes'}
                      >
                        {showUniPasscodes ? (
                          <>
                            <EyeOff className="h-3 w-3" aria-hidden="true" />
                            <span>Hide</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            <span>Show</span>
                          </>
                        )}
                      </button>
                    </div>
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.universities.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No universities recorded. Click &ldquo;Add New University&rdquo; to add one.
                    </td>
                  </tr>
                ) : (
                  db.universities.map((u) => {
                    const maleKey = `${u.uni_id}-male`;
                    const femaleKey = `${u.uni_id}-female`;
                    const { linkedTeams, linkedAccommodations } = getLinkedChildrenForUniversity(
                      u.uni_id
                    );
                    const hasLinkedChildren =
                      linkedTeams.length > 0 || linkedAccommodations.length > 0;
                    const lockReason = `Locked (ON DELETE RESTRICT): ${linkedTeams.length} team(s) and ${linkedAccommodations.length} accommodation record(s) are still linked.`;
                    return (
                      <tr key={u.uni_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="px-4 py-3 font-mono text-slate-500 tabular-nums dark:text-slate-400">{u.uni_id}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-teal-800 dark:text-teal-300">
                          {u.short_code}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                          <div className="flex items-center gap-3">
                            <img
                              key={u.imageUrl ?? 'artwork'}
                              src={resolveUniversityDisplayImage(
                                u.uni_name,
                                u.imageUrl,
                                u.short_code
                              )}
                              alt={`${u.uni_name} campus`}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                if (!e.currentTarget.dataset.fallbackApplied) {
                                  e.currentTarget.dataset.fallbackApplied = '1';
                                  e.currentTarget.src = generateCampusIllustrationDataUrl(
                                    u.uni_name,
                                    u.short_code
                                  );
                                }
                              }}
                              className="h-8 w-12 shrink-0 rounded-md border border-slate-200 bg-slate-100 object-cover dark:border-slate-700 dark:bg-slate-800"
                            />
                            <span>{u.uni_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {u.malePasscode ? (
                              <span className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-950/60 dark:text-indigo-200">
                                <span className="text-indigo-700 dark:text-indigo-300">M:</span>
                                <span className="font-mono">
                                  {showUniPasscodes ? u.malePasscode : '••••••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyPasscode(maleKey, u.malePasscode)}
                                  title="Copy Male Passcode"
                                  aria-label={`Copy Male Passcode for ${u.short_code}`}
                                  className="ml-0.5 rounded p-0.5 text-indigo-600 transition-colors hover:bg-indigo-100 hover:text-indigo-900 dark:text-indigo-300 dark:hover:bg-indigo-900/60 dark:hover:text-white"
                                >
                                  {copiedPasscodeKey === maleKey ? (
                                    <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                </button>
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-300">
                                M: Not set
                              </span>
                            )}

                            {u.femalePasscode ? (
                              <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/60 dark:text-rose-200">
                                <span className="text-rose-700 dark:text-rose-300">F:</span>
                                <span className="font-mono">
                                  {showUniPasscodes ? u.femalePasscode : '••••••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyPasscode(femaleKey, u.femalePasscode)}
                                  title="Copy Female Passcode"
                                  aria-label={`Copy Female Passcode for ${u.short_code}`}
                                  className="ml-0.5 rounded p-0.5 text-rose-600 transition-colors hover:bg-rose-100 hover:text-rose-900 dark:text-rose-300 dark:hover:bg-rose-900/60 dark:hover:text-white"
                                >
                                  {copiedPasscodeKey === femaleKey ? (
                                    <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                </button>
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-300">
                                F: Not set
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditUni(u)}
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                              aria-label={`Edit ${u.short_code}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingKey === `uni-${u.uni_id}`}
                              aria-disabled={hasLinkedChildren || deletingKey === `uni-${u.uni_id}`}
                              onClick={() => handleOpenUniversityDelete(u)}
                              title={hasLinkedChildren ? lockReason : `Delete ${u.short_code}`}
                              className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md transition-colors disabled:opacity-40 ${
                                hasLinkedChildren
                                  ? 'cursor-not-allowed bg-slate-100 text-slate-400 hover:bg-slate-100 dark:bg-slate-800/80 dark:text-slate-500 dark:hover:bg-slate-800/80'
                                  : 'text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50'
                              }`}
                              aria-label={
                                hasLinkedChildren
                                  ? `Delete ${u.short_code} locked (${linkedTeams.length} linked teams, ${linkedAccommodations.length} linked accommodations)`
                                  : `Delete ${u.short_code}`
                              }
                            >
                              {hasLinkedChildren ? (
                                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {activeTable === 'guests' && (
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <th className="px-4 py-3 font-mono font-semibold">guest_id (PK)</th>
                  <th className="px-4 py-3 font-mono font-semibold">uni_id (FK)</th>
                  <th className="px-4 py-3 font-mono font-semibold">team_name</th>
                  <th className="px-4 py-3 font-mono font-semibold">coach_name</th>
                  <th className="px-4 py-3 font-mono font-semibold">contact_no</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.guestsTeams.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No teams recorded. Click &ldquo;Add New Team&rdquo; to register a team.
                    </td>
                  </tr>
                ) : (
                  db.guestsTeams.map((g) => (
                    <tr key={g.guest_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                        {g.guest_id}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                        {g.uni_id} ({getUniCode(g.uni_id)})
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{g.team_name}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{g.coach_name}</td>
                      <td className="px-4 py-3 font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {g.contact_no}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditGuest(g)}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                            aria-label={`Edit ${g.team_name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingKey === `guest-${g.guest_id}`}
                            onClick={() => {
                              const overrideAccCount = db.accommodations.filter(
                                (a) =>
                                  a.guest_id !== null &&
                                  a.guest_id !== undefined &&
                                  Number(a.guest_id) === Number(g.guest_id)
                              ).length;
                              const uniDefaultAccCount = db.accommodations.filter(
                                (a) =>
                                  Number(a.uni_id) === Number(g.uni_id) &&
                                  (a.guest_id === null || a.guest_id === undefined)
                              ).length;
                              const cascadeMessage =
                                overrideAccCount > 0
                                  ? `ON DELETE CASCADE: Deleting this team will also automatically delete ${overrideAccCount} team-specific accommodation record(s) linked to it.${
                                      uniDefaultAccCount > 0
                                        ? ` ${uniDefaultAccCount} university-wide default accommodation record(s) (guest_id IS NULL) will remain preserved.`
                                        : ''
                                    }`
                                  : `ON DELETE CASCADE: Any team-specific accommodation records linked to this team will also be automatically deleted (0 currently linked).${
                                      uniDefaultAccCount > 0
                                        ? ` ${uniDefaultAccCount} university-wide default accommodation record(s) (guest_id IS NULL) will remain preserved.`
                                        : ''
                                    }`;
                              openRowDeleteModal({
                                rowKey: `guest-${g.guest_id}`,
                                recordSummary: `Team "${g.team_name}" (${getUniCode(g.uni_id)})`,
                                requiredPhrase: 'I want to delete my team',
                                extraWarning: cascadeMessage,
                                action: () => deleteGuestTeam(g.guest_id),
                                successMsg:
                                  overrideAccCount > 0
                                    ? `DELETE FROM Guests_Teams WHERE guest_id=${g.guest_id}; (ON DELETE CASCADE removed ${overrideAccCount} team-specific accommodation record(s))`
                                    : `DELETE FROM Guests_Teams WHERE guest_id=${g.guest_id};`,
                              });
                            }}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/50"
                            aria-label={`Delete ${g.team_name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTable === 'accommodation' && (
            <table className="w-full min-w-[860px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <th className="px-4 py-3 font-mono font-semibold">acc_id</th>
                  <th className="px-4 py-3 font-mono font-semibold">Cohort &amp; Scope</th>
                  <th className="px-4 py-3 font-mono font-semibold">Rest Room</th>
                  <th className="px-4 py-3 font-mono font-semibold">Night Stay</th>
                  <th className="px-4 py-3 font-mono font-semibold">Volunteer</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.accommodations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No accommodation allocations recorded. Click &ldquo;Add New Accommodation&rdquo; to assign rooms.
                    </td>
                  </tr>
                ) : (
                  db.accommodations.map((a) => (
                    <tr key={a.acc_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums dark:text-slate-400">{a.acc_id}</td>
                      <td className="px-4 py-3">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white">{getUniCode(a.uni_id)}</span>
                          <span className="text-slate-400 dark:text-slate-500"> · </span>
                          <span className="dark:text-slate-300">{a.role}</span>
                          <span className="text-slate-400 dark:text-slate-500"> · </span>
                          <span
                            className={`font-semibold ${
                              a.gender === 'Male' ? 'text-indigo-700 dark:text-indigo-300' : 'text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {a.gender} Wing
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {getTeamName(a.guest_id ?? null)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{a.rest_building}</div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{a.rest_room}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{a.night_building}</div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {a.night_floor} · {a.night_room}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{a.volunteer_name}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          {a.volunteer_phone}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditAcc(a)}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                            aria-label={`Edit accommodation ${a.acc_id}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingKey === `acc-${a.acc_id}`}
                            onClick={() =>
                              openRowDeleteModal({
                                rowKey: `acc-${a.acc_id}`,
                                recordSummary: `${getUniCode(a.uni_id)} · ${a.role} · ${a.gender} Wing (${a.rest_room} / ${a.night_room})`,
                                requiredPhrase: 'I want to delete my accommodation',
                                action: () => deleteAccommodation(a.acc_id),
                                successMsg: `DELETE FROM Accommodation WHERE acc_id=${a.acc_id};`,
                              })
                            }
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/50"
                            aria-label={`Delete accommodation ${a.acc_id}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTable === 'meals' && (
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <th className="px-4 py-3 font-mono font-semibold">meal_id</th>
                  <th className="px-4 py-3 font-mono font-semibold">meal_type</th>
                  <th className="px-4 py-3 font-mono font-semibold">meal_time</th>
                  <th className="px-4 py-3 font-mono font-semibold">building_name · room_or_venue</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.meals.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No meal timings recorded. Click &ldquo;Add New Meal&rdquo; to schedule meals.
                    </td>
                  </tr>
                ) : (
                  db.meals.map((m) => (
                    <tr key={m.meal_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums dark:text-slate-400">{m.meal_id}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{m.meal_type}</td>
                      <td className="px-4 py-3 font-mono text-teal-800 tabular-nums dark:text-teal-300">{m.meal_time}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {m.building_name} · {m.room_or_venue}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditMeal(m)}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                            aria-label={`Edit ${m.meal_type}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingKey === `meal-${m.meal_id}`}
                            onClick={() =>
                              openRowDeleteModal({
                                rowKey: `meal-${m.meal_id}`,
                                recordSummary: `${m.meal_type} (${m.meal_time}) · ${m.building_name}`,
                                requiredPhrase: 'I want to delete my meal',
                                action: () => deleteMeal(m.meal_id),
                                successMsg: `DELETE FROM Meals WHERE meal_id=${m.meal_id};`,
                              })
                            }
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/50"
                            aria-label={`Delete ${m.meal_type}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTable === 'events' && (
            <table className="w-full min-w-[660px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <th className="px-4 py-3 font-mono font-semibold">event_id</th>
                  <th className="px-4 py-3 font-mono font-semibold">event_type</th>
                  <th className="px-4 py-3 font-mono font-semibold">event_title</th>
                  <th className="px-4 py-3 font-mono font-semibold">start_time</th>
                  <th className="px-4 py-3 font-mono font-semibold">location</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.eventsSchedule.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No events scheduled. Click &ldquo;Add New Event&rdquo; to create an event.
                    </td>
                  </tr>
                ) : (
                  db.eventsSchedule.map((ev) => (
                    <tr key={ev.event_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                        {ev.event_id}
                      </td>
                      <td className="px-4 py-3 font-semibold text-teal-800 dark:text-teal-300">{ev.event_type}</td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{ev.event_title}</td>
                      <td className="px-4 py-3 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                        {ev.start_time}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {ev.building_name} · {ev.room_no}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditEvent(ev)}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                            aria-label={`Edit ${ev.event_title}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingKey === `event-${ev.event_id}`}
                            onClick={() =>
                              openRowDeleteModal({
                                rowKey: `event-${ev.event_id}`,
                                recordSummary: `${ev.event_title} (${ev.event_type} · ${ev.start_time})`,
                                requiredPhrase: 'I want to delete my event',
                                action: () => deleteEvent(ev.event_id),
                                successMsg: `DELETE FROM Events_Schedule WHERE event_id=${ev.event_id};`,
                              })
                            }
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/50"
                            aria-label={`Delete ${ev.event_title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTable === 'verified_guests' && (
            <div>
              {/* Search / Filter Bar */}
              <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-800/40">
                <div className="relative w-full sm:max-w-sm">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={verifiedGuestQuery}
                    onChange={(e) => setVerifiedGuestQuery(e.target.value)}
                    placeholder="Filter by guest name, email, or university..."
                    aria-label="Filter verified guests"
                    className="block min-h-[38px] w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-9 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  {verifiedGuestQuery && (
                    <button
                      type="button"
                      onClick={() => setVerifiedGuestQuery('')}
                      aria-label="Clear verified guest filter"
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                  Showing {filteredVerifiedGuests.length} of {verifiedGuests.length} verified guest
                  {verifiedGuests.length === 1 ? '' : 's'}
                </p>
              </div>

              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                    <th className="px-4 py-3 font-semibold">Guest Name</th>
                    <th className="px-4 py-3 font-semibold">Personal Email</th>
                    <th className="px-4 py-3 font-semibold">University</th>
                    <th className="px-4 py-3 font-semibold">Gender</th>
                    <th className="px-4 py-3 font-semibold">Verified / Login Time</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredVerifiedGuests.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        {verifiedGuests.length === 0
                          ? 'No verified guest logins recorded yet.'
                          : 'No verified guests match your filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredVerifiedGuests.map(({ rtdbKey, record }) => {
                      const matchedUni = db.universities.find((u) => u.uni_id === record.uni_id);
                      const displayShortCode =
                        record.short_code || matchedUni?.short_code || `ID:${record.uni_id}`;
                      const displayUniName =
                        record.uni_name || matchedUni?.uni_name || 'Unknown University';
                      const timestamp = record.lastVerifiedAt || record.lockedAt;

                      return (
                        <tr
                          key={rtdbKey}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                        >
                          <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                            {record.name?.trim() || '—'}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                            {record.email}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center rounded-md bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
                                {displayShortCode}
                              </span>
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {displayUniName}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {record.gender ? (
                              <span
                                className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                  record.gender === 'Male'
                                    ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                                    : 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                }`}
                              >
                                {record.gender}
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                OTP Verified
                              </span>
                            )}
                          </td>
                          <td
                            title={timestamp || undefined}
                            className="px-4 py-3 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300"
                          >
                            {formatVerifiedDateTime(timestamp)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {deleteVerifiedGuest && (
                              <button
                                type="button"
                                disabled={deletingKey === `verified-${rtdbKey}`}
                                onClick={() =>
                                  openRowDeleteModal({
                                    rowKey: `verified-${rtdbKey}`,
                                    recordSummary: `${record.name ? `${record.name} · ` : ''}${record.email} (${displayShortCode})`,
                                    requiredPhrase: 'I want to unlock this guest',
                                    extraWarning:
                                      'Resetting this locked email will delete the record from verified_guests so the guest can re-register and choose a university/gender again.',
                                    action: () => deleteVerifiedGuest(rtdbKey, record.email),
                                    successMsg: `Unlocked and reset verified guest record for ${record.email}.`,
                                  })
                                }
                                title="Unlock / reset this guest's locked email"
                                aria-label={`Unlock and delete verified guest ${record.email}`}
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-40 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                              >
                                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Unlock</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* University Deletion Restricted Warning Modal (ON DELETE RESTRICT) */}
      <UniversityDeleteRestrictedModal
        university={restrictedUniDelete?.uni ?? null}
        linkedTeamsCount={restrictedUniDelete?.teamCount ?? 0}
        linkedAccommodationsCount={restrictedUniDelete?.accCount ?? 0}
        onClose={() => {
          if (!requestStepBack('admin-modal')) {
            setRestrictedUniDelete(null);
          }
        }}
      />

      {/* University Delete Confirmation Modal (only when 0 linked teams and 0 linked accommodations) */}
      <TypedDeleteConfirmModal
        isOpen={pendingUniDelete !== null && restrictedUniDelete === null}
        title="Are you sure you want to delete this?"
        requiredPhrase="I want to delete my university"
        isDeleting={
          pendingUniDelete !== null && deletingKey === `uni-${pendingUniDelete.uni.uni_id}`
        }
        onCancel={() => {
          if (deletingKey) return;
          if (!requestStepBack('admin-modal')) {
            setPendingUniDelete(null);
          }
        }}
        onConfirm={handleConfirmUniversityDelete}
        description={
          pendingUniDelete && (
            <>
              Deleting{' '}
              <strong className="text-slate-900 dark:text-white">
                {pendingUniDelete.uni.uni_name} ({pendingUniDelete.uni.short_code})
              </strong>{' '}
              will permanently remove this unlinked university record from Firebase Realtime Database
              (0 linked teams, 0 linked accommodations).
            </>
          )
        }
      />

      {/* Row Delete Confirmation Modal (Guests_Teams, Accommodation, Meals, Events_Schedule) */}
      <TypedDeleteConfirmModal
        isOpen={pendingRowDelete !== null}
        title="Are you sure you want to delete this?"
        requiredPhrase={pendingRowDelete?.requiredPhrase ?? ''}
        isDeleting={
          pendingRowDelete !== null && deletingKey === pendingRowDelete.rowKey
        }
        onCancel={() => {
          if (deletingKey) return;
          if (!requestStepBack('admin-modal')) {
            setPendingRowDelete(null);
          }
        }}
        onConfirm={handleConfirmRowDelete}
        description={
          pendingRowDelete && (
            <>
              Selected record:{' '}
              <strong className="text-slate-900 dark:text-white">{pendingRowDelete.recordSummary}</strong>.
              {pendingRowDelete.extraWarning ? (
                <span className="mt-1 block text-rose-700 dark:text-rose-400">{pendingRowDelete.extraWarning}</span>
              ) : (
                ' This action cannot be undone.'
              )}
            </>
          )
        }
      />

      {feedback?.type === 'err' && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed right-4 bottom-4 left-4 z-50 mx-auto flex max-w-md items-start justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-950 shadow-lg sm:left-auto dark:border-rose-500/40 dark:bg-rose-950 dark:text-rose-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" aria-hidden="true" />
            <span className="leading-relaxed">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss error alert"
            className="rounded p-1 text-rose-700 transition-colors hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/60"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};
