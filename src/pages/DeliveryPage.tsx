// Class Delivery (/delivery): trainers log their classes here ("My Classes"); the campus team
// approves them; HQ keeps the syllabus. Data from api/delivery.ts.

import { BlurText } from '@/components/motion';
import { PageLoader } from '@/components/common/PageLoader';
import { ApprovalsTab } from '@/components/delivery/ApprovalsTab';
import { OverviewTab } from '@/components/delivery/OverviewTab';
import { SyllabusTab } from '@/components/delivery/SyllabusTab';
import { TrainerView } from '@/components/delivery/TrainerView';
import { ErrorNote, Stat, Tabs, TermPicker } from '@/components/delivery/ui';
import { hoursText, termIdOf, useDeliveryCount, useOverview, useSyllabi } from '@/lib/delivery';
import type { DeliverySearch } from '@/lib/deliverySearch';
import { useSession } from '@/lib/session';

type StaffTab = 'overview' | 'approvals' | 'syllabus';

export default function DeliveryPage({
  search,
  setSearch,
}: {
  search: DeliverySearch;
  setSearch: (patch: Partial<DeliverySearch>) => void;
}) {
  const session = useSession();
  if (!session.data) return <PageLoader variant="plain" label="Checking your login" />;
  if (session.data.role === 'trainer') {
    return <TrainerView tab={search.tab} term={search.term} setSearch={setSearch} />;
  }
  return <StaffDelivery search={search} setSearch={setSearch} />;
}

function StaffDelivery({
  search,
  setSearch,
}: {
  search: DeliverySearch;
  setSearch: (patch: Partial<DeliverySearch>) => void;
}) {
  const session = useSession().data!;
  const tab: StaffTab =
    search.tab === 'approvals' || search.tab === 'syllabus' ? search.tab : 'overview';
  const overview = useOverview(search.term, search.campus);
  const syllabi = useSyllabi();
  const count = useDeliveryCount(true).data?.pending ?? 0;
  const data = overview.data;
  // Campuses to choose from: the campus team's own, or every campus with a batch (HQ).
  const campuses =
    session.campuses ??
    [...new Map((data?.batches ?? []).map((row) => [row.campusId, row.campus])).entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  const today = data?.today ?? new Date().toISOString().slice(0, 10);
  const approvedHours = (data?.batches ?? []).reduce((sum, row) => sum + row.approvedHours, 0);

  return (
    <div className="rise-stagger space-y-5">
      <section className="hero-glow from-brand-700 via-brand-700 to-brand-900 relative overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-[0_20px_50px_-20px_rgb(16_38_70/0.6)] sm:p-7">
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-brand-200 text-xs font-semibold tracking-[0.2em] uppercase">
              PRIME Class Delivery · {data?.term.label ?? ''}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              <BlurText text="What Was Taught, Batch by Batch" />
            </h1>
            <p className="text-brand-100 blur-sub mt-2 max-w-2xl text-sm">
              Trainers log every class in Vertex: the syllabus topic, questions solved and
              attendance. The campus team approves each log; approved classes count as delivered.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(campuses.length > 1 || search.campus) && (
              <select
                aria-label="Campus"
                value={search.campus ?? ''}
                onChange={(event) => setSearch({ campus: Number(event.target.value) || undefined })}
                className="bg-surface rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-medium text-slate-800"
              >
                <option value="">All my campuses</option>
                {campuses.map((campus) => (
                  <option key={campus.id} value={campus.id}>
                    {campus.name}
                  </option>
                ))}
              </select>
            )}
            <TermPicker
              today={today}
              value={search.term ?? termIdOf(today)}
              onChange={(value) =>
                setSearch({ term: value === termIdOf(today) ? undefined : value })
              }
              className="text-slate-800"
            />
          </div>
        </div>
        <dl className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat value={data?.batches.length ?? '–'} label="Batches This Term" />
          <Stat value={hoursText(approvedHours)} label="Hours Approved" tone="good" />
          <Stat value={count} label="Waiting for Your Approval" tone={count ? 'warn' : 'plain'} />
          <Stat value={data?.trainers.length ?? '–'} label="Trainers" />
        </dl>
      </section>

      <Tabs<StaffTab>
        label="Class delivery"
        value={tab}
        onChange={(value) => setSearch({ tab: value === 'overview' ? undefined : value })}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'approvals', label: 'Approvals', badge: count },
          { id: 'syllabus', label: 'Syllabus' },
        ]}
      />

      {tab === 'overview' && (
        <OverviewTab
          data={data}
          isPending={overview.isPending}
          error={overview.error}
          term={search.term}
          canManageTeam={session.managesTeam}
        />
      )}
      {tab === 'approvals' && <ApprovalsTab campus={search.campus} />}
      {tab === 'syllabus' &&
        (syllabi.isPending ? (
          <PageLoader variant="cards" label="Loading the syllabus" />
        ) : syllabi.isError ? (
          <ErrorNote>{syllabi.error.message}</ErrorNote>
        ) : (
          <SyllabusTab syllabi={syllabi.data} canEdit={session.managesTeam} />
        ))}
    </div>
  );
}
