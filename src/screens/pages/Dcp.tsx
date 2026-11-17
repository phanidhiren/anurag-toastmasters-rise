import { useState } from "react";
import { Check, Pencil } from "lucide-react";
import { useAdminControl, useDcp, useMe } from "@/lib/club/api";
import { atLeast } from "@/lib/club/labels";
import { ErrorBox, Loading, PageHead } from "../AppShell";

export function DcpPage() {
  const dcp = useDcp();
  const me = useMe();
  const admin = atLeast(me.data?.user.accessLevel, "admin");
  const [editing, setEditing] = useState<number | null>(null);
  const d = dcp.data;
  return (
    <>
      <PageHead eyebrow="Club" title="DCP tracker">
        The Distinguished Club Program: ten goals that make a strong club. Every level, speech and
        new member counts.
      </PageHead>
      {dcp.error ? (
        <ErrorBox error={dcp.error} />
      ) : !d ? (
        <Loading height={420} />
      ) : (
        <>
          <section className="hero">
            <div className="hero-text">
              <span className="eyebrow">Toastmasters year {d.yearLabel}</span>
              <h1>{d.goalsMet} of 10 goals met</h1>
              <p>
                {d.activeMembers} active members.{" "}
                {d.levels.find((l) => !l.reached)
                  ? `${Math.max(0, d.levels.find((l) => !l.reached)!.goalsNeeded - d.goalsMet)} more goal${d.levels.find((l) => !l.reached)!.goalsNeeded - d.goalsMet === 1 ? "" : "s"} to reach ${d.levels.find((l) => !l.reached)!.name}.`
                  : "Every distinguished level reached. Outstanding!"}
              </p>
            </div>
            <div className="hero-stats">
              <div className="glasscard glass3d">
                <span>Goals</span>
                <span className="big">{d.goalsMet}</span>
                <span>of 10</span>
              </div>
              <div className="glasscard gold glass3d" style={{ animationDelay: "-3s" }}>
                <span>Members</span>
                <span className="big">{d.activeMembers}</span>
                <span>active</span>
              </div>
            </div>
          </section>
          <div className="levels">
            {d.levels.map((l) => (
              <div key={l.name} className={`level ${l.reached ? "on" : ""}`}>
                <strong>{l.name}</strong>
                <span className="small">
                  {l.reached ? "Reached" : `${l.goalsNeeded} goals needed`}
                </span>
              </div>
            ))}
          </div>
          <section className="card">
            <h2>The ten goals</h2>
            <ul className="dcpgoals">
              {d.goals.map((g) => (
                <li key={g.goal} className={`dcpgoal ${g.met ? "met" : ""}`}>
                  <span className="goalno">
                    {g.met ? <Check size={16} strokeWidth={3} /> : g.goal}
                  </span>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
                    <span className="muted small">{g.area}</span>
                    <strong>{g.title}</strong>
                    {g.progress && (
                      <>
                        <span className="track" aria-hidden="true" style={{ flex: "none" }}>
                          <span
                            className="bar"
                            style={{ width: `${(g.progress.current / g.progress.target) * 100}%` }}
                          />
                        </span>
                        <span className="muted small num">
                          {g.progress.current} / {g.progress.target}
                        </span>
                      </>
                    )}
                    {g.manual && editing !== g.goal && (
                      <span className="muted small">
                        {g.met ? "Marked done by the VP-Ed team" : "Updated by the VP-Ed team"}
                      </span>
                    )}
                    {g.note && editing !== g.goal && <span className="muted small">{g.note}</span>}
                    {admin && g.manual && editing !== g.goal && (
                      <button
                        type="button"
                        className="link small"
                        style={{
                          alignSelf: "flex-start",
                          display: "inline-flex",
                          gap: 6,
                          alignItems: "center",
                        }}
                        onClick={() => setEditing(g.goal)}
                      >
                        <Pencil size={13} /> Update this goal
                      </button>
                    )}
                    {admin && g.manual && editing === g.goal && (
                      <ManualGoalEditor
                        goal={g.goal}
                        met={g.met}
                        note={g.note}
                        onDone={() => setEditing(null)}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}

/** Admins tick the membership, training and admin goals by hand. */
function ManualGoalEditor({
  goal,
  met: initialMet,
  note: initialNote,
  onDone,
}: {
  goal: number;
  met: boolean;
  note: string | null;
  onDone: () => void;
}) {
  const save = useAdminControl();
  const [met, setMet] = useState(initialMet);
  const [note, setNote] = useState(initialNote ?? "");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label className="switchrow">
        <input type="checkbox" checked={met} onChange={(e) => setMet(e.target.checked)} />
        Goal met
      </label>
      <input
        className="input"
        placeholder="Note (optional), e.g. 4 officers trained in Aug"
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
      />
      <span className="pills">
        <button
          type="button"
          className="btn"
          disabled={save.isPending}
          onClick={() =>
            save.mutate(
              { action: "dcp_manual", goal, met, note: note.trim() || null },
              { onSuccess: onDone },
            )
          }
        >
          {save.isPending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn ghost" onClick={onDone}>
          Cancel
        </button>
      </span>
    </div>
  );
}
