import { describe, expect, it } from "vitest";
import { computePoints, rankRows, type ClubData } from "@/server/club.server";

const rules: Record<string, number> = {
  "in_club.attendance": 1,
  "in_club.speaker": 5,
  "in_club.timer": 2.5,
  "in_club.best_performer": 3,
  "contest.chief_judge": 6,
  "outside.attended_other_club": 3,
  "outside.speaker": 5,
  "bonus.level_completion": 2.5,
};

function fixture(): ClubData {
  const meetings = [
    {
      id: 1,
      meeting_number: 240,
      meeting_date: "2026-10-04",
      theme: null,
      attendance_recorded: true,
      meeting_type: "regular" as const,
      type_label: null,
    },
    {
      id: 2,
      meeting_number: 230,
      meeting_date: "2026-08-02",
      theme: null,
      attendance_recorded: false,
      meeting_type: "regular" as const,
      type_label: null,
    },
    {
      id: 3,
      meeting_number: 200,
      meeting_date: "2026-05-01",
      theme: null,
      attendance_recorded: true,
      meeting_type: "regular" as const,
      type_label: null,
    },
  ];
  const attendance = [
    { meeting_id: 1, member_id: 1 },
    { meeting_id: 3, member_id: 1 },
  ];
  return {
    members: [],
    meetings: new Map(meetings.map((m) => [m.id, m])),
    meetingList: meetings,
    attendance,
    present: new Set(attendance.map((a) => `${a.meeting_id}|${a.member_id}`)),
    roles: [
      {
        id: 1,
        meeting_id: 1,
        member_id: 1,
        role: "speaker",
        slot: 1,
        guest_name: null,
        project_code: "L1P2",
        path_name: null,
        speech_title: null,
      },
      // Member 2 holds a role but isn't marked present at a meeting with attendance taken: not counted.
      {
        id: 2,
        meeting_id: 1,
        member_id: 2,
        role: "timer",
        slot: null,
        guest_name: null,
        project_code: null,
        path_name: null,
        speech_title: null,
      },
      // Old imported meeting without attendance: counted anyway.
      {
        id: 3,
        meeting_id: 2,
        member_id: 2,
        role: "timer",
        slot: null,
        guest_name: null,
        project_code: null,
        path_name: null,
        speech_title: null,
      },
      {
        id: 4,
        meeting_id: 1,
        member_id: 1,
        role: "chief_judge",
        slot: null,
        guest_name: null,
        project_code: null,
        path_name: null,
        speech_title: null,
      },
      // Before the term: ignored.
      {
        id: 5,
        meeting_id: 3,
        member_id: 1,
        role: "speaker",
        slot: null,
        guest_name: null,
        project_code: null,
        path_name: null,
        speech_title: null,
      },
    ],
    awards: [
      { meeting_id: 1, member_id: 1, guest_name: null, award: "best_speaker", award_label: null },
    ],
    outside: [
      {
        id: 1,
        member_id: 2,
        activity_date: "2026-10-10",
        activity_type: "attended_other_club",
        club_name: "X",
        description: null,
        is_offline: true,
        points_override: null,
      },
      {
        id: 2,
        member_id: 2,
        activity_date: "2026-10-11",
        activity_type: "speaker",
        club_name: "Y",
        description: null,
        is_offline: false,
        points_override: null,
      },
      {
        id: 3,
        member_id: 2,
        activity_date: "2026-10-12",
        activity_type: "speaker",
        club_name: "Z",
        description: null,
        is_offline: true,
        points_override: "4.5",
      },
    ],
    levels: [{ id: 1, member_id: 1, level: 1, path_name: null, completed_on: "2026-10-20" }],
    rules,
    adjustments: [
      { member_id: 2, month_key: "2026-08", points: "-1", reason: "Reconciled to RTOM sheet" },
    ],
    rtomOfficial: [],
  };
}

describe("computePoints (same rules as the Floot app)", () => {
  const result = computePoints(fixture(), "2026-07", "2026-12");

  it("adds attendance, roles, awards, contest roles and level completions", () => {
    // 1 attendance + 5 speech + 6 chief judge + 3 best performer + 2.5 level
    expect(result.byMemberMonth.get("1|2026-10")?.total).toBe(17.5);
  });

  it("skips months outside the range", () => {
    expect(result.byMemberMonth.get("1|2026-05")).toBeUndefined();
  });

  it("does not count a role when the member wasn't marked present, and reports it", () => {
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]?.memberId).toBe(2);
  });

  it("counts roles at meetings without attendance taken, plus adjustments", () => {
    expect(result.byMemberMonth.get("2|2026-08")?.total).toBe(1.5);
  });

  it("ignores online outside activity and honours a points override", () => {
    expect(result.byMemberMonth.get("2|2026-10")?.total).toBe(7.5);
  });

  it("ranks ties the same (1, 2, 2, 4)", () => {
    expect(
      rankRows([{ total: 9 }, { total: 5 }, { total: 5 }, { total: 1 }]).map((r) => r.rank),
    ).toEqual([1, 2, 2, 4]);
  });
});
