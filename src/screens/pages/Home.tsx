import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CountUp } from "@/components/fx/CountUp";
import {
  ArrowRight,
  CalendarDays,
  Crown,
  GraduationCap,
  Lock,
  Mic,
  Target,
  TrendingUp,
  UserRound,
} from "lucide-react";
import { useLeaderboard, useMe, useMyProfile, useNextSteps, usePulse } from "@/lib/club/api";
import { atLeast, fmtDate, fmtPoints, isStaff, monthName, roleLabel } from "@/lib/club/labels";
import type { MeetingRole } from "@/lib/club/types";
import { BadgeIcon } from "../parts";
import { ErrorBox, Loading } from "../AppShell";

function greeting() {
  const hour = new Date(Date.now() + 5.5 * 3600 * 1000).getUTCHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const STEP_ICON = {
  speech: { icon: Mic, tone: "" },
  level: { icon: GraduationCap, tone: "" },
  role: { icon: UserRound, tone: "sea" },
  points: { icon: TrendingUp, tone: "gold" },
  goal: { icon: Target, tone: "soft" },
  calendar: { icon: CalendarDays, tone: "sea" },
} as const;

export function HomePage() {
  const me = useMe();
  const user = me.data?.user;
  if (user && !user.memberId)
    return (
      <>
        <StaffOnlyHome name={user.displayName} />
        <ClubPulse />
      </>
    );
  return (
    <>
      <MemberHome />
      {isStaff(user?.accessLevel) && <ClubPulse />}
    </>
  );
}

function MemberHome() {
  const me = useMe();
  const profile = useMyProfile();
  const next = useNextSteps();
  const board = useLeaderboard("current");
  const staff = isStaff(me.data?.user.accessLevel);
  const p = profile.data;
  const b = board.data;
  const name = me.data?.member?.displayName ?? me.data?.user.displayName.split(" ")[0] ?? "";
  const total = b?.myTotal ?? 0;
  const leader = b?.leaderTotal ?? 0;
  const gap = Math.max(0, Math.round((leader - total) * 100) / 100);
  const rank = b?.myRank && total > 0 ? `#${b.myRank}` : "–";
  const pct = leader > 0 ? Math.min(100, (total / leader) * 100) : 0;
  const nextRole = next.data?.nextRole;
  const wide = useWide();

  const pitch = !b
    ? "Loading your month…"
    : total === 0
      ? "No points yet this month. Attend the next meeting or take a role to get on the board."
      : gap === 0
        ? "You're leading the club this month. Keep showing up to hold the spot."
        : `You're ${fmtPoints(gap)} points from the top. ${gap <= 5 ? "One speech or evaluation would close it." : `A speech is worth 5, so ${Math.ceil(gap / 5)} speeches or evaluations would get you there.`}`;

  return (
    <>
      <section className={`hero atm-sheen${wide ? " has-trophy" : ""}`}>
        <div className="hero-main">
          <div className="hero-text">
            <span className="eyebrow">
              Radiant Toastmaster race ·{" "}
              {b ? monthName(b.period === "term" ? b.months[0]!.key : b.period) : "this month"}
            </span>
            <h1>
              {greeting()}
              {name ? (
                <>
                  , <span className="fx-gold-text">{name}</span>
                </>
              ) : (
                ""
              )}
              .
            </h1>
            <p>{pitch}</p>
            <div className="pills" style={{ gap: 12, marginTop: 6 }}>
              <Link to="/journey" className="btn light">
                Open My Journey <ArrowRight size={16} />
              </Link>
              <Link to="/roles" className="btn outline-light">
                Pick a role
              </Link>
            </div>
          </div>
          <div className="hero-stats">
            <div className="glasscard glass3d">
              <span>Points</span>
              <span className="big">{b ? <CountUp value={total} format={fmtPoints} /> : "–"}</span>
              <span>this month</span>
            </div>
            <div className="glasscard glass3d" style={{ animationDelay: "-2s" }}>
              <span>Rank</span>
              <span className="big">{rank}</span>
              <span>in the club</span>
            </div>
            <div className="glasscard gold glass3d" style={{ animationDelay: "-4s" }}>
              <span>To #1</span>
              <span className="big">
                {b ? (
                  gap === 0 && total > 0 ? (
                    <Crown size={34} />
                  ) : (
                    <CountUp value={gap} format={fmtPoints} />
                  )
                ) : (
                  "–"
                )}
              </span>
              <span>{gap === 0 && total > 0 ? "you're on top" : "points to go"}</span>
            </div>
          </div>
        </div>
        {wide && (
          <div className="trophy-wrap">
            <Suspense fallback={null}>
              <TrophyScene leading={gap === 0 && total > 0} />
            </Suspense>
            <span className="tag">Click the trophy</span>
          </div>
        )}
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 className="section-title">What's next for you</h2>
        {next.error ? (
          <ErrorBox error={next.error} />
        ) : !next.data ? (
          <Loading height={170} />
        ) : (
          <div className="steps">
            {next.data.steps
              .filter((s) => s.icon !== "calendar" || s.key === "pending")
              .slice(0, 4)
              .map((s, i) => {
                const { icon: Icon, tone } = STEP_ICON[s.icon];
                return (
                  <article
                    key={s.key}
                    className="card step tilt"
                    style={{ animationDelay: `${i * 0.08}s` }}
                  >
                    <span className={`stepicon ${tone}`}>
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <strong>{s.title}</strong>
                    <span>{s.detail}</span>
                    {s.link && (
                      <Link to={s.link} className="link">
                        {s.linkLabel}
                      </Link>
                    )}
                  </article>
                );
              })}
          </div>
        )}
      </section>

      <div className="row">
        <section className="card" style={{ flex: "2 1 420px" }}>
          <div className="between">
            <h2>{staff ? "Your race to #1" : "Race to #1"}</h2>
            <Link to="/points" className="link">
              How points work
            </Link>
          </div>
          {!b ? (
            <Loading height={60} />
          ) : (
            <>
              <div
                className="race"
                role="img"
                aria-label={`You have ${fmtPoints(total)} of the leader's ${fmtPoints(leader)} points`}
              >
                <div className="race-fill fill" style={{ width: `${pct}%` }} />
                <div className="race-crown" aria-hidden="true">
                  <Crown size={14} />
                </div>
              </div>
              <div className="race-legend">
                <span>You · {fmtPoints(total)}</span>
                <span>#1 · {fmtPoints(leader)}</span>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                {staff
                  ? "The full leaderboard is on the Leaderboard page."
                  : "Only you can see this. Other members' names and points stay private."}
              </p>
            </>
          )}
        </section>

        <section className="card" style={{ flex: "1 1 280px" }}>
          <h2>Your next role</h2>
          {!next.data ? (
            <Loading height={70} />
          ) : nextRole ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div className="datechip">
                  <b>{Number(nextRole.date.slice(8, 10))}</b>
                  <span>
                    {new Date(`${nextRole.date}T00:00:00Z`).toLocaleString("en-IN", {
                      month: "short",
                      timeZone: "UTC",
                    })}
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <strong style={{ fontSize: 18 }}>
                    {nextRoleLabel(nextRole.role, nextRole.slot)}
                  </strong>
                  <span className="muted small">
                    {new Date(`${nextRole.date}T00:00:00Z`).toLocaleDateString("en-IN", {
                      weekday: "long",
                      timeZone: "UTC",
                    })}
                    {nextRole.meetingNumber ? ` · Meeting #${nextRole.meetingNumber}` : ""}
                  </span>
                </div>
              </div>
              <span className="pill green" style={{ alignSelf: "flex-start" }}>
                Confirmed by the VP-Ed team
              </span>
            </>
          ) : (
            <>
              <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
                Nothing confirmed yet. Tick the roles you'd like and the VP-Ed team sees them when
                planning the next meeting.
              </p>
              <Link to="/roles" className="link">
                Pick roles
              </Link>
            </>
          )}
        </section>
      </div>

      <section
        className="card"
        style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 24 }}
      >
        <div style={{ flex: "1 1 240px", display: "flex", flexDirection: "column", gap: 6 }}>
          <h2>Your badges</h2>
          <span className="muted" style={{ fontSize: 15 }}>
            {p ? `${p.badges.length} earned · ${p.lockedBadges.length} to unlock` : "…"}
          </span>
          <Link to="/journey" className="link">
            See them all
          </Link>
        </div>
        {!p ? (
          <Loading height={100} />
        ) : (
          <div className="badges">
            {p.badges.slice(0, 4).map((badge, i) => (
              <div key={badge.key} className="badge">
                <div
                  className={`coin holo ${i % 2 ? "blue" : ""}`}
                  style={{ animationDelay: `${-i * 2}s` }}
                >
                  <BadgeIcon icon={badge.icon} size={28} />
                </div>
                <strong>{badge.title}</strong>
              </div>
            ))}
            {p.lockedBadges.slice(0, Math.max(2, 4 - Math.min(4, p.badges.length))).map((l) => (
              <div key={l.title} className="badge">
                <div className="coin locked">
                  <Lock size={24} />
                </div>
                <strong className="muted">{l.title}</strong>
              </div>
            ))}
          </div>
        )}
      </section>
      {profile.error && <ErrorBox error={profile.error} />}
    </>
  );
}

const nextRoleLabel = (role: MeetingRole, slot: number | null) =>
  `${roleLabel[role]}${slot && (role === "speaker" || role === "evaluator") ? ` ${slot}` : ""}`;

/** Room for the 3D trophy beside the hero text (desktop only). */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1181px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

const TrophyScene = lazy(() =>
  import("@/components/three/TrophyScene").then((m) => ({ default: m.TrophyScene })),
);

function StaffOnlyHome({ name }: { name: string }) {
  const wide = useWide();
  return (
    <section className={`hero atm-sheen${wide ? " has-trophy" : ""}`}>
      <div className="hero-text">
        <span className="eyebrow">VP-Ed team</span>
        <h1>
          {greeting()}, {name.split(" ")[0]}.
        </h1>
        <p>
          Your account isn't linked to a member record, so there's no personal journey here. The
          club tools are in the menu.
        </p>
        <div className="pills" style={{ gap: 12 }}>
          <Link to="/standing" className="btn light">
            Leaderboard <ArrowRight size={16} />
          </Link>
          <Link to="/dcp" className="btn outline-light">
            DCP tracker
          </Link>
        </div>
      </div>
      {wide && (
        <div className="trophy-wrap">
          <Suspense fallback={null}>
            <TrophyScene />
          </Suspense>
          <span className="tag">Click the trophy</span>
        </div>
      )}
    </section>
  );
}

/** VP-Ed team: the club at a glance, with links to whatever needs attention. */
function ClubPulse() {
  const me = useMe();
  const level = me.data?.user.accessLevel;
  const pulse = usePulse(isStaff(level));
  const d = pulse.data;
  const editor = atLeast(level, "editor");
  if (pulse.error) return <ErrorBox error={pulse.error} />;
  if (!d) return <Loading height={180} />;
  const tile = (
    to: string,
    value: number | string,
    label: string,
    warn = false,
    search?: Record<string, number>,
  ) => (
    <Link to={to} search={search as never} className={`card pulse${warn ? " warn" : ""}`}>
      <span className="pulse-value">
        {typeof value === "number" ? <CountUp value={value} /> : value}
      </span>
      <span className="pulse-label">{label}</span>
    </Link>
  );
  return (
    <>
      <h2 className="h2" style={{ margin: "8px 0 0" }}>
        Club pulse
      </h2>
      <div className="pulsegrid">
        {d.nextPlan &&
          tile(
            `/planner/${d.nextPlan.id}`,
            d.nextPlan.total === 0 ? "No roles" : `${d.nextPlan.open} open`,
            `${d.nextPlan.meetingNumber ? `#${d.nextPlan.meetingNumber}` : "Next meeting"} · ${fmtDate(d.nextPlan.date)}${d.nextPlan.status === "draft" ? " · draft" : ""}`,
            d.nextPlan.total === 0 || d.nextPlan.open > 0,
          )}
        {editor && !d.nextPlan && tile("/planner", "0", "meetings planned ahead", true)}
        {tile("/meetings", d.meetingsThisMonth, "meetings this month")}
        {tile("/members", d.activeMembers, "active members")}
        {tile(
          d.firstToCheck ? `/meetings/${d.firstToCheck}` : "/meetings",
          d.meetingsToCheck,
          "meetings to check",
          d.meetingsToCheck > 0,
        )}
        {d.awayCount !== null && tile("/checkins", d.awayCount, "away 3+ weeks", d.awayCount > 0)}
        {d.claimsToApprove !== null &&
          tile("/access", d.claimsToApprove, "sign-ins to approve", d.claimsToApprove > 0)}
        {d.updatesToApprove !== null &&
          tile("/approvals", d.updatesToApprove, "updates to approve", d.updatesToApprove > 0)}
      </div>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <section className="card">
          <div className="between" style={{ alignItems: "baseline" }}>
            <h2 style={{ margin: 0 }}>Due a role</h2>
            <span className="muted small">
              {d.dueCount > d.dueForRole.length ? `${d.dueCount} members · ` : ""}3+ weeks without
              one
            </span>
          </div>
          {d.dueForRole.length === 0 ? (
            <p className="empty">Everyone has had a role in the last three weeks.</p>
          ) : (
            <ul className="history">
              {d.dueForRole.map((m) => (
                <li key={m.id} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Link
                    to="/members/$memberId"
                    params={{ memberId: String(m.id) }}
                    className="link"
                  >
                    {m.name}
                  </Link>
                  <span className="muted small">
                    {m.days === null ? "No role yet" : `${m.days} days`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <div className="between" style={{ alignItems: "baseline" }}>
            <h2 style={{ margin: 0 }}>Recent meetings</h2>
            <Link
              to="/meetings"
              className="link small"
              style={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}
            >
              All meetings <ArrowRight size={14} />
            </Link>
          </div>
          {d.recentMeetings.length === 0 ? (
            <p className="empty">No meetings yet.</p>
          ) : (
            <ul className="history">
              {d.recentMeetings.map((m) => (
                <li key={m.number} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                  <Link
                    to="/meetings/$meetingNumber"
                    params={{ meetingNumber: String(m.number) }}
                    className="link num"
                  >
                    #{m.number}
                  </Link>
                  <span style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                    <span>{m.label}</span>
                    <span className="muted small">
                      {fmtDate(m.date)} ·{" "}
                      {m.present > 0 ? `${m.present} present` : `${m.roles} roles`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
