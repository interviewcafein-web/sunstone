// The Home feed: what students did, newest first, as posts (X / LinkedIn style). Events from
// api/timeline.ts are grouped into posts: a student's commits to one repository in a day are one
// post, as are the problems they solved on one platform in a day.

import { Fragment, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Award,
  BadgeCheck,
  BookOpenCheck,
  BriefcaseBusiness,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FolderGit2,
  GitCommitHorizontal,
  Globe,
  GraduationCap,
  Loader2,
  Medal,
  PartyPopper,
  Rocket,
  Star,
  TrendingDown,
  TrendingUp,
  UserRound,
  type LucideIcon,
} from 'lucide-react';

import { StudentPhoto } from '@/components/common/StudentPhoto';
import { PlatformLogo } from '@/components/profile/PlatformLogo';
import {
  dayHeading,
  platformName,
  relativeTime,
  useTimeline,
  type TimelineEvent,
  type TimelineFilters,
} from '@/lib/timeline';
import { cn } from '@/lib/utils';

// --- Grouping ------------------------------------------------------------------------------------

export interface Post {
  id: string;
  kind: TimelineEvent['kind'];
  at: string;
  student: TimelineEvent['student'];
  /** The events this post stands for, newest first. */
  events: TimelineEvent[];
}

/** One student's events grouped per day: commits to one repo, problems on one platform. */
const GROUPED = new Set(['commit', 'solved', 'practice']);
/** Several students' events grouped: the same company's offers, or a campus's mock test. */
const SHARED = new Set(['offer', 'internship', 'mock']);

/** The different students in a post, in the order they appear. */
export const studentsOf = (post: Post) => [
  ...new Map(post.events.map((event) => [event.student.slug, event.student])).values(),
];

export function toPosts(events: TimelineEvent[]): Post[] {
  const posts: Post[] = [];
  const open = new Map<string, Post>();
  const seen = new Set<string>();
  for (const event of events) {
    // The same item can come twice (pages overlap, or a project deployed again): once is enough;
    // a repository's newest deployment is the one that counts.
    const once = event.kind === 'deploy' ? `deploy|${event.student.slug}|${event.title}` : event.id;
    if (seen.has(once)) continue;
    seen.add(once);
    const day = new Date(event.at).toDateString();
    const key = SHARED.has(event.kind)
      ? [
          event.kind,
          event.title ?? '',
          event.kind === 'mock' ? event.student.campus : '',
          day,
        ].join('|')
      : GROUPED.has(event.kind)
        ? [
            event.student.slug,
            event.kind,
            event.platform ?? '',
            event.kind === 'commit' ? event.title : '',
            day,
          ].join('|')
        : event.id;
    const post = open.get(key);
    if (post) {
      post.events.push(event);
    } else {
      const next = {
        id: event.id,
        kind: event.kind,
        at: event.at,
        student: event.student,
        events: [event],
      };
      open.set(key, next);
      posts.push(next);
    }
  }
  return posts;
}

// --- Looks ---------------------------------------------------------------------------------------

interface Look {
  icon: LucideIcon;
  /** The small line above the name, as X shows "reposted". */
  label: string;
  tone: string;
}

const LOOKS: Partial<Record<TimelineEvent['kind'], Look>> = {
  commit: { icon: GitCommitHorizontal, label: 'Pushed Code', tone: 'text-slate-700' },
  deploy: { icon: Rocket, label: 'Launched a Project', tone: 'text-violet-600' },
  repo: { icon: FolderGit2, label: 'New Project', tone: 'text-sky-600' },
  solved: { icon: CheckCircle2, label: 'Solved', tone: 'text-emerald-600' },
  progress: { icon: TrendingUp, label: 'Coding Progress', tone: 'text-emerald-600' },
  rating: { icon: TrendingUp, label: 'Rating Change', tone: 'text-amber-600' },
  contest: { icon: Medal, label: 'Contest', tone: 'text-amber-600' },
  certificate: { icon: BadgeCheck, label: 'Certificate', tone: 'text-sky-600' },
  week: { icon: TrendingUp, label: 'Weekly Activity', tone: 'text-slate-500' },
  mock: {
    icon: ClipboardCheck,
    label: 'PRIME Mock Test',
    tone: 'text-brand-700 dark:text-brand-300',
  },
  practice: {
    icon: BookOpenCheck,
    label: 'PRIME Practice',
    tone: 'text-brand-700 dark:text-brand-300',
  },
  amcat: { icon: Award, label: 'AMCAT', tone: 'text-indigo-600' },
  offer: { icon: PartyPopper, label: 'Placed', tone: 'text-amber-600' },
  internship: { icon: BriefcaseBusiness, label: 'Internship', tone: 'text-amber-600' },
  exam: { icon: GraduationCap, label: 'Exam Results', tone: 'text-rose-600' },
};

const LANGUAGE_COLORS: Record<string, string> = {
  JavaScript: '#f1e05a',
  TypeScript: '#3178c6',
  Python: '#3572A5',
  Java: '#b07219',
  'C++': '#f34b7d',
  C: '#555555',
  'C#': '#178600',
  HTML: '#e34c26',
  CSS: '#563d7c',
  'Jupyter Notebook': '#DA5B0B',
  Go: '#00ADD8',
  Kotlin: '#A97BFF',
  Dart: '#00B4AB',
  PHP: '#4F5D95',
  Rust: '#dea584',
  Swift: '#F05138',
};

export const languageColor = (name?: string) => (name && LANGUAGE_COLORS[name]) || '#94a3b8';

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;

const host = (url?: string) => {
  try {
    return url ? new URL(url).host.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
};

const scoreColor = (pct?: number | null) =>
  pct == null
    ? 'text-slate-500'
    : pct >= 65
      ? 'text-emerald-600'
      : pct >= 40
        ? 'text-amber-600'
        : 'text-red-600';

const DIFFICULTY: Record<string, string> = {
  easy: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  medium: 'bg-amber-50 text-amber-700 ring-amber-200',
  hard: 'bg-red-50 text-red-700 ring-red-200',
};

function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 truncate rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200/70',
        className
      )}
    >
      {children}
    </span>
  );
}

function Language({ name }: { name?: string }) {
  if (!name) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
      <span className="size-2.5 rounded-full" style={{ background: languageColor(name) }} />
      {name}
    </span>
  );
}

/** A framed box under the text, as a link preview on X. */
function Embed({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('mt-2.5 overflow-hidden rounded-2xl border border-slate-200', className)}>
      {children}
    </div>
  );
}

function Out({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="hover:text-brand-700 font-semibold text-slate-900 hover:underline"
    >
      {children}
    </a>
  );
}

// --- One post ------------------------------------------------------------------------------------

function Body({ post }: { post: Post }) {
  const [first] = post.events;
  const e = first.extra;
  const platform = platformName(first.platform);
  const n = post.events.length;

  const people = studentsOf(post);
  if (people.length > 1 && (post.kind === 'offer' || post.kind === 'internship')) {
    return (
      <>
        <p>
          {people.length} students {post.kind === 'offer' ? 'got placed at' : 'got internships at'}{' '}
          <b className="text-slate-900">{first.title}</b> 🎉
        </p>
        <Embed className="relative bg-gradient-to-br from-amber-50 via-white to-emerald-50">
          <span aria-hidden className="absolute -top-3 right-4 text-5xl opacity-20">
            🎉
          </span>
          <p className="px-4 pt-3.5 text-xs font-semibold tracking-[0.16em] text-amber-700 uppercase">
            {post.kind === 'offer' ? 'Job Offers' : 'Internships'} · {first.title}
          </p>
          <ul className="divide-y divide-amber-100/70 px-4 pb-2">
            {post.events.slice(0, 8).map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-2">
                <StudentPhoto
                  name={item.student.name}
                  slug={item.student.slug}
                  photo={item.student.photo}
                  className="size-8"
                />
                <div className="min-w-0 flex-1">
                  <Link
                    to="/s/$slug"
                    params={{ slug: item.student.slug }}
                    className="block truncate text-sm font-semibold text-slate-900 hover:underline"
                  >
                    {item.student.name}
                  </Link>
                  <p className="truncate text-xs text-slate-500">
                    {[item.extra.designation, item.student.campus].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {item.value ? (
                  <Pill className="bg-emerald-100 text-emerald-800 ring-emerald-200">
                    ₹{item.value} LPA
                  </Pill>
                ) : null}
              </li>
            ))}
          </ul>
          {post.events.length > 8 && (
            <p className="px-4 pb-3 text-xs text-slate-500">+{post.events.length - 8} more</p>
          )}
        </Embed>
      </>
    );
  }
  if (people.length > 1 && post.kind === 'mock') {
    const scored = post.events
      .filter((item) => item.value != null)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    const average = scored.length
      ? Math.round(scored.reduce((sum, item) => sum + (item.value ?? 0), 0) / scored.length)
      : null;
    const bands = [
      { label: '75%+', test: (v: number) => v >= 75, color: 'bg-emerald-500' },
      { label: '50–74%', test: (v: number) => v >= 50 && v < 75, color: 'bg-amber-400' },
      { label: 'Under 50%', test: (v: number) => v < 50, color: 'bg-red-400' },
    ].map((band) => ({ ...band, n: scored.filter((item) => band.test(item.value ?? 0)).length }));
    return (
      <>
        <p>
          {people.length} students at {first.student.campus} took the PRIME Mock Test{' '}
          <b className="text-slate-900">{first.title}</b>
        </p>
        <Embed className="p-3.5">
          <div className="flex items-center gap-4">
            <div>
              <p className={cn('text-3xl font-extrabold tabular-nums', scoreColor(average))}>
                {average == null ? '—' : `${average}%`}
              </p>
              <p className="text-xs text-slate-500">average</p>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                {bands.map((band) =>
                  band.n ? (
                    <span key={band.label} className={band.color} style={{ flex: band.n }} />
                  ) : null
                )}
              </div>
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
                {bands.map((band) => (
                  <span key={band.label}>
                    {band.label}: <b className="text-slate-700">{band.n}</b>
                  </span>
                ))}
              </p>
            </div>
          </div>
          {scored.length > 0 && (
            <ol className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
              {scored.slice(0, 3).map((item, index) => (
                <li key={item.id} className="flex items-center gap-2.5 text-sm">
                  <span className="w-5 text-center">{['🥇', '🥈', '🥉'][index]}</span>
                  <Link
                    to="/s/$slug"
                    params={{ slug: item.student.slug }}
                    className="min-w-0 flex-1 truncate font-semibold text-slate-800 hover:underline"
                  >
                    {item.student.name}
                  </Link>
                  <span className={cn('font-bold tabular-nums', scoreColor(item.value))}>
                    {item.value}%
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Embed>
      </>
    );
  }

  switch (post.kind) {
    case 'commit': {
      const added = post.events.reduce((sum, item) => sum + Number(item.extra.additions ?? 0), 0);
      const removed = post.events.reduce((sum, item) => sum + Number(item.extra.deletions ?? 0), 0);
      return (
        <>
          <p>
            Pushed {plural(n, 'commit')} to <Out href={e.repoUrl}>{first.title}</Out>
            {e.branch && <span className="text-slate-500"> on {e.branch}</span>}
          </p>
          <Embed className="border-[#1e293b] bg-[#0b1220] text-[#e2e8f0]">
            <ul className="divide-y divide-white/10 font-mono text-[12.5px]">
              {post.events.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-center gap-3 px-3.5 py-2">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 text-sky-300 hover:underline"
                  >
                    {item.id.split(':').at(-1)?.slice(0, 7)}
                  </a>
                  <span className="min-w-0 flex-1 truncate">
                    {item.extra.message || 'No message'}
                  </span>
                  <span className="shrink-0 text-[11px]">
                    <span className="text-emerald-400">+{Number(item.extra.additions ?? 0)}</span>{' '}
                    <span className="text-red-400">−{Number(item.extra.deletions ?? 0)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3 border-t border-white/10 px-3.5 py-2 text-[11px] text-[#94a3b8]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: languageColor(e.language) }}
                />
                {e.language ?? 'Code'}
              </span>
              <span>
                <span className="text-emerald-400">+{added.toLocaleString('en-IN')}</span> /{' '}
                <span className="text-red-400">−{removed.toLocaleString('en-IN')}</span> lines
              </span>
              {n > 5 && <span>+{n - 5} more commits</span>}
            </div>
          </Embed>
        </>
      );
    }
    case 'deploy': {
      const url = first.url ?? e.live;
      return (
        <>
          <p>
            Deployed <Out href={e.repoUrl}>{first.title}</Out> and it is live 🚀
          </p>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="group mt-2.5 block overflow-hidden rounded-2xl border border-slate-200 transition hover:border-violet-300"
          >
            <div className="relative h-28 overflow-hidden bg-gradient-to-br from-violet-600 via-indigo-600 to-sky-500 p-4 text-white">
              <span
                aria-hidden
                className="absolute -right-6 -bottom-8 size-36 rounded-full bg-white/10"
              />
              <span
                aria-hidden
                className="absolute right-16 -top-10 size-24 rounded-full bg-white/10"
              />
              <p className="relative text-[11px] font-semibold tracking-[0.18em] uppercase opacity-80">
                {e.environment === 'github-pages'
                  ? 'GitHub Pages'
                  : (e.environment ?? 'Deployment')}
              </p>
              <p className="relative mt-1 truncate text-xl font-bold">{first.title}</p>
              <p className="relative mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold">
                <span className="size-1.5 rounded-full bg-emerald-300" /> Live
              </p>
            </div>
            <div className="flex items-center gap-2 px-3.5 py-2.5">
              <Globe className="size-4 shrink-0 text-slate-400" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-sm text-slate-600 group-hover:text-violet-700">
                {host(url)}
              </span>
              <Language name={e.language} />
            </div>
            {e.description && (
              <p className="line-clamp-2 border-t border-slate-100 px-3.5 py-2 text-sm text-slate-600">
                {e.description}
              </p>
            )}
          </a>
        </>
      );
    }
    case 'repo':
      return (
        <>
          <p>
            Started a new project, <Out href={first.url}>{first.title}</Out>
          </p>
          <Embed className="p-3.5">
            <p className="flex items-center gap-2 font-semibold text-slate-900">
              <FolderGit2 className="size-4 text-sky-600" aria-hidden />
              {first.title}
            </p>
            {e.description && (
              <p className="mt-1 line-clamp-2 text-sm text-slate-600">{e.description}</p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Language name={e.language} />
              {e.stars ? (
                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Star className="size-3.5" aria-hidden /> {e.stars}
                </span>
              ) : null}
              {e.live && (
                <a
                  href={e.live}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:underline"
                >
                  <Globe className="size-3.5" aria-hidden /> {host(e.live)}
                </a>
              )}
            </div>
          </Embed>
        </>
      );
    case 'solved':
      return (
        <>
          <p>
            {n === 1 ? (
              <>
                Solved <Out href={first.url}>{first.title}</Out> on {platform}
              </>
            ) : (
              <>
                Solved {plural(n, 'problem')} on {platform}
              </>
            )}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {post.events.slice(0, n === 1 ? 0 : 6).map((item) => (
              <a key={item.id} href={item.url} target="_blank" rel="noreferrer">
                <Pill className="hover:bg-slate-200">{item.title}</Pill>
              </a>
            ))}
            {n > 6 && <Pill>+{n - 6} more</Pill>}
            {[...new Set(post.events.map((item) => item.extra.difficulty).filter(Boolean))].map(
              (level) => (
                <Pill key={level} className={DIFFICULTY[String(level).toLowerCase()]}>
                  {level}
                </Pill>
              )
            )}
            {e.language && <Pill>{e.language}</Pill>}
          </div>
        </>
      );
    case 'progress': {
      const gained = (first.value ?? 0) - Number(e.before ?? first.value ?? 0);
      return (
        <p>
          {first.platform === 'github'
            ? `Added ${plural(gained, 'contribution')} on GitHub`
            : `Solved ${plural(gained, 'more problem', 'more problems')} on ${platform}`}
          <span className="text-slate-500">
            {' '}
            · {Number(e.before).toLocaleString('en-IN')} →{' '}
            {(first.value ?? 0).toLocaleString('en-IN')}
          </span>
        </p>
      );
    }
    case 'rating': {
      const up = (first.value ?? 0) >= Number(e.before ?? 0);
      const Icon = up ? TrendingUp : TrendingDown;
      return (
        <p className="flex flex-wrap items-center gap-1.5">
          {platform} rating {up ? 'up' : 'down'} to{' '}
          <b className="text-slate-900">{Math.round(first.value ?? 0)}</b>
          <span
            className={cn(
              'inline-flex items-center gap-1 text-sm font-semibold',
              up ? 'text-emerald-600' : 'text-red-600'
            )}
          >
            <Icon className="size-4" aria-hidden />
            {up ? '+' : ''}
            {Math.round((first.value ?? 0) - Number(e.before ?? 0))}
          </span>
        </p>
      );
    }
    case 'contest':
      return (
        <>
          <p>
            Competed in <b className="text-slate-900">{first.title}</b> on {platform}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {first.value != null && <Pill>Rating {Math.round(first.value)}</Pill>}
            {e.rank && <Pill>Rank {Number(e.rank).toLocaleString('en-IN')}</Pill>}
          </div>
        </>
      );
    case 'certificate':
      return (
        <p>
          Earned the <Out href={first.url}>{first.title}</Out> certificate on {platform} 🏅
        </p>
      );
    case 'week':
      return (
        <p>
          {first.platform === 'github'
            ? `Made ${plural(first.value ?? 0, 'contribution')} on GitHub last week`
            : `Made ${plural(first.value ?? 0, 'submission')} on ${platform} in a week`}
          {e.total != null && (
            <span className="text-slate-500">
              {' '}
              · {Number(e.total).toLocaleString('en-IN')}{' '}
              {first.platform === 'github' ? 'this year' : 'solved in all'}
            </span>
          )}
        </p>
      );
    case 'mock':
    case 'amcat':
      return (
        <>
          <p>
            {post.kind === 'mock' ? 'Took the PRIME Mock Test' : 'Took AMCAT,'}{' '}
            <b className="text-slate-900">{first.title}</b>
          </p>
          <Embed className="flex items-center gap-4 p-3.5">
            <span className={cn('text-3xl font-extrabold tabular-nums', scoreColor(first.value))}>
              {first.value == null ? '—' : `${first.value}%`}
            </span>
            <div className="min-w-0 flex-1 space-y-1.5">
              {post.kind === 'amcat' && Array.isArray(e.sections) ? (
                e.sections.slice(0, 4).map((section: any) => {
                  const pct = section?.total
                    ? Math.round((100 * section.score) / section.total)
                    : null;
                  return (
                    <div key={section.name} className="flex items-center gap-2 text-xs">
                      <span className="w-28 truncate text-slate-600">{section.name}</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <span
                          className="bar-fill block h-full rounded-full bg-indigo-500"
                          style={{ width: `${pct ?? 0}%` }}
                        />
                      </span>
                      <span className="w-9 text-right tabular-nums">{pct ?? '—'}</span>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-slate-600">
                  {first.value == null
                    ? 'Not graded yet'
                    : e.marks != null && e.max != null
                      ? `${Number(e.marks)} of ${Number(e.max)} marks`
                      : 'Score'}
                </p>
              )}
            </div>
          </Embed>
        </>
      );
    case 'practice': {
      const tasks = post.events.reduce((sum, item) => sum + item.count, 0);
      const names = [
        ...new Set(post.events.flatMap((item) => (item.extra.names ?? []) as string[])),
      ];
      return (
        <>
          <p>
            Completed {plural(tasks, 'practice task')} in PRIME
            {first.value != null && (
              <span className={cn('font-semibold', scoreColor(first.value))}>
                {' '}
                · {first.value}% average
              </span>
            )}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {names.slice(0, 4).map((name) => (
              <Pill key={name}>{name}</Pill>
            ))}
            {tasks > Math.min(4, names.length) && names.length > 0 && (
              <Pill>+{tasks - Math.min(4, names.length)} more</Pill>
            )}
          </div>
        </>
      );
    }
    case 'offer':
    case 'internship':
      return (
        <>
          <p>
            {post.kind === 'offer' ? 'Got placed at' : 'Got an internship at'}{' '}
            <b className="text-slate-900">{first.title}</b> 🎉
          </p>
          <Embed className="relative overflow-hidden bg-gradient-to-br from-amber-50 via-white to-emerald-50 p-4">
            <span aria-hidden className="absolute -top-3 right-4 text-5xl opacity-20">
              🎉
            </span>
            <p className="text-xs font-semibold tracking-[0.16em] text-amber-700 uppercase">
              {post.kind === 'offer' ? 'Job Offer' : 'Internship'}
            </p>
            <p className="mt-1 text-lg font-bold text-slate-900">{first.title}</p>
            {e.designation && <p className="text-sm text-slate-600">{e.designation}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {first.value ? (
                <Pill className="bg-emerald-100 text-emerald-800 ring-emerald-200">
                  ₹{first.value} LPA
                </Pill>
              ) : null}
              {post.kind === 'internship' && e.stipend ? (
                <Pill>₹{Number(e.stipend).toLocaleString('en-IN')}/month</Pill>
              ) : null}
              {e.months ? <Pill>{e.months} months</Pill> : null}
              {e.withdrawn && (
                <Pill className="bg-red-50 text-red-700 ring-red-200">Withdrawn</Pill>
              )}
            </div>
          </Embed>
        </>
      );
    case 'exam': {
      const subjects = ((e.subjects ?? []) as { subject: string; pct: number | null }[]).filter(
        (subject) => subject.pct != null
      );
      return (
        <>
          <p>
            Got <b className="text-slate-900">{first.title ?? 'exam'}</b> marks
            {first.value != null && (
              <span className={cn('font-semibold', scoreColor(first.value))}>
                {' '}
                · {first.value}% average
              </span>
            )}
          </p>
          {subjects.length > 0 && (
            <Embed className="space-y-1.5 p-3.5">
              {subjects.slice(0, 5).map((subject) => (
                <div key={subject.subject} className="flex items-center gap-2 text-xs">
                  <span className="w-40 truncate text-slate-600">{subject.subject}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <span
                      className="bar-fill block h-full rounded-full bg-rose-400"
                      style={{ width: `${subject.pct}%` }}
                    />
                  </span>
                  <span className="w-9 text-right tabular-nums">{subject.pct}%</span>
                </div>
              ))}
              {subjects.length > 5 && (
                <p className="text-xs text-slate-500">+{subjects.length - 5} more subjects</p>
              )}
            </Embed>
          )}
        </>
      );
    }
    default:
      return <p>{first.title}</p>;
  }
}

/** Where the post's own link goes: the repo, the live site, the problem, the platform. */
function external(post: Post): { href: string; label: string } | null {
  const [first] = post.events;
  const e = first.extra;
  if (post.kind === 'commit') return e.repoUrl ? { href: e.repoUrl, label: 'Repository' } : null;
  if (post.kind === 'deploy' || post.kind === 'repo') {
    const live = post.kind === 'deploy' ? (first.url ?? e.live) : e.live;
    return live
      ? { href: live, label: 'Live Site' }
      : first.url
        ? { href: first.url, label: 'GitHub' }
        : null;
  }
  if (first.url && post.events.length === 1) return { href: first.url, label: 'Open' };
  return null;
}

export function PostCard({ post, compact }: { post: Post; compact?: boolean }) {
  const look = LOOKS[post.kind] ?? { icon: UserRound, label: 'Activity', tone: 'text-slate-500' };
  const Icon = look.icon;
  const [first] = post.events;
  const link = external(post);
  const people = studentsOf(post);
  const many = people.length > 1;
  return (
    <article className="flex gap-3 px-5 py-4 transition-colors hover:bg-slate-50/70">
      <div className="flex w-11 shrink-0 flex-col items-center">
        {many ? (
          <span className="relative block size-11" aria-hidden>
            {people.slice(0, 3).map((person, index) => (
              <StudentPhoto
                key={person.slug}
                name={person.name}
                slug={person.slug}
                photo={person.photo}
                className={cn(
                  'border-surface absolute size-7 border-2 ring-0',
                  ['top-0 left-0', 'top-0 right-0', 'bottom-0 left-2'][index]
                )}
              />
            ))}
          </span>
        ) : (
          <Link to="/s/$slug" params={{ slug: post.student.slug }} aria-label={post.student.name}>
            <StudentPhoto
              name={post.student.name}
              slug={post.student.slug}
              photo={post.student.photo}
              className="size-11"
            />
          </Link>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('flex items-center gap-1.5 text-xs font-semibold', look.tone)}>
          {first.platform ? (
            <PlatformLogo platform={first.platform} className="size-3.5" />
          ) : (
            <Icon className="size-3.5" aria-hidden />
          )}
          {look.label}
        </p>
        <div className="flex min-w-0 items-baseline gap-1.5 text-sm">
          <Link
            to="/s/$slug"
            params={{ slug: post.student.slug }}
            className="truncate font-bold text-slate-900 hover:underline"
          >
            {post.student.name}
          </Link>
          {many && (
            <span className="shrink-0 font-bold text-slate-900">
              and {people.length - 1} other{people.length > 2 ? 's' : ''}
            </span>
          )}
          <span className="shrink-0 text-slate-400">·</span>
          <time
            dateTime={post.at}
            title={new Date(post.at).toLocaleString('en-IN')}
            className="shrink-0 text-slate-500"
          >
            {relativeTime(post.at)}
          </time>
        </div>
        {!compact && (
          <p className="truncate text-xs text-slate-500">
            {many
              ? first.student.campus
              : [
                  post.student.campus,
                  [
                    post.student.course,
                    post.student.batch !== 'Not specified' ? post.student.batch : '',
                  ]
                    .join(' ')
                    .trim(),
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
        )}
        <div className="mt-1.5 text-[15px] leading-snug text-slate-800">
          <Body post={post} />
        </div>
        <div className="mt-2.5 flex items-center gap-5 text-xs text-slate-500">
          {!many && (
            <Link
              to="/s/$slug"
              params={{ slug: post.student.slug }}
              className="hover:text-brand-700 inline-flex items-center gap-1.5"
            >
              <UserRound className="size-4" aria-hidden />
              Profile
            </Link>
          )}
          {link && !many && (
            <a
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className="hover:text-brand-700 inline-flex items-center gap-1.5"
            >
              {link.label === 'Live Site' ? (
                <Globe className="size-4" aria-hidden />
              ) : (
                <ExternalLink className="size-4" aria-hidden />
              )}
              {link.label}
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

// --- The feed ------------------------------------------------------------------------------------

export function Feed({
  filters,
  compact,
  empty = 'Nothing here yet for these filters.',
}: {
  filters: TimelineFilters;
  /** Leave out the campus line (one student's own feed). */
  compact?: boolean;
  empty?: string;
}) {
  const query = useTimeline(filters);
  const events = useMemo(
    () => query.data?.pages.flatMap((page) => page.events) ?? [],
    [query.data]
  );
  const posts = useMemo(() => toPosts(events), [events]);

  // Load the next page as the end of the list comes into view.
  const end = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    const element = end.current;
    if (!element || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '600px' }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (query.isPending) {
    return (
      <div className="divide-y divide-slate-100" aria-busy>
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex gap-3 px-4 py-4">
            <span className="skeleton size-11 rounded-full" />
            <div className="flex-1 space-y-2">
              <span className="skeleton block h-3 w-32 rounded" />
              <span className="skeleton block h-3 w-3/4 rounded" />
              <span className="skeleton block h-20 w-full rounded-2xl" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="p-5 text-sm text-red-700">
        {query.error.message}{' '}
        <button type="button" onClick={() => query.refetch()} className="font-semibold underline">
          Try Again
        </button>
      </div>
    );
  }
  if (!posts.length) return <p className="p-8 text-center text-sm text-slate-500">{empty}</p>;

  return (
    <div>
      {/* #13 Posts cascade in; a new one at the top slides in the same way. */}
      <div className="cascade">
        {posts.map((post, index) => {
          const day = dayHeading(post.at);
          const newDay = index === 0 || dayHeading(posts[index - 1].at) !== day;
          return (
            <Fragment key={post.id}>
              {newDay && (
                <div className="flex items-center gap-3 border-y border-slate-100 bg-slate-50/80 px-5 py-1.5 text-[11px] font-bold tracking-[0.14em] text-slate-500 uppercase">
                  {day}
                </div>
              )}
              <div className={cn(!newDay && 'border-t border-slate-100')}>
                <PostCard post={post} compact={compact} />
              </div>
            </Fragment>
          );
        })}
      </div>
      <div ref={end} className="flex justify-center p-5 text-sm text-slate-500">
        {isFetchingNextPage ? (
          <Loader2 className="size-5 animate-spin" aria-label="Loading more" />
        ) : hasNextPage ? (
          <button
            type="button"
            onClick={() => fetchNextPage()}
            className="text-brand-700 font-semibold hover:underline"
          >
            Show More
          </button>
        ) : (
          'You are all caught up.'
        )}
      </div>
    </div>
  );
}
