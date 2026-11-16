import { Link } from "@tanstack/react-router";
import { Building2, CalendarCheck, GraduationCap, Mic, Plane, Trophy } from "lucide-react";
import { useRules } from "@/lib/club/api";
import { fmtPoints } from "@/lib/club/labels";
import { ErrorBox, Loading, PageHead } from "../AppShell";

const GROUPS = [
  {
    scope: "in_club",
    title: "At our club meetings",
    blurb: "Attendance plus every role you take at an ATM meeting.",
    icon: Building2,
  },
  {
    scope: "outside",
    title: "At other clubs",
    blurb:
      "In-person visits and roles at other Toastmasters clubs. Online meetings don't earn points.",
    icon: Plane,
  },
  { scope: "contest", title: "Contests", blurb: "Roles at speech contests.", icon: Trophy },
  {
    scope: "bonus",
    title: "Milestones",
    blurb: "Progress on your Pathways journey.",
    icon: GraduationCap,
  },
];

export function PointsPage() {
  const rules = useRules();
  const all = rules.data ?? [];
  return (
    <>
      <PageHead eyebrow="Radiant Toastmaster of the Month" title="How points work">
        Every month starts at zero. Whoever has the most points at the end of the month is our
        Radiant Toastmaster of the Month.
      </PageHead>
      <div className="quick">
        {[
          {
            icon: CalendarCheck,
            t: "Show up",
            d: "Every club meeting you attend is 1 point, on top of any role you take.",
          },
          {
            icon: Mic,
            t: "Take the big roles",
            d: "Speaker, Evaluator, TMOD and TTM Evaluator are worth 5 each.",
          },
          {
            icon: Plane,
            t: "Visit other clubs",
            d: "Going to another club in person is 3 points, more if you take a role.",
          },
        ].map((q, i) => (
          <div key={q.t} className="card tilt" style={{ animationDelay: `${i * 0.08}s` }}>
            <span
              className={`stepicon ${i === 2 ? "gold" : i === 1 ? "sea" : ""}`}
              style={{ flexShrink: 0 }}
            >
              <q.icon size={20} aria-hidden="true" />
            </span>
            <div>
              <strong>{q.t}</strong>
              <span className="muted">{q.d}</span>
            </div>
          </div>
        ))}
      </div>
      {rules.error ? (
        <ErrorBox error={rules.error} />
      ) : rules.isLoading ? (
        <Loading height={380} />
      ) : (
        <div className="row" style={{ alignItems: "flex-start" }}>
          {GROUPS.map((g) => {
            const list = all
              .filter((r) => r.scope === g.scope)
              .sort((a, b) => b.points - a.points || a.label.localeCompare(b.label));
            if (list.length === 0) return null;
            const top = Math.max(...list.map((r) => r.points));
            return (
              <section key={g.scope} className="card" style={{ flex: "1 1 380px" }}>
                <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                  <span className="stepicon soft" style={{ flexShrink: 0 }}>
                    <g.icon size={18} aria-hidden="true" />
                  </span>
                  <div>
                    <h2>{g.title}</h2>
                    <p className="muted small" style={{ margin: "4px 0 0" }}>
                      {g.blurb}
                    </p>
                  </div>
                </div>
                <ul className="rules">
                  {list.map((r, i) => (
                    <li key={r.key}>
                      <span>{r.label.replace(/ \(outside\)$/, "")}</span>
                      <span className="track" aria-hidden="true">
                        <span
                          className="bar"
                          style={{
                            width: `${(r.points / top) * 100}%`,
                            animationDelay: `${i * 0.05}s`,
                          }}
                        />
                      </span>
                      <span className="num">{fmtPoints(r.points)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <section className="card">
        <h2>Good to know</h2>
        <ul
          style={{
            margin: 0,
            paddingLeft: 20,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            lineHeight: 1.5,
          }}
        >
          <li>
            Roles and best-performer awards count only when you're marked present at that meeting.
          </li>
          <li>Each role counts once per meeting, even if it gets logged twice.</li>
          <li>
            Points are worked out automatically from what's recorded. Nobody types them in by hand.
          </li>
          <li>
            Something missing? <Link to="/submit">Send an update</Link> and the VP-Ed team will
            check and approve it.
          </li>
        </ul>
      </section>
    </>
  );
}
