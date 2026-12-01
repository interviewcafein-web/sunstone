import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { PlatformId } from '@/lib/coding-profiles/types';
import type { Student, StudentsResponse } from '@/lib/students/types';

/**
 * Marks a student's coding profiles as checked (or takes the check back): POST /api/student.
 * The answer replaces the student in the cached profile and in the cached student list, so the
 * tick shows everywhere at once.
 */
export function useCheckProfiles() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { slug: string; platforms: PlatformId[]; verified: boolean }) => {
      const response = await fetch('/api/student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'The check could not be saved.');
      return (body as { student: Student }).student;
    },
    onSuccess: (student) => {
      client.setQueryData(['student', student.slug], student);
      client.setQueryData<StudentsResponse>(['students'], (list) =>
        list
          ? {
              ...list,
              students: list.students.map((row) => (row.id === student.id ? student : row)),
            }
          : list
      );
    },
  });
}
