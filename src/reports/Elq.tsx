// PRIME ELQ training (Aptitude, Communication) in the PDF reports, as on the Campuses page's ELQ
// Training section (api/_elq.ts): each batch's classes and hours against the plan, attendance,
// syllabus topics, tests and scores, faculty, and where the syllabus has reached.

import { Page, Text, View } from '@react-pdf/renderer';

import { cohortLabel, compareProgram } from '@/lib/cohorts';
import { ELQ_LABEL, moduleState, type ElqGroup, type ReportElq } from '@/lib/elq';
import { LINE, MUTED, ReportFooter, base, formatNumber } from '@/reports/shared';

const share = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : null;
const color = (value: number | null) =>
  value == null ? MUTED : value >= 70 ? '#10b981' : value >= 40 ? '#f59e0b' : '#ef4444';
const head = { fontSize: 6.5, fontWeight: 700, color: MUTED, letterSpacing: 0.4 } as const;
const hours = (value: number | null) => (value == null ? '—' : String(Number(value.toFixed(1))));

const COLUMNS: {
  label: string;
  width: number;
  value: (row: ElqGroup) => string;
  tone?: (row: ElqGroup) => number | null;
}[] = [
  { label: 'BATCH', width: 92, value: (row) => cohortLabel(row.program, row.admission_year) },
  { label: 'TRACK', width: 70, value: (row) => ELQ_LABEL[row.track] },
  { label: 'STUDENTS', width: 42, value: (row) => formatNumber(row.students) },
  { label: 'CLASSES', width: 40, value: (row) => (row.classes ? formatNumber(row.classes) : '—') },
  { label: 'HOURS / SEC', width: 56, value: (row) => hours(row.hours_per_section) },
  { label: 'PLANNED', width: 42, value: (row) => hours(row.planned_hours) },
  {
    label: 'VS PLAN',
    width: 40,
    value: (row) => {
      const value =
        row.planned_hours && row.hours_per_section != null
          ? share(row.hours_per_section, row.planned_hours)
          : null;
      return value == null ? '—' : `${value}%`;
    },
    tone: (row) =>
      row.planned_hours && row.hours_per_section != null
        ? share(row.hours_per_section, row.planned_hours)
        : null,
  },
  {
    label: 'ATTENDANCE',
    width: 58,
    value: (row) => (row.attendance == null ? '—' : `${row.attendance}%`),
    tone: (row) => row.attendance,
  },
  {
    label: 'TOPICS',
    width: 38,
    value: (row) => (row.modules ? `${row.modules_started}/${row.modules}` : '—'),
  },
  {
    label: 'TESTS OUT',
    width: 44,
    value: (row) => (row.created ? `${row.published}/${row.created}` : '—'),
  },
  {
    label: 'SUBMITTED',
    width: 46,
    value: (row) => {
      const value = share(row.attempted, row.assigned);
      return value == null ? '—' : `${value}%`;
    },
    tone: (row) => share(row.attempted, row.assigned),
  },
  {
    label: 'AVG SCORE',
    width: 44,
    value: (row) => (row.avg_score == null ? '—' : `${row.avg_score}%`),
    tone: (row) => row.avg_score,
  },
  { label: 'FACULTY', width: 132, value: (row) => row.trainers ?? '—' },
];

/** One campus's ELQ training: a landscape page that runs on if it is long. */
export function ElqPage({ entry, label }: { entry: ReportElq; label: string }) {
  if (!entry.groups.length) return null;
  const groups = [...entry.groups].sort(
    (a, b) =>
      compareProgram(a.program, b.program) ||
      a.admission_year - b.admission_year ||
      a.track.localeCompare(b.track)
  );
  const modulesOf = (group: ElqGroup) =>
    entry.modules.filter(
      (row) =>
        row.campus_id === group.campus_id &&
        row.program === group.program &&
        row.admission_year === group.admission_year &&
        row.track === group.track
    );
  return (
    <Page
      size="A4"
      orientation="landscape"
      style={[base.page, { paddingTop: 28, paddingHorizontal: 32 }]}
      wrap
    >
      <Text style={{ fontSize: 16, fontWeight: 800 }}>PRIME ELQ Training · {entry.campus}</Text>
      <Text style={{ fontSize: 8.5, color: MUTED, marginTop: 3 }}>
        Employability: the LMS subjects named PRIME Aptitude and PRIME Communication. Classes,
        hours, faculty and attendance from the LMS timetable; topics, tests and scores from the LMS.
        Hours are per section; planned hours are HQ&apos;s, else the LMS credits × 15.
      </Text>

      <View style={{ marginTop: 12 }}>
        <View
          style={{
            flexDirection: 'row',
            paddingVertical: 4,
            paddingHorizontal: 4,
            borderBottomWidth: 0.75,
            borderBottomColor: LINE,
          }}
          fixed
        >
          {COLUMNS.map((column) => (
            <Text key={column.label} style={[head, { width: column.width }]}>
              {column.label}
            </Text>
          ))}
        </View>
        {groups.map((row, index) => (
          <View
            key={`${row.program}|${row.admission_year}|${row.track}`}
            wrap={false}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingVertical: 3.5,
              paddingHorizontal: 4,
              borderBottomWidth: 0.5,
              borderBottomColor: LINE,
              backgroundColor: index % 2 ? '#fbfcfe' : 'white',
            }}
          >
            {COLUMNS.map((column) => (
              <Text
                key={column.label}
                style={{
                  width: column.width,
                  fontSize: column.label === 'FACULTY' ? 6.5 : 7.5,
                  fontWeight: column.label === 'BATCH' ? 700 : 400,
                  color: column.tone ? color(column.tone(row)) : undefined,
                }}
              >
                {column.value(row)}
              </Text>
            ))}
          </View>
        ))}
      </View>

      <Text style={{ fontSize: 10.5, fontWeight: 800, marginTop: 14, marginBottom: 4 }}>
        Where the Syllabus Has Reached
      </Text>
      {groups.map((group) => {
        const modules = modulesOf(group);
        if (!modules.length) return null;
        const named = (state: ReturnType<typeof moduleState>) =>
          modules.filter((row) => moduleState(row) === state).map((row) => row.module);
        const covered = named('covered');
        const progress = named('progress');
        const pending = named('pending');
        return (
          <View
            key={`${group.program}|${group.admission_year}|${group.track}`}
            wrap={false}
            style={{ marginBottom: 5 }}
          >
            <Text style={{ fontSize: 7.5, fontWeight: 700 }}>
              {cohortLabel(group.program, group.admission_year)} · {ELQ_LABEL[group.track]} ·{' '}
              {covered.length} of {modules.length} topics covered
            </Text>
            <Text style={{ fontSize: 7, color: MUTED, marginTop: 1 }}>
              {[
                covered.length && `Covered: ${covered.join(', ')}`,
                progress.length && `In progress: ${progress.join(', ')}`,
                pending.length && `Not started: ${pending.join(', ')}`,
              ]
                .filter(Boolean)
                .join('   ·   ')}
            </Text>
          </View>
        );
      })}
      <ReportFooter label={label} />
    </Page>
  );
}
