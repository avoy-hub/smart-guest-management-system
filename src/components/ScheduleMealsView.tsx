import React, { useMemo, useState } from 'react';
import { Building2, CalendarClock, MapPin, Utensils } from 'lucide-react';
import { DatabaseState, EventType, MealType } from '../db/types';

interface ScheduleMealsViewProps {
  db: DatabaseState;
}

const MEAL_ORDER: Record<MealType, number> = {
  Breakfast: 1,
  Lunch: 2,
  Snacks: 3,
  Dinner: 4,
};

export const ScheduleMealsView: React.FC<ScheduleMealsViewProps> = ({ db }) => {
  const [eventFilter, setEventFilter] = useState<'All' | EventType>('All');

  const sortedMeals = useMemo(() => {
    return [...db.meals].sort(
      (a, b) => (MEAL_ORDER[a.meal_type] ?? 9) - (MEAL_ORDER[b.meal_type] ?? 9)
    );
  }, [db.meals]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'All') return db.eventsSchedule;
    return db.eventsSchedule.filter((e) => e.event_type === eventFilter);
  }, [db.eventsSchedule, eventFilter]);

  return (
    <div className="space-y-8">
      {/* Solid Blue Header Banner */}
      <div className="rounded-2xl bg-[#2563EB] p-6 text-white shadow-sm dark:bg-blue-700 sm:p-8">
        <div>
          <p className="inline-flex items-center rounded-md border border-white/25 bg-white/15 px-2.5 py-1 text-xs font-semibold text-white">
            Campus Schedule &amp; Venues
          </p>
          <h1 className="font-display mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Today&apos;s Meals &amp; Event Schedule
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-blue-50">
            Everyone shares the same central dining halls and event venues throughout the day.
          </p>
        </div>
      </div>

      {/* Common Meals & Event Schedule Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Common Meals (Warm Amber / Orange Accent) */}
        <section
          aria-label="Meal Schedule"
          className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-xs dark:border-amber-500/30 dark:bg-slate-900 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-amber-200/80 bg-amber-50/75 px-5 py-4 dark:border-amber-500/25 dark:bg-amber-950/35">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#D97706] text-white">
                <Utensils className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Daily Meal Schedule
              </h2>
            </div>
            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 tabular-nums dark:bg-amber-900/50 dark:text-amber-200">
              {sortedMeals.length} meals
            </span>
          </div>

          {sortedMeals.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No meal timings have been added yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedMeals.map((meal) => (
                <div key={meal.meal_id} className="px-5 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {meal.meal_type}
                    </h3>
                    <span className="rounded-md bg-amber-50 px-2 py-1 font-mono text-xs font-semibold text-[#D97706] tabular-nums dark:bg-amber-950/60 dark:text-amber-300">
                      {meal.meal_time}
                    </span>
                  </div>
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <MapPin
                      className="h-3.5 w-3.5 shrink-0 text-[#D97706] dark:text-amber-400"
                      aria-hidden="true"
                    />
                    <span>
                      {meal.building_name} — {meal.room_or_venue}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Common Events Timeline (Fresh Emerald / Teal Accent) */}
        <section
          aria-label="Events and Ceremony Timeline"
          className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-xs dark:border-emerald-500/30 dark:bg-slate-900 lg:col-span-7"
        >
          <div className="flex flex-col gap-3 border-b border-emerald-200/80 bg-emerald-50/70 px-5 py-4 dark:border-emerald-500/25 dark:bg-emerald-950/35 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#059669] text-white">
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Event &amp; Ceremony Timeline
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-emerald-200/70 bg-white/80 p-1 dark:border-emerald-500/30 dark:bg-slate-900/80">
              {(['All', 'Reporting', 'Contest', 'Ceremony'] as const).map((type) => {
                const active = eventFilter === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setEventFilter(type)}
                    className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#059669] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No events match that filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredEvents.map((ev) => (
                <div
                  key={ev.event_id}
                  className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-300">
                        {ev.event_type}
                      </span>
                      <span className="font-mono font-medium text-emerald-900 tabular-nums dark:text-emerald-300">
                        {ev.start_time}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                      {ev.event_title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 sm:text-right">
                    <Building2
                      className="h-3.5 w-3.5 shrink-0 text-[#059669] dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>
                      {ev.building_name} · {ev.room_no}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
