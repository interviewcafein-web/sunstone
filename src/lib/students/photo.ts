// A student's photo for the Students page: their own photo on LeetCode or Codeforces (saved by
// the nightly sync), else their GitHub photo. None means an illustrated face
// (src/components/common/StudentPhoto.tsx), which also replaces GitHub's generated patterns.

import type { Cell } from '@/components/students/StudentsTable';
import type { PlatformId } from '@/lib/coding-profiles/types';

import type { Student } from './types';

export function photoOf(
  student: Student,
  cells?: Partial<Record<PlatformId, Cell>>
): string | undefined {
  for (const platform of ['leetcode', 'codeforces'] as const) {
    const cell = cells?.[platform];
    if (cell?.kind === 'ok' && cell.summary.avatar) return cell.summary.avatar;
  }
  const github = student.handles.github;
  if (github && !student.invalid.includes('github')) {
    return `https://avatars.githubusercontent.com/${encodeURIComponent(github)}?size=96`;
  }
  return undefined;
}
