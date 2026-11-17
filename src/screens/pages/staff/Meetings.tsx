import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  FilePlus2,
  Pencil,
  Star,
  Trash2,
  UserMinus,
} from "lucide-react";
import {
  useMe,
  useMeetingDetail,
  useMeetings,
  useMembers,
  useResolveMeeting,
} from "@/lib/club/api";
import { atLeast, fmtDate, monthName, roleLabel } from "@/lib/club/labels";
import { ErrorBox, Loading, PageHead, RequireLevel } from "../../AppShell";

const TYPE_LABEL: Record<string, string> = {
  regular: "Regular",
  open_house: "Open House",
  contest: "Contest",
  cafe: "Café",
  online: "Online",
  special: "Special",
};

export function MeetingsPage() {
  return (
    <RequireLevel level="viewer">
      <Meetings />
    </RequireLevel>
  );
}

function Meetings() {
  const me = useMe();
  const meetings = useMeetings();
  const navigate = useNavigate();
  const editor = atLeast(me.data?.user.accessLevel, "editor");
  const groups = useMemo(() => {
    const map = new Map<string, NonNullable<typeof meetings.data>>();
    for (const m of meetings.data ?? []) {
      const k = m.date ? m.date.slice(0, 7) : "undated";
      map.set(k, [...(map.get(k) ?? []), m]);
    }
    return [...map.entries()];
  }, [meetings.data]);
  return (
    <>
      <PageHead
        eyebrow="Club"
        title="Meetings"
        actions={
          editor && (
            <span className="pills">
              <Link to="/paste" className="btn ghost">
                <ClipboardPaste size={16} /> Paste Box
              </Link>
              <Link to="/paste" search={{ new: 1 }} className="btn">
                <FilePlus2 size={16} /> New meeting
              </Link>
            </span>
          )
        }
      >
        Every meeting with its roles, attendance and winners. Open one to see who did what.
      </PageHead>
      {meetings.error ? (
        <ErrorBox error={meetings.error} />
      ) : !meetings.data ? (
        <Loading height={420} />
      ) : meetings.data.length === 0 ? (
        <p className="empty">No meetings yet.</p>
      ) : (
        groups.map(([month, list]) => (
          <section key={month} className="card" style={{ padding: 0, overflow: "hidden" }}>
            <h2 style={{ padding: "18px 20px 0" }}>
              {month === "undated" ? "No date" : monthName(month)}
            </h2>
            <div className="tablewrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Meeting</th>
                    <th>Date</th>
                    <th>Theme</th>
                    <th style={{ textAlign: "right" }}>Roles</th>
                    <th style={{ textAlign: "right" }}>Present</th>
                    <th>Checks</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((m) => (
                    <tr
                      key={m.meetingNumber}
                      className="click"
                      onClick={() =>
                        navigate({
                          to: "/meetings/$meetingNumber",
                          params: { meetingNumber: String(m.meetingNumber) },
                        })
                      }
                    >
                      <td className="num">
                        <Link
                          to="/meetings/$meetingNumber"
                          params={{ meetingNumber: String(m.meetingNumber) }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          #{m.meetingNumber}
                        </Link>
                      </td>
                      <td>{fmtDate(m.date)}</td>
                      <td>
                        {m.theme ?? <span className="muted">No theme</span>}
                        {m.meetingType !== "regular" && (
                          <span className="pill grey" style={{ marginLeft: 8 }}>
                            {m.typeLabel || TYPE_LABEL[m.meetingType]}
                          </span>
                        )}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {m.roleCount}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {m.attendanceRecorded ? (
                          m.present
                        ) : (
                          <span className="muted" title="Imported without an attendance list">
                            –
                          </span>
                        )}
                      </td>
                      <td>
                        {m.conflicts > 0 ? (
                          <span className="pill gold">
                            <AlertTriangle size={13} /> {m.conflicts} to check
                          </span>
                        ) : (
                          <span className="pill green">
                            <Check size={13} /> OK
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </>
  );
}

export function MeetingDetailPage({ meetingNumber }: { meetingNumber: number }) {
  return (
    <RequireLevel level="viewer">
      <MeetingDetail meetingNumber={meetingNumber} />
    </RequireLevel>
  );
}

function MeetingDetail({ meetingNumber }: { meetingNumber: number }) {
  const me = useMe();
  const detail = useMeetingDetail(meetingNumber);
  const members = useMembers();
  const fix = useResolveMeeting();
  const editor = atLeast(me.data?.user.accessLevel, "editor");
  const [addId, setAddId] = useState("");
  if (detail.error) return <ErrorBox error={detail.error} />;
  if (!detail.data) return <Loading height={420} />;
  const d = detail.data;
  const m = d.meeting;
  const roles = d.roles.filter((r) => r.role !== "table_topic");
  const tt = d.roles.filter((r) => r.role === "table_topic");
  const conflicts = m.attendanceRecorded ? d.roles.filter((r) => !r.isGuest && !r.present) : [];
  const presentIds = new Set(d.attendance.map((a) => a.memberId));

  return (
    <>
      <div className="between" style={{ alignItems: "center" }}>
        <Link
          to="/meetings"
          className="link"
          style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          <ArrowLeft size={16} /> All meetings
        </Link>
        <span className="pills">
          {d.prevMeetingNumber && (
            <Link
              to="/meetings/$meetingNumber"
              params={{ meetingNumber: String(d.prevMeetingNumber) }}
              className="btn ghost small"
              aria-label="Previous meeting"
            >
              <ChevronLeft size={14} /> #{d.prevMeetingNumber}
            </Link>
          )}
          {d.nextMeetingNumber && (
            <Link
              to="/meetings/$meetingNumber"
              params={{ meetingNumber: String(d.nextMeetingNumber) }}
              className="btn ghost small"
              aria-label="Next meeting"
            >
              #{d.nextMeetingNumber} <ChevronRight size={14} />
            </Link>
          )}
        </span>
      </div>
      <PageHead
        eyebrow={`${fmtDate(m.date)}${m.startTime ? ` · ${m.startTime}` : ""}${m.venue ? ` · ${m.venue}` : ""}`}
        title={`Meeting #${m.meetingNumber}`}
        actions={
          editor && (
            <Link to="/paste" search={{ meeting: m.meetingNumber }} className="btn">
              <Pencil size={16} /> Edit meeting
            </Link>
          )
        }
      >
        {[m.theme, m.meetingType !== "regular" ? m.typeLabel || TYPE_LABEL[m.meetingType] : null]
          .filter(Boolean)
          .join(" · ") || "No theme recorded"}
      </PageHead>

      {!m.attendanceRecorded && (
        <div className="infobox">
          <AlertTriangle size={16} />
          <span>
            This meeting was imported from the old tracker without an attendance list, so every role
            counts.
          </span>
        </div>
      )}
      {conflicts.length > 0 && (
        <div className="warnbox">
          <AlertTriangle size={16} />
          <span>
            {conflicts.length} role holder{conflicts.length === 1 ? " isn't" : "s aren't"} marked
            present, so {conflicts.length === 1 ? "that role doesn't" : "those roles don't"} count
            yet.
            {editor
              ? " Use “Mark present” below, or remove the role if it was logged by mistake."
              : ""}
          </span>
        </div>
      )}

      <div className="row" style={{ alignItems: "flex-start" }}>
        <section className="card" style={{ flex: "2 1 460px" }}>
          <h2>Roles</h2>
          {roles.length === 0 ? (
            <p className="empty">No roles recorded.</p>
          ) : (
            <ul className="inlinelist">
              {roles.map((r) => (
                <li
                  key={r.id}
                  style={!r.present && m.attendanceRecorded ? { background: "#fff8e1" } : undefined}
                >
                  <span style={{ width: 150, flex: "none", fontWeight: 700, fontSize: 14 }}>
                    {r.roleLabel}
                    {r.slot && (r.role === "speaker" || r.role === "evaluator") ? ` ${r.slot}` : ""}
                  </span>
                  <span>
                    {r.isGuest ? (
                      <>
                        {r.name}{" "}
                        <span className="pill grey" style={{ padding: "2px 8px" }}>
                          Guest
                        </span>
                      </>
                    ) : (
                      <Link to="/members/$memberId" params={{ memberId: String(r.memberId) }}>
                        {r.name}
                      </Link>
                    )}
                    {r.role === "speaker" && (r.projectCode || r.speechTitle) && (
                      <span className="muted small" style={{ display: "block" }}>
                        {[r.projectCode, r.pathName, r.speechTitle ? `"${r.speechTitle}"` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                  </span>
                  {editor && !r.isGuest && !r.present && m.attendanceRecorded && (
                    <button
                      type="button"
                      className="btn small"
                      disabled={fix.isPending}
                      onClick={() =>
                        fix.mutate({
                          action: "mark_present",
                          meetingId: m.id,
                          memberId: r.memberId!,
                        })
                      }
                    >
                      <Check size={14} /> Mark present
                    </button>
                  )}
                  {editor && (
                    <button
                      type="button"
                      className="iconbtn"
                      aria-label={`Remove ${r.name}'s ${r.roleLabel} role`}
                      disabled={fix.isPending}
                      onClick={() => fix.mutate({ action: "remove_role", roleEntryId: r.id })}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <div style={{ flex: "1 1 300px", display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="card">
            <div className="between">
              <h2>Present</h2>
              <span className="pill grey">
                {m.attendanceRecorded ? d.attendance.length : "Not recorded"}
              </span>
            </div>
            {d.attendance.length === 0 ? (
              <p className="empty">
                {m.attendanceRecorded
                  ? "Nobody marked present yet."
                  : "No attendance list for this meeting."}
              </p>
            ) : (
              <div className="chips">
                {d.attendance.map((a) => (
                  <span key={a.memberId} className="chip">
                    <Link
                      to="/members/$memberId"
                      params={{ memberId: String(a.memberId) }}
                      style={{ color: "inherit", textDecoration: "none" }}
                    >
                      {a.name}
                    </Link>
                    {editor && (
                      <button
                        type="button"
                        aria-label={`Mark ${a.name} absent`}
                        disabled={fix.isPending}
                        onClick={() =>
                          fix.mutate({
                            action: "mark_absent",
                            meetingId: m.id,
                            memberId: a.memberId,
                          })
                        }
                      >
                        <UserMinus size={12} />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            {editor && (
              <span style={{ display: "flex", gap: 8 }}>
                <select
                  className="select"
                  aria-label="Mark someone present"
                  value={addId}
                  onChange={(e) => setAddId(e.target.value)}
                >
                  <option value="">Mark someone present…</option>
                  {(members.data ?? [])
                    .filter((x) => x.status === "active" && !presentIds.has(x.id))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.fullName}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="btn small"
                  disabled={!addId || fix.isPending}
                  onClick={() =>
                    fix.mutate(
                      { action: "mark_present", meetingId: m.id, memberId: Number(addId) },
                      { onSuccess: () => setAddId("") },
                    )
                  }
                >
                  Add
                </button>
              </span>
            )}
          </section>

          <section className="card">
            <h2>Table Topics</h2>
            {tt.length === 0 ? (
              <p className="empty">No table topics speakers recorded.</p>
            ) : (
              <div className="chips">
                {tt.map((r) => (
                  <span
                    key={r.id}
                    className="chip"
                    style={r.isGuest ? { background: "#eef2f7", color: "#33475b" } : undefined}
                  >
                    {r.name}
                    {editor && (
                      <button
                        type="button"
                        aria-label={`Remove ${r.name}`}
                        disabled={fix.isPending}
                        onClick={() => fix.mutate({ action: "remove_role", roleEntryId: r.id })}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2>Best performers</h2>
            {d.awards.length === 0 ? (
              <p className="empty">No winners recorded.</p>
            ) : (
              <ul className="winners">
                {d.awards.map((a) => (
                  <li key={a.id}>
                    <span className="medal">
                      <Star size={16} />
                    </span>
                    <span>
                      <strong>{a.name}</strong>
                      <span className="muted small" style={{ display: "block" }}>
                        {a.label}
                        {a.isGuest ? " · guest" : ""}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        Role counts: {roles.length} roles{tt.length ? `, ${tt.length} table topics` : ""}.{" "}
        {roleLabel.speaker}s: {roles.filter((r) => r.role === "speaker").length}.
      </p>
    </>
  );
}
