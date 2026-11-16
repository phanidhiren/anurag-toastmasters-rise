import { useEffect, useState, type FormEvent } from "react";
import { CalendarCheck, Check, Mic } from "lucide-react";
import { toast } from "sonner";
import { useMyRoles, useSaveMyRoles } from "@/lib/club/api";
import { PATHWAYS, fmtDay, roleLabel } from "@/lib/club/labels";
import type { MeetingRole } from "@/lib/club/types";
import { ErrorBox, Loading, PageHead } from "../AppShell";

const GROUPS: { title: string; roles: { role: MeetingRole; what: string }[] }[] = [
  {
    title: "Speaking and leading",
    roles: [
      { role: "speaker", what: "Give a prepared Pathways speech" },
      { role: "evaluator", what: "Give feedback on a speech" },
      { role: "tmod", what: "Host the whole meeting" },
      { role: "ge", what: "Evaluate the meeting as a whole" },
      { role: "ttm", what: "Run the impromptu Table Topics" },
      { role: "ttm_evaluator", what: "Evaluate the Table Topics speakers" },
      { role: "moc", what: "Master of Ceremonies at special meetings" },
    ],
  },
  {
    title: "Supporting roles",
    roles: [
      { role: "timer", what: "Keep every speaker on time" },
      { role: "ah_counter", what: "Count filler words like 'um' and 'ah'" },
      { role: "grammarian", what: "Word of the day and language highlights" },
      { role: "active_listener", what: "Listen closely and quiz the audience" },
      { role: "saa", what: "Open the meeting and welcome guests" },
      { role: "joke_master", what: "Open with some humour" },
      { role: "pitch_master", what: "Run the pitch segment" },
    ],
  },
];

export function RolesPage() {
  const mine = useMyRoles();
  const save = useSaveMyRoles();
  const [picked, setPicked] = useState<Set<MeetingRole>>(new Set());
  const [note, setNote] = useState("");
  const [speech, setSpeech] = useState({
    projectCode: "",
    pathName: "",
    speechTitle: "",
    preferred: "",
  });
  const data = mine.data;

  useEffect(() => {
    if (!data) return;
    setPicked(new Set(data.interests));
    setNote(data.interestNote ?? "");
    setSpeech((s) => ({ ...s, pathName: s.pathName || data.pathway || "" }));
  }, [data]);

  const saved = new Set(data?.interests ?? []);
  const dirty =
    !!data &&
    (picked.size !== saved.size ||
      [...picked].some((r) => !saved.has(r)) ||
      (note.trim() || null) !== (data.interestNote ?? null));
  const open = data?.speechRequests.find((r) => r.status === "waiting" || r.status === "scheduled");

  const toggle = (role: MeetingRole) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(role)) next.delete(role);
      else next.add(role);
      return next;
    });

  const requestSpeech = (e: FormEvent) => {
    e.preventDefault();
    const code = speech.projectCode.trim().toUpperCase().replace(/\s+/g, "");
    if (code && !/^L[1-5]P\d{1,2}$/.test(code)) {
      toast.error("Use a project code like L1P2, or leave it empty");
      return;
    }
    save.mutate(
      {
        action: "request_speech",
        projectCode: code || null,
        pathName: speech.pathName || null,
        speechTitle: speech.speechTitle.trim() || null,
        preferred: speech.preferred.trim() || null,
      },
      {
        onSuccess: () =>
          setSpeech((s) => ({ ...s, projectCode: "", speechTitle: "", preferred: "" })),
      },
    );
  };

  return (
    <>
      <PageHead eyebrow="You" title="Roles & speeches">
        Tell the VP-Ed team which roles you'd like and when you're ready to speak. They see this
        when planning meetings.
      </PageHead>
      {mine.error ? (
        <ErrorBox error={mine.error} />
      ) : !data ? (
        <Loading height={420} />
      ) : (
        <div className="row" style={{ alignItems: "flex-start" }}>
          <section className="card" style={{ flex: "2 1 460px" }}>
            <div>
              <h2>Roles I'd like</h2>
              <p className="muted" style={{ margin: "6px 0 0" }}>
                Tick as many as you like. You can change this any time.
              </p>
            </div>
            {GROUPS.map((g) => (
              <div key={g.title} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <span className="eyebrow" style={{ color: "var(--atm-muted)" }}>
                  {g.title}
                </span>
                <div className="roletiles">
                  {g.roles.map(({ role, what }) => {
                    const on = picked.has(role);
                    const blocked = role === "speaker" && data.speakingOptOut;
                    return (
                      <button
                        key={role}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        disabled={blocked}
                        className="roletile"
                        onClick={() => toggle(role)}
                      >
                        <span className="tick">{on && <Check size={14} strokeWidth={3} />}</span>
                        <span>
                          <strong>{roleLabel[role]}</strong>
                          <small>{blocked ? "You're marked as not speaking for now" : what}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <label className="field">
              Anything the VP-Ed team should know? <span className="hint">Optional</span>
              <input
                className="input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="e.g. Free on weekends, busy until 10 Dec"
              />
            </label>
            <div className="between" style={{ alignItems: "center" }}>
              <span className="muted">
                {picked.size} role{picked.size === 1 ? "" : "s"} ticked
              </span>
              <button
                type="button"
                className="btn"
                disabled={!dirty || save.isPending}
                onClick={() =>
                  save.mutate({
                    action: "set_interests",
                    roles: [...picked],
                    note: note.trim() || null,
                  })
                }
              >
                {save.isPending ? "Saving…" : "Save my roles"}
              </button>
            </div>
          </section>

          <div style={{ flex: "1 1 300px", display: "flex", flexDirection: "column", gap: 16 }}>
            <section className="card">
              <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Mic size={18} /> Speech slot
              </h2>
              {data.speakingOptOut ? (
                <p className="empty">
                  You're marked as not speaking for now. Ask the VP-Ed team when you're ready to
                  speak again.
                </p>
              ) : open ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="between" style={{ alignItems: "center" }}>
                    <strong>{open.projectCode ? `${open.projectCode} speech` : "Speech"}</strong>
                    {open.status === "scheduled" && open.planDate ? (
                      <span className="pill green">On {fmtDay(open.planDate)}</span>
                    ) : open.status === "scheduled" ? (
                      <span className="pill">Being planned</span>
                    ) : (
                      <span className="pill">#{open.position ?? "?"} in the queue</span>
                    )}
                  </div>
                  {(open.speechTitle || open.pathName) && (
                    <span className="muted small">
                      {[open.pathName, open.speechTitle ? `"${open.speechTitle}"` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                  {open.preferred && (
                    <span className="muted small">You said: {open.preferred}</span>
                  )}
                  <button
                    type="button"
                    className="btn ghost small"
                    style={{ alignSelf: "flex-start" }}
                    disabled={save.isPending}
                    onClick={() => save.mutate({ action: "withdraw_speech", requestId: open.id })}
                  >
                    Withdraw request
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={requestSpeech}
                  style={{ display: "flex", flexDirection: "column", gap: 12 }}
                >
                  <p className="muted" style={{ margin: 0 }}>
                    Ready to speak? Join the queue and the VP-Ed team will slot you into a meeting.
                  </p>
                  <div className="grid2" style={{ gridTemplateColumns: "1fr" }}>
                    <label className="field">
                      Project
                      <input
                        className="input"
                        value={speech.projectCode}
                        onChange={(e) => setSpeech({ ...speech, projectCode: e.target.value })}
                        placeholder="e.g. L1P2"
                        maxLength={6}
                      />
                    </label>
                    <label className="field">
                      Pathway
                      <select
                        className="select"
                        value={speech.pathName}
                        onChange={(e) => setSpeech({ ...speech, pathName: e.target.value })}
                      >
                        <option value="">Not sure</option>
                        {[
                          ...new Set([...PATHWAYS, ...(speech.pathName ? [speech.pathName] : [])]),
                        ].map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label className="field">
                    Title <span className="hint">Optional</span>
                    <input
                      className="input"
                      value={speech.speechTitle}
                      onChange={(e) => setSpeech({ ...speech, speechTitle: e.target.value })}
                      maxLength={200}
                    />
                  </label>
                  <label className="field">
                    When suits you? <span className="hint">Optional</span>
                    <input
                      className="input"
                      value={speech.preferred}
                      onChange={(e) => setSpeech({ ...speech, preferred: e.target.value })}
                      placeholder="e.g. Any weekend in December"
                      maxLength={200}
                    />
                  </label>
                  <button type="submit" className="btn" disabled={save.isPending}>
                    Join the speech queue
                  </button>
                </form>
              )}
            </section>

            <section className="card">
              <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <CalendarCheck size={18} /> Your upcoming roles
              </h2>
              {data.upcoming.length === 0 ? (
                <p className="empty">
                  Nothing confirmed yet. Roles show up here once the VP-Ed team confirms a meeting
                  plan.
                </p>
              ) : (
                <ul className="history">
                  {data.upcoming.map((u, i) => (
                    <li key={i} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <strong>
                        {roleLabel[u.role]}
                        {u.slot && (u.role === "speaker" || u.role === "evaluator")
                          ? ` ${u.slot}`
                          : ""}
                      </strong>
                      <span className="muted">
                        {fmtDay(u.date)}
                        {u.meetingNumber ? ` · #${u.meetingNumber}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
