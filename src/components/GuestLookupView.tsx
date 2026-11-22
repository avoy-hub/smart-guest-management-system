import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BedDouble,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Compass,
  Copy,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Utensils,
} from 'lucide-react';
import {
  AccommodationGender,
  DatabaseState,
  GuestLookupResult,
  GuestRole,
} from '../db/types';

interface GuestLookupViewProps {
  db: DatabaseState;
  isOrganizerUnlocked: boolean;
  lookupGuestDashboard: (
    guestId: number,
    role: GuestRole,
    gender: AccommodationGender
  ) => GuestLookupResult | null;
  onNavigateToAdmin: () => void;
}

const CAMPUS_IMAGE_URL = '/assets/aistudio/WhatsApp_Image_2026-11-21_at_2.10.16_AM_ad644043.jpeg';

export const GuestLookupView: React.FC<GuestLookupViewProps> = ({
  db,
  isOrganizerUnlocked,
  lookupGuestDashboard,
  onNavigateToAdmin,
}) => {
  const [selectedUniId, setSelectedUniId] = useState<number | ''>('');
  const [selectedGuestId, setSelectedGuestId] = useState<number | ''>('');
  const [selectedRole, setSelectedRole] = useState<GuestRole>('Student');
  const [selectedGender, setSelectedGender] = useState<AccommodationGender>('Male');
  const [activeResult, setActiveResult] = useState<GuestLookupResult | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [showSqlInspector, setShowSqlInspector] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  // Reset selectedUniId if the chosen university was removed in Admin Panel
  useEffect(() => {
    if (selectedUniId !== '' && !db.universities.some((u) => u.uni_id === selectedUniId)) {
      setSelectedUniId('');
      setSelectedGuestId('');
      setActiveResult(null);
    }
  }, [db.universities, selectedUniId]);

  // All teams belonging to the selected University (plain clean team names)
  const matchingTeams = useMemo(() => {
    if (selectedUniId === '') return [];
    return db.guestsTeams.filter((g) => g.uni_id === selectedUniId);
  }, [db.guestsTeams, selectedUniId]);

  // Reset selectedGuestId only if it no longer exists under the chosen university
  useEffect(() => {
    if (selectedGuestId !== '' && !matchingTeams.some((m) => m.guest_id === selectedGuestId)) {
      setSelectedGuestId('');
      setActiveResult(null);
    }
  }, [matchingTeams, selectedGuestId]);

  // Refresh active dashboard automatically if underlying DB state updates
  useEffect(() => {
    if (activeResult) {
      const refreshed = lookupGuestDashboard(
        activeResult.guest.guest_id,
        activeResult.selectedRole,
        activeResult.selectedGender
      );
      setActiveResult(refreshed);
    }
  }, [
    db,
    activeResult?.guest.guest_id,
    activeResult?.selectedRole,
    activeResult?.selectedGender,
    lookupGuestDashboard,
  ]);

  const handleUniversityChange = (rawVal: string) => {
    const nextUniId = rawVal === '' ? '' : Number(rawVal);
    setSelectedUniId(nextUniId);
    setSelectedGuestId('');
    setActiveResult(null);
    if (lookupError) setLookupError('');
  };

  const handleTeamChange = (rawVal: string) => {
    const nextGuestId = rawVal === '' ? '' : Number(rawVal);
    setSelectedGuestId(nextGuestId);
    if (nextGuestId === '') {
      setActiveResult(null);
    }
    if (lookupError) setLookupError('');
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedUniId === '') {
      setLookupError('Please select your University first.');
      setActiveResult(null);
      return;
    }
    if (typeof selectedGuestId !== 'number') {
      setLookupError('Please select your Team before viewing your room and schedule.');
      setActiveResult(null);
      return;
    }
    setLookupError('');
    const res = lookupGuestDashboard(selectedGuestId, selectedRole, selectedGender);
    setActiveResult(res);
  };

  const handleSwitchRole = (nextRole: GuestRole) => {
    setSelectedRole(nextRole);
    if (activeResult) {
      const res = lookupGuestDashboard(
        activeResult.guest.guest_id,
        nextRole,
        activeResult.selectedGender
      );
      setActiveResult(res);
    }
  };

  const handleSwitchGender = (nextGender: AccommodationGender) => {
    setSelectedGender(nextGender);
    if (activeResult) {
      const res = lookupGuestDashboard(
        activeResult.guest.guest_id,
        activeResult.selectedRole,
        nextGender
      );
      setActiveResult(res);
    }
  };

  const handleCopySql = async () => {
    if (!activeResult) return;
    try {
      await navigator.clipboard.writeText(activeResult.executedSql);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 1800);
    } catch {
      // Ignore clipboard rejection
    }
  };

  return (
    <div className="space-y-8">
      {/* Hero Banner with BAUST Campus Background & High-Contrast Overlay */}
      <div className="relative overflow-hidden rounded-2xl bg-slate-900 p-6 text-white shadow-sm sm:p-8">
        <img
          src={CAMPUS_IMAGE_URL}
          alt="BAUST campus academic building"
          className="absolute inset-0 h-full w-full object-cover object-[50%_28%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-900/50 to-slate-950/35"
        />
        <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-slate-950/45 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
              Welcome to Our Campus
            </p>
            <h1 className="font-display mt-3 text-2xl font-bold tracking-tight text-white drop-shadow-xs sm:text-4xl">
              Find Your Stay &amp; Event Guide
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-100 drop-shadow-xs sm:text-base">
              Choose your university, team, and gender to check your room details, campus
              directions, and today&apos;s schedule.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-white tabular-nums shrink-0">
            <span className="rounded-lg border border-white/25 bg-slate-950/45 px-3 py-1.5 backdrop-blur-xs">
              {db.universities.length} Universities
            </span>
            <span className="rounded-lg border border-white/25 bg-slate-950/45 px-3 py-1.5 backdrop-blur-xs">
              {db.guestsTeams.length} Teams
            </span>
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Left Column: Guest Selection Card */}
        <section
          aria-label="Your Details"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-4"
        >
          <h2 className="font-display text-lg font-bold text-slate-900">
            Your Details
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Select your info below
          </p>

          <form onSubmit={handleLookupSubmit} className="mt-5 space-y-4">
            {/* 1. University Select */}
            <div>
              <label
                htmlFor="lookup-uni"
                className="block text-xs font-semibold text-slate-700"
              >
                University
              </label>
              <select
                id="lookup-uni"
                value={selectedUniId}
                onChange={(e) => handleUniversityChange(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="">Select University</option>
                {db.universities.map((u) => (
                  <option key={u.uni_id} value={u.uni_id}>
                    {u.short_code} — {u.uni_name}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Team Name Select (Plain Clean Team Names) */}
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="lookup-team"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Team Name
                </label>
                <span className="text-xs text-slate-500 tabular-nums">
                  {selectedUniId === '' ? 'Pick university' : `${matchingTeams.length} teams`}
                </span>
              </div>
              <select
                id="lookup-team"
                value={selectedGuestId}
                onChange={(e) => handleTeamChange(e.target.value)}
                disabled={selectedUniId === '' || matchingTeams.length === 0}
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="">
                  {selectedUniId !== '' && matchingTeams.length === 0
                    ? 'No team listed for this university'
                    : 'Select Team'}
                </option>
                {matchingTeams.map((team) => (
                  <option key={team.guest_id} value={team.guest_id}>
                    {team.team_name}
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Role Segmented Control (Student vs Teacher / Coach) */}
            <div>
              <span className="block text-xs font-semibold text-slate-700">Role</span>
              <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                {(['Student', 'Teacher'] as GuestRole[]).map((role) => {
                  const active = selectedRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => handleSwitchRole(role)}
                      className={`min-h-[40px] rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#2563EB] text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {role === 'Teacher' ? 'Teacher / Coach' : 'Student'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Gender Toggle */}
            <div>
              <span className="block text-xs font-semibold text-slate-700">Gender</span>
              <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                {(['Male', 'Female'] as AccommodationGender[]).map((gender) => {
                  const active = selectedGender === gender;
                  return (
                    <button
                      key={gender}
                      type="button"
                      onClick={() => handleSwitchGender(gender)}
                      className={`min-h-[40px] rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? gender === 'Male'
                            ? 'bg-[#2563EB] text-white shadow-xs'
                            : 'bg-rose-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {gender}
                    </button>
                  );
                })}
              </div>
            </div>

            {lookupError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                <span>{lookupError}</span>
              </div>
            )}

            <button
              type="submit"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap"
            >
              <span>View My Room &amp; Schedule</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>

        {/* Right Column: Campus Welcome Banner OR Live Guest Dashboard */}
        <section aria-label="Guest Dashboard" className="lg:col-span-8">
          {!activeResult ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="relative h-64 w-full bg-slate-900 sm:h-80">
                {!imageFailed ? (
                  <img
                    src={CAMPUS_IMAGE_URL}
                    alt="BAUST university campus building and landscaped garden"
                    referrerPolicy="no-referrer"
                    onError={() => setImageFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-900 to-teal-800">
                    <Building2 className="h-14 w-14 text-blue-200" aria-hidden="true" />
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/45 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
                  <h2 className="font-display max-w-xl text-xl font-bold text-white drop-shadow-xs sm:text-2xl">
                    Pick your team to view your room and event timings.
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="p-5">
                  <div className="flex items-center gap-2 text-xs font-bold text-indigo-700">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>Separate Male &amp; Female Wings</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    Fresh-up lounges and overnight halls are arranged in dedicated Male and Female
                    buildings for every guest.
                  </p>
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-700">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-[#2563EB]">
                      <UserCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>Student &amp; Faculty Rooms</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    Students stay in campus residential halls while teachers and coaches are hosted
                    in the Faculty Guest House.
                  </p>
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-700">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-[#D97706]">
                      <Utensils className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>Meals &amp; Event Venues</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    All meals, contest labs, and auditorium ceremonies take place at shared central
                    campus venues.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Guest Identity Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
                      <span className="rounded-md bg-blue-100 px-2 py-0.5 font-bold text-[#2563EB]">
                        {activeResult.university.short_code}
                      </span>
                      <span>{activeResult.university.uni_name}</span>
                    </div>
                    <h2 className="font-display mt-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                      {activeResult.guest.team_name}
                    </h2>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                      <span className="rounded-md bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                        {activeResult.selectedRole === 'Teacher' ? 'Teacher / Coach' : 'Student'}
                      </span>
                      <span
                        className={`rounded-md px-2.5 py-1 font-semibold ${
                          activeResult.selectedGender === 'Male'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {activeResult.selectedGender} Wing
                      </span>
                      <span className="rounded-md bg-teal-50 px-2.5 py-1 font-medium text-teal-800">
                        Coach: {activeResult.guest.coach_name}
                      </span>
                      <span className="font-mono text-slate-600">
                        {activeResult.guest.contact_no}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveResult(null)}
                    className="min-h-[40px] self-start rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Change Team
                  </button>
                </div>
              </div>

              {/* Accommodation Section: Soft Indigo / Blue Tinted Cards */}
              {activeResult.accommodation ? (
                <div className="space-y-4">
                  {/* Header + Role & Gender Switchers */}
                  <div className="flex flex-col gap-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <div className="flex items-center gap-3">
                      <span
                        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          activeResult.selectedGender === 'Male'
                            ? 'bg-indigo-100 text-indigo-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          {activeResult.selectedGender}{' '}
                          {activeResult.selectedRole === 'Teacher' ? 'Teacher / Coach' : 'Student'}{' '}
                          Rooms
                        </h3>
                        <p className="text-xs text-slate-600">
                          {activeResult.university.short_code} · {activeResult.selectedRole} ·{' '}
                          {activeResult.selectedGender} Wing
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                      <div
                        role="group"
                        aria-label="Switch Role"
                        className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
                      >
                        {(['Student', 'Teacher'] as GuestRole[]).map((r) => {
                          const active = activeResult.selectedRole === r;
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => handleSwitchRole(r)}
                              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-[#2563EB] text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {r === 'Teacher' ? 'Teacher' : 'Student'}
                            </button>
                          );
                        })}
                      </div>

                      <div
                        role="group"
                        aria-label="Switch Gender Room"
                        className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
                      >
                        {(['Male', 'Female'] as AccommodationGender[]).map((g) => {
                          const active = activeResult.selectedGender === g;
                          return (
                            <button
                              key={g}
                              type="button"
                              onClick={() => handleSwitchGender(g)}
                              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                                active
                                  ? g === 'Male'
                                    ? 'bg-[#2563EB] text-white shadow-xs'
                                    : 'bg-rose-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {g} Room
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Two Soft Indigo/Blue Tinted Room Cards */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {/* Journey Fresh-Up Card */}
                    <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 sm:p-6">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                          <Sparkles className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="text-xs font-bold text-indigo-900">
                          Journey Fresh-Up &amp; Rest
                        </span>
                      </div>
                      <p className="mt-3 text-base font-bold text-slate-900">
                        {activeResult.accommodation.rest_building}
                      </p>
                      <div className="mt-4 flex items-center justify-between border-t border-indigo-200/80 pt-3">
                        <span className="text-xs font-medium text-indigo-900/80">
                          Room Number
                        </span>
                        <span className="rounded-md bg-white px-2.5 py-1 font-mono text-sm font-bold text-indigo-700 shadow-2xs tabular-nums">
                          {activeResult.accommodation.rest_room}
                        </span>
                      </div>
                    </div>

                    {/* Night Stay Card */}
                    <div className="rounded-2xl border border-blue-200 bg-blue-50/75 p-5 sm:p-6">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white">
                          <BedDouble className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="text-xs font-bold text-blue-950">
                          Overnight Stay Room
                        </span>
                      </div>
                      <p className="mt-3 text-base font-bold text-slate-900">
                        {activeResult.accommodation.night_building}
                      </p>
                      <div className="mt-4 flex items-center justify-between border-t border-blue-200/80 pt-3">
                        <span className="text-xs font-medium text-blue-950/80">
                          Floor:{' '}
                          <strong className="font-semibold text-slate-900">
                            {activeResult.accommodation.night_floor}
                          </strong>
                        </span>
                        <span className="rounded-md bg-white px-2.5 py-1 font-mono text-sm font-bold text-[#2563EB] shadow-2xs tabular-nums">
                          {activeResult.accommodation.night_room}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Campus Gate Directions + Volunteer Direct Call Card */}
                  <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 md:grid-cols-12 md:items-center">
                    <div className="md:col-span-7">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-teal-100 text-teal-700">
                          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span>Walking Directions from Main Gate</span>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        {activeResult.accommodation.gate_direction}
                      </p>
                    </div>

                    <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 md:col-span-5 md:border-l md:border-t-0 md:pl-5 md:pt-0">
                      <div>
                        <p className="text-xs text-slate-500">Your Hall Volunteer</p>
                        <p className="text-sm font-bold text-slate-900">
                          {activeResult.accommodation.volunteer_name}
                        </p>
                      </div>
                      <a
                        href={`tel:${activeResult.accommodation.volunteer_phone}`}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap"
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Call Volunteer</span>
                        <span className="font-mono tabular-nums text-blue-100">
                          {activeResult.accommodation.volunteer_phone}
                        </span>
                      </a>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 sm:p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="font-display text-sm font-bold text-amber-950">
                        No {activeResult.selectedGender} {activeResult.selectedRole} Room Listed Yet
                      </h3>
                      <p className="mt-1 text-xs text-amber-900">
                        {isOrganizerUnlocked
                          ? `No Accommodation row found for (${activeResult.university.short_code}, ${activeResult.selectedRole}, ${activeResult.selectedGender}).`
                          : `We haven't posted the ${activeResult.selectedGender} ${activeResult.selectedRole.toLowerCase()} room for this team yet. Please check with the Guest Desk at the Main Gate.`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-start">
                      <div className="flex items-center gap-1 rounded-lg bg-amber-100 p-1">
                        {(['Student', 'Teacher'] as GuestRole[]).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => handleSwitchRole(r)}
                            className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold ${
                              activeResult.selectedRole === r
                                ? 'bg-amber-900 text-white'
                                : 'text-amber-900 hover:bg-amber-200/70'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1 rounded-lg bg-amber-100 p-1">
                        {(['Male', 'Female'] as AccommodationGender[]).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => handleSwitchGender(g)}
                            className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold ${
                              activeResult.selectedGender === g
                                ? 'bg-amber-900 text-white'
                                : 'text-amber-900 hover:bg-amber-200/70'
                            }`}
                          >
                            {g} Room
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {isOrganizerUnlocked && (
                    <button
                      type="button"
                      onClick={onNavigateToAdmin}
                      className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <span>Assign Room in Admin Panel</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              {/* Meal Schedule (Amber/Orange Accents) + Event Timeline (Emerald/Teal Accents) */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {/* Meals Card */}
                <div className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-xs">
                  <div className="flex items-center justify-between border-b border-amber-200/80 bg-amber-50/70 px-5 py-4">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#D97706] text-white">
                        <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        Meal Schedule
                      </h3>
                    </div>
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                      Shared Dining
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {activeResult.meals.map((meal) => (
                      <div
                        key={meal.meal_id}
                        className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-900">{meal.meal_type}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
                            <MapPin className="h-3 w-3 shrink-0 text-[#D97706]" aria-hidden="true" />
                            <span>
                              {meal.building_name} · {meal.room_or_venue}
                            </span>
                          </p>
                        </div>
                        <span className="rounded-md bg-amber-50 px-2 py-1 font-mono text-xs font-semibold text-[#D97706] tabular-nums whitespace-nowrap self-start sm:self-auto">
                          {meal.meal_time}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Events & Ceremony Card */}
                <div className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-xs">
                  <div className="flex items-center justify-between border-b border-emerald-200/80 bg-emerald-50/70 px-5 py-4">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#059669] text-white">
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        Event &amp; Ceremony Timeline
                      </h3>
                    </div>
                    <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                      All Guests
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {activeResult.events.map((ev) => (
                      <div key={ev.event_id} className="px-5 py-3.5">
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                          <span className="inline-block w-fit rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#059669]">
                            {ev.event_type}
                          </span>
                          <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums whitespace-nowrap">
                            {ev.start_time}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-bold text-slate-900">
                          {ev.event_title}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
                          <Building2 className="h-3 w-3 shrink-0 text-[#059669]" aria-hidden="true" />
                          <span>
                            {ev.building_name} · {ev.room_no}
                          </span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Collapsible Viva SQL Query Inspector (Visible in Organizer / Viva Mode) */}
              {isOrganizerUnlocked && (
                <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <button
                    type="button"
                    onClick={() => setShowSqlInspector((prev) => !prev)}
                    className="flex min-h-[44px] w-full items-center justify-between px-5 py-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2">
                      <Code2 className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                      <span>View PostgreSQL Query Used</span>
                    </span>
                    {showSqlInspector ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    )}
                  </button>
                  {showSqlInspector && (
                    <div className="border-t border-slate-200 bg-slate-950 p-4 sm:p-5 rounded-b-2xl">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-mono text-[11px] text-slate-400">
                          PostgreSQL JOIN Query
                        </span>
                        <button
                          type="button"
                          onClick={handleCopySql}
                          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
                        >
                          {copiedSql ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copy SQL</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-slate-100">
                        <code>{activeResult.executedSql}</code>
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
