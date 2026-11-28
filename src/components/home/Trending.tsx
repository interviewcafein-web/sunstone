// The Home page's right-hand column, as X's "What's happening": what is trending among the
// students in view (api/timeline.ts?part=trending).

import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Flame, Globe, Rocket, Search, Sparkles } from 'lucide-react';

import { StudentPhoto } from '@/components/common/StudentPhoto';
import type { TrendingStudent } from '@/lib/timeline';
import { languageColor } from '@/components/home/Feed';
import { platformName, relativeTime, useTrending, type TimelineFilters } from '@/lib/timeline';
import { cn } from '@/lib/utils';

const card = 'bg-surface overflow-hidden rounded-2xl border border-slate-200';

function Card({
  title,
  icon,
  children,
  footer,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className={card}>
      <h2 className="flex items-center gap-2 px-4 pt-3.5 pb-1 text-lg font-extrabold text-slate-900">
        {icon}
        {title}
      </h2>
      <div>{children}</div>
      {footer && <div className="px-4 py-3 text-sm">{footer}</div>}
    </section>
  );
}

/** One line in a card: a small context line, a bold title, a grey detail. */
function Row({
  context,
  title,
  detail,
  href,
  to,
  right,
  person,
}: {
  person?: TrendingStudent;
  context?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  href?: string;
  to?: string;
  right?: ReactNode;
}) {
  const inner = (
    <>
      {person && (
        <StudentPhoto
          name={person.name}
          slug={person.slug}
          photo={person.photo}
          className="size-9"
        />
      )}
      <div className="min-w-0 flex-1">
        {context && <p className="truncate text-xs text-slate-500">{context}</p>}
        <p className="truncate text-[15px] font-bold text-slate-900">{title}</p>
        {detail && <p className="truncate text-xs text-slate-500">{detail}</p>}
      </div>
      {right}
    </>
  );
  const className = 'flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50';
  if (href)
    return (
      <a href={href} target="_blank" rel="noreferrer" className={className}>
        {inner}
      </a>
    );
  if (to)
    return (
      <Link to="/s/$slug" params={{ slug: to }} className={className}>
        {inner}
      </Link>
    );
  return <div className={className}>{inner}</div>;
}

export function Trending({
  filters,
}: {
  filters: Pick<TimelineFilters, 'campus' | 'course' | 'batch'>;
}) {
  const query = useTrending(filters);
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const data = query.data;

  return (
    <div className="space-y-4" data-tour="home-trending">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (q.trim()) void navigate({ to: '/students', search: { q: q.trim() } });
        }}
        className="bg-surface flex items-center gap-2 rounded-full border border-slate-200 px-4 py-2.5 focus-within:border-brand-500"
      >
        <Search className="size-4 text-slate-400" aria-hidden />
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search students"
          aria-label="Search students"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
      </form>

      {query.isPending && (
        <div className={cn(card, 'space-y-3 p-4')}>
          {Array.from({ length: 5 }, (_, index) => (
            <span key={index} className="skeleton block h-9 rounded-lg" />
          ))}
        </div>
      )}
      {query.isError && <p className="text-sm text-red-600">{query.error.message}</p>}

      {data && (
        <>
          {(data.problems.length > 0 || data.contests.length > 0) && (
            <Card title="What’s Happening">
              {data.contests.slice(0, 2).map((contest) => (
                <Row
                  key={contest.title}
                  context={`Contest · ${platformName(contest.platform)}`}
                  title={contest.title}
                  detail={`${contest.students} ${contest.students === 1 ? 'student' : 'students'} took part`}
                />
              ))}
              {data.problems.slice(0, 5).map((problem) => (
                <Row
                  key={problem.title}
                  href={problem.url}
                  context={`Trending on ${platformName(problem.platform)}`}
                  title={problem.title}
                  detail={
                    problem.students === 1
                      ? '1 student solved it this fortnight'
                      : `${problem.students} students solved it this fortnight`
                  }
                />
              ))}
            </Card>
          )}

          {data.projects.length > 0 && (
            <Card
              title="Hot Projects"
              icon={<Flame className="size-5 text-orange-500" aria-hidden />}
            >
              {data.projects.map((project) => (
                <Row
                  key={`${project.student.slug}/${project.repo}`}
                  person={project.student}
                  href={project.live ?? project.url}
                  context={
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="size-2 rounded-full"
                        style={{ background: languageColor(project.language) }}
                      />
                      {project.language ?? 'Code'} · {project.student.name}
                    </span>
                  }
                  title={project.repo}
                  detail={`${project.commits} commits this week`}
                  right={
                    project.live ? <Globe className="size-4 text-violet-500" aria-hidden /> : null
                  }
                />
              ))}
            </Card>
          )}

          {data.launches.length > 0 && (
            <Card
              title="Just Launched"
              icon={<Rocket className="size-5 text-violet-600" aria-hidden />}
            >
              {data.launches.map((launch) => (
                <Row
                  key={`${launch.student.slug}/${launch.repo}`}
                  person={launch.student}
                  href={launch.url}
                  context={`${launch.student.name} · ${relativeTime(launch.at)}`}
                  title={launch.repo}
                  detail={
                    launch.environment === 'github-pages' ? 'GitHub Pages' : launch.environment
                  }
                />
              ))}
            </Card>
          )}

          {!data.recording && (
            <section className={cn(card, 'border-dashed p-4')}>
              <p className="flex items-center gap-2 font-bold text-slate-900">
                <Sparkles className="size-4 text-violet-500" aria-hidden />
                Code and Launches
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Students’ GitHub commits, new projects and live deployments appear here after the
                nightly coding sync.
              </p>
            </section>
          )}

          {data.offers.length > 0 && (
            <Card
              title="Placement News"
              footer={
                <Link to="/placements" className="text-brand-700 font-semibold hover:underline">
                  Show All Placements
                </Link>
              }
            >
              {data.offers.map((offer) => (
                <Row
                  key={`${offer.student.slug}/${offer.company}`}
                  person={offer.student}
                  to={offer.student.slug}
                  context={`${offer.internship ? 'Internship' : 'Placed'} · ${relativeTime(offer.at)}`}
                  title={`${offer.student.name} → ${offer.company}`}
                  detail={[offer.role, offer.lpa ? `₹${offer.lpa} LPA` : null, offer.student.campus]
                    .filter(Boolean)
                    .join(' · ')}
                />
              ))}
            </Card>
          )}

          {data.recruiters.length > 0 && (
            <Card title="Top Recruiters">
              <ol className="px-4 pb-3">
                {data.recruiters.map((recruiter, index) => (
                  <li key={recruiter.company} className="flex items-center gap-3 py-1.5 text-sm">
                    <span className="w-4 text-slate-400 tabular-nums">{index + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">
                      {recruiter.company}
                    </span>
                    <span className="text-slate-500 tabular-nums">{recruiter.offers} offers</span>
                  </li>
                ))}
              </ol>
            </Card>
          )}

          {data.languages.length > 0 && (
            <Card title="What Students Build With">
              <div className="flex flex-wrap gap-1.5 px-4 pb-4">
                {data.languages.map((language) => (
                  <span
                    key={language.name}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    <span
                      className="size-2 rounded-full"
                      style={{ background: languageColor(language.name) }}
                    />
                    {language.name}
                    <span className="text-slate-400">{language.students}</span>
                  </span>
                ))}
              </div>
            </Card>
          )}

          {data.campuses.length > 0 && (
            <Card title="Most Active Campuses">
              {data.campuses.map((campus, index) => (
                <Row
                  key={campus.campus}
                  context={`#${index + 1} last week`}
                  title={campus.campus}
                  detail={`${campus.submissions.toLocaleString('en-IN')} submissions · ${campus.active} of ${campus.students} students active`}
                />
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
