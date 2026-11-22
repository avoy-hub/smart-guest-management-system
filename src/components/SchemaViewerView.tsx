import React, { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  GitBranch,
  KeyRound,
  Link2,
  Play,
  Table2,
} from 'lucide-react';
import {
  SAMPLE_INSERT_SQL,
  SAMPLE_JOIN_QUERIES,
  SCHEMA_DDL_SQL,
  VivaQuerySpec,
} from '../db/schemaSqlText';
import { DatabaseState } from '../db/types';

interface SchemaViewerViewProps {
  db: DatabaseState;
  onDownloadSchema: () => void;
}

interface TableSchemaCard {
  name: string;
  roleLabel: string;
  columns: {
    name: string;
    type: string;
    constraint?: string;
    keyType?: 'PK' | 'FK';
  }[];
  notes: string;
}

const ER_TABLES: TableSchemaCard[] = [
  {
    name: 'Universities',
    roleLabel: 'Parent Entity (1:N)',
    columns: [
      { name: 'uni_id', type: 'SERIAL', constraint: 'PRIMARY KEY', keyType: 'PK' },
      { name: 'uni_name', type: 'VARCHAR(150)', constraint: 'NOT NULL UNIQUE' },
      { name: 'short_code', type: 'VARCHAR(20)', constraint: 'NOT NULL UNIQUE' },
    ],
    notes: 'Referenced by Guests_Teams(uni_id) and Accommodation(uni_id) with ON DELETE RESTRICT.',
  },
  {
    name: 'Guests_Teams',
    roleLabel: 'Child Entity (FK -> Universities)',
    columns: [
      { name: 'guest_id', type: 'SERIAL', constraint: 'PRIMARY KEY', keyType: 'PK' },
      { name: 'uni_id', type: 'INTEGER', constraint: 'FK -> Universities(uni_id)', keyType: 'FK' },
      { name: 'team_name', type: 'VARCHAR(120)', constraint: 'NOT NULL' },
      { name: 'coach_name', type: 'VARCHAR(120)', constraint: 'NOT NULL' },
      { name: 'contact_no', type: 'VARCHAR(30)', constraint: 'NOT NULL' },
    ],
    notes:
      'One row per participating team with its coach_name and contact_no; UNIQUE (uni_id, team_name).',
  },
  {
    name: 'Accommodation',
    roleLabel: 'Segregated Wing Entity (FK -> Universities & Optional Team)',
    columns: [
      { name: 'acc_id', type: 'SERIAL', constraint: 'PRIMARY KEY', keyType: 'PK' },
      { name: 'uni_id', type: 'INTEGER', constraint: 'FK -> Universities(uni_id)', keyType: 'FK' },
      { name: 'guest_id', type: 'INTEGER', constraint: 'NULL FK -> Guests_Teams', keyType: 'FK' },
      { name: 'role', type: 'VARCHAR(20)', constraint: "CHECK (role IN ('Student','Teacher'))" },
      { name: 'gender', type: 'VARCHAR(10)', constraint: "CHECK (gender IN ('Male','Female'))" },
      { name: 'rest_building', type: 'VARCHAR(120)', constraint: 'NOT NULL' },
      { name: 'rest_room', type: 'VARCHAR(40)', constraint: 'NOT NULL' },
      { name: 'night_building', type: 'VARCHAR(120)', constraint: 'NOT NULL' },
      { name: 'night_floor', type: 'VARCHAR(40)', constraint: 'NOT NULL' },
      { name: 'night_room', type: 'VARCHAR(40)', constraint: 'NOT NULL' },
      { name: 'gate_direction', type: 'TEXT', constraint: 'NOT NULL' },
      { name: 'volunteer_name', type: 'VARCHAR(100)', constraint: 'NOT NULL' },
      { name: 'volunteer_phone', type: 'VARCHAR(30)', constraint: 'NOT NULL' },
    ],
    notes:
      'Partial unique indexes enforce separate Male/Female rooms per (uni_id, role, gender) or per (guest_id, role, gender) override.',
  },
  {
    name: 'Meals',
    roleLabel: 'Common Campus Entity',
    columns: [
      { name: 'meal_id', type: 'SERIAL', constraint: 'PRIMARY KEY', keyType: 'PK' },
      {
        name: 'meal_type',
        type: 'VARCHAR(20)',
        constraint: "CHECK (meal_type IN ('Breakfast','Lunch','Snacks','Dinner'))",
      },
      { name: 'meal_time', type: 'VARCHAR(60)', constraint: 'NOT NULL' },
      { name: 'building_name', type: 'VARCHAR(120)', constraint: 'NOT NULL' },
      { name: 'room_or_venue', type: 'VARCHAR(120)', constraint: 'NOT NULL' },
    ],
    notes: 'Shared dining schedule across all universities, roles, and genders.',
  },
  {
    name: 'Events_Schedule',
    roleLabel: 'Common Campus Entity',
    columns: [
      { name: 'event_id', type: 'SERIAL', constraint: 'PRIMARY KEY', keyType: 'PK' },
      { name: 'event_title', type: 'VARCHAR(160)', constraint: 'NOT NULL' },
      {
        name: 'event_type',
        type: 'VARCHAR(20)',
        constraint: "CHECK (event_type IN ('Reporting','Contest','Ceremony'))",
      },
      { name: 'start_time', type: 'VARCHAR(60)', constraint: 'NOT NULL' },
      { name: 'building_name', type: 'VARCHAR(120)', constraint: 'NOT NULL' },
      { name: 'room_no', type: 'VARCHAR(80)', constraint: 'NOT NULL' },
    ],
    notes: 'Unified Reporting, Contest, and Ceremony schedule.',
  },
];

interface LiveQueryOutput {
  columns: string[];
  rows: (string | number)[][];
}

function executeLiveVivaQuery(
  queryId: VivaQuerySpec['id'],
  db: DatabaseState
): LiveQueryOutput {
  const roles: ('Student' | 'Teacher')[] = ['Student', 'Teacher'];
  const wings: ('Male' | 'Female')[] = ['Male', 'Female'];

  if (queryId === 'guest_join') {
    const rows: { sortKey: string; vals: string[] }[] = [];

    db.guestsTeams.forEach((gt) => {
      const u = db.universities.find((uni) => uni.uni_id === gt.uni_id);
      if (!u) return;

      roles.forEach((role) => {
        wings.forEach((wing) => {
          const a =
            db.accommodations.find(
              (acc) =>
                acc.guest_id === gt.guest_id && acc.role === role && acc.gender === wing
            ) ??
            db.accommodations.find(
              (acc) =>
                (acc.guest_id === null || acc.guest_id === undefined) &&
                acc.uni_id === gt.uni_id &&
                acc.role === role &&
                acc.gender === wing
            );
          if (!a) return;
          rows.push({
            sortKey: `${u.short_code}-${gt.team_name}-${a.role}-${a.gender}`,
            vals: [
              u.short_code,
              gt.team_name,
              gt.coach_name,
              a.role,
              a.gender,
              a.rest_building,
              a.rest_room,
              a.night_building,
              a.night_room,
              a.volunteer_name,
            ],
          });
        });
      });
    });

    rows.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

    return {
      columns: [
        'short_code',
        'team_name',
        'coach_name',
        'role',
        'gender',
        'rest_building',
        'rest_room',
        'night_building',
        'night_room',
        'volunteer_name',
      ],
      rows: rows.map((r) => r.vals),
    };
  }

  if (queryId === 'building_audit') {
    const map = new Map<
      string,
      {
        gender: string;
        role: string;
        rest_building: string;
        night_building: string;
        teamIds: Set<number>;
        unis: Set<string>;
      }
    >();

    db.accommodations.forEach((a) => {
      const u = db.universities.find((uni) => uni.uni_id === a.uni_id);
      const key = `${a.gender}|${a.role}|${a.rest_building}|${a.night_building}`;
      if (!map.has(key)) {
        map.set(key, {
          gender: a.gender,
          role: a.role,
          rest_building: a.rest_building,
          night_building: a.night_building,
          teamIds: new Set<number>(),
          unis: new Set<string>(),
        });
      }
      const bucket = map.get(key)!;
      if (u) bucket.unis.add(u.short_code);
      db.guestsTeams
        .filter((gt) => gt.uni_id === a.uni_id)
        .forEach((gt) => bucket.teamIds.add(gt.guest_id));
    });

    const rows = Array.from(map.values())
      .sort((a, b) => `${a.gender}${a.role}`.localeCompare(`${b.gender}${b.role}`))
      .map((item) => [
        item.gender,
        item.role,
        item.rest_building,
        item.night_building,
        item.teamIds.size,
        Array.from(item.unis).sort().join(', '),
      ]);

    return {
      columns: [
        'wing',
        'role',
        'rest_building',
        'night_building',
        'supported_teams',
        'universities',
      ],
      rows,
    };
  }

  if (queryId === 'uni_summary') {
    const rows = db.universities.map((u) => {
      const teams = db.guestsTeams.filter((g) => g.uni_id === u.uni_id);
      const distinctCoaches = new Set(teams.map((t) => t.coach_name.trim().toLowerCase()));
      return [u.short_code, u.uni_name, teams.length, distinctCoaches.size];
    });
    return {
      columns: ['short_code', 'uni_name', 'total_teams', 'total_coaches'],
      rows,
    };
  }

  // missing_acc: check every (team x Student/Teacher x Male/Female)
  const missingRows: (string | number)[][] = [];
  db.guestsTeams.forEach((gt) => {
    const u = db.universities.find((uni) => uni.uni_id === gt.uni_id);
    roles.forEach((role) => {
      wings.forEach((wing) => {
        const hasAcc = db.accommodations.some(
          (a) =>
            a.uni_id === gt.uni_id &&
            a.role === role &&
            a.gender === wing &&
            (a.guest_id === gt.guest_id || a.guest_id === null || a.guest_id === undefined)
        );
        if (!hasAcc) {
          missingRows.push([
            u?.short_code ?? `UNI-${gt.uni_id}`,
            gt.team_name,
            role,
            wing,
          ]);
        }
      });
    });
  });

  return {
    columns: ['short_code', 'team_name', 'role', 'gender'],
    rows: missingRows,
  };
}

export const SchemaViewerView: React.FC<SchemaViewerViewProps> = ({
  db,
  onDownloadSchema,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeQueryResult, setActiveQueryResult] = useState<{
    id: VivaQuerySpec['id'];
    output: LiveQueryOutput;
  } | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-[#2563EB]">
            DBMS Course Project &amp; SQL Reference
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            PostgreSQL Schema, Relationships &amp; SQL Queries
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Complete relational architecture with <span className="font-mono">SERIAL</span> primary
            keys, <span className="font-mono">FOREIGN KEY</span> constraints,{' '}
            <span className="font-mono">CHECK</span> domain validation, and live-executable{' '}
            <span className="font-mono">JOIN</span> queries.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadSchema}
          className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download Complete schema.sql</span>
        </button>
      </div>

      {/* Section 1: Relational Entity & PK/FK Relationship Cards */}
      <section aria-label="Entity Relationship Overview" className="space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              01. Relational Entities &amp; PK/FK Mapping
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            5 Normalized Tables (3NF) · Live Row Counts Shown
          </span>
        </div>

        {/* Relationship Summary Strip */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
          <div className="flex items-start gap-2.5">
            <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Universities (1) → Guests_Teams (N)
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                Guests_Teams.uni_id REFERENCES Universities(uni_id)
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Universities (1) → Accommodation (N)
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                Accommodation.uni_id REFERENCES Universities(uni_id)
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Role &amp; Gender Wing Join
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                (uni_id, role, gender) + Optional guest_id
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {ER_TABLES.map((tbl) => {
            const count =
              tbl.name === 'Universities'
                ? db.universities.length
                : tbl.name === 'Guests_Teams'
                ? db.guestsTeams.length
                : tbl.name === 'Accommodation'
                ? db.accommodations.length
                : tbl.name === 'Meals'
                ? db.meals.length
                : db.eventsSchedule.length;

            return (
              <div
                key={tbl.name}
                className="flex flex-col rounded-xl border border-slate-200 bg-white"
              >
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                  <div>
                    <h3 className="font-mono text-sm font-semibold text-slate-900">
                      {tbl.name}
                    </h3>
                    <p className="text-[11px] text-slate-500">{tbl.roleLabel}</p>
                  </div>
                  <span className="font-mono text-xs font-medium text-teal-800 tabular-nums">
                    {count} rows
                  </span>
                </div>

                <div className="flex-1 divide-y divide-slate-100 px-4 py-1">
                  {tbl.columns.map((col) => (
                    <div
                      key={col.name}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {col.keyType === 'PK' && (
                          <KeyRound
                            className="h-3.5 w-3.5 shrink-0 text-amber-600"
                            aria-label="Primary Key"
                          />
                        )}
                        {col.keyType === 'FK' && (
                          <Link2
                            className="h-3.5 w-3.5 shrink-0 text-teal-700"
                            aria-label="Foreign Key"
                          />
                        )}
                        <span className="truncate font-mono font-medium text-slate-900">
                          {col.name}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono text-[11px] text-slate-500">{col.type}</span>
                        {col.constraint && (
                          <div className="font-mono text-[10px] text-slate-400">
                            {col.constraint}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-[11px] text-slate-600 rounded-b-xl">
                  {tbl.notes}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: PostgreSQL DDL (CREATE TABLE) */}
      <section aria-label="PostgreSQL DDL Statements" className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Table2 className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              02. PostgreSQL DDL (CREATE TABLE Statements)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => handleCopy('ddl', SCHEMA_DDL_SQL)}
            className="inline-flex min-h-[38px] items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {copiedId === 'ddl' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                <span>Copied DDL</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy DDL</span>
              </>
            )}
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
          <pre className="max-h-[420px] overflow-auto p-4 sm:p-5 font-mono text-xs leading-relaxed text-slate-100">
            <code>{SCHEMA_DDL_SQL}</code>
          </pre>
        </div>
      </section>

      {/* Section 3: Sample INSERT Statements */}
      <section aria-label="Sample INSERT Statements" className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            03. Sample INSERT Statements
          </h2>
          <button
            type="button"
            onClick={() => handleCopy('inserts', SAMPLE_INSERT_SQL)}
            className="inline-flex min-h-[38px] items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {copiedId === 'inserts' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                <span>Copied INSERTs</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy INSERTs</span>
              </>
            )}
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
          <pre className="max-h-[360px] overflow-auto p-4 sm:p-5 font-mono text-xs leading-relaxed text-slate-100">
            <code>{SAMPLE_INSERT_SQL}</code>
          </pre>
        </div>
      </section>

      {/* Section 4: Sample JOIN Queries with Live Preview Execution */}
      <section aria-label="Sample JOIN Queries" className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            04. Sample JOIN &amp; Audit Queries (Interactive Live Runner)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Copy any query or execute it directly against the live browser
            database state (reflecting any Admin CRUD changes you have made).
          </p>
        </div>

        <div className="space-y-5">
          {SAMPLE_JOIN_QUERIES.map((q) => {
            const isResultOpen = activeQueryResult?.id === q.id;
            return (
              <div
                key={q.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      {q.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600">{q.description}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(q.id, q.sql)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {copiedId === q.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy SQL</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isResultOpen) {
                          setActiveQueryResult(null);
                        } else {
                          setActiveQueryResult({
                            id: q.id,
                            output: executeLiveVivaQuery(q.id, db),
                          });
                        }
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>{isResultOpen ? 'Hide Output' : 'Run on Live State'}</span>
                    </button>
                  </div>
                </div>

                <div className="bg-slate-950 p-4 sm:p-5">
                  <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-slate-100">
                    <code>{q.sql}</code>
                  </pre>
                </div>

                {isResultOpen && activeQueryResult && (
                  <div className="border-t border-slate-200 bg-slate-50 p-4 sm:p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">
                        Live Query Output
                      </span>
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        {activeQueryResult.output.rows.length} row(s) returned
                      </span>
                    </div>

                    {activeQueryResult.output.rows.length === 0 ? (
                      <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-600">
                        0 rows returned (all registered teams currently have valid matching
                        Accommodation rows).
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                              {activeQueryResult.output.columns.map((col) => (
                                <th key={col} className="px-3 py-2 font-mono font-semibold whitespace-nowrap">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {activeQueryResult.output.rows.map((row, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="px-3 py-2 font-mono text-[11px] text-slate-800 tabular-nums whitespace-nowrap"
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
