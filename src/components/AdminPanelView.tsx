import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AdminTableTab } from './AdminTopNav';
import { TypedDeleteConfirmModal } from './TypedDeleteConfirmModal';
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
  isLoading?: boolean;
  dbError?: string | null;
  activeTable?: AdminTableTab;
  onSelectTable?: (tab: AdminTableTab) => void;
  showClearAllModal?: boolean;
  onOpenClearAllModal?: () => void;
  onCloseClearAllModal?: () => void;
  onClearAllData: () => Promise<DbActionResult>;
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
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  db,
  isLoading = false,
  dbError = null,
  activeTable: controlledTable,
  onSelectTable,
  showClearAllModal: controlledClearAllModal,
  onOpenClearAllModal,
  onCloseClearAllModal,
  onClearAllData,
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
  const [internalClearAllModal, setInternalClearAllModal] = useState(false);
  const showClearAllModal = controlledClearAllModal ?? internalClearAllModal;
  const openClearAllModal = () => {
    if (onOpenClearAllModal) {
      onOpenClearAllModal();
    } else {
      setInternalClearAllModal(true);
    }
  };
  const closeClearAllModal = () => {
    if (onCloseClearAllModal) {
      onCloseClearAllModal();
    } else {
      setInternalClearAllModal(false);
    }
  };
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [pendingUniDelete, setPendingUniDelete] = useState<{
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

  const closeForm = () => {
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
  };

  useEffect(() => {
    closeForm();
    setFeedback(null);
  }, [activeTable]);

  const handleActionResult = async (
    resPromise: Promise<DbActionResult<unknown>> | DbActionResult<unknown>,
    successMsg: string
  ) => {
    const res = await resPromise;
    if (res.ok) {
      setFeedback({ type: 'ok', text: successMsg });
      closeForm();
    } else {
      setFeedback({ type: 'err', text: res.error ?? 'Database constraint error.' });
    }
  };

  const handleConfirmRowDelete = async () => {
    if (!pendingRowDelete || deletingKey) return;
    const { rowKey, action, successMsg } = pendingRowDelete;
    setDeletingKey(rowKey);
    try {
      await handleActionResult(action(), successMsg);
      setPendingRowDelete(null);
    } finally {
      setDeletingKey(null);
    }
  };

  const handleOpenUniversityDelete = (uni: University) => {
    const linkedTeams = db.guestsTeams.filter((g) => g.uni_id === uni.uni_id);
    const linkedTeamIds = new Set(linkedTeams.map((g) => g.guest_id));
    const linkedAcc = db.accommodations.filter(
      (a) => a.uni_id === uni.uni_id || (a.guest_id !== null && linkedTeamIds.has(a.guest_id))
    );
    setPendingUniDelete({
      uni,
      teamCount: linkedTeams.length,
      accCount: linkedAcc.length,
    });
  };

  const handleConfirmUniversityDelete = async () => {
    if (!pendingUniDelete || deletingKey) return;
    const { uni, teamCount, accCount } = pendingUniDelete;
    setDeletingKey(`uni-${uni.uni_id}`);
    try {
      const sqlNote =
        teamCount > 0 || accCount > 0
          ? `DELETE FROM Universities WHERE uni_id=${uni.uni_id} CASCADE (${teamCount} team(s), ${accCount} accommodation(s) removed);`
          : `DELETE FROM Universities WHERE uni_id=${uni.uni_id};`;
      await handleActionResult(deleteUniversity(uni.uni_id, true), sqlNote);
      setPendingUniDelete(null);
    } finally {
      setDeletingKey(null);
    }
  };

  const handleConfirmClearAll = async () => {
    if (isClearingAll) return;
    setIsClearingAll(true);
    try {
      const res = await onClearAllData();
      closeClearAllModal();
      if (res.ok) {
        closeForm();
        setFeedback({
          type: 'ok',
          text: 'All event data cleared across Universities, Guests_Teams, Accommodation, Meals, and Events_Schedule.',
        });
      } else {
        setFeedback({
          type: 'err',
          text: res.error ?? 'Failed to clear event data from Firebase.',
        });
      }
    } finally {
      setIsClearingAll(false);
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
    setShowForm(true);
  };

  const startEditUni = (u: University) => {
    setFeedback(null);
    setEditingUniId(u.uni_id);
    setUniName(u.uni_name);
    setShortCode(u.short_code);
    setMalePasscode(u.malePasscode ?? '');
    setFemalePasscode(u.femalePasscode ?? '');
    setCustomPhotoUrl(u.imageUrl ?? '');
    setShowForm(true);
  };

  const startEditGuest = (g: GuestTeam) => {
    setFeedback(null);
    setEditingGuestId(g.guest_id);
    setGuestUniId(g.uni_id);
    setTeamName(g.team_name);
    setCoachName(g.coach_name);
    setContactNo(g.contact_no);
    setShowForm(true);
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
    setShowForm(true);
  };

  const startEditMeal = (m: Meal) => {
    setFeedback(null);
    setEditingMealId(m.meal_id);
    setMealType(m.meal_type);
    setMealTime(m.meal_time);
    setMealBuilding(m.building_name);
    setMealVenue(m.room_or_venue);
    setShowForm(true);
  };

  const startEditEvent = (ev: EventSchedule) => {
    setFeedback(null);
    setEditingEventId(ev.event_id);
    setEventTitle(ev.event_title);
    setEventType(ev.event_type);
    setEventTime(ev.start_time);
    setEventBuilding(ev.building_name);
    setEventRoom(ev.room_no);
    setShowForm(true);
  };

  const tabs: { id: AdminTableTab; label: string; count: number }[] = [
    { id: 'universities', label: 'Universities', count: db.universities.length },
    { id: 'guests', label: 'Guests_Teams', count: db.guestsTeams.length },
    { id: 'accommodation', label: 'Accommodation', count: db.accommodations.length },
    { id: 'meals', label: 'Meals', count: db.meals.length },
    { id: 'events', label: 'Events_Schedule', count: db.eventsSchedule.length },
  ];

  const getUniCode = (uniId: number) =>
    db.universities.find((u) => u.uni_id === uniId)?.short_code ?? `ID:${uniId}`;

  const getTeamName = (guestId: number | null) => {
    if (guestId === null) return 'All Teams (Cohort Default)';
    return db.guestsTeams.find((g) => g.guest_id === guestId)?.team_name ?? `Team #${guestId}`;
  };

  return (
    <div className="space-y-6">
      {/* Header & Top Controls */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Admin Database Manager
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage Universities, Teams &amp; Coaches, and strictly segregated Male &amp; Female
            Student/Teacher Rest &amp; Night Stay records (university-wide or team-specific).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openClearAllModal}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear All Event Data</span>
          </button>
        </div>
      </div>

      {/* Entity Switcher + Add Row Action */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {tabs.map((t) => {
            const active = activeTable === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTable(t.id);
                  closeForm();
                  setFeedback(null);
                }}
                className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="font-mono">{t.label}</span> ({t.count})
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add New Record</span>
        </button>
      </div>

      {isLoading && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#2563EB]" aria-hidden="true" />
          <span>Loading live records from Firebase Realtime Database...</span>
        </div>
      )}

      {dbError && !feedback && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
          <span>{dbError}</span>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
            )}
            <span className="font-mono leading-relaxed">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="rounded p-1 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Expandable Insert / Update Form */}
      {showForm && (
        <div className="rounded-xl border border-slate-300 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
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
              onClick={closeForm}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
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
                  <label htmlFor="admin-uni-name" className="block text-xs font-medium text-slate-700">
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
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-50"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Automatically searches Wikimedia Commons for a real campus photograph and saves
                    it to Firebase in real time.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="admin-uni-custom-photo"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Custom Real Photo URL{' '}
                    <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="admin-uni-custom-photo"
                    type="text"
                    inputMode="url"
                    disabled={isSavingUni}
                    value={customPhotoUrl}
                    onChange={(e) => setCustomPhotoUrl(e.target.value)}
                    placeholder="https://upload.wikimedia.org/wikipedia/commons/... (leave blank to auto-fetch)"
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-50"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Paste a direct real campus photo URL here to override automatic search.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="admin-uni-male-passcode"
                    className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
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
                    className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-50"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Locks guest login sessions to Male Wing rooms only.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="admin-uni-female-passcode"
                    className="flex items-center gap-1.5 text-xs font-semibold text-rose-900"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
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
                    className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-rose-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20 disabled:bg-slate-50"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Locks guest login sessions to Female Wing rooms only.
                  </p>
                </div>

                {malePasscode.trim() &&
                  femalePasscode.trim() &&
                  malePasscode.trim().toLowerCase() === femalePasscode.trim().toLowerCase() && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 sm:col-span-2"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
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
                  onClick={closeForm}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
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
                <label className="block text-xs font-medium text-slate-700">
                  University (FK: uni_id)
                </label>
                <select
                  value={effectiveGuestUniId}
                  onChange={(e) => {
                    setGuestUniId(e.target.value === '' ? '' : Number(e.target.value));
                    if (feedback?.type === 'err') setFeedback(null);
                  }}
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                <label className="block text-xs font-medium text-slate-700">
                  Team Name
                </label>
                <input
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g. KUET_ByteForce"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Coach / Faculty Lead Name
                </label>
                <input
                  type="text"
                  required
                  value={coachName}
                  onChange={(e) => setCoachName(e.target.value)}
                  placeholder="e.g. Dr. Kamrul Hasan"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Contact No</label>
                <input
                  type="text"
                  required
                  value={contactNo}
                  onChange={(e) => setContactNo(e.target.value)}
                  placeholder="+88017..."
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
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
                  onClick={closeForm}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Assign separate Male and Female records for Student or Teacher cohorts in each
                university, or pick a specific team to assign a custom room override.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    University (FK: uni_id)
                  </label>
                  <select
                    value={effectiveAccUniId}
                    onChange={(e) => {
                      setAccUniId(e.target.value === '' ? '' : Number(e.target.value));
                      setAccGuestId('');
                      if (feedback?.type === 'err') setFeedback(null);
                    }}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                  <label className="block text-xs font-medium text-slate-700">Role</label>
                  <select
                    value={accRole}
                    onChange={(e) => {
                      setAccRole(e.target.value as GuestRole | '');
                      if (feedback?.type === 'err') setFeedback(null);
                    }}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select Role</option>
                    <option value="Student">Student</option>
                    <option value="Teacher">Teacher</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Team Scope (Optional FK)
                  </label>
                  <select
                    value={accGuestId}
                    disabled={effectiveAccUniId === ''}
                    onChange={(e) =>
                      setAccGuestId(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400"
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
                  <label className="block text-xs font-medium text-slate-700">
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
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select Wing Gender</option>
                    <option value="Male">Male Wing</option>
                    <option value="Female">Female Wing</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Journey Rest Building
                  </label>
                  <input
                    type="text"
                    required
                    value={restBuilding}
                    onChange={(e) => setRestBuilding(e.target.value)}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Rest Room No</label>
                  <input
                    type="text"
                    required
                    value={restRoom}
                    onChange={(e) => setRestRoom(e.target.value)}
                    placeholder="e.g. M-112"
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Night Stay Building
                  </label>
                  <input
                    type="text"
                    required
                    value={nightBuilding}
                    onChange={(e) => setNightBuilding(e.target.value)}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Night Floor</label>
                  <input
                    type="text"
                    required
                    value={nightFloor}
                    onChange={(e) => setNightFloor(e.target.value)}
                    placeholder="e.g. 2nd Floor"
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Night Room No</label>
                  <input
                    type="text"
                    required
                    value={nightRoom}
                    onChange={(e) => setNightRoom(e.target.value)}
                    placeholder="e.g. 214-A"
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Volunteer Name</label>
                  <input
                    type="text"
                    required
                    value={volunteerName}
                    onChange={(e) => setVolunteerName(e.target.value)}
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Volunteer Phone
                  </label>
                  <input
                    type="text"
                    required
                    value={volunteerPhone}
                    onChange={(e) => setVolunteerPhone(e.target.value)}
                    placeholder="+88017..."
                    className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Direction from Main Gate
                </label>
                <textarea
                  rows={2}
                  required
                  value={gateDirection}
                  onChange={(e) => setGateDirection(e.target.value)}
                  placeholder="Clear walking directions from the campus Main Gate..."
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  {editingAccId !== null ? 'Save Allocation' : 'Insert Accommodation'}
                </button>
                <button
                  type="button"
                  onClick={closeForm}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
                <label className="block text-xs font-medium text-slate-700">
                  Meal Type (CHECK)
                </label>
                <select
                  value={mealType}
                  onChange={(e) => {
                    setMealType(e.target.value as MealType | '');
                    if (feedback?.type === 'err') setFeedback(null);
                  }}
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select Meal Type</option>
                  <option value="Breakfast">Breakfast</option>
                  <option value="Lunch">Lunch</option>
                  <option value="Snacks">Snacks</option>
                  <option value="Dinner">Dinner</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Meal Time</label>
                <input
                  type="text"
                  required
                  value={mealTime}
                  onChange={(e) => setMealTime(e.target.value)}
                  placeholder="01:15 PM – 02:30 PM"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Building Name</label>
                <input
                  type="text"
                  required
                  value={mealBuilding}
                  onChange={(e) => setMealBuilding(e.target.value)}
                  placeholder="Central Cafeteria Complex"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Room / Venue</label>
                <input
                  type="text"
                  required
                  value={mealVenue}
                  onChange={(e) => setMealVenue(e.target.value)}
                  placeholder="Main Dining Hall"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  {editingMealId !== null ? 'Save Meal' : 'Insert Meal'}
                </button>
                <button
                  type="button"
                  onClick={closeForm}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
                <label className="block text-xs font-medium text-slate-700">Event Title</label>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="e.g. Closing Ceremony & Prize Distribution"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Event Type (CHECK)
                </label>
                <select
                  value={eventType}
                  onChange={(e) => {
                    setEventType(e.target.value as EventType | '');
                    if (feedback?.type === 'err') setFeedback(null);
                  }}
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select Event Type</option>
                  <option value="Reporting">Reporting</option>
                  <option value="Contest">Contest</option>
                  <option value="Ceremony">Ceremony</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Start Time</label>
                <input
                  type="text"
                  required
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  placeholder="06:00 PM – 07:45 PM"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Building Name</label>
                <input
                  type="text"
                  required
                  value={eventBuilding}
                  onChange={(e) => setEventBuilding(e.target.value)}
                  placeholder="Central Auditorium"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Room / Hall No</label>
                <input
                  type="text"
                  required
                  value={eventRoom}
                  onChange={(e) => setEventRoom(e.target.value)}
                  placeholder="Main Hall"
                  className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  {editingEventId !== null ? 'Save Event' : 'Insert Event'}
                </button>
                <button
                  type="button"
                  onClick={closeForm}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Data Tables */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          {activeTable === 'universities' && (
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-mono font-semibold">uni_id (PK)</th>
                  <th className="px-4 py-3 font-mono font-semibold">short_code</th>
                  <th className="px-4 py-3 font-mono font-semibold">uni_name &amp; campus photo</th>
                  <th className="px-4 py-3 font-semibold">
                    <div className="flex items-center gap-2">
                      <span>Passcodes (Male / Female)</span>
                      <button
                        type="button"
                        onClick={() => setShowUniPasscodes((prev) => !prev)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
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
              <tbody className="divide-y divide-slate-100">
                {db.universities.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                      No universities recorded. Click &ldquo;Add New Record&rdquo; to add one.
                    </td>
                  </tr>
                ) : (
                  db.universities.map((u) => {
                    const maleKey = `${u.uni_id}-male`;
                    const femaleKey = `${u.uni_id}-female`;
                    return (
                      <tr key={u.uni_id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{u.uni_id}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-teal-800">
                          {u.short_code}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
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
                              className="h-8 w-12 shrink-0 rounded-md border border-slate-200 object-cover bg-slate-100"
                            />
                            <span>{u.uni_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {u.malePasscode ? (
                              <span className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-900">
                                <span className="text-indigo-700">M:</span>
                                <span className="font-mono">
                                  {showUniPasscodes ? u.malePasscode : '••••••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyPasscode(maleKey, u.malePasscode)}
                                  title="Copy Male Passcode"
                                  aria-label={`Copy Male Passcode for ${u.short_code}`}
                                  className="ml-0.5 rounded p-0.5 text-indigo-600 transition-colors hover:bg-indigo-100 hover:text-indigo-900"
                                >
                                  {copiedPasscodeKey === maleKey ? (
                                    <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                </button>
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">
                                M: Not set
                              </span>
                            )}

                            {u.femalePasscode ? (
                              <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-900">
                                <span className="text-rose-700">F:</span>
                                <span className="font-mono">
                                  {showUniPasscodes ? u.femalePasscode : '••••••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyPasscode(femaleKey, u.femalePasscode)}
                                  title="Copy Female Passcode"
                                  aria-label={`Copy Female Passcode for ${u.short_code}`}
                                  className="ml-0.5 rounded p-0.5 text-rose-600 transition-colors hover:bg-rose-100 hover:text-rose-900"
                                >
                                  {copiedPasscodeKey === femaleKey ? (
                                    <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                </button>
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">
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
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              aria-label={`Edit ${u.short_code}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingKey === `uni-${u.uni_id}`}
                              onClick={() => handleOpenUniversityDelete(u)}
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                              aria-label={`Delete ${u.short_code}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-mono font-semibold">guest_id (PK)</th>
                  <th className="px-4 py-3 font-mono font-semibold">uni_id (FK)</th>
                  <th className="px-4 py-3 font-mono font-semibold">team_name</th>
                  <th className="px-4 py-3 font-mono font-semibold">coach_name</th>
                  <th className="px-4 py-3 font-mono font-semibold">contact_no</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.guestsTeams.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                      No teams recorded. Click &ldquo;Add New Record&rdquo; to register a team.
                    </td>
                  </tr>
                ) : (
                  db.guestsTeams.map((g) => (
                    <tr key={g.guest_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">
                        {g.guest_id}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {g.uni_id} ({getUniCode(g.uni_id)})
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{g.team_name}</td>
                      <td className="px-4 py-3 text-slate-700">{g.coach_name}</td>
                      <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">
                        {g.contact_no}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditGuest(g)}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
                            aria-label={`Edit ${g.team_name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingKey === `guest-${g.guest_id}`}
                            onClick={() => {
                              const overrideAccCount = db.accommodations.filter(
                                (a) => a.guest_id === g.guest_id
                              ).length;
                              setPendingRowDelete({
                                rowKey: `guest-${g.guest_id}`,
                                recordSummary: `Team "${g.team_name}" (${getUniCode(g.uni_id)})`,
                                requiredPhrase: 'I want to delete my team',
                                extraWarning:
                                  overrideAccCount > 0
                                    ? `This will also remove ${overrideAccCount} team-specific accommodation override record(s).`
                                    : undefined,
                                action: () => deleteGuestTeam(g.guest_id),
                                successMsg: `DELETE FROM Guests_Teams WHERE guest_id=${g.guest_id};`,
                              });
                            }}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-40"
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
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-mono font-semibold">acc_id</th>
                  <th className="px-4 py-3 font-mono font-semibold">Cohort &amp; Scope</th>
                  <th className="px-4 py-3 font-mono font-semibold">Rest Room</th>
                  <th className="px-4 py-3 font-mono font-semibold">Night Stay</th>
                  <th className="px-4 py-3 font-mono font-semibold">Volunteer</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.accommodations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                      No accommodation allocations recorded. Click &ldquo;Add New Record&rdquo; to assign rooms.
                    </td>
                  </tr>
                ) : (
                  db.accommodations.map((a) => (
                    <tr key={a.acc_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{a.acc_id}</td>
                      <td className="px-4 py-3">
                        <div>
                          <span className="font-semibold text-slate-900">{getUniCode(a.uni_id)}</span>
                          <span className="text-slate-400"> · </span>
                          <span>{a.role}</span>
                          <span className="text-slate-400"> · </span>
                          <span
                            className={`font-semibold ${
                              a.gender === 'Male' ? 'text-indigo-700' : 'text-rose-700'
                            }`}
                          >
                            {a.gender} Wing
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {getTeamName(a.guest_id ?? null)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{a.rest_building}</div>
                        <div className="font-mono text-[11px] text-slate-500">{a.rest_room}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{a.night_building}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {a.night_floor} · {a.night_room}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{a.volunteer_name}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {a.volunteer_phone}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditAcc(a)}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
                            aria-label={`Edit accommodation ${a.acc_id}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingKey === `acc-${a.acc_id}`}
                            onClick={() =>
                              setPendingRowDelete({
                                rowKey: `acc-${a.acc_id}`,
                                recordSummary: `${getUniCode(a.uni_id)} · ${a.role} · ${a.gender} Wing (${a.rest_room} / ${a.night_room})`,
                                requiredPhrase: 'I want to delete my accommodation',
                                action: () => deleteAccommodation(a.acc_id),
                                successMsg: `DELETE FROM Accommodation WHERE acc_id=${a.acc_id};`,
                              })
                            }
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-40"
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
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-mono font-semibold">meal_id</th>
                  <th className="px-4 py-3 font-mono font-semibold">meal_type</th>
                  <th className="px-4 py-3 font-mono font-semibold">meal_time</th>
                  <th className="px-4 py-3 font-mono font-semibold">building_name · room_or_venue</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.meals.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                      No meal timings recorded. Click &ldquo;Add New Record&rdquo; to schedule meals.
                    </td>
                  </tr>
                ) : (
                  db.meals.map((m) => (
                    <tr key={m.meal_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{m.meal_id}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{m.meal_type}</td>
                      <td className="px-4 py-3 font-mono text-teal-800 tabular-nums">{m.meal_time}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {m.building_name} · {m.room_or_venue}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditMeal(m)}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
                            aria-label={`Edit ${m.meal_type}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingKey === `meal-${m.meal_id}`}
                            onClick={() =>
                              setPendingRowDelete({
                                rowKey: `meal-${m.meal_id}`,
                                recordSummary: `${m.meal_type} (${m.meal_time}) · ${m.building_name}`,
                                requiredPhrase: 'I want to delete my meal',
                                action: () => deleteMeal(m.meal_id),
                                successMsg: `DELETE FROM Meals WHERE meal_id=${m.meal_id};`,
                              })
                            }
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-40"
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
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-mono font-semibold">event_id</th>
                  <th className="px-4 py-3 font-mono font-semibold">event_type</th>
                  <th className="px-4 py-3 font-mono font-semibold">event_title</th>
                  <th className="px-4 py-3 font-mono font-semibold">start_time</th>
                  <th className="px-4 py-3 font-mono font-semibold">location</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.eventsSchedule.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                      No events scheduled. Click &ldquo;Add New Record&rdquo; to create an event.
                    </td>
                  </tr>
                ) : (
                  db.eventsSchedule.map((ev) => (
                    <tr key={ev.event_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">
                        {ev.event_id}
                      </td>
                      <td className="px-4 py-3 font-semibold text-teal-800">{ev.event_type}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{ev.event_title}</td>
                      <td className="px-4 py-3 font-mono text-slate-700 tabular-nums">
                        {ev.start_time}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {ev.building_name} · {ev.room_no}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditEvent(ev)}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
                            aria-label={`Edit ${ev.event_title}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingKey === `event-${ev.event_id}`}
                            onClick={() =>
                              setPendingRowDelete({
                                rowKey: `event-${ev.event_id}`,
                                recordSummary: `${ev.event_title} (${ev.event_type} · ${ev.start_time})`,
                                requiredPhrase: 'I want to delete my event',
                                action: () => deleteEvent(ev.event_id),
                                successMsg: `DELETE FROM Events_Schedule WHERE event_id=${ev.event_id};`,
                              })
                            }
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-40"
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
        </div>
      </div>

      {/* University Delete Confirmation Modal */}
      <TypedDeleteConfirmModal
        isOpen={pendingUniDelete !== null}
        title="Are you sure you want to delete this?"
        requiredPhrase="I want to delete my university"
        isDeleting={
          pendingUniDelete !== null && deletingKey === `uni-${pendingUniDelete.uni.uni_id}`
        }
        onCancel={() => !deletingKey && setPendingUniDelete(null)}
        onConfirm={handleConfirmUniversityDelete}
        description={
          pendingUniDelete &&
          (pendingUniDelete.teamCount > 0 || pendingUniDelete.accCount > 0 ? (
            <>
              <strong className="text-slate-900">
                {pendingUniDelete.uni.uni_name} ({pendingUniDelete.uni.short_code})
              </strong>{' '}
              currently has{' '}
              <strong className="text-rose-700">
                {pendingUniDelete.teamCount} linked team(s)
              </strong>{' '}
              and{' '}
              <strong className="text-rose-700">
                {pendingUniDelete.accCount} accommodation record(s)
              </strong>
              . Deleting this university will also delete all related teams, accommodation, meals,
              and events associated with that university from Firebase Realtime Database.
            </>
          ) : (
            <>
              Deleting{' '}
              <strong className="text-slate-900">
                {pendingUniDelete.uni.uni_name} ({pendingUniDelete.uni.short_code})
              </strong>{' '}
              will also delete all related teams, accommodation, meals, and events associated with
              that university from Firebase Realtime Database.
            </>
          ))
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
        onCancel={() => !deletingKey && setPendingRowDelete(null)}
        onConfirm={handleConfirmRowDelete}
        description={
          pendingRowDelete && (
            <>
              Selected record:{' '}
              <strong className="text-slate-900">{pendingRowDelete.recordSummary}</strong>.
              {pendingRowDelete.extraWarning ? (
                <span className="mt-1 block text-rose-700">{pendingRowDelete.extraWarning}</span>
              ) : (
                ' This action cannot be undone.'
              )}
            </>
          )
        }
      />

      {/* Clear All Event Data Confirmation Modal */}
      <TypedDeleteConfirmModal
        isOpen={showClearAllModal}
        title="Are you sure you want to delete all event data?"
        requiredPhrase="I want to delete my universities, teams, accommodation, meals, and events"
        isDeleting={isClearingAll}
        onCancel={() => !isClearingAll && closeClearAllModal()}
        onConfirm={handleConfirmClearAll}
        description={
          <>
            This will remove all records from{' '}
            <span className="font-mono font-semibold text-slate-800">Universities</span>,{' '}
            <span className="font-mono font-semibold text-slate-800">Guests_Teams</span>,{' '}
            <span className="font-mono font-semibold text-slate-800">Accommodation</span>,{' '}
            <span className="font-mono font-semibold text-slate-800">Meals</span>, and{' '}
            <span className="font-mono font-semibold text-slate-800">Events_Schedule</span> in
            Firebase Realtime Database so you can start a new event cleanly.
          </>
        }
      />
    </div>
  );
};
