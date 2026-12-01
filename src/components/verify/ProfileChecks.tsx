// Checking a student's coding profiles (staff who may see the student's campus): each linked
// profile with a link to open it on its platform, whether it has been checked and by whom, and
// Verify / Undo. When every profile is checked the student gets the blue tick.

import { CheckCheck, ExternalLink, Loader2, ShieldCheck, Undo2 } from 'lucide-react';

import { PlatformLogo } from '@/components/profile/PlatformLogo';
import { useCheckProfiles } from '@/hooks/useCheckProfiles';
import { PLATFORMS } from '@/lib/coding-profiles/platforms';
import type { PlatformId } from '@/lib/coding-profiles/types';
import { isVerified, linkedPlatforms, type Student } from '@/lib/students/types';
import { cn } from '@/lib/utils';

import { VerifiedTick } from './VerifiedTick';

const day = (at: string) =>
  new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export const platformOf = (id: PlatformId) => PLATFORMS.find((platform) => platform.id === id)!;

/** The panel on a student's page. */
export function ProfileChecks({ student }: { student: Student }) {
  const check = useCheckProfiles();
  const linked = linkedPlatforms(student);
  if (!linked.length) return null;
  const done = linked.filter((platform) => student.verified?.[platform]);
  const all = isVerified(student);
  const busy = (platform?: PlatformId) =>
    check.isPending &&
    (!platform ||
      check.variables?.platforms.length !== 1 ||
      check.variables.platforms[0] === platform);
  const save = (platforms: PlatformId[], verified: boolean) =>
    check.mutate({ slug: student.slug, platforms, verified });

  return (
    <section
      className={cn(
        'rounded-2xl border p-4 sm:p-5',
        all
          ? 'border-brand-200 bg-brand-50/60 dark:border-brand-800 dark:bg-brand-900/20'
          : 'bg-surface border-slate-200'
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-bold">
            {all ? (
              <VerifiedTick className="size-5" />
            ) : (
              <ShieldCheck className="text-brand-700 dark:text-brand-300 size-5" aria-hidden />
            )}
            {all ? 'Coding Profiles Verified' : 'Verify Coding Profiles'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {all
              ? `Every profile has been checked: ${student.name.split(' ')[0]} shows the blue tick.`
              : `Open each profile and check it is really ${student.name.split(' ')[0]}'s. ${done.length} of ${linked.length} checked.`}
          </p>
        </div>
        {!all && linked.length > 1 && (
          <button
            type="button"
            disabled={check.isPending}
            onClick={() => save(linked, true)}
            className="bg-brand-700 hover:bg-brand-800 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {busy() && check.variables?.platforms.length !== 1 ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <CheckCheck className="size-4" aria-hidden />
            )}
            Verify All
          </button>
        )}
      </div>

      <ul className="cascade mt-3 grid gap-2 sm:grid-cols-2">
        {linked.map((id) => {
          const platform = platformOf(id);
          const handle = student.handles[id]!;
          const verified = student.verified?.[id];
          const pending = check.isPending && check.variables?.platforms.includes(id);
          return (
            <li
              key={id}
              className={cn(
                'bg-surface flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors',
                verified ? 'border-brand-300 dark:border-brand-700' : 'border-slate-200'
              )}
            >
              <PlatformLogo platform={id} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  {platform.name}
                  {verified && <VerifiedTick title={`${platform.name} verified`} />}
                </span>
                <a
                  href={platform.profileUrl(handle)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand-700 dark:text-brand-300 inline-flex max-w-full items-center gap-1 truncate text-xs font-medium hover:underline"
                  title={`Open ${handle} on ${platform.name}`}
                >
                  <span className="truncate">{handle}</span>
                  <ExternalLink className="size-3 shrink-0" aria-hidden />
                </a>
                {verified && (
                  <span className="block truncate text-[11px] text-slate-500">
                    Checked{verified.by ? ` by ${verified.by}` : ''} on {day(verified.at)}
                  </span>
                )}
              </span>
              {verified ? (
                <button
                  type="button"
                  disabled={check.isPending}
                  onClick={() => save([id], false)}
                  title="Take the check back"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60 dark:text-slate-300"
                >
                  {pending ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Undo2 className="size-3.5" aria-hidden />
                  )}
                  Undo
                </button>
              ) : (
                <button
                  type="button"
                  disabled={check.isPending}
                  onClick={() => save([id], true)}
                  className="border-brand-300 text-brand-700 hover:bg-brand-50 dark:text-brand-200 dark:hover:bg-brand-900/30 inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold disabled:opacity-60"
                >
                  {pending ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <ShieldCheck className="size-3.5" aria-hidden />
                  )}
                  Verify
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {check.isError && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {check.error.message}
        </p>
      )}
    </section>
  );
}
