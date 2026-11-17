// Builds the branded PDF report in the browser and downloads it. Ported from the Floot app
// with the ATM Rise bright palette. Loaded on demand from the Reports page.
import { jsPDF } from "jspdf";
import * as autoTableModule from "jspdf-autotable";
import type { ReportData } from "../planner.functions";

type AutoTableFn = (doc: jsPDF, options: Record<string, unknown>) => void;
// The package's default export is nested differently depending on the bundler, so find the function.
const autoTable: AutoTableFn = (() => {
  const m = autoTableModule as unknown as { default?: unknown; autoTable?: unknown };
  const d = m.default as { default?: unknown; autoTable?: unknown } | AutoTableFn | undefined;
  if (typeof d === "function") return d as AutoTableFn;
  if (typeof m.autoTable === "function") return m.autoTable as AutoTableFn;
  if (d && typeof d.default === "function") return d.default as AutoTableFn;
  if (d && typeof d.autoTable === "function") return d.autoTable as AutoTableFn;
  throw new Error("PDF table plugin failed to load");
})();

type RGB = [number, number, number];
const NAVY: RGB = [8, 47, 122];
const BLUE: RGB = [11, 85, 199];
const GOLD: RGB = [245, 179, 1];
const INK: RGB = [11, 34, 57];
const MUTED: RGB = [75, 93, 112];
const STRIPE: RGB = [244, 247, 251];
const LINE: RGB = [220, 229, 239];
const M = 14; // page margin (mm)

/** The PDF's built-in fonts only cover Western characters; swap or drop the rest. */
function clean(value: unknown): string {
  return (
    String(value ?? "")
      .replace(/[–—]/g, "-")
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/•/g, "-")
      .replace(/™/g, "")
      // eslint-disable-next-line no-control-regex
      .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, "")
      .replace(/\s+\n/g, "\n")
      .trim()
  );
}
const pts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const day = (iso: string | null) =>
  iso
    ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "-";

export function downloadReportPdf(r: ReportData) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  let y = 0;

  // Header band
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 30, "F");
  doc.setFillColor(...BLUE);
  doc.rect(W * 0.55, 0, W * 0.45, 30, "F");
  doc.setFillColor(...GOLD);
  doc.rect(0, 30, W, 1.4, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("ATM Rise", M, 15);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("Anurag Toastmasters Club - VP Education report", M, 22);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(clean(r.periodLabel), W - M, 15, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Generated ${day(r.generatedAt)}`, W - M, 22, { align: "right" });
  y = 41;

  const ensure = (space: number) => {
    if (y + space > H - 18) {
      doc.addPage();
      y = 18;
    }
  };
  const section = (title: string) => {
    ensure(16);
    doc.setTextColor(...NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(title, M, y);
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.8);
    doc.line(M, y + 1.8, M + 22, y + 1.8);
    y += 7;
  };
  const paragraph = (text: string) => {
    doc.setTextColor(...MUTED);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const lines = doc.splitTextToSize(clean(text), W - 2 * M) as string[];
    ensure(lines.length * 4.2 + 2);
    doc.text(lines, M, y);
    y += lines.length * 4.2 + 3;
  };
  const table = (
    head: string[],
    body: (string | number)[][],
    opts: { widths?: Record<number, number> } = {},
  ) => {
    if (body.length === 0) {
      paragraph("Nothing recorded for this period.");
      return;
    }
    autoTable(doc, {
      startY: y,
      head: [head],
      body: body.map((row) => row.map((c) => clean(c))),
      margin: { left: M, right: M, top: 18, bottom: 18 },
      styles: {
        font: "helvetica",
        fontSize: 8.5,
        cellPadding: 1.8,
        textColor: INK,
        lineColor: LINE,
        lineWidth: 0.1,
      },
      headStyles: { fillColor: BLUE, textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: STRIPE },
      columnStyles: Object.fromEntries(
        Object.entries(opts.widths ?? {}).map(([k, w]) => [k, { cellWidth: w }]),
      ),
    });
    y = ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY ?? y) + 8;
  };

  // Headline numbers
  const h = r.headline;
  const tiles: [string, string][] = [
    [String(h.meetings), "meetings"],
    [h.averageAttendance === null ? "-" : pts(h.averageAttendance), "average attendance"],
    [String(h.speeches), "speeches"],
    [String(h.rolesFilled), "roles filled"],
    [String(h.levelsCompleted), "levels completed"],
    [String(h.outsideActivities), "outside activities"],
    [`${h.membersWithPoints}/${h.activeMembers}`, "members with points"],
    [String(h.feedbackReceived), "feedback received"],
  ];
  const tileW = (W - 2 * M - 3 * 4) / 4;
  tiles.forEach(([value, label], i) => {
    const x = M + (i % 4) * (tileW + 4);
    const ty = y + Math.floor(i / 4) * 20;
    doc.setFillColor(228, 238, 252);
    doc.roundedRect(x, ty, tileW, 16, 2, 2, "F");
    doc.setTextColor(...NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(value, x + 4, ty + 8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(label, x + 4, ty + 13);
  });
  y += 46;

  section("Radiant Toastmaster of the Month");
  if (r.rtom.length === 0) paragraph("Announced once the month is over.");
  else
    table(
      ["Month", "Winner", "Status"],
      r.rtom.map((w) => [
        w.month,
        w.names.join(" & "),
        w.official ? "Confirmed" : "By points, not confirmed",
      ]),
    );

  section("Leaderboard");
  const top = r.leaderboard.filter((l) => l.total > 0);
  table(
    ["#", "Member", "Total", "Attend.", "Roles", "Awards", "Outside", "Levels"],
    top.map((l) => [
      l.rank,
      l.name,
      pts(l.total),
      pts(l.attendance),
      pts(l.roles),
      pts(l.awards),
      pts(l.outside),
      pts(l.levels + l.adjustments),
    ]),
    { widths: { 0: 10, 1: 58 } },
  );
  if (r.leaderboard.length > top.length)
    paragraph(`${r.leaderboard.length - top.length} active members have no points in this period.`);

  section("Meetings");
  table(
    ["#", "Date", "Type", "Theme", "Present", "Roles", "Table topics"],
    r.meetings.map((m) => [
      m.number,
      day(m.date),
      m.type,
      m.theme ?? "-",
      m.present ?? "Not taken",
      m.roles,
      m.tableTopics,
    ]),
    { widths: { 0: 12, 1: 24, 3: 52 } },
  );

  section("Attendance by member");
  table(
    ["Member", "Meetings attended", "Meetings with attendance taken"],
    r.memberAttendance.map((a) => [a.member, a.attended, a.recordedMeetings]),
  );

  section("Role coverage");
  table(
    ["Role", "Times filled"],
    r.roleCoverage.map((c) => [c.role, c.count]),
  );
  if (r.noRoles.length)
    paragraph(`No role this period (${r.noRoles.length}): ${r.noRoles.join(", ")}.`);

  section("Speeches");
  table(
    ["#", "Date", "Speaker", "Project", "Pathway", "Title"],
    r.roles
      .filter((x) => x.role === "Speaker")
      .map((s) => [
        s.meeting,
        day(s.date),
        s.person,
        s.project ?? "-",
        s.path ?? "-",
        s.title ?? "-",
      ]),
    { widths: { 0: 12, 1: 24 } },
  );

  section("Best performers");
  table(
    ["#", "Date", "Award", "Winner"],
    r.awards.map((a) => [a.meeting, day(a.date), a.award, a.person]),
    { widths: { 0: 12, 1: 24 } },
  );

  section("Levels completed");
  table(
    ["Date", "Member", "Level", "Pathway"],
    r.levels.map((l) => [day(l.date), l.member, `Level ${l.level}`, l.path ?? "-"]),
  );

  section("Outside the club");
  table(
    ["Date", "Member", "Activity", "Club", "In person"],
    r.outside.map((o) => [
      day(o.date),
      o.member,
      o.activity,
      o.club ?? "-",
      o.inPerson ? "Yes" : "No (no points)",
    ]),
  );

  section(`Distinguished Club Program ${clean(r.dcp.yearLabel)}`);
  paragraph(
    `${r.dcp.goalsMet} of 10 goals met. ${
      r.dcp.levels
        .filter((l) => l.reached)
        .map((l) => l.name)
        .join(", ") || "No Distinguished level reached yet."
    }`,
  );
  table(
    ["Goal", "What", "Progress", "Met"],
    r.dcp.goals.map((g) => [
      g.goal,
      g.title,
      g.progress ? `${g.progress.current}/${g.progress.target}` : "Manual",
      g.met ? "Yes" : "No",
    ]),
    { widths: { 0: 14, 2: 22, 3: 14 } },
  );

  section("Member feedback");
  paragraph(
    r.feedback.items.length === 0
      ? "No feedback received in this period."
      : `${r.feedback.items.length} received. ${r.feedback.byCategory
          .map((c) => `${c.category}: ${c.count}`)
          .join(
            ", ",
          )}. Status: ${r.feedback.byStatus.map((s) => `${s.status}: ${s.count}`).join(", ")}.`,
  );
  if (r.feedback.items.length) {
    table(
      ["Date", "Type", "From", "Status", "Message", "Reply"],
      r.feedback.items.map((f) => [
        day(f.date),
        f.category,
        f.author,
        f.status,
        f.message,
        f.reply ?? "-",
      ]),
      { widths: { 0: 20, 1: 20, 2: 24, 3: 18 } },
    );
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text("ATM Rise - for Anurag Toastmasters Club members and officers only.", M, H - 8);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 8, { align: "right" });
  }

  doc.save(`ATM-Rise-report-${r.period}.pdf`);
}
