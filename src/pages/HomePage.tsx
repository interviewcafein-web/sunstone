// Home (Vertex's default page): what students are doing, as a social feed. Left: who is viewing,
// the campus, course and batch in view, and the week in numbers. Middle: the feed, with tabs as on
// X. Right: what is trending (src/components/home/Trending.tsx).

import { useMemo } from 'react';
import { Link, getRouteApi } from '@tanstack/react-router';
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

import { ActivePill, BlurText, CountUp } from '@/components/motion';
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

const today = () =>
  new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

const TABS: { id: string; label: string; kind?: string; exclude?: string }[] = [
  { id: 'all', label: 'For You', exclude: 'week,practice,exam' },
  { id: 'code', label: 'Code', kind: 'coding,github' },
  { id: 'projects', label: 'Projects', kind: 'github', exclude: 'week' },
  { id: 'prime', label: 'PRIME', kind: 'tests,amcat', exclude: 'week' },
  { id: 'placements', label: 'Placements', kind: 'offers' },
  { id: 'exams', label: 'Exams', kind: 'exams' },
];

/** The week in numbers, each with its own colour (icon chip, glow and bar). */
const WEEK: {
  category: TimelineCategory;
  label: string;
  icon: LucideIcon;
  color: string;
}[] = [
  { category: 'coding', label: 'Coding Submissions', icon: Code2, color: '#f59e0b' },
  { category: 'github', label: 'GitHub Commits', icon: GitBranch, color: '#a78bfa' },
  { category: 'tests', label: 'PRIME Tests Taken', icon: BookOpenCheck, color: '#38bdf8' },
  { category: 'offers', label: 'Offers', icon: BriefcaseBusiness, color: '#34d399' },
  { category: 'exams', label: 'Exam Results', icon: GraduationCap, color: '#f472b6' },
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

  // The first page of "For You" also carries the week's numbers for the banner.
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
    <div className="space-y-5">
      {/* The banner: greeting, who is viewing, the scope, and the week in numbers. */}
      <section className="from-brand-700 via-brand-800 to-brand-900 relative isolate overflow-hidden rounded-3xl bg-gradient-to-br p-5 text-white shadow-[0_24px_60px_-24px_rgb(16_38_70/0.7)] sm:p-7">
        {/* Slow drifting lights and a faint grid behind everything. */}
        <span aria-hidden className="grid-lines pointer-events-none absolute inset-0 -z-10" />
        <span
          aria-hidden
          className="aurora-orb pointer-events-none absolute -top-24 -right-16 -z-10 size-80 rounded-full bg-amber-400/30 blur-3xl"
        />
        <span
          aria-hidden
          className="aurora-orb pointer-events-none absolute -bottom-32 left-1/4 -z-10 size-96 rounded-full bg-sky-400/25 blur-3xl [animation-delay:-6s] [animation-duration:22s]"
        />
        <span
          aria-hidden
          className="aurora-orb pointer-events-none absolute top-6 left-[-6rem] -z-10 size-72 rounded-full bg-fuchsia-500/20 blur-3xl [animation-delay:-11s] [animation-duration:26s]"
        />

        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
          <div className="flex min-w-0 items-center gap-4">
            <span className="relative shrink-0">
              <span
                aria-hidden
                className="story-ring absolute -inset-[3px] rounded-full opacity-90"
              />
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt=""
                  className="border-brand-800 relative size-16 rounded-full border-4 object-cover sm:size-[4.5rem]"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Avatar
                  name={name}
                  className="border-brand-800 relative size-16 border-4 text-lg sm:size-[4.5rem]"
                />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-brand-200 blur-sub text-[11px] font-semibold tracking-[0.18em] uppercase">
                {today()}
              </p>
              <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
                <BlurText text={`${greeting()}, ${name.split(' ')[0]}`} />
              </h1>
              <p className="text-brand-100 blur-sub mt-1 text-sm">
                <span className="relative mr-2 inline-flex size-2 align-middle">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
                </span>
                What students are doing · {scopeLine}
              </p>
              <p className="text-brand-200 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span>{user?.designation ?? (user ? ROLE_LABELS[user.role] : '')}</span>
                <span className="flex items-center gap-1">
                  <Building2 className="size-3.5" aria-hidden />
                  {user?.campuses?.length
                    ? user.campuses.map((campus) => campus.name).join(', ')
                    : 'Every campus'}
                </span>
              </p>
            </div>
          </div>

          <div
            className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-3 lg:min-w-[30rem]"
            data-tour="home-scope"
          >
            {options.campuses.length > 1 && (
              <Picker
                label="Campus"
                className="col-span-2 sm:col-span-1"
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
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between gap-3">
          <p className="text-brand-200 text-xs font-bold tracking-[0.16em] uppercase">
            Last 7 Days
          </p>
          <p className="text-brand-200 flex items-center gap-1.5 text-xs">
            <Users className="size-3.5" aria-hidden />
            {highlights ? (
              <>
                <CountUp value={highlights.students} /> students in view
              </>
            ) : (
              '…'
            )}
          </p>
        </div>
        <ul className="rise-stagger mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {WEEK.map(({ category, label, icon: Icon, color }) => {
            const item = highlights?.recent.find((entry) => entry.category === category);
            const share =
              item && highlights?.students
                ? Math.min(100, Math.round((100 * item.students) / highlights.students))
                : null;
            return (
              <li
                key={category}
                className="group relative overflow-hidden rounded-2xl border border-white/12 last:col-span-2 sm:last:col-span-1 bg-white/[0.07] p-3.5 backdrop-blur-sm transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[0.11]"
              >
                {/* A soft glow in the tile's colour, brighter on hover. */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute -top-10 -right-10 size-28 rounded-full opacity-30 blur-2xl transition-opacity duration-300 group-hover:opacity-60"
                  style={{ background: color }}
                />
                <span
                  className="relative grid size-9 place-items-center rounded-xl"
                  style={{ background: `color-mix(in srgb, ${color} 24%, transparent)`, color }}
                >
                  <Icon className="size-4.5" aria-hidden />
                </span>
                <p className="relative mt-2.5 text-2xl font-extrabold tracking-tight">
                  {item ? <CountUp value={item.total} /> : '—'}
                </p>
                <p className="text-brand-100 relative text-xs font-medium">{label}</p>
                <span className="relative mt-2.5 block h-1 overflow-hidden rounded-full bg-white/10">
                  <span
                    className="bar-fill block h-full rounded-full"
                    style={{ width: `${share ?? 0}%`, background: color }}
                  />
                </span>
                <p className="text-brand-200 relative mt-1 text-[11px]">
                  {item
                    ? `${item.students.toLocaleString('en-IN')} ${item.students === 1 ? 'student' : 'students'}${share != null ? ` · ${share}%` : ''}`
                    : 'No activity yet'}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* The feed. */}
        <section className="shadow-card bg-surface min-w-0 rounded-2xl border border-slate-200">
          <header className="bg-surface/85 sticky top-16 z-20 rounded-t-2xl border-b border-slate-200 backdrop-blur-md">
            <div className="flex items-center justify-between gap-3 px-4 pt-3">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                Activity Feed
                <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  <span className="relative flex size-1.5">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-75 motion-reduce:hidden" />
                    <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
                  </span>
                  Live
                </span>
              </h2>
              <Link
                to="/students"
                search={scope}
                className="text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-brand-900/30 inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
              >
                <Sparkles className="size-3.5" aria-hidden />
                Leaderboard
              </Link>
            </div>
            <nav aria-label="Feed" className="scrollbar-none mt-1 flex overflow-x-auto px-2 pb-2">
              {TABS.map((item) => {
                const on = item.id === tab.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set({ tab: item.id === 'all' ? undefined : item.id })}
                    className={cn(
                      'relative isolate min-w-20 flex-1 shrink-0 rounded-full px-3 py-2 text-sm font-semibold transition-colors',
                      on ? 'text-white' : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    {/* #16 The pill slides to the tab chosen. */}
                    {on && <ActivePill id="home-feed-tab" className="bg-brand-700 shadow-sm" />}
                    {item.label}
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

        {/* What is trending. */}
        <aside className="lg:sticky lg:top-24">
          <Trending filters={scope} />
        </aside>
      </div>
    </div>
  );
}

/** A labelled dropdown whose text never runs into its arrow. */
function Picker({
  label,
  className,
  value,
  all,
  options,
  onChange,
}: {
  label: string;
  className?: string;
  value?: string;
  all: string;
  options: string[];
  onChange: (value: string | undefined) => void;
}) {
  return (
    <label className={cn('block min-w-0', className)}>
      <span className="mb-1 block text-[11px] font-medium text-white/70">{label}</span>
      <span className="relative block">
        <select
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value || undefined)}
          className="w-full appearance-none truncate rounded-xl border border-white/20 bg-white/10 py-2.5 pr-9 pl-3 text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white [&>option]:text-slate-900"
        >
          <option value="">{all}</option>
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-white/70"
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
