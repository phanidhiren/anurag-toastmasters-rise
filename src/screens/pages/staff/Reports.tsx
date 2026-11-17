// Reports (VP-Ed team): a month or the whole term at a glance, with a branded PDF and the raw
// data as Excel. The PDF and Excel libraries load only when a download is asked for.
import { useState } from "react";
import { Crown, FileSpreadsheet, FileText } from "lucide-react";
import { toast } from "sonner";
import { CountUp } from "@/components/fx/CountUp";
import { useReport } from "@/lib/club/api";
import type { ReportData } from "@/lib/club/planner.functions";
import { currentMonthKey, fmtDate, fmtPoints } from "@/lib/club/labels";
import { ErrorBox, Loading, PageHead, RequireLevel } from "../../AppShell";

export function ReportsPage() {
  return (
    <RequireLevel level="editor">
      <Reports />
    </RequireLevel>
  );
}

function Reports() {
  const [period, setPeriod] = useState(currentMonthKey());
  const report = useReport(period);
  const r = report.data;
  const [busy, setBusy] = useState<"pdf" | "xlsx" | null>(null);

  const download = async (kind: "pdf" | "xlsx") => {
    if (!r) return;
    setBusy(kind);
    try {
      if (kind === "pdf") (await import("@/lib/club/reports/pdf")).downloadReportPdf(r);
      else (await import("@/lib/club/reports/excel")).downloadReportExcel(r);
    } catch (e) {
      console.error(e);
      toast.error("Couldn't build the file. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHead
        eyebrow="VP-Ed"
        title="Reports"
        actions={
          <span className="pills">
            <select
              className="select"
              style={{ width: "auto", minWidth: 190 }}
              aria-label="Period"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              <option value="term">Whole term so far</option>
              {(r?.months ?? [{ key: currentMonthKey(), label: "This month" }]).map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              disabled={!r || !!busy}
              onClick={() => download("pdf")}
            >
              <FileText size={16} /> {busy === "pdf" ? "Building…" : "PDF"}
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={!r || !!busy}
              onClick={() => download("xlsx")}
            >
              <FileSpreadsheet size={16} /> {busy === "xlsx" ? "Building…" : "Excel"}
            </button>
          </span>
        }
      >
        The month or term at a glance. Download the PDF to share with the committee, or the Excel
        file for every row of raw data.
      </PageHead>
      {report.error ? (
        <ErrorBox error={report.error} />
      ) : !r ? (
        <Loading height={480} />
      ) : (
        <ReportView r={r} />
      )}
    </>
  );
}

function ReportView({ r }: { r: ReportData }) {
  const h = r.headline;
  const top = r.leaderboard.filter((l) => l.total > 0).slice(0, 10);
  const speeches = r.roles.filter((x) => x.role === "Speaker");
  return (
    <>
      <p className="muted" style={{ margin: 0 }}>
        <strong>{r.periodLabel}</strong> · {fmtDate(r.from)} – {fmtDate(r.to)}
      </p>
      <div className="statcards">
        <div className="card stat blue">
          <span>Meetings</span>
          <span className="big">
            <CountUp value={h.meetings} />
          </span>
          <span>
            {h.averageAttendance === null
              ? "attendance not taken"
              : `${fmtPoints(h.averageAttendance)} present on average`}
          </span>
        </div>
        <div className="card stat">
          <span>Speeches</span>
          <span className="big">
            <CountUp value={h.speeches} />
          </span>
          <span>{h.rolesFilled} roles filled</span>
        </div>
        <div className="card stat">
          <span>Members with points</span>
          <span className="big">
            <CountUp value={h.membersWithPoints} />
          </span>
          <span>of {h.activeMembers} active</span>
        </div>
        <div className="card stat gold">
          <span>Levels</span>
          <span className="big">
            <CountUp value={h.levelsCompleted} />
          </span>
          <span>
            {h.outsideActivities} outside activities · {h.feedbackReceived} feedback
          </span>
        </div>
      </div>

      <div className="row" style={{ alignItems: "flex-start" }}>
        <section className="card" style={{ padding: 0, overflow: "hidden", flex: "2 1 420px" }}>
          <h2 style={{ padding: "18px 20px 0" }}>Leaderboard</h2>
          {top.length === 0 ? (
            <p className="empty" style={{ margin: "0 20px 20px" }}>
              No points yet in this period.
            </p>
          ) : (
            <div className="tablewrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Member</th>
                    <th style={{ textAlign: "right" }}>Total</th>
                    <th style={{ textAlign: "right" }}>Attend.</th>
                    <th style={{ textAlign: "right" }}>Roles</th>
                    <th style={{ textAlign: "right" }}>Awards</th>
                    <th style={{ textAlign: "right" }}>Outside</th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((l) => (
                    <tr key={l.name}>
                      <td className="num">{l.rank}</td>
                      <td>{l.name}</td>
                      <td className="num" style={{ textAlign: "right" }}>
                        <strong>{fmtPoints(l.total)}</strong>
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {fmtPoints(l.attendance)}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {fmtPoints(l.roles)}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {fmtPoints(l.awards)}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {fmtPoints(l.outside)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside className="card" style={{ flex: "1 1 260px" }}>
          <h2>Radiant Toastmaster</h2>
          {r.rtom.length === 0 ? (
            <p className="empty">Announced once the month is over.</p>
          ) : (
            <ul className="winners">
              {r.rtom.map((w) => (
                <li key={w.month}>
                  <span className="medal">
                    <Crown size={18} />
                  </span>
                  <span>
                    <strong>{w.names.join(" & ")}</strong>
                    <span className="muted small" style={{ display: "block" }}>
                      {w.month} · {w.official ? "confirmed" : "by points, not confirmed"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <h2 style={{ marginTop: 8 }}>DCP {r.dcp.yearLabel}</h2>
          <p style={{ margin: 0 }}>
            <strong>{r.dcp.goalsMet} of 10</strong> goals met.{" "}
            <span className="muted">
              {r.dcp.levels
                .filter((l) => l.reached)
                .map((l) => l.name)
                .join(", ") || "No Distinguished level yet."}
            </span>
          </p>
        </aside>
      </div>

      <section className="card" style={{ padding: 0, overflow: "hidden" }}>
        <h2 style={{ padding: "18px 20px 0" }}>Meetings</h2>
        {r.meetings.length === 0 ? (
          <p className="empty" style={{ margin: "0 20px 20px" }}>
            No meetings in this period.
          </p>
        ) : (
          <div className="tablewrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Theme</th>
                  <th style={{ textAlign: "right" }}>Present</th>
                  <th style={{ textAlign: "right" }}>Roles</th>
                  <th style={{ textAlign: "right" }}>Table topics</th>
                </tr>
              </thead>
              <tbody>
                {r.meetings.map((m) => (
                  <tr key={m.number}>
                    <td className="num">#{m.number}</td>
                    <td>{fmtDate(m.date)}</td>
                    <td>{m.type}</td>
                    <td>{m.theme ?? <span className="muted">–</span>}</td>
                    <td className="num" style={{ textAlign: "right" }}>
                      {m.present ?? <span className="muted">–</span>}
                    </td>
                    <td className="num" style={{ textAlign: "right" }}>
                      {m.roles}
                    </td>
                    <td className="num" style={{ textAlign: "right" }}>
                      {m.tableTopics}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="row" style={{ alignItems: "flex-start" }}>
        <section className="card">
          <h2>Speeches ({speeches.length})</h2>
          {speeches.length === 0 ? (
            <p className="empty">No speeches in this period.</p>
          ) : (
            <ul className="history">
              {speeches.map((s, i) => (
                <li key={i}>
                  <strong className="small">
                    #{s.meeting} · {s.person}
                  </strong>
                  <span className="muted small">
                    {[s.project, s.path, s.title && `"${s.title}"`].filter(Boolean).join(" · ") ||
                      "No project recorded"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2>Role coverage</h2>
          {r.roleCoverage.length === 0 ? (
            <p className="empty">No roles recorded.</p>
          ) : (
            <dl className="kv">
              {r.roleCoverage.map((c) => (
                <div key={c.role} style={{ display: "contents" }}>
                  <dt>{c.role}</dt>
                  <dd className="num">{c.count}</dd>
                </div>
              ))}
            </dl>
          )}
          {r.noRoles.length > 0 && (
            <div className="warnbox">
              <span>
                <strong>No role this period ({r.noRoles.length}):</strong> {r.noRoles.join(", ")}
              </span>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <h2>Member feedback</h2>
        {r.feedback.items.length === 0 ? (
          <p className="empty">No feedback in this period.</p>
        ) : (
          <p style={{ margin: 0 }}>
            {r.feedback.items.length} received ·{" "}
            {r.feedback.byCategory.map((c) => `${c.category}: ${c.count}`).join(", ")} ·{" "}
            {r.feedback.byStatus.map((s) => `${s.status}: ${s.count}`).join(", ")}
          </p>
        )}
      </section>
    </>
  );
}
