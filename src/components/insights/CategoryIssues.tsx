// The overall view's pain points, by category: for every category (delivery, attendance, coding
// practice, tests, AMCAT, university exams, placements), which campuses have the issue and why,
// worst first, with the across-campus findings on top. A campus opens its own detailed view.
//
// From the 360° numbers per campus (src/lib/insights.ts) and the program rows per campus, program
// and batch (api/_programs.ts: delivery tracker, timetable, ELQ, exams, placements).

import { useState, useRef } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpenCheck,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  GraduationCap,
  type LucideIcon,
} from 'lucide-react';

import { Collapse } from '@/components/motion';
import { type DimensionId, type GroupStats, type PainPoint, type Severity } from '@/lib/insights';
import { addRows, measures, stageOf, type ProgramRow } from '@/lib/programs';
import { cn } from '@/lib/utils';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';

export type CategoryId =
  | 'delivery'
  | 'attendance'
  | 'coding'
  | 'tests'
  | 'amcat'
  | 'exams'
  | 'placements';

interface CategoryInfo {
  id: CategoryId;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** The 360° front whose across-campus findings belong here. */
  dimension?: DimensionId;
}

const CATEGORIES: CategoryInfo[] = [
  {
    id: 'delivery',
    label: 'Delivery',
    hint: 'PRIME Coding hours and syllabus against target, ELQ syllabus',
    icon: BookOpenCheck,
  },
  {
    id: 'attendance',
    label: 'Attendance',
    hint: 'PRIME and university attendance',
    icon: CalendarCheck,
    dimension: 'attendance',
  },
  {
    id: 'coding',
    label: 'Coding Practice',
    hint: 'Problems solved, coding profiles, weekly activity',
    icon: Code2,
    dimension: 'coding',
  },
  {
    id: 'tests',
    label: 'Tests',
    hint: 'PRIME mock and practice tests, ELQ tests',
    icon: ClipboardCheck,
    dimension: 'tests',
  },
  {
    id: 'amcat',
    label: 'AMCAT',
    hint: 'Who sat AMCAT and how they scored',
    icon: Award,
    dimension: 'amcat',
  },
  {
    id: 'exams',
    label: 'University Exams',
    hint: 'Internal midterms and end-terms',
    icon: GraduationCap,
    dimension: 'exams',
  },
  {
    id: 'placements',
    label: 'Placements',
    hint: 'Placement-year batches: full-time offers so far',
    icon: Briefcase,
  },
];

interface Reason {
  text: string;
  /** How far below the mark (points), for ordering. */
  gap: number;
  severity: Severity;
}

export interface CampusIssue {
  campus: string;
  reasons: Reason[];
  severity: Severity;
  weight: number;
}

const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/** A reason when `value` is under `mark`; high when under `high`. */
function below(text: string, value: number | null, mark: number, high: number): Reason | null {
  if (value == null || value >= mark) return null;
  return { text, gap: mark - value, severity: value < high ? 'high' : 'medium' };
}

/** Each category's campuses with an issue, worst first. */
export function campusIssues(groups: GroupStats[], rows: ProgramRow[]) {
  const byCampus = new Map<string, ProgramRow[]>();
  for (const row of rows) byCampus.set(row.campus, [...(byCampus.get(row.campus) ?? []), row]);
  const campuses = [...new Set([...groups.map((group) => group.key), ...byCampus.keys()])];
  const out = Object.fromEntries(CATEGORIES.map((c) => [c.id, [] as CampusIssue[]])) as Record<
    CategoryId,
    CampusIssue[]
  >;

  for (const campus of campuses) {
    const group = groups.find((item) => item.key === campus);
    const own = byCampus.get(campus) ?? [];
    const m = own.length ? measures(addRows(own)) : null;
    const dims = group?.dims;
    const atRisk = (id: DimensionId) =>
      dims && dims[id].n >= 10 ? share(dims[id].risk, dims[id].n) : null;

    // The batch furthest behind on coding hours, to point at.
    const worstBatch = own
      .filter((row) => row.coding.target_hours > 0)
      .map((row) => ({ row, value: measures(row).codingHours ?? 0 }))
      .sort((a, b) => a.value - b.value)[0];

    const found: Record<CategoryId, (Reason | null)[]> = {
      delivery: m
        ? [
            below(
              `Coding hours ${m.codingHours}% of target${worstBatch && worstBatch.value < (m.codingHours ?? 0) ? ` (lowest ${worstBatch.row.program} ${worstBatch.row.admission_year}: ${worstBatch.value}%)` : ''}`,
              m.codingHours,
              50,
              25
            ),
            below(
              `Coding syllabus ${m.codingSyllabus}% of topics taught`,
              m.codingSyllabus,
              40,
              20
            ),
            below(`ELQ syllabus ${m.elqSyllabus}% of topics started`, m.elqSyllabus, 40, 20),
          ]
        : [],
      attendance: [
        below(`PRIME attendance ${m?.primeAttendance}%`, m?.primeAttendance ?? null, 60, 40),
        below(
          `University attendance ${m?.universityAttendance}%`,
          m?.universityAttendance ?? null,
          60,
          40
        ),
        (() => {
          const risk = atRisk('attendance');
          return risk != null && risk >= 40
            ? {
                text: `${risk}% of students below 75% attendance`,
                gap: (risk - 40) / 2,
                severity: (risk >= 60 ? 'high' : 'medium') as Severity,
              }
            : null;
        })(),
      ],
      coding: group
        ? [
            (() => {
              const risk = atRisk('coding');
              return risk != null && risk >= 30
                ? {
                    text: `${risk}% at risk (under 25 problems solved)`,
                    gap: (risk - 30) / 2,
                    severity: (risk >= 50 ? 'high' : 'medium') as Severity,
                  }
                : null;
            })(),
            (() => {
              const missing = share(group.unlinked, group.students);
              return group.students >= 10 && missing >= 40
                ? {
                    text: `${missing}% have no coding profile`,
                    gap: (missing - 40) / 2,
                    severity: (missing >= 70 ? 'high' : 'medium') as Severity,
                  }
                : null;
            })(),
            (() => {
              if (group.activityKnown < 10) return null;
              const idle = share(group.activityKnown - group.activeLastWeek, group.activityKnown);
              return idle >= 70
                ? {
                    text: `${idle}% did no practice last week`,
                    gap: (idle - 70) / 2,
                    severity: (idle >= 85 ? 'high' : 'medium') as Severity,
                  }
                : null;
            })(),
          ]
        : [],
      tests: [
        group && group.participation != null
          ? below(`Mock tests: ${group.participation}% attempted`, group.participation, 60, 40)
          : null,
        dims && dims.tests.n >= 10
          ? below(`Mock test average ${dims.tests.avg}%`, dims.tests.avg, 50, 35)
          : null,
        below(`PRIME coding test average ${m?.codingTests}%`, m?.codingTests ?? null, 50, 35),
        below(`ELQ test average ${m?.elqTests}%`, m?.elqTests ?? null, 50, 35),
      ],
      amcat:
        dims && group && group.students >= 10
          ? [
              below(
                `${100 - dims.amcat.coverage}% have not taken AMCAT`,
                dims.amcat.coverage,
                50,
                25
              ),
              dims.amcat.n >= 10
                ? below(`AMCAT average ${dims.amcat.avg}`, dims.amcat.avg, 45, 35)
                : null,
            ]
          : [],
      exams: [
        below(`Internal exam average ${m?.universityExams}%`, m?.universityExams ?? null, 50, 35),
        (() => {
          const risk = atRisk('exams');
          return risk != null && risk >= 30
            ? {
                text: `${risk}% below 40% in internal exams`,
                gap: (risk - 30) / 2,
                severity: (risk >= 50 ? 'high' : 'medium') as Severity,
              }
            : null;
        })(),
      ],
      placements: own
        .filter(
          (row) => stageOf(row.program, row.admission_year) === 'placement' && row.students >= 15
        )
        .map((row) => {
          const placed = share(row.placed.full_time, row.students);
          return placed < 10
            ? {
                text: `${row.program} ${row.admission_year}: ${row.placed.full_time} of ${row.students} placed full-time`,
                gap: 10 - placed,
                severity: (placed < 3 ? 'high' : 'medium') as Severity,
              }
            : null;
        }),
    };

    for (const category of CATEGORIES) {
      const reasons = found[category.id].filter((reason): reason is Reason => reason !== null);
      if (!reasons.length) continue;
      out[category.id].push({
        campus,
        reasons: reasons.sort((a, b) => b.gap - a.gap),
        severity: reasons.some((reason) => reason.severity === 'high') ? 'high' : 'medium',
        weight: reasons.reduce((sum, reason) => sum + reason.gap, 0),
      });
    }
  }
  for (const list of Object.values(out)) list.sort((a, b) => b.weight - a.weight);
  return out;
}

const SEVERITY_DOT: Record<Severity, string> = {
  high: 'bg-red-500',
  medium: 'bg-amber-400',
  low: 'bg-sky-400',
};

export function CategoryIssues({
  groups,
  rows,
  pains,
  onPick,
}: {
  /** The 360° numbers per campus. */
  groups: GroupStats[];
  /** Program rows (campus × program × batch); empty while they load. */
  rows: ProgramRow[];
  /** The across-campus pain points (findPainPoints). */
  pains: PainPoint[];
  onPick: (campus: string) => void;
}) {
  const [open, setOpen] = useState<CategoryId | null>(null);
  // The last category opened, still shown while its panel closes.
  const last = useRef<CategoryId | null>(null);
  if (open) last.current = open;
  const shown = open ?? last.current;
  const [all, setAll] = useState(false);
  const issues = campusIssues(groups, rows);
  const total = new Set([...groups.map((group) => group.key), ...rows.map((row) => row.campus)])
    .size;
  const crossCutting = pains.filter((point) => !point.dimension);
  return (
    <section className={cn(panel, 'p-5')}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <AlertTriangle className="size-4.5 text-amber-500" aria-hidden />
            Pain Points by Category
          </h2>
          <p className="text-sm text-slate-500">
            Which campuses have an issue in each area. Open a category to see the campuses, worst
            first; click a campus to open it.
          </p>
        </div>
        <span className="flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-red-500" /> Serious
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-amber-400" /> Watch
          </span>
        </span>
      </div>
      {crossCutting.length > 0 && (
        <div className="mb-3 space-y-1">
          {crossCutting.map((point) => (
            <p
              key={point.title}
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-900/20 dark:text-red-200"
            >
              <b>{point.title}.</b> {point.detail}
            </p>
          ))}
        </div>
      )}
      {/* One row of categories; a category opens its campuses below it, or See All opens every one. */}
      <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {CATEGORIES.map((category) => {
          const list = issues[category.id];
          const serious = list.some((item) => item.severity === 'high');
          const on = !all && open === category.id;
          const Icon = category.icon;
          return (
            <button
              key={category.id}
              type="button"
              aria-expanded={on}
              onClick={() => {
                setAll(false);
                setOpen(on ? null : category.id);
              }}
              title={category.hint}
              className={cn(
                'flex min-w-36 flex-1 shrink-0 flex-col gap-1 rounded-xl border p-3 text-left transition-colors',
                on
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20'
                  : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              )}
            >
              <span className="flex items-center gap-1.5 text-sm font-bold">
                <Icon className="text-brand-700 dark:text-brand-300 size-4" aria-hidden />
                {category.label}
              </span>
              <span
                className={cn(
                  'text-xs font-semibold',
                  !list.length
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : serious
                      ? 'text-red-600 dark:text-red-300'
                      : 'text-amber-600 dark:text-amber-300'
                )}
              >
                {list.length ? `${list.length} of ${total} campuses` : 'On track'}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          onClick={() => {
            setAll((value) => !value);
            setOpen(null);
          }}
          className="text-brand-700 text-xs font-semibold hover:underline"
        >
          {all ? 'Close All' : 'See All Categories'}
        </button>
      </div>
      {/* #14 The chosen category opens below with a height animation, its cards cascading in;
          while it closes it keeps showing the last category. */}
      <Collapse open={all || open !== null}>
        <div className={cn('cascade grid gap-3 pt-3', all && 'md:grid-cols-2 xl:grid-cols-3')}>
          {CATEGORIES.filter((category) => all || category.id === shown).map((category) => (
            <CategoryCard
              key={category.id}
              category={category}
              campuses={issues[category.id]}
              total={total}
              overall={pains.filter(
                (point) => point.dimension && point.dimension === category.dimension
              )}
              onPick={onPick}
              expanded={!all}
            />
          ))}
        </div>
      </Collapse>
    </section>
  );
}

function CategoryCard({
  category,
  campuses,
  total,
  overall,
  onPick,
  expanded = false,
}: {
  category: CategoryInfo;
  campuses: CampusIssue[];
  total: number;
  overall: PainPoint[];
  onPick: (campus: string) => void;
  /** The one category open: every campus, in columns. */
  expanded?: boolean;
}) {
  const [all, setAll] = useState(expanded);
  const shown = all ? campuses : campuses.slice(0, 4);
  const Icon = category.icon;
  const serious = campuses.filter((item) => item.severity === 'high').length;
  return (
    <div className="flex flex-col rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-bold">
            <Icon className="text-brand-700 dark:text-brand-300 size-4" aria-hidden />
            {category.label}
          </h3>
          <p className="text-xs text-slate-500">{category.hint}</p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold',
            !campuses.length
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-200'
              : serious
                ? 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-200'
                : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-200'
          )}
        >
          {campuses.length ? `${campuses.length} of ${total} campuses` : 'On track'}
        </span>
      </div>
      {overall[0] && (
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
          <b>Across campuses:</b> {overall[0].title}.
        </p>
      )}
      {!campuses.length ? (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="size-4" aria-hidden />
          No campus needs attention here.
        </p>
      ) : (
        <ul className={cn('mt-3 gap-x-6 gap-y-2', expanded ? 'grid md:grid-cols-2' : 'space-y-2')}>
          {shown.map((item) => (
            <li key={item.campus}>
              <button
                type="button"
                onClick={() => onPick(item.campus)}
                className="group w-full text-left"
                title={`Open ${item.campus}`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold group-hover:underline">
                  <span
                    className={cn('size-2 shrink-0 rounded-full', SEVERITY_DOT[item.severity])}
                  />
                  {item.campus}
                </span>
                <span className="block pl-4 text-xs text-slate-500">
                  {item.reasons.map((reason) => reason.text).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {campuses.length > 4 && !expanded && (
        <button
          type="button"
          onClick={() => setAll((value) => !value)}
          className="text-brand-700 mt-2 self-start text-xs font-semibold hover:underline"
        >
          {all ? 'Show Fewer' : `Show All ${campuses.length}`}
        </button>
      )}
    </div>
  );
}
