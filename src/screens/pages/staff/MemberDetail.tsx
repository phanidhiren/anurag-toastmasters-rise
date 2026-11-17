import { celebrate } from "@/components/fx/confetti";
import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  Pencil,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  UserX,
} from "lucide-react";
import { useMe, useMemberDetail, useSaveMember } from "@/lib/club/api";
import { OUTSIDE_TYPES, type MemberStatus, type OutsideActivityType } from "@/lib/club/types";
import {
  PATHWAYS,
  accessLabel,
  atLeast,
  fmtDate,
  memberStatusLabel,
  outsideLabel,
  todayIst,
} from "@/lib/club/labels";
import { ErrorBox, Loading, RequireLevel } from "../../AppShell";
import { JourneyView } from "../Journey";
import { MemberForm } from "./MemberForm";

export function MemberDetailPage({ memberId }: { memberId: number }) {
  return (
    <RequireLevel level="viewer">
      <MemberDetail memberId={memberId} />
    </RequireLevel>
  );
}

type Detail = NonNullable<ReturnType<typeof useMemberDetail>["data"]>;

function MemberDetail({ memberId }: { memberId: number }) {
  const me = useMe();
  const detail = useMemberDetail(memberId);
  const [editing, setEditing] = useState(false);
  const level = me.data?.user.accessLevel;
  const admin = atLeast(level, "admin");
  const editor = atLeast(level, "editor");
  if (detail.error) return <ErrorBox error={detail.error} />;
  if (!detail.data) return <Loading height={420} />;
  const d = detail.data;
  const m = d.profile.member;

  return (
    <>
      <div className="between" style={{ alignItems: "center" }}>
        <Link
          to="/members"
          className="link"
          style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          <ArrowLeft size={16} /> All members
        </Link>
        {admin && (
          <button type="button" className="btn ghost small" onClick={() => setEditing(true)}>
            <Pencil size={14} /> Edit details
          </button>
        )}
      </div>

      {m.status !== "active" && (
        <div className="warnbox" role="status">
          <PauseCircle size={18} />
          <span>
            <strong>{memberStatusLabel[m.status]}.</strong>{" "}
            {m.status === "not_renewed"
              ? "Their sign-in is paused and they're off the leaderboard. All their records are kept and come back when you mark them renewed."
              : "They've left the club. Their records are kept for history and reports."}
          </span>
        </div>
      )}

      <JourneyView
        p={d.profile}
        editGoals={editor}
        eyebrow="Member"
        extraTabs={[
          {
            label: "Details & membership",
            render: () => <DetailsTab d={d} admin={admin} editor={editor} />,
          },
        ]}
      />

      {editing && (
        <MemberForm
          memberId={m.id}
          initial={{
            fullName: m.fullName,
            displayName: m.displayName,
            aliases: d.aliases,
            yearOfStudy: m.yearOfStudy,
            branch: m.branch,
            rollNumber: m.rollNumber,
            pathway: m.pathway,
            currentLevel: m.currentLevel,
            mentor: m.mentor,
            email: m.email,
            phone: m.phone,
            speakingOptOut: m.speakingOptOut,
            optOutNote: m.optOutNote,
            notes: d.notes,
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

function DetailsTab({ d, admin, editor }: { d: Detail; admin: boolean; editor: boolean }) {
  const m = d.profile.member;
  return (
    <>
      {d.conflicts.length > 0 && (
        <div className="warnbox">
          <AlertTriangle size={18} />
          <span>
            {d.conflicts.map((c) => (
              <span key={c.meetingNumber + c.message} style={{ display: "block" }}>
                <Link
                  to="/meetings/$meetingNumber"
                  params={{ meetingNumber: String(c.meetingNumber) }}
                >
                  #{c.meetingNumber}
                </Link>{" "}
                {c.message}
              </span>
            ))}
          </span>
        </div>
      )}
      <div className="row" style={{ alignItems: "flex-start" }}>
        <section className="card">
          <h2>Details</h2>
          <dl className="kv">
            <dt>Full name</dt>
            <dd>{m.fullName}</dd>
            <dt>Short name</dt>
            <dd>{m.displayName}</dd>
            {d.aliases.length > 0 && (
              <>
                <dt>Other spellings</dt>
                <dd>{d.aliases.join(", ")}</dd>
              </>
            )}
            <dt>Year · branch</dt>
            <dd>{[m.yearOfStudy, m.branch].filter(Boolean).join(" · ") || "—"}</dd>
            <dt>Roll number</dt>
            <dd>{m.rollNumber ?? "—"}</dd>
            <dt>Pathway</dt>
            <dd>{m.pathway ? `${m.pathway}, working on Level ${m.currentLevel}` : "—"}</dd>
            <dt>Mentor</dt>
            <dd>{m.mentor ?? "—"}</dd>
            <dt>Email</dt>
            <dd>{m.email ?? "—"}</dd>
            <dt>Phone</dt>
            <dd>{m.phone ?? "—"}</dd>
            <dt>Sign-in</dt>
            <dd>
              {d.linkedAccount
                ? `${d.linkedAccount.email} (${accessLabel[d.linkedAccount.accessLevel]})`
                : "Hasn't signed in yet"}
            </dd>
            {d.interestNote && (
              <>
                <dt>Their note</dt>
                <dd>{d.interestNote}</dd>
              </>
            )}
            {d.notes && (
              <>
                <dt>VP-Ed notes</dt>
                <dd style={{ whiteSpace: "pre-wrap" }}>{d.notes}</dd>
              </>
            )}
          </dl>
        </section>
        <Membership d={d} admin={admin} />
      </div>
      {editor && (
        <div className="row" style={{ alignItems: "flex-start" }}>
          <LevelsEditor d={d} />
          <OutsideEditor d={d} />
        </div>
      )}
    </>
  );
}

function Membership({ d, admin }: { d: Detail; admin: boolean }) {
  const save = useSaveMember();
  const [note, setNote] = useState("");
  const m = d.profile.member;
  const set = (status: MemberStatus) =>
    save.mutate(
      { action: "set_status", memberIds: [m.id], status, note: note.trim() || null },
      { onSuccess: () => setNote("") },
    );
  return (
    <section className="card">
      <div className="between" style={{ alignItems: "center" }}>
        <h2>Membership</h2>
        <span className={`pill statuspill ${m.status}`}>{memberStatusLabel[m.status]}</span>
      </div>
      {admin && !d.isDemo && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <input
            className="input"
            placeholder="Note (optional), e.g. Renewed for Apr–Sep"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            aria-label="Note"
          />
          <div className="pills">
            {m.status !== "active" && (
              <button
                type="button"
                className="btn small"
                disabled={save.isPending}
                onClick={() => set("active")}
              >
                <PlayCircle size={15} /> Mark renewed
              </button>
            )}
            {m.status !== "not_renewed" && (
              <button
                type="button"
                className="btn small ghost"
                disabled={save.isPending}
                onClick={() => set("not_renewed")}
              >
                <PauseCircle size={15} /> Not renewed
              </button>
            )}
            {m.status !== "inactive" && (
              <button
                type="button"
                className="btn small ghost"
                disabled={save.isPending}
                onClick={() => set("inactive")}
              >
                <UserX size={15} /> Left the club
              </button>
            )}
          </div>
          {d.linkedAccount && d.linkedAccount.accessLevel !== "member" && m.status === "active" && (
            <span className="muted small">
              They have {accessLabel[d.linkedAccount.accessLevel]} access. Pausing their membership
              doesn't remove that; change it on the Access page if needed.
            </span>
          )}
        </div>
      )}
      <h3 className="h2" style={{ fontSize: 16 }}>
        History
      </h3>
      {d.history.length === 0 ? (
        <p className="empty">No changes recorded yet. Pauses and renewals will show up here.</p>
      ) : (
        <ul className="events">
          {d.history.map((h) => (
            <li key={h.id} className={h.status}>
              <strong>
                {h.previousStatus
                  ? `${memberStatusLabel[h.previousStatus]} → ${memberStatusLabel[h.status]}`
                  : memberStatusLabel[h.status]}
              </strong>
              <span className="muted" style={{ display: "block" }}>
                {fmtDate(h.at)}
                {h.by ? ` · by ${h.by}` : ""}
                {h.note ? ` · ${h.note}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LevelsEditor({ d }: { d: Detail }) {
  const save = useSaveMember();
  const m = d.profile.member;
  const [level, setLevel] = useState(String(m.currentLevel));
  const [path, setPath] = useState(m.pathway ?? "");
  const [date, setDate] = useState(todayIst());
  const add = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        action: "add_level",
        memberId: m.id,
        level: Number(level),
        pathName: path || null,
        completedOn: date,
      },
      { onSuccess: () => celebrate() },
    );
  };
  return (
    <section className="card">
      <h2>Levels completed</h2>
      {d.profile.levels.length === 0 ? (
        <p className="empty">None yet.</p>
      ) : (
        <ul className="inlinelist">
          {d.profile.levels.map((l) => (
            <li key={l.id}>
              <span className="code gold">L{l.level}</span>
              <span>
                {l.pathName ?? "Pathways"} · {fmtDate(l.completedOn)}
              </span>
              <button
                type="button"
                className="iconbtn"
                aria-label={`Remove Level ${l.level}`}
                disabled={save.isPending}
                onClick={() => save.mutate({ action: "remove_level", levelId: l.id })}
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={add}
        className="grid2"
        style={{ gridTemplateColumns: "90px 1fr 150px auto", alignItems: "end" }}
      >
        <label className="field">
          Level
          <select className="select" value={level} onChange={(e) => setLevel(e.target.value)}>
            {[1, 2, 3, 4, 5].map((l) => (
              <option key={l} value={String(l)}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Pathway
          <select className="select" value={path} onChange={(e) => setPath(e.target.value)}>
            <option value="">Not sure</option>
            {[...new Set([...PATHWAYS, ...(path ? [path] : [])])].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Completed
          <input
            className="input"
            type="date"
            value={date}
            max={todayIst()}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <button type="submit" className="btn" disabled={save.isPending}>
          <Plus size={16} /> Add
        </button>
      </form>
    </section>
  );
}

function OutsideEditor({ d }: { d: Detail }) {
  const save = useSaveMember();
  const m = d.profile.member;
  const [type, setType] = useState<OutsideActivityType>("attended_other_club");
  const [club, setClub] = useState("");
  const [date, setDate] = useState(todayIst());
  const [offline, setOffline] = useState(true);
  const add = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        action: "add_outside",
        memberId: m.id,
        activityType: type,
        activityDate: date,
        clubName: club.trim() || null,
        description: null,
        isOffline: offline,
      },
      { onSuccess: () => setClub("") },
    );
  };
  return (
    <section className="card">
      <h2>Outside the club</h2>
      {d.profile.outside.length === 0 ? (
        <p className="empty">Nothing recorded at other clubs yet.</p>
      ) : (
        <ul className="inlinelist">
          {d.profile.outside.map((o) => (
            <li key={o.id}>
              <span>
                <strong>{o.label}</strong>
                {o.clubName ? ` at ${o.clubName}` : ""} · {fmtDate(o.date)}
                {o.isOffline ? "" : " · online"}
              </span>
              <button
                type="button"
                className="iconbtn"
                aria-label={`Remove ${o.label}`}
                disabled={save.isPending}
                onClick={() => save.mutate({ action: "remove_outside", activityId: o.id })}
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="grid2">
        <label className="field">
          What
          <select
            className="select"
            value={type}
            onChange={(e) => setType(e.target.value as OutsideActivityType)}
          >
            {OUTSIDE_TYPES.map((t) => (
              <option key={t} value={t}>
                {outsideLabel[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Club
          <input className="input" value={club} onChange={(e) => setClub(e.target.value)} />
        </label>
        <label className="field">
          Date
          <input
            className="input"
            type="date"
            value={date}
            max={todayIst()}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label
          className="switchrow"
          style={{ alignSelf: "end", minHeight: 44, alignItems: "center" }}
        >
          <input type="checkbox" checked={offline} onChange={(e) => setOffline(e.target.checked)} />{" "}
          In person
        </label>
        <button type="submit" className="btn wide" disabled={save.isPending}>
          <Plus size={16} /> Add activity
        </button>
      </form>
    </section>
  );
}
