// One planned meeting: details, status, and the Role Planner (scored suggestions per role).
import { celebrate } from "@/components/fx/confetti";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ClipboardPaste,
  ListPlus,
  MessageCircle,
  Plus,
  Save,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { copyText, whatsappLink } from "@/lib/club/share";
import { usePlan, useSavePlan } from "@/lib/club/api";
import type { PlanData } from "@/lib/club/planner.functions";
import {
  fmtDate,
  meetingTypeLabel,
  planStatusLabel,
  planStatusPill,
  roleLabel,
} from "@/lib/club/labels";
import { rolePlanner, type PlannerFocus, type RolePick } from "@/lib/club/rolePlanner";
import type { MeetingRole, MeetingType, PlanStatus } from "@/lib/club/types";
import { ErrorBox, Loading, RequireLevel } from "../../AppShell";

const SLOTTED: MeetingRole[] = ["speaker", "evaluator"];
const orNull = (s: string) => (s.trim() ? s.trim() : null);

interface Row {
  key: string;
  role: MeetingRole;
  slot: number | null;
  memberId: number | null;
  guestName: string;
  guest: boolean;
}
let rowKey = 1;
const mkRow = (
  role: MeetingRole,
  slot: number | null,
  memberId: number | null = null,
  guestName = "",
): Row => ({
  key: `k${rowKey++}`,
  role,
  slot,
  memberId,
  guestName,
  guest: !memberId && !!guestName,
});

/** Numbers speaker and evaluator slots 1, 2, 3 in order. */
function renumber(rows: Row[]): Row[] {
  const n: Partial<Record<MeetingRole, number>> = {};
  return rows.map((r) => {
    if (!SLOTTED.includes(r.role)) return { ...r, slot: null };
    n[r.role] = (n[r.role] ?? 0) + 1;
    return { ...r, slot: n[r.role]! };
  });
}

export function PlanDetailPage({ planId }: { planId: number }) {
  return (
    <RequireLevel level="editor">
      <PlanDetail planId={planId} />
    </RequireLevel>
  );
}

function PlanDetail({ planId }: { planId: number }) {
  const plan = usePlan(planId);
  if (plan.error) return <ErrorBox error={plan.error} />;
  if (!plan.data) return <Loading height={480} />;
  return <PlanView d={plan.data} />;
}

function PlanView({ d }: { d: PlanData }) {
  const p = d.plan;
  const save = useSavePlan();
  const navigate = useNavigate();
  const setStatus = (status: PlanStatus) =>
    save.mutate(
      { action: "set_status", planId: p.id, status },
      { onSuccess: () => status === "confirmed" && celebrate() },
    );
  return (
    <>
      <Link
        to="/planner"
        className="link"
        style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
      >
        <ArrowLeft size={16} /> Meeting planner
      </Link>
      <header className="pagehead">
        <div>
          <span className="eyebrow">
            Planned meeting ·{" "}
            <span className={`pill ${planStatusPill[p.status]}`}>{planStatusLabel[p.status]}</span>
          </span>
          <h1>
            {p.meetingNumber ? `Meeting #${p.meetingNumber}` : "Planned meeting"} ·{" "}
            {fmtDate(p.date)}
          </h1>
          <p>
            {p.typeLabel || meetingTypeLabel[p.meetingType]}
            {p.startTime && ` · ${p.startTime}`}
            {p.venue && ` · ${p.venue}`}
            {p.theme && ` · Theme: ${p.theme}`}
          </p>
        </div>
        <div className="pills">
          {p.status === "draft" && (
            <button
              type="button"
              className="btn"
              disabled={save.isPending}
              onClick={() => setStatus("confirmed")}
            >
              <Check size={16} /> Confirm
            </button>
          )}
          {p.status === "confirmed" && (
            <>
              <Link to="/paste" search={{ plan: p.id }} className="btn">
                <ClipboardPaste size={16} /> Log this meeting
              </Link>
              <button
                type="button"
                className="btn"
                disabled={save.isPending}
                onClick={() => setStatus("held")}
              >
                <Check size={16} /> Mark as held
              </button>
              <button
                type="button"
                className="btn ghost"
                disabled={save.isPending}
                onClick={() => setStatus("draft")}
              >
                Back to draft
              </button>
            </>
          )}
          {(p.status === "held" || p.status === "cancelled") && (
            <button
              type="button"
              className="btn ghost"
              disabled={save.isPending}
              onClick={() => setStatus("draft")}
            >
              Back to draft
            </button>
          )}
          {(p.status === "draft" || p.status === "confirmed") && (
            <button
              type="button"
              className="btn ghost"
              disabled={save.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    "Cancel this meeting? Scheduled speakers go back to the speech queue.",
                  )
                )
                  setStatus("cancelled");
              }}
            >
              Cancel meeting
            </button>
          )}
          <button
            type="button"
            className="iconbtn"
            aria-label="Delete plan"
            title="Delete plan"
            disabled={save.isPending}
            onClick={() => {
              if (window.confirm("Delete this plan and its roles? This can't be undone."))
                save.mutate(
                  { action: "delete", planId: p.id },
                  { onSuccess: () => navigate({ to: "/planner" }) },
                );
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </header>
      {p.status === "confirmed" && (
        <div className="infobox">
          <Check size={18} />
          <span>
            Confirmed: members see their roles for this meeting on Home and Roles. After the
            meeting, record what actually happened in the Paste Box, then mark this plan as held.
          </span>
        </div>
      )}
      <RolesEditor d={d} key={`roles-${p.id}-${d.roles.map((r) => r.id).join(",")}`} />
      <DetailsForm d={d} key={`details-${p.id}-${p.date}-${p.meetingNumber}-${p.theme}`} />
    </>
  );
}

// ---------------------------------------------------------------- roles

function RolesEditor({ d }: { d: PlanData }) {
  const save = useSavePlan();
  const p = d.plan;
  const initial = useMemo(
    () => d.roles.map((r) => mkRow(r.role, r.slot, r.memberId, r.guestName ?? "")),
    [d.roles],
  );
  const [rows, setRows] = useState<Row[]>(initial);
  const [focus, setFocus] = useState<Set<PlannerFocus>>(() => new Set(["interested", "spread"]));
  const [open, setOpen] = useState<string | null>(null);
  const [addRole, setAddRole] = useState<MeetingRole | "">("");
  const [reminders, setReminders] = useState(false);
  const dirty = JSON.stringify(rows.map(strip)) !== JSON.stringify(initial.map(strip));

  // Warn before leaving with unsaved roles.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const names = useMemo(() => {
    const m = new Map(d.candidates.map((c) => [c.id, c.name]));
    for (const r of d.roles)
      if (r.memberId && r.memberName && !m.has(r.memberId)) m.set(r.memberId, r.memberName);
    return m;
  }, [d]);
  const people = useMemo(
    () =>
      [...names.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [names],
  );
  const picks = useMemo(
    () =>
      rolePlanner.suggestRoles(
        rows.map((r) => ({ key: r.key, role: r.role, slot: r.slot })),
        d.candidates,
        focus,
        6,
      ),
    [rows, d.candidates, focus],
  );
  const usedBy = (memberId: number) =>
    rows.filter((r) => r.memberId === memberId).map((r) => roleLabel[r.role]);

  const update = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const assign = (key: string, memberId: number | null) =>
    update(key, { memberId, guest: false, guestName: "" });

  const autofill = () => {
    const used = new Set(rows.map((r) => r.memberId).filter((x): x is number => x !== null));
    let filled = 0;
    setRows((rs) =>
      rs.map((r) => {
        if (r.memberId || (r.guest && r.guestName.trim())) return r;
        const pick = (picks[r.key] ?? []).find((x) => !used.has(x.memberId) && x.score > -10);
        if (!pick) return r;
        used.add(pick.memberId);
        filled += 1;
        return { ...r, memberId: pick.memberId, guest: false, guestName: "" };
      }),
    );
    toast.success(
      filled
        ? `Filled ${filled} role${filled === 1 ? "" : "s"}. Check them, then save.`
        : "No empty roles left to fill.",
    );
  };

  const copyAgenda = async () => {
    const lines = [
      `*${p.meetingNumber ? `Meeting #${p.meetingNumber}` : "Meeting"} · ${fmtDate(p.date)}${p.startTime ? ` · ${p.startTime}` : ""}*`,
      ...(p.venue ? [`Venue: ${p.venue}`] : []),
      ...(p.theme ? [`Theme: ${p.theme}`] : []),
      "",
      ...rows.map((r) => {
        const who = r.memberId
          ? names.get(r.memberId)
          : r.guestName.trim()
            ? `${r.guestName.trim()} (guest)`
            : "Open";
        const label = `${roleLabel[r.role]}${r.slot ? ` ${r.slot}` : ""}`;
        const speech = r.role === "speaker" && r.memberId ? d.speechDetails[r.memberId] : undefined;
        const extra =
          speech && (speech.projectCode || speech.speechTitle)
            ? ` (${[speech.projectCode, speech.speechTitle].filter(Boolean).join(", ")})`
            : "";
        return `${label}: ${who}${extra}`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Agenda copied. Paste it in the club WhatsApp group.");
    } catch {
      toast.error("Couldn't copy. Your browser blocked the clipboard.");
    }
  };

  const filled = rows.filter((r) => r.memberId || (r.guest && r.guestName.trim())).length;
  return (
    <section className="card">
      <div className="between" style={{ alignItems: "center" }}>
        <div>
          <h2 style={{ margin: 0 }}>Roles</h2>
          <span className="muted small">
            {rows.length === 0 ? "No roles yet" : `${filled} of ${rows.length} filled`}
            {dirty && " · unsaved changes"}
          </span>
        </div>
        <div className="pills">
          {rows.length > 0 && (
            <>
              <button type="button" className="btn ghost" onClick={copyAgenda}>
                <ClipboardCopy size={16} /> Copy agenda
              </button>
              <button
                type="button"
                className="btn ghost"
                disabled={dirty}
                title={dirty ? "Save the roles first" : "A personal message for each role holder"}
                onClick={() => setReminders(true)}
              >
                <Bell size={16} /> Role reminders
              </button>
              <button type="button" className="btn ghost" onClick={autofill}>
                <Wand2 size={16} /> Fill empty roles
              </button>
            </>
          )}
          <button
            type="button"
            className="btn"
            disabled={!dirty || save.isPending}
            onClick={() =>
              save.mutate({
                action: "set_roles",
                planId: p.id,
                roles: rows.map((r) => ({
                  role: r.role,
                  slot: r.slot,
                  memberId: r.memberId,
                  guestName: r.memberId ? null : orNull(r.guestName),
                })),
              })
            }
          >
            <Save size={16} /> {save.isPending ? "Saving…" : "Save roles"}
          </button>
        </div>
      </div>

      <div className="field">
        Suggest people who…
        <div className="pills">
          {rolePlanner.FOCUS_OPTIONS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={`pill ${focus.has(f.key) ? "green" : "dashed"}`}
              title={f.hint}
              aria-pressed={focus.has(f.key)}
              onClick={() =>
                setFocus((s) => {
                  const n = new Set(s);
                  if (n.has(f.key)) n.delete(f.key);
                  else n.add(f.key);
                  return n;
                })
              }
            >
              {focus.has(f.key) && <Check size={13} />} {f.label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div
          className="empty"
          style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}
        >
          Start from the usual agenda, or add roles one by one below.
          <button
            type="button"
            className="btn"
            onClick={() =>
              setRows(
                renumber(
                  rolePlanner.DEFAULT_ROLE_TEMPLATE.flatMap((t) =>
                    Array.from({ length: t.count }, () => mkRow(t.role, null)),
                  ),
                ),
              )
            }
          >
            <ListPlus size={16} /> Use the usual agenda
          </button>
        </div>
      ) : (
        <ul className="history">
          {rows.map((r) => {
            const list = picks[r.key] ?? [];
            const expanded = open === r.key;
            const speech =
              r.role === "speaker" && r.memberId ? d.speechDetails[r.memberId] : undefined;
            const dup = r.memberId ? usedBy(r.memberId).length > 1 : false;
            return (
              <li key={r.key}>
                <div className="erow plan">
                  <strong>
                    {roleLabel[r.role]}
                    {r.slot ? ` ${r.slot}` : ""}
                  </strong>
                  {r.guest ? (
                    <input
                      className="input"
                      placeholder="Guest's name"
                      value={r.guestName}
                      onChange={(e) => update(r.key, { guestName: e.target.value })}
                    />
                  ) : (
                    <select
                      className="select"
                      aria-label={`Who is ${roleLabel[r.role]}`}
                      value={r.memberId ?? ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === "guest") update(r.key, { guest: true, memberId: null });
                        else assign(r.key, v ? Number(v) : null);
                      }}
                    >
                      <option value="">Open</option>
                      {list.length > 0 && (
                        <optgroup label="Suggested">
                          {list.slice(0, 3).map((x) => (
                            <option key={`s${x.memberId}`} value={x.memberId}>
                              {x.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="Everyone">
                        {people.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </optgroup>
                      <option value="guest">A guest…</option>
                    </select>
                  )}
                  <span style={{ display: "flex", gap: 6 }}>
                    {r.guest && (
                      <button
                        type="button"
                        className="iconbtn"
                        aria-label="Pick a member instead"
                        title="Pick a member instead"
                        onClick={() => update(r.key, { guest: false, guestName: "" })}
                      >
                        <X size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="iconbtn"
                      aria-label={expanded ? "Hide suggestions" : "Show suggestions"}
                      title="Suggestions"
                      onClick={() => setOpen(expanded ? null : r.key)}
                    >
                      {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                    <button
                      type="button"
                      className="iconbtn"
                      aria-label="Remove role"
                      title="Remove role"
                      onClick={() => setRows((rs) => renumber(rs.filter((x) => x.key !== r.key)))}
                    >
                      <Trash2 size={15} />
                    </button>
                  </span>
                </div>
                {speech && (speech.projectCode || speech.pathName || speech.speechTitle) && (
                  <span className="muted small">
                    Asked to speak:{" "}
                    {[
                      speech.projectCode,
                      speech.pathName,
                      speech.speechTitle && `"${speech.speechTitle}"`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
                {dup && r.memberId && (
                  <span className="small" style={{ color: "#6b4e00" }}>
                    {names.get(r.memberId)} also has:{" "}
                    {usedBy(r.memberId)
                      .filter((x) => x !== roleLabel[r.role])
                      .join(", ") || "this role twice"}
                  </span>
                )}
                {expanded && (
                  <Picks
                    list={list}
                    current={r.memberId}
                    usedBy={usedBy}
                    onPick={(id) => assign(r.key, id)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {reminders && <Reminders d={d} onClose={() => setReminders(false)} />}
      <div className="toolbar">
        <select
          className="select"
          aria-label="Add a role"
          value={addRole}
          onChange={(e) => setAddRole(e.target.value as MeetingRole | "")}
        >
          <option value="">Add a role…</option>
          {rolePlanner.PLANNABLE_ROLES.map((r) => (
            <option key={r} value={r}>
              {roleLabel[r]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn ghost"
          disabled={!addRole}
          onClick={() => {
            if (!addRole) return;
            setRows((rs) => {
              // Keep the agenda order: put the new role after the last one of the same kind.
              const order = rolePlanner.PLANNABLE_ROLES;
              const at = order.indexOf(addRole);
              let idx = rs.length;
              for (let i = rs.length - 1; i >= 0; i--) {
                if (order.indexOf(rs[i]!.role) <= at) {
                  idx = i + 1;
                  break;
                }
                if (i === 0) idx = 0;
              }
              return renumber([...rs.slice(0, idx), mkRow(addRole, null), ...rs.slice(idx)]);
            });
            setAddRole("");
          }}
        >
          <Plus size={16} /> Add
        </button>
      </div>
    </section>
  );
}

const strip = (r: Row) => ({
  role: r.role,
  slot: r.slot,
  memberId: r.memberId,
  guestName: r.memberId ? "" : r.guestName.trim(),
});

function Picks({
  list,
  current,
  usedBy,
  onPick,
}: {
  list: RolePick[];
  current: number | null;
  usedBy: (id: number) => string[];
  onPick: (id: number) => void;
}) {
  if (list.length === 0) return <p className="muted small">No one to suggest for this role.</p>;
  return (
    <ol className="picks">
      {list.map((x, i) => {
        const other = usedBy(x.memberId);
        return (
          <li key={x.memberId}>
            <div>
              <strong>
                {i + 1}. {x.name} <span className="muted small num">score {x.score}</span>
              </strong>
              {x.reasons.length > 0 && <span className="small">{x.reasons.join(" · ")}</span>}
              {[...x.cautions, ...(other.length ? [`Already: ${other.join(", ")}`] : [])].length >
                0 && (
                <span className="small" style={{ color: "#6b4e00" }}>
                  {[...x.cautions, ...(other.length ? [`Already: ${other.join(", ")}`] : [])].join(
                    " · ",
                  )}
                </span>
              )}
            </div>
            <button
              type="button"
              className={current === x.memberId ? "btn ghost" : "btn"}
              disabled={current === x.memberId}
              onClick={() => onPick(x.memberId)}
            >
              {current === x.memberId ? "Picked" : "Pick"}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------- details

const MEETING_TYPES = Object.keys(meetingTypeLabel) as MeetingType[];

function DetailsForm({ d }: { d: PlanData }) {
  const p = d.plan;
  const save = useSavePlan();
  const [v, setV] = useState({
    meetingNumber: p.meetingNumber ? String(p.meetingNumber) : "",
    date: p.date,
    startTime: p.startTime ?? "",
    meetingType: p.meetingType,
    typeLabel: p.typeLabel ?? "",
    theme: p.theme ?? "",
    venue: p.venue ?? "",
    notes: p.notes ?? "",
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((x) => ({ ...x, [k]: e.target.value }));
  return (
    <section className="card">
      <h2>Details</h2>
      <div className="grid2">
        <label className="field">
          Meeting number
          <input
            className="input"
            inputMode="numeric"
            value={v.meetingNumber}
            onChange={set("meetingNumber")}
          />
        </label>
        <label className="field">
          Date
          <input className="input" type="date" value={v.date} onChange={set("date")} />
        </label>
        <label className="field">
          Start time
          <input
            className="input"
            value={v.startTime}
            placeholder="e.g. 4:30 PM"
            onChange={set("startTime")}
          />
        </label>
        <label className="field">
          Type
          <select className="select" value={v.meetingType} onChange={set("meetingType")}>
            {MEETING_TYPES.map((t) => (
              <option key={t} value={t}>
                {meetingTypeLabel[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Label <span className="hint">Optional</span>
          <input className="input" value={v.typeLabel} onChange={set("typeLabel")} />
        </label>
        <label className="field">
          Theme
          <input className="input" value={v.theme} onChange={set("theme")} />
        </label>
        <label className="field wide">
          Venue
          <input className="input" value={v.venue} onChange={set("venue")} />
        </label>
        <label className="field wide">
          Notes <span className="hint">Only the VP-Ed team sees this</span>
          <textarea className="textarea" rows={2} value={v.notes} onChange={set("notes")} />
        </label>
      </div>
      <button
        type="button"
        className="btn"
        style={{ alignSelf: "flex-start" }}
        disabled={
          save.isPending || !v.date || (!!v.meetingNumber && !/^\d+$/.test(v.meetingNumber.trim()))
        }
        onClick={() =>
          save.mutate({
            action: "update",
            planId: p.id,
            meetingNumber: v.meetingNumber.trim() ? Number(v.meetingNumber.trim()) : null,
            date: v.date,
            startTime: orNull(v.startTime),
            meetingType: v.meetingType as MeetingType,
            typeLabel: orNull(v.typeLabel),
            theme: orNull(v.theme),
            venue: orNull(v.venue),
            notes: orNull(v.notes),
          })
        }
      >
        <Save size={16} /> {save.isPending ? "Saving…" : "Save details"}
      </button>
    </section>
  );
}

// ---------------------------------------------------------------- role reminders

/** One friendly WhatsApp message per member, listing all their roles at this meeting. */
function Reminders({ d, onClose }: { d: PlanData; onClose: () => void }) {
  const p = d.plan;
  const people = new Map<number, { name: string; phone: string | null; roles: string[] }>();
  const phoneOf = new Map(d.candidates.map((c) => [c.id, c.phone]));
  for (const r of d.roles) {
    if (!r.memberId) continue;
    const e = people.get(r.memberId) ?? {
      name: r.memberName ?? "there",
      phone: phoneOf.get(r.memberId) ?? null,
      roles: [],
    };
    const speech = r.role === "speaker" ? d.speechDetails[r.memberId] : undefined;
    e.roles.push(
      `${roleLabel[r.role]}${r.slot ? ` ${r.slot}` : ""}${speech?.projectCode ? ` (${speech.projectCode})` : ""}`,
    );
    people.set(r.memberId, e);
  }
  const when = `${fmtDate(p.date)}${p.startTime ? ` at ${p.startTime}` : ""}`;
  const message = (name: string, roles: string[]) =>
    [
      `Hi ${name}! 😊 You're ${roles.join(" and ")} at ${p.meetingNumber ? `Meeting #${p.meetingNumber}` : "our next meeting"} on ${when}${p.venue ? `, ${p.venue}` : ""}.`,
      ...(p.theme ? [`Theme: ${p.theme}.`] : []),
      "Please reply to confirm, or tell me soon if you can't make it so I can find a swap. Thank you!",
    ].join(" ");
  const list = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Role reminders"
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <span className="eyebrow">
              {p.meetingNumber ? `Meeting #${p.meetingNumber}` : "Planned meeting"}
            </span>
            <h2 className="h2">Role reminders</h2>
          </div>
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {list.length === 0 ? (
          <p className="empty">No members have roles yet.</p>
        ) : (
          <ul className="history" style={{ maxHeight: "60vh", overflow: "auto" }}>
            {list.map((m) => {
              const text = message(m.name, m.roles);
              const wa = whatsappLink(m.phone, text);
              return (
                <li key={m.name + m.roles.join()}>
                  <div className="pills" style={{ alignItems: "center" }}>
                    <strong>{m.name}</strong>
                    <span className="muted small">{m.roles.join(", ")}</span>
                    <span
                      style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center" }}
                    >
                      <button
                        type="button"
                        className="btn ghost"
                        onClick={() => copyText(text, `Message for ${m.name} copied`)}
                      >
                        <ClipboardCopy size={15} /> Copy
                      </button>
                      {wa ? (
                        <a className="btn" href={wa} target="_blank" rel="noreferrer">
                          <MessageCircle size={15} /> WhatsApp
                        </a>
                      ) : (
                        <span className="muted small">No phone</span>
                      )}
                    </span>
                  </div>
                  <span className="muted small">{text}</span>
                </li>
              );
            })}
          </ul>
        )}
        <footer>
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
