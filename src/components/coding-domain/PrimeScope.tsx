// PRIME Coding on the Campuses page (src/pages/CampusHubPage.tsx): the numbers from
// api/_coding.ts (GET /api/prime) under the page's campus, program and batch, the PRIME-only
// choices (Centre of Excellence track, AMCAT cycle, pass mark) and the headline figures.

import { useMemo, type ReactNode } from 'react';
import { BriefcaseBusiness, ClipboardCheck, Code2, Loader2, UserCheck, Users } from 'lucide-react';

import { InlineLoader } from '@/components/common/PageLoader';
import { CountUp } from '@/components/motion';
import {
  DEFAULT_PASS,
  cyclesWithData,
  employable,
  filterStudents,
  pct,
  useCodingDomain,
  type CodingSearch,
} from '@/lib/codingDomain';
import { cohortLabel } from '@/lib/cohorts';
import { cn } from '@/lib/utils';

import type { TabProps } from './types';

const percent = (value: number) => `${value}%`;

const select =
  'bg-surface max-w-56 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-medium';

/** The PRIME numbers for the page's scope, as every PRIME section takes them. */
export function usePrime(
  search: Omit<CodingSearch, 'tab'>,
  setSearch: (patch: Partial<CodingSearch>) => void,
  studentLink: (slug: string, children: ReactNode) => ReactNode,
  campusName?: string
) {
  const query = useCodingDomain(search.campus);
  const data = query.data;
  const pass = search.pass ?? DEFAULT_PASS;
  const students = useMemo(
    () => (data ? filterStudents(data.students, search) : []),
    [data, search]
  );
  const cycles = useMemo(
    () => (data ? cyclesWithData(students, data.cycles) : []),
    [data, students]
  );
  const props: TabProps | null = data
    ? {
        data,
        students,
        search,
        setSearch,
        pass,
        cycles,
        cycle:
          cycles.find((item) => item.key === search.cycle) ?? cycles[cycles.length - 1] ?? null,
        scope:
          [
            campusName ?? 'All Campuses',
            search.batch && search.program
              ? cohortLabel(search.program, String(search.batch))
              : (search.program ?? (search.batch ? `${search.batch} batch` : null)),
            search.track && (search.track === 'any' ? 'COE' : `COE ${search.track}`),
          ]
            .filter(Boolean)
            .join(' · ') || 'All Campuses',
        studentLink,
      }
    : null;
  return { query, props };
}

/** Loading and error states for a PRIME section. */
export function PrimeState({ prime }: { prime: ReturnType<typeof usePrime> }) {
  const { query } = prime;
  if (query.isPending) return <InlineLoader label="Loading the PRIME coding numbers" />;
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
    >
      <p className="font-semibold">The PRIME coding numbers did not load.</p>
      <p className="mt-1">{query.error?.message}</p>
      <button
        type="button"
        onClick={() => query.refetch()}
        className="bg-surface mt-3 rounded-md border border-red-300 px-3 py-1.5 font-medium"
      >
        Try Again
      </button>
    </div>
  );
}

/**
 * The PRIME choices (COE track, AMCAT cycle, pass mark) and the headline figures for them:
 * who took the chosen AMCAT, who is basic employable, who is placed, and hours taught.
 */
export function PrimeBar({
  props,
  fetching,
  show = ['amcat', 'employable', 'placed', 'hours'],
}: {
  props: TabProps;
  fetching?: boolean;
  show?: ('students' | 'amcat' | 'employable' | 'placed' | 'hours')[];
}) {
  const { data, students, search, setSearch, pass, cycles, cycle } = props;
  const tracks = [
    ...new Set(data.students.map((row) => row.track).filter(Boolean) as string[]),
  ].sort();

  const sat = cycle ? students.filter((row) => row.amcat[cycle.key]) : [];
  const judged = cycle
    ? students.map((row) => employable(row.amcat[cycle.key], pass)).filter((v) => v !== null)
    : [];
  const ready = judged.filter(Boolean).length;
  const placed = students.filter((row) => row.placed).length;
  const sections = data.delivery.sections.filter(
    (row) =>
      (!search.program || row.program === search.program) &&
      (!search.batch || row.batch_year === search.batch)
  );
  const plannedHours = sections.reduce((sum, row) => sum + row.planned, 0);
  const verifiedHours = sections.reduce((sum, row) => sum + row.verified_hours, 0);

  const stats = {
    students: {
      icon: Users,
      label: 'PRIME Students',
      value: <CountUp value={students.length} />,
      note: undefined,
    },
    amcat: {
      icon: ClipboardCheck,
      label: cycle ? `Took AMCAT ${cycle.label}` : 'Took AMCAT',
      value: cycle ? (
        <CountUp value={pct(sat.length, students.length) ?? 0} format={percent} />
      ) : (
        '—'
      ),
      note: cycle ? sat.length.toLocaleString('en-IN') : undefined,
    },
    employable: {
      icon: UserCheck,
      label: `Basic Employable (${pass}+)`,
      value: judged.length ? (
        <CountUp value={pct(ready, judged.length) ?? 0} format={percent} />
      ) : (
        '—'
      ),
      note: judged.length ? `${ready} of ${judged.length}` : undefined,
    },
    placed: {
      icon: BriefcaseBusiness,
      label: 'Placed or Interning',
      value: <CountUp value={placed} />,
      note: students.length ? `${pct(placed, students.length)}%` : undefined,
    },
    hours: {
      icon: Code2,
      label: 'Hours Taught (Verified)',
      value: <CountUp value={pct(verifiedHours, plannedHours) ?? 0} format={percent} />,
      note: `${Math.round(verifiedHours)} of ${plannedHours} h`,
    },
  };

  return (
    <section className="shadow-card bg-surface rounded-2xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-brand-700 dark:text-brand-300 mr-1 text-xs font-bold tracking-[0.14em] uppercase">
          PRIME
        </span>
        {tracks.length > 0 && (
          <select
            aria-label="Centre of Excellence"
            value={search.track ?? ''}
            onChange={(event) => setSearch({ track: event.target.value || undefined })}
            className={select}
          >
            <option value="">Everyone</option>
            <option value="any">COE: Every Track</option>
            {tracks.map((track) => (
              <option key={track} value={track}>
                COE: {track}
              </option>
            ))}
          </select>
        )}
        {cycles.length > 0 && (
          <select
            aria-label="AMCAT cycle"
            value={cycle?.key ?? ''}
            onChange={(event) =>
              setSearch({
                cycle:
                  event.target.value === cycles[cycles.length - 1]?.key
                    ? undefined
                    : event.target.value,
              })
            }
            className={select}
          >
            {cycles.map((item) => (
              <option key={item.key} value={item.key}>
                AMCAT {item.label}
              </option>
            ))}
          </select>
        )}
        <label className="flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-sm font-medium">
          Pass Mark
          <input
            type="number"
            min={1}
            max={100}
            value={pass}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (value > 0 && value <= 100)
                setSearch({ pass: value === DEFAULT_PASS ? undefined : value });
            }}
            className="w-12 rounded bg-slate-100 px-1 text-right tabular-nums"
            aria-label="AMCAT pass mark"
          />
        </label>
        {fetching && (
          <Loader2 className="text-brand-500 size-4 animate-spin" aria-label="Updating" />
        )}
      </div>
      <dl
        className={cn(
          'mt-3 grid grid-cols-2 gap-3',
          show.length === 3 && 'lg:grid-cols-3',
          show.length === 4 && 'lg:grid-cols-4',
          show.length >= 5 && 'lg:grid-cols-5'
        )}
      >
        {show.map((key) => {
          const { icon: Icon, label, value, note } = stats[key];
          return (
            <div key={key} className="flex flex-col-reverse rounded-xl border border-slate-200 p-3">
              <dt className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                <Icon
                  className="text-brand-600 dark:text-brand-300 size-3.5 shrink-0"
                  aria-hidden
                />
                <span className="truncate">{label}</span>
              </dt>
              <dd className="text-xl font-bold whitespace-nowrap tabular-nums">
                {value}
                {note && <span className="ml-1.5 text-sm font-medium text-slate-400">{note}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
