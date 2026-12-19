// Small pieces shared by the class log pages (src/pages/DeliveryPage.tsx).

import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Clock3, Undo2, X } from 'lucide-react';

import { STATUS_LABELS, recentTerms, type LogStatus } from '@/lib/delivery';
import { cn } from '@/lib/utils';

export const card = 'shadow-card bg-surface rounded-2xl border border-slate-200';
export const field =
  'focus-visible:outline-brand-500 w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 disabled:bg-slate-50 disabled:text-slate-500';
export const label = 'mb-1 block text-xs font-medium text-slate-600';
export const primaryButton =
  'bg-brand-700 hover:bg-brand-800 inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-60';
export const quietButton =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-surface px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-slate-300 hover:text-brand-700 disabled:opacity-50';

const STATUS_STYLE: Record<LogStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
  approved: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  rejected: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
};
const STATUS_ICON = { pending: Clock3, approved: CheckCircle2, rejected: Undo2 };

export function StatusChip({ status }: { status: LogStatus }) {
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
        STATUS_STYLE[status]
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  );
}

/** A dialog over the page; Escape or the backdrop closes it. */
export function Dialog({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'bg-surface relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl shadow-2xl sm:rounded-2xl',
          wide ? 'sm:max-w-4xl' : 'sm:max-w-2xl'
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>,
    document.body
  );
}

/** This term and the ones before it (from July 2026, when class logs start). */
export function TermPicker({
  today,
  value,
  onChange,
  className,
}: {
  today: string;
  value: string;
  onChange: (term: string) => void;
  className?: string;
}) {
  const terms = recentTerms(today, 4).filter((term) => term.id >= '2026-odd');
  return (
    <select
      aria-label="Term"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        'bg-surface rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-medium',
        className
      )}
    >
      {terms.map((term) => (
        <option key={term.id} value={term.id}>
          {term.label}
        </option>
      ))}
    </select>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label: name,
}: {
  tabs: { id: T; label: string; badge?: number }[];
  value: T;
  onChange: (tab: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={name}
      className="bg-surface inline-flex max-w-full overflow-x-auto rounded-xl border border-slate-200 p-1 scrollbar-none"
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-semibold transition',
            value === tab.id ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          )}
        >
          {tab.label}
          {Boolean(tab.badge) && (
            <span
              className={cn(
                'rounded-full px-1.5 text-[10px] leading-4 font-bold',
                value === tab.id ? 'text-brand-700 bg-white' : 'bg-red-500 text-white'
              )}
            >
              {tab.badge! > 99 ? '99+' : tab.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {children}
    </p>
  );
}

export function Stat({
  value,
  label: name,
  tone = 'plain',
}: {
  value: ReactNode;
  label: string;
  tone?: 'plain' | 'good' | 'warn' | 'bad';
}) {
  return (
    <div className="rounded-xl border border-white/15 bg-white/10 p-3">
      <dd
        className={cn(
          'text-2xl font-bold tabular-nums',
          tone === 'warn' && 'text-amber-200',
          tone === 'bad' && 'text-red-200',
          tone === 'good' && 'text-emerald-200'
        )}
      >
        {value}
      </dd>
      <dt className="text-brand-100 mt-0.5 text-xs">{name}</dt>
    </div>
  );
}

/** A thin progress bar (0-100). */
export function Bar({
  value,
  tone = 'brand',
}: {
  value: number;
  tone?: 'brand' | 'good' | 'warn';
}) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <span
        className={cn(
          'block h-full rounded-full',
          tone === 'good' ? 'bg-emerald-500' : tone === 'warn' ? 'bg-amber-500' : 'bg-brand-600'
        )}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </span>
  );
}
