// The syllabus: one per program and semester, the same at every campus. Everyone can read it;
// HQ and super admins add and edit it here (typed in, or pasted from a spreadsheet).

import { useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  ChevronDown,
  ClipboardPaste,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';

import {
  PROGRAMS,
  SEMESTERS,
  TRACK_LABELS,
  useArchiveSyllabus,
  useSaveSyllabus,
  type ClassLog,
  type Syllabus,
  type SyllabusInput,
  type Track,
} from '@/lib/delivery';
import { cn } from '@/lib/utils';
import { Dialog, ErrorNote, card, field, label, primaryButton, quietButton } from './ui';

/** Topics in order, grouped under their unit. */
function units(topics: Syllabus['topics']) {
  return topics.reduce<{ unit: string; topics: Syllabus['topics'] }[]>((list, topic) => {
    const unit = topic.unit ?? '';
    const last = list[list.length - 1];
    if (last && last.unit === unit) last.topics.push(topic);
    else list.push({ unit, topics: [topic] });
    return list;
  }, []);
}

/** One syllabus's topics, with the classes logged on each (when logs are given). */
export function SyllabusTopics({ syllabus, logs }: { syllabus: Syllabus; logs?: ClassLog[] }) {
  const logged = new Map<string, { classes: number; minutes: number; approved: boolean }>();
  for (const log of logs ?? []) {
    if (!log.topicId || log.status === 'rejected') continue;
    const entry = logged.get(log.topicId) ?? { classes: 0, minutes: 0, approved: false };
    entry.classes += 1;
    entry.minutes += log.minutes;
    entry.approved ||= log.status === 'approved';
    logged.set(log.topicId, entry);
  }
  return (
    <div className="space-y-3">
      {units(syllabus.topics).map((unit, index) => (
        <div key={`${unit.unit}-${index}`}>
          {unit.unit && (
            <p className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              {unit.unit}
            </p>
          )}
          <ol className="space-y-1">
            {unit.topics.map((topic) => {
              const done = logged.get(topic.id);
              return (
                <li
                  key={topic.id}
                  className="flex flex-wrap items-baseline gap-x-3 rounded-lg px-2 py-1.5 text-sm odd:bg-slate-50 dark:odd:bg-slate-800/30"
                >
                  <span className="w-7 shrink-0 text-right text-xs text-slate-400 tabular-nums">
                    {topic.position}.
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{topic.title}</span>
                    {topic.subtopics.length > 0 && (
                      <span className="block text-xs text-slate-500">
                        {topic.subtopics.join(' · ')}
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {[
                      topic.plannedHours !== null ? `${topic.plannedHours}h planned` : null,
                      topic.targetQuestions !== null ? `${topic.targetQuestions} questions` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {logs && (
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        done?.approved
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                          : done
                            ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'
                            : 'text-slate-400'
                      )}
                    >
                      {done
                        ? `${done.classes} class${done.classes === 1 ? '' : 'es'}${done.approved ? '' : ' · waiting'}`
                        : 'Not yet'}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}

/** Read-only: the syllabi a trainer teaches first, then the rest. */
export function SyllabusList({
  syllabi,
  highlight,
  logs,
}: {
  syllabi: Syllabus[];
  highlight: { program: string; semester: number; label: string }[];
  logs: ClassLog[];
}) {
  const mineFirst = [...syllabi].sort((a, b) => {
    const mine = (item: Syllabus) =>
      highlight.some((h) => h.program === item.program && h.semester === item.semester) ? 0 : 1;
    return mine(a) - mine(b);
  });
  const [open, setOpen] = useState<string | null>(mineFirst[0]?.id ?? null);
  if (!syllabi.length) {
    return (
      <p className={cn(card, 'p-6 text-center text-sm text-slate-600')}>
        No syllabus has been uploaded yet. Until then, type the topic when you log a class.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {mineFirst.map((item) => {
        const batches = highlight.filter(
          (h) => h.program === item.program && h.semester === item.semester
        );
        return (
          <section key={item.id} className={cn(card, 'overflow-hidden')}>
            <button
              type="button"
              onClick={() => setOpen(open === item.id ? null : item.id)}
              aria-expanded={open === item.id}
              className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left sm:px-5"
            >
              <BookOpenCheck className="text-brand-600 size-5" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{item.name}</span>
                <span className="block text-xs text-slate-500">
                  {item.program} · Semester {item.semester} · {item.topics.length} topics
                  {item.plannedHours ? ` · ${item.plannedHours}h planned` : ''}
                  {batches.length ? ` · ${batches.map((batch) => batch.label).join(', ')}` : ''}
                </span>
              </span>
              <ChevronDown
                className={cn('size-4 text-slate-400 transition', open === item.id && 'rotate-180')}
                aria-hidden
              />
            </button>
            {open === item.id && (
              <div className="border-t border-slate-200 px-4 py-3 sm:px-5">
                <SyllabusTopics syllabus={item} logs={logs} />
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Staff: every program's semesters, with the syllabus of each (HQ edits them). */
export function SyllabusTab({ syllabi, canEdit }: { syllabi: Syllabus[]; canEdit: boolean }) {
  const [track, setTrack] = useState<Track>('coding');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<SyllabusInput | null>(null);
  const archive = useArchiveSyllabus();
  const shown = syllabi.filter((item) => item.track === track);
  const opened = syllabi.find((item) => item.id === open) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-slate-600">
          One syllabus per program and semester, the same at every campus. Trainers pick its topics
          when they log a class, and the campus pages show each batch's progress through it.
        </p>
        <select
          aria-label="Track"
          value={track}
          onChange={(event) => setTrack(event.target.value as Track)}
          className="bg-surface rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-medium"
        >
          {(Object.keys(TRACK_LABELS) as Track[]).map((item) => (
            <option key={item} value={item}>
              {TRACK_LABELS[item]}
            </option>
          ))}
        </select>
      </div>
      {archive.error && <ErrorNote>{archive.error.message}</ErrorNote>}

      {PROGRAMS.map((program) => (
        <section key={program} className={cn(card, 'p-4 sm:p-5')}>
          <h3 className="font-bold">{program}</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: SEMESTERS[program] }, (_, index) => index + 1).map((semester) => {
              const item = shown.find(
                (syllabus) => syllabus.program === program && syllabus.semester === semester
              );
              return item ? (
                <button
                  key={semester}
                  type="button"
                  onClick={() => setOpen(open === item.id ? null : item.id)}
                  className={cn(
                    'rounded-xl border px-3 py-2.5 text-left transition',
                    open === item.id
                      ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30'
                      : 'border-slate-200 hover:border-slate-300'
                  )}
                >
                  <span className="block text-xs font-semibold text-slate-500">
                    Semester {semester}
                  </span>
                  <span className="block truncate text-sm font-semibold">{item.name}</span>
                  <span className="block text-xs text-slate-500">
                    {item.topics.length} topics
                    {item.plannedHours ? ` · ${item.plannedHours}h` : ''}
                  </span>
                </button>
              ) : (
                <div
                  key={semester}
                  className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-2.5"
                >
                  <span>
                    <span className="block text-xs font-semibold text-slate-500">
                      Semester {semester}
                    </span>
                    <span className="block text-sm text-slate-400">No syllabus yet</span>
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          track,
                          program,
                          semester,
                          name: `${program} Semester ${semester}`,
                          plannedHours: null,
                          topics: [],
                        })
                      }
                      className={quietButton}
                    >
                      <Plus className="size-3.5" aria-hidden />
                      Add
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {opened && opened.program === program && opened.track === track && (
            <div className="mt-4 border-t border-slate-200 pt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">
                  <b>{opened.name}</b> · {opened.topics.length} topics
                  {opened.plannedHours ? ` · ${opened.plannedHours} hours planned` : ''}
                  {opened.updatedBy ? ` · last changed by ${opened.updatedBy}` : ''}
                </p>
                {canEdit && (
                  <span className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          id: opened.id,
                          track: opened.track,
                          program: opened.program,
                          semester: opened.semester,
                          name: opened.name,
                          plannedHours: opened.ownPlannedHours,
                          topics: opened.topics.map((topic) => ({
                            id: topic.id,
                            unit: topic.unit ?? '',
                            title: topic.title,
                            subtopics: topic.subtopics,
                            plannedHours: topic.plannedHours,
                            targetQuestions: topic.targetQuestions,
                          })),
                        })
                      }
                      className={quietButton}
                    >
                      <Pencil className="size-3.5" aria-hidden />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={archive.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Retire "${opened.name}"? Trainers will no longer see it; classes already logged keep their topics.`
                          )
                        ) {
                          archive.mutate(opened.id, { onSuccess: () => setOpen(null) });
                        }
                      }}
                      className={cn(quietButton, 'hover:text-red-700')}
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                      Retire
                    </button>
                  </span>
                )}
              </div>
              <SyllabusTopics syllabus={opened} />
            </div>
          )}
        </section>
      ))}

      {editing && <SyllabusEditor initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** A topic being edited: subtopics as typed ("a; b"), split when saved. */
type TopicDraft = Omit<SyllabusInput['topics'][number], 'subtopics'> & {
  key: string;
  subtopicsText: string;
};
let nextKey = 0;
const keyed = ({ subtopics, ...topic }: SyllabusInput['topics'][number]): TopicDraft => ({
  ...topic,
  subtopicsText: subtopics.join('; '),
  key: `t${nextKey++}`,
});
const splitSubtopics = (value: string) =>
  value
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean);

/**
 * Rows pasted from a spreadsheet (tab-separated) or typed with "|": Unit | Topic | Subtopics |
 * Hours | Questions. A line with one column is a topic; a line starting with # starts a unit;
 * subtopics are split at ; or ,. An empty unit carries on the one above (merged cells).
 */
export function parseTopics(text: string): SyllabusInput['topics'] {
  const topics: SyllabusInput['topics'] = [];
  let unit = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      unit = line.replace(/^#+/, '').trim();
      continue;
    }
    const cols = (raw.includes('\t') ? raw.split('\t') : line.split('|')).map((col) => col.trim());
    if (/^(unit|module)$/i.test(cols[0]) || (cols.length > 1 && /^topics?$/i.test(cols[1]))) {
      continue; // a header row
    }
    if (cols.length === 1) {
      topics.push({
        unit,
        title: cols[0],
        subtopics: [],
        plannedHours: null,
        targetQuestions: null,
      });
      continue;
    }
    const [unitCol, title, subtopics = '', hours = '', questions = ''] = cols;
    if (unitCol) unit = unitCol;
    if (!title) continue;
    const hoursValue = Number(hours);
    const questionsValue = Number(questions);
    topics.push({
      unit,
      title,
      subtopics: subtopics
        .split(/[;,]/)
        .map((item) => item.trim())
        .filter(Boolean),
      plannedHours: hours && Number.isFinite(hoursValue) ? hoursValue : null,
      targetQuestions: questions && Number.isInteger(questionsValue) ? questionsValue : null,
    });
  }
  return topics;
}

function SyllabusEditor({ initial, onClose }: { initial: SyllabusInput; onClose: () => void }) {
  const save = useSaveSyllabus();
  const [name, setName] = useState(initial.name);
  const [plannedHours, setPlannedHours] = useState(initial.plannedHours?.toString() ?? '');
  const [topics, setTopics] = useState<TopicDraft[]>(() => initial.topics.map(keyed));
  const [paste, setPaste] = useState<string | null>(initial.topics.length ? null : '');
  const parsed = useMemo(() => (paste ? parseTopics(paste) : []), [paste]);
  const topicHours = topics.reduce((sum, topic) => sum + (topic.plannedHours ?? 0), 0);

  const update = (key: string, patch: Partial<TopicDraft>) =>
    setTopics(topics.map((topic) => (topic.key === key ? { ...topic, ...patch } : topic)));
  const move = (index: number, by: number) => {
    const next = [...topics];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    setTopics(next);
  };

  return (
    <Dialog
      title={`${initial.id ? 'Edit' : 'Add'} Syllabus · ${initial.program} Semester ${initial.semester}`}
      onClose={onClose}
      wide
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(
            {
              id: initial.id,
              track: initial.track,
              program: initial.program,
              semester: initial.semester,
              name,
              plannedHours: plannedHours.trim() === '' ? null : Number(plannedHours),
              topics: topics.map(({ key: _key, subtopicsText, ...topic }) => ({
                ...topic,
                subtopics: splitSubtopics(subtopicsText),
              })),
            },
            { onSuccess: onClose }
          );
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="syllabus-name" className={label}>
              Name
            </label>
            <input
              id="syllabus-name"
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={field}
            />
          </div>
          <div>
            <label htmlFor="syllabus-hours" className={label}>
              Hours planned per section
            </label>
            <input
              id="syllabus-hours"
              type="number"
              min={0}
              max={2000}
              value={plannedHours}
              onChange={(event) => setPlannedHours(event.target.value)}
              placeholder={topicHours ? `${Math.round(topicHours)} (the topics' hours)` : 'e.g. 60'}
              className={field}
            />
          </div>
        </div>

        {paste !== null ? (
          <div className="space-y-2 rounded-xl border border-slate-200 p-3">
            <label htmlFor="syllabus-paste" className={label}>
              Paste the topics from a spreadsheet, one per row: Unit, Topic, Subtopics (separated by
              ; or ,), Hours, Target questions. Only Topic is needed. Or type one topic per line,
              with a line starting with # for each unit.
            </label>
            <textarea
              id="syllabus-paste"
              rows={8}
              value={paste}
              onChange={(event) => setPaste(event.target.value)}
              placeholder={
                '# Arrays and Strings\nArrays basics | Traversal; Prefix sums | 4 | 20\nTwo pointers | | 3 | 15\n# Recursion\nRecursion basics'
              }
              className={cn(field, 'font-mono text-xs')}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                {parsed.length ? `${parsed.length} topics read` : 'Nothing read yet'}
              </span>
              <span className="flex gap-2">
                {topics.length > 0 && (
                  <button type="button" onClick={() => setPaste(null)} className={quietButton}>
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  disabled={!parsed.length}
                  onClick={() => {
                    setTopics([...topics, ...parsed.map(keyed)]);
                    setPaste(null);
                  }}
                  className={quietButton}
                >
                  <Plus className="size-3.5" aria-hidden />
                  Add {parsed.length || ''} Topics
                </button>
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setTopics([
                  ...topics,
                  keyed({
                    unit: topics[topics.length - 1]?.unit ?? '',
                    title: '',
                    subtopics: [],
                    plannedHours: null,
                    targetQuestions: null,
                  }),
                ])
              }
              className={quietButton}
            >
              <Plus className="size-3.5" aria-hidden />
              Add a Topic
            </button>
            <button type="button" onClick={() => setPaste('')} className={quietButton}>
              <ClipboardPaste className="size-3.5" aria-hidden />
              Paste Topics
            </button>
          </div>
        )}

        {topics.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/40">
                <tr>
                  <th className="w-10 px-2 py-2">#</th>
                  <th className="w-40 px-2 py-2">Unit</th>
                  <th className="px-2 py-2">Topic</th>
                  <th className="px-2 py-2">Subtopics (separated by ;)</th>
                  <th className="w-20 px-2 py-2">Hours</th>
                  <th className="w-24 px-2 py-2">Questions</th>
                  <th className="w-24 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topics.map((topic, index) => (
                  <tr key={topic.key}>
                    <td className="px-2 py-1.5 text-xs text-slate-400 tabular-nums">{index + 1}</td>
                    <td className="px-2 py-1.5">
                      <input
                        aria-label={`Unit of topic ${index + 1}`}
                        value={topic.unit}
                        maxLength={120}
                        onChange={(event) => update(topic.key, { unit: event.target.value })}
                        className={cn(field, 'px-2 py-1')}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        aria-label={`Topic ${index + 1}`}
                        required
                        value={topic.title}
                        maxLength={200}
                        onChange={(event) => update(topic.key, { title: event.target.value })}
                        className={cn(field, 'px-2 py-1')}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        aria-label={`Subtopics of topic ${index + 1}`}
                        value={topic.subtopicsText}
                        onChange={(event) =>
                          update(topic.key, { subtopicsText: event.target.value })
                        }
                        className={cn(field, 'px-2 py-1')}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        aria-label={`Hours for topic ${index + 1}`}
                        type="number"
                        min={0}
                        step={0.5}
                        value={topic.plannedHours ?? ''}
                        onChange={(event) =>
                          update(topic.key, {
                            plannedHours:
                              event.target.value === '' ? null : Number(event.target.value),
                          })
                        }
                        className={cn(field, 'px-2 py-1')}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        aria-label={`Target questions for topic ${index + 1}`}
                        type="number"
                        min={0}
                        value={topic.targetQuestions ?? ''}
                        onChange={(event) =>
                          update(topic.key, {
                            targetQuestions:
                              event.target.value === '' ? null : Number(event.target.value),
                          })
                        }
                        className={cn(field, 'px-2 py-1')}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <span className="flex justify-end gap-0.5">
                        <IconButton
                          label="Move up"
                          disabled={index === 0}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowUp className="size-3.5" aria-hidden />
                        </IconButton>
                        <IconButton
                          label="Move down"
                          disabled={index === topics.length - 1}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowDown className="size-3.5" aria-hidden />
                        </IconButton>
                        <IconButton
                          label="Remove"
                          onClick={() => setTopics(topics.filter((item) => item.key !== topic.key))}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </IconButton>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {save.error && <ErrorNote>{save.error.message}</ErrorNote>}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <span className="text-xs text-slate-500">
            {topics.length} topics{topicHours ? ` · ${Math.round(topicHours * 10) / 10} hours` : ''}
          </span>
          <span className="flex gap-2">
            <button type="button" onClick={onClose} className={quietButton}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={save.isPending || !topics.length}
              className={primaryButton}
            >
              {save.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Save className="size-4" aria-hidden />
              )}
              Save Syllabus
            </button>
          </span>
        </div>
      </form>
    </Dialog>
  );
}

function IconButton({
  label: name,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30"
    >
      {children}
    </button>
  );
}
