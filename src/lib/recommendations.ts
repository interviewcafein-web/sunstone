// Personalised guidance for one student, from their 360° scores (src/lib/insights.ts) and LMS
// metrics: a support level, the fronts they are strong on, the fronts to work on, and concrete
// next steps with the numbers that make them personal ("12 more problems to reach 25").
//
// The same function feeds the student's page, their PDF report and the "Needs Support" lists,
// so every screen tells the same story. Everything is derived from data already loaded; nothing
// is stored.

import type { StudentMetrics } from './assessments';
import {
  DIMENSIONS,
  bandOf,
  dimensionById,
  type DimensionId,
  type GroupStats,
  type StudentInsight,
} from './insights';

export type SupportLevel = 'support' | 'watch' | 'on_track' | 'unknown';

export const SUPPORT_LEVELS: Record<
  SupportLevel,
  { label: string; color: string; tint: string; meaning: string }
> = {
  support: {
    label: 'Needs Support',
    color: '#dc2626',
    tint: '#fef2f2',
    meaning: 'At risk on two fronts or more, or an overall score under 40.',
  },
  watch: {
    label: 'Watch',
    color: '#d97706',
    tint: '#fffbeb',
    meaning: 'At risk on one front, or slipping (falling attendance or scores, tests skipped).',
  },
  on_track: {
    label: 'On Track',
    color: '#059669',
    tint: '#ecfdf5',
    meaning: 'No front in the risk band and nothing slipping.',
  },
  unknown: {
    label: 'Not Enough Data',
    color: '#64748b',
    tint: '#f1f5f9',
    meaning: 'No scores yet on any front.',
  },
};

export interface Highlight {
  dimension: DimensionId;
  label: string;
  /** The value as shown ("92%", "140 solved"). */
  value: string;
  /** Against the batch average, when known: "+12 vs batch". */
  versusPeers?: string;
}

export interface Recommendation {
  dimension?: DimensionId;
  priority: 'high' | 'medium' | 'low';
  title: string;
  /** What to do, with the student's own numbers. */
  action: string;
}

export interface StudentAssessment {
  level: SupportLevel;
  /** Why the level was given, in a few words each. */
  reasons: string[];
  strengths: Highlight[];
  focus: Highlight[];
  recommendations: Recommendation[];
}

const shown = (dimension: DimensionId, insight: StudentInsight) => {
  const value = insight.scores[dimension];
  if (value === null) return '—';
  if (dimension === 'coding') return `${insight.solved ?? value} solved`;
  return `${Math.round(value)}${dimensionById(dimension).suffix}`;
};

const versus = (dimension: DimensionId, value: number | null, peers?: GroupStats) => {
  const avg = peers?.dims[dimension].avg;
  if (value === null || avg == null || (peers?.dims[dimension].n ?? 0) < 5) return undefined;
  const gap = Math.round(value - avg);
  if (gap === 0) return 'level with batch';
  return `${gap > 0 ? '+' : ''}${gap} vs batch`;
};

/** Change between the mean of the last two points and the two before them. */
const recentChange = (points: number[] | null | undefined) => {
  if (!points || points.length < 4) return null;
  const last = points.slice(-2);
  const before = points.slice(-4, -2);
  const avg = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
  return Math.round(avg(last) - avg(before));
};

/**
 * The support level alone, for lists and counts. Same rule as `assessStudent`.
 */
export function supportLevelOf(insight: StudentInsight, metrics?: StudentMetrics): SupportLevel {
  return levelAndReasons(insight, metrics).level;
}

function levelAndReasons(
  insight: StudentInsight,
  metrics?: StudentMetrics
): { level: SupportLevel; reasons: string[] } {
  const withData = DIMENSIONS.filter((d) => insight.scores[d.id] !== null);
  if (withData.length === 0) return { level: 'unknown', reasons: [] };
  const risks = insight.risks.map((id) => dimensionById(id).short);
  if (insight.risks.length >= 2) {
    return { level: 'support', reasons: [`At risk on ${risks.join(', ')}`] };
  }
  if (insight.overall !== null && insight.overall < 40 && withData.length >= 2) {
    return { level: 'support', reasons: [`Overall score ${insight.overall} of 100`] };
  }
  const reasons: string[] = [];
  if (insight.risks.length === 1) reasons.push(`At risk on ${risks[0]}`);
  const attendanceDrop = recentChange(insight.attendanceWeeks);
  if (attendanceDrop !== null && attendanceDrop <= -10) {
    reasons.push(`Attendance down ${-attendanceDrop} points in recent weeks`);
  }
  const testDrop = recentChange(metrics?.test_trend);
  if (testDrop !== null && testDrop <= -15) {
    reasons.push(`Mock test scores down ${-testDrop} points`);
  }
  if (insight.participation !== null && insight.participation < 50) {
    reasons.push(`Attempted ${insight.participation}% of PRIME Mock Tests`);
  }
  return reasons.length ? { level: 'watch', reasons } : { level: 'on_track', reasons: [] };
}

/**
 * Everything the student's page and report show: level, strengths, focus areas and next steps.
 * `peers` (the student's batch) adds "vs batch" comparisons when the batch has enough data.
 */
export function assessStudent(
  insight: StudentInsight,
  metrics?: StudentMetrics,
  peers?: GroupStats
): StudentAssessment {
  const { level, reasons } = levelAndReasons(insight, metrics);
  const first = insight.student.name.split(' ')[0] || 'The student';

  const strengths: Highlight[] = DIMENSIONS.filter(
    (d) => bandOf(d, insight.scores[d.id]) === 'good'
  ).map((d) => ({
    dimension: d.id,
    label: d.label,
    value: shown(d.id, insight),
    versusPeers: versus(d.id, insight.scores[d.id], peers),
  }));

  // Focus: the risk band first, then "ok" fronts furthest from doing well.
  const focus: Highlight[] = DIMENSIONS.filter((d) => {
    const band = bandOf(d, insight.scores[d.id]);
    return band === 'risk' || band === 'ok';
  })
    .sort((a, b) => {
      const rank = (d: (typeof DIMENSIONS)[number]) =>
        bandOf(d, insight.scores[d.id]) === 'risk' ? 0 : 1;
      const gap = (d: (typeof DIMENSIONS)[number]) =>
        (d.good - (insight.scores[d.id] ?? 0)) / d.good;
      return rank(a) - rank(b) || gap(b) - gap(a);
    })
    .map((d) => ({
      dimension: d.id,
      label: d.label,
      value: shown(d.id, insight),
      versusPeers: versus(d.id, insight.scores[d.id], peers),
    }));

  const recs: Recommendation[] = [];
  const add = (rec: Recommendation) => recs.push(rec);

  // Coding practice.
  const coding = dimensionById('coding');
  if (!insight.linked) {
    add({
      dimension: 'coding',
      priority: 'high',
      title: 'Link a coding profile',
      action: `${first} has no usable LeetCode, GFG, Codeforces or CodeChef username. Add one in the coding profile form so practice can be tracked.`,
    });
  } else if (insight.solved !== null) {
    const solved = insight.solved;
    if (solved < coding.risk) {
      add({
        dimension: 'coding',
        priority: 'high',
        title: 'Build a daily coding habit',
        action: `${solved} problems solved. ${coding.risk - solved} more reaches the ${coding.risk}-problem safe line; 2 easy problems a day gets there in about ${Math.ceil((coding.risk - solved) / 2)} days.`,
      });
    } else if (solved < coding.good) {
      add({
        dimension: 'coding',
        priority: 'medium',
        title: 'Keep the coding streak going',
        action: `${solved} solved. ${coding.good - solved} more reaches ${coding.good}, the "doing well" mark; mix in medium problems on arrays, strings and hashing.`,
      });
    }
    if (insight.activeLastWeek === false) {
      add({
        dimension: 'coding',
        priority: solved < coding.risk ? 'high' : 'medium',
        title: 'No coding practice last week',
        action: 'Set a fixed slot each day (even 30 minutes) and check in at the next class.',
      });
    }
  }

  // Attendance.
  const attendance = dimensionById('attendance');
  const att = insight.scores.attendance;
  if (att !== null) {
    if (att < attendance.risk) {
      add({
        dimension: 'attendance',
        priority: 'high',
        title: 'Raise attendance above 75%',
        action: `At ${Math.round(att)}%, ${Math.round(attendance.risk - att)} points under ${attendance.risk}%. Every class from now on counts; talk to ${first} and the guardian about what is getting in the way.`,
      });
    } else if (att < attendance.good) {
      add({
        dimension: 'attendance',
        priority: 'low',
        title: 'Lift attendance to 85%',
        action: `At ${Math.round(att)}%, ${Math.round(attendance.good - att)} points short of ${attendance.good}%.`,
      });
    }
    const drop = recentChange(insight.attendanceWeeks);
    if (drop !== null && drop <= -10) {
      add({
        dimension: 'attendance',
        priority: 'high',
        title: 'Attendance is falling',
        action: `Down ${-drop} points over the last two weeks compared with the two before. Check in this week before it slips further.`,
      });
    }
  }

  // PRIME Mock Tests.
  const tests = dimensionById('tests');
  if (metrics?.released) {
    const missed = metrics.released - (metrics.submitted ?? 0);
    if (missed > 0 && (insight.participation ?? 100) < 80) {
      add({
        dimension: 'tests',
        priority: (insight.participation ?? 0) < 50 ? 'high' : 'medium',
        title: 'Attempt every PRIME Mock Test',
        action: `Submitted ${metrics.submitted ?? 0} of ${metrics.released} released tests; ${missed} missed. Each skipped test is a missed practice round before placements.`,
      });
    }
  }
  const testScore = insight.scores.tests;
  if (testScore !== null) {
    if (testScore < tests.risk) {
      add({
        dimension: 'tests',
        priority: 'high',
        title: 'Revise before the next mock test',
        action: `Averaging ${Math.round(testScore)}% on PRIME Mock Tests (safe line ${tests.risk}%). Go through the wrong answers of the last test with the trainer.`,
      });
    } else if (testScore < tests.good) {
      add({
        dimension: 'tests',
        priority: 'low',
        title: 'Push mock test scores to 70%',
        action: `Averaging ${Math.round(testScore)}%; ${Math.round(tests.good - testScore)} points more reaches ${tests.good}%.`,
      });
    }
    const trend = recentChange(metrics?.test_trend);
    if (trend !== null && trend <= -15) {
      add({
        dimension: 'tests',
        priority: 'medium',
        title: 'Mock test scores are dropping',
        action: `The last two tests average ${-trend} points lower than the two before.`,
      });
    }
  }

  // AMCAT.
  const amcat = dimensionById('amcat');
  const amcatScore = insight.scores.amcat;
  if (amcatScore === null) {
    add({
      dimension: 'amcat',
      priority: 'low',
      title: 'Take an AMCAT',
      action: 'No AMCAT sitting yet. Schedule one so placement readiness can be measured.',
    });
  } else if (amcatScore < amcat.risk) {
    add({
      dimension: 'amcat',
      priority: 'high',
      title: 'Prepare for the next AMCAT',
      action: `Latest AMCAT ${Math.round(amcatScore)} of 100 (safe line ${amcat.risk}). Practise quantitative and logical sections in the AMCAT console before the next sitting.`,
    });
  } else if (amcatScore < amcat.good) {
    add({
      dimension: 'amcat',
      priority: 'low',
      title: 'Lift the AMCAT score',
      action: `Latest ${Math.round(amcatScore)} of 100; ${Math.round(amcat.good - amcatScore)} more reaches ${amcat.good}.`,
    });
  }

  // Internal exams.
  const exams = dimensionById('exams');
  const examScore = insight.scores.exams;
  if (examScore !== null && examScore < exams.risk) {
    add({
      dimension: 'exams',
      priority: 'high',
      title: 'Catch up on core subjects',
      action: `Averaging ${Math.round(examScore)}% in mid and end terms (safe line ${exams.risk}%). Arrange remedial sessions before the next exam.`,
    });
  } else if (examScore !== null && examScore < exams.good) {
    add({
      dimension: 'exams',
      priority: 'low',
      title: 'Improve internal exam marks',
      action: `Averaging ${Math.round(examScore)}%; ${Math.round(exams.good - examScore)} points short of ${exams.good}%.`,
    });
  }

  // Doing well everywhere: something to aim for, not nothing.
  if (recs.length === 0 && strengths.length > 0) {
    add({
      priority: 'low',
      title: 'Ready for harder goals',
      action: `${first} is doing well on ${strengths.map((s) => s.label.toLowerCase()).join(', ')}. Point them to contests and medium/hard problems, and consider them as a peer mentor.`,
    });
  }

  const order = { high: 0, medium: 1, low: 2 };
  recs.sort((a, b) => order[a.priority] - order[b.priority]);

  return { level, reasons, strengths, focus, recommendations: recs };
}
