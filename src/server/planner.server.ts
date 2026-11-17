// Server-only: Meeting planner, club calendar, check-ins, feedback inbox, reports and the
// admin controls for Radiant Toastmaster and DCP. Ported from the Floot app.
import {
  TERM_START_MONTH,
  atLeast,
  awardLabel,
  currentMonthKey,
  feedbackCategoryLabel,
  feedbackStatusLabel,
  meetingTypeLabel,
  monthName,
  outsideLabel,
  roleLabel,
  termMonths,
  todayIst,
} from "@/lib/club/labels";
import type {
  AppUser,
  CalendarKind,
  MeetingRole,
  MeetingType,
  PlanStatus,
  PointsItem,
} from "@/lib/club/types";
import {
  ClubError,
  activeRankedIds,
  computePoints,
  db,
  loadClubData,
  logActivity,
  q,
  rankRows,
  requireLevel,
  resolveRtomWinners,
  type ClubData,
} from "./club.server";

const MS_DAY = 86400000;
const toTime = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const daysBetween = (later: string, earlier: string) =>
  Math.round((toTime(later) - toTime(earlier)) / MS_DAY);
const addDays = (iso: string, n: number) =>
  new Date(toTime(iso) + n * MS_DAY).toISOString().slice(0, 10);
/** Calendar day in India for a stored timestamp. */
const istDay = (ts: string) => new Date(Date.parse(ts) + 5.5 * 3600000).toISOString().slice(0, 10);
const round = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- member activity

export interface MemberActivity {
  id: number;
  fullName: string;
  displayName: string;
  phone: string | null;
  speakingOptOut: boolean;
  optOutNote: string | null;
  interestNote: string | null;
  lastAttended: string | null;
  lastRole: string | null;
  daysSinceActive: number | null;
  daysSinceLastRole: number | null;
  totalRoles: number;
  termRoles: number;
  speeches: number;
  isNew: boolean;
  roleHistory: Partial<Record<MeetingRole, { count: number; lastDaysAgo: number | null }>>;
}

/** Activity for every active member, worked out from the club data. The demo account is left out. */
export function loadMemberActivity(data: ClubData): MemberActivity[] {
  const today = todayIst();
  const termStart = `${TERM_START_MONTH}-01`;
  const dateOf = (meetingId: number) => data.meetings.get(meetingId)?.meeting_date ?? null;
  return data.members
    .filter((m) => m.status === "active" && !m.is_demo)
    .map((m) => {
      const mine = data.roles
        .filter((r) => r.member_id === m.id)
        .map((r) => ({ ...r, date: dateOf(r.meeting_id) }))
        .filter((r): r is typeof r & { date: string } => !!r.date && r.date <= today);
      const attended = data.attendance
        .filter((a) => a.member_id === m.id)
        .map((a) => dateOf(a.meeting_id))
        .filter((d): d is string => !!d && d <= today)
        .sort();
      const roleDates = mine
        .filter((r) => r.role !== "table_topic")
        .map((r) => r.date)
        .sort();
      const allDates = [...mine.map((r) => r.date), ...attended].sort();
      const lastRole = roleDates.at(-1) ?? null;
      const lastAttended = attended.at(-1) ?? null;
      const lastActive = allDates.at(-1) ?? null;
      const firstSeen = allDates[0] ?? null;

      const roleHistory: MemberActivity["roleHistory"] = {};
      for (const r of mine) {
        const e = roleHistory[r.role] ?? { count: 0, lastDaysAgo: null };
        e.count += 1;
        const ago = daysBetween(today, r.date);
        e.lastDaysAgo = e.lastDaysAgo === null ? ago : Math.min(e.lastDaysAgo, ago);
        roleHistory[r.role] = e;
      }
      const totalRoles = roleDates.length;
      const joinedRecently = m.joined_on ? daysBetween(today, m.joined_on) <= 90 : false;
      const firstSeenRecently =
        !m.joined_on && firstSeen ? daysBetween(today, firstSeen) <= 75 : false;
      return {
        id: m.id,
        fullName: m.full_name,
        displayName: m.display_name,
        phone: m.phone,
        speakingOptOut: m.speaking_opt_out,
        optOutNote: m.opt_out_note,
        interestNote: m.interest_note,
        lastAttended,
        lastRole,
        daysSinceActive: lastActive ? daysBetween(today, lastActive) : null,
        daysSinceLastRole: lastRole ? daysBetween(today, lastRole) : null,
        totalRoles,
        termRoles: roleDates.filter((d) => d >= termStart).length,
        speeches: mine.filter((r) => r.role === "speaker").length,
        isNew: joinedRecently || firstSeenRecently || totalRoles <= 2,
        roleHistory,
      };
    });
}

// ---------------------------------------------------------------- plans

interface PlanRow {
  id: number;
  meeting_number: number | null;
  plan_date: string;
  start_time: string | null;
  meeting_type: MeetingType;
  type_label: string | null;
  theme: string | null;
  venue: string | null;
  status: PlanStatus;
  notes: string | null;
}
const planOut = (p: PlanRow) => ({
  id: p.id,
  meetingNumber: p.meeting_number,
  date: p.plan_date,
  startTime: p.start_time,
  meetingType: p.meeting_type,
  typeLabel: p.type_label,
  theme: p.theme,
  venue: p.venue,
  status: p.status,
  notes: p.notes,
});

async function maxMeetingNumbers() {
  const [m, p] = await Promise.all([
    q<{ meeting_number: number }[]>(
      db()
        .from("meetings")
        .select("meeting_number")
        .order("meeting_number", { ascending: false })
        .limit(1),
    ),
    q<{ meeting_number: number }[]>(
      db()
        .from("meeting_plans")
        .select("meeting_number")
        .neq("status", "cancelled")
        .not("meeting_number", "is", null)
        .order("meeting_number", { ascending: false })
        .limit(1),
    ),
  ]);
  return Math.max(m[0]?.meeting_number ?? 0, p[0]?.meeting_number ?? 0);
}

/** Everything the Meeting Planner page needs in one call (VP-Ed team). */
export async function plannerOverview(user: AppUser) {
  requireLevel(user, "editor");
  const today = todayIst();
  const [plans, planRoles, calendar, meetings, interests, queue, notes, maxNumber] =
    await Promise.all([
      q<PlanRow[]>(
        db()
          .from("meeting_plans")
          .select("*")
          .or(`plan_date.gte.${addDays(today, -45)},status.in.(draft,confirmed)`)
          .order("plan_date"),
      ),
      q<{ plan_id: number; member_id: number | null; guest_name: string | null }[]>(
        db().from("plan_roles").select("plan_id, member_id, guest_name"),
      ),
      q<
        {
          id: number;
          title: string;
          kind: CalendarKind;
          start_date: string;
          end_date: string;
          notes: string | null;
        }[]
      >(
        db()
          .from("club_calendar")
          .select("id, title, kind, start_date, end_date, notes")
          .gte("end_date", addDays(today, -120))
          .order("start_date"),
      ),
      q<{ meeting_number: number; meeting_date: string | null }[]>(
        db()
          .from("meetings")
          .select("meeting_number, meeting_date")
          .gte("meeting_date", addDays(today, -60)),
      ),
      q<
        {
          role: MeetingRole;
          members: { id: number; display_name: string; status: string } | null;
        }[]
      >(
        db()
          .from("role_interests")
          .select("role, members!inner(id, display_name, status)")
          .eq("members.status", "active"),
      ),
      q<
        {
          id: number;
          member_id: number;
          project_code: string | null;
          path_name: string | null;
          speech_title: string | null;
          preferred: string | null;
          status: "waiting" | "scheduled";
          created_at: string;
          members: { full_name: string } | null;
          meeting_plans: { plan_date: string } | null;
        }[]
      >(
        db()
          .from("speech_requests")
          .select(
            "id, member_id, project_code, path_name, speech_title, preferred, status, created_at, members(full_name), meeting_plans(plan_date)",
          )
          .in("status", ["waiting", "scheduled"])
          .order("created_at"),
      ),
      q<{ id: number; display_name: string; interest_note: string }[]>(
        db()
          .from("members")
          .select("id, display_name, interest_note")
          .eq("status", "active")
          .eq("is_demo", false)
          .not("interest_note", "is", null),
      ),
      maxMeetingNumbers(),
    ]);

  const byRole = new Map<MeetingRole, { id: number; name: string }[]>();
  for (const i of interests) {
    if (!i.members) continue;
    const list = byRole.get(i.role) ?? [];
    list.push({ id: i.members.id, name: i.members.display_name });
    byRole.set(i.role, list);
  }
  const taken = [
    ...meetings
      .filter((m) => m.meeting_date)
      .map((m) => ({ date: m.meeting_date!, label: `Meeting #${m.meeting_number}` })),
    ...plans
      .filter((p) => p.status === "draft" || p.status === "confirmed")
      .map((p) => ({
        date: p.plan_date,
        label: p.meeting_number ? `Planned meeting #${p.meeting_number}` : "A planned meeting",
      })),
  ];

  return {
    today,
    plans: plans.map((p) => {
      const roles = planRoles.filter((r) => r.plan_id === p.id);
      return {
        ...planOut(p),
        roleCount: roles.length,
        filledCount: roles.filter((r) => r.member_id || r.guest_name).length,
      };
    }),
    calendar: calendar.map((c) => ({
      id: c.id,
      title: c.title,
      kind: c.kind,
      startDate: c.start_date,
      endDate: c.end_date,
      notes: c.notes,
    })),
    taken,
    nextMeetingNumber: maxNumber + 1,
    interestBoard: [...byRole.entries()].map(([role, members]) => ({
      role,
      members: members.sort((a, b) => a.name.localeCompare(b.name)),
    })),
    speechQueue: queue.map((r) => ({
      id: r.id,
      memberId: r.member_id,
      memberName: r.members?.full_name ?? "Member",
      projectCode: r.project_code,
      pathName: r.path_name,
      speechTitle: r.speech_title,
      preferred: r.preferred,
      status: r.status,
      waitingDays: Math.max(0, daysBetween(today, istDay(r.created_at))),
      planDate: r.meeting_plans?.plan_date ?? null,
    })),
    interestNotes: notes.map((n) => ({
      memberId: n.id,
      name: n.display_name,
      note: n.interest_note,
    })),
  };
}

/** One planned meeting with its roles and everything the Role Planner scores. */
export async function planDetail(user: AppUser, planId: number) {
  requireLevel(user, "editor");
  const plans = await q<PlanRow[]>(
    db().from("meeting_plans").select("*").eq("id", planId).limit(1),
  );
  const plan = plans[0];
  if (!plan) throw new ClubError("That planned meeting was not found.");
  const today = todayIst();
  const [roles, data, interests, requests] = await Promise.all([
    q<
      {
        id: number;
        role: MeetingRole;
        slot: number | null;
        member_id: number | null;
        guest_name: string | null;
        members: { display_name: string } | null;
      }[]
    >(
      db()
        .from("plan_roles")
        .select("id, role, slot, member_id, guest_name, members(display_name)")
        .eq("plan_id", planId)
        .order("sort_order")
        .order("id"),
    ),
    loadClubData(),
    q<{ member_id: number; role: MeetingRole }[]>(
      db().from("role_interests").select("member_id, role"),
    ),
    q<
      {
        id: number;
        member_id: number;
        project_code: string | null;
        path_name: string | null;
        speech_title: string | null;
        created_at: string;
      }[]
    >(
      db()
        .from("speech_requests")
        .select("id, member_id, project_code, path_name, speech_title, created_at")
        .or(`status.eq.waiting,and(status.eq.scheduled,plan_id.eq.${planId})`)
        .order("created_at"),
    ),
  ]);

  const candidates = loadMemberActivity(data).map((a) => {
    const req = requests.find((r) => r.member_id === a.id);
    return {
      id: a.id,
      name: a.displayName,
      phone: a.phone,
      speakingOptOut: a.speakingOptOut,
      optOutNote: a.optOutNote,
      isNew: a.isNew,
      daysSinceActive: a.daysSinceActive,
      daysSinceLastRole: a.daysSinceLastRole,
      totalRoles: a.totalRoles,
      termRoles: a.termRoles,
      speeches: a.speeches,
      roleHistory: a.roleHistory,
      interests: interests.filter((i) => i.member_id === a.id).map((i) => i.role),
      interestNote: a.interestNote,
      speechRequest: req
        ? {
            id: req.id,
            projectCode: req.project_code,
            pathName: req.path_name,
            speechTitle: req.speech_title,
            waitingDays: Math.max(0, daysBetween(today, istDay(req.created_at))),
          }
        : null,
    };
  });
  const speechDetails: Record<
    number,
    { projectCode: string | null; pathName: string | null; speechTitle: string | null }
  > = {};
  for (const r of requests)
    speechDetails[r.member_id] ??= {
      projectCode: r.project_code,
      pathName: r.path_name,
      speechTitle: r.speech_title,
    };

  const filled = roles.filter((r) => r.member_id || r.guest_name).length;
  return {
    plan: { ...planOut(plan), roleCount: roles.length, filledCount: filled },
    roles: roles.map((r) => ({
      id: r.id,
      role: r.role,
      slot: r.slot,
      memberId: r.member_id,
      memberName: r.members?.display_name ?? null,
      guestName: r.guest_name,
    })),
    candidates,
    speechDetails,
  };
}

const STATUS_WORDS: Record<PlanStatus, string> = {
  draft: "back to draft",
  confirmed: "confirmed",
  held: "marked as held",
  cancelled: "cancelled",
};

export type PlanSaveInput =
  | {
      action: "create_many";
      plans: {
        date: string;
        startTime: string | null;
        meetingType: MeetingType;
        typeLabel: string | null;
        venue: string | null;
      }[];
    }
  | {
      action: "update";
      planId: number;
      meetingNumber: number | null;
      date: string;
      startTime: string | null;
      meetingType: MeetingType;
      typeLabel: string | null;
      theme: string | null;
      venue: string | null;
      notes: string | null;
    }
  | { action: "set_status"; planId: number; status: PlanStatus }
  | {
      action: "set_roles";
      planId: number;
      roles: {
        role: MeetingRole;
        slot: number | null;
        memberId: number | null;
        guestName: string | null;
      }[];
    }
  | { action: "delete"; planId: number };

async function planLabel(planId: number) {
  const rows = await q<{ meeting_number: number | null; plan_date: string }[]>(
    db().from("meeting_plans").select("meeting_number, plan_date").eq("id", planId).limit(1),
  );
  const p = rows[0];
  if (!p) throw new ClubError("That planned meeting was not found.");
  return p.meeting_number
    ? `planned meeting #${p.meeting_number}`
    : `the meeting planned for ${p.plan_date}`;
}

/** Sends speakers on a plan back to the queue, or marks them done. */
async function releaseSpeeches(planId: number, to: "waiting" | "done") {
  await q(
    db()
      .from("speech_requests")
      .update(
        to === "waiting"
          ? { status: "waiting", plan_id: null, updated_at: new Date().toISOString() }
          : { status: "done", updated_at: new Date().toISOString() },
      )
      .eq("plan_id", planId)
      .eq("status", "scheduled"),
  );
}

export async function savePlan(
  user: AppUser,
  input: PlanSaveInput,
): Promise<{ summary: string; planIds?: number[] }> {
  requireLevel(user, "editor");
  const now = () => new Date().toISOString();
  switch (input.action) {
    case "create_many": {
      // Number new meetings after the highest held or planned number, in date order.
      let next = (await maxMeetingNumbers()) + 1;
      const sorted = [...input.plans].sort((a, b) => a.date.localeCompare(b.date));
      const rows = await q<{ id: number }[]>(
        db()
          .from("meeting_plans")
          .insert(
            sorted.map((p) => ({
              meeting_number: next++,
              plan_date: p.date,
              start_time: p.startTime,
              meeting_type: p.meetingType,
              type_label: p.typeLabel,
              venue: p.venue,
              created_by: user.id,
            })),
          )
          .select("id"),
      );
      const summary = `Planned ${sorted.length} meeting${sorted.length === 1 ? "" : "s"}: ${sorted.map((p) => p.date).join(", ")}`;
      await logActivity(user, { action: "plans_created", entity: "plan", summary });
      return { summary, planIds: rows.map((r) => r.id) };
    }
    case "update": {
      await planLabel(input.planId);
      if (input.meetingNumber) {
        const clash = await q<{ id: number }[]>(
          db()
            .from("meeting_plans")
            .select("id")
            .eq("meeting_number", input.meetingNumber)
            .neq("id", input.planId)
            .neq("status", "cancelled")
            .limit(1),
        );
        if (clash.length)
          throw new ClubError(`Another planned meeting already uses #${input.meetingNumber}.`);
      }
      await q(
        db()
          .from("meeting_plans")
          .update({
            meeting_number: input.meetingNumber,
            plan_date: input.date,
            start_time: input.startTime,
            meeting_type: input.meetingType,
            type_label: input.typeLabel,
            theme: input.theme,
            venue: input.venue,
            notes: input.notes,
            updated_at: now(),
          })
          .eq("id", input.planId),
      );
      const summary = `Updated the details of ${input.meetingNumber ? `planned meeting #${input.meetingNumber}` : "a planned meeting"}`;
      await logActivity(user, {
        action: "plan_updated",
        entity: "plan",
        entityId: input.planId,
        summary,
      });
      return { summary };
    }
    case "set_status": {
      const label = await planLabel(input.planId);
      await q(
        db()
          .from("meeting_plans")
          .update({ status: input.status, updated_at: now() })
          .eq("id", input.planId),
      );
      if (input.status === "cancelled") await releaseSpeeches(input.planId, "waiting");
      if (input.status === "held") await releaseSpeeches(input.planId, "done");
      const summary = `${label[0]!.toUpperCase()}${label.slice(1)} ${STATUS_WORDS[input.status]}`;
      await logActivity(user, {
        action: "plan_status",
        entity: "plan",
        entityId: input.planId,
        summary,
      });
      return { summary };
    }
    case "set_roles": {
      const label = await planLabel(input.planId);
      const filled = input.roles.filter((r) => r.memberId || r.guestName).length;
      const summary = `Saved roles for ${label}: ${filled} of ${input.roles.length} filled`;
      const { error } = await db().rpc("save_plan_roles", {
        p_plan_id: input.planId,
        p_roles: input.roles,
        p_actor_id: user.id,
        p_actor_label: user.displayName,
        p_summary: summary,
      });
      if (error) {
        console.error("[save_plan_roles]", error);
        throw new ClubError(
          error.code === "P0001" || error.code === "P0002"
            ? error.message
            : "Couldn't save the roles. Please try again.",
        );
      }
      return { summary };
    }
    case "delete": {
      const label = await planLabel(input.planId);
      await releaseSpeeches(input.planId, "waiting");
      await q(db().from("meeting_plans").delete().eq("id", input.planId));
      const summary = `Deleted ${label}`;
      await logActivity(user, {
        action: "plan_deleted",
        entity: "plan",
        entityId: input.planId,
        summary,
      });
      return { summary };
    }
  }
}

// ---------------------------------------------------------------- club calendar

export type CalendarSaveInput =
  | { action: "delete"; id: number }
  | {
      action: "save";
      id: number | null;
      title: string;
      kind: CalendarKind;
      startDate: string;
      endDate: string;
      notes: string | null;
    };

export async function saveCalendar(user: AppUser, input: CalendarSaveInput) {
  requireLevel(user, "editor");
  if (input.action === "delete") {
    const rows = await q<{ title: string }[]>(
      db().from("club_calendar").delete().eq("id", input.id).select("title"),
    );
    if (!rows[0]) throw new ClubError("That calendar entry was not found.");
    const summary = `Removed "${rows[0].title}" from the club calendar`;
    await logActivity(user, {
      action: "calendar_removed",
      entity: "calendar",
      entityId: input.id,
      summary,
    });
    return { summary };
  }
  if (input.endDate < input.startDate)
    throw new ClubError("The end date can't be before the start date.");
  const values = {
    title: input.title,
    kind: input.kind,
    start_date: input.startDate,
    end_date: input.endDate,
    notes: input.notes || null,
  };
  if (input.id) {
    const rows = await q<{ id: number }[]>(
      db().from("club_calendar").update(values).eq("id", input.id).select("id"),
    );
    if (!rows[0]) throw new ClubError("That calendar entry was not found.");
  } else {
    await q(db().from("club_calendar").insert(values));
  }
  const summary = `${input.id ? "Updated" : "Added"} "${input.title}" (${input.startDate}${input.endDate !== input.startDate ? ` to ${input.endDate}` : ""}) in the club calendar`;
  await logActivity(user, {
    action: "calendar_saved",
    entity: "calendar",
    entityId: input.id,
    summary,
  });
  return { summary };
}

// ---------------------------------------------------------------- check-ins

/** Members who haven't come to a meeting or taken a role in a while. */
export async function checkins(user: AppUser, days: number | null) {
  requireLevel(user, "editor");
  const threshold = days ?? 21;
  const [data, next] = await Promise.all([
    loadClubData(),
    q<{ plan_date: string; meeting_number: number | null }[]>(
      db()
        .from("meeting_plans")
        .select("plan_date, meeting_number")
        .in("status", ["draft", "confirmed"])
        .gte("plan_date", todayIst())
        .order("plan_date")
        .limit(1),
    ),
  ]);
  const rows = loadMemberActivity(data)
    .filter((a) => a.daysSinceActive === null || a.daysSinceActive >= threshold)
    .map((a) => ({
      memberId: a.id,
      name: a.fullName,
      displayName: a.displayName,
      phone: a.phone,
      lastAttended: a.lastAttended,
      lastRole: a.lastRole,
      daysAway: a.daysSinceActive,
      isNew: a.isNew,
    }))
    .sort((x, y) => (y.daysAway ?? 9999) - (x.daysAway ?? 9999) || x.name.localeCompare(y.name));
  const n = next[0];
  return {
    threshold,
    rows,
    nextMeeting: n ? { date: n.plan_date, meetingNumber: n.meeting_number } : null,
  };
}

// ---------------------------------------------------------------- admin controls

/** Locks in a finished month's Radiant Toastmaster so later edits can't change the winner. */
export async function confirmRtom(user: AppUser, monthKey: string, memberIds: number[]) {
  requireLevel(user, "admin");
  if (monthKey >= currentMonthKey())
    throw new ClubError("You can confirm a winner once the month is over.");
  const unique = [...new Set(memberIds)];
  const members = await q<{ id: number; full_name: string }[]>(
    db().from("members").select("id, full_name").in("id", unique),
  );
  if (members.length !== unique.length)
    throw new ClubError("One of those members no longer exists.");
  await q(db().from("rtom_winners").delete().eq("month_key", monthKey));
  await q(
    db()
      .from("rtom_winners")
      .insert(members.map((m) => ({ month_key: monthKey, member_id: m.id }))),
  );
  const summary = `Confirmed Radiant Toastmaster for ${monthName(monthKey)}: ${members.map((m) => m.full_name).join(" & ")}`;
  await logActivity(user, {
    action: "rtom_confirmed",
    entity: "club",
    entityId: monthKey,
    summary,
  });
  return { summary };
}

/** Undo a confirmation: the month goes back to "by points". */
export async function clearRtom(user: AppUser, monthKey: string) {
  requireLevel(user, "admin");
  await q(db().from("rtom_winners").delete().eq("month_key", monthKey));
  const summary = `Radiant Toastmaster for ${monthName(monthKey)} is back to "by points"`;
  await logActivity(user, { action: "rtom_cleared", entity: "club", entityId: monthKey, summary });
  return { summary };
}

/** Membership, training and admin DCP goals are ticked by hand. */
export async function setDcpManual(user: AppUser, goal: number, met: boolean, note: string | null) {
  requireLevel(user, "admin");
  await q(
    db()
      .from("dcp_manual")
      .upsert(
        {
          goal,
          met,
          note: note || null,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "goal" },
      ),
  );
  const summary = `DCP goal ${goal} marked ${met ? "met" : "not met"}`;
  await logActivity(user, { action: "dcp_manual", entity: "club", entityId: goal, summary });
  return { summary };
}

export interface DcpGoal {
  goal: number;
  area: string;
  title: string;
  progress: { current: number; target: number } | null;
  met: boolean;
  manual: boolean;
  note: string | null;
}

/** Distinguished Club Program progress for the current Toastmasters year (1 July – 30 June). */
export async function loadDcpProgress() {
  const today = todayIst();
  const [y, m] = today.split("-").map(Number) as [number, number];
  const startYear = m >= 7 ? y : y - 1;
  const yearStart = `${startYear}-07-01`;
  const yearEnd = `${startYear + 1}-06-30`;
  const [completions, manual, active] = await Promise.all([
    q<{ level: number }[]>(
      db()
        .from("level_completions")
        .select("level")
        .gte("completed_on", yearStart)
        .lte("completed_on", yearEnd),
    ),
    q<{ goal: number; met: boolean; note: string | null }[]>(
      db().from("dcp_manual").select("goal, met, note"),
    ),
    q<{ id: number }[]>(
      db().from("members").select("id").eq("status", "active").eq("is_demo", false),
    ),
  ]);
  const count = (pred: (l: number) => boolean) => completions.filter((c) => pred(c.level)).length;
  const l1 = count((l) => l === 1);
  const l2 = count((l) => l === 2);
  const l3 = count((l) => l === 3);
  const l4 = count((l) => l >= 4);
  const edu = (goal: number, title: string, current: number, target: number): DcpGoal => ({
    goal,
    area: "Education",
    title,
    progress: { current: Math.max(0, Math.min(current, target)), target },
    met: current >= target,
    manual: false,
    note: null,
  });
  const manualGoals = [
    { goal: 7, area: "Membership", title: "Four new members" },
    { goal: 8, area: "Membership", title: "Four more new members" },
    { goal: 9, area: "Training", title: "Four club officers trained in each training period" },
    {
      goal: 10,
      area: "Administration",
      title: "Membership-renewal dues and officer list submitted on time",
    },
  ];
  const goals: DcpGoal[] = [
    edu(1, "Four Level 1 awards", l1, 4),
    edu(2, "Two Level 2 awards", l2, 2),
    edu(3, "Two more Level 2 awards", l2 - 2, 2),
    edu(4, "Two Level 3 awards", l3, 2),
    edu(5, "One Level 4, path completion or DTM award", l4, 1),
    edu(6, "One more Level 4, path completion or DTM award", l4 - 1, 1),
    ...manualGoals.map((g) => {
      const row = manual.find((x) => x.goal === g.goal);
      return { ...g, progress: null, met: !!row?.met, manual: true, note: row?.note ?? null };
    }),
  ];
  const goalsMet = goals.filter((g) => g.met).length;
  const activeMembers = active.length;
  const membersOk = activeMembers >= 20;
  return {
    yearLabel: `${startYear}–${String(startYear + 1).slice(2)}`,
    goals,
    goalsMet,
    activeMembers,
    levels: [
      { name: "Distinguished", goalsNeeded: 5, reached: goalsMet >= 5 && membersOk },
      { name: "Select Distinguished", goalsNeeded: 7, reached: goalsMet >= 7 && membersOk },
      { name: "President's Distinguished", goalsNeeded: 9, reached: goalsMet >= 9 && membersOk },
      {
        name: "Smedley Distinguished",
        goalsNeeded: 10,
        reached: goalsMet >= 10 && activeMembers >= 25,
      },
    ],
  };
}

// ---------------------------------------------------------------- feedback inbox

type FeedbackCategory = keyof typeof feedbackCategoryLabel;
type FeedbackStatus = keyof typeof feedbackStatusLabel;

/** All feedback for the VP-Ed team. Anonymous feedback never carries a name. */
export async function feedbackInbox(user: AppUser) {
  requireLevel(user, "editor");
  const rows = await q<
    {
      id: number;
      category: FeedbackCategory;
      message: string;
      is_anonymous: boolean;
      status: FeedbackStatus;
      reply: string | null;
      replied_at: string | null;
      created_at: string;
      members: { full_name: string } | null;
      replier: { display_name: string } | null;
    }[]
  >(
    db()
      .from("feedback")
      .select(
        "id, category, message, is_anonymous, status, reply, replied_at, created_at, members(full_name), replier:app_users!feedback_replied_by_fkey(display_name)",
      )
      .order("created_at", { ascending: false })
      .limit(300),
  );
  return rows.map((r) => ({
    id: r.id,
    category: r.category,
    message: r.message,
    isAnonymous: r.is_anonymous,
    status: r.status,
    reply: r.reply,
    repliedAt: r.replied_at,
    repliedByName: r.replier?.display_name ?? null,
    createdAt: r.created_at,
    authorName: r.is_anonymous ? null : (r.members?.full_name ?? null),
  }));
}

export async function replyFeedback(
  user: AppUser,
  input: { feedbackId: number; status: FeedbackStatus; reply: string | null },
) {
  requireLevel(user, "editor");
  const rows = await q<{ id: number; reply: string | null }[]>(
    db().from("feedback").select("id, reply").eq("id", input.feedbackId).limit(1),
  );
  const row = rows[0];
  if (!row) throw new ClubError("That feedback was not found.");
  const reply = input.reply?.trim() || null;
  const replyChanged = reply !== row.reply;
  await q(
    db()
      .from("feedback")
      .update({
        status: input.status,
        reply,
        ...(replyChanged
          ? {
              replied_at: reply ? new Date().toISOString() : null,
              replied_by: reply ? user.id : null,
            }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id),
  );
  await logActivity(user, {
    action: "feedback_updated",
    entity: "feedback",
    entityId: row.id,
    summary: `Updated feedback #${row.id}${replyChanged && reply ? " with a reply" : ""}`,
  });
  return { summary: replyChanged && reply ? "Reply sent" : "Feedback updated" };
}

// ---------------------------------------------------------------- reports

/** Everything for the monthly or term report (VP-Ed team: it has every member's points and all feedback). */
export async function reportData(user: AppUser, asked: string) {
  requireLevel(user, "editor");
  const current = currentMonthKey();
  const months = termMonths();
  const period = asked === "term" || months.includes(asked) ? asked : current;
  const periodMonths = period === "term" ? months : [period];
  const from = `${periodMonths[0]}-01`;
  const [ly, lm] = periodMonths[periodMonths.length - 1]!.split("-").map(Number) as [
    number,
    number,
  ];
  const to = `${ly}-${String(lm).padStart(2, "0")}-${String(new Date(Date.UTC(ly, lm, 0)).getUTCDate()).padStart(2, "0")}`;
  const inRange = (d: string | null) => !!d && d >= from && d <= to;

  const [data, feedback, dcp] = await Promise.all([
    loadClubData(),
    q<
      {
        created_at: string;
        category: FeedbackCategory;
        status: FeedbackStatus;
        is_anonymous: boolean;
        message: string;
        reply: string | null;
        members: { full_name: string } | null;
      }[]
    >(
      db()
        .from("feedback")
        .select("created_at, category, status, is_anonymous, message, reply, members(full_name)")
        .gte("created_at", new Date(Date.parse(`${from}T00:00:00+05:30`)).toISOString())
        .lt("created_at", new Date(Date.parse(`${addDays(to, 1)}T00:00:00+05:30`)).toISOString())
        .order("created_at"),
    ),
    loadDcpProgress(),
  ]);
  const points = computePoints(data);
  const nameOf = new Map(data.members.map((m) => [m.id, m.full_name]));
  const activeIds = activeRankedIds(data);
  const active = data.members.filter((m) => activeIds.includes(m.id));

  const meetings = data.meetingList.filter((m) => inRange(m.meeting_date));
  const meetingIds = new Set(meetings.map((m) => m.id));
  const numberOf = (id: number) => data.meetings.get(id)?.meeting_number ?? 0;
  const dateOf = (id: number) => data.meetings.get(id)?.meeting_date ?? null;
  const attendance = data.attendance
    .filter((a) => meetingIds.has(a.meeting_id))
    .map((a) => ({
      meeting: numberOf(a.meeting_id),
      date: dateOf(a.meeting_id),
      memberId: a.member_id,
      member: nameOf.get(a.member_id) ?? "Former member",
    }))
    .sort((a, b) => a.meeting - b.meeting || a.member.localeCompare(b.member));
  const roles = data.roles
    .filter((r) => meetingIds.has(r.meeting_id))
    .sort((a, b) => numberOf(a.meeting_id) - numberOf(b.meeting_id) || a.id - b.id);
  const awards = data.awards.filter((a) => meetingIds.has(a.meeting_id));
  const outside = data.outside
    .filter((o) => inRange(o.activity_date))
    .sort((a, b) => a.activity_date.localeCompare(b.activity_date));
  const levels = data.levels
    .filter((l) => inRange(l.completed_on))
    .sort((a, b) => a.completed_on.localeCompare(b.completed_on));

  // Leaderboard with a breakdown by category.
  const rows = active.map((m) => {
    const by: Record<PointsItem["category"], number> = {
      attendance: 0,
      role: 0,
      award: 0,
      outside: 0,
      level: 0,
      adjustment: 0,
    };
    let total = 0;
    for (const mk of periodMonths) {
      const e = points.byMemberMonth.get(`${m.id}|${mk}`);
      if (!e) continue;
      total += e.total;
      for (const item of e.items) by[item.category] += item.points;
    }
    return { name: m.full_name, total: round(total), by };
  });
  const leaderboard = rankRows(
    [...rows].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
  ).map((r) => ({
    rank: r.rank,
    name: r.name,
    total: r.total,
    attendance: round(r.by.attendance),
    roles: round(r.by.role),
    awards: round(r.by.award),
    outside: round(r.by.outside),
    levels: round(r.by.level),
    adjustments: round(r.by.adjustment),
  }));

  const winners = resolveRtomWinners(data, points);
  const rtom = periodMonths
    .filter((mk) => winners.has(mk))
    .map((mk) => ({
      month: monthName(mk),
      names: winners.get(mk)!.memberIds.map((id) => nameOf.get(id) ?? "Former member"),
      official: winners.get(mk)!.official,
    }));

  const presentBy = new Map<number, number>();
  for (const a of attendance) presentBy.set(a.meeting, (presentBy.get(a.meeting) ?? 0) + 1);
  const meetingRows = meetings.map((m) => ({
    number: m.meeting_number,
    date: m.meeting_date,
    type: m.type_label || meetingTypeLabel[m.meeting_type],
    theme: m.theme,
    present: m.attendance_recorded ? (presentBy.get(m.meeting_number) ?? 0) : null,
    roles: roles.filter((r) => r.meeting_id === m.id && r.role !== "table_topic").length,
    tableTopics: roles.filter((r) => r.meeting_id === m.id && r.role === "table_topic").length,
  }));
  const recorded = meetingRows.filter((m) => m.present !== null);

  const coverage = new Map<string, number>();
  for (const r of roles)
    coverage.set(roleLabel[r.role], (coverage.get(roleLabel[r.role]) ?? 0) + 1);
  const withRoles = new Set(
    roles.filter((r) => r.member_id && r.role !== "table_topic").map((r) => r.member_id!),
  );
  const attendedBy = new Map<number, number>();
  for (const a of attendance) attendedBy.set(a.memberId, (attendedBy.get(a.memberId) ?? 0) + 1);
  const countBy = (list: string[]) => {
    const map = new Map<string, number>();
    for (const v of list) map.set(v, (map.get(v) ?? 0) + 1);
    return [...map.entries()];
  };

  return {
    period,
    periodLabel:
      period === "term"
        ? `Term so far (${monthName(months[0]!)} – ${monthName(months[months.length - 1]!)})`
        : monthName(period),
    from,
    to,
    generatedAt: todayIst(),
    months: months.map((key) => ({ key, label: monthName(key) })).reverse(),
    headline: {
      meetings: meetings.length,
      averageAttendance: recorded.length
        ? round(recorded.reduce((s, m) => s + (m.present ?? 0), 0) / recorded.length)
        : null,
      speeches: roles.filter((r) => r.role === "speaker").length,
      rolesFilled: roles.filter((r) => r.role !== "table_topic").length,
      levelsCompleted: levels.length,
      outsideActivities: outside.length,
      feedbackReceived: feedback.length,
      activeMembers: active.length,
      membersWithPoints: leaderboard.filter((l) => l.total > 0).length,
    },
    leaderboard,
    rtom,
    meetings: meetingRows,
    attendance: attendance.map(({ meeting, date, member }) => ({ meeting, date, member })),
    roles: roles.map((r) => ({
      meeting: numberOf(r.meeting_id),
      date: dateOf(r.meeting_id),
      role: roleLabel[r.role],
      slot: r.slot,
      person: (r.member_id ? nameOf.get(r.member_id) : null) ?? r.guest_name ?? "Unknown",
      guest: !r.member_id,
      project: r.project_code,
      path: r.path_name,
      title: r.speech_title,
    })),
    awards: awards
      .map((a) => ({
        meeting: numberOf(a.meeting_id),
        date: dateOf(a.meeting_id),
        award: a.award_label || awardLabel[a.award],
        person: (a.member_id ? nameOf.get(a.member_id) : null) ?? a.guest_name ?? "Unknown",
      }))
      .sort((a, b) => a.meeting - b.meeting),
    outside: outside.map((o) => ({
      date: o.activity_date,
      member: nameOf.get(o.member_id) ?? "Former member",
      activity: outsideLabel[o.activity_type],
      club: o.club_name,
      inPerson: o.is_offline,
      note: o.description,
    })),
    levels: levels.map((l) => ({
      date: l.completed_on,
      member: nameOf.get(l.member_id) ?? "Former member",
      level: l.level,
      path: l.path_name,
    })),
    roleCoverage: [...coverage.entries()]
      .map(([role, count]) => ({ role, count }))
      .sort((a, b) => b.count - a.count),
    noRoles: active
      .filter((m) => !withRoles.has(m.id))
      .map((m) => m.full_name)
      .sort(),
    memberAttendance: active
      .map((m) => ({
        member: m.full_name,
        attended: attendedBy.get(m.id) ?? 0,
        recordedMeetings: recorded.length,
      }))
      .sort((a, b) => b.attended - a.attended || a.member.localeCompare(b.member)),
    dcp: { yearLabel: dcp.yearLabel, goalsMet: dcp.goalsMet, goals: dcp.goals, levels: dcp.levels },
    feedback: {
      byCategory: countBy(feedback.map((f) => feedbackCategoryLabel[f.category])).map(
        ([category, count]) => ({ category, count }),
      ),
      byStatus: countBy(feedback.map((f) => feedbackStatusLabel[f.status])).map(
        ([status, count]) => ({ status, count }),
      ),
      items: feedback.map((f) => ({
        date: istDay(f.created_at),
        category: feedbackCategoryLabel[f.category],
        status: feedbackStatusLabel[f.status],
        author: f.is_anonymous ? "Anonymous" : (f.members?.full_name ?? "A member"),
        message: f.message,
        reply: f.reply,
      })),
    },
  };
}

export type ReportData = Awaited<ReturnType<typeof reportData>>;

// ---------------------------------------------------------------- club pulse (Home, staff)

/** The VP-Ed team's at-a-glance numbers for the Home page. Counts only; no heavy lists. */
export async function clubPulse(user: AppUser) {
  requireLevel(user, "viewer");
  const editor = atLeast(user.accessLevel, "editor");
  const admin = atLeast(user.accessLevel, "admin");
  const month = currentMonthKey();
  const today = todayIst();
  const count = async (table: string, status = "pending") => {
    const { count: n, error } = await db()
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("status", status);
    if (error) throw error;
    return n ?? 0;
  };
  const [data, claims, updates, plans] = await Promise.all([
    loadClubData(),
    admin ? count("claim_requests") : Promise.resolve(null),
    admin ? count("submissions") : Promise.resolve(null),
    editor
      ? q<PlanRow[]>(
          db()
            .from("meeting_plans")
            .select("*")
            .in("status", ["draft", "confirmed"])
            .gte("plan_date", today)
            .order("plan_date")
            .limit(1),
        )
      : Promise.resolve([] as PlanRow[]),
  ]);

  const present = new Set(data.attendance.map((a) => `${a.meeting_id}|${a.member_id}`));
  const toCheck = data.meetingList.filter(
    (m) =>
      m.attendance_recorded &&
      data.roles.some(
        (r) => r.meeting_id === m.id && r.member_id && !present.has(`${m.id}|${r.member_id}`),
      ),
  );
  const activity = loadMemberActivity(data);
  const due = activity
    .filter((a) => a.daysSinceLastRole === null || a.daysSinceLastRole >= 21)
    .sort((a, b) => (b.daysSinceLastRole ?? 9999) - (a.daysSinceLastRole ?? 9999));

  let nextPlan: {
    id: number;
    meetingNumber: number | null;
    date: string;
    status: PlanStatus;
    open: number;
    total: number;
  } | null = null;
  const np = plans[0];
  if (np) {
    const roles = await q<{ member_id: number | null; guest_name: string | null }[]>(
      db().from("plan_roles").select("member_id, guest_name").eq("plan_id", np.id),
    );
    nextPlan = {
      id: np.id,
      meetingNumber: np.meeting_number,
      date: np.plan_date,
      status: np.status,
      total: roles.length,
      open: roles.filter((r) => !r.member_id && !r.guest_name).length,
    };
  }

  return {
    meetingsThisMonth: data.meetingList.filter((m) => m.meeting_date?.startsWith(month)).length,
    activeMembers: activity.length,
    meetingsToCheck: toCheck.length,
    firstToCheck: toCheck.at(-1)?.meeting_number ?? null,
    claimsToApprove: claims,
    updatesToApprove: updates,
    nextPlan,
    awayCount: editor
      ? activity.filter((a) => a.daysSinceActive === null || a.daysSinceActive >= 21).length
      : null,
    dueForRole: due
      .slice(0, 6)
      .map((a) => ({ id: a.id, name: a.fullName, days: a.daysSinceLastRole })),
    dueCount: due.length,
    recentMeetings: [...data.meetingList]
      .filter((m) => m.meeting_date && m.meeting_date <= today)
      .sort((a, b) => b.meeting_number - a.meeting_number)
      .slice(0, 4)
      .map((m) => ({
        number: m.meeting_number,
        date: m.meeting_date,
        label: m.theme || m.type_label || meetingTypeLabel[m.meeting_type],
        roles: data.roles.filter((r) => r.meeting_id === m.id).length,
        present: data.attendance.filter((a) => a.meeting_id === m.id).length,
      })),
  };
}
