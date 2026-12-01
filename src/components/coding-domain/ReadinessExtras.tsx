// More of Placement Readiness (ReadinessTab): what the funnel is telling us (the biggest leak, the
// best and weakest campus, the opportunity), campuses ranked on one funnel step, a what-if on the
// conversion rates, the ready students with no offer yet (readiness = mock tests, PRIME attendance
// and internal exams), and every offer with its CTC, date, joining status and CRC.

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { BadgeIndianRupee, Lightbulb, SlidersHorizontal, Sparkles, Target } from 'lucide-react';

import { ExportButtons } from '@/components/common/ExportButtons';
import { cohortLabel, compareProgram } from '@/lib/cohorts';
import { FUNNEL, mockAverage, pct, type CodingStudent } from '@/lib/codingDomain';
import type { ExportColumn } from '@/lib/exportTable';
import { cn } from '@/lib/utils';

import { Chevron, groupBy, useFold } from './grouped';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';
const td = 'px-2 py-2 text-right tabular-nums';
const STAGES = FUNNEL.map((stage) => stage.label);

function Title({
  icon: Icon,
  title,
  description,
  aside,
}: {
  icon: typeof Target;
  title: string;
  description?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Icon className="text-brand-700 dark:text-brand-300 size-4.5" aria-hidden />
          {title}
        </h2>
        {description && <p className="text-sm text-slate-500">{description}</p>}
      </div>
      {aside}
    </div>
  );
}

/** How many students reached each funnel stage. */
function stageCounts(rows: CodingStudent[]) {
  return FUNNEL.map((stage) => rows.filter((row) => stage.test(row)).length);
}

// --- What the funnel is telling us --------------------------------------------------------------------

export function FunnelInsights({
  students,
  onCampus,
}: {
  /** The placement batches. */
  students: CodingStudent[];
  onCampus: (campusId: number) => void;
}) {
  const [step, setStep] = useState(3);
  const [lift, setLift] = useState([0, 0, 0]);
  const overall = stageCounts(students);
  const campuses = useMemo(
    () =>
      groupBy(
        students.filter((row) => row.campusId !== null),
        (row) => row.campus
      ).map(([campus, rows]) => ({ campus, id: rows[0].campusId!, counts: stageCounts(rows) })),
    [students]
  );
  if (!students.length) return null;
  const [, eligible, applied, shortlisted, interviewed, offered] = overall;
  const leaks = STAGES.slice(1)
    .map((stage, index) => ({
      from: STAGES[index],
      to: stage,
      lost: overall[index] - overall[index + 1],
      rate: overall[index] ? ((overall[index] - overall[index + 1]) / overall[index]) * 100 : 0,
    }))
    .sort((a, b) => b.lost - a.lost);
  const ranked = campuses
    .filter((campus) => campus.counts[1] >= 10)
    .map((campus) => ({ ...campus, rate: (campus.counts[5] / campus.counts[1]) * 100 }))
    .sort((a, b) => b.rate - a.rate);
  const best = ranked[0];
  const worst = ranked.length > 1 ? ranked[ranked.length - 1] : undefined;
  const shortlistRate = applied ? shortlisted / applied : 0;
  const interviewRate = shortlisted ? interviewed / shortlisted : 0;
  const offerRate = interviewed ? offered / interviewed : 0;
  const bestShortlist = Math.max(
    shortlistRate,
    ...campuses.filter((c) => c.counts[2] >= 10).map((c) => c.counts[3] / c.counts[2])
  );
  const opportunity = Math.round(
    applied * (bestShortlist - shortlistRate) * interviewRate * offerRate
  );
  const noOffers = ranked.filter((campus) => campus.counts[5] === 0);

  const cards: { tone: string; title: string; body: ReactNode }[] = [];
  if (leaks[0]?.lost > 0)
    cards.push({
      tone: 'border-l-red-500',
      title: 'Biggest Leak',
      body: (
        <>
          <b>
            {leaks[0].from} → {leaks[0].to}
          </b>{' '}
          loses <b className="text-red-600">{leaks[0].lost.toLocaleString('en-IN')}</b> students (
          {Math.round(leaks[0].rate)}%).
        </>
      ),
    });
  if (best)
    cards.push({
      tone: 'border-l-emerald-500',
      title: 'Best Campus',
      body: (
        <>
          <b>{best.campus}</b> turns <b className="text-emerald-600">{Math.round(best.rate)}%</b> of
          eligible students into offers.
        </>
      ),
    });
  if (worst && worst.campus !== best?.campus)
    cards.push({
      tone: 'border-l-amber-500',
      title: 'Needs Support',
      body: (
        <>
          <b>{worst.campus}</b> at <b className="text-red-600">{Math.round(worst.rate)}%</b> (
          {worst.counts[1].toLocaleString('en-IN')} eligible).
        </>
      ),
    });
  if (opportunity > 0)
    cards.push({
      tone: 'border-l-blue-500',
      title: 'Opportunity',
      body: (
        <>
          If every campus shortlisted like the best one ({Math.round(bestShortlist * 100)}%), about{' '}
          <b className="text-emerald-600">+{opportunity.toLocaleString('en-IN')} offers</b> at
          today&rsquo;s later-stage rates.
        </>
      ),
    });
  if (noOffers.length)
    cards.push({
      tone: 'border-l-slate-400',
      title: 'No Offers Yet',
      body: (
        <>
          {noOffers.length} campus{noOffers.length === 1 ? '' : 'es'}:{' '}
          {noOffers
            .slice(0, 3)
            .map((campus) => campus.campus)
            .join(', ')}
          {noOffers.length > 3 ? '…' : ''}
        </>
      ),
    });

  // One step, campus by campus, against the average.
  const average = overall[step - 1] ? (overall[step] / overall[step - 1]) * 100 : 0;
  const stepRows = campuses
    .filter((campus) => campus.counts[step - 1] > 0)
    .map((campus) => ({ ...campus, rate: (campus.counts[step] / campus.counts[step - 1]) * 100 }))
    .sort((a, b) => b.rate - a.rate);

  // What if: lift the shortlist, interview and offer rates.
  const rates = [shortlistRate, interviewRate, offerRate].map((rate, index) =>
    Math.min(1, rate + lift[index] / 100)
  );
  const projected = Math.round(applied * rates[0] * rates[1] * rates[2]);
  const more = projected - offered;

  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={Lightbulb}
        title="What the Funnel Is Telling Us"
        description="For the placement batches in view. Click a campus to open it."
      />
      <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
        {cards.map((card) => (
          <div
            key={card.title}
            className={cn('rounded-xl border border-l-4 border-slate-200 p-3', card.tone)}
          >
            <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">{card.title}</p>
            <p className="mt-1 text-sm">{card.body}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-bold">
              <Target className="text-brand-700 size-4" aria-hidden />
              {STAGES[step - 1]} → {STAGES[step]}: Campus Ranking
            </h3>
            <div className="flex flex-wrap gap-1">
              {STAGES.slice(1).map((stage, index) => (
                <button
                  key={stage}
                  type="button"
                  aria-pressed={step === index + 1}
                  onClick={() => setStep(index + 1)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs font-semibold',
                    step === index + 1
                      ? 'bg-brand-800 border-transparent text-white'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                  )}
                >
                  {STAGES[index]} → {stage}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Overall {Math.round(average)}% move on. Bars left of the line are below average.
          </p>
          <ul className="mt-2 space-y-1.5">
            {stepRows.map((campus) => (
              <li key={campus.campus}>
                <button
                  type="button"
                  onClick={() => onCampus(campus.id)}
                  className="grid w-full grid-cols-[minmax(0,14rem)_1fr_6rem] items-center gap-3 text-left text-sm hover:underline"
                >
                  <span className="truncate">{campus.campus}</span>
                  <span className="relative h-3.5 overflow-hidden rounded bg-slate-100 dark:bg-slate-700">
                    <span
                      className="absolute inset-y-0 left-0 rounded"
                      style={{
                        width: `${Math.min(100, campus.rate)}%`,
                        background: campus.rate >= average ? '#16a34a' : '#ef4444',
                      }}
                    />
                    <span
                      className="absolute inset-y-0 w-0.5 bg-slate-900 dark:bg-white"
                      style={{ left: `${Math.min(100, average)}%` }}
                    />
                  </span>
                  <span className="text-right text-xs tabular-nums">
                    <b>{Math.round(campus.rate)}%</b>{' '}
                    <span className="text-slate-400">
                      {campus.counts[step]}/{campus.counts[step - 1]}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 p-4">
          <h3 className="flex items-center gap-2 font-bold">
            <SlidersHorizontal className="text-brand-700 size-4" aria-hidden />
            What If
          </h3>
          <p className="text-xs text-slate-500">
            Drag to see how many more offers better conversion would bring.
          </p>
          {(
            [
              ['Shortlist rate (applied → shortlisted)', shortlistRate],
              ['Interview rate (shortlisted → interviewed)', interviewRate],
              ['Offer rate (interviewed → offered)', offerRate],
            ] as const
          ).map(([label, rate], index) => (
            <label key={label} className="mt-3 block text-sm">
              <span className="flex justify-between">
                <b>{label}</b>
                <span className="tabular-nums">
                  {Math.round(rate * 100)}% → <b>{Math.round(rates[index] * 100)}%</b>
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={30}
                value={lift[index]}
                onChange={(event) =>
                  setLift((current) =>
                    current.map((value, i) => (i === index ? Number(event.target.value) : value))
                  )
                }
                className="w-full"
              />
            </label>
          ))}
          <div
            className={cn(
              'mt-3 flex items-center justify-between rounded-xl p-3',
              more > 0 ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'bg-slate-50 dark:bg-slate-800/40'
            )}
          >
            <div>
              <p className="text-[11px] font-bold tracking-wide text-slate-500">PROJECTED OFFERS</p>
              <p className="text-2xl font-bold tabular-nums">{projected.toLocaleString('en-IN')}</p>
            </div>
            <div className="text-right">
              <p
                className={cn(
                  'text-xl font-bold tabular-nums',
                  more > 0 ? 'text-emerald-600' : 'text-slate-400'
                )}
              >
                {more > 0 ? '+' : ''}
                {more.toLocaleString('en-IN')}
              </p>
              <p className="text-xs text-slate-500">
                vs today&rsquo;s {offered.toLocaleString('en-IN')} · {pct(projected, eligible) ?? 0}
                % of eligible
              </p>
            </div>
          </div>
          {lift.some(Boolean) && (
            <button
              type="button"
              onClick={() => setLift([0, 0, 0])}
              className="text-brand-700 mt-2 text-xs font-semibold hover:underline"
            >
              Reset
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

// --- Ready, no offer yet ------------------------------------------------------------------------------

/** Readiness: the average of mock tests, PRIME coding attendance and internal exams (those known). */
export function readinessOf(row: CodingStudent) {
  const values = [mockAverage(row), row.attendance, row.exams ?? null].filter(
    (value): value is number => value != null
  );
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
}
const fullTime = (row: CodingStudent) => row.offers.some((offer) => offer.fullTime);
const toneOf = (value: number | null) =>
  value == null
    ? 'text-slate-400'
    : value >= 75
      ? 'text-emerald-600'
      : value >= 60
        ? 'text-amber-600'
        : 'text-red-600';

export function ReadyNoOffer({
  students,
  scope,
  studentLink,
}: {
  /** The placement batches. */
  students: CodingStudent[];
  scope: string;
  studentLink: (slug: string, children: ReactNode) => ReactNode;
}) {
  const [view, setView] = useState<'ready' | 'help' | 'placed' | 'all'>('ready');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(30);
  if (!students.length) return null;
  const ready = students.filter((row) => !fullTime(row) && (readinessOf(row) ?? 0) >= 70);
  const help = students.filter(
    (row) => !fullTime(row) && readinessOf(row) != null && readinessOf(row)! < 60
  );
  const placed = students.filter(fullTime);
  const pool =
    view === 'ready' ? ready : view === 'help' ? help : view === 'placed' ? placed : students;
  const needle = q.trim().toLowerCase();
  const shown = pool
    .filter(
      (row) => !needle || row.name.toLowerCase().includes(needle) || row.slug.includes(needle)
    )
    .sort((a, b) =>
      view === 'help'
        ? (readinessOf(a) ?? 0) - (readinessOf(b) ?? 0)
        : (readinessOf(b) ?? -1) - (readinessOf(a) ?? -1)
    );
  const columns: ExportColumn<CodingStudent>[] = [
    { header: 'Student', value: (row) => row.name },
    { header: 'Username', value: (row) => row.slug },
    { header: 'Campus', value: (row) => row.campus },
    { header: 'Batch', value: (row) => cohortLabel(row.program, row.year) },
    { header: 'Readiness', value: readinessOf },
    { header: 'Mock tests %', value: (row) => mockAverage(row) },
    { header: 'PRIME attendance %', value: (row) => row.attendance },
    { header: 'Internal exams %', value: (row) => row.exams ?? null },
    { header: 'Problems solved', value: (row) => row.solved },
    {
      header: 'Offer',
      value: (row) =>
        row.offers
          .map((offer) => offer.company)
          .filter(Boolean)
          .join('; '),
    },
  ];
  const cell = (value: number | null | undefined, suffix = '%') =>
    value == null ? (
      <span className="text-slate-400">—</span>
    ) : (
      <span className={toneOf(value)}>
        {value}
        {suffix}
      </span>
    );
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={Sparkles}
        title="Ready, No Offer Yet"
        description="The best-prepared students in the placement batches still without a full-time offer: put them in front of companies first. Readiness is the average of PRIME mock tests, PRIME attendance and internal exams."
        aside={
          <ExportButtons
            name={`ready-no-offer-${scope}`}
            sheet="Readiness"
            columns={columns}
            rows={shown}
          />
        }
      />
      <div className="grid gap-3 sm:grid-cols-4">
        {(
          [
            ['ready', 'Ready, No Offer', ready.length, 'readiness 70+', 'text-emerald-600'],
            ['help', 'Needs Help', help.length, 'readiness under 60, no offer', 'text-red-600'],
            [
              'placed',
              'Placed (Full-Time)',
              placed.length,
              `${pct(placed.length, students.length) ?? 0}% of the placement batches`,
              'text-amber-700',
            ],
            [
              'all',
              'Everyone',
              students.length,
              'in the placement batches',
              'text-slate-900 dark:text-slate-50',
            ],
          ] as const
        ).map(([id, label, count, note, color]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => {
              setView(id);
              setLimit(30);
            }}
            className={cn(
              'rounded-xl border p-3 text-left',
              view === id
                ? 'border-brand-500 ring-brand-500 ring-1'
                : 'border-slate-200 hover:border-slate-300'
            )}
          >
            <p className="text-xs text-slate-500">{label}</p>
            <p className={cn('text-2xl font-bold tabular-nums', color)}>
              {count.toLocaleString('en-IN')}
            </p>
            <p className="text-xs text-slate-500">{note}</p>
          </button>
        ))}
      </div>
      <input
        type="search"
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder="Search students"
        aria-label="Search students"
        className="bg-surface mt-3 w-56 rounded-full border border-slate-300 px-3 py-1.5 text-sm"
      />
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-2 pr-2 font-semibold">Student</th>
              <th className="px-2 py-2 text-right font-semibold">Readiness</th>
              <th className="px-2 py-2 text-right font-semibold">Mock Tests</th>
              <th className="px-2 py-2 text-right font-semibold">PRIME Attendance</th>
              <th className="px-2 py-2 text-right font-semibold">Internal Exams</th>
              <th className="px-2 py-2 text-right font-semibold">Solved</th>
              <th className="px-2 py-2 font-semibold">Offer</th>
            </tr>
          </thead>
          <tbody className="cascade">
            {shown.slice(0, limit).map((row) => {
              const offer = row.offers.find((item) => item.fullTime) ?? row.offers[0];
              return (
                <tr
                  key={row.slug}
                  className={cn(
                    'border-b border-slate-100',
                    fullTime(row) && 'bg-amber-50/50 dark:bg-amber-900/10'
                  )}
                >
                  <td className="py-2 pr-2">
                    {studentLink(
                      row.slug,
                      <span className="text-brand-700 font-semibold hover:underline">
                        {fullTime(row) ? '★ ' : ''}
                        {row.name}
                      </span>
                    )}
                    <span className="block text-xs text-slate-500">
                      {row.campus} · {cohortLabel(row.program, row.year)}
                    </span>
                  </td>
                  <td className={cn(td, 'text-base font-bold')}>{cell(readinessOf(row), '')}</td>
                  <td className={td}>{cell(mockAverage(row))}</td>
                  <td className={td}>{cell(row.attendance)}</td>
                  <td className={td}>{cell(row.exams)}</td>
                  <td className={td}>{row.solved ?? '—'}</td>
                  <td className="px-2 py-2 text-xs">
                    {offer ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                        {offer.company}
                        {offer.fullTime ? (offer.lpa ? ` · ₹${offer.lpa} L` : '') : ' · Internship'}
                      </span>
                    ) : (
                      <span className="text-slate-400">No offer yet</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {shown.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((current) => current + 50)}
          className="text-brand-700 mt-2 text-xs font-semibold hover:underline"
        >
          Show More ({(shown.length - limit).toLocaleString('en-IN')} left)
        </button>
      )}
      {!shown.length && <p className="mt-2 text-sm text-slate-500">No students in this view.</p>}
    </section>
  );
}

// --- Every offer ------------------------------------------------------------------------------------------

interface OfferRow {
  row: CodingStudent;
  offer: CodingStudent['offers'][number];
}
const JOIN_TONE: Record<string, string> = {
  'Joined, working': 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-200',
  'Joining awaited': 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-200',
};
const joinTone = (value: string | null | undefined) =>
  value
    ? (JOIN_TONE[value] ?? 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-200')
    : 'text-slate-400';
const day = (value: string | null | undefined) =>
  value
    ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—';
const pay = (offer: OfferRow['offer']) =>
  offer.lpa
    ? `₹${offer.lpa} LPA`
    : offer.stipend
      ? `₹${offer.stipend.toLocaleString('en-IN')}/month`
      : '—';

export function EveryOffer({
  students,
  scope,
  studentLink,
}: {
  students: CodingStudent[];
  scope: string;
  studentLink: (slug: string, children: ReactNode) => ReactNode;
}) {
  const [kind, setKind] = useState<'full' | 'intern' | 'all'>('full');
  const [sort, setSort] = useState<'date' | 'ctc' | 'company'>('date');
  const [q, setQ] = useState('');
  const batchFold = useFold(true);
  // One campus in view: its offers show straight away.
  const campusFold = useFold(new Set(students.map((row) => row.campus)).size === 1);
  const offers: OfferRow[] = students.flatMap((row) => row.offers.map((offer) => ({ row, offer })));
  const needle = q.trim().toLowerCase();
  const list = offers
    .filter(({ offer }) => kind === 'all' || (kind === 'full' ? offer.fullTime : !offer.fullTime))
    .filter(
      ({ row, offer }) =>
        !needle ||
        `${row.name} ${offer.company ?? ''} ${offer.role ?? ''} ${offer.crc ?? ''}`
          .toLowerCase()
          .includes(needle)
    )
    .sort((a, b) =>
      sort === 'ctc'
        ? (b.offer.lpa ?? 0) - (a.offer.lpa ?? 0)
        : sort === 'company'
          ? (a.offer.company ?? '').localeCompare(b.offer.company ?? '')
          : (b.offer.selected ?? '').localeCompare(a.offer.selected ?? '')
    );
  if (!offers.length) return null;
  const sumUp = (items: OfferRow[]) => {
    const ctc = items
      .map((item) => item.offer.lpa)
      .filter((value): value is number => value != null);
    return {
      offers: items.length,
      students: new Set(items.map((item) => item.row.slug)).size,
      companies: new Set(items.map((item) => item.offer.company)).size,
      avg: ctc.length ? ctc.reduce((a, b) => a + b, 0) / ctc.length : null,
      max: ctc.length ? Math.max(...ctc) : null,
      joined: items.filter((item) => item.offer.joining === 'Joined, working').length,
      awaited: items.filter((item) => item.offer.joining === 'Joining awaited').length,
    };
  };
  const line = (items: OfferRow[]) => {
    const s = sumUp(items);
    return (
      <span className="text-xs font-normal text-slate-500">
        <b className="text-amber-700">★ {s.offers} offers</b> · {s.students} students ·{' '}
        {s.companies} companies
        {s.avg != null && ` · avg ₹${s.avg.toFixed(2)} L · highest ₹${s.max} L`} ·{' '}
        <span className="text-emerald-700">{s.joined} joined</span> ·{' '}
        <span className="text-amber-700">{s.awaited} awaited</span>
      </span>
    );
  };
  const batches = groupBy(list, (item) => `${item.row.program}|${item.row.year}`).sort(
    ([, a], [, b]) =>
      compareProgram(a[0].row.program, b[0].row.program) ||
      (a[0].row.year ?? 0) - (b[0].row.year ?? 0)
  );
  const top = groupBy(list, (item) => item.offer.company ?? '—')
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 6);
  const columns: ExportColumn<OfferRow>[] = [
    { header: 'Student', value: ({ row }) => row.name },
    { header: 'Username', value: ({ row }) => row.slug },
    { header: 'Campus', value: ({ row }) => row.campus },
    { header: 'Batch', value: ({ row }) => cohortLabel(row.program, row.year) },
    { header: 'Company', value: ({ offer }) => offer.company },
    { header: 'Role', value: ({ offer }) => offer.role },
    { header: 'Full-time', value: ({ offer }) => (offer.fullTime ? 'Yes' : 'Internship') },
    { header: 'CTC (LPA)', value: ({ offer }) => offer.lpa ?? null },
    { header: 'Stipend / month', value: ({ offer }) => offer.stipend ?? null },
    { header: 'Selected on', value: ({ offer }) => offer.selected ?? null },
    { header: 'Joining', value: ({ offer }) => offer.joining ?? null },
    { header: 'CRC', value: ({ offer }) => offer.crc ?? null },
  ];
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={BadgeIndianRupee}
        title="Every Offer"
        description={<>Every offer by batch, then campus. {line(list)}</>}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Search name, company, role"
              aria-label="Search offers"
              className="bg-surface w-52 rounded-full border border-slate-300 px-3 py-1.5 text-sm"
            />
            <ExportButtons name={`offers-${scope}`} sheet="Offers" columns={columns} rows={list} />
          </div>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {top.map(([company, items]) => (
            <button
              key={company}
              type="button"
              onClick={() => setQ(company === '—' ? '' : company)}
              className="rounded-full border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-100"
            >
              {company} · {items.length}
            </button>
          ))}
          {needle && (
            <button
              type="button"
              onClick={() => setQ('')}
              className="bg-brand-800 rounded-full px-2.5 py-1 text-xs text-white"
            >
              Clear ×
            </button>
          )}
        </div>
        <div className="flex gap-2">
          {(
            [
              ['full', 'Full-Time'],
              ['intern', 'Internships'],
              ['all', 'All'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              onClick={() => setKind(id)}
              className={cn(
                'rounded-lg px-2.5 py-1 text-xs font-semibold',
                kind === id ? 'bg-brand-800 text-white' : 'text-slate-600 hover:bg-slate-100'
              )}
            >
              {label}
            </button>
          ))}
          <span className="w-px bg-slate-200" />
          {(
            [
              ['date', 'Latest'],
              ['ctc', 'CTC'],
              ['company', 'Company'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={sort === id}
              onClick={() => setSort(id)}
              className={cn(
                'rounded-lg px-2.5 py-1 text-xs font-semibold',
                sort === id ? 'bg-brand-800 text-white' : 'text-slate-600 hover:bg-slate-100'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-2 pr-2 font-semibold">Student</th>
              <th className="px-2 py-2 font-semibold">Company and Role</th>
              <th className="px-2 py-2 text-right font-semibold">CTC</th>
              <th className="px-2 py-2 font-semibold">Selected</th>
              <th className="px-2 py-2 font-semibold">Joining</th>
              <th className="px-2 py-2 font-semibold">CRC</th>
            </tr>
          </thead>
          <tbody className="cascade">
            {batches.map(([key, items]) => {
              const open = batchFold.isOpen(key) || Boolean(needle);
              return (
                <Fragment key={key}>
                  <tr
                    onClick={() => batchFold.toggle(key)}
                    className="cursor-pointer border-b border-slate-200 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/50"
                  >
                    <td colSpan={6} className="py-2 pr-2 pl-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <Chevron open={open} />
                        <b>{cohortLabel(items[0].row.program, items[0].row.year)}</b>
                        {line(items)}
                      </span>
                    </td>
                  </tr>
                  {open &&
                    groupBy(items, (item) => item.row.campus).map(([campus, rows]) => {
                      const ckey = `${key}|${campus}`;
                      const copen = campusFold.isOpen(ckey) || Boolean(needle);
                      return (
                        <Fragment key={ckey}>
                          <tr
                            onClick={() => campusFold.toggle(ckey)}
                            className="cursor-pointer border-b border-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/30"
                          >
                            <td colSpan={6} className="py-1.5 pr-2 pl-7">
                              <span className="flex flex-wrap items-center gap-2">
                                <Chevron open={copen} />
                                <span className="font-semibold">{campus}</span>
                                {line(rows)}
                              </span>
                            </td>
                          </tr>
                          {copen &&
                            rows.map(({ row, offer }, index) => (
                              <tr
                                key={`${row.slug}|${index}`}
                                className="border-b border-slate-100 bg-amber-50/30 dark:bg-amber-900/5"
                              >
                                <td className="py-1.5 pr-2 pl-14">
                                  {studentLink(
                                    row.slug,
                                    <span className="text-brand-700 font-semibold hover:underline">
                                      ★ {row.name}
                                    </span>
                                  )}
                                </td>
                                <td className="px-2 py-1.5">
                                  {offer.company ?? '—'}
                                  <span className="block text-xs text-slate-500">
                                    {offer.role ?? ''}
                                    {offer.fullTime ? '' : ' · Internship'}
                                  </span>
                                </td>
                                <td className={cn(td, 'font-semibold')}>{pay(offer)}</td>
                                <td className="px-2 py-1.5 text-xs whitespace-nowrap">
                                  {day(offer.selected)}
                                </td>
                                <td className="px-2 py-1.5">
                                  <span
                                    className={cn(
                                      'rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                                      joinTone(offer.joining)
                                    )}
                                  >
                                    {offer.joining ?? 'Not updated'}
                                  </span>
                                </td>
                                <td className="px-2 py-1.5 text-xs text-slate-600">
                                  {offer.crc ?? '—'}
                                </td>
                              </tr>
                            ))}
                        </Fragment>
                      );
                    })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="mt-2 text-sm text-slate-500">No offers match.</p>}
    </section>
  );
}
