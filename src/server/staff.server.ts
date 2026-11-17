// Server-only logic for the VP-Ed side (Phase 2a): members, membership status, meetings, approvals,
// access and the activity log. Ported from the Floot endpoints; every function checks the caller's level.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  accessLabel,
  accessRank,
  awardLabel,
  currentMonthKey,
  memberStatusLabel,
  outsideLabel,
  roleLabel,
  termMonths,
} from "@/lib/club/labels";
import {
  describeSubmission,
  readPayload,
  submissionDetails,
  type SubmissionInput,
} from "@/lib/club/submission";
import type {
  AccessLevel,
  AppUser,
  AwardType,
  MeetingRole,
  MeetingType,
  MemberStatus,
  OutsideActivityType,
} from "@/lib/club/types";
import {
  ClubError,
  buildMemberProfile,
  computePoints,
  db,
  findExistingRecord,
  loadClubData,
  loadGoals,
  logActivity,
  profileChanges,
  q,
  requireLevel,
  totalFor,
} from "./club.server";

const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------- members

export async function listMembers(user: AppUser) {
  requireLevel(user, "viewer");
  const data = await loadClubData();
  const points = computePoints(data);
  const linked = await q<{ member_id: number | null; email: string }[]>(
    db().from("app_users").select("member_id, email").not("member_id", "is", null),
  );
  const linkedBy = new Map(linked.map((l) => [l.member_id, l.email]));
  const aliases = await q<{ id: number; aliases: string[] }[]>(
    db().from("members").select("id, aliases"),
  );
  const aliasBy = new Map(aliases.map((a) => [a.id, a.aliases ?? []]));
  const current = currentMonthKey();
  const months = termMonths();
  return data.members
    .filter((m) => !m.is_demo)
    .map((m) => {
      const mine = data.roles.filter((r) => r.member_id === m.id && r.role !== "table_topic");
      const dates = mine
        .map((r) => data.meetings.get(r.meeting_id)?.meeting_date)
        .filter((d): d is string => !!d)
        .sort();
      return {
        id: m.id,
        fullName: m.full_name,
        displayName: m.display_name,
        aliases: aliasBy.get(m.id) ?? [],
        yearOfStudy: m.year_of_study,
        branch: m.branch,
        pathway: m.pathway,
        currentLevel: m.current_level,
        status: m.status,
        speakingOptOut: m.speaking_opt_out,
        linkedEmail: linkedBy.get(m.id) ?? null,
        monthPoints: totalFor(points, m.id, [current]),
        termPoints: totalFor(points, m.id, months),
        roleCount: mine.length,
        lastRoleDate: dates.at(-1) ?? null,
      };
    });
}

export async function staffMemberDetail(user: AppUser, memberId: number) {
  requireLevel(user, "viewer");
  const data = await loadClubData();
  const points = computePoints(data);
  const profile = buildMemberProfile(data, points, memberId);
  if (!profile) throw new ClubError("That member was not found.");
  const [goals, extra, account, history] = await Promise.all([
    loadGoals(memberId),
    q<
      {
        aliases: string[];
        notes: string | null;
        interest_note: string | null;
        joined_on: string | null;
        is_demo: boolean;
      }[]
    >(
      db()
        .from("members")
        .select("aliases, notes, interest_note, joined_on, is_demo")
        .eq("id", memberId)
        .limit(1),
    ),
    q<{ email: string; access_level: AccessLevel }[]>(
      db().from("app_users").select("email, access_level").eq("member_id", memberId).limit(1),
    ),
    q<
      {
        id: number;
        status: MemberStatus;
        previous_status: MemberStatus | null;
        note: string | null;
        created_at: string;
        app_users: { display_name: string } | null;
      }[]
    >(
      db()
        .from("membership_events")
        .select("id, status, previous_status, note, created_at, app_users(display_name)")
        .eq("member_id", memberId)
        .order("created_at", { ascending: false }),
    ),
  ]);
  profile.goals = goals;
  const e = extra[0];
  return {
    profile,
    aliases: e?.aliases ?? [],
    notes: e?.notes ?? null,
    interestNote: e?.interest_note ?? null,
    isDemo: e?.is_demo ?? false,
    linkedAccount: account[0]
      ? { email: account[0].email, accessLevel: account[0].access_level }
      : null,
    conflicts: points.conflicts
      .filter((c) => c.memberId === memberId)
      .map((c) => ({ meetingNumber: c.meetingNumber, message: c.message })),
    history: history.map((h) => ({
      id: h.id,
      status: h.status,
      previousStatus: h.previous_status,
      note: h.note,
      at: h.created_at,
      by: h.app_users?.display_name ?? null,
    })),
  };
}

export interface MemberFields {
  fullName: string;
  displayName: string;
  aliases: string[];
  yearOfStudy: string | null;
  branch: string | null;
  rollNumber: string | null;
  pathway: string | null;
  currentLevel: number;
  mentor: string | null;
  email: string | null;
  phone: string | null;
  speakingOptOut: boolean;
  optOutNote: string | null;
  notes: string | null;
}

/** Admins create or edit a member's details. Status changes go through setMembershipStatus so they're recorded. */
export async function saveMemberProfile(user: AppUser, memberId: number | null, f: MemberFields) {
  requireLevel(user, "admin");
  const same = await q<{ id: number }[]>(
    db().from("members").select("id").ilike("full_name", f.fullName.replace(/[%_]/g, "\\$&")),
  );
  if (same.some((s) => s.id !== memberId))
    throw new ClubError(`A member called ${f.fullName} already exists.`);
  const values = {
    full_name: f.fullName,
    display_name: f.displayName,
    aliases: [...new Set(f.aliases.map((a) => a.trim()).filter(Boolean))],
    year_of_study: f.yearOfStudy || null,
    branch: f.branch || null,
    roll_number: f.rollNumber || null,
    pathway: f.pathway || null,
    current_level: f.currentLevel,
    mentor: f.mentor || null,
    email: f.email ? f.email.toLowerCase() : null,
    phone: f.phone || null,
    speaking_opt_out: f.speakingOptOut,
    opt_out_note: f.speakingOptOut ? f.optOutNote || null : null,
    notes: f.notes || null,
    updated_at: nowIso(),
  };
  if (memberId) {
    const rows = await q<{ id: number }[]>(
      db().from("members").update(values).eq("id", memberId).select("id"),
    );
    if (!rows.length) throw new ClubError("That member was not found.");
    const summary = `Updated ${f.fullName}'s details`;
    await logActivity(user, {
      action: "member_updated",
      entity: "member",
      entityId: memberId,
      summary,
    });
    return { memberId, summary };
  }
  const created = await q<{ id: number }[]>(
    db()
      .from("members")
      .insert({ ...values, status: "active", joined_on: nowIso().slice(0, 10) })
      .select("id"),
  );
  const id = created[0]!.id;
  await q(
    db().from("membership_events").insert({
      member_id: id,
      status: "active",
      previous_status: null,
      note: "Joined the club",
      changed_by: user.id,
    }),
  );
  const summary = `Added ${f.fullName} as a new member`;
  await logActivity(user, { action: "member_created", entity: "member", entityId: id, summary });
  return { memberId: id, summary };
}

/** Pause (not renewed), renew (active) or mark as left, for one or many members. Nothing is deleted. */
export async function setMembershipStatus(
  user: AppUser,
  memberIds: number[],
  status: MemberStatus,
  note: string | null,
) {
  requireLevel(user, "admin");
  const rows = await q<{ id: number; full_name: string; status: MemberStatus; is_demo: boolean }[]>(
    db().from("members").select("id, full_name, status, is_demo").in("id", memberIds),
  );
  const changing = rows.filter((r) => r.status !== status && !r.is_demo);
  if (changing.length === 0)
    return {
      changed: 0,
      summary: `Nothing to change: already ${memberStatusLabel[status].toLowerCase()}`,
    };
  await q(
    db()
      .from("members")
      .update({ status, updated_at: nowIso() })
      .in(
        "id",
        changing.map((r) => r.id),
      ),
  );
  await q(
    db()
      .from("membership_events")
      .insert(
        changing.map((r) => ({
          member_id: r.id,
          status,
          previous_status: r.status,
          note: note || null,
          changed_by: user.id,
        })),
      ),
  );
  const verb =
    status === "active"
      ? "Renewed"
      : status === "not_renewed"
        ? "Marked as not renewed:"
        : "Marked as left the club:";
  const names = changing.map((r) => r.full_name);
  const summary = `${verb} ${names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ")}`;
  for (const r of changing) {
    await logActivity(user, {
      action: "membership_status",
      entity: "member",
      entityId: r.id,
      summary: `${r.full_name}: ${memberStatusLabel[r.status]} → ${memberStatusLabel[status]}${note ? ` (${note})` : ""}`,
    });
  }
  return { changed: changing.length, summary };
}

export async function addLevel(
  user: AppUser,
  memberId: number,
  level: number,
  pathName: string | null,
  completedOn: string,
) {
  requireLevel(user, "editor");
  const m = await memberName(memberId);
  const { error } = await db()
    .from("level_completions")
    .insert({ member_id: memberId, level, path_name: pathName || null, completed_on: completedOn });
  if (error)
    throw new ClubError(
      error.code === "23505"
        ? `Level ${level} is already recorded for ${m}.`
        : "Couldn't save the level.",
    );
  if (level < 5)
    await q(
      db()
        .from("members")
        .update({ current_level: level + 1, updated_at: nowIso() })
        .eq("id", memberId)
        .lte("current_level", level),
    );
  const summary = `Recorded Level ${level} complete for ${m}${pathName ? ` (${pathName})` : ""}`;
  await logActivity(user, { action: "level_added", entity: "member", entityId: memberId, summary });
  return { summary };
}

export async function removeLevel(user: AppUser, levelId: number) {
  requireLevel(user, "editor");
  const row = (
    await q<{ member_id: number; level: number }[]>(
      db().from("level_completions").select("member_id, level").eq("id", levelId).limit(1),
    )
  )[0];
  if (!row) throw new ClubError("That level was not found. It may already have been removed.");
  await q(db().from("level_completions").delete().eq("id", levelId));
  const summary = `Removed Level ${row.level} completion from ${await memberName(row.member_id)}`;
  await logActivity(user, {
    action: "level_removed",
    entity: "member",
    entityId: row.member_id,
    summary,
  });
  return { summary };
}

export async function addOutside(
  user: AppUser,
  a: {
    memberId: number;
    activityType: OutsideActivityType;
    activityDate: string;
    clubName: string | null;
    description: string | null;
    isOffline: boolean;
  },
) {
  requireLevel(user, "editor");
  const m = await memberName(a.memberId);
  await q(
    db()
      .from("outside_activities")
      .insert({
        member_id: a.memberId,
        activity_type: a.activityType,
        activity_date: a.activityDate,
        club_name: a.clubName || null,
        description: a.description || null,
        is_offline: a.isOffline,
        created_by: user.id,
      }),
  );
  const summary = `Added outside activity for ${m}: ${outsideLabel[a.activityType]}${a.clubName ? ` at ${a.clubName}` : ""}`;
  await logActivity(user, {
    action: "outside_added",
    entity: "member",
    entityId: a.memberId,
    summary,
  });
  return { summary };
}

export async function removeOutside(user: AppUser, activityId: number) {
  requireLevel(user, "editor");
  const row = (
    await q<{ member_id: number; activity_type: OutsideActivityType }[]>(
      db()
        .from("outside_activities")
        .select("member_id, activity_type")
        .eq("id", activityId)
        .limit(1),
    )
  )[0];
  if (!row) throw new ClubError("That activity was not found. It may already have been removed.");
  await q(db().from("outside_activities").delete().eq("id", activityId));
  const summary = `Removed ${await memberName(row.member_id)}'s outside activity (${outsideLabel[row.activity_type]})`;
  await logActivity(user, {
    action: "outside_removed",
    entity: "member",
    entityId: row.member_id,
    summary,
  });
  return { summary };
}

async function memberName(memberId: number) {
  const m = (
    await q<{ full_name: string }[]>(
      db().from("members").select("full_name").eq("id", memberId).limit(1),
    )
  )[0];
  if (!m) throw new ClubError("That member was not found.");
  return m.full_name;
}

// ---------------------------------------------------------------- meetings

const ROLE_ORDER: MeetingRole[] = [
  "saa",
  "tmod",
  "active_listener",
  "ge",
  "timer",
  "ah_counter",
  "grammarian",
  "joke_master",
  "pitch_master",
  "moc",
  "ttm",
  "ttm_evaluator",
  "speaker",
  "evaluator",
  "table_topic",
  "chief_saa",
  "ballot_counter",
  "test_speaker",
  "contest_chair",
  "chief_judge",
  "other",
];

export async function listMeetings(user: AppUser) {
  requireLevel(user, "viewer");
  const [meetings, roles, attendance, awards] = await Promise.all([
    q<
      {
        id: number;
        meeting_number: number;
        meeting_date: string | null;
        theme: string | null;
        meeting_type: MeetingType;
        type_label: string | null;
        attendance_recorded: boolean;
        venue: string | null;
      }[]
    >(
      db()
        .from("meetings")
        .select(
          "id, meeting_number, meeting_date, theme, meeting_type, type_label, attendance_recorded, venue",
        )
        .order("meeting_number", { ascending: false }),
    ),
    q<{ meeting_id: number; member_id: number | null }[]>(
      db().from("role_entries").select("meeting_id, member_id"),
    ),
    q<{ meeting_id: number; member_id: number }[]>(
      db().from("attendance").select("meeting_id, member_id"),
    ),
    q<{ meeting_id: number }[]>(db().from("awards").select("meeting_id")),
  ]);
  const present = new Set(attendance.map((a) => `${a.meeting_id}|${a.member_id}`));
  return meetings.map((m) => {
    const mine = roles.filter((r) => r.meeting_id === m.id);
    return {
      meetingNumber: m.meeting_number,
      date: m.meeting_date,
      theme: m.theme,
      venue: m.venue,
      meetingType: m.meeting_type,
      typeLabel: m.type_label,
      attendanceRecorded: m.attendance_recorded,
      roleCount: mine.length,
      present: attendance.filter((a) => a.meeting_id === m.id).length,
      winners: awards.filter((a) => a.meeting_id === m.id).length,
      conflicts: m.attendance_recorded
        ? mine.filter((r) => r.member_id && !present.has(`${m.id}|${r.member_id}`)).length
        : 0,
    };
  });
}

export async function meetingDetail(user: AppUser, meetingNumber: number) {
  requireLevel(user, "viewer");
  const meeting = (
    await q<
      {
        id: number;
        meeting_number: number;
        meeting_date: string | null;
        theme: string | null;
        venue: string | null;
        meeting_type: MeetingType;
        type_label: string | null;
        attendance_recorded: boolean;
        start_time: string | null;
      }[]
    >(
      db()
        .from("meetings")
        .select(
          "id, meeting_number, meeting_date, theme, venue, meeting_type, type_label, attendance_recorded, start_time",
        )
        .eq("meeting_number", meetingNumber)
        .limit(1),
    )
  )[0];
  if (!meeting) throw new ClubError(`Meeting #${meetingNumber} was not found.`);
  const [roles, attendance, awards, prev, next] = await Promise.all([
    q<
      {
        id: number;
        member_id: number | null;
        guest_name: string | null;
        role: MeetingRole;
        slot: number | null;
        project_code: string | null;
        path_name: string | null;
        speech_title: string | null;
        members: { full_name: string } | null;
      }[]
    >(
      db()
        .from("role_entries")
        .select(
          "id, member_id, guest_name, role, slot, project_code, path_name, speech_title, members(full_name)",
        )
        .eq("meeting_id", meeting.id),
    ),
    q<{ member_id: number; members: { full_name: string } | null }[]>(
      db().from("attendance").select("member_id, members(full_name)").eq("meeting_id", meeting.id),
    ),
    q<
      {
        id: number;
        member_id: number | null;
        guest_name: string | null;
        award: AwardType;
        award_label: string | null;
        members: { full_name: string } | null;
      }[]
    >(
      db()
        .from("awards")
        .select("id, member_id, guest_name, award, award_label, members(full_name)")
        .eq("meeting_id", meeting.id),
    ),
    q<{ meeting_number: number }[]>(
      db()
        .from("meetings")
        .select("meeting_number")
        .lt("meeting_number", meetingNumber)
        .order("meeting_number", { ascending: false })
        .limit(1),
    ),
    q<{ meeting_number: number }[]>(
      db()
        .from("meetings")
        .select("meeting_number")
        .gt("meeting_number", meetingNumber)
        .order("meeting_number")
        .limit(1),
    ),
  ]);
  const presentIds = new Set(attendance.map((a) => a.member_id));
  const speechBlock = (r: MeetingRole) => (r === "speaker" || r === "evaluator" ? 1 : 0);
  const sorted = roles
    .map((r) => ({
      id: r.id,
      memberId: r.member_id,
      name: r.members?.full_name ?? r.guest_name ?? "Unknown",
      isGuest: !r.member_id,
      role: r.role,
      roleLabel: roleLabel[r.role],
      slot: r.slot,
      projectCode: r.project_code,
      pathName: r.path_name,
      speechTitle: r.speech_title,
      present: r.member_id ? presentIds.has(r.member_id) : true,
    }))
    .sort((a, b) => {
      if (speechBlock(a.role) !== speechBlock(b.role))
        return ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role);
      if (speechBlock(a.role) && (a.slot ?? 0) !== (b.slot ?? 0))
        return (a.slot ?? 0) - (b.slot ?? 0);
      return (
        ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name)
      );
    });
  return {
    meeting: {
      id: meeting.id,
      meetingNumber: meeting.meeting_number,
      date: meeting.meeting_date,
      theme: meeting.theme,
      venue: meeting.venue,
      meetingType: meeting.meeting_type,
      typeLabel: meeting.type_label,
      attendanceRecorded: meeting.attendance_recorded,
      startTime: meeting.start_time,
    },
    roles: sorted,
    attendance: attendance
      .map((a) => ({ memberId: a.member_id, name: a.members?.full_name ?? "Member" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    awards: awards.map((a) => ({
      id: a.id,
      memberId: a.member_id,
      name: a.members?.full_name ?? a.guest_name ?? "Unknown",
      isGuest: !a.member_id,
      award: a.award,
      label: a.award_label || awardLabel[a.award],
    })),
    prevMeetingNumber: prev[0]?.meeting_number ?? null,
    nextMeetingNumber: next[0]?.meeting_number ?? null,
  };
}

export interface MeetingSaveInput {
  meetingNumber: number;
  date: string | null;
  startTime: string | null;
  theme: string | null;
  venue: string | null;
  meetingType: MeetingType;
  typeLabel: string | null;
  roles?:
    | {
        memberId: number | null;
        guestName: string | null;
        role: MeetingRole;
        slot: number | null;
        projectCode: string | null;
        pathName: string | null;
        speechTitle: string | null;
      }[]
    | undefined;
  attendance?: number[] | undefined;
  tableTopics?: { memberId: number | null; guestName: string | null }[] | undefined;
  awards?: { memberId: number | null; guestName: string | null; award: AwardType }[] | undefined;
}

/** Saves a whole meeting in one database transaction (see docs/database/002_phase2a.sql). */
export async function saveMeeting(user: AppUser, input: MeetingSaveInput) {
  requireLevel(user, "editor");
  const { data, error } = await supabaseAdmin.rpc(
    "save_meeting" as never,
    { p: input, p_actor_id: user.id, p_actor_label: user.displayName } as never,
  );
  if (error) {
    console.error("[save_meeting]", error);
    throw new ClubError(
      error.message?.startsWith("One of") || error.message?.startsWith("Enter")
        ? error.message
        : "Couldn't save the meeting. Please try again.",
    );
  }
  return data as unknown as { meetingNumber: number; created: boolean; summary: string };
}

export async function resolveMeeting(
  user: AppUser,
  input:
    | { action: "mark_present" | "mark_absent"; meetingId: number; memberId: number }
    | { action: "remove_role"; roleEntryId: number },
) {
  requireLevel(user, "editor");
  if (input.action === "remove_role") {
    const e = (
      await q<
        {
          role: MeetingRole;
          guest_name: string | null;
          members: { full_name: string } | null;
          meetings: { meeting_number: number } | null;
        }[]
      >(
        db()
          .from("role_entries")
          .select("role, guest_name, members(full_name), meetings(meeting_number)")
          .eq("id", input.roleEntryId)
          .limit(1),
      )
    )[0];
    if (!e) throw new ClubError("That role was not found. It may already have been removed.");
    await q(db().from("role_entries").delete().eq("id", input.roleEntryId));
    const summary = `Removed ${e.members?.full_name ?? e.guest_name}'s ${roleLabel[e.role]} role from meeting #${e.meetings?.meeting_number}`;
    await logActivity(user, {
      action: "role_removed",
      entity: "meeting",
      entityId: e.meetings?.meeting_number ?? null,
      summary,
    });
    return { summary };
  }
  const meeting = (
    await q<{ meeting_number: number }[]>(
      db().from("meetings").select("meeting_number").eq("id", input.meetingId).limit(1),
    )
  )[0];
  if (!meeting) throw new ClubError("That meeting was not found.");
  const name = await memberName(input.memberId);
  if (input.action === "mark_present") {
    await q(
      db()
        .from("attendance")
        .upsert(
          { meeting_id: input.meetingId, member_id: input.memberId },
          { onConflict: "meeting_id,member_id", ignoreDuplicates: true },
        ),
    );
  } else {
    await q(
      db()
        .from("attendance")
        .delete()
        .eq("meeting_id", input.meetingId)
        .eq("member_id", input.memberId),
    );
  }
  const summary = `Marked ${name} ${input.action === "mark_present" ? "present" : "absent"} at meeting #${meeting.meeting_number}`;
  await logActivity(user, {
    action: input.action === "mark_present" ? "attendance_added" : "attendance_removed",
    entity: "meeting",
    entityId: meeting.meeting_number,
    summary,
  });
  return { summary };
}

// ---------------------------------------------------------------- approvals

export async function pendingApprovals(user: AppUser) {
  requireLevel(user, "admin");
  type Row = {
    id: number;
    member_id: number;
    kind: string;
    payload: unknown;
    status: "pending" | "approved" | "rejected" | "duplicate" | "withdrawn";
    created_at: string;
    review_note: string | null;
    result_summary: string | null;
    decided_at: string | null;
    members: { full_name: string } | null;
    decider: { display_name: string } | null;
  };
  const select =
    "id, member_id, kind, payload, status, created_at, review_note, result_summary, decided_at, members(full_name), decider:app_users!submissions_decided_by_fkey(display_name)";
  const [pending, recent, meetings, claims] = await Promise.all([
    q<Row[]>(
      db()
        .from("submissions")
        .select(select)
        .eq("status", "pending")
        .order("created_at")
        .limit(200),
    ),
    q<Row[]>(
      db()
        .from("submissions")
        .select(select)
        .in("status", ["approved", "duplicate", "rejected"])
        .order("decided_at", { ascending: false })
        .limit(25),
    ),
    q<{ meeting_number: number }[]>(db().from("meetings").select("meeting_number")),
    pendingClaims(user),
  ]);
  const numbers = new Set(meetings.map((m) => m.meeting_number));
  const toItem = async (r: Row, live: boolean) => {
    const payload = readPayload(r.payload);
    return {
      id: r.id,
      memberId: r.member_id,
      memberName: r.members?.full_name ?? "Member",
      kind: r.kind as SubmissionInput["kind"],
      summary: payload ? describeSubmission(payload) : "Update (details couldn't be read)",
      details: payload ? submissionDetails(payload) : [],
      status: r.status,
      createdAt: r.created_at,
      alreadyRecorded: live && payload ? await findExistingRecord(r.member_id, payload) : null,
      createsMeeting:
        payload && "meetingNumber" in payload ? !numbers.has(payload.meetingNumber) : false,
      reviewNote: r.review_note,
      resultSummary: r.result_summary,
      decidedAt: r.decided_at,
      decidedByName: r.decider?.display_name ?? null,
      isOwn: user.memberId !== null && r.member_id === user.memberId,
      unreadable: payload === null,
    };
  };
  return {
    pending: await Promise.all(pending.map((r) => toItem(r, true))),
    recent: await Promise.all(recent.map((r) => toItem(r, false))),
    claims,
  };
}

async function ensureMeeting(meetingNumber: number, meetingDate: string | null) {
  const found = (
    await q<{ id: number }[]>(
      db().from("meetings").select("id").eq("meeting_number", meetingNumber).limit(1),
    )
  )[0];
  if (found) return found.id;
  if (!meetingDate)
    throw new ClubError(
      `Meeting #${meetingNumber} isn't in the app yet and no date was given. Add it in Meetings first, then approve.`,
    );
  await q(
    db()
      .from("meetings")
      .upsert(
        { meeting_number: meetingNumber, meeting_date: meetingDate, attendance_recorded: true },
        { onConflict: "meeting_number", ignoreDuplicates: true },
      ),
  );
  return (
    await q<{ id: number }[]>(
      db().from("meetings").select("id").eq("meeting_number", meetingNumber).limit(1),
    )
  )[0]!.id;
}

const markPresent = (meetingId: number, memberId: number) =>
  q(
    db()
      .from("attendance")
      .upsert(
        { meeting_id: meetingId, member_id: memberId },
        { onConflict: "meeting_id,member_id", ignoreDuplicates: true },
      ),
  );

/** Applies an approved update. Returns added=false when the same record was already there, so nothing counts twice. */
async function applySubmission(
  user: AppUser,
  memberId: number,
  s: SubmissionInput,
): Promise<{ added: boolean; summary: string }> {
  const existing = await findExistingRecord(memberId, s);
  if (existing) return { added: false, summary: `${existing}. Nothing added.` };
  const what = describeSubmission(s);
  switch (s.kind) {
    case "meeting_role":
    case "table_topic": {
      const meetingId = await ensureMeeting(s.meetingNumber, s.meetingDate);
      const { error } = await db()
        .from("role_entries")
        .insert({
          meeting_id: meetingId,
          member_id: memberId,
          role: s.kind === "table_topic" ? "table_topic" : s.role,
          slot:
            s.kind === "meeting_role" && (s.role === "speaker" || s.role === "evaluator")
              ? s.slot
              : null,
          project_code: s.kind === "meeting_role" ? s.projectCode : null,
          path_name: s.kind === "meeting_role" ? s.pathName : null,
          speech_title: s.kind === "meeting_role" ? s.speechTitle : null,
        });
      // The unique index on role entries is the final guard against counting a role twice.
      if (error?.code === "23505")
        return { added: false, summary: `${what} was already recorded. Nothing added.` };
      if (error) throw new ClubError("Couldn't add the role. Please try again.");
      await markPresent(meetingId, memberId); // Holding a role means they were there.
      return { added: true, summary: `Added ${what} (marked present)` };
    }
    case "attendance": {
      await markPresent(await ensureMeeting(s.meetingNumber, s.meetingDate), memberId);
      return { added: true, summary: `Marked present at meeting #${s.meetingNumber}` };
    }
    case "outside_activity": {
      await q(
        db().from("outside_activities").insert({
          member_id: memberId,
          activity_type: s.activityType,
          activity_date: s.activityDate,
          club_name: s.clubName,
          description: s.description,
          is_offline: s.isOffline,
          created_by: user.id,
        }),
      );
      return { added: true, summary: `Added ${what}` };
    }
    case "level": {
      const { error } = await db().from("level_completions").insert({
        member_id: memberId,
        level: s.level,
        path_name: s.pathName,
        completed_on: s.completedOn,
      });
      if (error?.code === "23505")
        return { added: false, summary: `Level ${s.level} is already recorded. Nothing added.` };
      if (error) throw new ClubError("Couldn't add the level. Please try again.");
      if (s.level < 5)
        await q(
          db()
            .from("members")
            .update({ current_level: s.level + 1, updated_at: nowIso() })
            .eq("id", memberId)
            .lte("current_level", s.level),
        );
      return { added: true, summary: `Added ${what}` };
    }
    case "profile": {
      const changes = await profileChanges(memberId, s);
      const column: Record<string, string> = {
        yearOfStudy: "year_of_study",
        branch: "branch",
        rollNumber: "roll_number",
        phone: "phone",
        email: "email",
        pathway: "pathway",
        currentLevel: "current_level",
      };
      const update: Record<string, unknown> = { updated_at: nowIso() };
      for (const [k, v] of Object.entries(changes)) update[column[k]!] = v;
      await q(db().from("members").update(update).eq("id", memberId));
      return {
        added: true,
        summary: `Updated ${Object.keys(changes)
          .join(", ")
          .replace(/([A-Z])/g, " $1")
          .toLowerCase()}`,
      };
    }
  }
}

export async function decideSubmission(
  user: AppUser,
  submissionId: number,
  decision: "approve" | "reject",
  note: string | null,
) {
  requireLevel(user, "admin");
  const sub = (
    await q<
      {
        id: number;
        member_id: number;
        payload: unknown;
        status: string;
        members: { full_name: string; is_demo: boolean } | null;
        decider: { display_name: string } | null;
      }[]
    >(
      db()
        .from("submissions")
        .select(
          "id, member_id, payload, status, members(full_name, is_demo), decider:app_users!submissions_decided_by_fkey(display_name)",
        )
        .eq("id", submissionId)
        .limit(1),
    )
  )[0];
  if (!sub) throw new ClubError("That update was not found.");
  if (sub.status !== "pending") {
    throw new ClubError(
      sub.status === "withdrawn"
        ? "The member withdrew this update."
        : `This update was already handled${sub.decider ? ` by ${sub.decider.display_name}` : ""}.`,
    );
  }
  // Nobody approves their own update: another admin has to check it.
  if (user.memberId !== null && sub.member_id === user.memberId)
    throw new ClubError("Another admin needs to approve your own update.");
  // Claim the row first so two admins can't both apply it.
  const claimed = await q<{ id: number }[]>(
    db()
      .from("submissions")
      .update({ status: "approved", decided_by: user.id, decided_at: nowIso() })
      .eq("id", sub.id)
      .eq("status", "pending")
      .select("id"),
  );
  if (!claimed.length) throw new ClubError("Someone else just handled this update.");
  const fullName = sub.members?.full_name ?? "Member";
  const payload = readPayload(sub.payload);
  const what = payload ? describeSubmission(payload) : "update";
  let status: "approved" | "rejected" | "duplicate";
  let summary: string;
  try {
    if (decision === "reject") {
      status = "rejected";
      summary = `Not approved: ${fullName}'s ${what}`;
    } else if (!payload) {
      throw new ClubError(
        "This update's details couldn't be read, so it can't be approved. Reject it and ask the member to send it again.",
      );
    } else if (
      sub.members?.is_demo &&
      (payload.kind === "meeting_role" ||
        payload.kind === "table_topic" ||
        payload.kind === "attendance")
    ) {
      status = "approved"; // The demo account must never change real meeting records.
      summary = `Approved the demo update (${what}). Demo account, so no real meeting was changed.`;
    } else {
      const applied = await applySubmission(user, sub.member_id, payload);
      status = applied.added ? "approved" : "duplicate";
      summary = applied.added
        ? `Approved ${fullName}'s update. ${applied.summary}`
        : `${fullName}: ${applied.summary}`;
    }
  } catch (e) {
    // Put it back in the queue if anything went wrong.
    await db()
      .from("submissions")
      .update({ status: "pending", decided_by: null, decided_at: null })
      .eq("id", sub.id);
    throw e;
  }
  await q(
    db()
      .from("submissions")
      .update({ status, review_note: note || null, result_summary: summary })
      .eq("id", sub.id),
  );
  await logActivity(user, {
    action: `submission_${status}`,
    entity: "member",
    entityId: sub.member_id,
    summary,
  });
  return { status, summary };
}

// ---------------------------------------------------------------- claims + access

export async function pendingClaims(user: AppUser) {
  requireLevel(user, "admin");
  const rows = await q<
    {
      id: number;
      created_at: string;
      app_users: {
        id: number;
        email: string;
        display_name: string;
        avatar_url: string | null;
      } | null;
      members: { id: number; full_name: string; email: string | null } | null;
    }[]
  >(
    db()
      .from("claim_requests")
      .select(
        "id, created_at, app_users!claim_requests_user_id_fkey(id, email, display_name, avatar_url), members(id, full_name, email)",
      )
      .eq("status", "pending")
      .order("created_at"),
  );
  return rows
    .filter((r) => r.app_users && r.members)
    .map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      user: {
        id: r.app_users!.id,
        email: r.app_users!.email,
        displayName: r.app_users!.display_name,
        avatarUrl: r.app_users!.avatar_url,
      },
      member: { id: r.members!.id, fullName: r.members!.full_name },
      emailMatches:
        !!r.members!.email && r.members!.email.toLowerCase() === r.app_users!.email.toLowerCase(),
    }));
}

export async function decideClaim(user: AppUser, claimId: number, approve: boolean) {
  requireLevel(user, "admin");
  const c = (
    await q<
      {
        id: number;
        status: string;
        user_id: number;
        member_id: number;
        app_users: { email: string; access_level: AccessLevel; member_id: number | null } | null;
        members: { full_name: string; email: string | null } | null;
      }[]
    >(
      db()
        .from("claim_requests")
        .select(
          "id, status, user_id, member_id, app_users!claim_requests_user_id_fkey(email, access_level, member_id), members(full_name, email)",
        )
        .eq("id", claimId)
        .limit(1),
    )
  )[0];
  if (!c || !c.app_users || !c.members) throw new ClubError("That request was not found.");
  if (c.status !== "pending") throw new ClubError("That request was already handled.");
  const now = nowIso();
  if (!approve) {
    await q(
      db()
        .from("claim_requests")
        .update({ status: "rejected", decided_by: user.id, decided_at: now })
        .eq("id", claimId),
    );
    await logActivity(user, {
      action: "claim_rejected",
      entity: "member",
      entityId: c.member_id,
      summary: `Rejected ${c.app_users.email}'s request to be linked to ${c.members.full_name}`,
    });
    return { summary: "Request rejected" };
  }
  const taken = await q<{ id: number }[]>(
    db().from("app_users").select("id").eq("member_id", c.member_id).limit(1),
  );
  if (taken.length)
    throw new ClubError(`${c.members.full_name} is already linked to another account.`);
  if (c.app_users.member_id) throw new ClubError("This account is already linked to a member.");
  await q(
    db()
      .from("app_users")
      .update({
        member_id: c.member_id,
        access_level: c.app_users.access_level === "none" ? "member" : c.app_users.access_level,
        updated_at: now,
      })
      .eq("id", c.user_id),
  );
  if (!c.members.email)
    await q(
      db()
        .from("members")
        .update({ email: c.app_users.email, updated_at: now })
        .eq("id", c.member_id),
    );
  await q(
    db()
      .from("claim_requests")
      .update({ status: "approved", decided_by: user.id, decided_at: now })
      .eq("id", claimId),
  );
  // Any other pending requests for the same member are no longer valid.
  await q(
    db()
      .from("claim_requests")
      .update({ status: "rejected", decided_by: user.id, decided_at: now })
      .eq("member_id", c.member_id)
      .eq("status", "pending"),
  );
  await logActivity(user, {
    action: "claim_approved",
    entity: "member",
    entityId: c.member_id,
    summary: `Linked ${c.app_users.email} to ${c.members.full_name}`,
  });
  return { summary: `Linked ${c.members.full_name}` };
}

export const assignableBy = (actor: AccessLevel): AccessLevel[] =>
  actor === "owner"
    ? ["admin", "editor", "viewer", "member", "none"]
    : actor === "admin"
      ? ["editor", "viewer", "member", "none"]
      : [];

export async function accessUsers(user: AppUser) {
  requireLevel(user, "admin");
  const rows = await q<
    {
      id: number;
      email: string;
      display_name: string;
      avatar_url: string | null;
      access_level: AccessLevel;
      created_at: string;
      auth_user_id: string | null;
      members: { id: number; full_name: string; status: MemberStatus; is_demo: boolean } | null;
    }[]
  >(
    db()
      .from("app_users")
      .select(
        "id, email, display_name, avatar_url, access_level, created_at, auth_user_id, members(id, full_name, status, is_demo)",
      )
      .order("created_at"),
  );
  return {
    assignable: assignableBy(user.realAccessLevel),
    users: rows.map((r) => ({
      id: r.id,
      email: r.email,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      accessLevel: r.access_level,
      signedInHere: !!r.auth_user_id,
      member: r.members
        ? {
            id: r.members.id,
            fullName: r.members.full_name,
            status: r.members.status,
            isDemo: r.members.is_demo,
          }
        : null,
      isYou: r.id === user.id,
    })),
  };
}

export async function setAccessLevel(user: AppUser, userId: number, level: AccessLevel) {
  requireLevel(user, "admin");
  if (userId === user.id) throw new ClubError("You can't change your own access level.");
  const t = (
    await q<{ email: string; access_level: AccessLevel; member_id: number | null }[]>(
      db().from("app_users").select("email, access_level, member_id").eq("id", userId).limit(1),
    )
  )[0];
  if (!t) throw new ClubError("That account was not found.");
  if (t.access_level === "owner") throw new ClubError("The owner's access can't be changed.");
  if (user.realAccessLevel === "admin" && t.access_level === "admin")
    throw new ClubError("Only the owner can change another admin's access.");
  if (!assignableBy(user.realAccessLevel).includes(level))
    throw new ClubError(`You can't give someone ${accessLabel[level]} access.`);
  if (level === "member" && !t.member_id)
    throw new ClubError("Link this account to a member before giving it Member access.");
  await q(
    db().from("app_users").update({ access_level: level, updated_at: nowIso() }).eq("id", userId),
  );
  await logActivity(user, {
    action: "access_changed",
    entity: "user",
    entityId: userId,
    summary: `Changed ${t.email} from ${accessLabel[t.access_level]} to ${accessLabel[level]}`,
  });
  return { summary: `${t.email} is now ${accessLabel[level]}` };
}

/**
 * Owner only: sets up (or resets) the password login for the demo member, so the club demo works.
 * The demo member is never ranked and its updates never touch real meetings.
 */
export async function setDemoLogin(user: AppUser, password: string) {
  if (user.realAccessLevel !== "owner")
    throw new ClubError("Only the owner can set up the demo login.");
  const demo = (
    await q<
      {
        id: number;
        email: string;
        auth_user_id: string | null;
        members: { is_demo: boolean } | null;
      }[]
    >(
      db()
        .from("app_users")
        .select("id, email, auth_user_id, members(is_demo)")
        .eq("email", "demo@atmrise.app")
        .limit(1),
    )
  )[0];
  if (!demo || !demo.members?.is_demo) throw new ClubError("The demo account wasn't found.");
  const meta = { full_name: "Demo Member" };
  let authId = demo.auth_user_id;
  if (authId) {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(authId, {
      password,
      email_confirm: true,
      user_metadata: meta,
    });
    if (error) authId = null;
  }
  if (!authId) {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: demo.email,
      password,
      email_confirm: true,
      user_metadata: meta,
    });
    if (error || !data.user) {
      console.error("[demo]", error);
      throw new ClubError(
        "Couldn't create the demo login. Check that email sign-in is allowed in Lovable Cloud.",
      );
    }
    authId = data.user.id;
    await q(
      db()
        .from("app_users")
        .update({ auth_user_id: authId, updated_at: nowIso() })
        .eq("id", demo.id),
    );
  }
  await logActivity(user, {
    action: "demo_login_set",
    entity: "user",
    entityId: demo.id,
    summary: "Set the password for the demo login",
  });
  return { summary: `Demo login ready: ${demo.email} with the password you chose` };
}

// ---------------------------------------------------------------- activity log

export async function activityPage(user: AppUser, before: number | null) {
  requireLevel(user, "admin");
  let query = db()
    .from("activity_log")
    .select("id, actor_label, action, summary, created_at")
    .order("id", { ascending: false })
    .limit(51);
  if (before) query = query.lt("id", before);
  // Admins see everything except changes to who has which access level.
  if (accessRank[user.realAccessLevel] < accessRank.owner)
    query = query.neq("action", "access_changed");
  const rows =
    await q<
      { id: number; actor_label: string; action: string; summary: string; created_at: string }[]
    >(query);
  const entries = rows.slice(0, 50).map((r) => ({
    id: r.id,
    actorLabel: r.actor_label,
    action: r.action,
    summary: r.summary,
    createdAt: r.created_at,
  }));
  return { entries, nextBefore: rows.length > 50 ? entries[entries.length - 1]!.id : null };
}
