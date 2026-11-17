// Check-ins (VP-Ed team): members who haven't been to a meeting or taken a role in a while,
// with a ready-made friendly message to copy or send on WhatsApp.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ClipboardCopy, MessageCircle, Sparkles } from "lucide-react";
import { useCheckins } from "@/lib/club/api";
import type { CheckinsData } from "@/lib/club/planner.functions";
import { fmtDate } from "@/lib/club/labels";
import { copyText, whatsappLink } from "@/lib/club/share";
import { ErrorBox, Loading, PageHead, RequireLevel } from "../../AppShell";

const THRESHOLDS = [14, 21, 30, 45] as const;

function nudge(row: CheckinsData["rows"][number], next: CheckinsData["nextMeeting"]) {
  const when = next ? `on ${fmtDate(next.date)}` : "soon";
  if (row.isNew && row.daysAway === null)
    return `Hi ${row.displayName}! Welcome to Anurag Toastmasters 😊 Our next meeting is ${when}. Come along, and if you'd like to try a small role like Timer or Ah-Counter, just reply and I'll set it up!`;
  return `Hi ${row.displayName}! We've missed you at Anurag Toastmasters 😊 Our next meeting is ${when}. Would you like to take a role? Just reply and I'll set it up. Hope to see you there!`;
}

export function CheckinsPage() {
  return (
    <RequireLevel level="editor">
      <Checkins />
    </RequireLevel>
  );
}

function Checkins() {
  const [days, setDays] = useState<number>(21);
  const q = useCheckins(days);
  const d = q.data;
  return (
    <>
      <PageHead
        eyebrow="VP-Ed"
        title="Check-ins"
        actions={
          <div className="seg" role="group" aria-label="Away for at least">
            {THRESHOLDS.map((t) => (
              <button key={t} type="button" aria-pressed={days === t} onClick={() => setDays(t)}>
                {t}+ days
              </button>
            ))}
          </div>
        }
      >
        Active members who haven't been to a meeting or taken a role in a while. A quick, friendly
        message often brings them back.
      </PageHead>
      {q.error ? (
        <ErrorBox error={q.error} />
      ) : !d ? (
        <Loading height={360} />
      ) : (
        <>
          <div className="infobox">
            <Sparkles size={18} />
            <span>
              {d.nextMeeting
                ? `Messages mention the next planned meeting: ${fmtDate(d.nextMeeting.date)}${d.nextMeeting.meetingNumber ? ` (#${d.nextMeeting.meetingNumber})` : ""}.`
                : 'No upcoming meeting is planned, so messages say "soon". '}
              {!d.nextMeeting && (
                <Link to="/planner" className="link">
                  Plan one
                </Link>
              )}
            </span>
          </div>
          {d.rows.length === 0 ? (
            <p className="empty">
              Everyone has been active in the last {d.threshold} days. Lovely!
            </p>
          ) : (
            <section className="card" style={{ padding: 0, overflow: "hidden" }}>
              <h2 style={{ padding: "18px 20px 0" }}>
                {d.rows.length} member{d.rows.length === 1 ? "" : "s"} to check in with
              </h2>
              <div className="tablewrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Away</th>
                      <th>Last came</th>
                      <th>Last role</th>
                      <th>Message</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows.map((r) => {
                      const text = nudge(r, d.nextMeeting);
                      const wa = whatsappLink(r.phone, text);
                      return (
                        <tr key={r.memberId}>
                          <td>
                            <Link
                              to="/members/$memberId"
                              params={{ memberId: String(r.memberId) }}
                              className="link"
                            >
                              {r.name}
                            </Link>
                            {r.isNew && (
                              <span className="pill grey" style={{ marginLeft: 8 }}>
                                New
                              </span>
                            )}
                          </td>
                          <td className="num">
                            {r.daysAway === null ? (
                              <span className="pill gold">Never came</span>
                            ) : (
                              <span className={`pill ${r.daysAway >= 45 ? "red" : "gold"}`}>
                                {r.daysAway} days
                              </span>
                            )}
                          </td>
                          <td>
                            {r.lastAttended ? (
                              fmtDate(r.lastAttended)
                            ) : (
                              <span className="muted">–</span>
                            )}
                          </td>
                          <td>
                            {r.lastRole ? fmtDate(r.lastRole) : <span className="muted">–</span>}
                          </td>
                          <td>
                            <span className="pills" style={{ flexWrap: "nowrap" }}>
                              <button
                                type="button"
                                className="btn ghost"
                                title={text}
                                onClick={() =>
                                  copyText(text, `Message for ${r.displayName} copied`)
                                }
                              >
                                <ClipboardCopy size={15} /> Copy
                              </button>
                              {wa ? (
                                <a className="btn" href={wa} target="_blank" rel="noreferrer">
                                  <MessageCircle size={15} /> WhatsApp
                                </a>
                              ) : (
                                <span
                                  className="muted small"
                                  title="Add a phone number on their member page"
                                >
                                  No phone
                                </span>
                              )}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
