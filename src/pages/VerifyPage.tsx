// Verify Coding Profiles (/verify): campus staff check that each of their students' coding
// usernames is really the student's (HQ: every campus). Each student shows their linked
// profiles as links to open on the platform, and Verify marks them checked; a student whose
// every profile is checked gets the blue tick everywhere in Vertex (api/student.ts POST).

import { useMemo, useState } from 'react';
import { Link, getRouteApi } from '@tanstack/react-router';
import {
  CheckCheck,
  ChevronDown,
  ExternalLink,
  Loader2,
  Search,
  ShieldCheck,
  Undo2,
} from 'lucide-react';

import { StudentPhoto } from '@/components/common/StudentPhoto';
import { PageLoader } from '@/components/common/PageLoader';
import { ActivePill, BlurText, CountUp } from '@/components/motion';
import { PlatformLogo } from '@/components/profile/PlatformLogo';
import { platformOf } from '@/components/verify/ProfileChecks';
import { VerifiedTick } from '@/components/verify/VerifiedTick';
import { useCheckProfiles } from '@/hooks/useCheckProfiles';
import { useStudents } from '@/hooks/useStudents';
import { cohortLabel, compareProgram } from '@/lib/cohorts';
import { isVerified, linkedPlatforms, type Student } from '@/lib/students/types';
import { cn } from '@/lib/utils';

const route = getRouteApi('/verify');
const PAGE = 40;

const SHOW = [
  { id: undefined, label: 'To Check' },
  { id: 'done', label: 'Verified' },
  { id: 'all', label: 'Everyone' },
] as const;

export default function VerifyPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const set = (patch: Partial<typeof search>) =>
    navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true });
  const students = useStudents();
  const [limit, setLimit] = useState(PAGE);

  const all = useMemo(() => students.data?.students ?? [], [students.data]);
  const campuses = useMemo(() => [...new Set(all.map((row) => row.campus))].sort(), [all]);
  const inCampus = useMemo(
    () => all.filter((row) => !search.campus || row.campus === search.campus),
    [all, search.campus]
  );
  const batches = useMemo(
    () =>
      [...new Set(inCampus.map((row) => `${row.course}|${row.batch}`))]
        .map((key) => {
          const [course, batch] = key.split('|');
          return { key, course, batch };
        })
        .sort((a, b) => compareProgram(a.course, b.course) || b.batch.localeCompare(a.batch)),
    [inCampus]
  );
  const scoped = useMemo(
    () => inCampus.filter((row) => !search.batch || `${row.course}|${row.batch}` === search.batch),
    [inCampus, search.batch]
  );
  const linked = useMemo(() => scoped.filter((row) => linkedPlatforms(row).length), [scoped]);
  const verified = linked.filter(isVerified);
  const share = linked.length ? Math.round((100 * verified.length) / linked.length) : 0;
  const shown = useMemo(() => {
    const words = search.q?.trim().toLowerCase();
    return linked
      .filter((row) =>
        search.show === 'all' ? true : search.show === 'done' ? isVerified(row) : !isVerified(row)
      )
      .filter((row) => !words || row.name.toLowerCase().includes(words))
      .sort(
        (a, b) =>
          a.campus.localeCompare(b.campus) ||
          compareProgram(a.course, b.course) ||
          b.batch.localeCompare(a.batch) ||
          a.name.localeCompare(b.name)
      );
  }, [linked, search.show, search.q]);

  if (students.isPending) return <PageLoader variant="table" label="Loading students" />;
  if (students.isError) {
    return (
      <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
        {students.error.message}
      </p>
    );
  }

  const select =
    'w-full appearance-none truncate rounded-xl border border-white/20 bg-white/10 py-2.5 pr-9 pl-3 text-sm font-semibold text-white backdrop-blur hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white [&>option]:text-slate-900';

  return (
    <div className="space-y-5">
      <section className="from-brand-700 via-brand-800 to-brand-900 relative isolate overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-[0_20px_50px_-20px_rgb(16_38_70/0.6)] sm:p-7">
        <span aria-hidden className="grid-lines pointer-events-none absolute inset-0 -z-10" />
        <span
          aria-hidden
          className="aurora-orb pointer-events-none absolute -top-20 right-10 -z-10 size-72 rounded-full bg-sky-400/25 blur-3xl"
        />
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-brand-200 text-[11px] font-semibold tracking-[0.18em] uppercase">
              Coding Profiles
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
              <BlurText text="Verify Coding Profiles" />
              <VerifiedTick className="animate-pop size-7" />
            </h1>
            <p className="text-brand-100 blur-sub mt-1.5 text-sm">
              Open each student&rsquo;s profiles and check the usernames are really theirs. When
              every profile of a student is checked, they get the blue tick across Vertex.
            </p>
          </div>
          {/* Progress: students with every profile checked, of those with a profile. */}
          <div className="w-full rounded-2xl border border-white/15 bg-white/[0.07] p-4 backdrop-blur-sm sm:w-72">
            <p className="text-brand-200 text-[11px] font-semibold tracking-[0.16em] uppercase">
              Verified
            </p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold">
                <CountUp value={verified.length} />
              </span>
              <span className="text-brand-100 text-sm">
                of {linked.length.toLocaleString('en-IN')} students
              </span>
            </p>
            <span className="mt-2 block h-2 overflow-hidden rounded-full bg-white/15">
              <span
                className="bar-fill block h-full rounded-full bg-gradient-to-r from-sky-300 to-[var(--color-brand-300)] transition-[width] duration-700"
                style={{ width: `${share}%` }}
              />
            </span>
            <p className="text-brand-200 mt-1.5 text-xs">
              {share}% done
              {scoped.length > linked.length &&
                ` · ${(scoped.length - linked.length).toLocaleString('en-IN')} have not linked a profile yet`}
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-2 sm:max-w-xl sm:grid-cols-2">
          {campuses.length > 1 && (
            <label className="relative block">
              <span className="mb-1 block text-[11px] font-medium text-white/70">Campus</span>
              <select
                value={search.campus ?? ''}
                onChange={(event) =>
                  set({ campus: event.target.value || undefined, batch: undefined })
                }
                className={select}
              >
                <option value="">All Campuses</option>
                {campuses.map((campus) => (
                  <option key={campus}>{campus}</option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 bottom-3 size-4 text-white/70"
                aria-hidden
              />
            </label>
          )}
          <label className="relative block">
            <span className="mb-1 block text-[11px] font-medium text-white/70">Batch</span>
            <select
              value={search.batch ?? ''}
              onChange={(event) => set({ batch: event.target.value || undefined })}
              className={select}
            >
              <option value="">All Batches</option>
              {batches.map((item) => (
                <option key={item.key} value={item.key}>
                  {cohortLabel(item.course, item.batch)}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 bottom-3 size-4 text-white/70"
              aria-hidden
            />
          </label>
        </div>
      </section>

      {!all.some((row) => row.canCheck) && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Verifying switches on once the database update for profile checks is applied. The profiles
          below can already be opened and looked through.
        </p>
      )}

      <section className="shadow-card bg-surface rounded-2xl border border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-3 sm:px-4">
          <nav
            aria-label="Show"
            className="flex gap-1 rounded-full bg-slate-100 p-1 dark:bg-slate-800"
          >
            {SHOW.map((item) => {
              const on = search.show === item.id;
              const count =
                item.id === 'done'
                  ? verified.length
                  : item.id === 'all'
                    ? linked.length
                    : linked.length - verified.length;
              return (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    set({ show: item.id });
                    setLimit(PAGE);
                  }}
                  className={cn(
                    'relative isolate rounded-full px-3.5 py-1.5 text-sm font-semibold',
                    on ? 'text-brand-800 dark:text-white' : 'text-slate-500 hover:text-slate-800'
                  )}
                >
                  {on && (
                    <ActivePill
                      id="verify-show"
                      className="bg-surface shadow-[0_1px_3px_rgb(15_23_42/0.12)] dark:bg-slate-700"
                    />
                  )}
                  {item.label}{' '}
                  <span className="text-xs font-medium text-slate-400 tabular-nums">
                    {count.toLocaleString('en-IN')}
                  </span>
                </button>
              );
            })}
          </nav>
          <label className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              value={search.q ?? ''}
              onChange={(event) => set({ q: event.target.value || undefined })}
              placeholder="Find a student"
              aria-label="Find a student"
              className="bg-surface focus:border-brand-500 w-full rounded-full border border-slate-200 py-2 pr-3 pl-9 text-sm outline-none"
            />
          </label>
        </div>

        {shown.length ? (
          <ul className="cascade divide-y divide-slate-100 dark:divide-slate-800">
            {shown.slice(0, limit).map((student) => (
              <StudentRow key={student.id} student={student} />
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <VerifiedTick className="size-10" />
            <p className="font-semibold">
              {search.show === undefined && linked.length
                ? 'Every student here is verified.'
                : 'No students here.'}
            </p>
            <p className="text-sm text-slate-500">
              Change the campus or batch, or look at everyone.
            </p>
          </div>
        )}
        {shown.length > limit && (
          <div className="border-t border-slate-100 p-3 text-center">
            <button
              type="button"
              onClick={() => setLimit((current) => current + PAGE * 2)}
              className="text-brand-700 rounded-full border border-slate-200 px-4 py-1.5 text-sm font-semibold"
            >
              Show More ({(shown.length - limit).toLocaleString('en-IN')} left)
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

/** One student: their profiles to open, and Verify (every unchecked one) or Undo. */
function StudentRow({ student }: { student: Student }) {
  const check = useCheckProfiles();
  const linked = linkedPlatforms(student);
  const pending = linked.filter((platform) => !student.verified?.[platform]);
  const done = isVerified(student);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3 py-3 sm:px-4">
      <Link
        to="/s/$slug"
        params={{ slug: student.slug }}
        className="group flex min-w-0 flex-1 basis-56 items-center gap-3"
      >
        <StudentPhoto name={student.name} slug={student.slug} className="size-10" />
        <span className="min-w-0">
          <span className="flex items-center gap-1 font-semibold text-slate-900 group-hover:underline">
            <span className="truncate">{student.name}</span>
            {done && <VerifiedTick className="animate-pop" />}
          </span>
          <span className="block truncate text-xs text-slate-500">
            {cohortLabel(student.course, student.batch)} · {student.campus}
          </span>
        </span>
      </Link>
      <span className="flex flex-[2] basis-72 flex-wrap gap-1.5">
        {linked.map((id) => {
          const platform = platformOf(id);
          const handle = student.handles[id]!;
          const checked = student.verified?.[id];
          return (
            <a
              key={id}
              href={platform.profileUrl(handle)}
              target="_blank"
              rel="noreferrer"
              title={`Open ${handle} on ${platform.name}${checked ? ' (verified)' : ''}`}
              className={cn(
                'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-slate-50 dark:hover:bg-slate-800',
                checked
                  ? 'border-brand-300 text-brand-800 dark:border-brand-700 dark:text-brand-200'
                  : 'border-slate-200 text-slate-700 dark:text-slate-200'
              )}
            >
              <PlatformLogo platform={id} className="size-3.5" />
              <span className="truncate">{handle}</span>
              {checked ? (
                <VerifiedTick title={`${platform.name} verified`} className="size-3.5" />
              ) : (
                <ExternalLink className="size-3 text-slate-400" aria-hidden />
              )}
            </a>
          );
        })}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        {check.isError && (
          <span role="alert" className="text-xs text-red-600">
            {check.error.message}
          </span>
        )}
        {!student.canCheck ? null : done ? (
          <button
            type="button"
            disabled={check.isPending}
            onClick={() => check.mutate({ slug: student.slug, platforms: linked, verified: false })}
            title="Take the checks back"
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60 dark:text-slate-300"
          >
            {check.isPending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Undo2 className="size-3.5" aria-hidden />
            )}
            Undo
          </button>
        ) : (
          <button
            type="button"
            disabled={check.isPending}
            onClick={() => check.mutate({ slug: student.slug, platforms: pending, verified: true })}
            className="bg-brand-700 hover:bg-brand-800 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
          >
            {check.isPending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : pending.length > 1 ? (
              <CheckCheck className="size-3.5" aria-hidden />
            ) : (
              <ShieldCheck className="size-3.5" aria-hidden />
            )}
            {pending.length > 1 ? `Verify All ${pending.length}` : 'Verify'}
          </button>
        )}
      </span>
    </li>
  );
}
