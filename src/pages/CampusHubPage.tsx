// Campuses (Vertex): one page for a campus, or every campus, with one campus, program and batch
// choice shared by every section. It took over three pages that showed much the same students
// three ways: Campuses (the LMS), the 360° View and PRIME Coding (src/lib/campusHub.ts).
//
//   Overview             the five fronts, pain points, comparison, attention and stars, and
//                        the campus's LMS journey (or every campus as a card)
//   Attendance, Exams    the LMS, one campus at a time
//   PRIME                two programs, each with its own sections:
//                          Coding Domain  Syllabus vs Delivery, Practice Tests & MCQs, Mock
//                                         Tests, AMCAT (domain)
//                          ELQ            Syllabus vs Delivery, Practice Tests & Assignments,
//                                         Faculty, Students, AMCAT (comms and aptitude)
//   Readiness            placement readiness and cohort movement; Test Results by student

import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { m } from 'motion/react';
import { Link, getRouteApi } from '@tanstack/react-router';
import {
  BriefcaseBusiness,
  Building2,
  ChevronRight,
  Code2,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Loader2,
  type LucideIcon,
} from 'lucide-react';

import { CampusSection } from '@/pages/AssessmentsPage';
import { ActivePill, BlurText } from '@/components/motion';
import { SPRING } from '@/lib/motion';
import { CampusTiles } from '@/components/insights/CampusTiles';
import { TestsOverview } from '@/components/insights/TestsOverview';
import AmcatTab from '@/components/coding-domain/AmcatTab';
import DeliveryTab from '@/components/coding-domain/DeliveryTab';
import ElqTab, { type ElqPart } from '@/components/coding-domain/ElqTab';
import ProgramsView, { ProgramsAtAGlance } from '@/components/programs/ProgramsView';
import UniExamsView from '@/components/uniexams/UniExamsView';
import AttendanceAllView from '@/components/attendance/AttendanceAllView';
import { CategoryIssues } from '@/components/insights/CategoryIssues';
import MovementTab from '@/components/coding-domain/MovementTab';
import { MockOverview, MockProgress } from '@/components/coding-domain/MockProgress';
import { AmcatOverview } from '@/components/coding-domain/AmcatOverview';
import ReadinessTab from '@/components/coding-domain/ReadinessTab';
import { PrimeBar, PrimeState, usePrime } from '@/components/coding-domain/PrimeScope';
import { CampusLogo } from '@/components/common/CampusLogo';
import { PageLoader } from '@/components/common/PageLoader';
import {
  InsightsBody,
  InsightsHeroTiles,
  useInsightScope,
} from '@/components/insights/InsightsOverview';
import { useCampusOverview } from '@/lib/assessments';
import { useElq } from '@/lib/elq';
import { usePrograms } from '@/lib/programs';
import { useUniExams } from '@/lib/uniExams';
import { useAttendanceAll } from '@/lib/attendanceAll';
import {
  CAMPUS_GROUPS,
  CAMPUS_VIEWS,
  PRIME_STREAMS,
  type PrimeStream,
  type CampusGroupId,
  type CampusSearch,
  type CampusViewId,
} from '@/lib/campusHub';
import type { CodingSearch } from '@/lib/codingDomain';
import { cohortLabel, compareProgram } from '@/lib/cohorts';
import { useSession } from '@/lib/session';
import { cn } from '@/lib/utils';

const route = getRouteApi('/campuses');

const heroClass =
  'hero-glow from-brand-700 via-brand-700 to-brand-900 relative overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-[0_20px_50px_-20px_rgb(16_38_70/0.6)] sm:p-7';
const darkSelect =
  'mt-1 max-w-60 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-sm font-semibold text-white backdrop-blur focus-visible:outline-2 focus-visible:outline-white [&>option]:text-slate-900';

const studentLink = (slug: string, children: ReactNode) => (
  <Link to="/s/$slug" params={{ slug }}>
    {children}
  </Link>
);

export default function CampusHubPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const session = useSession().data;
  const overview = useCampusOverview();
  const campuses = useMemo(() => overview.data?.campuses ?? [], [overview.data]);
  const set = (patch: Partial<CampusSearch>) =>
    navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true });

  // A campus team with one campus has nothing to choose: open it.
  const onlyCampus = session?.campuses?.length === 1 ? session.campuses[0].id : undefined;
  useEffect(() => {
    if (!search.campus && !search.campusName && onlyCampus) {
      navigate({ search: (previous) => ({ ...previous, campus: onlyCampus }), replace: true });
    }
  }, [search.campus, search.campusName, onlyCampus, navigate]);
  // Old 360° links name the campus: find its id.
  useEffect(() => {
    if (!search.campusName || !overview.data) return;
    const hit = overview.data.campuses.find((campus) => campus.name === search.campusName);
    navigate({
      search: (previous) => ({ ...previous, campus: hit?.id, campusName: undefined }),
      replace: true,
    });
  }, [search.campusName, overview.data, navigate]);

  const view: CampusViewId = search.view ?? 'overview';
  const picked = campuses.find((campus) => campus.id === search.campus);
  // Until the campus list is in, a chosen campus has no name yet: show nobody rather than all.
  const campusName = search.campus ? (picked?.name ?? '\u0000') : undefined;
  const insight = useInsightScope({
    campus: campusName,
    program: search.program,
    batch: search.batch ? String(search.batch) : undefined,
  });

  const inCampus = useMemo(
    () => insight.all.filter((row) => !campusName || row.student.campus === campusName),
    [insight.all, campusName]
  );
  const programs = useMemo(
    () =>
      [...new Set(inCampus.map((row) => row.student.course).filter(Boolean))].sort(compareProgram),
    [inCampus]
  );
  const batches = useMemo(
    () =>
      [
        ...new Set(
          inCampus
            .filter((row) => !search.program || row.student.course === search.program)
            .map((row) => Number(row.student.batch))
            .filter((year) => year > 0)
        ),
      ].sort((a, b) => b - a),
    [inCampus, search.program]
  );
  // Students per program, and per batch of the chosen program, for the dropdowns.
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of inCampus) {
      map.set(row.student.course, (map.get(row.student.course) ?? 0) + 1);
      if (!search.program || row.student.course === search.program) {
        map.set(row.student.batch, (map.get(row.student.batch) ?? 0) + 1);
      }
    }
    return map;
  }, [inCampus, search.program]);
  const logos = useMemo(
    () => new Map(campuses.map((campus) => [campus.name, campus.logo ?? null])),
    [campuses]
  );

  if (insight.isPending || (search.campus && overview.isPending)) {
    return <PageLoader label="Loading the campus" variant="cards" />;
  }
  if (insight.error) return <p className="text-sm text-red-600">{insight.error.message}</p>;

  const scopeName = insight.scopeName.replace('\u0000', picked?.name ?? 'Campus');
  const viewInfo = CAMPUS_VIEWS.find((item) => item.id === view)!;

  return (
    <div className="rise-stagger space-y-5">
      <section className={cn(heroClass, 'pb-0 sm:pb-0')}>
        <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="min-w-0">
            <nav
              aria-label="Breadcrumb"
              className="text-brand-200 flex items-center gap-1.5 text-xs font-semibold tracking-[0.2em] uppercase"
            >
              {(
                [
                  { label: 'All Campuses', to: { view: search.view }, on: true },
                  {
                    label: picked?.name ?? 'Campus',
                    to: { view: search.view, campus: search.campus },
                    on: Boolean(search.campus),
                  },
                  {
                    label: search.program,
                    to: { view: search.view, campus: search.campus, program: search.program },
                    on: Boolean(search.program),
                  },
                  {
                    label: search.program
                      ? cohortLabel(search.program, String(search.batch))
                      : `${search.batch} batch`,
                    to: null,
                    on: Boolean(search.batch),
                  },
                ] as const
              )
                .filter((step) => step.on)
                .map((step, index, steps) => {
                  const last = index === steps.length - 1;
                  return (
                    <span key={index} className="flex min-w-0 items-center gap-1.5">
                      {index > 0 && <ChevronRight className="size-3.5 shrink-0" aria-hidden />}
                      {last || !step.to ? (
                        <span className={cn('truncate', last && steps.length > 1 && 'text-white')}>
                          {steps.length === 1 ? 'Campus 360° View' : step.label}
                        </span>
                      ) : (
                        <Link
                          to="/campuses"
                          search={step.to}
                          className="truncate hover:text-white hover:underline"
                        >
                          {step.label}
                        </Link>
                      )}
                    </span>
                  );
                })}
            </nav>
            <h1 className="mt-1.5 flex items-center gap-3 text-2xl font-bold tracking-tight sm:text-3xl">
              {picked && (
                <CampusLogo name={picked.name} logo={picked.logo} className="size-11 sm:size-12" />
              )}
              <BlurText key={scopeName} text={scopeName} />
            </h1>
            <p className="text-brand-100 blur-sub mt-1.5 max-w-2xl text-sm">
              {insight.scope.students.toLocaleString('en-IN')} students
              {view === 'overview'
                ? search.campus
                  ? ' · coding, attendance, PRIME Mock Tests, AMCAT and exams side by side, with what needs attention first.'
                  : ' · the overall picture on coding, attendance, PRIME Mock Tests, AMCAT and exams. Pick a campus at the top to look at one.'
                : ` · ${viewInfo.label}`}
            </p>
            <div className="mt-4 flex flex-wrap gap-2" data-tour="campus-batches">
              {campuses.length > 1 && (
                <label className="flex flex-col text-[11px] font-medium text-white/70">
                  Campus
                  <select
                    value={search.campus ?? ''}
                    onChange={(event) =>
                      set({
                        campus: event.target.value ? Number(event.target.value) : undefined,
                        program: undefined,
                        batch: undefined,
                        section: undefined,
                        test: undefined,
                      })
                    }
                    className={darkSelect}
                  >
                    <option value="">All Campuses</option>
                    {campuses.map((campus) => (
                      <option key={campus.id} value={campus.id}>
                        {campus.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex flex-col text-[11px] font-medium text-white/70">
                Program
                <select
                  value={search.program ?? ''}
                  onChange={(event) =>
                    set({
                      program: event.target.value || undefined,
                      batch: undefined,
                      section: undefined,
                      test: undefined,
                    })
                  }
                  className={darkSelect}
                >
                  <option value="">All Programs</option>
                  {programs.map((program) => (
                    <option key={program} value={program}>
                      {program} ({counts.get(program)?.toLocaleString('en-IN') ?? 0})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col text-[11px] font-medium text-white/70">
                Batch
                <select
                  value={search.batch ?? ''}
                  onChange={(event) =>
                    set({
                      batch: event.target.value ? Number(event.target.value) : undefined,
                      section: undefined,
                      test: undefined,
                    })
                  }
                  className={darkSelect}
                >
                  <option value="">All Batches</option>
                  {batches.map((year) => (
                    <option key={year} value={year}>
                      {search.program ? cohortLabel(search.program, String(year)) : `${year} batch`}{' '}
                      ({counts.get(String(year))?.toLocaleString('en-IN') ?? 0})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          {view === 'overview' && <InsightsHeroTiles insight={insight} />}
        </div>
        <MainTabs
          view={view}
          onView={(id) => set({ view: id === 'overview' ? undefined : id, test: undefined })}
        />
      </section>

      <SubTabs
        view={view}
        oneCampus={Boolean(search.campus)}
        onView={(id) => set({ view: id, test: undefined })}
      />

      <div className="space-y-5" key={view}>
        {view === 'overview' && (
          <>
            <InsightsBody
              key={search.campus ?? 'all'}
              insight={insight}
              pains={
                search.campus ? undefined : (
                  <OverallPrograms
                    program={search.program}
                    batch={search.batch}
                    onPick={(patch) => set(patch)}
                  />
                )
              }
              showMap={Boolean(search.campus)}
              logos={logos}
              onPick={(key) =>
                insight.byCampus
                  ? set({ campus: campuses.find((campus) => campus.name === key)?.id })
                  : set({ batch: Number(key) || undefined })
              }
              afterPains={
                search.campus ? (
                  <>
                    <AmcatOverview
                      campus={search.campus}
                      program={search.program}
                      batch={search.batch}
                      onCampus={(id) => set({ campus: id })}
                      onOpen={() => set({ view: 'amcat', test: undefined })}
                    />
                    <MockOverview
                      campus={search.campus}
                      program={search.program}
                      batch={search.batch}
                      onCampus={(id) => set({ campus: id })}
                      onOpen={() => set({ view: 'mock', test: undefined })}
                    />
                    <TestsOverview
                      campuses={campuses.filter((campus) => campus.id === search.campus)}
                      onOpen={() => set({ view: 'practice', test: undefined })}
                    />
                    <CampusSection
                      campusId={search.campus}
                      view="overview"
                      program={search.program}
                      batch={search.batch}
                    />
                  </>
                ) : (
                  <>
                    <OverallPains
                      insight={insight}
                      program={search.program}
                      batch={search.batch}
                      onPick={(name) =>
                        set({ campus: campuses.find((campus) => campus.name === name)?.id })
                      }
                    />
                    <AmcatOverview
                      program={search.program}
                      batch={search.batch}
                      onCampus={(id) => set({ campus: id })}
                      onOpen={() => set({ view: 'amcat', test: undefined })}
                    />
                    <MockOverview
                      program={search.program}
                      batch={search.batch}
                      onCampus={(id) => set({ campus: id })}
                      onOpen={() => set({ view: 'mock', test: undefined })}
                    />
                    <TestsOverview
                      campuses={campuses}
                      onCampus={(id) => set({ campus: id })}
                      onOpen={() => set({ view: 'practice', test: undefined })}
                    />
                  </>
                )
              }
              afterComparison={
                search.campus ? undefined : (
                  <CampusTiles
                    first={3}
                    title="Campuses"
                    campuses={campuses}
                    groups={insight.groups}
                    onPick={(id) => set({ campus: id })}
                  />
                )
              }
            />
          </>
        )}

        {viewInfo.oneCampus &&
          (search.campus ? (
            <CampusSection
              campusId={search.campus}
              view={view}
              program={search.program}
              batch={search.batch}
            />
          ) : (
            <>
              <p className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                <Building2 className="text-brand-600 size-4 shrink-0" aria-hidden />
                {viewInfo.label} comes from the LMS one campus at a time. Choose a campus below.
              </p>
              <CampusTiles
                campuses={campuses}
                groups={insight.groups}
                onPick={(id) => set({ campus: id })}
              />
            </>
          ))}

        {['syllabus', 'mock', 'amcat', 'elq-amcat', 'cohort', 'readiness'].includes(view) && (
          <PrimeSection view={view} search={search} campusName={picked?.name} />
        )}

        {view === 'attendance' && (
          <>
            <AttendanceSection search={search} campusName={picked?.name} onPick={set} />
            {search.campus && (
              <>
                <SubHeading>Week by Week at {picked?.name ?? 'this campus'}</SubHeading>
                <CampusSection
                  campusId={search.campus}
                  view="attendance"
                  program={search.program}
                  batch={search.batch}
                />
              </>
            )}
          </>
        )}

        {view === 'exam' && (
          <>
            <UniExamsSection search={search} campusName={picked?.name} onPick={set} />
            {search.campus && (
              <>
                <SubHeading>Exam by Exam at {picked?.name ?? 'this campus'}</SubHeading>
                <CampusSection
                  campusId={search.campus}
                  view="exam"
                  program={search.program}
                  batch={search.batch}
                />
              </>
            )}
          </>
        )}

        {view === 'programs' && (
          <ProgramsSection search={search} campusName={picked?.name} onPick={set} />
        )}

        {view in ELQ_PARTS && (
          <ElqSection
            part={ELQ_PARTS[view]!}
            search={search}
            campusName={picked?.name}
            setTrack={(elq) => set({ elq })}
          />
        )}
      </div>
    </div>
  );
}

const GROUP_ICONS: Record<CampusGroupId, LucideIcon> = {
  overview: LayoutDashboard,
  programs: Layers,
  academics: GraduationCap,
  prime: Code2,
  placements: BriefcaseBusiness,
};

/** The four main tabs, along the bottom of the banner. */
function MainTabs({ view, onView }: { view: CampusViewId; onView: (view: CampusViewId) => void }) {
  const group = CAMPUS_VIEWS.find((item) => item.id === view)?.group ?? 'overview';
  // Each tab remembers the section last open in it, for this visit.
  const last = useRef<Partial<Record<CampusGroupId, CampusViewId>>>({});
  last.current[group] = view;
  return (
    <nav
      aria-label="Campus sections"
      data-tour="campus-tabs"
      className="scrollbar-none relative -mx-5 mt-5 flex overflow-x-auto px-3 sm:-mx-7 sm:px-5"
    >
      {CAMPUS_GROUPS.map(({ id, label, hint }) => {
        const Icon = GROUP_ICONS[id];
        const on = id === group;
        return (
          <button
            key={id}
            type="button"
            title={hint}
            aria-current={on ? 'page' : undefined}
            onClick={() =>
              onView(last.current[id] ?? CAMPUS_VIEWS.find((item) => item.group === id)!.id)
            }
            className={cn(
              'relative flex shrink-0 items-center gap-2 px-4 pt-2 pb-3.5 text-sm font-semibold transition-colors',
              on ? 'text-white' : 'text-brand-200 hover:text-white'
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
            {on && (
              // #16 The gold underline slides to the tab chosen.
              <m.span
                layoutId="campus-tab-underline"
                transition={SPRING}
                className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-amber-400"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}

/** The sections of the open main tab, as a small segmented control. */
function SubTabs({
  view,
  oneCampus,
  onView,
}: {
  view: CampusViewId;
  oneCampus: boolean;
  onView: (view: CampusViewId) => void;
}) {
  const current = CAMPUS_VIEWS.find((item) => item.id === view);
  const group = current?.group ?? 'overview';
  const stream = current?.stream;
  // PRIME: each program remembers the section last open in it, for this visit.
  const lastIn = useRef<Partial<Record<PrimeStream, CampusViewId>>>({});
  if (stream) lastIn.current[stream] = view;
  const items = CAMPUS_VIEWS.filter(
    (item) => item.group === group && (!stream || item.stream === stream)
  );
  const segmented = (
    label: string,
    entries: {
      id: string;
      label: string;
      short: string;
      on: boolean;
      title?: string;
      go: () => void;
    }[],
    big = false
  ) => (
    <nav aria-label={label} className="scrollbar-none flex max-w-full overflow-x-auto">
      <div
        className={cn(
          'bg-surface inline-flex gap-1 rounded-xl border border-slate-200 p-1 shadow-sm',
          big && 'border-brand-200 dark:border-brand-800'
        )}
      >
        {entries.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-current={entry.on ? 'page' : undefined}
            onClick={entry.go}
            title={entry.title}
            className={cn(
              'relative isolate shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors',
              big && 'px-4 py-2',
              entry.on
                ? big
                  ? 'text-slate-900'
                  : 'text-white'
                : 'hover:text-brand-700 text-slate-600 hover:bg-slate-100'
            )}
          >
            {/* #16 The highlight slides to the section chosen. */}
            {entry.on && (
              <ActivePill
                id={`segment-${label}`}
                className={cn('rounded-lg shadow-sm', big ? 'bg-amber-400' : 'bg-brand-800')}
              />
            )}
            <span className="sm:hidden">{entry.short}</span>
            <span className="hidden sm:inline">{entry.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
  const sections =
    items.length > 1 &&
    segmented(
      `${CAMPUS_GROUPS.find((item) => item.id === group)?.label} sections`,
      items.map((item) => ({
        id: item.id,
        label: item.label,
        short: item.short,
        on: item.id === view,
        title: item.oneCampus && !oneCampus ? 'Shown one campus at a time' : undefined,
        go: () => onView(item.id),
      }))
    );
  if (!stream) return sections ? <div className="-mt-1">{sections}</div> : null;
  return (
    <div className="-mt-1 space-y-2.5">
      {segmented(
        'PRIME programs',
        PRIME_STREAMS.map((entry) => ({
          id: entry.id,
          label: entry.label,
          short: entry.short,
          on: entry.id === stream,
          title: entry.hint,
          go: () =>
            onView(
              lastIn.current[entry.id] ?? CAMPUS_VIEWS.find((item) => item.stream === entry.id)!.id
            ),
        })),
        true
      )}
      {sections}
    </div>
  );
}

/**
 * A PRIME section: the PRIME numbers for the page's scope (api/_coding.ts), then, for one
 * campus, what the LMS adds (the class delivery summary, each mock test, the AMCAT rounds).
 */
function PrimeSection({
  view,
  search,
  campusName,
}: {
  view: CampusViewId;
  search: CampusSearch;
  campusName?: string;
}) {
  const navigate = route.useNavigate();
  const setSearch = (patch: Partial<CodingSearch>) => {
    const { tab: _tab, ...rest } = patch;
    navigate({ search: (previous) => ({ ...previous, ...rest }), replace: true });
  };
  const coding = useMemo(
    () => ({
      campus: search.campus,
      program: search.program,
      batch: search.batch,
      section: search.section,
      cycle: search.cycle,
      pass: search.pass,
      track: search.track,
    }),
    [
      search.campus,
      search.program,
      search.batch,
      search.section,
      search.cycle,
      search.pass,
      search.track,
    ]
  );
  const prime = usePrime(coding, setSearch, studentLink, campusName);
  const { props, query } = prime;
  const campusPart = search.campus &&
    (view === 'syllabus' || view === 'mock' || view === 'amcat' || view === 'elq-amcat') && (
      <CampusSection
        campusId={search.campus}
        view={view === 'elq-amcat' ? 'amcat' : view}
        program={search.program}
        batch={search.batch}
      />
    );

  if (!props) {
    return (
      <>
        <PrimeState prime={prime} />
        {campusPart}
      </>
    );
  }
  const fetching = query.isFetching;
  return (
    <>
      {view === 'syllabus' && (
        <>
          {campusPart}
          <PrimeBar props={props} fetching={fetching} show={['students', 'hours', 'placed']} />
          <DeliveryTab {...props} />
        </>
      )}
      {view === 'mock' && (
        <>
          <PrimeBar props={props} fetching={fetching} show={['students']} />
          <AmcatTab {...props} part="mock" />
          <MockProgress {...props} />
          {campusPart && (
            <>
              <SubHeading>
                Each Mock Test at {campusName}
                {search.program && ` · ${search.program}`}
              </SubHeading>
              {campusPart}
            </>
          )}
        </>
      )}
      {(view === 'amcat' || view === 'elq-amcat') && (
        <>
          <PrimeBar props={props} fetching={fetching} show={['students', 'amcat', 'employable']} />
          <AmcatTab {...props} part="amcat" focus={view === 'elq-amcat' ? 'elq' : 'coding'} />
          {campusPart && (
            <>
              <SubHeading>AMCAT Rounds at {campusName}</SubHeading>
              {campusPart}
            </>
          )}
        </>
      )}
      {view === 'cohort' && (
        <>
          <PrimeBar props={props} fetching={fetching} show={['students', 'amcat', 'employable']} />
          <MovementTab {...props} />
        </>
      )}
      {view === 'readiness' && (
        <>
          <PrimeBar
            props={props}
            fetching={fetching}
            show={['students', 'amcat', 'employable', 'placed', 'hours']}
          />
          <ReadinessTab {...props} />
        </>
      )}
      {fetching && !['syllabus', 'amcat', 'elq-amcat', 'cohort', 'readiness'].includes(view) && (
        <Loader2 className="text-brand-500 size-4 animate-spin" aria-label="Updating" />
      )}
    </>
  );
}

/** University internal exams for every campus (api/_uniexams.ts), under the page's filters. */
function UniExamsSection({
  search,
  campusName,
  onPick,
}: {
  search: CampusSearch;
  campusName?: string;
  onPick: (patch: Partial<CampusSearch>) => void;
}) {
  const query = useUniExams(search.campus);
  if (query.isPending) return <PageLoader label="Loading university exams" variant="cards" />;
  if (query.error) return <p className="text-sm text-red-600">{query.error.message}</p>;
  const scope = [campusName ?? 'All Campuses', search.program, search.batch]
    .filter(Boolean)
    .join(' · ');
  return (
    <UniExamsView
      data={query.data}
      campus={search.campus}
      program={search.program}
      batch={search.batch}
      scope={scope}
      onPick={onPick}
    />
  );
}

/** Attendance for every campus this term (api/_attendance.ts), under the page's filters. */
function AttendanceSection({
  search,
  campusName,
  onPick,
}: {
  search: CampusSearch;
  campusName?: string;
  onPick: (patch: Partial<CampusSearch>) => void;
}) {
  const query = useAttendanceAll(search.campus);
  if (query.isPending) return <PageLoader label="Loading attendance" variant="cards" />;
  if (query.error) return <p className="text-sm text-red-600">{query.error.message}</p>;
  const scope = [campusName ?? 'All Campuses', search.program, search.batch]
    .filter(Boolean)
    .join(' · ');
  return (
    <AttendanceAllView
      data={query.data}
      campus={search.campus}
      program={search.program}
      batch={search.batch}
      scope={scope}
      onPick={onPick}
    />
  );
}

/** The program rows of the page's program and batch choice (every campus). */
function useOverallRows(program?: string, batch?: number) {
  const programs = usePrograms();
  const rows = (programs.data?.rows ?? []).filter(
    (row) => (!program || row.program === program) && (!batch || row.admission_year === batch)
  );
  return { rows, pending: programs.isPending };
}

/** The overall view's top: each program in one row, opened in place for batches and campuses. */
function OverallPrograms({
  program,
  batch,
  onPick,
}: {
  program?: string;
  batch?: number;
  onPick: (patch: Partial<CampusSearch>) => void;
}) {
  const { rows, pending } = useOverallRows(program, batch);
  if (pending)
    return <Loader2 className="text-brand-500 size-4 animate-spin" aria-label="Loading programs" />;
  const scope = ['All Campuses', program, batch].filter(Boolean).join(' · ');
  return <ProgramsAtAGlance rows={rows} scope={scope} onPick={onPick} />;
}

/** The overall view's pain points by category, lower down: one row, opened in place. */
function OverallPains({
  insight,
  program,
  batch,
  onPick,
}: {
  insight: ReturnType<typeof useInsightScope>;
  program?: string;
  batch?: number;
  onPick: (campus: string) => void;
}) {
  const { rows } = useOverallRows(program, batch);
  return (
    <CategoryIssues groups={insight.groups} rows={rows} pains={insight.pains} onPick={onPick} />
  );
}

/** Programs compared across campuses (api/_programs.ts), under the page's filters. */
function ProgramsSection({
  search,
  campusName,
  onPick,
}: {
  search: CampusSearch;
  campusName?: string;
  onPick: (patch: Partial<CampusSearch>) => void;
}) {
  const query = usePrograms(search.campus);
  if (query.isPending) return <PageLoader label="Loading programs" variant="cards" />;
  if (query.error) return <p className="text-sm text-red-600">{query.error.message}</p>;
  const scope = [campusName ?? 'All Campuses', search.program, search.batch]
    .filter(Boolean)
    .join(' · ');
  return (
    <>
      <ProgramsView
        rows={query.data.rows}
        campus={search.campus}
        program={search.program}
        batch={search.batch}
        scope={scope}
        syncedAt={query.data.syncedAt}
        onPick={onPick}
      />
      {query.isFetching && (
        <Loader2 className="text-brand-500 size-4 animate-spin" aria-label="Updating" />
      )}
    </>
  );
}

/** The ELQ sections and what each shows of ElqTab. */
const ELQ_PARTS: Partial<Record<CampusViewId, ElqPart>> = {
  elq: 'syllabus',
  'elq-tests': 'tests',
  'elq-faculty': 'faculty',
  'elq-students': 'students',
};

/** PRIME ELQ training (api/_elq.ts) under the page's campus, program and batch. */
function ElqSection({
  part,
  search,
  campusName,
  setTrack,
}: {
  part: ElqPart;
  search: CampusSearch;
  campusName?: string;
  setTrack: (track: CampusSearch['elq']) => void;
}) {
  const query = useElq(search.campus);
  if (query.isPending) return <PageLoader label="Loading ELQ training" variant="cards" />;
  if (query.error) return <p className="text-sm text-red-600">{query.error.message}</p>;
  const scope = [
    campusName ?? 'All Campuses',
    search.program ? cohortLabel(search.program, search.batch ?? null) : search.batch,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <>
      <ElqTab
        data={query.data}
        part={part}
        track={search.elq}
        setTrack={setTrack}
        campus={search.campus}
        program={search.program}
        batch={search.batch}
        scope={scope}
        studentLink={studentLink}
      />
      {query.isFetching && (
        <Loader2 className="text-brand-500 size-4 animate-spin" aria-label="Updating" />
      )}
    </>
  );
}

function SubHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-brand-800 dark:text-brand-200 border-brand-800 dark:border-brand-300 border-l-4 pl-3 text-base font-bold">
      {children}
    </h2>
  );
}
