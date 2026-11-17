import { useEffect, useState, type ReactNode } from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Award,
  Calculator,
  CalendarDays,
  CalendarRange,
  ClipboardPaste,
  FileBarChart,
  HeartHandshake,
  Eye,
  EyeOff,
  Footprints,
  History,
  PauseCircle,
  ShieldCheck,
  Home,
  Inbox,
  LogOut,
  Menu,
  MessageSquareHeart,
  Mic,
  Send,
  Trophy,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { signOut, useSession } from "@/lib/session";
import { useMe, useSetPreview } from "@/lib/club/api";
import { accessLabel, atLeast, initials, isStaff } from "@/lib/club/labels";
import type { AccessLevel, AppUser } from "@/lib/club/types";
import "./atm.css";
import "./app.css";
import "./fx.css";
import { Spotlight } from "@/components/fx/Spotlight";

interface NavItem {
  to: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  /** Shown to staff only, marked as coming in the next phase. */
  soon?: boolean;
  staffLabel?: string;
  minLevel?: AccessLevel;
}

const ME: NavItem[] = [
  { to: "/home", label: "Home", icon: Home },
  { to: "/journey", label: "My Journey", short: "Journey", icon: Footprints },
  {
    to: "/standing",
    label: "My standing",
    short: "Standing",
    staffLabel: "Leaderboard",
    icon: Trophy,
  },
  { to: "/roles", label: "Roles & speeches", short: "Roles", icon: Mic },
  { to: "/submit", label: "Send an update", icon: Send },
  { to: "/feedback", label: "Feedback", icon: MessageSquareHeart },
  { to: "/points", label: "How points work", icon: Calculator },
];
const CLUB: NavItem[] = [
  { to: "/members", label: "Members", icon: Users, minLevel: "viewer" },
  { to: "/meetings", label: "Meetings", icon: CalendarDays, minLevel: "viewer" },
  { to: "/dcp", label: "DCP tracker", icon: Award },
];
const VPED: NavItem[] = [
  { to: "/planner", label: "Meeting planner", icon: CalendarRange, minLevel: "editor" },
  { to: "/paste", label: "Paste Box", icon: ClipboardPaste, minLevel: "editor" },
  { to: "/checkins", label: "Check-ins", icon: HeartHandshake, minLevel: "editor" },
  { to: "/reports", label: "Reports", icon: FileBarChart, minLevel: "editor" },
  { to: "/approvals", label: "Approvals", icon: Inbox, minLevel: "admin" },
];
const ADMIN: NavItem[] = [
  { to: "/access", label: "Access", icon: ShieldCheck, minLevel: "admin" },
  { to: "/activity", label: "Activity log", icon: History, minLevel: "admin" },
];
const visible = (items: NavItem[], level: AccessLevel) =>
  items.filter((i) => !i.minLevel || atLeast(level, i.minLevel));

function BrandLink() {
  return (
    <Link to="/home" className="brandlink" aria-label="ATM Rise home">
      <span className="brandmark" aria-hidden="true">
        <i />
        <b>ATM</b>
      </span>
      <span className="brandtext">
        <strong>ATM Rise</strong>
        <span>Anurag Toastmasters</span>
      </span>
    </Link>
  );
}

function NavLinks({
  items,
  staff,
  path,
  onNavigate,
}: {
  items: NavItem[];
  staff: boolean;
  path: string;
  onNavigate?: (() => void) | undefined;
}) {
  return (
    <>
      {items.map((item) => {
        const Icon = item.icon;
        const label = staff && item.staffLabel ? item.staffLabel : item.label;
        if (item.soon) {
          return (
            <span key={item.to} className="nav soon" title="Coming in the next update">
              <Icon size={18} aria-hidden="true" />
              {label}
              <span className="tag">Soon</span>
            </span>
          );
        }
        const on = path === item.to || path.startsWith(`${item.to}/`);
        return (
          <Link
            key={item.to}
            to={item.to}
            className={`nav ${on ? "on" : ""}`}
            aria-current={on ? "page" : undefined}
            onClick={onNavigate}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </>
  );
}

export function Sidebar({
  user,
  path,
  onNavigate,
}: {
  user: AppUser;
  path: string;
  onNavigate?: (() => void) | undefined;
}) {
  const staff = isStaff(user.accessLevel);
  const preview = useSetPreview();
  const canPreview = user.realAccessLevel === "owner" || user.realAccessLevel === "admin";
  const navigate = useNavigate();
  return (
    <nav className="side" aria-label="Main">
      <BrandLink />
      <div className="navgroup">
        <span className="navlabel">You</span>
        <NavLinks
          items={
            user.memberId ? ME : ME.filter((i) => ["/home", "/feedback", "/points"].includes(i.to))
          }
          staff={staff}
          path={path}
          onNavigate={onNavigate}
        />
      </div>
      <div className="navgroup">
        <span className="navlabel">Club</span>
        <NavLinks
          items={visible(CLUB, user.accessLevel)}
          staff={staff}
          path={path}
          onNavigate={onNavigate}
        />
      </div>
      {visible(VPED, user.accessLevel).length > 0 && (
        <div className="navgroup">
          <span className="navlabel">VP-Ed</span>
          <NavLinks
            items={visible(VPED, user.accessLevel)}
            staff={staff}
            path={path}
            onNavigate={onNavigate}
          />
        </div>
      )}
      {visible(ADMIN, user.accessLevel).length > 0 && (
        <div className="navgroup">
          <span className="navlabel">Admin</span>
          <NavLinks
            items={visible(ADMIN, user.accessLevel)}
            staff={staff}
            path={path}
            onNavigate={onNavigate}
          />
        </div>
      )}
      <div className="userbox">
        {canPreview && (
          <button
            type="button"
            className="previewbtn"
            disabled={preview.isPending}
            onClick={() =>
              preview.mutate(!user.previewingAsMember, {
                onSuccess: () => navigate({ to: "/home" }),
              })
            }
          >
            {user.previewingAsMember ? <EyeOff size={16} /> : <Eye size={16} />}
            {user.previewingAsMember ? "Exit member preview" : "Preview as member"}
          </button>
        )}
        <div className="userrow">
          <span className="avatar" aria-hidden="true">
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />
            ) : (
              initials(user.displayName)
            )}
          </span>
          <span className="usertext">
            <strong>{user.displayName}</strong>
            <span>
              {user.previewingAsMember
                ? `${accessLabel[user.realAccessLevel]} · previewing`
                : accessLabel[user.accessLevel]}
            </span>
          </span>
          <button type="button" className="iconbtn" aria-label="Sign out" onClick={() => signOut()}>
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </nav>
  );
}

/** Shown to members who haven't renewed (or have left). Their data is kept and comes back when they're active again. */
function Paused({ name }: { name: string }) {
  return (
    <div className="welcome">
      <header>
        <BrandLink />
        <button type="button" className="btn ghost small" onClick={() => signOut()}>
          <LogOut size={16} /> Sign out
        </button>
      </header>
      <main>
        <div className="card atm-rise">
          <span className="stepicon gold">
            <PauseCircle size={22} />
          </span>
          <h1 className="h2" style={{ fontSize: 26 }}>
            Your membership is paused, {name.split(" ")[0]}
          </h1>
          <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
            ATM Rise is for active members of Anurag Toastmasters Club, and your membership isn't
            active right now. Nothing is lost: your roles, speeches, points and badges are saved,
            and everything comes back as soon as you renew.
          </p>
          <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
            To renew, message the VP-Ed team or the club treasurer. Once they mark you as renewed,
            just refresh this page.
          </p>
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            I've renewed, check again
          </button>
        </div>
      </main>
    </div>
  );
}

function Splash() {
  return (
    <main
      className="app"
      aria-busy="true"
      style={{ alignItems: "center", justifyContent: "center" }}
    />
  );
}

/** Layout for every signed-in page: sign-in guard, sidebar, mobile bars and the members-only footer. */
export function AppShell() {
  const { user: authUser, loading } = useSession();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const me = useMe(!!authUser);
  const [menuOpen, setMenuOpen] = useState(false);
  const preview = useSetPreview();

  useEffect(() => {
    if (!loading && !authUser) navigate({ to: "/", replace: true });
  }, [loading, authUser, navigate]);
  useEffect(() => {
    if (me.data && me.data.user.accessLevel === "none" && !me.data.user.paused)
      navigate({ to: "/welcome", replace: true });
  }, [me.data, navigate]);
  useEffect(() => setMenuOpen(false), [path]);

  if (loading || !authUser) return <Splash />;
  if (me.error) {
    return (
      <main className="app" style={{ alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div className="card" style={{ maxWidth: 440 }}>
          <h1 className="h2">Couldn't open ATM Rise</h1>
          <p className="muted">{me.error.message}</p>
          <button type="button" className="btn" onClick={() => me.refetch()}>
            Try again
          </button>
          <button type="button" className="btn ghost" onClick={() => signOut()}>
            Sign out
          </button>
        </div>
      </main>
    );
  }
  if (me.data?.user.paused)
    return <Paused name={me.data.member?.displayName ?? me.data.user.displayName} />;
  if (!me.data || me.data.user.accessLevel === "none") return <Splash />;
  const user = me.data.user;
  const tabs = (user.memberId ? ME.slice(0, 4) : ME.slice(0, 1)).map((t) => ({
    ...t,
    label: t.short ?? t.label,
  }));

  return (
    <div className="app">
      <Spotlight />
      <Sidebar user={user} path={path} />

      <header className="topbar">
        <BrandLink />
        <button
          type="button"
          className="iconbtn"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
        >
          <Menu size={22} />
        </button>
      </header>
      {menuOpen && (
        <>
          <div className="sheet-backdrop" onClick={() => setMenuOpen(false)} />
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Menu">
            <button
              type="button"
              className="iconbtn"
              aria-label="Close menu"
              style={{ position: "absolute", right: 8, top: 8, zIndex: 1 }}
              onClick={() => setMenuOpen(false)}
            >
              <X size={20} />
            </button>
            <Sidebar user={user} path={path} onNavigate={() => setMenuOpen(false)} />
          </div>
        </>
      )}

      <main className="main" id="main">
        {user.previewingAsMember && (
          <div className="previewbar" role="status">
            <Eye size={16} aria-hidden="true" />
            You're seeing ATM Rise exactly as a member does. The server treats you as a member until
            you exit.
            <button
              type="button"
              className="btn small ghost"
              disabled={preview.isPending}
              onClick={() => preview.mutate(false)}
            >
              Exit preview
            </button>
          </div>
        )}
        <div className="pagefx" key={path}>
          <Outlet />
        </div>
        <p className="disclaimer">
          The information on this website is for the sole use of Toastmasters' members, for
          Toastmasters business only. It is not to be used for solicitation and distribution of
          non-Toastmasters material or information.
        </p>
      </main>

      <nav className="tabbar" aria-label="Quick navigation">
        {tabs.map((t) => {
          const Icon = t.icon;
          const on = path === t.to;
          return (
            <Link
              key={t.to}
              to={t.to}
              className={`tab ${on ? "on" : ""}`}
              aria-current={on ? "page" : undefined}
            >
              <Icon size={20} aria-hidden="true" />
              {t.label}
            </Link>
          );
        })}
      </nav>
      <Toaster position="top-center" richColors />
    </div>
  );
}

/** Shared page header. */
export function PageHead({
  eyebrow,
  title,
  children,
  actions,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="pagehead">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions}
    </header>
  );
}

/** Staff-only pages: the server enforces this too, this just shows a friendly message. */
export function RequireLevel({ level, children }: { level: AccessLevel; children: ReactNode }) {
  const me = useMe();
  if (!me.data) return <Loading />;
  if (!atLeast(me.data.user.accessLevel, level)) {
    return (
      <div className="empty">
        This page is for the VP-Ed team. If you think you should have access, ask the club owner.
      </div>
    );
  }
  return <>{children}</>;
}

export function Loading({ height = 300 }: { height?: number }) {
  return <div className="skel" style={{ height }} aria-busy="true" aria-label="Loading" />;
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <div className="errorbox">
      {error instanceof Error ? error.message : "Something went wrong."}
    </div>
  );
}
