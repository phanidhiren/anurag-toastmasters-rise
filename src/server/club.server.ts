// Server-only core for ATM Rise: database access, sign-in linking and the points engine.
// Ported from the Floot app. Every privacy rule is enforced here, never in the browser.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  CONTEST_ROLES,
  TERM_START_MONTH,
  atLeast,
  awardLabel,
  currentMonthKey,
  monthName,
  outsideLabel,
  roleLabel,
  termMonths,
  todayIst,
} from "@/lib/club/labels";
import type {
  AccessLevel,
  AppUser,
  AwardType,
  GoalStatus,
  MeetingRole,
  MemberBadge,
  MemberProfile,
  MeetingType,
  MemberStatus,
  OutsideActivityType,
  PointsItem,
} from "@/lib/club/types";
import {
  PROFILE_FIELDS,
  type ProfileSubmission,
  type SubmissionInput,
} from "@/lib/club/submission";

/** The service-role client. Tables are created outside Lovable's generator, so it is used untyped. */
export const db = () => supabaseAdmin as unknown as SupabaseClient;

export class ClubError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClubError";
  }
}

/** Unwraps a Supabase response or throws a readable error. */
export async function q<T>(
  p: PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T> {
  const { data, error } = await p;
  if (error) {
    console.error("[db]", error);
    throw new ClubError("Something went wrong talking to the database. Please try again.");
  }
  return data as T;
}

// ---------------------------------------------------------------- sign-in

interface Claims {
  sub: string;
  email?: string;
  user_metadata?: { full_name?: string; name?: string; avatar_url?: string; picture?: string };
}

interface AppUserRow {
  id: number;
  auth_user_id: string | null;
  email: string;
  display_name: string;
  avatar_url: string | null;
  access_level: AccessLevel;
  member_id: number | null;
  preview_as_member: boolean;
}

/**
 * Turns a stored account into the signed-in user. A plain member whose membership isn't active
 * (not renewed, or left) is paused: no member features until they're active again. Staff keep
 * their access level until the owner changes it on the Access page.
 */
async function toAppUser(r: AppUserRow): Promise<AppUser> {
  let memberStatus: MemberStatus | null = null;
  if (r.member_id) {
    const m = await q<{ status: MemberStatus }[]>(
      db().from("members").select("status").eq("id", r.member_id).limit(1),
    );
    memberStatus = m[0]?.status ?? null;
  }
  const canPreview = r.access_level === "owner" || r.access_level === "admin";
  const previewing = canPreview && r.preview_as_member;
  const paused = r.access_level === "member" && memberStatus !== null && memberStatus !== "active";
  return {
    id: r.id,
    email: r.email,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    accessLevel: paused ? "none" : previewing ? "member" : r.access_level,
    realAccessLevel: r.access_level,
    memberId: r.member_id,
    previewingAsMember: previewing,
    paused,
    memberStatus,
  };
}

/**
 * Finds the ATM Rise account for a signed-in person. People who used the Floot app are linked
 * automatically by their email, keeping their access level and member link. New people get
 * "no access" and go through the pick-your-name approval flow.
 */
export async function resolveUser(claimsIn: unknown): Promise<AppUser> {
  const claims = claimsIn as Claims;
  if (!claims?.sub) throw new ClubError("Please sign in again.");
  const email = (claims.email ?? "").trim().toLowerCase();
  const meta = claims.user_metadata ?? {};
  const name = meta.full_name || meta.name || email.split("@")[0] || "Member";
  const avatar = meta.avatar_url || meta.picture || null;

  const byAuth = await q<AppUserRow[]>(
    db().from("app_users").select("*").eq("auth_user_id", claims.sub).limit(1),
  );
  if (byAuth[0]) return await toAppUser(byAuth[0]);
  if (!email)
    throw new ClubError(
      "Your sign-in didn't include an email address. Please try again with Google.",
    );

  const byEmail = await q<AppUserRow[]>(
    db().from("app_users").select("*").eq("email", email).limit(1),
  );
  const existing = byEmail[0];
  if (existing) {
    if (existing.auth_user_id && existing.auth_user_id !== claims.sub) {
      throw new ClubError(
        "This email is already linked to another sign-in. Ask the VP-Ed team for help.",
      );
    }
    const updated = await q<AppUserRow[]>(
      db()
        .from("app_users")
        .update({
          auth_user_id: claims.sub,
          avatar_url: existing.avatar_url ?? avatar,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select("*"),
    );
    return await toAppUser(updated[0] ?? existing);
  }

  const { data, error } = await db()
    .from("app_users")
    .insert({
      auth_user_id: claims.sub,
      email,
      display_name: name,
      avatar_url: avatar,
      access_level: "none",
    })
    .select("*");
  if (error) {
    // Two tabs signing in at once: the other one created the row.
    const again = await q<AppUserRow[]>(
      db().from("app_users").select("*").eq("auth_user_id", claims.sub).limit(1),
    );
    if (again[0]) return await toAppUser(again[0]);
    throw new ClubError("Couldn't set up your account. Please try again.");
  }
  return await toAppUser((data as AppUserRow[])[0]!);
}

export function requireLevel(user: AppUser, level: AccessLevel) {
  if (user.paused)
    throw new ClubError(
      "Your membership isn't active right now, so this part of ATM Rise is paused.",
    );
  if (!atLeast(user.accessLevel, level)) throw new ClubError("You don't have access to this.");
}

export function requireMember(user: AppUser): number {
  requireLevel(user, "member");
  if (!user.memberId) throw new ClubError("Your account isn't linked to a member yet.");
  return user.memberId;
}

export async function logActivity(
  actor: Pick<AppUser, "id" | "displayName"> | null,
  entry: { action: string; entity: string; entityId?: string | number | null; summary: string },
) {
  await q(
    db()
      .from("activity_log")
      .insert({
        actor_user_id: actor?.id ?? null,
        actor_label: actor?.displayName ?? "System",
        action: entry.action,
        entity: entry.entity,
        entity_id: entry.entityId == null ? null : String(entry.entityId),
        summary: entry.summary,
      }),
  );
}

// ---------------------------------------------------------------- club data

export interface MemberRow {
  id: number;
  full_name: string;
  display_name: string;
  year_of_study: string | null;
  branch: string | null;
  roll_number: string | null;
  pathway: string | null;
  current_level: number;
  mentor: string | null;
  email: string | null;
  phone: string | null;
  status: MemberStatus;
  speaking_opt_out: boolean;
  opt_out_note: string | null;
  interest_note: string | null;
  joined_on: string | null;
  is_demo: boolean;
}
interface MeetingRow {
  id: number;
  meeting_number: number;
  meeting_date: string | null;
  theme: string | null;
  attendance_recorded: boolean;
  meeting_type: MeetingType;
  type_label: string | null;
}
interface RoleRow {
  id: number;
  meeting_id: number;
  member_id: number | null;
  role: MeetingRole;
  slot: number | null;
  guest_name: string | null;
  project_code: string | null;
  path_name: string | null;
  speech_title: string | null;
}

export interface ClubData {
  members: MemberRow[];
  meetings: Map<number, MeetingRow>;
  meetingList: MeetingRow[];
  attendance: { meeting_id: number; member_id: number }[];
  present: Set<string>;
  roles: RoleRow[];
  awards: {
    meeting_id: number;
    member_id: number | null;
    guest_name: string | null;
    award: AwardType;
    award_label: string | null;
  }[];
  outside: {
    id: number;
    member_id: number;
    activity_date: string;
    activity_type: OutsideActivityType;
    club_name: string | null;
    description: string | null;
    is_offline: boolean;
    points_override: number | string | null;
  }[];
  levels: {
    id: number;
    member_id: number;
    level: number;
    path_name: string | null;
    completed_on: string;
  }[];
  rules: Record<string, number>;
  adjustments: { member_id: number; month_key: string; points: number | string; reason: string }[];
  rtomOfficial: { month_key: string; member_id: number }[];
}

/** The whole club is small (tens of members, hundreds of rows), so it is loaded in one go and worked out in memory. */
export async function loadClubData(): Promise<ClubData> {
  const [
    members,
    meetingList,
    attendance,
    roles,
    awards,
    outside,
    levels,
    ruleRows,
    adjustments,
    rtomOfficial,
  ] = await Promise.all([
    q<MemberRow[]>(db().from("members").select("*").order("full_name")),
    q<MeetingRow[]>(
      db()
        .from("meetings")
        .select(
          "id, meeting_number, meeting_date, theme, attendance_recorded, meeting_type, type_label",
        )
        .order("meeting_number"),
    ),
    q<ClubData["attendance"]>(db().from("attendance").select("meeting_id, member_id")),
    q<RoleRow[]>(
      db()
        .from("role_entries")
        .select(
          "id, meeting_id, member_id, role, slot, guest_name, project_code, path_name, speech_title",
        )
        .order("id"),
    ),
    q<ClubData["awards"]>(
      db().from("awards").select("meeting_id, member_id, guest_name, award, award_label"),
    ),
    q<ClubData["outside"]>(
      db().from("outside_activities").select("*").order("activity_date", { ascending: false }),
    ),
    q<ClubData["levels"]>(
      db()
        .from("level_completions")
        .select("id, member_id, level, path_name, completed_on")
        .order("completed_on", { ascending: false }),
    ),
    q<{ rule_key: string; points: number | string }[]>(
      db().from("points_rules").select("rule_key, points"),
    ),
    q<ClubData["adjustments"]>(
      db().from("points_adjustments").select("member_id, month_key, points, reason"),
    ),
    q<ClubData["rtomOfficial"]>(db().from("rtom_winners").select("month_key, member_id")),
  ]);
  const rules: Record<string, number> = {};
  for (const r of ruleRows) rules[r.rule_key] = Number(r.points);
  return {
    members,
    meetings: new Map(meetingList.map((m) => [m.id, m])),
    meetingList,
    attendance,
    present: new Set(attendance.map((a) => `${a.meeting_id}|${a.member_id}`)),
    roles,
    awards,
    outside,
    levels,
    rules,
    adjustments,
    rtomOfficial,
  };
}

export const activeRankedIds = (data: ClubData) =>
  data.members.filter((m) => m.status === "active" && !m.is_demo).map((m) => m.id);

// ---------------------------------------------------------------- points

export interface PointsResult {
  /** key: `${memberId}|${monthKey}` */
  byMemberMonth: Map<string, { total: number; items: PointsItem[] }>;
  conflicts: { memberId: number; meetingNumber: number; message: string }[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Radiant Toastmaster of the Month points, always recalculated from the records (same rules as Floot). */
export function computePoints(
  data: ClubData,
  fromMonth = TERM_START_MONTH,
  toMonth = currentMonthKey(),
): PointsResult {
  const rule = (k: string) => data.rules[k] ?? 0;
  const inRange = (mk: string | null | undefined) => !!mk && mk >= fromMonth && mk <= toMonth;
  const byMemberMonth: PointsResult["byMemberMonth"] = new Map();
  const conflicts: PointsResult["conflicts"] = [];
  const add = (memberId: number, monthKey: string, item: PointsItem) => {
    if (!inRange(monthKey)) return;
    const k = `${memberId}|${monthKey}`;
    const entry = byMemberMonth.get(k) ?? { total: 0, items: [] };
    entry.items.push(item);
    entry.total = round2(entry.total + item.points);
    byMemberMonth.set(k, entry);
  };

  for (const a of data.attendance) {
    const m = data.meetings.get(a.meeting_id);
    if (!m?.meeting_date) continue;
    add(a.member_id, m.meeting_date.slice(0, 7), {
      category: "attendance",
      label: `Attended meeting #${m.meeting_number}`,
      points: rule("in_club.attendance"),
      date: m.meeting_date,
      meetingNumber: m.meeting_number,
    });
  }

  for (const r of data.roles) {
    const m = data.meetings.get(r.meeting_id);
    if (r.member_id == null || !m?.meeting_date) continue;
    const monthKey = m.meeting_date.slice(0, 7);
    if (m.attendance_recorded && !data.present.has(`${r.meeting_id}|${r.member_id}`)) {
      if (inRange(monthKey)) {
        conflicts.push({
          memberId: r.member_id,
          meetingNumber: m.meeting_number,
          message: `Has the ${roleLabel[r.role]} role in meeting #${m.meeting_number} but is not marked present, so the role is not counted.`,
        });
      }
      continue;
    }
    const ruleKey = CONTEST_ROLES.includes(r.role) ? `contest.${r.role}` : `in_club.${r.role}`;
    add(r.member_id, monthKey, {
      category: "role",
      label: `${roleLabel[r.role]}${r.project_code ? ` (${r.project_code})` : ""} · #${m.meeting_number}`,
      points: rule(ruleKey),
      date: m.meeting_date,
      meetingNumber: m.meeting_number,
    });
  }

  for (const a of data.awards) {
    const m = data.meetings.get(a.meeting_id);
    if (a.member_id == null || !m?.meeting_date) continue;
    if (m.attendance_recorded && !data.present.has(`${a.meeting_id}|${a.member_id}`)) {
      if (inRange(m.meeting_date.slice(0, 7))) {
        conflicts.push({
          memberId: a.member_id,
          meetingNumber: m.meeting_number,
          message: `Won ${awardLabel[a.award]} in meeting #${m.meeting_number} but is not marked present, so the award is not counted.`,
        });
      }
      continue;
    }
    add(a.member_id, m.meeting_date.slice(0, 7), {
      category: "award",
      label: `${a.award_label || awardLabel[a.award]} · #${m.meeting_number}`,
      points: rule("in_club.best_performer"),
      date: m.meeting_date,
      meetingNumber: m.meeting_number,
    });
  }

  for (const o of data.outside) {
    if (!o.is_offline) continue; // Online meetings of other clubs are not counted.
    const ruleKey = CONTEST_ROLES.includes(o.activity_type)
      ? `contest.${o.activity_type}`
      : `outside.${o.activity_type}`;
    add(o.member_id, o.activity_date.slice(0, 7), {
      category: "outside",
      label: `${outsideLabel[o.activity_type]}${o.club_name ? ` at ${o.club_name}` : " (outside club)"}`,
      points: o.points_override != null ? Number(o.points_override) : rule(ruleKey),
      date: o.activity_date,
      meetingNumber: null,
    });
  }

  for (const l of data.levels) {
    add(l.member_id, l.completed_on.slice(0, 7), {
      category: "level",
      label: `Completed Level ${l.level}${l.path_name ? ` · ${l.path_name}` : ""}`,
      points: rule("bonus.level_completion"),
      date: l.completed_on,
      meetingNumber: null,
    });
  }

  for (const adj of data.adjustments) {
    add(adj.member_id, adj.month_key, {
      category: "adjustment",
      label: adj.reason,
      points: Number(adj.points),
      date: null,
      meetingNumber: null,
    });
  }
  return { byMemberMonth, conflicts };
}

export const totalFor = (points: PointsResult, memberId: number, months: string[]) =>
  round2(
    months.reduce((s, mk) => s + (points.byMemberMonth.get(`${memberId}|${mk}`)?.total ?? 0), 0),
  );

/** Standard competition ranking (1, 2, 2, 4). */
export function rankRows<T extends { total: number }>(rows: T[]): (T & { rank: number })[] {
  let lastTotal: number | null = null;
  let lastRank = 0;
  return rows.map((row, index) => {
    const rank = lastTotal !== null && row.total === lastTotal ? lastRank : index + 1;
    lastTotal = row.total;
    lastRank = rank;
    return { ...row, rank };
  });
}

/** Radiant Toastmaster winners for finished months: the announced winner wins; otherwise the most points. */
export function resolveRtomWinners(data: ClubData, points: PointsResult) {
  const current = currentMonthKey();
  const active = activeRankedIds(data);
  const result = new Map<string, { memberIds: number[]; official: boolean }>();
  for (const mk of termMonths().filter((m) => m < current)) {
    const announced = data.rtomOfficial.filter((o) => o.month_key === mk).map((o) => o.member_id);
    if (announced.length > 0) {
      result.set(mk, { memberIds: announced, official: true });
      continue;
    }
    const totals = active.map((id) => ({ id, total: totalFor(points, id, [mk]) }));
    const top = Math.max(0, ...totals.map((t) => t.total));
    if (top > 0)
      result.set(mk, {
        memberIds: totals.filter((t) => t.total === top).map((t) => t.id),
        official: false,
      });
  }
  return result;
}

// ---------------------------------------------------------------- standing

export function standingFor(
  data: ClubData,
  points: PointsResult,
  memberId: number,
  months: string[],
) {
  const active = activeRankedIds(data);
  const totals = active.map((id) => totalFor(points, id, months)).sort((a, b) => b - a);
  const mine = totalFor(points, memberId, months);
  const member = data.members.find((m) => m.id === memberId);
  const ranked = member?.status === "active";
  const above = totals.filter((t) => t > mine);
  return {
    total: mine,
    // The demo account isn't on the board, but sees where it would sit.
    rank: ranked ? above.length + 1 : null,
    leaderTotal: totals[0] ?? 0,
    nextUpTotal: above.length ? above[above.length - 1]! : null,
    rankedCount: totals.filter((t) => t > 0).length,
  };
}

// ---------------------------------------------------------------- member profile

const PROJECTS_PER_LEVEL: Record<number, number> = { 1: 3, 2: 3, 3: 3, 4: 2, 5: 2 };
export const projectsPerLevel = (level: number) => PROJECTS_PER_LEVEL[level] ?? 3;
export const CORE_ROLES: MeetingRole[] = [
  "timer",
  "ah_counter",
  "grammarian",
  "active_listener",
  "saa",
  "ttm",
  "evaluator",
  "ttm_evaluator",
  "ge",
  "tmod",
];

const KEY_FIRSTS: { role: MeetingRole; title: string; icon: MemberBadge["icon"] }[] = [
  { role: "speaker", title: "First speech", icon: "mic" },
  { role: "evaluator", title: "First evaluation", icon: "star" },
  { role: "tmod", title: "First time as TMOD", icon: "flag" },
  { role: "ge", title: "First time as General Evaluator", icon: "compass" },
  { role: "ttm", title: "First time as Table Topics Master", icon: "spark" },
];

export function buildMemberProfile(
  data: ClubData,
  points: PointsResult,
  memberId: number,
): MemberProfile | null {
  const member = data.members.find((m) => m.id === memberId);
  if (!member) return null;
  const current = currentMonthKey();
  const months = termMonths();
  const termStart = `${TERM_START_MONTH}-01`;

  const myRoles = data.roles
    .filter((r) => r.member_id === memberId)
    .map((r) => {
      const m = data.meetings.get(r.meeting_id)!;
      return {
        ...r,
        meetingNumber: m.meeting_number,
        date: m.meeting_date,
        counted: !m.attendance_recorded || data.present.has(`${r.meeting_id}|${memberId}`),
      };
    })
    .sort((a, b) => b.meetingNumber - a.meetingNumber || (a.slot ?? 0) - (b.slot ?? 0));
  const chronological = [...myRoles].reverse();
  const myAwards = data.awards
    .filter((a) => a.member_id === memberId)
    .map((a) => {
      const m = data.meetings.get(a.meeting_id)!;
      return {
        meetingNumber: m.meeting_number,
        date: m.meeting_date,
        award: a.award,
        label: a.award_label || awardLabel[a.award],
      };
    })
    .sort((a, b) => b.meetingNumber - a.meetingNumber);
  const myOutside = data.outside.filter((o) => o.member_id === memberId);
  const myLevels = data.levels.filter((l) => l.member_id === memberId);

  const standing = standingFor(data, points, memberId, [current]);
  const monthBreakdown = months
    .map((mk) => {
      const e = points.byMemberMonth.get(`${memberId}|${mk}`);
      return { monthKey: mk, label: monthName(mk), total: e?.total ?? 0, items: e?.items ?? [] };
    })
    .reverse();
  const termTotal = round2(monthBreakdown.reduce((s, m) => s + m.total, 0));

  const countMap = new Map<MeetingRole, { count: number; lastDate: string | null }>();
  for (const r of myRoles) {
    const e = countMap.get(r.role) ?? { count: 0, lastDate: null };
    e.count += 1;
    if (r.date && (!e.lastDate || r.date > e.lastDate)) e.lastDate = r.date;
    countMap.set(r.role, e);
  }
  const roleCounts = [...countMap.entries()]
    .map(([role, v]) => ({ role, label: roleLabel[role], ...v }))
    .sort((a, b) => b.count - a.count);

  // Badges (same rules as Floot).
  const badges: MemberBadge[] = [];
  for (const l of [...myLevels].reverse()) {
    badges.push({
      key: `level-${l.path_name}-${l.level}`,
      title: `Level ${l.level} complete`,
      detail: l.path_name ?? "Pathways",
      earnedOn: l.completed_on,
      tier: "ribbon",
      icon: "level",
    });
  }
  for (const [mk, w] of resolveRtomWinners(data, points)) {
    if (w.memberIds.includes(memberId)) {
      badges.push({
        key: `rtom-${mk}`,
        title: "Radiant Toastmaster",
        detail: monthName(mk),
        earnedOn: `${mk}-01`,
        tier: "ribbon",
        icon: "crown",
      });
    }
  }
  for (const f of KEY_FIRSTS) {
    const first = chronological.find((r) => r.role === f.role);
    if (first)
      badges.push({
        key: `first-${f.role}`,
        title: f.title,
        detail: `Meeting #${first.meetingNumber}`,
        earnedOn: first.date,
        tier: "standard",
        icon: f.icon,
      });
  }
  const iceBreaker = chronological.find(
    (r) => r.role === "speaker" && r.project_code?.toUpperCase().replace(/\s/g, "") === "L1P1",
  );
  if (iceBreaker) {
    badges.push({
      key: "ice-breaker",
      title: "Ice Breaker delivered",
      detail: iceBreaker.speech_title
        ? `"${iceBreaker.speech_title}"`
        : `Meeting #${iceBreaker.meetingNumber}`,
      earnedOn: iceBreaker.date,
      tier: "standard",
      icon: "mic",
    });
  }
  const nonTT = chronological.filter((r) => r.role !== "table_topic");
  for (const milestone of [5, 10, 25, 50]) {
    if (nonTT.length >= milestone) {
      badges.push({
        key: `roles-${milestone}`,
        title: `${milestone} roles`,
        detail: "Role milestone",
        earnedOn: nonTT[milestone - 1]?.date ?? null,
        tier: "standard",
        icon: "medal",
      });
    }
  }
  if (countMap.size >= 6) {
    badges.push({
      key: "all-rounder",
      title: "All-rounder",
      detail: `${countMap.size} different roles`,
      earnedOn: null,
      tier: "standard",
      icon: "compass",
    });
  }
  const awardCounts = new Map<AwardType, number>();
  for (const a of myAwards) awardCounts.set(a.award, (awardCounts.get(a.award) ?? 0) + 1);
  for (const [award, count] of awardCounts) {
    badges.push({
      key: `award-${award}`,
      title: awardLabel[award],
      detail: count > 1 ? `Won ${count} times` : "Won once",
      earnedOn: myAwards.find((a) => a.award === award)?.date ?? null,
      tier: "ribbon",
      icon: "star",
    });
  }
  const outsideTypes = new Set(myOutside.map((o) => o.activity_type));
  for (const t of ["test_speaker", "contest_chair", "chief_judge"] as OutsideActivityType[]) {
    if (outsideTypes.has(t)) {
      badges.push({
        key: `outside-${t}`,
        title: outsideLabel[t],
        detail: "Contest role outside the club",
        earnedOn: myOutside.find((o) => o.activity_type === t)?.activity_date ?? null,
        tier: "standard",
        icon: "flag",
      });
    }
  }
  if (myOutside.length > 0) {
    badges.push({
      key: "ambassador",
      title: "Club ambassador",
      detail: `${myOutside.length} outside-club ${myOutside.length === 1 ? "activity" : "activities"}`,
      earnedOn: myOutside[myOutside.length - 1]?.activity_date ?? null,
      tier: "standard",
      icon: "compass",
    });
  }
  badges.sort((a, b) => (b.earnedOn ?? "").localeCompare(a.earnedOn ?? ""));

  // Pathways progress at the current level, from speech project codes.
  const level = Math.max(1, member.current_level);
  const codes = chronological
    .filter((r) => r.role === "speaker" && r.project_code)
    .map((r) => r.project_code!.toUpperCase().replace(/\s/g, ""));
  const doneAtLevel = new Set(codes.filter((c) => c.startsWith(`L${level}P`))).size;
  const lastCode = codes.at(-1)?.match(/^L(\d)P(\d{1,2})$/);
  let nextCode: string | null = "L1P1";
  if (lastCode) {
    const l = Number(lastCode[1]);
    const p = Number(lastCode[2]);
    nextCode = p >= projectsPerLevel(l) ? (l < 5 ? `L${l + 1}P1` : null) : `L${l}P${p + 1}`;
  }

  const lockedBadges: MemberProfile["lockedBadges"] = [];
  if (!badges.some((b) => b.key.startsWith("first-speaker")))
    lockedBadges.push({ title: "First speech", hint: "Give your Ice Breaker" });
  if (!badges.some((b) => b.icon === "level") && level <= 5) {
    const left = Math.max(0, projectsPerLevel(level) - doneAtLevel);
    lockedBadges.push({
      title: `Level ${level} complete`,
      hint:
        left > 0
          ? `${left} project${left === 1 ? "" : "s"} to go`
          : "Send it in when Base Camp shows it",
    });
  }
  if (!badges.some((b) => b.icon === "crown"))
    lockedBadges.push({ title: "Radiant Toastmaster", hint: "Top the club for a month" });
  if (!badges.some((b) => b.key === "ambassador"))
    lockedBadges.push({ title: "Club ambassador", hint: "Visit another club in person" });

  const recorded = data.meetingList.filter((m) => m.attendance_recorded && m.meeting_date);
  const attended = recorded.filter((m) => data.present.has(`${m.id}|${memberId}`)).length;

  return {
    member: {
      id: member.id,
      fullName: member.full_name,
      displayName: member.display_name,
      yearOfStudy: member.year_of_study,
      branch: member.branch,
      rollNumber: member.roll_number,
      pathway: member.pathway,
      currentLevel: member.current_level,
      mentor: member.mentor,
      email: member.email,
      phone: member.phone,
      status: member.status,
      speakingOptOut: member.speaking_opt_out,
      optOutNote: member.opt_out_note,
    },
    points: {
      currentMonthKey: current,
      currentMonthTotal: standing.total,
      currentMonthRank: standing.rank,
      termTotal,
      months: monthBreakdown,
    },
    roles: myRoles.map((r) => ({
      meetingNumber: r.meetingNumber,
      date: r.date,
      role: r.role,
      roleLabel: roleLabel[r.role],
      projectCode: r.project_code,
      pathName: r.path_name,
      speechTitle: r.speech_title,
      counted: r.counted,
    })),
    roleCounts,
    untriedRoles: CORE_ROLES.filter((r) => !countMap.has(r)).map((r) => roleLabel[r]),
    speeches: myRoles
      .filter((r) => r.role === "speaker")
      .map((r) => ({
        meetingNumber: r.meetingNumber,
        date: r.date,
        projectCode: r.project_code,
        pathName: r.path_name,
        title: r.speech_title,
      })),
    awards: myAwards,
    outside: myOutside.map((o) => ({
      id: o.id,
      date: o.activity_date,
      label: outsideLabel[o.activity_type],
      clubName: o.club_name,
      description: o.description,
      isOffline: o.is_offline,
    })),
    levels: myLevels.map((l) => ({
      id: l.id,
      level: l.level,
      pathName: l.path_name,
      completedOn: l.completed_on,
    })),
    levelProgress: {
      level,
      done: Math.min(doneAtLevel, projectsPerLevel(level)),
      usual: projectsPerLevel(level),
      nextCode,
    },
    goals: [],
    attendance: { recordedMeetings: recorded.length, attended },
    termRoles: nonTT.filter((r) => r.date && r.date >= termStart).length,
    badges,
    lockedBadges,
    gapToNextRank:
      standing.nextUpTotal !== null ? round2(standing.nextUpTotal - standing.total) : null,
  };
}

export async function loadGoals(memberId: number) {
  const rows = await q<
    { id: number; goal: string; status: GoalStatus; target_date: string | null }[]
  >(
    db()
      .from("member_goals")
      .select("id, goal, status, target_date")
      .eq("member_id", memberId)
      .order("created_at", { ascending: false }),
  );
  return rows.map((g) => ({ id: g.id, goal: g.goal, status: g.status, targetDate: g.target_date }));
}

/** Last role / speech activity for one member (used by "What's next"). */
export function memberActivity(data: ClubData, memberId: number) {
  const today = todayIst();
  const mine = data.roles
    .filter((r) => r.member_id === memberId)
    .map((r) => ({
      ...r,
      date: data.meetings.get(r.meeting_id)?.meeting_date ?? null,
      meetingNumber: data.meetings.get(r.meeting_id)?.meeting_number ?? 0,
    }))
    .filter((r) => r.date && r.date <= today)
    .sort((a, b) => a.meetingNumber - b.meetingNumber);
  const roleHistory: Partial<Record<MeetingRole, number>> = {};
  for (const r of mine) roleHistory[r.role] = (roleHistory[r.role] ?? 0) + 1;
  const lastSpeech = [...mine].reverse().find((r) => r.role === "speaker" && r.project_code);
  return { roleHistory, lastSpeechCode: lastSpeech?.project_code ?? null };
}

// ---------------------------------------------------------------- member updates

export async function upcomingRoles(memberId: number) {
  const rows = await q<
    {
      role: MeetingRole;
      slot: number | null;
      meeting_plans: { plan_date: string; meeting_number: number | null; status: string } | null;
    }[]
  >(
    db()
      .from("plan_roles")
      .select("role, slot, meeting_plans!inner(plan_date, meeting_number, status)")
      .eq("member_id", memberId),
  );
  const today = todayIst();
  return rows
    .filter(
      (r) =>
        r.meeting_plans &&
        r.meeting_plans.status === "confirmed" &&
        r.meeting_plans.plan_date >= today,
    )
    .map((r) => ({
      date: r.meeting_plans!.plan_date,
      meetingNumber: r.meeting_plans!.meeting_number,
      role: r.role,
      slot: r.slot,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Returns a sentence describing the matching record if this is already recorded, otherwise null. */
export async function findExistingRecord(
  memberId: number,
  sub: SubmissionInput,
): Promise<string | null> {
  const meetingId = async (n: number) =>
    (
      await q<{ id: number }[]>(db().from("meetings").select("id").eq("meeting_number", n).limit(1))
    )[0]?.id ?? null;
  switch (sub.kind) {
    case "meeting_role":
    case "table_topic": {
      const id = await meetingId(sub.meetingNumber);
      if (!id) return null;
      const role = sub.kind === "table_topic" ? "table_topic" : sub.role;
      const slot = sub.kind === "meeting_role" ? sub.slot : null;
      const rows = await q<{ slot: number | null }[]>(
        db()
          .from("role_entries")
          .select("slot")
          .eq("meeting_id", id)
          .eq("member_id", memberId)
          .eq("role", role),
      );
      const hit = rows.some((r) => slot === null || r.slot === null || r.slot === slot);
      return hit ? `${roleLabel[role]} at #${sub.meetingNumber} is already recorded` : null;
    }
    case "attendance": {
      const id = await meetingId(sub.meetingNumber);
      if (!id) return null;
      const rows = await q<{ id: number }[]>(
        db()
          .from("attendance")
          .select("id")
          .eq("meeting_id", id)
          .eq("member_id", memberId)
          .limit(1),
      );
      return rows.length ? `Already marked present at #${sub.meetingNumber}` : null;
    }
    case "outside_activity": {
      const rows = await q<{ club_name: string | null }[]>(
        db()
          .from("outside_activities")
          .select("club_name")
          .eq("member_id", memberId)
          .eq("activity_type", sub.activityType)
          .eq("activity_date", sub.activityDate),
      );
      const hit = rows.some(
        (r) =>
          !sub.clubName || !r.club_name || r.club_name.toLowerCase() === sub.clubName.toLowerCase(),
      );
      return hit
        ? `${outsideLabel[sub.activityType as keyof typeof outsideLabel]} on ${sub.activityDate} is already recorded`
        : null;
    }
    case "level": {
      const rows = await q<{ path_name: string | null }[]>(
        db()
          .from("level_completions")
          .select("path_name")
          .eq("member_id", memberId)
          .eq("level", sub.level),
      );
      const hit = rows.some(
        (r) =>
          !sub.pathName || !r.path_name || r.path_name.toLowerCase() === sub.pathName.toLowerCase(),
      );
      return hit ? `Level ${sub.level} is already recorded` : null;
    }
    case "profile": {
      const changes = await profileChanges(memberId, sub);
      return Object.keys(changes).length === 0 ? "Those details are already on the profile" : null;
    }
  }
}

/** Only the fields that differ from what's saved. */
export async function profileChanges(memberId: number, sub: ProfileSubmission) {
  const cur = (
    await q<Record<string, string | number | null>[]>(
      db()
        .from("members")
        .select("year_of_study, branch, roll_number, phone, email, pathway, current_level")
        .eq("id", memberId)
        .limit(1),
    )
  )[0];
  if (!cur) throw new ClubError("That member was not found.");
  const column: Record<string, string> = {
    yearOfStudy: "year_of_study",
    branch: "branch",
    rollNumber: "roll_number",
    phone: "phone",
    email: "email",
    pathway: "pathway",
    currentLevel: "current_level",
  };
  const changes: Partial<Record<(typeof PROFILE_FIELDS)[number], string & number>> = {};
  for (const key of PROFILE_FIELDS) {
    const next = sub[key];
    if (next === null || next === undefined || next === "") continue;
    const now = cur[column[key]!];
    if (
      String(now ?? "")
        .trim()
        .toLowerCase() !== String(next).trim().toLowerCase()
    )
      (changes as Record<string, unknown>)[key] = next;
  }
  return changes;
}
