/*
 * The super admin shell — sidebar, top bar, outlet. A trimmed mirror of
 * app/AppShell.jsx: same "guard once here, not per-page" reasoning, far
 * fewer nav items since there's no business context to switch between.
 */
import { useEffect, useState } from 'react';
import { adminApi } from '../lib/adminApi.js';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAdminAuth } from './AdminAuthContext.jsx';
import { Activity, BadgeIndianRupee, Blocks, Bug, Building2, FileSpreadsheet, FileText, LayoutDashboard, LifeBuoy, Menu, MessageCircle, PackagePlus, Settings, ShieldCheck, Star, Trash2, UserCog, Users, X } from 'lucide-react';
import { Avatar, Button, Logo, PageLoader } from '../components/ui.jsx';
import AdminPinOffer from './AdminPinOffer.jsx';

/* Grouped by the job they do, so the owner finds a page by what they are doing: looking after clients, billing them, or running the platform. */
const GROUPS = [
  { title: null, items: [{ to: '/superadmin', label: 'Overview', end: true, icon: LayoutDashboard }] },
  { title: 'Customers', items: [
    { to: '/superadmin/businesses', label: 'Businesses', perm: 'customers', icon: Building2 },
    { to: '/superadmin/users', label: 'People', perm: 'people', icon: Users },
    { to: '/superadmin/support', label: 'Support', badge: 'tickets', perm: 'support', icon: LifeBuoy },
    { to: '/superadmin/messages', label: 'WhatsApp usage', perm: 'messaging', icon: MessageCircle },
    { to: '/superadmin/deletions', label: 'Deletions', perm: 'owner', icon: Trash2 }
  ] },
  { title: 'Billing', items: [
    { to: '/superadmin/invoices', label: 'Invoices', perm: 'billing', icon: FileText },
    { to: '/superadmin/quotations', label: 'Quotations', perm: 'billing', icon: FileSpreadsheet },
    { to: '/superadmin/plans', label: 'Plans', perm: 'owner', icon: BadgeIndianRupee },
    { to: '/superadmin/features', label: 'Features', perm: 'owner', icon: Blocks },
    { to: '/superadmin/addons', label: 'Add-ons', perm: 'owner', icon: PackagePlus }
  ] },
  { title: 'Platform', items: [
    { to: '/superadmin/bugs', label: 'Bugs', badge: true, perm: 'bugs', icon: Bug },
    { to: '/superadmin/testimonials', label: 'Client reviews', perm: 'owner', icon: Star },
    { to: '/superadmin/activity', label: 'Activity', perm: 'owner', icon: Activity },
    { to: '/superadmin/settings', label: 'Settings', perm: 'owner', icon: Settings },
    { to: '/superadmin/staff', label: 'Staff and roles', perm: 'owner', icon: UserCog },
    { to: '/superadmin/security', label: 'Security', icon: ShieldCheck }
  ] }
];

/* a screen the signed-in role cannot use is not listed, and typing its address goes back to the overview */
const PERM_OF_PATH = Object.fromEntries(GROUPS.flatMap((g) => g.items).filter((i) => i.perm).map((i) => [i.to, i.perm]));
const allowed = (admin, perm) => !perm || (admin.permissions || []).includes(perm);

const AdminShell = () => {
  const { admin, loading, signOut } = useAdminAuth();
  const location = useLocation();
  const [tickets, setTickets] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);
  const [fresh, setFresh] = useState(0);   // new bug reports and new crashes, for the badge
  useEffect(() => {
    if (!admin) return undefined;
    const load = () => adminApi('/bug-summary').then((s) => { setFresh((s?.new_reports || 0) + (s?.new_crashes || 0)); setTickets(s?.open_tickets || 0); }).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [admin, location.pathname]);
  useEffect(() => { const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex, nofollow'; document.head.appendChild(m); return () => m.remove(); }, []);

  if (loading) {
    return (
      <div className="flex min-h-full items-center justify-center">
        <PageLoader compact />
      </div>
    );
  }

  // A console that requires two-step verification shows nothing but the page that sets it up until it is on.
  if (admin && admin.two_factor_required && admin.totp_enabled === false && location.pathname !== '/superadmin/security') {
    return <Navigate to="/superadmin/security" replace />;
  }

  if (!admin) {
    return <Navigate to="/superadmin/login" replace state={{ from: location.pathname }} />;
  }

  const needed = Object.entries(PERM_OF_PATH).find(([path]) => location.pathname === path || location.pathname.startsWith(`${path}/`))?.[1];
  if (!allowed(admin, needed)) return <Navigate to="/superadmin" replace />;

  /* The same row as the app's sidebar: an icon, the label, a brand edge on the screen you are on. */
  const linkClass = ({ isActive }) =>
    `group relative flex h-9 items-center gap-3 rounded-(--radius-control) px-2.5 text-small transition-colors duration-(--duration-fast) ${
      isActive ? 'bg-brand-50 font-semibold text-brand-700' : 'text-ink-700 hover:bg-surface-2 hover:text-ink-900'
    }`;

  const count = (item) => (item.badge === 'tickets' ? tickets : item.badge ? fresh : 0);
  const visible = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => allowed(admin, i.perm)) })).filter((g) => g.items.length);
  const current = visible.flatMap((g) => g.items).filter((i) => (i.end ? location.pathname === i.to : location.pathname === i.to || location.pathname.startsWith(`${i.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0];
  const menu = visible.map((g) => (
    <div key={g.title || 'top'} className={g.title ? 'mt-5' : ''}>
      {g.title && <p className="px-2.5 pb-1.5 text-caption font-medium text-ink-400">{g.title}</p>}
      <div className="space-y-0.5">
        {g.items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} end={item.end} className={linkClass}>
              {({ isActive }) => (
                <>
                  {isActive && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-brand-500" />}
                  {Icon && <Icon aria-hidden="true" className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-brand-600' : 'text-ink-400 group-hover:text-ink-700'}`} />}
                  <span className="flex-1 truncate">{item.label}</span>
                  {count(item) > 0 && <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-semibold text-white">{count(item)}</span>}
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </div>
  ));

  return (
    <div className="console flex min-h-full bg-page">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-surface print:hidden lg:flex">
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-5">
          <Logo />
          <span className="rounded-md bg-ink-900 px-1.5 py-0.5 text-[11px] font-semibold text-white">Admin</span>
        </div>
        <nav className="nav-scroll flex-1 overflow-y-auto px-3 py-4" aria-label="Admin">{menu}</nav>
        <div className="flex shrink-0 items-center gap-3 border-t border-line px-4 py-3">
          <Avatar name={admin.name || admin.email} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-small font-medium text-ink-900">{admin.email}</p>
            <p className="text-caption text-ink-500">{admin.role ? admin.role.charAt(0) + admin.role.slice(1).toLowerCase() : 'Owner'}</p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur-sm sm:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" className="inline-flex h-9 items-center gap-2 rounded-(--radius-control) border border-line px-2.5 text-small font-medium text-ink-900 hover:bg-surface-2 lg:hidden" aria-expanded={menuOpen} aria-controls="admin-menu" aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => setMenuOpen((o) => !o)}>
              {menuOpen ? <X aria-hidden="true" className="h-4 w-4" /> : <Menu aria-hidden="true" className="h-4 w-4" />}
              {!menuOpen && tickets + fresh > 0 ? <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] text-white">{tickets + fresh}</span> : null}
            </button>
            <p className="truncate text-small font-semibold text-ink-900">{current?.label || 'Platform admin'}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-small text-ink-500 sm:inline lg:hidden">{admin.email}</span>
            <Button onClick={signOut} variant="ghost" size="sm">Sign out</Button>
          </div>
        </header>

        {menuOpen && <nav id="admin-menu" aria-label="Admin" className="border-b border-line bg-surface px-3 pb-4 pt-2 lg:hidden print:hidden">{menu}</nav>}

        {admin.totp_enabled === false && location.pathname !== '/superadmin/security' && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/40 bg-warning/10 px-6 py-2.5 text-sm text-ink-900 print:hidden">
            <span><strong className="font-semibold">Two-step verification is off.</strong> This console can change every business and plan: protect it with an authenticator app.</span>
            <Link to="/superadmin/security" className="font-semibold text-brand-600 hover:underline">Turn it on</Link>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:px-10 lg:py-8 print:bg-white print:p-0">
          <div className="mx-auto w-full max-w-7xl">
            <AdminPinOffer />
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

export default AdminShell;
