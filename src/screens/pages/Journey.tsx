import { celebrate } from "@/components/fx/confetti";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Check, Lock, RotateCcw, Trash2 } from "lucide-react";
import { useMyProfile, useSaveGoal } from "@/lib/club/api";
import { fmtDate, fmtPoints, initials } from "@/lib/club/labels";
import type { MemberProfile } from "@/lib/club/types";
import { BadgeIcon } from "../parts";
import { ErrorBox, Loading } from "../AppShell";

const TABS = ["Overview", "Points", "Roles", "Pathway", "Badges"];
const CATEGORY_LABELS: Record<string, string> = {
  attendance: "Attendance",
  role: "Roles",
  award: "Best performer",
  outside: "Outside club",
  level: "Levels",
  adjustment: "Imported / adjusted",
};

export function JourneyPage() {
  const profile = useMyProfile();
  if (profile.error) return <ErrorBox error={profile.error} />;
  if (!profile.data) {
    return (
      <>
        <Loading height={170} />
        <Loading height={360} />
      </>
    );
  }
  return <JourneyView p={profile.data} self />;
}

/**
 * A member's journey. `self` = the member's own page (goals editable). Staff pages pass
 * `editGoals` so the VP-Ed team can manage that member's goals too.
 */
export function JourneyView({
  p,
  self = false,
  editGoals = false,
  eyebrow,
  extraTabs,
}: {
  p: MemberProfile;
  self?: boolean;
  editGoals?: boolean;
  eyebrow?: string;
  extraTabs?: { label: string; render: () => ReactNode }[];
}) {
  const [tab, setTab] = useState<string>(extraTabs?.[0]?.label ?? "Overview");
  const m = p.member;
  const ringDash = Math.round((p.levelProgress.done / p.levelProgress.usual) * 327);
  const meta = [m.pathway, m.pathway ? `Level ${m.currentLevel}` : null, m.yearOfStudy, m.branch]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <section className="jhero">
        <div className="monogram" aria-hidden="true">
          {initials(m.fullName)}
        </div>
        <div style={{ flex: "1 1 300px", display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="eyebrow">{eyebrow ?? "Your journey"}</span>
          <h1>{m.fullName}</h1>
          {meta && (
            <span className="muted" style={{ fontSize: 16 }}>
              {meta}
            </span>
          )}
          <div className="pills" style={{ marginTop: 4 }}>
            <span className="pill">
              {p.termRoles} role{p.termRoles === 1 ? "" : "s"} this term
            </span>
            <span className="pill gold">
              {p.badges.length} badge{p.badges.length === 1 ? "" : "s"}
            </span>
            {p.attendance.recordedMeetings > 0 && (
              <span className="pill green">
                Attended {p.attendance.attended} of {p.attendance.recordedMeetings} meetings
              </span>
            )}
            {m.mentor && <span className="pill grey">Mentor: {m.mentor}</span>}
            {m.speakingOptOut && <span className="pill red">Not speaking for now</span>}
          </div>
        </div>
        <div className="ringcard floaty">
          <svg
            width="112"
            height="112"
            viewBox="0 0 120 120"
            role="img"
            aria-label={`Level ${p.levelProgress.level}: ${p.levelProgress.done} of ${p.levelProgress.usual} projects done`}
          >
            <defs>
              <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#0B55C7" />
                <stop offset="1" stopColor="#19B5E8" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="52" fill="none" stroke="#E4EEFC" strokeWidth="12" />
            <circle
              className="ring"
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="url(#ringGrad)"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${ringDash} 327`}
              transform="rotate(-90 60 60)"
            />
            <text
              x="60"
              y="58"
              textAnchor="middle"
              fontFamily="Montserrat, sans-serif"
              fontWeight="800"
              fontSize="26"
              fill="#0B2239"
            >
              L{p.levelProgress.level}
            </text>
            <text
              x="60"
              y="78"
              textAnchor="middle"
              fontFamily="'Source Sans 3', sans-serif"
              fontWeight="600"
              fontSize="13"
              fill="#4B5D70"
            >
              {p.levelProgress.done} of {p.levelProgress.usual}
            </text>
          </svg>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <strong style={{ fontSize: 16 }}>Level {p.levelProgress.level} progress</strong>
            <span className="muted small">
              {p.levelProgress.nextCode ? `Next: ${p.levelProgress.nextCode}` : "Path complete"}
            </span>
          </div>
        </div>
      </section>

      <div className="tabs" role="tablist" aria-label="Journey sections">
        {[...(extraTabs ?? []).map((t) => t.label), ...TABS].map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            className="tabbtn"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Overview" && <Overview p={p} self={self} editGoals={editGoals} />}
      {tab === "Points" && <PointsTab p={p} />}
      {tab === "Roles" && <RolesTab p={p} />}
      {tab === "Pathway" && <PathwayTab p={p} />}
      {tab === "Badges" && <BadgesTab p={p} />}
      {extraTabs?.find((t) => t.label === tab)?.render()}
    </>
  );
}

function StatCards({ p }: { p: MemberProfile }) {
  const last = p.speeches[0];
  return (
    <div className="statcards">
      <article className="card stat blue tilt">
        <span>This month</span>
        <span className="big">{fmtPoints(p.points.currentMonthTotal)}</span>
        <span>
          points
          {p.points.currentMonthRank && p.points.currentMonthTotal > 0
            ? ` · rank #${p.points.currentMonthRank}`
            : ""}
        </span>
      </article>
      <article className="card stat tilt" style={{ animationDelay: ".08s" }}>
        <span>This term</span>
        <span className="big">{fmtPoints(p.points.termTotal)}</span>
        <span>points since July</span>
      </article>
      <article className="card stat tilt" style={{ animationDelay: ".16s" }}>
        <span>Speeches</span>
        <span className="big">{p.speeches.length}</span>
        <span>
          {last
            ? `last: ${[last.projectCode, last.title].filter(Boolean).join(" ") || `#${last.meetingNumber}`}`
            : "none recorded yet"}
        </span>
      </article>
      <article className="card stat gold tilt" style={{ animationDelay: ".24s" }}>
        <span>To move up</span>
        <span className="big">
          {p.gapToNextRank === null
            ? p.points.currentMonthTotal > 0
              ? "#1"
              : "–"
            : fmtPoints(p.gapToNextRank)}
        </span>
        <span>
          {p.gapToNextRank === null
            ? p.points.currentMonthTotal > 0
              ? "you're on top"
              : "get on the board"
            : "points to the next rank"}
        </span>
      </article>
    </div>
  );
}

function Overview({ p, self, editGoals }: { p: MemberProfile; self: boolean; editGoals: boolean }) {
  const max = Math.max(1, ...p.roleCounts.map((r) => r.count));
  return (
    <>
      <StatCards p={p} />
      <div className="row" style={{ alignItems: "flex-start" }}>
        <section className="card" style={{ flex: "1.2 1 380px" }}>
          <h2>Role mix</h2>
          {p.roleCounts.length === 0 ? (
            <p className="empty">No roles recorded yet. Your first one will show up here.</p>
          ) : (
            <div className="bars">
              {p.roleCounts.map((r, i) => (
                <div key={r.role} className="barrow">
                  <span>{r.label}</span>
                  <span className="track">
                    <span
                      className="bar"
                      style={{ width: `${(r.count / max) * 100}%`, animationDelay: `${i * 0.1}s` }}
                    />
                  </span>
                  <span>{r.count}</span>
                </div>
              ))}
            </div>
          )}
          {p.untriedRoles.length > 0 && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                paddingTop: 16,
                borderTop: "1px solid var(--atm-line)",
              }}
            >
              <span className="eyebrow" style={{ color: "var(--atm-muted)" }}>
                Not tried yet
              </span>
              <div className="pills">
                {p.untriedRoles.map((r) => (
                  <span key={r} className="pill dashed">
                    {r}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
        {self || editGoals ? (
          <Goals p={p} forMember={self ? undefined : p.member.id} />
        ) : (
          <GoalsReadOnly p={p} />
        )}
      </div>
      <section className="card">
        <div className="between">
          <h2>Latest badges</h2>
          <span className="muted small">Tap an earned badge to flip it</span>
        </div>
        <BadgeGrid p={p} limit={4} />
      </section>
    </>
  );
}

function GoalsReadOnly({ p }: { p: MemberProfile }) {
  return (
    <section className="card" style={{ flex: "1 1 320px" }}>
      <h2>Goals this term</h2>
      {p.goals.length === 0 ? (
        <p className="empty">No goals set yet.</p>
      ) : (
        <ul className="goals">
          {p.goals.map((g) => (
            <li
              key={g.id}
              className={`goal ${g.status === "achieved" ? "done" : g.status === "dropped" ? "dropped" : ""}`}
            >
              <span className="goaltick" style={{ cursor: "default" }} aria-hidden="true">
                {g.status === "achieved" && <Check size={14} strokeWidth={3.5} />}
              </span>
              <span>{g.goal}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Goals({ p, forMember }: { p: MemberProfile; forMember?: number | undefined }) {
  const save = useSaveGoal();
  const [goal, setGoal] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (goal.trim().length < 2) return;
    save.mutate(
      { action: "add", goal: goal.trim(), ...(forMember ? { memberId: forMember } : {}) },
      { onSuccess: () => setGoal("") },
    );
  };
  return (
    <section className="card" style={{ flex: "1 1 320px" }}>
      <h2>Goals this term</h2>
      {p.goals.length === 0 ? (
        <p className="empty">No goals yet. What do you want to achieve this term?</p>
      ) : (
        <ul className="goals">
          {p.goals.map((g) => (
            <li
              key={g.id}
              className={`goal ${g.status === "achieved" ? "done" : g.status === "dropped" ? "dropped" : ""}`}
            >
              <button
                type="button"
                className="goaltick"
                aria-label={
                  g.status === "achieved"
                    ? `Mark "${g.goal}" as not achieved`
                    : `Mark "${g.goal}" as achieved`
                }
                disabled={save.isPending}
                onClick={(e) => {
                  const done = g.status !== "achieved";
                  const r = e.currentTarget.getBoundingClientRect();
                  save.mutate(
                    { action: "status", goalId: g.id, status: done ? "achieved" : "active" },
                    {
                      onSuccess: () =>
                        done && celebrate({ x: r.left + r.width / 2, y: r.top, count: 90 }),
                    },
                  );
                }}
              >
                {g.status === "achieved" && <Check size={14} strokeWidth={3.5} />}
              </button>
              <span style={{ fontWeight: g.status === "achieved" ? 600 : 400 }}>{g.goal}</span>
              {g.status === "dropped" ? (
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={`Bring back "${g.goal}"`}
                  onClick={() => save.mutate({ action: "status", goalId: g.id, status: "active" })}
                >
                  <RotateCcw size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={`Remove "${g.goal}"`}
                  onClick={() => save.mutate({ action: "remove", goalId: g.id })}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="field">
        <label htmlFor="new-goal">Add a goal</label>
        <span style={{ display: "flex", gap: 8 }}>
          <input
            id="new-goal"
            className="input"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            maxLength={200}
            placeholder="e.g. Evaluate a speech"
          />
          <button type="submit" className="btn" disabled={save.isPending || goal.trim().length < 2}>
            Add
          </button>
        </span>
      </form>
    </section>
  );
}

function PointsTab({ p }: { p: MemberProfile }) {
  const [month, setMonth] = useState(p.points.currentMonthKey);
  const selected = p.points.months.find((m) => m.monthKey === month) ?? p.points.months[0];
  const groups = useMemo(() => {
    const map = new Map<string, { total: number; items: NonNullable<typeof selected>["items"] }>();
    for (const item of selected?.items ?? []) {
      const g = map.get(item.category) ?? { total: 0, items: [] };
      g.total = Math.round((g.total + item.points) * 100) / 100;
      g.items.push(item);
      map.set(item.category, g);
    }
    return [...map.entries()];
  }, [selected]);
  return (
    <>
      <StatCards p={p} />
      <section className="card">
        <div className="between" style={{ alignItems: "center" }}>
          <h2>Points breakdown</h2>
          <select
            className="select"
            style={{ width: "auto" }}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Month"
          >
            {p.points.months.map((m) => (
              <option key={m.monthKey} value={m.monthKey}>
                {m.label} · {fmtPoints(m.total)} pts
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <span className="num" style={{ fontSize: 40 }}>
            {fmtPoints(selected?.total ?? 0)}
          </span>
          <span className="muted">points in {selected?.label}</span>
        </div>
        {groups.length === 0 ? (
          <p className="empty">No points recorded for this month.</p>
        ) : (
          <div className="ledger">
            {groups.map(([cat, g]) => (
              <div key={cat} className="ledger-group">
                <div className="ledger-head">
                  <span>{CATEGORY_LABELS[cat] ?? cat}</span>
                  <span className="num">{fmtPoints(g.total)}</span>
                </div>
                {g.items.map((item, i) => (
                  <div key={i} className="ledger-row">
                    <span>{item.label}</span>
                    <span className="muted">{item.date ? fmtDate(item.date) : ""}</span>
                    <span
                      className="num"
                      style={{ color: item.points < 0 ? "#9b1c14" : undefined }}
                    >
                      {item.points > 0 ? "+" : ""}
                      {fmtPoints(item.points)}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function RolesTab({ p }: { p: MemberProfile }) {
  return (
    <section className="card">
      <h2>Role history</h2>
      {p.roles.length === 0 ? (
        <p className="empty">No roles recorded yet.</p>
      ) : (
        <div className="tablewrap">
          <table className="table">
            <thead>
              <tr>
                <th>Meeting</th>
                <th>Date</th>
                <th>Role</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {p.roles.map((r, i) => (
                <tr key={i} className={r.counted ? "" : "mutedrow"}>
                  <td className="num">#{r.meetingNumber}</td>
                  <td>{fmtDate(r.date)}</td>
                  <td>{r.roleLabel}</td>
                  <td className="muted">
                    {[r.projectCode, r.speechTitle ? `"${r.speechTitle}"` : null]
                      .filter(Boolean)
                      .join(" · ")}
                    {!r.counted && " Not counted: not marked present"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function PathwayTab({ p }: { p: MemberProfile }) {
  return (
    <div className="row" style={{ alignItems: "flex-start" }}>
      <section className="card">
        <h2>Speeches</h2>
        {p.speeches.length === 0 ? (
          <p className="empty">No speeches recorded yet.</p>
        ) : (
          <ol className="timeline">
            {p.speeches.map((s, i) => (
              <li key={i}>
                <span className="code">{s.projectCode ?? "Speech"}</span>
                <div>
                  <strong>{s.title ? `"${s.title}"` : `Meeting #${s.meetingNumber}`}</strong>
                  <div className="muted small">
                    {[s.pathName, `#${s.meetingNumber}`, fmtDate(s.date)]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="card">
        <h2>Levels completed</h2>
        {p.levels.length === 0 ? (
          <p className="empty">No levels completed yet.</p>
        ) : (
          <ol className="timeline">
            {p.levels.map((l) => (
              <li key={l.id}>
                <span className="code gold">L{l.level}</span>
                <div>
                  <strong>Level {l.level} complete</strong>
                  <div className="muted small">
                    {[l.pathName, fmtDate(l.completedOn)].filter(Boolean).join(" · ")}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
        <h2 style={{ marginTop: 8 }}>Outside the club</h2>
        {p.outside.length === 0 ? (
          <p className="empty">Nothing recorded at other clubs yet.</p>
        ) : (
          <ul className="timeline">
            {p.outside.map((o) => (
              <li key={o.id}>
                <div>
                  <strong>{o.label}</strong>
                  {o.clubName ? ` at ${o.clubName}` : ""}
                  <div className="muted small">
                    {[fmtDate(o.date), o.description, o.isOffline ? null : "Online, no points"]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function BadgesTab({ p }: { p: MemberProfile }) {
  return (
    <section className="card">
      <div className="between">
        <h2>Badges</h2>
        <span className="muted small">Tap an earned badge to flip it</span>
      </div>
      <BadgeGrid p={p} />
    </section>
  );
}

function BadgeGrid({ p, limit }: { p: MemberProfile; limit?: number }) {
  const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const earned = limit ? p.badges.slice(0, limit) : p.badges;
  const locked = limit
    ? p.lockedBadges.slice(0, Math.max(0, limit - earned.length) || 1)
    : p.lockedBadges;
  const toggle = (key: string) =>
    setFlipped((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  return (
    <div className="badges" style={{ gap: 20 }}>
      {earned.map((b, i) => (
        <button
          key={b.key}
          type="button"
          className="badge big"
          aria-label={`${b.title} badge, tap to flip`}
          onClick={() => toggle(b.key)}
        >
          <span className={`flip ${flipped.has(b.key) ? "on" : ""}`}>
            <span
              className={`coin holo ${b.tier === "ribbon" ? "" : "blue"}`}
              style={{ animationDelay: `${-i * 1.5}s` }}
            >
              <BadgeIcon icon={b.icon} size={40} />
            </span>
            <span className="back">
              <b>Earned</b>
              <span className="num">{b.earnedOn ? fmtDate(b.earnedOn) : "—"}</span>
              <span>{b.detail}</span>
            </span>
          </span>
          <strong style={{ fontSize: 15 }}>{b.title}</strong>
        </button>
      ))}
      {locked.map((l) => (
        <div key={l.title} className="badge big" style={{ cursor: "default" }}>
          <span className="coin locked" style={{ width: 104, height: 104 }}>
            <Lock size={32} />
          </span>
          <strong style={{ fontSize: 15, color: "#33475b" }}>{l.title}</strong>
          <span className="muted">{l.hint}</span>
        </div>
      ))}
      {earned.length === 0 && locked.length === 0 && <p className="empty">No badges yet.</p>}
    </div>
  );
}
