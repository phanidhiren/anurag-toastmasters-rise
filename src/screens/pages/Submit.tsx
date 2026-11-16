import { useState, type FormEvent, type ReactNode } from "react";
import {
  CalendarCheck,
  GraduationCap,
  MessageSquareQuote,
  Mic,
  Plane,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useMySubmissions, useSubmitUpdate } from "@/lib/club/api";
import { PATHWAYS, fmtDate, outsideLabel, roleLabel, todayIst } from "@/lib/club/labels";
import {
  SUBMITTABLE_ROLES,
  submissionStatusLabels,
  type SubmissionInput,
} from "@/lib/club/submission";
import type { MeetingRole, OutsideActivityType, SubmissionKind } from "@/lib/club/types";
import { ErrorBox, Loading, PageHead } from "../AppShell";

const KINDS: { kind: SubmissionKind; title: string; hint: string; icon: LucideIcon }[] = [
  { kind: "meeting_role", title: "A role I took", hint: "Speaker, Timer, GE…", icon: Mic },
  {
    kind: "table_topic",
    title: "Table Topics",
    hint: "I spoke in table topics",
    icon: MessageSquareQuote,
  },
  { kind: "attendance", title: "I attended", hint: "A club meeting", icon: CalendarCheck },
  { kind: "outside_activity", title: "Another club", hint: "Visit, role or contest", icon: Plane },
  { kind: "level", title: "Level completed", hint: "Pathways progress", icon: GraduationCap },
  { kind: "profile", title: "My details", hint: "Branch, phone, pathway…", icon: UserRound },
];
const OUTSIDE: OutsideActivityType[] = [
  "attended_other_club",
  "speaker",
  "evaluator",
  "tmod",
  "ge",
  "ttm",
  "table_topic",
  "timer",
  "ah_counter",
  "grammarian",
  "saa",
  "active_listener",
  "best_performer",
  "test_speaker",
  "chief_judge",
  "contest_chair",
  "chief_saa",
  "ballot_counter",
];
const OTHER = "__other";
const orNull = (s: string) => (s.trim() ? s.trim() : null);
const STATUS_PILL = {
  pending: "",
  approved: "green",
  duplicate: "grey",
  rejected: "red",
  withdrawn: "grey",
} as const;

type Mine = NonNullable<ReturnType<typeof useMySubmissions>["data"]>;

function Field({
  label,
  hint,
  wide,
  children,
}: {
  label: string;
  hint?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`field ${wide ? "wide" : ""}`}>
      {label}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

function PathwaySelect({
  value,
  onChange,
  none = "Not sure",
}: {
  value: string;
  onChange: (v: string) => void;
  none?: string;
}) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {[...new Set([...PATHWAYS, ...(value ? [value] : [])])].map((p) => (
        <option key={p} value={p}>
          {p}
        </option>
      ))}
    </select>
  );
}

function UpdateForm({ data, kind }: { data: Mine; kind: SubmissionKind }) {
  const submit = useSubmitUpdate();
  const today = todayIst();
  const [meetingPick, setMeetingPick] = useState(
    data.meetings[0] ? String(data.meetings[0].meetingNumber) : OTHER,
  );
  const [otherNumber, setOtherNumber] = useState("");
  const [otherDate, setOtherDate] = useState(today);
  const [role, setRole] = useState<MeetingRole>("speaker");
  const [slot, setSlot] = useState("");
  const [projectCode, setProjectCode] = useState("");
  const [pathName, setPathName] = useState(data.profile.pathway ?? "");
  const [speechTitle, setSpeechTitle] = useState("");
  const [activityType, setActivityType] = useState<OutsideActivityType>("attended_other_club");
  const [activityDate, setActivityDate] = useState(today);
  const [clubName, setClubName] = useState("");
  const [description, setDescription] = useState("");
  const [isOffline, setIsOffline] = useState(true);
  const [level, setLevel] = useState(String(Math.max(1, data.profile.currentLevel)));
  const [completedOn, setCompletedOn] = useState(today);
  const [profile, setProfile] = useState({
    yearOfStudy: data.profile.yearOfStudy ?? "",
    branch: data.profile.branch ?? "",
    rollNumber: data.profile.rollNumber ?? "",
    phone: data.profile.phone ?? "",
    email: data.profile.email ?? "",
    pathway: data.profile.pathway ?? "",
    currentLevel: String(data.profile.currentLevel),
  });
  const setP = (k: keyof typeof profile) => (v: string) => setProfile((p) => ({ ...p, [k]: v }));

  const meetingRef = () => {
    if (meetingPick !== OTHER) return { meetingNumber: Number(meetingPick), meetingDate: null };
    const n = Number(otherNumber);
    if (!Number.isInteger(n) || n <= 0) return null;
    return { meetingNumber: n, meetingDate: otherDate || null };
  };

  const build = (): SubmissionInput | string => {
    switch (kind) {
      case "meeting_role":
      case "table_topic":
      case "attendance": {
        const ref = meetingRef();
        if (!ref) return "Enter the meeting number";
        if (kind !== "meeting_role") return { kind, ...ref };
        const isSpeech = role === "speaker";
        return {
          kind,
          ...ref,
          role,
          slot: (role === "speaker" || role === "evaluator") && slot ? Number(slot) : null,
          projectCode: isSpeech ? orNull(projectCode.toUpperCase().replace(/\s+/g, "")) : null,
          pathName: isSpeech ? orNull(pathName) : null,
          speechTitle: isSpeech ? orNull(speechTitle) : null,
        };
      }
      case "outside_activity":
        return {
          kind,
          activityType,
          activityDate,
          clubName: orNull(clubName),
          description: orNull(description),
          isOffline,
        };
      case "level":
        return { kind, level: Number(level), pathName: orNull(pathName), completedOn };
      case "profile":
        return {
          kind,
          yearOfStudy: orNull(profile.yearOfStudy),
          branch: orNull(profile.branch),
          rollNumber: orNull(profile.rollNumber),
          phone: orNull(profile.phone),
          email: orNull(profile.email),
          pathway: orNull(profile.pathway),
          currentLevel: Number(profile.currentLevel),
        };
    }
  };

  const send = (e: FormEvent) => {
    e.preventDefault();
    const payload = build();
    if (typeof payload === "string") {
      toast.error(payload);
      return;
    }
    submit.mutate(
      { action: "create", submission: payload },
      {
        onSuccess: () => {
          setSpeechTitle("");
          setProjectCode("");
          setDescription("");
          setClubName("");
        },
      },
    );
  };

  return (
    <form onSubmit={send} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="grid2">
        {(kind === "meeting_role" || kind === "table_topic" || kind === "attendance") && (
          <>
            <Field label="Meeting" wide={meetingPick !== OTHER}>
              <select
                className="select"
                value={meetingPick}
                onChange={(e) => setMeetingPick(e.target.value)}
              >
                {data.meetings.map((m) => (
                  <option key={m.meetingNumber} value={String(m.meetingNumber)}>
                    #{m.meetingNumber} · {m.date ? fmtDate(m.date) : "date not set"}
                    {m.theme ? ` · ${m.theme}` : ""}
                  </option>
                ))}
                <option value={OTHER}>A meeting that isn't listed</option>
              </select>
            </Field>
            {meetingPick === OTHER && (
              <>
                <Field label="Meeting number">
                  <input
                    className="input"
                    inputMode="numeric"
                    value={otherNumber}
                    onChange={(e) => setOtherNumber(e.target.value.replace(/\D/g, ""))}
                    placeholder="e.g. 246"
                  />
                </Field>
                <Field label="Meeting date">
                  <input
                    className="input"
                    type="date"
                    value={otherDate}
                    max={today}
                    onChange={(e) => setOtherDate(e.target.value)}
                  />
                </Field>
              </>
            )}
          </>
        )}

        {kind === "meeting_role" && (
          <>
            <Field label="Role">
              <select
                className="select"
                value={role}
                onChange={(e) => setRole(e.target.value as MeetingRole)}
              >
                {SUBMITTABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel[r]}
                  </option>
                ))}
              </select>
            </Field>
            {(role === "speaker" || role === "evaluator") && (
              <Field label={role === "speaker" ? "Speaker number" : "Evaluating speaker"}>
                <select className="select" value={slot} onChange={(e) => setSlot(e.target.value)}>
                  <option value="">Not sure</option>
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={String(n)}>
                      Speaker {n}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {role === "speaker" && (
              <>
                <Field label="Project" hint="e.g. L1P2">
                  <input
                    className="input"
                    value={projectCode}
                    onChange={(e) => setProjectCode(e.target.value)}
                    maxLength={12}
                  />
                </Field>
                <Field label="Pathway">
                  <PathwaySelect value={pathName} onChange={setPathName} />
                </Field>
                <Field label="Speech title" wide>
                  <input
                    className="input"
                    value={speechTitle}
                    onChange={(e) => setSpeechTitle(e.target.value)}
                    maxLength={200}
                  />
                </Field>
              </>
            )}
          </>
        )}

        {kind === "outside_activity" && (
          <>
            <Field label="What you did" wide>
              <select
                className="select"
                value={activityType}
                onChange={(e) => setActivityType(e.target.value as OutsideActivityType)}
              >
                {OUTSIDE.map((t) => (
                  <option key={t} value={t}>
                    {outsideLabel[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Club">
              <input
                className="input"
                value={clubName}
                onChange={(e) => setClubName(e.target.value)}
                placeholder="Which club?"
              />
            </Field>
            <Field label="Date">
              <input
                className="input"
                type="date"
                value={activityDate}
                max={today}
                onChange={(e) => setActivityDate(e.target.value)}
              />
            </Field>
            <Field label="Note" hint="Optional" wide>
              <input
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Area contest"
              />
            </Field>
            <label className="switchrow wide">
              <input
                type="checkbox"
                checked={isOffline}
                onChange={(e) => setIsOffline(e.target.checked)}
              />
              <span>
                <strong>In person</strong>
                <span className="muted small" style={{ display: "block" }}>
                  Online meetings are recorded but don't earn points.
                </span>
              </span>
            </label>
          </>
        )}

        {kind === "level" && (
          <>
            <Field label="Level">
              <select className="select" value={level} onChange={(e) => setLevel(e.target.value)}>
                {[1, 2, 3, 4, 5].map((l) => (
                  <option key={l} value={String(l)}>
                    Level {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Completed on">
              <input
                className="input"
                type="date"
                value={completedOn}
                max={today}
                onChange={(e) => setCompletedOn(e.target.value)}
              />
            </Field>
            <Field label="Pathway" wide>
              <PathwaySelect value={pathName} onChange={setPathName} />
            </Field>
          </>
        )}

        {kind === "profile" && (
          <>
            <Field label="Year of study">
              <input
                className="input"
                value={profile.yearOfStudy}
                onChange={(e) => setP("yearOfStudy")(e.target.value)}
                placeholder="e.g. 3rd Year"
              />
            </Field>
            <Field label="Branch">
              <input
                className="input"
                value={profile.branch}
                onChange={(e) => setP("branch")(e.target.value)}
                placeholder="e.g. CSE-A"
              />
            </Field>
            <Field label="Roll number">
              <input
                className="input"
                value={profile.rollNumber}
                onChange={(e) => setP("rollNumber")(e.target.value)}
              />
            </Field>
            <Field label="Phone">
              <input
                className="input"
                type="tel"
                value={profile.phone}
                onChange={(e) => setP("phone")(e.target.value)}
              />
            </Field>
            <Field label="Email" wide>
              <input
                className="input"
                type="email"
                value={profile.email}
                onChange={(e) => setP("email")(e.target.value)}
              />
            </Field>
            <Field label="Pathway">
              <PathwaySelect
                value={profile.pathway}
                onChange={setP("pathway")}
                none="Not chosen yet"
              />
            </Field>
            <Field label="Working on level">
              <select
                className="select"
                value={profile.currentLevel}
                onChange={(e) => setP("currentLevel")(e.target.value)}
              >
                {[1, 2, 3, 4, 5].map((l) => (
                  <option key={l} value={String(l)}>
                    Level {l}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
      </div>
      <div className="between" style={{ alignItems: "center" }}>
        <span className="muted small" style={{ maxWidth: 420, lineHeight: 1.45 }}>
          An admin checks every update before it counts. If it's already recorded, it won't be
          counted twice.
        </span>
        <button type="submit" className="btn" disabled={submit.isPending}>
          {submit.isPending ? "Sending…" : "Send for approval"}
        </button>
      </div>
    </form>
  );
}

export function SubmitPage() {
  const mine = useMySubmissions();
  const withdraw = useSubmitUpdate();
  const [kind, setKind] = useState<SubmissionKind>("meeting_role");
  return (
    <>
      <PageHead eyebrow="You" title="Send an update">
        Tell the VP-Ed team about a role, meeting, outside activity, level or a change to your
        details. It counts once an admin approves it.
      </PageHead>
      {mine.error ? (
        <ErrorBox error={mine.error} />
      ) : !mine.data ? (
        <Loading height={380} />
      ) : (
        <div className="row" style={{ alignItems: "flex-start" }}>
          <section className="card" style={{ flex: "2 1 460px" }}>
            <div className="kinds" role="radiogroup" aria-label="What are you updating?">
              {KINDS.map((k) => {
                const Icon = k.icon;
                return (
                  <button
                    key={k.kind}
                    type="button"
                    role="radio"
                    aria-checked={kind === k.kind}
                    className="kind"
                    onClick={() => setKind(k.kind)}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <strong>{k.title}</strong>
                    <small>{k.hint}</small>
                  </button>
                );
              })}
            </div>
            <UpdateForm key={kind} data={mine.data} kind={kind} />
          </section>
          <aside className="card" style={{ flex: "1 1 300px" }}>
            <h2>Your updates</h2>
            {mine.data.submissions.length === 0 ? (
              <p className="empty">
                Nothing sent yet. Updates you send show up here with their status.
              </p>
            ) : (
              <ul className="history">
                {mine.data.submissions.map((s) => (
                  <li key={s.id}>
                    <div className="between" style={{ alignItems: "center" }}>
                      <strong>{s.summary}</strong>
                      <span className={`pill ${STATUS_PILL[s.status]}`}>
                        {submissionStatusLabels[s.status]}
                      </span>
                    </div>
                    {s.details.length > 0 && (
                      <span className="muted small">{s.details.join(" · ")}</span>
                    )}
                    <span className="muted small">
                      Sent {fmtDate(s.createdAt)}
                      {s.status === "duplicate" &&
                        " · It was already recorded, so nothing was added twice."}
                    </span>
                    {s.reviewNote && <div className="reply">“{s.reviewNote}”</div>}
                    {s.status === "pending" && (
                      <button
                        type="button"
                        className="btn ghost small"
                        style={{ alignSelf: "flex-start" }}
                        disabled={withdraw.isPending}
                        onClick={() => withdraw.mutate({ action: "withdraw", submissionId: s.id })}
                      >
                        Withdraw
                      </button>
                    )}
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
