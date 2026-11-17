// Server functions for the VP-Ed side. Every handler resolves the signed-in user and checks their level on the server.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MEETING_ROLES, OUTSIDE_TYPES, type MeetingRole, type OutsideActivityType } from "./types";

const id = z.number().int().positive();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const text = (max: number) => z.string().trim().max(max).nullable();
const roleEnum = z.enum(MEETING_ROLES as [MeetingRole, ...MeetingRole[]]);
const awardEnum = z.enum([
  "best_speaker",
  "best_evaluator",
  "best_table_topics",
  "best_short_term_role",
  "best_long_term_role",
  "best_active_listener",
  "best_other",
]);
const meetingTypeEnum = z.enum(["regular", "open_house", "contest", "cafe", "online", "special"]);
const statusEnum = z.enum(["active", "not_renewed", "inactive"]);
const levelEnum = z.enum(["owner", "admin", "editor", "viewer", "member", "none"]);

export const getMembers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    return t.listMembers(await s.resolveUser(context.claims));
  });

export const getMemberDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ memberId: id }))
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    return t.staffMemberDetail(await s.resolveUser(context.claims), data.memberId);
  });

const memberFields = z.object({
  fullName: z.string().trim().min(2, "Enter the full name").max(120),
  displayName: z.string().trim().min(1, "Enter a short name").max(60),
  aliases: z.array(z.string().trim().min(1).max(80)).max(12),
  yearOfStudy: text(40),
  branch: text(80),
  rollNumber: text(40),
  pathway: text(80),
  currentLevel: z.number().int().min(1).max(5),
  mentor: text(120),
  email: z.string().trim().email("Enter a valid email").max(200).nullable(),
  phone: text(40),
  speakingOptOut: z.boolean(),
  optOutNote: text(200),
  notes: text(1000),
});

export const saveMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("action", [
      z.object({
        action: z.literal("save_profile"),
        memberId: id.nullable(),
        fields: memberFields,
      }),
      z.object({
        action: z.literal("set_status"),
        memberIds: z.array(id).min(1).max(200),
        status: statusEnum,
        note: text(200),
      }),
      z.object({
        action: z.literal("add_level"),
        memberId: id,
        level: z.number().int().min(1).max(5),
        pathName: text(80),
        completedOn: isoDate,
      }),
      z.object({ action: z.literal("remove_level"), levelId: id }),
      z.object({
        action: z.literal("add_outside"),
        memberId: id,
        activityType: z.enum(OUTSIDE_TYPES as [OutsideActivityType, ...OutsideActivityType[]]),
        activityDate: isoDate,
        clubName: text(120),
        description: text(300),
        isOffline: z.boolean(),
      }),
      z.object({ action: z.literal("remove_outside"), activityId: id }),
    ]),
  )
  .handler(async ({ data: input, context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    const user = await s.resolveUser(context.claims);
    switch (input.action) {
      case "save_profile":
        return t.saveMemberProfile(user, input.memberId, input.fields);
      case "set_status":
        return t.setMembershipStatus(user, input.memberIds, input.status, input.note);
      case "add_level":
        return t.addLevel(user, input.memberId, input.level, input.pathName, input.completedOn);
      case "remove_level":
        return t.removeLevel(user, input.levelId);
      case "add_outside":
        return t.addOutside(user, input);
      case "remove_outside":
        return t.removeOutside(user, input.activityId);
    }
  });

export const getMeetings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    return t.listMeetings(await s.resolveUser(context.claims));
  });

export const getMeetingDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ meetingNumber: id }))
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    return t.meetingDetail(await s.resolveUser(context.claims), data.meetingNumber);
  });

const person = z.object({ memberId: id.nullable(), guestName: text(120) });

export const saveMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      meetingNumber: id.max(99999),
      date: isoDate.nullable(),
      startTime: text(60),
      theme: text(200),
      venue: text(200),
      meetingType: meetingTypeEnum,
      typeLabel: text(80),
      // Each section is optional: leave it out to keep what's saved; send it (even empty) to replace it.
      roles: z
        .array(
          person.extend({
            role: roleEnum.refine((r) => r !== "table_topic", "Table topics go in their own list"),
            slot: z.number().int().min(0).max(20).nullable(),
            projectCode: text(20),
            pathName: text(80),
            speechTitle: text(200),
          }),
        )
        .optional(),
      attendance: z.array(id).optional(),
      tableTopics: z.array(person).optional(),
      awards: z.array(person.extend({ award: awardEnum })).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    return t.saveMeeting(await s.resolveUser(context.claims), data);
  });

export const resolveMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("mark_present"), meetingId: id, memberId: id }),
      z.object({ action: z.literal("mark_absent"), meetingId: id, memberId: id }),
      z.object({ action: z.literal("remove_role"), roleEntryId: id }),
    ]),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    return t.resolveMeeting(await s.resolveUser(context.claims), data);
  });

export const getApprovals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    return t.pendingApprovals(await s.resolveUser(context.claims));
  });

export const decide = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("submission"),
        submissionId: id,
        decision: z.enum(["approve", "reject"]),
        note: text(300),
      }),
      z.object({ kind: z.literal("claim"), claimId: id, approve: z.boolean() }),
    ]),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    const user = await s.resolveUser(context.claims);
    return data.kind === "submission"
      ? t.decideSubmission(user, data.submissionId, data.decision, data.note)
      : t.decideClaim(user, data.claimId, data.approve);
  });

export const getAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    const user = await s.resolveUser(context.claims);
    const [accounts, claims] = await Promise.all([t.accessUsers(user), t.pendingClaims(user)]);
    return { ...accounts, claims };
  });

export const saveAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("set_level"), userId: id, level: levelEnum }),
      z.object({
        action: z.literal("demo_login"),
        password: z.string().min(8, "Use at least 8 characters").max(72),
      }),
    ]),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    const user = await s.resolveUser(context.claims);
    return data.action === "set_level"
      ? t.setAccessLevel(user, data.userId, data.level)
      : t.setDemoLogin(user, data.password);
  });

export const getActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ before: id.nullable() }))
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const t = await import("@/server/staff.server");
    return t.activityPage(await s.resolveUser(context.claims), data.before);
  });
