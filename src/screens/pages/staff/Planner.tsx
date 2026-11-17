// Meeting planner (VP-Ed team): planned meetings, the club calendar, date suggestions that
// keep clear of exams and holidays, and the speech queue / role interests.
import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  CalendarPlus,
  CalendarRange,
  Check,
  Mic,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { usePlanner, useSaveCalendar, useSavePlan } from "@/lib/club/api";
import type { PlannerData } from "@/lib/club/planner.functions";
import {
  calendarKindLabel,
  fmtDate,
  meetingTypeLabel,
  planStatusLabel,
  planStatusPill,
  roleLabel,
} from "@/lib/club/labels";
import {
  meetingScheduler,
  type DayType,
  type ScheduleRequest,
  type ScheduleResult,
} from "@/lib/club/scheduler";
import type { CalendarKind, MeetingType } from "@/lib/club/types";
import { ErrorBox, Loading, PageHead, RequireLevel } from "../../AppShell";

const MEETING_TYPES = Object.keys(meetingTypeLabel) as MeetingType[];
const KINDS = Object.keys(calendarKindLabel) as CalendarKind[];
type Tab = "plans" | "suggest" | "calendar" | "queue";

export function PlannerPage() {
  return (
    <RequireLevel level="editor">
      <Planner />
    </RequireLevel>
  );
}

function Planner() {
  const planner = usePlanner();
  const [tab, setTab] = useState<Tab>("plans");
  const d = planner.data;
  return (
    <>
      <PageHead
        eyebrow="VP-Ed"
        title="Meeting planner"
        actions={
          <button type="button" className="btn" onClick={() => setTab("suggest")}>
            <Sparkles size={16} /> Suggest dates
          </button>
        }
      >
        Plan the next meetings, keep clear of exams and holidays, then pick people for each role.
      </PageHead>
      <div className="tabs" role="tablist" aria-label="Planner sections">
        {(
          [
            ["plans", "Planned meetings"],
            ["suggest", "Suggest dates"],
            ["calendar", "Club calendar"],
            ["queue", "Speech queue & interests"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            className="tabbtn"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
          >
            {l}
          </button>
        ))}
      </div>
      {planner.error ? (
        <ErrorBox error={planner.error} />
      ) : !d ? (
        <Loading height={420} />
      ) : tab === "plans" ? (
        <Plans d={d} onSuggest={() => setTab("suggest")} />
      ) : tab === "suggest" ? (
        <Suggest d={d} onDone={() => setTab("plans")} />
      ) : tab === "calendar" ? (
        <Calendar d={d} />
      ) : (
        <Queue d={d} />
      )}
    </>
  );
}

// ---------------------------------------------------------------- planned meetings

function Plans({ d, onSuggest }: { d: PlannerData; onSuggest: () => void }) {
  const navigate = useNavigate();
  const upcoming = d.plans.filter(
    (p) => p.date >= d.today && (p.status === "draft" || p.status === "confirmed"),
  );
  const rest = d.plans.filter((p) => !upcoming.includes(p)).reverse();
  const [showPast, setShowPast] = useState(false);
  const table = (list: PlannerData["plans"]) => (
    <div className="tablewrap">
      <table className="table">
        <thead>
          <tr>
            <th>Meeting</th>
            <th>Date</th>
            <th>Type</th>
            <th>Status</th>
            <th style={{ textAlign: "right" }}>Roles filled</th>
          </tr>
        </thead>
        <tbody>
          {list.map((p) => (
            <tr
              key={p.id}
              className="click"
              onClick={() => navigate({ to: "/planner/$planId", params: { planId: String(p.id) } })}
            >
              <td className="num">
                <Link
                  to="/planner/$planId"
                  params={{ planId: String(p.id) }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {p.meetingNumber ? `#${p.meetingNumber}` : "No number"}
                </Link>
              </td>
              <td>
                {fmtDate(p.date)}
                {p.startTime && <span className="muted small"> · {p.startTime}</span>}
              </td>
              <td>
                {p.typeLabel || meetingTypeLabel[p.meetingType]}
                {p.theme && <span className="muted small"> · {p.theme}</span>}
              </td>
              <td>
                <span className={`pill ${planStatusPill[p.status]}`}>
                  {planStatusLabel[p.status]}
                </span>
              </td>
              <td className={p.roleCount ? "num" : ""} style={{ textAlign: "right" }}>
                {p.roleCount === 0 ? (
                  <span className="muted">No roles yet</span>
                ) : (
                  `${p.filledCount} / ${p.roleCount}`
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <>
      <section className="card" style={{ padding: 0, overflow: "hidden" }}>
        <h2 style={{ padding: "18px 20px 0" }}>Coming up</h2>
        {upcoming.length === 0 ? (
          <div style={{ padding: "0 20px 20px" }}>
            <p className="empty">
              No meetings planned yet.{" "}
              <button type="button" className="link" onClick={onSuggest}>
                Suggest some dates
              </button>
            </p>
          </div>
        ) : (
          table(upcoming)
        )}
      </section>
      {rest.length > 0 && (
        <section className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="between" style={{ padding: "18px 20px 0", alignItems: "center" }}>
            <h2 style={{ margin: 0 }}>Held, cancelled and older plans</h2>
            <button type="button" className="link" onClick={() => setShowPast((x) => !x)}>
              {showPast ? "Hide" : `Show ${rest.length}`}
            </button>
          </div>
          {showPast ? table(rest) : <div style={{ height: 18 }} />}
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- date suggestions

interface RequestRow {
  key: string;
  meetingType: MeetingType;
  typeLabel: string;
  count: string;
  dayType: DayType;
}
let nextKey = 1;
const newRequest = (): RequestRow => ({
  key: `r${nextKey++}`,
  meetingType: "regular",
  typeLabel: "",
  count: "4",
  dayType: "weekday",
});
const WEEKDAYS = [
  [1, "Mon"],
  [2, "Tue"],
  [3, "Wed"],
  [4, "Thu"],
  [5, "Fri"],
] as const;

function Suggest({ d, onDone }: { d: PlannerData; onDone: () => void }) {
  const save = useSavePlan();
  const [from, setFrom] = useState(meetingScheduler.addDays(d.today, 1));
  const [to, setTo] = useState(meetingScheduler.addDays(d.today, 42));
  const [requests, setRequests] = useState<RequestRow[]>(() => [newRequest()]);
  const [buffer, setBuffer] = useState("3");
  const [avoidHolidays, setAvoidHolidays] = useState(true);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [weekend, setWeekend] = useState<"" | "0" | "6">("");
  const [startTime, setStartTime] = useState("");
  const [venue, setVenue] = useState("");
  const [result, setResult] = useState<ScheduleResult | null>(null);
  const [picked, setPicked] = useState<Record<number, { date: string; on: boolean }>>({});

  const run = () => {
    const reqs: ScheduleRequest[] = requests.map((r) => ({
      key: r.key,
      meetingType: r.meetingType,
      typeLabel: r.typeLabel.trim() || null,
      count: Math.max(0, Math.min(20, Number(r.count) || 0)),
      dayType: r.dayType,
    }));
    const res = meetingScheduler.suggestSchedule({
      from,
      to,
      today: d.today,
      requests: reqs,
      blocks: d.calendar,
      taken: d.taken,
      examBufferDays: Math.max(0, Number(buffer) || 0),
      avoidHolidays,
      preferredWeekdays: weekdays,
      preferredWeekendDay: weekend === "" ? null : (Number(weekend) as 0 | 6),
    });
    setResult(res);
    setPicked(Object.fromEntries(res.meetings.map((m, i) => [i, { date: m.date, on: true }])));
  };

  const chosen = result
    ? result.meetings
        .map((m, i) => ({ m, p: picked[i] }))
        .filter(
          (x): x is { m: (typeof result.meetings)[number]; p: { date: string; on: boolean } } =>
            !!x.p?.on,
        )
    : [];
  const dupes = new Set(chosen.map((c) => c.p.date).filter((dt, i, all) => all.indexOf(dt) !== i));

  const create = () =>
    save.mutate(
      {
        action: "create_many",
        plans: chosen.map(({ m, p }) => ({
          date: p.date,
          startTime: startTime.trim() || null,
          meetingType: m.meetingType,
          typeLabel: m.typeLabel,
          venue: venue.trim() || null,
        })),
      },
      { onSuccess: onDone },
    );

  const setReq = (key: string, patch: Partial<RequestRow>) =>
    setRequests((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div className="row" style={{ alignItems: "flex-start" }}>
      <section className="card" style={{ flex: "1 1 340px" }}>
        <h2>What to plan</h2>
        <div className="grid2">
          <label className="field">
            From
            <input
              className="input"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="field">
            To
            <input
              className="input"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
        <div className="editor">
          <section>
            <h3>Meetings</h3>
            {requests.map((r) => (
              <div key={r.key} className="grid2" style={{ alignItems: "end" }}>
                <label className="field">
                  How many
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={20}
                    value={r.count}
                    onChange={(e) => setReq(r.key, { count: e.target.value })}
                  />
                </label>
                <label className="field">
                  Type
                  <select
                    className="select"
                    value={r.meetingType}
                    onChange={(e) => setReq(r.key, { meetingType: e.target.value as MeetingType })}
                  >
                    {MEETING_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {meetingTypeLabel[t]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  On
                  <select
                    className="select"
                    value={r.dayType}
                    onChange={(e) => setReq(r.key, { dayType: e.target.value as DayType })}
                  >
                    <option value="weekday">Weekdays</option>
                    <option value="weekend">Weekends</option>
                    <option value="any">Any day</option>
                  </select>
                </label>
                <label className="field">
                  Label <span className="hint">Optional</span>
                  <span style={{ display: "flex", gap: 6 }}>
                    <input
                      className="input"
                      value={r.typeLabel}
                      placeholder="e.g. Humorous contest"
                      onChange={(e) => setReq(r.key, { typeLabel: e.target.value })}
                    />
                    {requests.length > 1 && (
                      <button
                        type="button"
                        className="iconbtn"
                        aria-label="Remove"
                        onClick={() => setRequests((rs) => rs.filter((x) => x.key !== r.key))}
                      >
                        <X size={16} />
                      </button>
                    )}
                  </span>
                </label>
              </div>
            ))}
            <button
              type="button"
              className="btn ghost"
              style={{ alignSelf: "flex-start" }}
              onClick={() =>
                setRequests((rs) => [
                  ...rs,
                  { ...newRequest(), count: "1", meetingType: "online", dayType: "weekend" },
                ])
              }
            >
              <Plus size={16} /> Another kind of meeting
            </button>
          </section>
          <section>
            <h3>Preferences</h3>
            <div className="grid2">
              <label className="field">
                Keep free before exams
                <select
                  className="select"
                  value={buffer}
                  onChange={(e) => setBuffer(e.target.value)}
                >
                  {[0, 1, 2, 3, 5, 7].map((n) => (
                    <option key={n} value={String(n)}>
                      {n === 0 ? "No gap" : `${n} day${n === 1 ? "" : "s"}`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Weekend day
                <select
                  className="select"
                  value={weekend}
                  onChange={(e) => setWeekend(e.target.value as "" | "0" | "6")}
                >
                  <option value="">Either</option>
                  <option value="6">Saturday</option>
                  <option value="0">Sunday</option>
                </select>
              </label>
            </div>
            <div className="field">
              Preferred weekdays <span className="hint">None ticked = no preference</span>
              <div className="seg" role="group" aria-label="Preferred weekdays">
                {WEEKDAYS.map(([n, l]) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={weekdays.includes(n)}
                    onClick={() =>
                      setWeekdays((w) => (w.includes(n) ? w.filter((x) => x !== n) : [...w, n]))
                    }
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <label className="switchrow">
              <input
                type="checkbox"
                checked={avoidHolidays}
                onChange={(e) => setAvoidHolidays(e.target.checked)}
              />
              Avoid holidays (online meetings can still go on a holiday)
            </label>
          </section>
        </div>
        <button type="button" className="btn" onClick={run}>
          <Sparkles size={16} /> {result ? "Suggest again" : "Suggest dates"}
        </button>
        {d.calendar.length === 0 && (
          <div className="infobox">
            <CalendarRange size={18} />
            <span>
              The club calendar is empty. Add exam weeks and holidays there first so suggestions
              keep clear of them.
            </span>
          </div>
        )}
      </section>

      <section className="card" style={{ flex: "1 1 380px" }}>
        <h2>Suggested dates</h2>
        {!result ? (
          <p className="empty">Set what you need and press Suggest dates.</p>
        ) : (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              {result.freeDays.weekday} free weekdays and {result.freeDays.weekend} free weekend
              days in this range.
              {result.inRange.length > 0 &&
                ` Kept clear of: ${result.inRange.map((b) => b.title).join(", ")}.`}
            </p>
            {result.unplaced.map((u) => (
              <div key={u.requestKey} className="warnbox">
                <span>
                  Couldn't fit {u.missing} {u.typeLabel || meetingTypeLabel[u.meetingType]} meeting
                  {u.missing === 1 ? "" : "s"}. {u.why}
                </span>
              </div>
            ))}
            <ul className="history">
              {result.meetings.map((m, i) => {
                const p = picked[i] ?? { date: m.date, on: true };
                const options = [m, ...m.alternatives];
                const current = options.find((o) => o.date === p.date) ?? m;
                return (
                  <li key={`${m.requestKey}-${i}`}>
                    <label className="switchrow">
                      <input
                        type="checkbox"
                        checked={p.on}
                        onChange={(e) =>
                          setPicked((x) => ({ ...x, [i]: { ...p, on: e.target.checked } }))
                        }
                      />
                      <strong>{fmtDate(p.date)}</strong>
                      <span className="pill grey">
                        {m.typeLabel || meetingTypeLabel[m.meetingType]}
                      </span>
                    </label>
                    <span className="muted small">{current.reasons.join(" · ")}</span>
                    {current.cautions.length > 0 && (
                      <span className="small" style={{ color: "#6b4e00" }}>
                        {current.cautions.join(" · ")}
                      </span>
                    )}
                    {m.alternatives.length > 0 && (
                      <div className="pills" style={{ alignItems: "center" }}>
                        <span className="muted small">Or:</span>
                        {options
                          .filter((o) => o.date !== p.date)
                          .map((o) => (
                            <button
                              key={o.date}
                              type="button"
                              className="pill dashed"
                              onClick={() =>
                                setPicked((x) => ({ ...x, [i]: { ...p, date: o.date } }))
                              }
                            >
                              {meetingScheduler.shortDate(o.date)}
                            </button>
                          ))}
                      </div>
                    )}
                    {dupes.has(p.date) && p.on && (
                      <span className="small" style={{ color: "#9b1c14" }}>
                        Two meetings on the same day. Pick another date for one of them.
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {result.meetings.length > 0 && (
              <>
                <div className="grid2">
                  <label className="field">
                    Start time <span className="hint">Optional</span>
                    <input
                      className="input"
                      value={startTime}
                      placeholder="e.g. 4:30 PM"
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    Venue <span className="hint">Optional</span>
                    <input
                      className="input"
                      value={venue}
                      placeholder="e.g. Seminar hall, Block 2"
                      onChange={(e) => setVenue(e.target.value)}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="btn"
                  disabled={chosen.length === 0 || dupes.size > 0 || save.isPending}
                  onClick={create}
                >
                  <CalendarPlus size={16} />{" "}
                  {save.isPending
                    ? "Planning…"
                    : `Plan ${chosen.length} meeting${chosen.length === 1 ? "" : "s"} as drafts`}
                </button>
                <span className="muted small">
                  Meeting numbers continue from #{d.nextMeetingNumber}. Drafts are only visible to
                  the VP-Ed team until you confirm them.
                </span>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- club calendar

type CalEntry = PlannerData["calendar"][number];

function Calendar({ d }: { d: PlannerData }) {
  const save = useSaveCalendar();
  const [editing, setEditing] = useState<CalEntry | "new" | null>(null);
  const upcoming = d.calendar.filter((c) => c.endDate >= d.today);
  const past = d.calendar.filter((c) => c.endDate < d.today).reverse();
  const list = (items: CalEntry[]) => (
    <ul className="history">
      {items.map((c) => (
        <li key={c.id}>
          <div className="pills" style={{ alignItems: "center" }}>
            <span
              className={`pill ${c.kind === "exam" ? "red" : c.kind === "holiday" ? "gold" : "grey"}`}
            >
              {calendarKindLabel[c.kind]}
            </span>
            <strong>{c.title}</strong>
            <span className="muted small">
              {fmtDate(c.startDate)}
              {c.endDate !== c.startDate && ` – ${fmtDate(c.endDate)}`}
            </span>
            <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              <button
                type="button"
                className="iconbtn"
                aria-label="Edit"
                onClick={() => setEditing(c)}
              >
                <Pencil size={15} />
              </button>
              <button
                type="button"
                className="iconbtn"
                aria-label="Remove"
                disabled={save.isPending}
                onClick={() => {
                  if (window.confirm(`Remove "${c.title}" from the club calendar?`))
                    save.mutate({ action: "delete", id: c.id });
                }}
              >
                <Trash2 size={15} />
              </button>
            </span>
          </div>
          {c.notes && <span className="muted small">{c.notes}</span>}
        </li>
      ))}
    </ul>
  );
  return (
    <section className="card">
      <div className="between" style={{ alignItems: "center" }}>
        <div>
          <h2 style={{ margin: 0 }}>Club calendar</h2>
          <span className="muted small">
            Exams and blocked days are never suggested. Holidays are skipped unless the meeting is
            online. College and club events only show a warning.
          </span>
        </div>
        <button type="button" className="btn" onClick={() => setEditing("new")}>
          <Plus size={16} /> Add
        </button>
      </div>
      {d.calendar.length === 0 ? (
        <p className="empty">Nothing yet. Add mid exams, semester exams, festivals and fests.</p>
      ) : (
        <>
          {upcoming.length > 0 ? list(upcoming) : <p className="empty">Nothing coming up.</p>}
          {past.length > 0 && (
            <>
              <h3 className="muted small" style={{ margin: "8px 0 0" }}>
                Earlier
              </h3>
              {list(past)}
            </>
          )}
        </>
      )}
      {editing && (
        <CalendarForm entry={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

function CalendarForm({ entry, onClose }: { entry: CalEntry | null; onClose: () => void }) {
  const save = useSaveCalendar();
  const [title, setTitle] = useState(entry?.title ?? "");
  const [kind, setKind] = useState<CalendarKind>(entry?.kind ?? "exam");
  const [startDate, setStart] = useState(entry?.startDate ?? "");
  const [endDate, setEnd] = useState(entry?.endDate ?? "");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        action: "save",
        id: entry?.id ?? null,
        title: title.trim(),
        kind,
        startDate,
        endDate: endDate || startDate,
        notes: notes.trim() || null,
      },
      { onSuccess: onClose },
    );
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={entry ? "Edit calendar entry" : "Add to calendar"}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <header>
          <div>
            <span className="eyebrow">Club calendar</span>
            <h2 className="h2">{entry ? "Edit entry" : "Add to the calendar"}</h2>
          </div>
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="grid2">
          <label className="field wide">
            Name
            <input
              className="input"
              required
              minLength={2}
              value={title}
              placeholder="e.g. 3-1 Mid exams"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="field">
            Kind
            <select
              className="select"
              value={kind}
              onChange={(e) => setKind(e.target.value as CalendarKind)}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {calendarKindLabel[k]}
                </option>
              ))}
            </select>
          </label>
          <span />
          <label className="field">
            From
            <input
              className="input"
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                setStart(e.target.value);
                if (!endDate || endDate < e.target.value) setEnd(e.target.value);
              }}
            />
          </label>
          <label className="field">
            To <span className="hint">Same day for one day</span>
            <input
              className="input"
              type="date"
              min={startDate}
              value={endDate}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <label className="field wide">
            Notes <span className="hint">Optional</span>
            <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>
        <footer>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn"
            disabled={save.isPending || title.trim().length < 2 || !startDate}
          >
            {save.isPending ? "Saving…" : entry ? "Save" : "Add"}
          </button>
        </footer>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- queue and interests

function Queue({ d }: { d: PlannerData }) {
  const waiting = useMemo(
    () => d.speechQueue.filter((q) => q.status === "waiting"),
    [d.speechQueue],
  );
  const scheduled = d.speechQueue.filter((q) => q.status === "scheduled");
  return (
    <div className="row" style={{ alignItems: "flex-start" }}>
      <section className="card">
        <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Mic size={18} /> Speech queue
        </h2>
        <span className="muted small">
          Members ask to speak from their Roles page. Put them on a plan as a speaker and they move
          to "scheduled" automatically.
        </span>
        {d.speechQueue.length === 0 ? (
          <p className="empty">Nobody is waiting to speak.</p>
        ) : (
          <ul className="history">
            {[...waiting, ...scheduled].map((q) => (
              <li key={q.id}>
                <div className="pills" style={{ alignItems: "center" }}>
                  <strong>{q.memberName}</strong>
                  {q.status === "scheduled" ? (
                    <span className="pill green">
                      <Check size={13} /> Scheduled{q.planDate ? ` · ${fmtDate(q.planDate)}` : ""}
                    </span>
                  ) : (
                    <span className={`pill ${q.waitingDays >= 21 ? "gold" : "grey"}`}>
                      Waiting {q.waitingDays} day{q.waitingDays === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <span className="muted small">
                  {[
                    q.projectCode,
                    q.pathName,
                    q.speechTitle && `"${q.speechTitle}"`,
                    q.preferred && `Prefers ${q.preferred}`,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "No details yet"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card">
        <h2>Who wants which role</h2>
        {d.interestBoard.length === 0 ? (
          <p className="empty">
            No one has picked roles yet. Members choose them on their Roles page.
          </p>
        ) : (
          <dl className="kv">
            {d.interestBoard.map((r) => (
              <div key={r.role} style={{ display: "contents" }}>
                <dt>{roleLabel[r.role]}</dt>
                <dd>{r.members.map((m) => m.name).join(", ")}</dd>
              </div>
            ))}
          </dl>
        )}
        {d.interestNotes.length > 0 && (
          <>
            <h3 style={{ margin: "8px 0 0", fontSize: 16 }}>Notes from members</h3>
            <ul className="history">
              {d.interestNotes.map((n) => (
                <li key={n.memberId}>
                  <strong className="small">{n.name}</strong>
                  <span style={{ whiteSpace: "pre-wrap" }}>{n.note}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
