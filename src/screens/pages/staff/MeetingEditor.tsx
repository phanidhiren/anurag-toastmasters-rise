import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, Plus, Save, Trash2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { useSaveMeeting } from "@/lib/club/api";
import { PATHWAYS, awardLabel, roleLabel } from "@/lib/club/labels";
import type { MeetingDraft, NameMatch } from "@/lib/club/parser";
import {
  MEETING_ROLES,
  type AwardType,
  type MeetingRole,
  type MeetingType,
  type MemberStatus,
} from "@/lib/club/types";

export interface EditorMember {
  id: number;
  fullName: string;
  status: MemberStatus;
}

interface Person {
  memberId: number | null;
  guestName: string | null;
  /** Shown as a flag until someone picks: "unsure" spelling matches and unknown names. */
  needsChoice: boolean;
  candidates: number[];
  raw: string | null;
}
interface RoleRow {
  key: string;
  role: MeetingRole;
  slot: number | null;
  person: Person;
  projectCode: string | null;
  pathName: string | null;
  speechTitle: string | null;
}

const ROLE_OPTIONS = MEETING_ROLES.filter((r) => r !== "table_topic");
const AWARDS: AwardType[] = [
  "best_speaker",
  "best_evaluator",
  "best_table_topics",
  "best_short_term_role",
  "best_long_term_role",
  "best_active_listener",
  "best_other",
];
const TYPES: { key: MeetingType; label: string }[] = [
  { key: "regular", label: "Regular" },
  { key: "open_house", label: "Open House" },
  { key: "contest", label: "Contest" },
  { key: "cafe", label: "Café" },
  { key: "online", label: "Online" },
  { key: "special", label: "Special" },
];
let keySeq = 0;
const newKey = () => `k${Date.now()}-${keySeq++}`;
const blankPerson = (): Person => ({
  memberId: null,
  guestName: null,
  needsChoice: true,
  candidates: [],
  raw: null,
});

function fromMatch(m: NameMatch): Person {
  if (m.status === "matched")
    return {
      memberId: m.memberId,
      guestName: null,
      needsChoice: false,
      candidates: m.candidates,
      raw: m.raw,
    };
  if (m.status === "guest")
    return { memberId: null, guestName: m.cleaned, needsChoice: false, candidates: [], raw: m.raw };
  // unsure / unmatched: someone has to confirm.
  return {
    memberId: m.status === "unsure" ? m.memberId : null,
    guestName: null,
    needsChoice: true,
    candidates: m.candidates,
    raw: m.raw,
  };
}

function PersonPicker({
  person,
  members,
  onChange,
  label,
}: {
  person: Person;
  members: EditorMember[];
  onChange: (p: Person) => void;
  label: string;
}) {
  const value = person.memberId
    ? `m${person.memberId}`
    : person.guestName !== null && !person.needsChoice
      ? "guest"
      : "";
  const active = members.filter((m) => m.status === "active");
  const others = members.filter((m) => m.status !== "active");
  const suggested = person.candidates
    .map((id) => members.find((m) => m.id === id))
    .filter((m): m is EditorMember => !!m);
  return (
    <span style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
      <select
        className="select"
        aria-label={label}
        value={value}
        style={person.needsChoice ? { borderColor: "#f5b301", background: "#fffaf0" } : undefined}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "guest")
            onChange({
              ...person,
              memberId: null,
              guestName: person.guestName ?? person.raw ?? "",
              needsChoice: false,
            });
          else if (v.startsWith("m"))
            onChange({
              ...person,
              memberId: Number(v.slice(1)),
              guestName: null,
              needsChoice: false,
            });
          else onChange({ ...person, memberId: null, guestName: null, needsChoice: true });
        }}
      >
        <option value="">{person.raw ? `Who is "${person.raw}"?` : "Choose…"}</option>
        {suggested.length > 0 && (
          <optgroup label="Closest matches">
            {suggested.map((m) => (
              <option key={`s${m.id}`} value={`m${m.id}`}>
                {m.fullName}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="Members">
          {active.map((m) => (
            <option key={m.id} value={`m${m.id}`}>
              {m.fullName}
            </option>
          ))}
        </optgroup>
        {others.length > 0 && (
          <optgroup label="Not renewed / left">
            {others.map((m) => (
              <option key={m.id} value={`m${m.id}`}>
                {m.fullName}
              </option>
            ))}
          </optgroup>
        )}
        <option value="guest">Guest from outside the club</option>
      </select>
      {value === "guest" && (
        <input
          className="input"
          aria-label="Guest name"
          placeholder="Guest name"
          value={person.guestName ?? ""}
          onChange={(e) => onChange({ ...person, guestName: e.target.value })}
          style={{ maxWidth: 170 }}
        />
      )}
      {person.needsChoice && person.memberId && (
        <button
          type="button"
          className="btn small"
          style={{ background: "var(--atm-grad-gold)", color: "#3d2c00", flexShrink: 0 }}
          onClick={() => onChange({ ...person, needsChoice: false })}
          title="Yes, this is the right member"
        >
          Confirm
        </button>
      )}
    </span>
  );
}

export interface EditorProps {
  draft: MeetingDraft;
  members: EditorMember[];
  existingMeetingNumbers: number[];
  /** paste: only sections found in the message replace what's saved. edit/new: the whole meeting is saved. */
  mode: "paste" | "edit" | "new";
  onDiscard?: () => void;
  /** Runs after a successful save, before going to the meeting page. */
  onSaved?: () => void;
}

export function MeetingEditor({
  draft,
  members,
  existingMeetingNumbers,
  mode,
  onDiscard,
  onSaved,
}: EditorProps) {
  const save = useSaveMeeting();
  const navigate = useNavigate();
  const [meta, setMeta] = useState({
    meetingNumber: draft.meetingNumber ? String(draft.meetingNumber) : "",
    date: draft.date ?? "",
    startTime: draft.startTime ?? "",
    theme: draft.theme ?? "",
    venue: draft.venue ?? "",
    meetingType: draft.meetingType,
    typeLabel: draft.typeLabel ?? "",
  });
  const [roles, setRoles] = useState<RoleRow[] | null>(() =>
    draft.roles
      ? draft.roles.map((r) => ({
          key: r.key,
          role: r.role,
          slot: r.slot,
          person: fromMatch(r.name),
          projectCode: r.projectCode,
          pathName: r.pathName,
          speechTitle: r.speechTitle,
        }))
      : null,
  );
  const [attendance, setAttendance] = useState<{ key: string; person: Person }[] | null>(() =>
    draft.attendance
      ? draft.attendance.map((a) => ({ key: a.key, person: fromMatch(a.name) }))
      : null,
  );
  const [tableTopics, setTableTopics] = useState<{ key: string; person: Person }[] | null>(() =>
    draft.tableTopics
      ? draft.tableTopics.map((t) => ({ key: t.key, person: fromMatch(t.name) }))
      : null,
  );
  const [awards, setAwards] = useState<{ key: string; award: AwardType; person: Person }[] | null>(
    () =>
      draft.awards
        ? draft.awards.map((a) => ({ key: a.key, award: a.award, person: fromMatch(a.name) }))
        : draft.noAwards
          ? []
          : null,
  );
  const nameOf = useMemo(() => new Map(members.map((m) => [m.id, m.fullName])), [members]);
  const number = Number(meta.meetingNumber);
  const exists = Number.isInteger(number) && existingMeetingNumbers.includes(number);

  const people = [
    ...(roles ?? []).map((r) => r.person),
    ...(attendance ?? []).map((a) => a.person),
    ...(tableTopics ?? []).map((t) => t.person),
    ...(awards ?? []).map((a) => a.person),
  ];
  const unresolved = people.filter(
    (p) => p.needsChoice || (!p.memberId && !(p.guestName ?? "").trim()),
  ).length;
  const presentIds = new Set(
    (attendance ?? []).map((a) => a.person.memberId).filter((x): x is number => x !== null),
  );
  const holders = [
    ...new Set((roles ?? []).map((r) => r.person.memberId).filter((x): x is number => x !== null)),
  ];
  const missingFromAttendance = attendance ? holders.filter((id) => !presentIds.has(id)) : [];
  const canSave = Number.isInteger(number) && number > 0 && unresolved === 0 && !save.isPending;

  const personPayload = (p: Person) => ({
    memberId: p.memberId,
    guestName: p.memberId ? null : (p.guestName ?? "").trim() || null,
  });
  const send = () => {
    // paste: a section that wasn't in the message is left out, so what's saved stays. edit/new: everything is saved.
    const full = mode !== "paste";
    save.mutate(
      {
        meetingNumber: number,
        date: meta.date || null,
        startTime: meta.startTime.trim() || null,
        theme: meta.theme.trim() || null,
        venue: meta.venue.trim() || null,
        meetingType: meta.meetingType,
        typeLabel: meta.typeLabel.trim() || null,
        roles: roles
          ? roles.map((r) => ({
              ...personPayload(r.person),
              role: r.role,
              slot: r.role === "speaker" || r.role === "evaluator" ? r.slot : null,
              projectCode:
                r.role === "speaker"
                  ? r.projectCode?.trim().toUpperCase().replace(/\s+/g, "") || null
                  : null,
              pathName: r.role === "speaker" ? r.pathName || null : null,
              speechTitle: r.role === "speaker" ? r.speechTitle?.trim() || null : null,
            }))
          : full
            ? []
            : undefined,
        attendance: attendance
          ? attendance.map((a) => a.person.memberId).filter((x): x is number => x !== null)
          : full
            ? []
            : undefined,
        tableTopics: tableTopics
          ? tableTopics.map((t) => personPayload(t.person))
          : full
            ? []
            : undefined,
        awards: awards
          ? awards.map((a) => ({ ...personPayload(a.person), award: a.award }))
          : full
            ? []
            : undefined,
      },
      {
        onSuccess: (r) => {
          onSaved?.();
          void navigate({
            to: "/meetings/$meetingNumber",
            params: { meetingNumber: String(r.meetingNumber) },
          });
        },
      },
    );
  };

  const sectionHead = (
    title: string,
    present: boolean,
    start: () => void,
    skip: () => void,
    count?: number,
  ) => (
    <h3>
      {title}
      {present && count !== undefined && <span className="pill grey">{count}</span>}
      {!present ? (
        <>
          <span className="notsaved">Not in this message, so what's saved stays as it is.</span>
          <button type="button" className="btn ghost small" onClick={start}>
            Edit anyway
          </button>
        </>
      ) : (
        mode === "paste" && (
          <button
            type="button"
            className="btn ghost small"
            onClick={skip}
            title="Keep what's saved for this section"
          >
            Don't change
          </button>
        )
      )}
    </h3>
  );

  return (
    <section className="card editor">
      <div className="between" style={{ alignItems: "center" }}>
        <h2>{meta.meetingNumber ? `Meeting #${meta.meetingNumber}` : "New meeting"}</h2>
        {onDiscard && (
          <button type="button" className="btn ghost small" onClick={onDiscard}>
            <X size={14} /> Discard
          </button>
        )}
      </div>
      {mode === "paste" && exists && (
        <div className="infobox">
          <AlertTriangle size={16} />
          <span>
            Meeting #{number} is already saved. Only the sections below that came from your message
            will replace what's there.
          </span>
        </div>
      )}
      {draft.warnings.length > 0 && (
        <div className="warnbox">
          <AlertTriangle size={16} />
          <span>{draft.warnings.join(" ")}</span>
        </div>
      )}

      <div className="grid2">
        <label className="field">
          Meeting number
          <input
            className="input"
            inputMode="numeric"
            value={meta.meetingNumber}
            disabled={mode === "edit"}
            onChange={(e) => setMeta({ ...meta, meetingNumber: e.target.value.replace(/\D/g, "") })}
          />
        </label>
        <label className="field">
          Date
          <input
            className="input"
            type="date"
            value={meta.date}
            onChange={(e) => setMeta({ ...meta, date: e.target.value })}
          />
        </label>
        <label className="field">
          Time
          <input
            className="input"
            value={meta.startTime}
            onChange={(e) => setMeta({ ...meta, startTime: e.target.value })}
            placeholder="e.g. 4:00 PM"
          />
        </label>
        <label className="field">
          Type
          <select
            className="select"
            value={meta.meetingType}
            onChange={(e) => setMeta({ ...meta, meetingType: e.target.value as MeetingType })}
          >
            {TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field wide">
          Theme
          <input
            className="input"
            value={meta.theme}
            onChange={(e) => setMeta({ ...meta, theme: e.target.value })}
          />
        </label>
        <label className="field wide">
          Venue
          <input
            className="input"
            value={meta.venue}
            onChange={(e) => setMeta({ ...meta, venue: e.target.value })}
          />
        </label>
      </div>

      <section>
        {sectionHead(
          "Roles",
          roles !== null,
          () => setRoles([]),
          () => setRoles(null),
          roles?.length,
        )}
        {roles && (
          <>
            {roles.map((r, i) => {
              const speech = r.role === "speaker";
              const update = (patch: Partial<RoleRow>) =>
                setRoles(roles.map((x, j) => (j === i ? { ...x, ...patch } : x)));
              return (
                <div key={r.key} className={`erow ${speech ? "speech" : ""}`}>
                  <span style={{ display: "flex", gap: 6 }}>
                    <select
                      className="select"
                      aria-label="Role"
                      value={r.role}
                      onChange={(e) => update({ role: e.target.value as MeetingRole })}
                    >
                      {ROLE_OPTIONS.map((x) => (
                        <option key={x} value={x}>
                          {roleLabel[x]}
                        </option>
                      ))}
                    </select>
                    {(r.role === "speaker" || r.role === "evaluator") && (
                      <select
                        className="select"
                        aria-label="Slot"
                        style={{ width: 70 }}
                        value={r.slot ?? ""}
                        onChange={(e) =>
                          update({ slot: e.target.value ? Number(e.target.value) : null })
                        }
                      >
                        <option value="">#</option>
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    )}
                  </span>
                  <PersonPicker
                    person={r.person}
                    members={members}
                    label={`${roleLabel[r.role]} holder`}
                    onChange={(p) => update({ person: p })}
                  />
                  {speech && (
                    <>
                      <input
                        className="input"
                        aria-label="Project"
                        placeholder="L1P2"
                        value={r.projectCode ?? ""}
                        onChange={(e) => update({ projectCode: e.target.value })}
                      />
                      <span style={{ display: "flex", gap: 6, minWidth: 0 }}>
                        <select
                          className="select"
                          aria-label="Pathway"
                          value={r.pathName ?? ""}
                          onChange={(e) => update({ pathName: e.target.value || null })}
                        >
                          <option value="">Pathway</option>
                          {[...new Set([...PATHWAYS, ...(r.pathName ? [r.pathName] : [])])].map(
                            (p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ),
                          )}
                        </select>
                      </span>
                    </>
                  )}
                  <button
                    type="button"
                    className="iconbtn"
                    aria-label="Remove role"
                    onClick={() => setRoles(roles.filter((_, j) => j !== i))}
                  >
                    <Trash2 size={16} />
                  </button>
                  {speech && (
                    <input
                      className="input"
                      style={{ gridColumn: "2 / -1" }}
                      aria-label="Speech title"
                      placeholder="Speech title"
                      value={r.speechTitle ?? ""}
                      onChange={(e) => update({ speechTitle: e.target.value })}
                    />
                  )}
                </div>
              );
            })}
            <button
              type="button"
              className="btn ghost small"
              style={{ alignSelf: "flex-start" }}
              onClick={() =>
                setRoles([
                  ...roles,
                  {
                    key: newKey(),
                    role: "timer",
                    slot: null,
                    person: blankPerson(),
                    projectCode: null,
                    pathName: null,
                    speechTitle: null,
                  },
                ])
              }
            >
              <Plus size={14} /> Add role
            </button>
          </>
        )}
      </section>

      <section>
        {sectionHead(
          "Attendance",
          attendance !== null,
          () => setAttendance([]),
          () => setAttendance(null),
          attendance?.length,
        )}
        {attendance && (
          <>
            <div className="chips">
              {attendance.map((a, i) =>
                a.person.memberId && !a.person.needsChoice ? (
                  <span key={a.key} className="chip">
                    {nameOf.get(a.person.memberId) ?? "Member"}
                    <button
                      type="button"
                      aria-label={`Remove ${nameOf.get(a.person.memberId)}`}
                      onClick={() => setAttendance(attendance.filter((_, j) => j !== i))}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ) : (
                  <span
                    key={a.key}
                    className="erow"
                    style={{ gridTemplateColumns: "1fr auto", width: "100%" }}
                  >
                    <PersonPicker
                      person={a.person}
                      members={members}
                      label="Attendee"
                      onChange={(p) =>
                        setAttendance(
                          p.guestName !== null && !p.memberId
                            ? attendance.filter((_, j) => j !== i)
                            : attendance.map((x, j) => (j === i ? { ...x, person: p } : x)),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="iconbtn"
                      aria-label="Remove"
                      onClick={() => setAttendance(attendance.filter((_, j) => j !== i))}
                    >
                      <Trash2 size={16} />
                    </button>
                  </span>
                ),
              )}
            </div>
            <div className="pills">
              <select
                className="select"
                style={{ width: "auto", minWidth: 220 }}
                aria-label="Add someone who attended"
                value=""
                onChange={(e) => {
                  const id = Number(e.target.value);
                  if (id && !presentIds.has(id))
                    setAttendance([
                      ...attendance,
                      {
                        key: newKey(),
                        person: {
                          memberId: id,
                          guestName: null,
                          needsChoice: false,
                          candidates: [],
                          raw: null,
                        },
                      },
                    ]);
                }}
              >
                <option value="">+ Add someone who attended</option>
                {members
                  .filter((m) => !presentIds.has(m.id) && m.status === "active")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                    </option>
                  ))}
              </select>
              {missingFromAttendance.length > 0 && (
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() =>
                    setAttendance([
                      ...attendance,
                      ...missingFromAttendance.map((id) => ({
                        key: newKey(),
                        person: {
                          memberId: id,
                          guestName: null,
                          needsChoice: false,
                          candidates: [],
                          raw: null,
                        },
                      })),
                    ])
                  }
                >
                  <UserPlus size={14} /> Add all role holders ({missingFromAttendance.length})
                </button>
              )}
            </div>
            {missingFromAttendance.length > 0 && (
              <span className="muted small">
                {missingFromAttendance.length} role holder
                {missingFromAttendance.length === 1 ? " isn't" : "s aren't"} marked present, so
                their role won't count.
              </span>
            )}
          </>
        )}
      </section>

      <section>
        {sectionHead(
          "Table Topics speakers",
          tableTopics !== null,
          () => setTableTopics([]),
          () => setTableTopics(null),
          tableTopics?.length,
        )}
        {tableTopics && (
          <>
            {tableTopics.map((t, i) => (
              <div key={t.key} className="erow" style={{ gridTemplateColumns: "1fr auto" }}>
                <PersonPicker
                  person={t.person}
                  members={members}
                  label="Table topics speaker"
                  onChange={(p) =>
                    setTableTopics(tableTopics.map((x, j) => (j === i ? { ...x, person: p } : x)))
                  }
                />
                <button
                  type="button"
                  className="iconbtn"
                  aria-label="Remove speaker"
                  onClick={() => setTableTopics(tableTopics.filter((_, j) => j !== i))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn ghost small"
              style={{ alignSelf: "flex-start" }}
              onClick={() =>
                setTableTopics([...tableTopics, { key: newKey(), person: blankPerson() }])
              }
            >
              <Plus size={14} /> Add speaker
            </button>
          </>
        )}
      </section>

      <section>
        {sectionHead(
          "Best performers",
          awards !== null,
          () => setAwards([]),
          () => setAwards(null),
          awards?.length,
        )}
        {awards && (
          <>
            {awards.map((a, i) => (
              <div key={a.key} className="erow">
                <select
                  className="select"
                  aria-label="Award"
                  value={a.award}
                  onChange={(e) =>
                    setAwards(
                      awards.map((x, j) =>
                        j === i ? { ...x, award: e.target.value as AwardType } : x,
                      ),
                    )
                  }
                >
                  {AWARDS.map((w) => (
                    <option key={w} value={w}>
                      {awardLabel[w]}
                    </option>
                  ))}
                </select>
                <PersonPicker
                  person={a.person}
                  members={members}
                  label="Winner"
                  onChange={(p) =>
                    setAwards(awards.map((x, j) => (j === i ? { ...x, person: p } : x)))
                  }
                />
                <button
                  type="button"
                  className="iconbtn"
                  aria-label="Remove winner"
                  onClick={() => setAwards(awards.filter((_, j) => j !== i))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn ghost small"
              style={{ alignSelf: "flex-start" }}
              onClick={() =>
                setAwards([
                  ...awards,
                  { key: newKey(), award: "best_speaker", person: blankPerson() },
                ])
              }
            >
              <Plus size={14} /> Add winner
            </button>
          </>
        )}
      </section>

      <div className="between" style={{ alignItems: "center" }}>
        <span className="muted small">
          {unresolved > 0 ? (
            <span style={{ color: "#8a5a00", fontWeight: 700 }}>
              {unresolved} name{unresolved === 1 ? " needs" : "s need"} checking before you can
              save.
            </span>
          ) : (
            "Points update straight away after saving."
          )}
        </span>
        <button
          type="button"
          className="btn"
          disabled={!canSave}
          onClick={() => {
            if (!Number.isInteger(number) || number <= 0) toast.error("Enter the meeting number");
            else send();
          }}
        >
          <Save size={16} />{" "}
          {save.isPending
            ? "Saving…"
            : mode === "paste"
              ? exists
                ? `Update meeting #${number}`
                : `Save meeting #${number || ""}`
              : "Save meeting"}
        </button>
      </div>
    </section>
  );
}
