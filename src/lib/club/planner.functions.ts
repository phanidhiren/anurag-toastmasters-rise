// Server functions for the Meeting planner, calendar, check-ins, feedback inbox, reports
// and the admin RTOM / DCP controls. Every handler checks the user's level on the server.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MEETING_ROLES, type MeetingRole } from "./types";

const id = z.number().int().positive();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const text = (max: number) => z.string().trim().max(max).nullable();
const roleEnum = z.enum(MEETING_ROLES as [MeetingRole, ...MeetingRole[]]);
const meetingTypeEnum = z.enum(["regular", "open_house", "contest", "cafe", "online", "special"]);
const planStatusEnum = z.enum(["draft", "confirmed", "held", "cancelled"]);
const calendarKindEnum = z.enum(["exam", "holiday", "college_event", "club_event", "blocked"]);
const monthKey = z.string().regex(/^\d{4}-\d{2}$/);

export const getPlanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    return p.plannerOverview(await s.resolveUser(context.claims));
  });

export const getPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: id }))
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    return p.planDetail(await s.resolveUser(context.claims), data.planId);
  });

export const savePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("action", [
      z.object({
        action: z.literal("create_many"),
        plans: z
          .array(
            z.object({
              date: isoDate,
              startTime: text(60),
              meetingType: meetingTypeEnum,
              typeLabel: text(80),
              venue: text(200),
            }),
          )
          .min(1, "Pick at least one date")
          .max(20),
      }),
      z.object({
        action: z.literal("update"),
        planId: id,
        meetingNumber: z.number().int().positive().max(99999).nullable(),
        date: isoDate,
        startTime: text(60),
        meetingType: meetingTypeEnum,
        typeLabel: text(80),
        theme: text(200),
        venue: text(200),
        notes: text(1000),
      }),
      z.object({ action: z.literal("set_status"), planId: id, status: planStatusEnum }),
      z.object({
        action: z.literal("set_roles"),
        planId: id,
        roles: z
          .array(
            z.object({
              role: roleEnum,
              slot: z.number().int().min(1).max(20).nullable(),
              memberId: id.nullable(),
              guestName: z.string().trim().max(120).nullable(),
            }),
          )
          .max(60),
      }),
      z.object({ action: z.literal("delete"), planId: id }),
    ]),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    return p.savePlan(await s.resolveUser(context.claims), data);
  });

export const saveCalendar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("delete"), id }),
      z.object({
        action: z.literal("save"),
        id: id.nullable(),
        title: z.string().trim().min(2, "Give it a name").max(120),
        kind: calendarKindEnum,
        startDate: isoDate,
        endDate: isoDate,
        notes: text(500),
      }),
    ]),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    return p.saveCalendar(await s.resolveUser(context.claims), data);
  });

export const getCheckins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ days: z.number().int().min(7).max(365).nullable() }))
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    return p.checkins(await s.resolveUser(context.claims), data.days);
  });

export const getFeedbackInbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    return p.feedbackInbox(await s.resolveUser(context.claims));
  });

export const replyFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      feedbackId: id,
      status: z.enum(["new", "in_progress", "done"]),
      reply: z.string().trim().max(2000).nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    return p.replyFeedback(await s.resolveUser(context.claims), data);
  });

export const getReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ period: z.string().regex(/^(\d{4}-\d{2}|term)$/) }))
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    return p.reportData(await s.resolveUser(context.claims), data.period);
  });

export const adminControl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.discriminatedUnion("action", [
      z.object({
        action: z.literal("rtom_confirm"),
        monthKey,
        memberIds: z.array(id).min(1, "Pick the winner").max(5),
      }),
      z.object({ action: z.literal("rtom_clear"), monthKey }),
      z.object({
        action: z.literal("dcp_manual"),
        goal: z.number().int().min(7).max(10),
        met: z.boolean(),
        note: text(300),
      }),
    ]),
  )
  .handler(async ({ data, context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    const user = await s.resolveUser(context.claims);
    if (data.action === "rtom_confirm") return p.confirmRtom(user, data.monthKey, data.memberIds);
    if (data.action === "rtom_clear") return p.clearRtom(user, data.monthKey);
    return p.setDcpManual(user, data.goal, data.met, data.note);
  });

export const getPulse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("@/server/club.server");
    const p = await import("@/server/planner.server");
    return p.clubPulse(await s.resolveUser(context.claims));
  });

export type ReportData = Awaited<ReturnType<typeof getReport>>;
export type PlannerData = Awaited<ReturnType<typeof getPlanner>>;
export type PlanData = Awaited<ReturnType<typeof getPlan>>;
export type CheckinsData = Awaited<ReturnType<typeof getCheckins>>;
export type FeedbackInboxItem = Awaited<ReturnType<typeof getFeedbackInbox>>[number];
