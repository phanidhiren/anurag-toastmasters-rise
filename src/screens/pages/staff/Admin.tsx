import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowRight, CalendarPlus, Check, Inbox, KeyRound, X } from "lucide-react";
import {
  useAccess,
  useActivity,
  useApprovals,
  useDecide,
  useMe,
  useSaveAccess,
} from "@/lib/club/api";
import { accessLabel, fmtDate, initials, memberStatusLabel } from "@/lib/club/labels";
import { submissionStatusLabels } from "@/lib/club/submission";
import type { AccessLevel } from "@/lib/club/types";
import { ErrorBox, Loading, PageHead, RequireLevel } from "../../AppShell";

const KIND_LABELS: Record<string, string> = {
  meeting_role: "Role",
  table_topic: "Table Topics",
  attendance: "Attendance",
  outside_activity: "Other club",
  level: "Level",
  profile: "Details",
};
const STATUS_PILL: Record<string, string> = {
  pending: "",
  approved: "green",
  duplicate: "grey",
  rejected: "red",
  withdrawn: "grey",
};

// ---------------------------------------------------------------- Approvals

export function ApprovalsPage() {
  return (
    <RequireLevel level="admin">
      <Approvals />
    </RequireLevel>
  );
}

type Approvals = NonNullable<ReturnType<typeof useApprovals>["data"]>;

function PendingItem({ item }: { item: Approvals["pending"][number] }) {
  const decide = useDecide();
  const [note, setNote] = useState("");
  const run = (decision: "approve" | "reject") =>
    decide.mutate({
      kind: "submission",
      submissionId: item.id,
      decision,
      note: note.trim() || null,
    });
  return (
    <li>
      <div className="pills" style={{ alignItems: "center" }}>
        <span className="pill grey">{KIND_LABELS[item.kind] ?? item.kind}</span>
        <Link to="/members/$memberId" params={{ memberId: String(item.memberId) }}>
          <strong>{item.memberName}</strong>
        </Link>
        <span className="muted small" style={{ marginLeft: "auto" }}>
          {fmtDate(item.createdAt)}
        </span>
      </div>
      <strong style={{ fontSize: 16 }}>{item.summary}</strong>
      {item.details.length > 0 && <span className="muted small">{item.details.join(" · ")}</span>}
      {item.alreadyRecorded && (
        <div className="warnbox">
          <AlertTriangle size={16} />
          <span>{item.alreadyRecorded}. Approving it won't add anything or count it twice.</span>
        </div>
      )}
      {item.isOwn && (
        <div className="infobox">
          <Inbox size={16} />
          <span>This is your own update. Another admin needs to approve it.</span>
        </div>
      )}
      {item.unreadable && (
        <div className="warnbox">
          <AlertTriangle size={16} />
          <span>
            The details of this update couldn't be read. Reject it and ask the member to send it
            again.
          </span>
        </div>
      )}
      {item.createsMeeting && !item.alreadyRecorded && (
        <div className="infobox">
          <CalendarPlus size={16} />
          <span>
            This meeting isn't in the app yet. Approving creates it with the date the member gave.
          </span>
        </div>
      )}
      {!item.isOwn && (
        <div className="actions">
          <input
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note to the member (optional)"
            maxLength={300}
            aria-label="Note to the member"
          />
          <button
            type="button"
            className="btn ghost small"
            disabled={decide.isPending}
            onClick={() => run("reject")}
          >
            <X size={14} /> Reject
          </button>
          <button
            type="button"
            className="btn small"
            disabled={decide.isPending || item.unreadable}
            onClick={() => run("approve")}
          >
            <Check size={14} /> {item.alreadyRecorded ? "Close as duplicate" : "Approve"}
          </button>
        </div>
      )}
    </li>
  );
}

function Claims({ claims }: { claims: Approvals["claims"] }) {
  const decide = useDecide();
  if (claims.length === 0)
    return (
      <p className="empty">
        No sign-in requests waiting. New members appear here after they sign in with Google and pick
        their name.
      </p>
    );
  return (
    <ul className="queue">
      {claims.map((c) => (
        <li key={c.id}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            <span className="avatar" aria-hidden="true">
              {c.user.avatarUrl ? (
                <img src={c.user.avatarUrl} alt="" referrerPolicy="no-referrer" />
              ) : (
                initials(c.user.displayName)
              )}
            </span>
            <span>
              <strong>{c.user.displayName}</strong>
              <span className="muted small" style={{ display: "block" }}>
                {c.user.email}
              </span>
            </span>
            <ArrowRight size={16} className="muted" />
            <Link to="/members/$memberId" params={{ memberId: String(c.member.id) }}>
              <strong>{c.member.fullName}</strong>
            </Link>
          </div>
          <div className="actions">
            {c.emailMatches ? (
              <span className="pill green">Email matches the member record</span>
            ) : (
              <span className="muted small">Check this is really them before approving.</span>
            )}
            <span style={{ marginLeft: "auto" }} />
            <button
              type="button"
              className="btn ghost small"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ kind: "claim", claimId: c.id, approve: false })}
            >
              <X size={14} /> Reject
            </button>
            <button
              type="button"
              className="btn small"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ kind: "claim", claimId: c.id, approve: true })}
            >
              <Check size={14} /> Approve
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Approvals() {
  const data = useApprovals();
  return (
    <>
      <PageHead eyebrow="VP-Ed" title="Approvals">
        Updates sent in by members, and new sign-ins. Approving adds them to the records. Anything
        already recorded is flagged and never counted twice.
      </PageHead>
      {data.error ? (
        <ErrorBox error={data.error} />
      ) : !data.data ? (
        <Loading height={360} />
      ) : (
        <div className="row" style={{ alignItems: "flex-start" }}>
          <div
            style={{
              flex: "2 1 460px",
              display: "flex",
              flexDirection: "column",
              gap: 16,
              minWidth: 0,
            }}
          >
            <section className="card">
              <div className="between">
                <h2>Member updates</h2>
                <span className="pill">{data.data.pending.length} waiting</span>
              </div>
              {data.data.pending.length === 0 ? (
                <p className="empty">All caught up. New updates from members will appear here.</p>
              ) : (
                <ul className="queue">
                  {data.data.pending.map((item) => (
                    <PendingItem key={item.id} item={item} />
                  ))}
                </ul>
              )}
            </section>
            <section className="card">
              <div className="between">
                <h2>Sign-in requests</h2>
                <span className="pill">{data.data.claims.length} waiting</span>
              </div>
              <Claims claims={data.data.claims} />
            </section>
          </div>
          <aside className="card" style={{ flex: "1 1 280px" }}>
            <h2>Recent decisions</h2>
            {data.data.recent.length === 0 ? (
              <p className="empty">Nothing decided yet.</p>
            ) : (
              <ul className="history">
                {data.data.recent.map((r) => (
                  <li key={r.id}>
                    <div className="between" style={{ alignItems: "center" }}>
                      <strong>{r.memberName}</strong>
                      <span className={`pill ${STATUS_PILL[r.status] ?? ""}`}>
                        {submissionStatusLabels[r.status]}
                      </span>
                    </div>
                    <span className="muted small">{r.summary}</span>
                    <span className="muted small">
                      {r.decidedByName ? `${r.decidedByName} · ` : ""}
                      {r.decidedAt ? fmtDate(r.decidedAt) : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Access

const LEVEL_ORDER: AccessLevel[] = ["owner", "admin", "editor", "viewer", "member", "none"];
const LEVEL_DESC: Record<AccessLevel, string> = {
  owner: "Full control, including who can do what",
  admin: "Edit everything, add members, approve updates and sign-ins",
  editor: "Log meetings, use the Paste Box, record levels",
  viewer: "See everything, change nothing",
  member: "Own journey, goals, standing and updates",
  none: "Signed in but not linked to a member yet",
};

export function AccessPage() {
  return (
    <RequireLevel level="admin">
      <Access />
    </RequireLevel>
  );
}

function Access() {
  const me = useMe();
  const access = useAccess();
  const save = useSaveAccess();
  const isOwner = me.data?.user.realAccessLevel === "owner";
  const d = access.data;
  return (
    <>
      <PageHead eyebrow="Admin" title="Access">
        Approve sign-in requests and decide who can see and change what. Every change goes into the
        activity log.
      </PageHead>
      {access.error ? (
        <ErrorBox error={access.error} />
      ) : !d ? (
        <Loading height={360} />
      ) : (
        <>
          <section className="card">
            <div className="between">
              <h2>Sign-in requests</h2>
              <span className="pill">{d.claims.length} waiting</span>
            </div>
            <Claims claims={d.claims} />
          </section>
          <section className="card" style={{ padding: 0, overflow: "hidden" }}>
            <h2 style={{ padding: "18px 20px 0" }}>Accounts</h2>
            <div className="tablewrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Linked member</th>
                    <th>Access</th>
                  </tr>
                </thead>
                <tbody>
                  {d.users.map((u) => {
                    const locked =
                      u.isYou ||
                      u.accessLevel === "owner" ||
                      (!isOwner && u.accessLevel === "admin");
                    return (
                      <tr key={u.id}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span className="avatar" aria-hidden="true">
                              {u.avatarUrl ? (
                                <img src={u.avatarUrl} alt="" referrerPolicy="no-referrer" />
                              ) : (
                                initials(u.displayName)
                              )}
                            </span>
                            <span className="namecell">
                              <strong>
                                {u.displayName}
                                {u.isYou ? " (you)" : ""}
                              </strong>
                              <span className="muted small">
                                {u.email}
                                {u.signedInHere ? "" : " · hasn't signed in to the new site yet"}
                              </span>
                            </span>
                          </div>
                        </td>
                        <td>
                          {u.member ? (
                            <>
                              <Link
                                to="/members/$memberId"
                                params={{ memberId: String(u.member.id) }}
                              >
                                {u.member.fullName}
                              </Link>
                              {u.member.status !== "active" && (
                                <span
                                  className={`pill statuspill ${u.member.status}`}
                                  style={{ marginLeft: 8 }}
                                >
                                  {memberStatusLabel[u.member.status]}
                                </span>
                              )}
                              {u.member.isDemo && (
                                <span className="pill grey" style={{ marginLeft: 8 }}>
                                  Demo
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="muted">Not linked</span>
                          )}
                        </td>
                        <td>
                          {locked ? (
                            <span className="pill">{accessLabel[u.accessLevel]}</span>
                          ) : (
                            <select
                              className="select"
                              style={{ width: "auto", minWidth: 140 }}
                              aria-label={`Access for ${u.email}`}
                              value={u.accessLevel}
                              disabled={save.isPending}
                              onChange={(e) =>
                                save.mutate({
                                  action: "set_level",
                                  userId: u.id,
                                  level: e.target.value as AccessLevel,
                                })
                              }
                            >
                              {LEVEL_ORDER.filter(
                                (l) => d.assignable.includes(l) || l === u.accessLevel,
                              ).map((l) => (
                                <option key={l} value={l} disabled={l === "member" && !u.member}>
                                  {accessLabel[l]}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          {isOwner && <DemoLogin ready={d.users.some((u) => u.member?.isDemo && u.signedInHere)} />}
          <section className="card">
            <h2>What each level can do</h2>
            <div className="levels">
              {LEVEL_ORDER.map((l) => (
                <div key={l} className="level">
                  <strong>{accessLabel[l]}</strong>
                  <span className="muted small">{LEVEL_DESC[l]}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}

function DemoLogin({ ready }: { ready: boolean }) {
  const save = useSaveAccess();
  const [pw, setPw] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ action: "demo_login", password: pw }, { onSuccess: () => setPw("") });
  };
  return (
    <form className="card" onSubmit={submit}>
      <div className="between">
        <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <KeyRound size={18} /> Demo login
        </h2>
        <span className={`pill ${ready ? "green" : "gold"}`}>
          {ready ? "Ready" : "Not set up yet"}
        </span>
      </div>
      <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
        For showing ATM Rise at meetings. Sign in with <strong>demo@atmrise.app</strong> under
        "Other ways to sign in". The demo member is never ranked, and its updates never change real
        meetings.
        {ready ? " Set a new password here any time." : ""}
      </p>
      <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input
          className="input"
          style={{ maxWidth: 280 }}
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          placeholder="New password (8+ characters)"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          aria-label="Demo password"
        />
        <button type="submit" className="btn" disabled={save.isPending || pw.length < 8}>
          {ready ? "Change password" : "Set up demo login"}
        </button>
      </span>
    </form>
  );
}

// ---------------------------------------------------------------- Activity log

export function ActivityPage() {
  return (
    <RequireLevel level="admin">
      <Activity />
    </RequireLevel>
  );
}

type Entry = NonNullable<ReturnType<typeof useActivity>["data"]>["entries"][number];
const dayKey = (d: string) =>
  new Date(d).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
const timeOf = (d: string) =>
  new Date(d).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });

function Activity() {
  const [before, setBefore] = useState<number | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const page = useActivity(before);
  useEffect(() => {
    if (!page.data) return;
    setEntries((prev) => {
      if (before === null) return page.data.entries;
      const seen = new Set(prev.map((e) => e.id));
      return [...prev, ...page.data.entries.filter((e) => !seen.has(e.id))];
    });
  }, [page.data, before]);
  const days = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of entries)
      map.set(dayKey(e.createdAt), [...(map.get(dayKey(e.createdAt)) ?? []), e]);
    return [...map.entries()];
  }, [entries]);
  return (
    <>
      <PageHead eyebrow="Admin" title="Activity log">
        Every change made in ATM Rise, newest first, including changes Claude made on Phani's
        request.
      </PageHead>
      {page.error ? (
        <ErrorBox error={page.error} />
      ) : entries.length === 0 && page.isLoading ? (
        <Loading height={360} />
      ) : entries.length === 0 ? (
        <p className="empty">Nothing has happened yet.</p>
      ) : (
        <section className="card">
          {days.map(([day, list]) => (
            <div key={day}>
              <h3 className="daytitle">{day}</h3>
              {list.map((e) => (
                <div key={e.id} className="logrow">
                  <span className="num muted">{timeOf(e.createdAt)}</span>
                  <span>
                    {e.summary}
                    <span
                      className={`who ${e.actorLabel.startsWith("Claude") ? "claude" : ""}`}
                      style={{ display: "block" }}
                    >
                      {e.actorLabel}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          ))}
          {page.data?.nextBefore && (
            <button
              type="button"
              className="btn ghost"
              style={{ alignSelf: "center" }}
              disabled={page.isFetching}
              onClick={() => setBefore(page.data!.nextBefore)}
            >
              Load older activity
            </button>
          )}
        </section>
      )}
    </>
  );
}
