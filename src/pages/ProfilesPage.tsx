import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, getRouteApi } from '@tanstack/react-router';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  Activity,
  Award,
  CalendarCheck,
  Check,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Code2,
  FileDown,
  IdCard,
  LayoutGrid,
  Link2,
  Loader2,
  NotebookPen,
  Pencil,
} from 'lucide-react';

import {
  StudentAssessments,
  type StudentSection,
} from '@/components/assessments/StudentAssessments';
import { ProfileChecks } from '@/components/verify/ProfileChecks';
import { VerifiedTick } from '@/components/verify/VerifiedTick';
import { Avatar } from '@/components/common/Avatar';
import { CodingOverview } from '@/components/coding/CodingOverview';
import { PlatformPanel } from '@/components/coding/PlatformPanel';
import { Card, formatNumber } from '@/components/coding/ui';
import { HandleForm } from '@/components/profile/HandleForm';
import { PlatformLogo } from '@/components/profile/PlatformLogo';
import { StatusTags } from '@/components/students/StatusTags';
import { Feed } from '@/components/home/Feed';
import { useCodingProfiles } from '@/hooks/useCodingProfiles';
import { useTour } from '@/hooks/useTour';
import { useStudents } from '@/hooks/useStudents';
import { useStudentAssessments, useStudentMetrics } from '@/lib/assessments';
import { PlacementCard } from '@/components/students/PlacementCard';
import { buildInsights, groupStats } from '@/lib/insights';
import { assessStudent, type StudentAssessment } from '@/lib/recommendations';
import { StudentGuidance } from '@/components/insights/StudentGuidance';
import { useInsightRows } from '@/hooks/useInsightRows';
import { useSession } from '@/lib/session';
import {
  ProfileError,
  type CodingProfile,
  type Handles,
  type Platform,
  type PlatformId,
} from '@/lib/coding-profiles/types';
import { isVerified, type Student } from '@/lib/students/types';
import { cn } from '@/lib/utils';
import { InlineLoader } from '@/components/common/PageLoader';

const route = getRouteApi('/profile');

type Tab = 'overview' | PlatformId;
export type Category = 'timeline' | 'coding' | 'assessments' | 'attendance';

const CATEGORIES: { id: Category; label: string; hint: string; icon: typeof LayoutGrid }[] = [
  {
    id: 'timeline',
    label: 'Timeline',
    hint: 'Everything they did, newest first',
    icon: Activity,
  },
  { id: 'coding', label: 'Coding', hint: 'LeetCode, GeeksforGeeks, GitHub and more', icon: Code2 },
  {
    id: 'assessments',
    label: 'Assessments',
    hint: 'PRIME Mock Tests, internal exams, AMCAT',
    icon: ClipboardList,
  },
  {
    id: 'attendance',
    label: 'Attendance',
    hint: 'Classes, week by week and by subject',
    icon: CalendarCheck,
  },
];

const ASSESSMENT_TABS: { id: StudentSection; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'tests', label: 'PRIME Mock Tests', icon: ClipboardCheck },
  { id: 'amcat', label: 'AMCAT', icon: Award },
  { id: 'exams', label: 'Exams', icon: NotebookPen },
];

export default function ProfilesPage() {
  const { name, ...handles } = route.useSearch();
  const navigate = route.useNavigate();

  // Campus and batch are not in the link; find this student in the sheet for the breadcrumb.
  const students = useStudents();
  const student = name
    ? students.data?.students.find(
        (candidate) =>
          candidate.name.toLowerCase() === name.toLowerCase() &&
          Object.entries(handles).some(
            ([platform, handle]) =>
              candidate.handles[platform as PlatformId]?.toLowerCase() === handle?.toLowerCase()
          )
      )
    : undefined;

  return (
    <ProfileView
      name={name}
      handles={handles}
      student={student}
      // Editing the handles turns this into an ad-hoc lookup, so the student's name is dropped.
      onSubmit={(next) => navigate({ search: next })}
    />
  );
}

interface ProfileViewProps {
  name?: string;
  handles: Handles;
  /** The sheet row, when known: adds campus and batch, the short link and the coding card. */
  student?: Student;
  onSubmit: (handles: Handles) => void;
  /** The open section, when the page keeps it in the address (?view=). */
  view?: Category;
  onView?: (view: Category) => void;
}

/** The whole profile: header, usernames, platform tabs and their panels. */
export function ProfileView({ name, handles, student, onSubmit, view, onView }: ProfileViewProps) {
  const [tab, setTab] = useState<Tab>('overview');
  const signedIn = Boolean(useSession().data);

  const results = useCodingProfiles(handles, { student: student?.slug, save: signedIn });
  const loaded = results.flatMap(({ query }) => (query.data ? [query.data] : []));
  const hasHandles = results.length > 0;
  const active = results.find(({ platform }) => platform.id === tab);
  // Staff see a student's Sunstone assessments next to their coding profiles.
  // Staff see three sections for a student: coding, assessments (LMS) and attendance.
  const showCategories = Boolean(student) && signedIn;
  const [ownCategory, setOwnCategory] = useState<Category>();
  const category: Category = showCategories ? (view ?? ownCategory ?? 'timeline') : 'coding';
  const setCategory = (next: Category) => (onView ? onView(next) : setOwnCategory(next));
  const [section, setSection] = useState<StudentSection>('tests');
  useTour('student', showCategories);

  // A different person's handles: start again from the first tab.
  const handleKey = JSON.stringify(handles);
  useEffect(() => setTab('overview'), [handleKey]);

  const shareUrl = student ? `${window.location.origin}/s/${student.slug}` : undefined;

  // Staff reports add the student's LMS record and 360° scores (the same cached queries as the
  // Assessments and Attendance sections).
  const assessments = useStudentAssessments(showCategories ? student?.slug : undefined);
  const metrics = useStudentMetrics(showCategories);

  // The PDF is drawn from what this page has loaded, so it waits for every platform.
  const stillLoading =
    results.some(({ query }) => query.isPending) ||
    (showCategories && (assessments.isPending || metrics.isPending));
  const [pdfState, setPdfState] = useState<'idle' | 'busy' | 'failed'>('idle');
  // The Performance Summary card's result, so the PDF says exactly what the page says.
  const [guidance, setGuidance] = useState<{ assessment: StudentAssessment; peers?: string }>();
  const downloadPdf = async () => {
    setPdfState('busy');
    try {
      const { downloadStudentReport } = await import('@/reports');
      // Coding counts come from the profiles on this page rather than the saved summaries.
      const [insight] =
        student && showCategories
          ? buildInsights([student], metrics.data?.students, (platform) => {
              const profile = loaded.find((item) => item.platform === platform);
              return profile && profile.solved !== null ? { value: profile.solved } : undefined;
            })
          : [];
      await downloadStudentReport({
        origin: window.location.origin,
        name: name ?? student?.name ?? 'Coding profile',
        campus: student?.campus,
        course: student?.course,
        batch: student?.batch && student.batch !== 'Not specified' ? student.batch : undefined,
        generatedAt: new Date(),
        profiles: loaded,
        insight,
        guidance,
        metrics: student ? metrics.data?.students[student.slug] : undefined,
        assessments: assessments.data,
      });
      setPdfState('idle');
    } catch (error) {
      console.error(error);
      setPdfState('failed');
    }
  };

  return (
    <div className="rise-stagger space-y-5">
      <section className="from-brand-700 to-brand-900 relative overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-[0_20px_50px_-20px_rgb(16_38_70/0.6)] sm:p-7">
        <div
          aria-hidden
          className="bg-brand-400/30 pointer-events-none absolute -top-24 right-1/4 size-72 rounded-full blur-3xl"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <Breadcrumbs
            name={name}
            campus={student?.campus}
            batch={student?.batch}
            platform={active?.platform.name}
            onOverview={() => setTab('overview')}
          />
          {(hasHandles || showCategories) && (
            <div className="flex flex-wrap gap-2">
              {student && hasHandles && (
                <Link
                  to="/s/$slug/card"
                  params={{ slug: student.slug }}
                  className="text-brand-800 hover:bg-brand-50 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold"
                >
                  <IdCard className="size-3.5" aria-hidden />
                  Coding Card
                </Link>
              )}
              <button
                type="button"
                onClick={downloadPdf}
                disabled={
                  stillLoading || (loaded.length === 0 && !assessments.data) || pdfState === 'busy'
                }
                title={
                  pdfState === 'failed'
                    ? 'The PDF could not be created. Try again.'
                    : stillLoading
                      ? 'Available once every platform and the LMS record have loaded'
                      : 'Download this profile as a PDF report'
                }
                className="text-brand-800 hover:bg-brand-50 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
              >
                {pdfState === 'busy' || stillLoading ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <FileDown className="size-3.5" aria-hidden />
                )}
                {pdfState === 'failed' ? 'Retry PDF' : 'Download PDF'}
              </button>
              <CopyLinkButton url={shareUrl} />
            </div>
          )}
        </div>
        <div className="relative flex items-center gap-4">
          {name && <Avatar name={name} className="size-14 text-base ring-4 ring-white/20" />}
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
              {name ?? 'Look up a coding profile'}
              {student && isVerified(student) && (
                <VerifiedTick className="animate-pop size-6 sm:size-7" />
              )}
            </h1>
            <StatusTags status={student?.status} size="md" className="mt-1.5" />
            <p className="text-brand-100 mt-1 text-sm">
              Problems solved, contests, badges, topics and activity across platforms.
            </p>
          </div>
        </div>
      </section>

      {showCategories && (
        <nav
          aria-label="Profile sections"
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
          data-tour="student-sections"
        >
          {CATEGORIES.map(({ id, label, hint, icon: Icon }) => {
            const selected = category === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setCategory(id)}
                aria-current={selected ? 'page' : undefined}
                className={cn(
                  'hover-lift group flex items-center gap-3 rounded-2xl border p-4 text-left transition',
                  selected
                    ? 'border-brand-600 from-brand-700 to-brand-900 bg-gradient-to-br text-white shadow-[0_14px_30px_-16px_rgb(16_38_70/0.7)]'
                    : 'bg-surface border-slate-200 hover:border-slate-300'
                )}
              >
                <span
                  className={cn(
                    'inline-flex size-10 shrink-0 items-center justify-center rounded-xl transition',
                    selected
                      ? 'bg-white/15 text-white'
                      : 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{label}</span>
                  <span
                    className={cn(
                      'block truncate text-xs',
                      selected ? 'text-brand-100' : 'text-slate-500'
                    )}
                  >
                    {hint}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {showCategories && <PlacementCard placements={assessments.data?.placements} />}

      {showCategories && student && (
        <GuidanceCard student={student} profiles={loaded} onReady={setGuidance} />
      )}

      {category === 'coding' && (
        <div key="coding" className="animate-rise space-y-6">
          {/* Editing leads to the staff-only lookup page, so visitors without a login don't see it. */}
          {/* Campus staff and HQ check the profiles are really the student's (the blue tick). */}
          {student?.canCheck && hasHandles && <ProfileChecks student={student} />}
          {hasHandles ? (
            signedIn && (
              <details className="group shadow-card rounded-2xl border border-slate-200 bg-surface">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-slate-600 hover:text-slate-900">
                  <Pencil className="size-4" aria-hidden />
                  Edit usernames
                </summary>
                <div className="border-t border-slate-100 p-1">
                  <HandleForm handles={handles} onSubmit={onSubmit} />
                </div>
              </details>
            )
          ) : student ? (
            <Card>
              <p className="text-sm text-slate-600">
                No coding profiles linked yet. They appear here once {student.name.split(' ')[0]}{' '}
                fills in the Sunstone PRIME coding profile form.
              </p>
            </Card>
          ) : (
            <HandleForm handles={handles} onSubmit={onSubmit} />
          )}

          {hasHandles && (
            <>
              <nav
                aria-label="Platforms"
                className="-mx-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 scrollbar-none"
              >
                <TabButton selected={tab === 'overview'} onClick={() => setTab('overview')}>
                  <LayoutGrid className="text-brand-700 dark:text-brand-300 size-4" aria-hidden />
                  Overview
                </TabButton>
                {results.map(({ platform, query }) => (
                  <TabButton
                    key={platform.id}
                    selected={tab === platform.id}
                    onClick={() => setTab(platform.id)}
                  >
                    <PlatformLogo platform={platform.id} />
                    {platform.name}
                    {student?.verified?.[platform.id] && (
                      <VerifiedTick title={`${platform.name} verified`} className="size-3.5" />
                    )}
                    <TabCount query={query} />
                  </TabButton>
                ))}
              </nav>

              {tab === 'overview' || !active ? (
                loaded.length > 0 ? (
                  <CodingOverview profiles={loaded} />
                ) : results.some(({ query }) => query.isPending) ? (
                  <LoadingCard label="Loading coding profiles…" />
                ) : (
                  <Card>
                    <p className="text-sm text-slate-600">
                      None of these profiles could be loaded.
                    </p>
                  </Card>
                )
              ) : (
                <PlatformTab platform={active.platform} query={active.query} />
              )}
            </>
          )}
        </div>
      )}

      {category === 'assessments' && student && (
        <div key="assessments" className="animate-rise space-y-6">
          <nav
            aria-label="Assessments"
            className="-mx-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 scrollbar-none"
          >
            {ASSESSMENT_TABS.map(({ id, label, icon: Icon }) => (
              <TabButton key={id} selected={section === id} onClick={() => setSection(id)}>
                <Icon className="text-brand-700 dark:text-brand-300 size-4" aria-hidden />
                {label}
              </TabButton>
            ))}
          </nav>
          <StudentAssessments username={student.slug} section={section} />
        </div>
      )}

      {category === 'timeline' && student && (
        <div key="timeline" className="animate-rise">
          <div className="bg-surface overflow-hidden rounded-2xl border border-slate-200">
            <Feed
              filters={{ student: student.slug }}
              compact
              empty={`Nothing yet for ${student.name.split(' ')[0]}. Code, projects, coding activity, PRIME tests, AMCAT, offers and exam marks show here as they come in.`}
            />
          </div>
        </div>
      )}

      {category === 'attendance' && student && (
        <div key="attendance" className="animate-rise">
          <StudentAssessments username={student.slug} section="attendance" />
        </div>
      )}
    </div>
  );
}

/**
 * The student's support level and next steps, compared with their batch. Staff only: it reads
 * the whole student list, which needs a login.
 */
function GuidanceCard({
  student,
  profiles,
  onReady,
}: {
  student: Student;
  profiles: CodingProfile[];
  onReady: (value: { assessment: StudentAssessment; peers?: string }) => void;
}) {
  const metrics = useStudentMetrics();
  const { rows } = useInsightRows();
  const result = useMemo(() => {
    if (!metrics.data) return null;
    // Coding counts come from the profiles loaded on this page, as in the PDF.
    const [insight] = buildInsights([student], metrics.data.students, (platform) => {
      const profile = profiles.find((item) => item.platform === platform);
      return profile && profile.solved !== null ? { value: profile.solved } : undefined;
    });
    const batchmates = rows.filter(
      (row) =>
        row.student.campus === student.campus &&
        row.student.course === student.course &&
        row.student.batch === student.batch
    );
    const peers = batchmates.length >= 5 ? groupStats('batch', batchmates) : undefined;
    return {
      assessment: assessStudent(insight, metrics.data.students[student.slug], peers),
      peers: peers ? `the batch average (${peers.students} students)` : undefined,
    };
  }, [metrics.data, rows, student, profiles]);
  useEffect(() => {
    if (result) onReady(result);
  }, [result, onReady]);
  if (!result) return null;
  return <StudentGuidance assessment={result.assessment} batchLabel={result.peers} />;
}

interface BreadcrumbsProps {
  name?: string;
  campus?: string;
  batch?: string;
  /** The open platform tab, if any; the student's name then leads back to the overview. */
  platform?: string;
  onOverview: () => void;
}

const crumbLink = 'text-brand-100 rounded hover:text-white hover:underline';

/** Students › Campus › Batch › Student › Platform; the last crumb is the current page. */
function Breadcrumbs({ name, campus, batch, platform, onOverview }: BreadcrumbsProps) {
  const known = (value?: string) => value && value !== 'Not specified';
  const crumbs: { key: string; node: React.ReactNode }[] = [
    {
      key: 'students',
      node: (
        <Link to="/students" className={crumbLink}>
          Students
        </Link>
      ),
    },
  ];
  if (known(campus)) {
    crumbs.push({
      key: 'campus',
      node: (
        <Link to="/students" search={{ campus }} className={crumbLink}>
          {campus}
        </Link>
      ),
    });
  }
  if (known(campus) && known(batch)) {
    crumbs.push({
      key: 'batch',
      node: (
        <Link to="/students" search={{ campus, batch }} className={crumbLink}>
          Batch {batch}
        </Link>
      ),
    });
  }
  const person = name ?? 'Look up a profile';
  crumbs.push({
    key: 'person',
    node: platform ? (
      <button type="button" onClick={onOverview} className={crumbLink}>
        {person}
      </button>
    ) : (
      <span aria-current="page" className="font-medium text-white">
        {person}
      </span>
    ),
  });
  if (platform) {
    crumbs.push({
      key: 'platform',
      node: (
        <span aria-current="page" className="font-medium text-white">
          {platform}
        </span>
      ),
    });
  }

  return (
    <nav aria-label="Breadcrumb" className="mb-4 min-w-0">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
        {crumbs.map((crumb, index) => (
          <Fragment key={crumb.key}>
            {index > 0 && (
              <li aria-hidden className="text-brand-300">
                <ChevronRight className="size-3.5" />
              </li>
            )}
            <li className="min-w-0 truncate">{crumb.node}</li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

function TabButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-current={selected ? 'page' : undefined}
      onClick={onClick}
      className={cn(
        '-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
        selected
          ? 'border-brand-700 text-brand-800 dark:text-brand-200'
          : 'border-transparent text-slate-500 hover:text-slate-800'
      )}
    >
      {children}
    </button>
  );
}

/** Solved count (or contributions for GitHub), a spinner while loading, "!" on failure. */
function TabCount({ query }: { query: UseQueryResult<CodingProfile, Error> }) {
  if (query.isPending)
    return <Loader2 className="size-3.5 animate-spin text-slate-400" aria-label="Loading" />;
  if (query.isError) {
    return (
      <span className="rounded-full bg-red-100 px-1.5 text-[11px] leading-4.5 font-bold text-red-700">
        !
      </span>
    );
  }
  const profile = query.data;
  const value = profile.solved ?? profile.kpis[0]?.value;
  if (value === null || value === undefined) return null;
  return (
    <span className="bg-brand-50 dark:bg-brand-900/40 text-brand-800 dark:text-brand-200 rounded-full px-1.5 text-[11px] leading-4.5 tabular-nums">
      {typeof value === 'number' ? formatNumber(value) : value}
    </span>
  );
}

function PlatformTab({
  platform,
  query,
}: {
  platform: Platform;
  query: UseQueryResult<CodingProfile, Error>;
}) {
  if (query.isPending) return <LoadingCard label={`Loading ${platform.name} stats…`} />;
  if (query.isError) {
    const kind = query.error instanceof ProfileError ? query.error.kind : 'upstream';
    return (
      <Card className="border-red-200">
        <p className="flex items-center gap-2 font-semibold">
          <PlatformLogo platform={platform.id} className="size-5" />
          {platform.name}
        </p>
        <p className="mt-2 text-sm text-red-700">
          {kind === 'not_found'
            ? `No ${platform.name} account has this username.`
            : query.error.message || 'Something went wrong.'}
        </p>
        {kind !== 'not_found' && (
          <button
            type="button"
            onClick={() => query.refetch()}
            className="mt-3 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
          >
            Try Again
          </button>
        )}
      </Card>
    );
  }
  return <PlatformPanel platform={platform} profile={query.data} />;
}

export function LoadingCard({ label }: { label: string }) {
  return (
    <Card>
      <InlineLoader label={label.replace(/…$/, '')} />
    </Card>
  );
}

/** Copies `url` (the short link, when there is one) or else the address bar. */
function CopyLinkButton({ url }: { url?: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url ?? window.location.href);
      setCopied(true);
    } catch {
      // Clipboard access denied: the link is still in the address bar.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white ring-1 ring-white/20 hover:bg-white/20"
    >
      {copied ? (
        <Check className="size-3.5" aria-hidden />
      ) : (
        <Link2 className="size-3.5" aria-hidden />
      )}
      {copied ? 'Link copied' : 'Copy share link'}
    </button>
  );
}
