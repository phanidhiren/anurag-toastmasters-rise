// Server functions for the member side of ATM Rise. Each one checks who is signed in and what
// they may see on the server; members only ever get their own records.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MEETING_ROLES, type MeetingRole } from "@/lib/club/types";
import { submissionInputSchema } from "@/lib/club/submission";

/** Who am I, and where does the app send me (pick-your-name, waiting, or in). */
export const getMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const user = await s.resolveUser(context.claims);
    let member: { id: number; fullName: string; displayName: string } | null = null;
    if (user.memberId) {
      const rows = await s.q<{ id: number; full_name: string; display_name: string }[]>(
        s
          .db()
          .from("members")
          .select("id, full_name, display_name")
          .eq("id", user.memberId)
          .limit(1),
      );
      if (rows[0])
        member = { id: rows[0].id, fullName: rows[0].full_name, displayName: rows[0].display_name };
    }
    const claims = await s.q<
      { status: string; created_at: string; decided_at: string | null; member_id: number }[]
    >(
      s
        .db()
        .from("claim_requests")
        .select("status, created_at, decided_at, member_id")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    );
    const nameOf = async (id: number) =>
      (
        await s.q<{ full_name: string }[]>(
          s.db().from("members").select("full_name").eq("id", id).limit(1),
        )
      )[0]?.full_name ?? "a member";
    const pending = claims.find((c) => c.status === "pending");
    const latest = claims[0];
    return {
      user,
      member,
      pendingClaim: pending ? { memberName: await nameOf(pending.member_id) } : null,
      lastRejectedClaim:
        !pending && latest?.status === "rejected"
          ? { memberName: await nameOf(latest.member_id) }
          : null,
    };
  });

/** Names of active members not yet linked to an account (names only). */
export const getClaimOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    await s.resolveUser(context.claims);
    const [members, linked] = await Promise.all([
      s.q<{ id: number; full_name: string }[]>(
        s
          .db()
          .from("members")
          .select("id, full_name")
          .eq("status", "active")
          .eq("is_demo", false)
          .order("full_name"),
      ),
      s.q<{ member_id: number | null }[]>(
        s.db().from("app_users").select("member_id").not("member_id", "is", null),
      ),
    ]);
    const taken = new Set(linked.map((l) => l.member_id));
    return {
      members: members
        .filter((m) => !taken.has(m.id))
        .map((m) => ({ id: m.id, fullName: m.full_name })),
    };
  });

export const submitClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ memberId: z.number().int().positive() }))
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const user = await s.resolveUser(context.claims);
    if (user.memberId) throw new s.ClubError("Your account is already linked to a member.");
    const member = (
      await s.q<{ id: number; full_name: string; status: string }[]>(
        s.db().from("members").select("id, full_name, status").eq("id", data.memberId).limit(1),
      )
    )[0];
    if (!member || member.status !== "active") throw new s.ClubError("That member was not found.");
    const linked = await s.q<{ id: number }[]>(
      s.db().from("app_users").select("id").eq("member_id", data.memberId).limit(1),
    );
    if (linked.length)
      throw new s.ClubError(
        "That name is already linked to another account. Ask the VP-Ed team for help.",
      );
    const { error } = await s
      .db()
      .from("claim_requests")
      .insert({ user_id: user.id, member_id: data.memberId });
    if (error) throw new s.ClubError("You already have a request waiting for approval.");
    await s.logActivity(user, {
      action: "claim_requested",
      entity: "member",
      entityId: data.memberId,
      summary: `${user.email} asked to be linked to ${member.full_name}`,
    });
    return { ok: true };
  });

/** Owners and admins can see the app exactly as a member does. */
export const setPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ on: z.boolean() }))
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const user = await s.resolveUser(context.claims);
    if (user.realAccessLevel !== "owner" && user.realAccessLevel !== "admin")
      throw new s.ClubError("Only owners and admins can preview as a member.");
    await s.q(s.db().from("app_users").update({ preview_as_member: data.on }).eq("id", user.id));
    return { ok: true };
  });

/** The signed-in member's own journey: points, roles, badges, goals. */
export const getMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const user = await s.resolveUser(context.claims);
    const memberId = s.requireMember(user);
    const data = await s.loadClubData();
    const points = s.computePoints(data);
    const profile = s.buildMemberProfile(data, points, memberId);
    if (!profile) throw new s.ClubError("Your member record was not found.");
    profile.goals = await s.loadGoals(memberId);
    return profile;
  });

const lb = z.object({
  month: z
    .string()
    .regex(/^(\d{4}-\d{2}|term|current)$/)
    .default("current"),
});

/** Members see only their own row plus the leader's total; staff see the full board. */
export const getLeaderboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(lb)
  .handler(async ({ data: input, context }) => {
    const s = await import("@/server/club.server");
    const L = await import("@/lib/club/labels");
    const user = await s.resolveUser(context.claims);
    s.requireLevel(user, "member");
    const data = await s.loadClubData();
    const points = s.computePoints(data);
    const current = L.currentMonthKey();
    const months = L.termMonths();
    const period = input.month === "term" || months.includes(input.month) ? input.month : current;
    const periodMonths = period === "term" ? months : [period];
    const staff = L.isStaff(user.accessLevel);
    const nameOf = new Map(data.members.map((m) => [m.id, m.full_name]));
    const ranked = s
      .rankRows(
        s
          .activeRankedIds(data)
          .map((id) => ({
            memberId: id,
            name: nameOf.get(id) ?? "",
            total: s.totalFor(points, id, periodMonths),
          }))
          .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
      )
      .map((r) => ({ ...r, isYou: r.memberId === user.memberId }));
    const mine = user.memberId ? s.standingFor(data, points, user.memberId, periodMonths) : null;
    const winners = [...s.resolveRtomWinners(data, points).entries()]
      .map(([mk, w]) => ({
        monthKey: mk,
        label: L.monthName(mk),
        total: staff ? Math.max(...w.memberIds.map((id) => s.totalFor(points, id, [mk]))) : null,
        names: w.memberIds.map((id) => nameOf.get(id) ?? "Former member"),
        official: w.official,
      }))
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
    return {
      period,
      periodLabel: period === "term" ? "Whole term" : L.monthName(period),
      isCurrentMonth: period === current,
      months: months.map((key) => ({ key, label: L.monthName(key) })).reverse(),
      scope: staff ? ("full" as const) : ("self" as const),
      rows: staff ? ranked : [],
      winners,
      myRank: mine?.rank ?? null,
      myTotal: mine?.total ?? 0,
      leaderTotal: mine?.leaderTotal ?? ranked[0]?.total ?? 0,
      gapToNextRank:
        mine && mine.nextUpTotal !== null
          ? Math.round((mine.nextUpTotal - mine.total) * 100) / 100
          : null,
      rankedCount: ranked.filter((r) => r.total > 0).length,
    };
  });

/** A personal "what to do next" list. Other members appear only as point gaps. */
export const getNextSteps = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const L = await import("@/lib/club/labels");
    const user = await s.resolveUser(context.claims);
    const memberId = s.requireMember(user);
    const [data, upcoming, speech, goals, pending] = await Promise.all([
      s.loadClubData(),
      s.upcomingRoles(memberId),
      s.q<{ status: string; project_code: string | null }[]>(
        s
          .db()
          .from("speech_requests")
          .select("status, project_code")
          .eq("member_id", memberId)
          .in("status", ["waiting", "scheduled"])
          .limit(1),
      ),
      s.q<{ goal: string }[]>(
        s
          .db()
          .from("member_goals")
          .select("goal")
          .eq("member_id", memberId)
          .eq("status", "active")
          .order("created_at"),
      ),
      s.q<{ id: number }[]>(
        s.db().from("submissions").select("id").eq("member_id", memberId).eq("status", "pending"),
      ),
    ]);
    const points = s.computePoints(data);
    const me = s.memberActivity(data, memberId);
    const open = speech[0];
    type Step = {
      key: string;
      icon: "calendar" | "speech" | "level" | "role" | "points" | "goal";
      title: string;
      detail: string;
      link: string | null;
      linkLabel: string | null;
    };
    const steps: Step[] = [];

    for (const u of upcoming.slice(0, 3)) {
      steps.push({
        key: `up-${u.date}-${u.role}-${u.slot ?? 0}`,
        icon: "calendar",
        title: `You're ${L.roleLabel[u.role]}${u.slot && (u.role === "speaker" || u.role === "evaluator") ? ` ${u.slot}` : ""} on ${L.fmtDay(u.date)}`,
        detail: u.meetingNumber
          ? `Meeting #${u.meetingNumber}. Get ready a day early.`
          : "Get ready a day early.",
        link: null,
        linkLabel: null,
      });
    }

    const code = me.lastSpeechCode?.match(/^L(\d)P(\d{1,2})$/i);
    if (!code) {
      steps.push({
        key: "project",
        icon: "speech",
        title: "Give your Ice Breaker (L1P1)",
        detail: "Your first Pathways speech, worth 5 points.",
        link: "/roles",
        linkLabel: "Ask for a speech slot",
      });
    } else {
      const level = Number(code[1]);
      const project = Number(code[2]);
      if (project >= s.projectsPerLevel(level) && level < 5) {
        steps.push({
          key: "project",
          icon: "level",
          title: `Finishing Level ${level}?`,
          detail: `Your last speech was ${code[0].toUpperCase()}. Once Level ${level} is complete in Base Camp, send it in for 2.5 points, then start L${level + 1}P1.`,
          link: "/submit",
          linkLabel: "Send a level completion",
        });
      } else {
        steps.push({
          key: "project",
          icon: "speech",
          title: `Next speech: L${level}P${project + 1}`,
          detail: `Your last speech was ${code[0].toUpperCase()}. A speech is worth 5 points.`,
          link: open ? null : "/roles",
          linkLabel: open ? null : "Ask for a speech slot",
        });
      }
    }
    if (open) {
      steps.push({
        key: "speech-queue",
        icon: "speech",
        title:
          open.status === "scheduled"
            ? "Your speech slot is being planned"
            : "You're in the speech queue",
        detail: open.project_code
          ? `For ${open.project_code}. The VP-Ed team will confirm the date.`
          : "The VP-Ed team will confirm the date.",
        link: "/roles",
        linkLabel: "View",
      });
    }
    const untried = s.CORE_ROLES.filter((r) => !me.roleHistory[r]);
    if (untried.length) {
      steps.push({
        key: "roles",
        icon: "role",
        title: `Try a new role: ${untried
          .slice(0, 2)
          .map((r) => L.roleLabel[r])
          .join(", ")}`,
        detail: "Tick the roles you'd like and the VP-Ed team sees it when planning.",
        link: "/roles",
        linkLabel: "Pick roles",
      });
    }

    const st = s.standingFor(data, points, memberId, [L.currentMonthKey()]);
    if (st.total === 0) {
      steps.push({
        key: "points",
        icon: "points",
        title: "Get on the board this month",
        detail: "Attending a meeting is 1 point; any role adds more.",
        link: "/points",
        linkLabel: "How points work",
      });
    } else if (st.nextUpTotal === null) {
      steps.push({
        key: "points",
        icon: "points",
        title: "You're #1 this month",
        detail: "Keep attending and taking roles to hold the spot.",
        link: "/standing",
        linkLabel: "My standing",
      });
    } else {
      const gap = Math.round((st.nextUpTotal - st.total) * 100) / 100;
      steps.push({
        key: "points",
        icon: "points",
        title: `${L.fmtPoints(gap)} point${gap === 1 ? "" : "s"} to move up a rank`,
        detail:
          gap <= 1
            ? "Attending the next meeting is enough to climb."
            : "Any role at the next meeting gets you there.",
        link: "/standing",
        linkLabel: "My standing",
      });
    }

    if (goals.length === 0) {
      steps.push({
        key: "goals",
        icon: "goal",
        title: "Set a goal for this term",
        detail: "For example: finish Level 2 by December.",
        link: "/journey",
        linkLabel: "Add a goal",
      });
    } else {
      steps.push({
        key: "goals",
        icon: "goal",
        title: `Working on: ${goals[0]!.goal}`,
        detail:
          goals.length > 1
            ? `Plus ${goals.length - 1} more goal${goals.length === 2 ? "" : "s"}. Mark it achieved when you get there.`
            : "Mark it achieved when you get there.",
        link: "/journey",
        linkLabel: "See goals",
      });
    }
    if (pending.length > 0) {
      const n = pending.length;
      steps.push({
        key: "pending",
        icon: "calendar",
        title: `${n} update${n === 1 ? "" : "s"} waiting for approval`,
        detail: "They'll count once an admin approves them.",
        link: "/submit",
        linkLabel: "View",
      });
    }
    return { steps, nextRole: upcoming[0] ?? null };
  });

/** Goals: members change their own; the VP-Ed team (editor+) can change anyone's. */
export const saveGoal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("action", [
      z.object({
        action: z.literal("add"),
        goal: z.string().trim().min(2, "Write a goal first").max(200),
      }),
      z.object({
        action: z.literal("status"),
        goalId: z.number().int(),
        status: z.enum(["active", "achieved", "dropped"]),
      }),
      z.object({ action: z.literal("remove"), goalId: z.number().int() }),
    ]),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const user = await s.resolveUser(context.claims);
    const memberId = s.requireMember(user);
    if (data.action === "add") {
      await s.q(s.db().from("member_goals").insert({ member_id: memberId, goal: data.goal }));
      await s.logActivity(user, {
        action: "goal_added",
        entity: "member",
        entityId: memberId,
        summary: `Added a goal: ${data.goal}`,
      });
      return { summary: "Goal added" };
    }
    const goal = (
      await s.q<{ id: number; member_id: number; goal: string }[]>(
        s.db().from("member_goals").select("id, member_id, goal").eq("id", data.goalId).limit(1),
      )
    )[0];
    if (!goal || goal.member_id !== memberId) throw new s.ClubError("That goal was not found.");
    if (data.action === "remove") {
      await s.q(s.db().from("member_goals").delete().eq("id", goal.id));
      await s.logActivity(user, {
        action: "goal_removed",
        entity: "member",
        entityId: memberId,
        summary: `Removed a goal: ${goal.goal}`,
      });
      return { summary: "Goal removed" };
    }
    await s.q(
      s
        .db()
        .from("member_goals")
        .update({ status: data.status, updated_at: new Date().toISOString() })
        .eq("id", goal.id),
    );
    const verb =
      data.status === "achieved"
        ? "achieved"
        : data.status === "dropped"
          ? "set aside"
          : "reopened";
    await s.logActivity(user, {
      action: "goal_status",
      entity: "member",
      entityId: memberId,
      summary: `Goal ${verb}: ${goal.goal}`,
    });
    return { summary: data.status === "achieved" ? "Goal achieved. Nice work!" : `Goal ${verb}` };
  });

/** Role interests, speech requests and confirmed upcoming roles. Own data only. */
export const getMyRoles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const user = await s.resolveUser(context.claims);
    const memberId = s.requireMember(user);
    const [member, interests, requests, waiting, upcoming] = await Promise.all([
      s.q<{ interest_note: string | null; speaking_opt_out: boolean; pathway: string | null }[]>(
        s
          .db()
          .from("members")
          .select("interest_note, speaking_opt_out, pathway")
          .eq("id", memberId)
          .limit(1),
      ),
      s.q<{ role: MeetingRole }[]>(
        s.db().from("role_interests").select("role").eq("member_id", memberId),
      ),
      s.q<
        {
          id: number;
          project_code: string | null;
          path_name: string | null;
          speech_title: string | null;
          preferred: string | null;
          status: "waiting" | "scheduled" | "done" | "withdrawn";
          meeting_plans: { plan_date: string; status: string } | null;
        }[]
      >(
        s
          .db()
          .from("speech_requests")
          .select(
            "id, project_code, path_name, speech_title, preferred, status, meeting_plans(plan_date, status)",
          )
          .eq("member_id", memberId)
          .order("created_at", { ascending: false })
          .limit(10),
      ),
      s.q<{ id: number }[]>(
        s
          .db()
          .from("speech_requests")
          .select("id")
          .eq("status", "waiting")
          .order("created_at")
          .order("id"),
      ),
      s.upcomingRoles(memberId),
    ]);
    const m = member[0];
    return {
      interests: interests.map((i) => i.role),
      interestNote: m?.interest_note ?? null,
      speakingOptOut: m?.speaking_opt_out ?? false,
      pathway: m?.pathway ?? null,
      speechRequests: requests.map((r) => ({
        id: r.id,
        projectCode: r.project_code,
        pathName: r.path_name,
        speechTitle: r.speech_title,
        preferred: r.preferred,
        status: r.status,
        planDate: r.meeting_plans?.status === "confirmed" ? r.meeting_plans.plan_date : null,
        position:
          r.status === "waiting" ? waiting.findIndex((w) => w.id === r.id) + 1 || null : null,
      })),
      upcoming,
    };
  });

const text = (max: number) => z.string().trim().max(max).nullable();

export const saveMyRoles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("action", [
      z.object({
        action: z.literal("set_interests"),
        roles: z.array(z.enum(MEETING_ROLES as [MeetingRole, ...MeetingRole[]])).max(25),
        note: text(300),
      }),
      z.object({
        action: z.literal("request_speech"),
        projectCode: text(12),
        pathName: text(80),
        speechTitle: text(200),
        preferred: text(200),
      }),
      z.object({ action: z.literal("withdraw_speech"), requestId: z.number().int() }),
    ]),
  )
  .handler(async ({ data: input, context }) => {
    const s = await import("@/server/club.server");
    const L = await import("@/lib/club/labels");
    const user = await s.resolveUser(context.claims);
    const memberId = s.requireMember(user);

    if (input.action === "set_interests") {
      const roles = [...new Set(input.roles)].filter((r) => r !== "other");
      await s.q(s.db().from("role_interests").delete().eq("member_id", memberId));
      if (roles.length)
        await s.q(
          s
            .db()
            .from("role_interests")
            .insert(roles.map((role) => ({ member_id: memberId, role }))),
        );
      await s.q(
        s
          .db()
          .from("members")
          .update({ interest_note: input.note || null, updated_at: new Date().toISOString() })
          .eq("id", memberId),
      );
      await s.logActivity(user, {
        action: "interests_set",
        entity: "member",
        entityId: memberId,
        summary: roles.length
          ? `Interested in: ${roles.map((r) => L.roleLabel[r]).join(", ")}`
          : "Cleared role interests",
      });
      return { summary: roles.length ? "Your role interests are saved" : "Role interests cleared" };
    }

    if (input.action === "request_speech") {
      const code = input.projectCode?.toUpperCase().replace(/\s+/g, "") || null;
      if (code && !/^L[1-5]P\d{1,2}$/.test(code))
        throw new s.ClubError("Use a project code like L1P2, or leave it empty.");
      const m = (
        await s.q<{ speaking_opt_out: boolean }[]>(
          s.db().from("members").select("speaking_opt_out").eq("id", memberId).limit(1),
        )
      )[0];
      if (m?.speaking_opt_out)
        throw new s.ClubError(
          "You're marked as not speaking for now. Ask the VP-Ed team to change that first.",
        );
      const open = await s.q<{ id: number }[]>(
        s
          .db()
          .from("speech_requests")
          .select("id")
          .eq("member_id", memberId)
          .in("status", ["waiting", "scheduled"])
          .limit(1),
      );
      if (open.length)
        throw new s.ClubError(
          "You already have a speech request open. Withdraw it first to ask for a different one.",
        );
      await s.q(
        s.db().from("speech_requests").insert({
          member_id: memberId,
          project_code: code,
          path_name: input.pathName,
          speech_title: input.speechTitle,
          preferred: input.preferred,
        }),
      );
      await s.logActivity(user, {
        action: "speech_requested",
        entity: "member",
        entityId: memberId,
        summary: `Asked for a speech slot${code ? ` (${code})` : ""}`,
      });
      return { summary: "You're in the speech queue" };
    }

    const row = (
      await s.q<{ id: number; status: string; member_id: number }[]>(
        s
          .db()
          .from("speech_requests")
          .select("id, status, member_id")
          .eq("id", input.requestId)
          .limit(1),
      )
    )[0];
    if (!row || row.member_id !== memberId)
      throw new s.ClubError("That speech request was not found.");
    if (row.status !== "waiting" && row.status !== "scheduled")
      throw new s.ClubError("This request is already closed.");
    await s.q(
      s
        .db()
        .from("speech_requests")
        .update({ status: "withdrawn", updated_at: new Date().toISOString() })
        .eq("id", row.id),
    );
    await s.logActivity(user, {
      action: "speech_withdrawn",
      entity: "member",
      entityId: memberId,
      summary: "Withdrew a speech request",
    });
    return { summary: "Speech request withdrawn" };
  });

/** A member's own updates, plus what the form needs. */
export const getMySubmissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const S = await import("@/lib/club/submission");
    const user = await s.resolveUser(context.claims);
    const memberId = s.requireMember(user);
    const [member, meetings, rows] = await Promise.all([
      s.q<
        {
          year_of_study: string | null;
          branch: string | null;
          roll_number: string | null;
          phone: string | null;
          email: string | null;
          pathway: string | null;
          current_level: number;
        }[]
      >(
        s
          .db()
          .from("members")
          .select("year_of_study, branch, roll_number, phone, email, pathway, current_level")
          .eq("id", memberId)
          .limit(1),
      ),
      s.q<{ meeting_number: number; meeting_date: string | null; theme: string | null }[]>(
        s
          .db()
          .from("meetings")
          .select("meeting_number, meeting_date, theme")
          .order("meeting_number", { ascending: false })
          .limit(12),
      ),
      s.q<
        {
          id: number;
          payload: unknown;
          status: keyof typeof S.submissionStatusLabels;
          review_note: string | null;
          created_at: string;
        }[]
      >(
        s
          .db()
          .from("submissions")
          .select("id, payload, status, review_note, created_at")
          .eq("member_id", memberId)
          .order("created_at", { ascending: false })
          .limit(40),
      ),
    ]);
    const p = member[0];
    if (!p) throw new s.ClubError("Your member record was not found.");
    return {
      meetings: meetings.map((m) => ({
        meetingNumber: m.meeting_number,
        date: m.meeting_date,
        theme: m.theme,
      })),
      profile: {
        yearOfStudy: p.year_of_study,
        branch: p.branch,
        rollNumber: p.roll_number,
        phone: p.phone,
        email: p.email,
        pathway: p.pathway,
        currentLevel: p.current_level,
      },
      submissions: rows.map((r) => {
        const payload = S.readPayload(r.payload);
        return {
          id: r.id,
          summary: payload ? S.describeSubmission(payload) : "Update (details couldn't be read)",
          details: payload ? S.submissionDetails(payload) : [],
          status: r.status,
          reviewNote: r.review_note,
          createdAt: r.created_at,
        };
      }),
    };
  });

/** Members send their own roles, attendance, outside activity, levels and detail changes for approval. */
export const submitUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("create"), submission: submissionInputSchema }),
      z.object({ action: z.literal("withdraw"), submissionId: z.number().int() }),
    ]),
  )
  .handler(async ({ data: input, context }) => {
    const s = await import("@/server/club.server");
    const S = await import("@/lib/club/submission");
    const user = await s.resolveUser(context.claims);
    const memberId = s.requireMember(user);

    if (input.action === "withdraw") {
      const row = (
        await s.q<{ id: number; status: string; member_id: number; payload: unknown }[]>(
          s
            .db()
            .from("submissions")
            .select("id, status, member_id, payload")
            .eq("id", input.submissionId)
            .limit(1),
        )
      )[0];
      if (!row || row.member_id !== memberId) throw new s.ClubError("That update was not found.");
      if (row.status !== "pending")
        throw new s.ClubError("This update has already been reviewed, so it can't be withdrawn.");
      await s.q(
        s
          .db()
          .from("submissions")
          .update({ status: "withdrawn", decided_at: new Date().toISOString() })
          .eq("id", row.id)
          .eq("status", "pending"),
      );
      const old = S.readPayload(row.payload);
      return { summary: old ? `Withdrawn: ${S.describeSubmission(old)}` : "Update withdrawn" };
    }

    let submission: import("@/lib/club/submission").SubmissionInput = input.submission;
    const existing = await s.findExistingRecord(memberId, submission);
    if (existing) throw new s.ClubError(`${existing}, so there's no need to send it.`);
    if (submission.kind === "profile") {
      const changes = await s.profileChanges(memberId, submission);
      submission = {
        kind: "profile",
        yearOfStudy: null,
        branch: null,
        rollNumber: null,
        phone: null,
        email: null,
        pathway: null,
        currentLevel: null,
        ...changes,
      };
    }
    if (
      (submission.kind === "meeting_role" ||
        submission.kind === "table_topic" ||
        submission.kind === "attendance") &&
      !submission.meetingDate
    ) {
      const meeting = await s.q<{ id: number }[]>(
        s
          .db()
          .from("meetings")
          .select("id")
          .eq("meeting_number", submission.meetingNumber)
          .limit(1),
      );
      if (!meeting.length)
        throw new s.ClubError(
          `Meeting #${submission.meetingNumber} isn't in the app yet. Add the meeting date so the VP-Ed team can create it.`,
        );
    }
    const pending = await s.q<{ payload: unknown }[]>(
      s
        .db()
        .from("submissions")
        .select("payload")
        .eq("member_id", memberId)
        .eq("status", "pending"),
    );
    if (pending.length >= 25)
      throw new s.ClubError(
        "You have a lot of updates waiting. Please wait for some to be approved first.",
      );
    const pendingPayloads = pending
      .map((p) => S.readPayload(p.payload))
      .filter((p): p is NonNullable<typeof p> => p !== null);
    if (pendingPayloads.some((p) => S.isSameSubmission(p, submission)))
      throw new s.ClubError("You've already sent this one. It's waiting for approval.");
    if (submission.kind === "profile" && pendingPayloads.some((p) => p.kind === "profile")) {
      throw new s.ClubError(
        "You already have a details update waiting. Withdraw it first if you want to change it.",
      );
    }
    await s.q(
      s
        .db()
        .from("submissions")
        .insert({
          member_id: memberId,
          user_id: user.id,
          kind: submission.kind,
          meeting_number: "meetingNumber" in submission ? submission.meetingNumber : null,
          payload: submission,
        }),
    );
    const text = S.describeSubmission(submission);
    await s.logActivity(user, {
      action: "submission_created",
      entity: "member",
      entityId: memberId,
      summary: `Sent for approval: ${text}`,
    });
    return { summary: text };
  });

/** Members see their own feedback and replies (the VP-Ed inbox comes in Phase 2). */
export const getMyFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const user = await s.resolveUser(context.claims);
    s.requireLevel(user, "member");
    const rows = await s.q<
      {
        id: number;
        category: "suggestion" | "request" | "complaint" | "appreciation";
        message: string;
        is_anonymous: boolean;
        status: "new" | "in_progress" | "done";
        reply: string | null;
        created_at: string;
        replier: { display_name: string } | null;
      }[]
    >(
      s
        .db()
        .from("feedback")
        .select(
          "id, category, message, is_anonymous, status, reply, created_at, replier:app_users!feedback_replied_by_fkey(display_name)",
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50),
    );
    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      message: r.message,
      isAnonymous: r.is_anonymous,
      status: r.status,
      reply: r.reply,
      repliedByName: r.replier?.display_name ?? null,
      createdAt: r.created_at,
    }));
  });

const CATEGORY_WORDS = {
  suggestion: "a suggestion",
  request: "a request",
  complaint: "a concern",
  appreciation: "appreciation",
} as const;

export const sendFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      category: z.enum(["suggestion", "request", "complaint", "appreciation"]),
      message: z.string().trim().min(5, "Write a little more first").max(2000),
      anonymous: z.boolean(),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const user = await s.resolveUser(context.claims);
    s.requireLevel(user, "member");
    await s.q(
      s
        .db()
        .from("feedback")
        .insert({
          category: data.category,
          message: data.message,
          is_anonymous: data.anonymous,
          // Anonymous feedback is never linked to a member, only to the account so its author can read replies.
          member_id: data.anonymous ? null : user.memberId,
          user_id: user.id,
        }),
    );
    await s.logActivity(data.anonymous ? null : user, {
      action: "feedback_created",
      entity: "feedback",
      summary: `New feedback: ${CATEGORY_WORDS[data.category]}${data.anonymous ? " (anonymous)" : ""}`,
    });
    return { summary: "Thanks! Your feedback reached the VP-Ed team." };
  });

/** The points criteria. Open to every signed-in member. */
export const getRules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const user = await s.resolveUser(context.claims);
    s.requireLevel(user, "member");
    const rows = await s.q<
      { rule_key: string; label: string; scope: string; points: number | string }[]
    >(s.db().from("points_rules").select("rule_key, label, scope, points").order("sort_order"));
    return rows
      .filter((r) => Number(r.points) > 0)
      .map((r) => ({ key: r.rule_key, label: r.label, scope: r.scope, points: Number(r.points) }));
  });

/** Distinguished Club Program progress for the current Toastmasters year (1 July – 30 June). Club totals only. */
export const getDcp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const L = await import("@/lib/club/labels");
    const user = await s.resolveUser(context.claims);
    s.requireLevel(user, "member");
    const today = L.todayIst();
    const [y, m] = today.split("-").map(Number) as [number, number];
    const startYear = m >= 7 ? y : y - 1;
    const yearStart = `${startYear}-07-01`;
    const yearEnd = `${startYear + 1}-06-30`;
    const [completions, manual, active] = await Promise.all([
      s.q<{ level: number }[]>(
        s
          .db()
          .from("level_completions")
          .select("level")
          .gte("completed_on", yearStart)
          .lte("completed_on", yearEnd),
      ),
      s.q<{ goal: number; met: boolean; note: string | null }[]>(
        s.db().from("dcp_manual").select("goal, met, note"),
      ),
      s.q<{ id: number }[]>(
        s.db().from("members").select("id").eq("status", "active").eq("is_demo", false),
      ),
    ]);
    const count = (pred: (l: number) => boolean) => completions.filter((c) => pred(c.level)).length;
    const l1 = count((l) => l === 1);
    const l2 = count((l) => l === 2);
    const l3 = count((l) => l === 3);
    const l4 = count((l) => l >= 4);
    type Goal = {
      goal: number;
      area: string;
      title: string;
      progress: { current: number; target: number } | null;
      met: boolean;
      manual: boolean;
      note: string | null;
    };
    const edu = (goal: number, title: string, current: number, target: number): Goal => ({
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
    const goals: Goal[] = [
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
  });
