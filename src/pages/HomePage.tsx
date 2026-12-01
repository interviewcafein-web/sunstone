// Home (Vertex's default page): what students are doing, as a social feed. Left: who is viewing,
// the campus, course and batch in view, and the week in numbers. Middle: the feed, with tabs as on
// X. Right: what is trending (src/components/home/Trending.tsx).

import { useMemo } from 'react';
import { Link, getRouteApi } from '@tanstack/react-router';
import { m } from 'motion/react';
import {
  BookOpenCheck,
  BriefcaseBusiness,
  Building2,
  ChevronDown,
  Code2,
  Flame,
  GitBranch,
  GraduationCap,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { BlurText, CountUp } from '@/components/motion';
import { SPRING } from '@/lib/motion';
import { Avatar } from '@/components/common/Avatar';
import { StudentPhoto } from '@/components/common/StudentPhoto';
import { Feed } from '@/components/home/Feed';
import { Trending } from '@/components/home/Trending';
import { useStudents } from '@/hooks/useStudents';
import { useTour } from '@/hooks/useTour';
import { compareProgram } from '@/lib/cohorts';
import { ROLE_LABELS } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { useTimeline, type TimelineCategory } from '@/lib/timeline';
import { cn } from '@/lib/utils';

const route = getRouteApi('/');

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
};

const TABS: { id: string; label: string; kind?: string; exclude?: string }[] = [
  { id: 'all', label: 'For You', exclude: 'week,practice,exam' },
  { id: 'code', label: 'Code', kind: 'coding,github' },
  { id: 'projects', label: 'Projects', kind: 'github', exclude: 'week' },
  { id: 'prime', label: 'PRIME', kind: 'tests,amcat', exclude: 'week' },
  { id: 'placements', label: 'Placements', kind: 'offers' },
  { id: 'exams', label: 'Exams', kind: 'exams' },
];

/** The week in numbers, each with its own colour (icon chip and the bar under it). */
const WEEK: { category: TimelineCategory; label: string; icon: LucideIcon; color: string }[] = [
  { category: 'coding', label: 'Coding', icon: Code2, color: '#f59e0b' },
  { category: 'github', label: 'GitHub', icon: GitBranch, color: '#8b5cf6' },
  { category: 'tests', label: 'PRIME Tests', icon: BookOpenCheck, color: '#0ea5e9' },
  { category: 'offers', label: 'Offers', icon: BriefcaseBusiness, color: '#10b981' },
  { category: 'exams', label: 'Exam Results', icon: GraduationCap, color: '#ec4899' },
];

export default function HomePage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const user = useSession().data;
  const students = useStudents();
  const set = (patch: Partial<typeof search>) =>
    navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true });

  const scope = { campus: search.campus, course: search.course, batch: search.batch };
  const tab = TABS.find((item) => item.id === search.tab) ?? TABS[0];
  const filters = { ...scope, kind: tab.kind, exclude: tab.exclude };

  // The first page of "For You" also carries the week's numbers for the left column.
  const pulse = useTimeline({ ...scope, exclude: 'week' });
  const highlights = pulse.data?.pages[0]?.highlights;
  useTour('home', Boolean(pulse.data));

  const options = useMemo(() => {
    const all = students.data?.students ?? [];
    const inCampus = all.filter((row) => !search.campus || row.campus === search.campus);
    const inCourse = inCampus.filter((row) => !search.course || row.course === search.course);
    const unique = (list: string[]) => [
      ...new Set(list.filter((value) => value && value !== 'Not specified')),
    ];
    return {
      campuses: unique(all.map((row) => row.campus)).sort(),
      courses: unique(inCampus.map((row) => row.course)).sort(compareProgram),
      batches: unique(inCourse.map((row) => row.batch)).sort((a, b) => b.localeCompare(a)),
    };
  }, [students.data, search.campus, search.course]);

  const name = user?.name ?? user?.user ?? 'Staff';
  const scopeLine = [
    search.campus ?? 'All Campuses',
    search.course,
    search.batch && `Batch ${search.batch}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[250px_minmax(0,1fr)_340px]">
      {/* Left: who is viewing, the scope, and the week in numbers. */}
      <aside className="space-y-4 lg:col-span-2 xl:sticky xl:top-24 xl:col-span-1">
        <section className="bg-surface overflow-hidden rounded-2xl border border-slate-200">
          {/* A small banner with slowly drifting lights over a faint grid. */}
          <div className="from-brand-700 via-brand-800 to-brand-900 relative isolate h-16 overflow-hidden bg-gradient-to-br">
            <span aria-hidden className="grid-lines pointer-events-none absolute inset-0 -z-10" />
            <span
              aria-hidden
              className="aurora-orb absolute -top-8 right-2 -z-10 size-24 rounded-full bg-amber-400/35 blur-2xl"
            />
            <span
              aria-hidden
              className="aurora-orb absolute -bottom-10 left-6 -z-10 size-24 rounded-full bg-sky-400/30 blur-2xl [animation-delay:-7s] [animation-duration:22s]"
            />
          </div>
          <div className="relative -mt-8 px-4 pb-4">
            {/* The photo in a slowly turning ring of colour. */}
            <span className="relative inline-block">
              <span aria-hidden className="story-ring absolute -inset-[3px] rounded-full" />
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt=""
                  className="border-surface relative size-16 rounded-full border-4 object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Avatar name={name} className="border-surface relative size-16 border-4 text-lg" />
              )}
            </span>
            <p className="mt-1.5 truncate text-lg font-extrabold text-slate-900">{name}</p>
            <p className="truncate text-sm text-slate-500">
              {user?.designation ?? (user ? ROLE_LABELS[user.role] : '')}
            </p>
            <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-slate-500">
              <Building2 className="size-3.5 shrink-0" aria-hidden />
              {user?.campuses?.length
                ? user.campuses.map((campus) => campus.name).join(', ')
                : 'Every campus'}
            </p>
          </div>
        </section>

        <section
          className="bg-surface space-y-2.5 rounded-2xl border border-slate-200 p-4"
          data-tour="home-scope"
        >
          <p className="text-xs font-bold tracking-[0.14em] text-slate-500 uppercase">In View</p>
          {options.campuses.length > 1 && (
            <Picker
              label="Campus"
              value={search.campus}
              all="All Campuses"
              options={options.campuses}
              onChange={(campus) => set({ campus, course: undefined, batch: undefined })}
            />
          )}
          <Picker
            label="Course"
            value={search.course}
            all="All Courses"
            options={options.courses}
            onChange={(course) => set({ course, batch: undefined })}
          />
          <Picker
            label="Batch"
            value={search.batch}
            all="All Batches"
            options={options.batches}
            onChange={(batch) => set({ batch })}
          />
        </section>

        <section className="bg-surface hidden rounded-2xl border border-slate-200 p-4 xl:block">
          <p className="text-xs font-bold tracking-[0.14em] text-slate-500 uppercase">
            Last 7 Days
          </p>
          <ul className="cascade mt-2 space-y-3">
            {WEEK.map(({ category, label, icon: Icon, color }) => {
              const item = highlights?.recent.find((entry) => entry.category === category);
              const share =
                item && highlights?.students
                  ? Math.min(100, Math.round((100 * item.students) / highlights.students))
                  : null;
              return (
                <li key={category} className="group flex items-center gap-2.5 text-sm">
                  <span
                    className="grid size-8 shrink-0 place-items-center rounded-full transition-transform duration-200 group-hover:scale-110"
                    style={{ background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-800">
                      {item ? <CountUp value={item.total} /> : '—'}{' '}
                      <span className="font-normal text-slate-500">{label}</span>
                    </span>
                    {item && (
                      <span className="block text-xs text-slate-500">
                        {item.students.toLocaleString('en-IN')}{' '}
                        {item.students === 1 ? 'student' : 'students'}
                        {share != null && ` · ${share}%`}
                      </span>
                    )}
                    {/* The share of students in view who did this, filling in. */}
                    <span className="mt-1 block h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <span
                        className="bar-fill block h-full rounded-full"
                        style={{ width: `${share ?? 0}%`, background: color }}
                      />
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <Users className="size-3.5" aria-hidden />
            {highlights ? (
              <>
                <CountUp value={highlights.students} /> students in view
              </>
            ) : (
              '…'
            )}
          </div>
        </section>
      </aside>

      {/* Middle: the feed. */}
      <section className="bg-surface min-w-0 rounded-2xl border border-slate-200">
        <header className="bg-surface/85 sticky top-16 z-20 rounded-t-2xl border-b border-slate-200 backdrop-blur-md">
          <div className="flex items-end justify-between gap-3 px-4 pt-3">
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold text-slate-900">
                <BlurText text={`${greeting()}, ${name.split(' ')[0]}`} />
              </h1>
              <p className="blur-sub truncate text-xs text-slate-500">
                <span className="relative mr-1.5 inline-flex size-1.5 align-middle">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-75 motion-reduce:hidden" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
                </span>
                What students are doing · {scopeLine}
              </p>
            </div>
            <Link
              to="/students"
              search={scope}
              className="text-brand-700 dark:text-brand-300 mb-1 inline-flex shrink-0 items-center gap-1 text-xs font-semibold hover:underline"
            >
              <Sparkles className="size-3.5" aria-hidden />
              Leaderboard
            </Link>
          </div>
          <nav aria-label="Feed" className="scrollbar-none mt-1 flex overflow-x-auto">
            {TABS.map((item) => {
              const on = item.id === tab.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ tab: item.id === 'all' ? undefined : item.id })}
                  className={cn(
                    'relative min-w-20 flex-1 shrink-0 px-3 py-3 text-sm font-semibold transition-colors hover:bg-slate-50',
                    on ? 'text-slate-900' : 'text-slate-500'
                  )}
                >
                  {item.label}
                  {on && (
                    // #16 The underline slides to the tab chosen.
                    <span className="absolute inset-x-0 bottom-0 flex justify-center">
                      <m.span
                        layoutId="home-feed-tab"
                        transition={SPRING}
                        className="bg-brand-600 block h-1 w-12 rounded-full"
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </header>
        {tab.id === 'all' && <ActiveRow students={highlights?.top ?? []} />}
        <div data-tour="home-feed">
          <Feed
            key={JSON.stringify(filters)}
            filters={filters}
            empty="Nothing here yet for this campus, course and batch. Try another tab or widen the filters."
          />
        </div>
      </section>

      {/* Right: what is trending. */}
      <aside>
        <Trending filters={scope} />
      </aside>
    </div>
  );
}

/** A labelled dropdown whose text never runs into its arrow. */
function Picker({
  label,
  value,
  all,
  options,
  onChange,
}: {
  label: string;
  value?: string;
  all: string;
  options: string[];
  onChange: (value: string | undefined) => void;
}) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <span className="relative block">
        <select
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value || undefined)}
          className="bg-surface focus-visible:border-brand-500 w-full appearance-none truncate rounded-xl border border-slate-200 py-2 pr-9 pl-3 text-sm font-medium text-slate-800"
        >
          <option value="">{all}</option>
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400"
          aria-hidden
        />
      </span>
    </label>
  );
}

/** The week's most active students, as a row of faces in turning rings (as stories are shown). */
function ActiveRow({
  students,
}: {
  students: { slug: string; name: string; campus: string; total: number; photo?: string }[];
}) {
  if (!students.length) return null;
  return (
    <div className="border-b border-slate-100 px-5 pt-3.5 pb-4">
      <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
        <Flame className="size-3.5 text-orange-500" aria-hidden />
        Most Active Last Week
      </p>
      <div className="scrollbar-none cascade -mx-1 flex gap-4 overflow-x-auto px-1 pt-1">
        {students.map((student, index) => (
          <Link
            key={student.slug}
            to="/s/$slug"
            params={{ slug: student.slug }}
            title={`${student.name}, ${student.campus}: ${student.total} coding submissions last week`}
            className="group flex w-16 shrink-0 flex-col items-center gap-1 text-center"
          >
            <span className="relative grid size-[3.6rem] place-items-center transition-transform duration-200 group-hover:scale-110">
              <span
                aria-hidden
                className="story-ring absolute inset-0 rounded-full"
                style={{ animationDuration: `${5 + index}s` }}
              />
              <span className="bg-surface relative rounded-full p-[2px]">
                <StudentPhoto
                  name={student.name}
                  slug={student.slug}
                  photo={student.photo}
                  className="size-12 ring-0"
                />
              </span>
              {index < 3 && (
                <span
                  className={cn(
                    'animate-pop absolute -right-0.5 -bottom-0.5 grid size-5 place-items-center rounded-full text-[10px] font-extrabold text-white ring-2 ring-white dark:ring-slate-900',
                    ['bg-amber-500', 'bg-slate-400', 'bg-orange-700'][index]
                  )}
                  style={{ animationDelay: `${400 + index * 80}ms` }}
                >
                  {index + 1}
                </span>
              )}
            </span>
            <span className="w-full truncate text-[11px] font-medium text-slate-700">
              {student.name.split(' ')[0]}
            </span>
            <span className="-mt-1 text-[10px] font-semibold text-orange-600 tabular-nums">
              {student.total}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
