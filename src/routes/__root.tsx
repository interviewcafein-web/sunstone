import { useEffect } from 'react';
import { Link, Outlet, createRootRoute, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  BriefcaseBusiness,
  Building2,
  ClipboardCheck,
  ClipboardPen,
  Flag,
  House,
  Library,
  LogIn,
  Users,
} from 'lucide-react';

import { AskVertex } from '@/components/ask/AskVertex';
import { AppBanner } from '@/components/common/AppBanner';
import { BrandLockup } from '@/components/common/BrandLockup';
import { NotificationBell } from '@/components/common/NotificationBell';
import { ProfileMenu } from '@/components/common/ProfileMenu';
import { SiteFooter } from '@/components/common/SiteFooter';
import { VertexLogo } from '@/components/common/VertexLogo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { ActivePill } from '@/components/motion';
import { usePresence } from '@/hooks/usePresence';
import { useDeliveryCount } from '@/lib/delivery';
import { useIssues } from '@/lib/issuesApi';
import { useLogOut, useSession } from '@/lib/session';
import { cn } from '@/lib/utils';

export const Route = createRootRoute({
  component: RootComponent,
});

const NAV = [
  { to: '/', label: 'Home', icon: House, exact: true },
  { to: '/students', label: 'Students', icon: Users, exact: false },
  { to: '/campuses', label: 'Campuses', icon: Building2, exact: false },
  { to: '/delivery', label: 'Delivery', icon: ClipboardCheck, exact: false },
  { to: '/placements', label: 'Placements', icon: BriefcaseBusiness, exact: false },
  { to: '/issues', label: 'Issues', icon: Flag, exact: false },
  { to: '/resources', label: 'Resources', icon: Library, exact: false },
] as const;

/** Trainers see only their own classes (and their profile). */
const TRAINER_NAV = [
  { to: '/delivery', label: 'My Classes', icon: ClipboardPen, exact: false },
] as const;
const TRAINER_PAGES = ['/delivery', '/account', '/login', '/privacy'];

const navItem =
  'flex shrink-0 items-center gap-1.5 rounded-full px-3 lg:max-xl:px-2.5 py-1.5 text-sm font-medium text-slate-600 transition-all hover:text-brand-700 dark:hover:text-brand-300';
// The white pill behind the active item slides between items (ActivePill); the item itself only
// changes colour.
const navItemActive = { className: 'text-brand-700 dark:text-brand-200' };

function RootComponent() {
  const session = useSession();
  const logOut = useLogOut();
  const user = session.data;
  const trainer = user?.role === 'trainer';
  usePresence(Boolean(user));
  // Open campus issues, as a count on the Issues tab.
  const openIssues = useIssues('active', undefined, Boolean(user) && !trainer).data?.openCount ?? 0;
  // Class logs waiting for approval (campus team, HQ), or a trainer's logs sent back.
  const delivery = useDeliveryCount(Boolean(user)).data;
  const deliveryBadge = (trainer ? delivery?.rejected : delivery?.pending) ?? 0;
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  // A trainer who opens any other page (a bookmark, the home page after signing in) goes to
  // their classes: the staff pages have nothing for them.
  useEffect(() => {
    if (trainer && !TRAINER_PAGES.includes(pathname)) {
      void navigate({ to: '/delivery', replace: true });
    }
  }, [trainer, pathname, navigate]);
  // Until that redirect lands, show nothing: a staff page would ask for data a trainer may not
  // see, and its 401 would send them to the login page instead.
  // The page on screen can still be the old one while /delivery loads, so check both.
  const shownPath = useRouterState({
    select: (state) => state.resolvedLocation?.pathname ?? state.location.pathname,
  });
  const trainerBlocked =
    trainer && (!TRAINER_PAGES.includes(pathname) || !TRAINER_PAGES.includes(shownPath));
  const nav = trainer ? TRAINER_NAV : NAV;
  // The login page is the sign-in form itself; a "Staff Login" button there only repeats it.
  const onLoginPage = useRouterState({ select: (state) => state.location.pathname === '/login' });
  // The student form stands alone: no staff header, menu, banner or Ask button.
  const studentForm = useRouterState({
    select: (state) => state.location.pathname === '/coding-usernames',
  });

  if (studentForm) {
    return (
      <main id="main" className="flex min-h-dvh w-full flex-col px-4 py-8 sm:py-12">
        <Outlet />
      </main>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      {!onLoginPage && <AppBanner />}
      <header className="sticky top-0 z-30 bg-surface/85 backdrop-blur-md">
        {/* Navy-to-gold accent: the Sunstone PRIME and Vertex colours. */}
        <div
          aria-hidden
          className="from-brand-700 via-brand-500 h-[3px] bg-gradient-to-r to-amber-400"
        />
        <div className="border-b border-slate-200/80 shadow-[0_8px_24px_-18px_rgb(15_23_42/0.35)]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 lg:flex-nowrap lg:gap-x-3 xl:gap-x-5">
            <Link
              to="/"
              className="flex shrink-0 items-center gap-3"
              aria-label="Sunstone PRIME Vertex home"
            >
              <BrandLockup logoClassName="h-4 sm:h-5" primeClassName="text-[7px] sm:text-[9px]" />
              <span className="flex items-center self-stretch border-l border-slate-300 pl-3">
                <VertexLogo className="h-6 sm:h-8" />
              </span>
            </Link>

            {user && (
              <nav
                aria-label="Main"
                className="nav-cascade isolate order-last -mx-1 flex w-full gap-1 overflow-x-auto rounded-full bg-slate-100/80 p-1 scrollbar-none md:justify-center lg:order-none lg:mx-auto lg:w-auto lg:min-w-0 lg:justify-start"
              >
                {nav.map(({ to, label, icon: Icon, exact }) => (
                  <Link
                    key={to}
                    to={to}
                    data-tour={`nav-${to === '/' ? 'home' : to.slice(1)}`}
                    className={cn(navItem, 'relative')}
                    activeProps={navItemActive}
                    activeOptions={{ exact, includeSearch: false }}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <ActivePill
                            id="nav-active"
                            className="bg-surface shadow-[0_1px_3px_rgb(15_23_42/0.12)] ring-1 ring-slate-200"
                          />
                        )}
                        <Icon className="size-4 lg:max-2xl:hidden" aria-hidden />
                        {label}
                        {to === '/issues' && openIssues > 0 && (
                          <span
                            key={openIssues}
                            className="animate-pop rounded-full bg-red-500 px-1.5 text-[10px] leading-4 font-bold text-white"
                          >
                            {openIssues > 99 ? '99+' : openIssues}
                          </span>
                        )}
                        {to === '/delivery' && deliveryBadge > 0 && (
                          <span
                            key={deliveryBadge}
                            title={
                              trainer
                                ? 'Class logs sent back to correct'
                                : 'Class logs waiting for your approval'
                            }
                            className="animate-pop rounded-full bg-red-500 px-1.5 text-[10px] leading-4 font-bold text-white"
                          >
                            {deliveryBadge > 99 ? '99+' : deliveryBadge}
                          </span>
                        )}
                      </>
                    )}
                  </Link>
                ))}
              </nav>
            )}

            <div className="ml-auto flex shrink-0 items-center gap-1 lg:ml-0">
              {!user && !session.isPending && !onLoginPage && (
                <Link
                  to="/login"
                  className="bg-brand-700 hover:bg-brand-800 mr-1 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold text-white"
                >
                  <LogIn className="size-4" aria-hidden />
                  Staff Login
                </Link>
              )}
              <span data-tour="theme" className="inline-flex">
                <ThemeToggle />
              </span>
              {user && (
                <>
                  {!trainer && (
                    <span data-tour="bell" className="inline-flex">
                      <NotificationBell />
                    </span>
                  )}
                  <span aria-hidden className="mx-1 h-6 w-px bg-slate-200" />
                  <ProfileMenu user={user} onLogOut={logOut} />
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        {trainerBlocked ? null : <Outlet />}
      </main>

      <SiteFooter signedIn={Boolean(user)} trainer={trainer} />
      {user && !onLoginPage && !trainer && <AskVertex />}
    </div>
  );
}
