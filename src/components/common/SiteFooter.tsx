// The site footer: the brand and what Vertex is, the pages, the Campuses page's sections, every
// campus the viewer sees (each opens that campus), and the small print. Signed out (the login
// page), only the brand and the small print.

import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Building2, QrCode, Smartphone } from 'lucide-react';

import { BrandLockup } from '@/components/common/BrandLockup';
import { CampusLogo } from '@/components/common/CampusLogo';
import { VertexLogo } from '@/components/common/VertexLogo';
import { useCampusOverview } from '@/lib/assessments';
import type { CampusViewId } from '@/lib/campusHub';

const PAGES = [
  { to: '/', label: 'Home' },
  { to: '/students', label: 'Students' },
  { to: '/campuses', label: 'Campuses' },
  { to: '/placements', label: 'Placements' },
  { to: '/issues', label: 'Issues' },
  { to: '/resources', label: 'Resources' },
  { to: '/verify', label: 'Verify Profiles' },
] as const;

const VIEWS: { view?: CampusViewId; label: string }[] = [
  { label: '360° Overview' },
  { view: 'programs', label: 'Programs' },
  { view: 'syllabus', label: 'PRIME Coding' },
  { view: 'mock', label: 'AMCAT Mock Tests' },
  { view: 'elq', label: 'PRIME ELQ' },
  { view: 'attendance', label: 'Attendance' },
  { view: 'exam', label: 'University Exams' },
  { view: 'readiness', label: 'Placement Readiness' },
];

/** Campuses shown before "Show All". */
const FIRST = 12;

const heading = 'text-xs font-bold tracking-[0.14em] text-slate-400 uppercase';
const link =
  'text-sm text-slate-600 transition-colors hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-300';

/** Trainers get the short footer: the staff pages and the staff app are not theirs. */
export function SiteFooter({
  signedIn,
  trainer = false,
}: {
  signedIn: boolean;
  trainer?: boolean;
}) {
  const year = new Date().getFullYear();
  return (
    <footer className="bg-surface relative mt-10 border-t border-slate-200">
      <div
        aria-hidden
        className="from-brand-700 via-brand-500 absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r to-amber-400"
      />
      {signedIn && !trainer && (
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-10 gap-y-8 px-4 pt-10 pb-8 md:grid-cols-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.55fr)_minmax(0,0.7fr)_minmax(0,2.2fr)]">
          <div className="col-span-2 max-w-sm md:col-span-3 lg:col-span-1">
            <Link
              to="/"
              className="flex items-center gap-3"
              aria-label="Sunstone PRIME Vertex home"
            >
              <BrandLockup logoClassName="h-5" primeClassName="text-[8px]" />
              <span className="flex items-center self-stretch border-l border-slate-300 pl-3">
                <VertexLogo className="h-8" />
              </span>
            </Link>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Every PRIME student&rsquo;s coding practice, attendance, mock tests, AMCAT, exams and
              placements in one place, so each campus knows who is thriving and who needs a hand.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                to="/app"
                className="bg-brand-700 hover:bg-brand-800 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold text-white"
              >
                <Smartphone className="size-4" aria-hidden />
                Android App
              </Link>
              <Link
                to="/coding-qr"
                className="hover:border-brand-300 inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3.5 py-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                <QrCode className="size-4" aria-hidden />
                Coding Profile QR
              </Link>
            </div>
          </div>

          <nav aria-label="Pages">
            <p className={heading}>Pages</p>
            <ul className="mt-3 space-y-2">
              {PAGES.map((page) => (
                <li key={page.to}>
                  <Link to={page.to} className={link}>
                    {page.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Campus views">
            <p className={heading}>Campus Views</p>
            <ul className="mt-3 space-y-2">
              {VIEWS.map((item) => (
                <li key={item.label}>
                  <Link
                    to="/campuses"
                    search={item.view ? { view: item.view } : {}}
                    className={link}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <FooterCampuses />
        </div>
      )}

      <div className="border-t border-slate-200 bg-slate-50/70 dark:bg-slate-900/40">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4 text-xs text-slate-500">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {(!signedIn || trainer) && (
              <BrandLockup logoClassName="h-4 opacity-80" primeClassName="text-[7px]" />
            )}
            <span>© {year} Sunstone · Team Vertex</span>
            <span className="hidden sm:inline" aria-hidden>
              ·
            </span>
            <span>
              Stats from LeetCode, GeeksforGeeks, HackerRank, Codeforces, CodeChef and GitHub
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {!signedIn && !trainer && (
              <Link to="/app" className="font-medium hover:text-slate-700 hover:underline">
                Android App
              </Link>
            )}
            <Link to="/privacy" className="font-medium hover:text-slate-700 hover:underline">
              Privacy Policy
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}

/** Every campus the viewer sees, A to Z, each opening that campus on the Campuses page. */
function FooterCampuses() {
  const overview = useCampusOverview();
  const campuses = useMemo(
    () =>
      [...(overview.data?.campuses ?? [])]
        .filter((campus) => campus.students > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [overview.data]
  );
  const [all, setAll] = useState(false);
  const shown = all ? campuses : campuses.slice(0, FIRST);
  return (
    <nav aria-label="Campuses" className="col-span-2 min-w-0 md:col-span-3 lg:col-span-1">
      <p className={`${heading} flex items-center gap-2`}>
        <Building2 className="size-3.5" aria-hidden />
        Campuses
        {campuses.length > 0 && (
          <span className="rounded-full bg-slate-100 px-1.5 py-px text-[10px] tracking-normal text-slate-500 dark:bg-slate-800">
            {campuses.length}
          </span>
        )}
      </p>
      {overview.isPending ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {Array.from({ length: 6 }, (_, index) => (
            <span
              key={index}
              className="h-9 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800"
            />
          ))}
        </div>
      ) : (
        <>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {shown.map((campus) => (
              <li key={campus.id} className="min-w-0">
                <Link
                  to="/campuses"
                  search={{ campus: campus.id }}
                  className="group hover:border-brand-200 hover:bg-brand-50/50 dark:hover:bg-brand-900/20 flex items-center gap-2.5 rounded-xl border border-transparent px-2 py-1.5 transition-colors"
                >
                  <CampusLogo
                    name={campus.name}
                    logo={campus.logo}
                    className="size-7 shrink-0 rounded-lg"
                  />
                  <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-medium text-slate-700 group-hover:text-brand-700 dark:text-slate-200 dark:group-hover:text-brand-300">
                    {campus.name}
                  </span>
                  <ArrowRight
                    className="size-3.5 shrink-0 text-slate-300 opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
          {campuses.length > FIRST && (
            <button
              type="button"
              onClick={() => setAll((value) => !value)}
              className="text-brand-700 dark:text-brand-300 mt-2 px-2 text-sm font-semibold hover:underline"
            >
              {all ? 'Show Fewer' : `Show All ${campuses.length} Campuses`}
            </button>
          )}
        </>
      )}
    </nav>
  );
}
