// Raw data for the period, one sheet per table, downloaded as .xlsx. Ported from the Floot app.
import * as XLSX from "xlsx";
import type { ReportData } from "../planner.functions";

type Row = Record<string, string | number | null>;

function addSheet(wb: XLSX.WorkBook, name: string, rows: Row[]) {
  const ws = rows.length
    ? XLSX.utils.json_to_sheet(rows)
    : XLSX.utils.aoa_to_sheet([["Nothing recorded for this period"]]);
  const first = rows[0];
  if (first) {
    ws["!cols"] = Object.keys(first).map((k) => ({
      wch: Math.min(60, Math.max(k.length, ...rows.map((r) => String(r[k] ?? "").length)) + 2),
    }));
  }
  XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
}

export function downloadReportExcel(r: ReportData) {
  const wb = XLSX.utils.book_new();
  addSheet(wb, "Summary", [
    { Item: "Period", Value: r.periodLabel },
    { Item: "From", Value: r.from },
    { Item: "To", Value: r.to },
    { Item: "Meetings", Value: r.headline.meetings },
    { Item: "Average attendance", Value: r.headline.averageAttendance },
    { Item: "Speeches", Value: r.headline.speeches },
    { Item: "Roles filled", Value: r.headline.rolesFilled },
    { Item: "Levels completed", Value: r.headline.levelsCompleted },
    { Item: "Outside activities", Value: r.headline.outsideActivities },
    {
      Item: "Members with points",
      Value: `${r.headline.membersWithPoints} of ${r.headline.activeMembers}`,
    },
    { Item: "Feedback received", Value: r.headline.feedbackReceived },
    { Item: "DCP goals met", Value: `${r.dcp.goalsMet} of 10 (${r.dcp.yearLabel})` },
    ...r.rtom.map((w) => ({
      Item: `Radiant Toastmaster, ${w.month}`,
      Value: `${w.names.join(" & ")}${w.official ? "" : " (by points, not confirmed)"}`,
    })),
  ]);
  addSheet(
    wb,
    "Leaderboard",
    r.leaderboard.map((l) => ({
      Rank: l.rank,
      Member: l.name,
      Total: l.total,
      Attendance: l.attendance,
      Roles: l.roles,
      Awards: l.awards,
      "Outside club": l.outside,
      Levels: l.levels,
      Adjustments: l.adjustments,
    })),
  );
  addSheet(
    wb,
    "Meetings",
    r.meetings.map((m) => ({
      Meeting: m.number,
      Date: m.date,
      Type: m.type,
      Theme: m.theme,
      Present: m.present,
      Roles: m.roles,
      "Table topics": m.tableTopics,
    })),
  );
  addSheet(
    wb,
    "Attendance",
    r.attendance.map((a) => ({ Meeting: a.meeting, Date: a.date, Member: a.member })),
  );
  addSheet(
    wb,
    "Attendance by member",
    r.memberAttendance.map((a) => ({
      Member: a.member,
      Attended: a.attended,
      "Meetings with attendance": a.recordedMeetings,
    })),
  );
  addSheet(
    wb,
    "Roles",
    r.roles.map((x) => ({
      Meeting: x.meeting,
      Date: x.date,
      Role: x.role,
      Slot: x.slot,
      Person: x.person,
      Guest: x.guest ? "Yes" : "No",
      Project: x.project,
      Pathway: x.path,
      Title: x.title,
    })),
  );
  addSheet(
    wb,
    "Speeches",
    r.roles
      .filter((x) => x.role === "Speaker")
      .map((x) => ({
        Meeting: x.meeting,
        Date: x.date,
        Speaker: x.person,
        Project: x.project,
        Pathway: x.path,
        Title: x.title,
      })),
  );
  addSheet(
    wb,
    "Best performers",
    r.awards.map((a) => ({ Meeting: a.meeting, Date: a.date, Award: a.award, Winner: a.person })),
  );
  addSheet(
    wb,
    "Outside club",
    r.outside.map((o) => ({
      Date: o.date,
      Member: o.member,
      Activity: o.activity,
      Club: o.club,
      "In person": o.inPerson ? "Yes" : "No",
      Note: o.note,
    })),
  );
  addSheet(
    wb,
    "Levels",
    r.levels.map((l) => ({ Date: l.date, Member: l.member, Level: l.level, Pathway: l.path })),
  );
  addSheet(
    wb,
    "Role coverage",
    r.roleCoverage.map((c) => ({ Role: c.role, "Times filled": c.count })),
  );
  addSheet(
    wb,
    "No role this period",
    r.noRoles.map((n) => ({ Member: n })),
  );
  addSheet(
    wb,
    "DCP",
    r.dcp.goals.map((g) => ({
      Goal: g.goal,
      Area: g.area,
      What: g.title,
      Progress: g.progress ? `${g.progress.current}/${g.progress.target}` : "Manual",
      Met: g.met ? "Yes" : "No",
    })),
  );
  addSheet(
    wb,
    "Feedback",
    r.feedback.items.map((f) => ({
      Date: f.date,
      Type: f.category,
      From: f.author,
      Status: f.status,
      Message: f.message,
      Reply: f.reply,
    })),
  );
  XLSX.writeFile(wb, `ATM-Rise-data-${r.period}.xlsx`);
}
