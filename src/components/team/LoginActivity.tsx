import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ChevronDown,
  Clock,
  LogIn,
  LogOut,
  Monitor,
  Search,
  Smartphone,
  UserX,
  Users,
} from 'lucide-react';

import { Avatar } from '@/components/common/Avatar';
import { ExportButtons } from '@/components/common/ExportButtons';
import { InlineLoader } from '@/components/common/PageLoader';
import type { ExportColumn } from '@/lib/exportTable';
import { ROLE_LABELS, type Role } from '@/lib/roles';
import { cn } from '@/lib/utils';

// Login Activity on the Team page: who signs in to Vertex, when they sign out, how many days
// they use it and for how long, and which sections they open (api/team.ts?view=activity,
// recorded by api/_activity.ts). Filters narrow it to a role, a designation (Program Heads,
// ALMs…), a campus, a person and a date range.

export interface ActivityMember {
  email: string;
  name: string | null;
  picture: string | null;
  designation: string | null;
  role: Role;
  campusIds: number[];
  lastLoginAt: number | null;
}

interface StaffEvent {
  email: string;
  kind: 'login' | 'logout';
  method: string | null;
  client: string | null;
  device: string | null;
  at: number;
}

interface ActivityDay {
  email: string;
  day: string;
  minutes: number;
  pages: Record<string, number>;
  client: string | null;
  firstSeen: number;
  lastSeen: number;
}

interface ActivityResponse {
  available: boolean;
  from: string;
  to: string;
  since: number | null;
  events: StaffEvent[];
  days: ActivityDay[];
}

type RangeId = 'today' | '7' | '30' | 'month' | 'custom';
type StatusId = 'all' | 'active' | 'inactive';
type SortId = 'name' | 'logins' | 'days' | 'minutes' | 'seen';

const RANGES: { id: RangeId; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7', label: 'Last 7 Days' },
  { id: '30', label: 'Last 30 Days' },
  { id: 'month', label: 'This Month' },
  { id: 'custom', label: 'Custom' },
];

/** Section paths as the menu names them. */
const SECTIONS: Record<string, string> = {
  '/': 'Home',
  '/campuses': 'Campuses',
  '/students': 'Students',
  '/s': 'Student Profiles',
  '/profile': 'Student Profiles',
  '/assessments': 'Assessments',
  '/placements': 'Placements',
  '/prime': 'PRIME',
  '/issues': 'Issues',
  '/resources': 'Resources',
  '/team': 'Team',
  '/account': 'Account',
  '/verify': 'Verify Profiles',
};

const METHODS: Record<string, string> = { google: 'Google', otp: 'Emailed code' };

/** Today in India, as YYYY-MM-DD. */
const indiaToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const shiftDay = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

function rangeOf(id: RangeId, custom: { from: string; to: string }) {
  const today = indiaToday();
  if (id === 'today') return { from: today, to: today };
  if (id === '7') return { from: shiftDay(today, -6), to: today };
  if (id === '30') return { from: shiftDay(today, -29), to: today };
  if (id === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from };
}

/** "ALM · SAGE" and "ALM · ADTU" are both ALMs; "Assistant Professor - ADTU" an Assistant Professor. */
export const designationGroup = (designation: string | null) =>
  designation
    ? designation
        .split(/\s[·-]\s/)[0]
        .trim()
        .replace(/\s+/g, ' ')
    : 'No Designation';

const dateTime = (ms: number) =>
  new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

const ago = (ms: number | null) => {
  if (!ms) return 'Never';
  const minutes = Math.floor((Date.now() - ms) / 60_000);
  if (minutes < 2) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : days < 30 ? `${days} days ago` : dateTime(ms);
};

const duration = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

interface PersonRow {
  member: ActivityMember;
  logins: number;
  logouts: number;
  days: number;
  minutes: number;
  lastSeen: number | null;
  /** Section → visits, most visited first. */
  sections: [string, number][];
  devices: string[];
  daily: Map<string, number>;
  events: StaffEvent[];
}

const field =
  'focus-visible:outline-brand-500 rounded-lg border border-slate-300 bg-surface px-2.5 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-1';

export function LoginActivity({
  members,
  campuses,
}: {
  members: ActivityMember[];
  campuses: { id: number; name: string }[];
}) {
  const [range, setRange] = useState<RangeId>('7');
  const [custom, setCustom] = useState(() => ({
    from: shiftDay(indiaToday(), -13),
    to: indiaToday(),
  }));
  const [role, setRole] = useState<'all' | Role>('all');
  const [designation, setDesignation] = useState('all');
  const [campus, setCampus] = useState('all');
  const [status, setStatus] = useState<StatusId>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortId>('seen');
  const [open, setOpen] = useState<string | null>(null);

  const { from, to } = rangeOf(range, custom);
  const activity = useQuery({
    queryKey: ['team', 'activity', from, to],
    queryFn: async () => {
      const response = await fetch(`/api/team?view=activity&from=${from}&to=${to}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? 'Could not load the activity.');
      return body as ActivityResponse;
    },
    staleTime: 60_000,
  });

  const campusName = useMemo(
    () => new Map(campuses.map((item) => [item.id, item.name])),
    [campuses]
  );
  const designations = useMemo(
    () =>
      [...new Set(members.map((member) => designationGroup(member.designation)))].sort((a, b) =>
        a === 'No Designation' ? 1 : b === 'No Designation' ? -1 : a.localeCompare(b)
      ),
    [members]
  );

  const rows = useMemo<PersonRow[]>(() => {
    const data = activity.data;
    const query = search.trim().toLowerCase();
    return members
      .filter(
        (member) =>
          (role === 'all' || member.role === role) &&
          (designation === 'all' || designationGroup(member.designation) === designation) &&
          (campus === 'all' ||
            (member.role !== 'campus' && campus === 'hq') ||
            member.campusIds.includes(Number(campus))) &&
          (!query ||
            member.email.includes(query) ||
            (member.name ?? '').toLowerCase().includes(query) ||
            (member.designation ?? '').toLowerCase().includes(query))
      )
      .map((member) => {
        const events = (data?.events ?? []).filter((event) => event.email === member.email);
        const days = (data?.days ?? []).filter((day) => day.email === member.email);
        const sections = new Map<string, number>();
        for (const day of days) {
          for (const [path, count] of Object.entries(day.pages)) {
            const label = SECTIONS[path] ?? path;
            sections.set(label, (sections.get(label) ?? 0) + count);
          }
        }
        const devices = new Set<string>();
        for (const event of events) if (event.device) devices.add(event.device);
        for (const day of days)
          if (day.client === 'app' || day.client === 'both') devices.add('Vertex app');
        return {
          member,
          logins: events.filter((event) => event.kind === 'login').length,
          logouts: events.filter((event) => event.kind === 'logout').length,
          days: days.length,
          minutes: days.reduce((sum, day) => sum + day.minutes, 0),
          lastSeen: days.length ? Math.max(...days.map((day) => day.lastSeen)) : null,
          sections: [...sections.entries()].sort((a, b) => b[1] - a[1]),
          devices: [...devices],
          daily: new Map(days.map((day) => [day.day, day.minutes])),
          events,
        };
      })
      .filter((row) => {
        const active = row.days > 0 || row.logins > 0;
        return status === 'all' || (status === 'active' ? active : !active);
      })
      .sort((a, b) => {
        const name = (row: PersonRow) => row.member.name ?? row.member.email;
        if (sort === 'name') return name(a).localeCompare(name(b));
        const value = (row: PersonRow) =>
          sort === 'logins'
            ? row.logins
            : sort === 'days'
              ? row.days
              : sort === 'minutes'
                ? row.minutes
                : (row.lastSeen ?? row.member.lastLoginAt ?? 0);
        return value(b) - value(a) || name(a).localeCompare(name(b));
      });
  }, [activity.data, members, role, designation, campus, status, search, sort]);

  const dayList = useMemo(() => {
    const list: string[] = [];
    for (let day = from; day <= to && list.length < 400; day = shiftDay(day, 1)) list.push(day);
    return list;
  }, [from, to]);

  const active = rows.filter((row) => row.days > 0 || row.logins > 0);
  const totals = {
    people: rows.length,
    active: active.length,
    logins: rows.reduce((sum, row) => sum + row.logins, 0),
    logouts: rows.reduce((sum, row) => sum + row.logouts, 0),
    minutes: rows.reduce((sum, row) => sum + row.minutes, 0),
    never: rows.filter((row) => !row.member.lastLoginAt).length,
  };
  const events = rows
    .flatMap((row) => row.events.map((event) => ({ event, member: row.member })))
    .sort((a, b) => b.event.at - a.event.at);

  const scopeOf = (member: ActivityMember) =>
    member.role === 'campus'
      ? member.campusIds.map((id) => campusName.get(id) ?? `Campus ${id}`).join(', ')
      : 'All Campuses';

  const columns: ExportColumn<PersonRow>[] = [
    { header: 'Name', value: (row) => row.member.name ?? row.member.email.split('@')[0] },
    { header: 'Email', value: (row) => row.member.email },
    { header: 'Designation', value: (row) => row.member.designation },
    { header: 'Access', value: (row) => ROLE_LABELS[row.member.role] },
    { header: 'Campuses', value: (row) => scopeOf(row.member) },
    { header: 'Sign-ins', value: (row) => row.logins },
    { header: 'Sign-outs', value: (row) => row.logouts },
    { header: 'Days Active', value: (row) => row.days },
    { header: 'Active Minutes', value: (row) => row.minutes },
    {
      header: 'Last Seen',
      value: (row) => (row.lastSeen ? dateTime(row.lastSeen) : 'Not in this range'),
    },
    {
      header: 'Last Sign-in (Ever)',
      value: (row) => (row.member.lastLoginAt ? dateTime(row.member.lastLoginAt) : 'Never'),
    },
    {
      header: 'Most Used',
      value: (row) =>
        row.sections
          .slice(0, 3)
          .map(([label]) => label)
          .join(', '),
    },
    { header: 'Devices', value: (row) => row.devices.join(', ') },
  ];

  const sortHeader = (id: SortId, label: string, className?: string) => (
    <th scope="col" className={cn('px-3 py-2 font-medium', className)}>
      <button
        type="button"
        onClick={() => setSort(id)}
        className={cn(
          'inline-flex items-center gap-1 rounded-md px-1 py-0.5 hover:bg-slate-100',
          sort === id && 'text-brand-700 dark:text-brand-300 font-semibold'
        )}
      >
        {label}
        {sort === id && <span aria-hidden>↓</span>}
      </button>
    </th>
  );

  return (
    <div className="space-y-4">
      <section className="shadow-card bg-surface space-y-3 rounded-2xl border border-slate-200 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range">
          {RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              aria-pressed={range === item.id}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-semibold transition',
                range === item.id
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'bg-surface border-slate-200 text-slate-600 hover:border-slate-300'
              )}
            >
              {item.label}
            </button>
          ))}
          {range === 'custom' && (
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <input
                type="date"
                aria-label="From"
                value={custom.from}
                max={indiaToday()}
                onChange={(event) => setCustom({ ...custom, from: event.target.value })}
                className={field}
              />
              to
              <input
                type="date"
                aria-label="To"
                value={custom.to}
                max={indiaToday()}
                onChange={(event) => setCustom({ ...custom, to: event.target.value })}
                className={field}
              />
            </span>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <label className="relative lg:col-span-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name or email"
              aria-label="Search name or email"
              className={cn(field, 'w-full pl-8')}
            />
          </label>
          <select
            aria-label="Access"
            value={role}
            onChange={(event) => setRole(event.target.value as typeof role)}
            className={field}
          >
            <option value="all">All Access Levels</option>
            <option value="campus">{ROLE_LABELS.campus}</option>
            <option value="hq">{ROLE_LABELS.hq}</option>
            <option value="super_admin">{ROLE_LABELS.super_admin}</option>
          </select>
          <select
            aria-label="Designation"
            value={designation}
            onChange={(event) => setDesignation(event.target.value)}
            className={field}
          >
            <option value="all">All Designations</option>
            {designations.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select
            aria-label="Campus"
            value={campus}
            onChange={(event) => setCampus(event.target.value)}
            className={field}
          >
            <option value="all">All Campuses</option>
            <option value="hq">HQ (Every Campus)</option>
            {campuses.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value as StatusId)}
            className={field}
          >
            <option value="all">Everyone</option>
            <option value="active">Used Vertex in This Range</option>
            <option value="inactive">Did Not Use Vertex</option>
          </select>
        </div>
      </section>

      {activity.isPending ? (
        <InlineLoader label="Loading sign-in activity" />
      ) : activity.isError ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {activity.error.message}
        </p>
      ) : !activity.data.available ? (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Login tracking is ready but its database tables have not been created yet (migration 034).
          Once they are, every sign-in, sign-out and day of use is recorded here.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Tile icon={Users} label="People" value={totals.people} />
            <Tile
              icon={Activity}
              label="Used Vertex"
              value={totals.active}
              hint={
                totals.people ? `${Math.round((totals.active / totals.people) * 100)}%` : undefined
              }
            />
            <Tile icon={LogIn} label="Sign-ins" value={totals.logins} />
            <Tile icon={LogOut} label="Sign-outs" value={totals.logouts} />
            <Tile icon={Clock} label="Active Time" value={duration(totals.minutes)} />
            <Tile
              icon={UserX}
              label="Never Signed In"
              value={totals.never}
              tone={totals.never ? 'warn' : undefined}
            />
          </dl>
          {activity.data.since && activity.data.since > Date.parse(from) && (
            <p className="text-xs text-slate-500">
              Tracking began {dateTime(activity.data.since)}; there is no record before then.
              &ldquo;Last Sign-in (Ever)&rdquo; goes further back.
            </p>
          )}

          <section className="shadow-card bg-surface overflow-hidden rounded-2xl border border-slate-200">
            <div className="flex flex-wrap items-end justify-between gap-2 p-4 pb-2 sm:px-5">
              <div>
                <h2 className="text-lg font-bold">Login Activity by Person</h2>
                <p className="text-sm text-slate-500">
                  Sign-ins, sign-outs and time spent between {from} and {to}. Active time counts
                  minutes with Vertex open and in use. Click a person for their days and sessions.
                </p>
              </div>
              <ExportButtons
                name={`Vertex Login Activity ${from} to ${to}`}
                sheet="Login Activity"
                columns={columns}
                rows={rows}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-y border-slate-200 bg-slate-50/80 text-left text-xs text-slate-600">
                    {sortHeader('name', 'Person', 'pl-4 sm:pl-5')}
                    <th scope="col" className="px-3 py-2 font-medium">
                      Campuses
                    </th>
                    {sortHeader('logins', 'Sign-ins')}
                    <th scope="col" className="px-3 py-2 font-medium">
                      Sign-outs
                    </th>
                    {sortHeader('days', 'Days Active')}
                    {sortHeader('minutes', 'Active Time')}
                    {sortHeader('seen', 'Last Seen')}
                    <th scope="col" className="px-3 py-2 font-medium">
                      Most Used
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const expanded = open === row.member.email;
                    return (
                      <Fragment key={row.member.email}>
                        <tr
                          onClick={() => setOpen(expanded ? null : row.member.email)}
                          className="hover:bg-brand-50/50 cursor-pointer border-b border-slate-100"
                        >
                          <th scope="row" className="py-2.5 pr-3 pl-4 text-left sm:pl-5">
                            <span className="flex items-center gap-2.5">
                              {row.member.picture ? (
                                <img
                                  src={row.member.picture}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="size-8 shrink-0 rounded-full object-cover"
                                />
                              ) : (
                                <Avatar
                                  name={row.member.name ?? row.member.email}
                                  className="size-8"
                                />
                              )}
                              <span className="min-w-0">
                                <span className="block truncate font-semibold text-slate-800">
                                  {row.member.name ?? row.member.email.split('@')[0]}
                                </span>
                                <span className="block truncate text-xs font-normal text-slate-500">
                                  {row.member.designation ?? ROLE_LABELS[row.member.role]}
                                </span>
                              </span>
                              <ChevronDown
                                className={cn(
                                  'ml-auto size-4 shrink-0 text-slate-300 transition',
                                  expanded && 'rotate-180'
                                )}
                                aria-hidden
                              />
                            </span>
                          </th>
                          <td className="max-w-48 truncate px-3 text-xs text-slate-600">
                            {scopeOf(row.member)}
                          </td>
                          <td className="px-3 tabular-nums">{row.logins || '—'}</td>
                          <td className="px-3 text-slate-600 tabular-nums">{row.logouts || '—'}</td>
                          <td className="px-3 tabular-nums">
                            {row.days ? `${row.days} of ${dayList.length}` : '—'}
                          </td>
                          <td className="px-3 tabular-nums">
                            {row.minutes ? duration(row.minutes) : '—'}
                          </td>
                          <td className="px-3 text-xs">
                            {row.lastSeen ? (
                              <span className="font-medium text-slate-700">
                                {ago(row.lastSeen)}
                              </span>
                            ) : (
                              <span
                                className={
                                  row.member.lastLoginAt ? 'text-slate-500' : 'text-amber-700'
                                }
                              >
                                {row.member.lastLoginAt
                                  ? `Signed in ${ago(row.member.lastLoginAt).toLowerCase()}`
                                  : 'Never signed in'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 text-xs text-slate-600">
                            {row.sections.length
                              ? row.sections
                                  .slice(0, 3)
                                  .map(([label]) => label)
                                  .join(', ')
                              : '—'}
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="border-b border-slate-200 bg-slate-50/60">
                            <td colSpan={8} className="px-4 py-3 sm:px-5">
                              <PersonDetail row={row} days={dayList} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
              {rows.length === 0 && (
                <p className="p-5 text-sm text-slate-500">Nobody matches these filters.</p>
              )}
            </div>
          </section>

          <section className="shadow-card bg-surface rounded-2xl border border-slate-200 p-4 sm:p-5">
            <h2 className="text-lg font-bold">Sign-ins and Sign-outs</h2>
            <p className="text-sm text-slate-500">
              Newest first, for the people above. Sessions last 7 days; one that simply runs out has
              no sign-out.
            </p>
            {events.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No sign-ins or sign-outs in this range.</p>
            ) : (
              <ol className="mt-3 divide-y divide-slate-100">
                {events.slice(0, 200).map(({ event, member }) => (
                  <li
                    key={`${event.email}-${event.at}-${event.kind}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
                  >
                    <span
                      className={cn(
                        'inline-flex w-24 items-center gap-1 text-xs font-semibold',
                        event.kind === 'login' ? 'text-emerald-700' : 'text-slate-500'
                      )}
                    >
                      {event.kind === 'login' ? (
                        <LogIn className="size-3.5" aria-hidden />
                      ) : (
                        <LogOut className="size-3.5" aria-hidden />
                      )}
                      {event.kind === 'login' ? 'Signed In' : 'Signed Out'}
                    </span>
                    <span className="w-32 text-xs text-slate-500 tabular-nums">
                      {dateTime(event.at)}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800">
                      {member.name ?? member.email}
                      {member.designation && (
                        <span className="font-normal text-slate-500"> · {member.designation}</span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      {event.client === 'app' ? (
                        <Smartphone className="size-3.5" aria-hidden />
                      ) : (
                        <Monitor className="size-3.5" aria-hidden />
                      )}
                      {[
                        event.client === 'app' ? 'Vertex app' : 'Website',
                        event.method && METHODS[event.method],
                        event.device,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {events.length > 200 && (
              <p className="mt-2 text-xs text-slate-500">
                Showing the latest 200 of {events.length.toLocaleString('en-IN')}. Narrow the
                filters or the dates to see the rest.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: typeof Users;
  label: string;
  value: number | string;
  hint?: string;
  tone?: 'warn';
}) {
  return (
    <div className="shadow-card bg-surface rounded-xl border border-slate-200 p-3">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </dt>
      <dd
        className={cn(
          'mt-1 text-xl font-bold tabular-nums',
          tone === 'warn' ? 'text-amber-700' : 'text-slate-800'
        )}
      >
        {typeof value === 'number' ? value.toLocaleString('en-IN') : value}
        {hint && <span className="ml-1.5 text-xs font-semibold text-slate-400">{hint}</span>}
      </dd>
    </div>
  );
}

/** One person: minutes per day as a strip, and their sign-ins and sign-outs. */
function PersonDetail({ row, days }: { row: PersonRow; days: string[] }) {
  const peak = Math.max(1, ...row.daily.values());
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div>
        <p className="text-xs font-semibold text-slate-600">Minutes Active per Day</p>
        <div className="mt-2 flex h-16 items-end gap-px" aria-label="Minutes active per day">
          {days.map((day) => {
            const minutes = row.daily.get(day) ?? 0;
            return (
              <span
                key={day}
                title={`${day}: ${minutes ? duration(minutes) : 'not used'}`}
                className={cn(
                  'min-w-[3px] flex-1 rounded-t-sm',
                  minutes ? 'bg-brand-500' : 'bg-slate-200'
                )}
                style={{ height: minutes ? `${Math.max(12, (minutes / peak) * 100)}%` : '6%' }}
              />
            );
          })}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-slate-400 tabular-nums">
          <span>{days[0]}</span>
          <span>{days[days.length - 1]}</span>
        </div>
        {row.sections.length > 0 && (
          <p className="mt-3 text-xs text-slate-600">
            <span className="font-semibold">Sections opened: </span>
            {row.sections.map(([label, count]) => `${label} (${count})`).join(', ')}
          </p>
        )}
        {row.devices.length > 0 && (
          <p className="mt-1 text-xs text-slate-600">
            <span className="font-semibold">Devices: </span>
            {row.devices.join(', ')}
          </p>
        )}
      </div>
      <div>
        <p className="text-xs font-semibold text-slate-600">Sign-ins and Sign-outs</p>
        {row.events.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            None in this range
            {row.member.lastLoginAt
              ? `; last signed in ${dateTime(row.member.lastLoginAt)}`
              : '; has never signed in'}
            .
          </p>
        ) : (
          <ol className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1 text-xs">
            {row.events.map((event) => (
              <li key={`${event.at}-${event.kind}`} className="flex gap-2">
                <span
                  className={cn(
                    'w-20 font-semibold',
                    event.kind === 'login' ? 'text-emerald-700' : 'text-slate-500'
                  )}
                >
                  {event.kind === 'login' ? 'Signed In' : 'Signed Out'}
                </span>
                <span className="w-28 text-slate-500 tabular-nums">{dateTime(event.at)}</span>
                <span className="truncate text-slate-600">
                  {[
                    event.client === 'app' ? 'Vertex app' : 'Website',
                    event.method && METHODS[event.method],
                    event.device,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
