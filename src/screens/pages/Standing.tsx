import { celebrate } from "@/components/fx/confetti";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, Calculator, Crown, Send, X } from "lucide-react";
import { useAdminControl, useLeaderboard, useMe } from "@/lib/club/api";
import { atLeast, fmtPoints } from "@/lib/club/labels";
import { ErrorBox, Loading, PageHead } from "../AppShell";

/** Members see only their own standing and the gap to #1. Staff see the full board. */
export function StandingPage() {
  const [period, setPeriod] = useState("current");
  const board = useLeaderboard(period);
  const me = useMe();
  const admin = atLeast(me.data?.user.accessLevel, "admin");
  const control = useAdminControl();
  const [confirming, setConfirming] = useState<{
    monthKey: string;
    label: string;
    memberIds: number[];
  } | null>(null);
  const d = board.data;
  const full = d?.scope === "full";
  const total = d?.myTotal ?? 0;
  const gap = d ? Math.max(0, Math.round((d.leaderTotal - total) * 100) / 100) : 0;
  const isFirst = total > 0 && d?.myRank === 1;
  const pct = d && d.leaderTotal > 0 ? Math.min(100, (total / d.leaderTotal) * 100) : 0;
  const ranked = (d?.rows ?? []).filter((r) => r.total > 0);
  const unranked = (d?.rows ?? []).length - ranked.length;

  return (
    <>
      <PageHead
        eyebrow="Radiant Toastmaster of the Month"
        title={full ? "Leaderboard" : "My standing"}
        actions={
          <select
            className="select"
            style={{ width: "auto", minWidth: 190 }}
            aria-label="Period"
            value={period === "current" ? (d?.period ?? "current") : period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            {(d?.months ?? []).map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
            {!d && <option value="current">This month</option>}
            <option value="term">Whole term</option>
          </select>
        }
      >
        {full
          ? "Points come from attendance, roles, best-performer awards, outside-club activity and level completions."
          : "Your points and how close you are to first place. Only you can see this."}
      </PageHead>
      {board.error && <ErrorBox error={board.error} />}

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
          {!d ? (
            <Loading height={360} />
          ) : (
            <>
              <div className="statcards">
                <article className="card stat blue tilt">
                  <span>Your points</span>
                  <span className="big">{fmtPoints(total)}</span>
                  <span>{d.periodLabel}</span>
                </article>
                <article className="card stat tilt" style={{ animationDelay: ".08s" }}>
                  <span>Your rank</span>
                  <span className="big" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {isFirst && <Crown size={30} color="#F5B301" />}
                    {total > 0 && d.myRank ? `#${d.myRank}` : "–"}
                  </span>
                  <span>
                    {d.rankedCount > 0
                      ? `of ${d.rankedCount} member${d.rankedCount === 1 ? "" : "s"} with points`
                      : "No one has points yet"}
                  </span>
                </article>
                <article className="card stat gold tilt" style={{ animationDelay: ".16s" }}>
                  <span>Behind #1</span>
                  <span className="big">{isFirst ? "0" : fmtPoints(gap)}</span>
                  <span>points</span>
                </article>
              </div>

              <section className="card">
                <div className="between">
                  <h2>Race to #1</h2>
                  {d.gapToNextRank !== null && total > 0 && (
                    <span className="pill gold">
                      {fmtPoints(d.gapToNextRank)} to move up a rank
                    </span>
                  )}
                </div>
                <div
                  className="race"
                  role="img"
                  aria-label={`You have ${fmtPoints(total)} of the leader's ${fmtPoints(d.leaderTotal)} points`}
                >
                  <div className="race-fill fill" style={{ width: `${pct}%` }} />
                  <div className="race-crown" aria-hidden="true">
                    <Crown size={14} />
                  </div>
                </div>
                <div className="race-legend">
                  <span>You · {fmtPoints(total)}</span>
                  <span>#1 · {fmtPoints(d.leaderTotal)}</span>
                </div>
                <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
                  {total === 0
                    ? `No points yet in ${d.periodLabel}. Attending a meeting is 1 point, and a speech or an evaluation is 5.`
                    : isFirst
                      ? "You're in first place. Keep showing up and taking roles to stay there."
                      : `${fmtPoints(gap)} points to reach #1. A speech or an evaluation is worth 5.`}
                </p>
                <div className="pills">
                  <Link to="/points" className="btn ghost small">
                    <Calculator size={14} /> How points work
                  </Link>
                  <Link to="/submit" className="btn small">
                    <Send size={14} /> Send an update
                  </Link>
                </div>
              </section>

              {full && (
                <section className="card">
                  <h2>Full board · {d.periodLabel}</h2>
                  {ranked.length === 0 ? (
                    <p className="empty">No points recorded for this period yet.</p>
                  ) : (
                    <ol className="board">
                      {ranked.map((r) => (
                        <li key={r.memberId} className={`boardrow ${r.isYou ? "you" : ""}`}>
                          <span className={`rank ${r.rank === 1 ? "first" : ""}`}>
                            {r.rank === 1 ? <Crown size={14} /> : r.rank}
                          </span>
                          <span>
                            {r.name}
                            {r.isYou && (
                              <span
                                className="pill gold"
                                style={{ marginLeft: 8, padding: "2px 8px", fontSize: 11 }}
                              >
                                You
                              </span>
                            )}
                          </span>
                          <span className="num">{fmtPoints(r.total)}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                  {unranked > 0 && (
                    <p className="muted small" style={{ margin: 0 }}>
                      {unranked} member{unranked === 1 ? " has" : "s have"} no points in this period
                      yet.
                    </p>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        <aside className="card" style={{ flex: "1 1 260px" }}>
          <h2>Past Radiant Toastmasters</h2>
          {!d ? (
            <Loading height={140} />
          ) : d.winners.length === 0 ? (
            <p className="empty">Winners appear here once a month ends.</p>
          ) : (
            <ul className="winners">
              {d.winners.map((w) => (
                <li key={w.monthKey}>
                  <span className="medal">
                    <Crown size={18} />
                  </span>
                  <span>
                    <strong>{w.names.join(" & ")}</strong>
                    <span className="muted small" style={{ display: "block" }}>
                      {w.label}
                      {w.total !== null ? ` · ${fmtPoints(w.total)} pts` : ""}
                      {full && !w.official ? " · by points, not confirmed" : ""}
                      {full && w.official ? " · confirmed" : ""}
                    </span>
                    {admin &&
                      (w.official ? (
                        <button
                          type="button"
                          className="link small"
                          disabled={control.isPending}
                          onClick={() => {
                            if (
                              window.confirm(
                                `Undo the confirmed winner for ${w.label}? It goes back to "by points".`,
                              )
                            )
                              control.mutate({ action: "rtom_clear", monthKey: w.monthKey });
                          }}
                        >
                          Undo confirmation
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="link small"
                          style={{ display: "inline-flex", gap: 4, alignItems: "center" }}
                          onClick={() =>
                            setConfirming({
                              monthKey: w.monthKey,
                              label: w.label,
                              memberIds: w.memberIds,
                            })
                          }
                        >
                          <BadgeCheck size={14} /> Confirm winner
                        </button>
                      ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
      {confirming && <ConfirmRtom {...confirming} onClose={() => setConfirming(null)} />}
    </>
  );
}

/** Admins lock in a finished month's winner, so later edits can't change it. */
function ConfirmRtom({
  monthKey,
  label,
  memberIds,
  onClose,
}: {
  monthKey: string;
  label: string;
  memberIds: number[];
  onClose: () => void;
}) {
  const month = useLeaderboard(monthKey);
  const save = useAdminControl();
  const [picked, setPicked] = useState<number[]>(memberIds);
  const rows = (month.data?.rows ?? []).slice(0, 12);
  const toggle = (id: number) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Confirm Radiant Toastmaster for ${label}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <span className="eyebrow">Radiant Toastmaster</span>
            <h2 className="h2">Confirm {label}</h2>
          </div>
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <p className="muted" style={{ margin: 0 }}>
          Pick the announced winner. Once confirmed, later edits to points won't change it. Pick two
          for a tie.
        </p>
        {month.error ? (
          <ErrorBox error={month.error} />
        ) : !month.data ? (
          <Loading height={200} />
        ) : (
          <div className="namelist">
            {rows.map((r) => (
              <label key={r.memberId} className="switchrow">
                <input
                  type="checkbox"
                  checked={picked.includes(r.memberId)}
                  onChange={() => toggle(r.memberId)}
                />
                <span style={{ flex: 1 }}>
                  #{r.rank} {r.name}
                </span>
                <span className="num muted">{fmtPoints(r.total)} pts</span>
              </label>
            ))}
          </div>
        )}
        <footer>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn"
            disabled={save.isPending || picked.length === 0}
            onClick={() =>
              save.mutate(
                { action: "rtom_confirm", monthKey, memberIds: picked },
                {
                  onSuccess: () => {
                    onClose();
                    celebrate({ count: 180 });
                  },
                },
              )
            }
          >
            {save.isPending ? "Saving…" : "Confirm winner"}
          </button>
        </footer>
      </div>
    </div>
  );
}
