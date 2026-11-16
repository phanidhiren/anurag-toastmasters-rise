import { z } from "zod";
import { MEETING_ROLES, OUTSIDE_TYPES, type MeetingRole } from "./types";
import { outsideLabel, roleLabel } from "./labels";

// What a member can send for approval. Shared by the form and the server (ported from Floot unchanged).

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const text = (max: number) => z.string().trim().max(max).nullable();
const meetingRef = {
  meetingNumber: z.number().int().positive().max(99999),
  /** Only needed when the meeting isn't in the app yet. */
  meetingDate: isoDate.nullable(),
};

/** Roles a member can claim for a meeting (table topics is its own kind). */
export const SUBMITTABLE_ROLES = MEETING_ROLES.filter((r) => r !== "table_topic" && r !== "other");

export const submissionInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("meeting_role"),
    ...meetingRef,
    role: z
      .enum(MEETING_ROLES as [MeetingRole, ...MeetingRole[]])
      .refine((r) => (SUBMITTABLE_ROLES as string[]).includes(r), "Pick a role"),
    slot: z.number().int().min(1).max(20).nullable(),
    projectCode: text(20),
    pathName: text(80),
    speechTitle: text(200),
  }),
  z.object({ kind: z.literal("table_topic"), ...meetingRef }),
  z.object({ kind: z.literal("attendance"), ...meetingRef }),
  z.object({
    kind: z.literal("outside_activity"),
    activityType: z.enum(OUTSIDE_TYPES as [string, ...string[]]),
    activityDate: isoDate,
    clubName: text(120),
    description: text(300),
    isOffline: z.boolean(),
  }),
  z.object({
    kind: z.literal("level"),
    level: z.number().int().min(1).max(5),
    pathName: text(80),
    completedOn: isoDate,
  }),
  z.object({
    kind: z.literal("profile"),
    yearOfStudy: text(40),
    branch: text(80),
    rollNumber: text(40),
    phone: text(40),
    email: z.string().trim().email("Enter a valid email").max(200).nullable(),
    pathway: text(80),
    currentLevel: z.number().int().min(1).max(5).nullable(),
  }),
]);
export type SubmissionInput = z.infer<typeof submissionInputSchema>;
export type ProfileSubmission = Extract<SubmissionInput, { kind: "profile" }>;
export type ProfileField = Exclude<keyof ProfileSubmission, "kind">;

/** Reads a stored payload safely. Returns null if it can't be read. */
export function readPayload(raw: unknown): SubmissionInput | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const parsed = submissionInputSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export const PROFILE_FIELD_LABELS: Record<ProfileField, string> = {
  yearOfStudy: "Year of study",
  branch: "Branch",
  rollNumber: "Roll number",
  phone: "Phone",
  email: "Email",
  pathway: "Pathway",
  currentLevel: "Working on level",
};
export const PROFILE_FIELDS = Object.keys(PROFILE_FIELD_LABELS) as ProfileField[];

const roleWithSlot = (role: MeetingRole, slot: number | null) =>
  `${roleLabel[role]}${slot && (role === "speaker" || role === "evaluator") ? ` ${slot}` : ""}`;

/** One-line, human description, e.g. "Evaluator 2 at meeting #243". */
export function describeSubmission(s: SubmissionInput): string {
  switch (s.kind) {
    case "meeting_role":
      return `${roleWithSlot(s.role, s.slot)} at meeting #${s.meetingNumber}`;
    case "table_topic":
      return `Table Topic speaker at meeting #${s.meetingNumber}`;
    case "attendance":
      return `Attended meeting #${s.meetingNumber}`;
    case "outside_activity":
      return `${outsideLabel[s.activityType as keyof typeof outsideLabel]}${s.clubName ? ` at ${s.clubName}` : " at another club"}${s.isOffline ? "" : " (online)"}`;
    case "level":
      return `Completed Level ${s.level}${s.pathName ? ` of ${s.pathName}` : ""}`;
    case "profile": {
      const fields = PROFILE_FIELDS.filter((k) => s[k] !== null);
      return `Update details: ${fields.map((k) => PROFILE_FIELD_LABELS[k].toLowerCase()).join(", ") || "nothing"}`;
    }
  }
}

/** Extra detail line (speech title, dates, new values). */
export function submissionDetails(s: SubmissionInput): string[] {
  switch (s.kind) {
    case "meeting_role":
      return [
        s.projectCode,
        s.pathName,
        s.speechTitle ? `"${s.speechTitle}"` : null,
        s.meetingDate ? `Meeting date ${s.meetingDate}` : null,
      ].filter((x): x is string => !!x);
    case "table_topic":
    case "attendance":
      return s.meetingDate ? [`Meeting date ${s.meetingDate}`] : [];
    case "outside_activity":
      return [s.activityDate, s.description].filter((x): x is string => !!x);
    case "level":
      return [`Completed on ${s.completedOn}`];
    case "profile":
      return PROFILE_FIELDS.filter((k) => s[k] !== null).map(
        (k) => `${PROFILE_FIELD_LABELS[k]}: ${k === "currentLevel" ? `Level ${s[k]}` : s[k]}`,
      );
  }
}

const sameText = (a: string | null, b: string | null) =>
  !a || !b || a.trim().toLowerCase() === b.trim().toLowerCase();
const sameSlot = (a: number | null, b: number | null) => a === null || b === null || a === b;

/** True when two submissions describe the same record. */
export function isSameSubmission(a: SubmissionInput, b: SubmissionInput): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case "meeting_role": {
      const o = b as typeof a;
      return a.meetingNumber === o.meetingNumber && a.role === o.role && sameSlot(a.slot, o.slot);
    }
    case "table_topic":
    case "attendance":
      return a.meetingNumber === (b as typeof a).meetingNumber;
    case "outside_activity": {
      const o = b as typeof a;
      return (
        a.activityType === o.activityType &&
        a.activityDate === o.activityDate &&
        sameText(a.clubName, o.clubName)
      );
    }
    case "level": {
      const o = b as typeof a;
      return a.level === o.level && sameText(a.pathName, o.pathName);
    }
    case "profile":
      return false;
  }
}

export const submissionStatusLabels = {
  pending: "Waiting for approval",
  approved: "Approved",
  duplicate: "Already recorded",
  rejected: "Not approved",
  withdrawn: "Withdrawn",
} as const;
