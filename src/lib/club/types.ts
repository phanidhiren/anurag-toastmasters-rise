// Shared types for ATM Rise. The database enums mirror these exactly.

export type AccessLevel = "owner" | "admin" | "editor" | "viewer" | "member" | "none";
export type AwardType =
  | "best_speaker"
  | "best_evaluator"
  | "best_table_topics"
  | "best_short_term_role"
  | "best_long_term_role"
  | "best_active_listener"
  | "best_other";
export type FeedbackCategory = "suggestion" | "request" | "complaint" | "appreciation";
export type FeedbackStatus = "new" | "in_progress" | "done";
export type GoalStatus = "active" | "achieved" | "dropped";
export type MeetingRole =
  | "saa"
  | "tmod"
  | "ge"
  | "timer"
  | "ah_counter"
  | "grammarian"
  | "ttm"
  | "ttm_evaluator"
  | "active_listener"
  | "speaker"
  | "evaluator"
  | "table_topic"
  | "joke_master"
  | "moc"
  | "pitch_master"
  | "chief_saa"
  | "ballot_counter"
  | "test_speaker"
  | "contest_chair"
  | "chief_judge"
  | "other";
export type MeetingType = "regular" | "open_house" | "contest" | "cafe" | "online" | "special";
/** active = paid-up; not_renewed = paused until they renew; inactive = left the club. */
export type MemberStatus = "active" | "not_renewed" | "inactive";
export type CalendarKind = "exam" | "holiday" | "college_event" | "club_event" | "blocked";
export type PlanStatus = "draft" | "confirmed" | "held" | "cancelled";
export type OutsideActivityType =
  | "attended_other_club"
  | "saa"
  | "active_listener"
  | "table_topic"
  | "timer"
  | "ah_counter"
  | "grammarian"
  | "ttm"
  | "ge"
  | "tmod"
  | "speaker"
  | "evaluator"
  | "best_performer"
  | "chief_saa"
  | "ballot_counter"
  | "test_speaker"
  | "contest_chair"
  | "chief_judge"
  | "other";
export type SpeechRequestStatus = "waiting" | "scheduled" | "done" | "withdrawn";
export type SubmissionKind =
  "meeting_role" | "attendance" | "table_topic" | "outside_activity" | "level" | "profile";
export type SubmissionStatus = "pending" | "approved" | "rejected" | "duplicate" | "withdrawn";

export const MEETING_ROLES: MeetingRole[] = [
  "saa",
  "tmod",
  "ge",
  "timer",
  "ah_counter",
  "grammarian",
  "ttm",
  "ttm_evaluator",
  "active_listener",
  "speaker",
  "evaluator",
  "table_topic",
  "joke_master",
  "moc",
  "pitch_master",
  "chief_saa",
  "ballot_counter",
  "test_speaker",
  "contest_chair",
  "chief_judge",
  "other",
];
export const OUTSIDE_TYPES: OutsideActivityType[] = [
  "attended_other_club",
  "saa",
  "active_listener",
  "table_topic",
  "timer",
  "ah_counter",
  "grammarian",
  "ttm",
  "ge",
  "tmod",
  "speaker",
  "evaluator",
  "best_performer",
  "chief_saa",
  "ballot_counter",
  "test_speaker",
  "contest_chair",
  "chief_judge",
  "other",
];

/** The signed-in person as the server sees them. */
export interface AppUser {
  id: number;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  /** Effective level (member while an owner/admin previews as a member). */
  accessLevel: AccessLevel;
  realAccessLevel: AccessLevel;
  memberId: number | null;
  previewingAsMember: boolean;
  /** Linked member hasn't renewed (or left): no member features until they're active again. */
  paused: boolean;
  memberStatus: MemberStatus | null;
}

export interface PointsItem {
  category: "attendance" | "role" | "award" | "outside" | "level" | "adjustment";
  label: string;
  points: number;
  date: string | null;
  meetingNumber: number | null;
}

export interface MemberBadge {
  key: string;
  title: string;
  detail: string;
  earnedOn: string | null;
  tier: "ribbon" | "standard";
  icon: "level" | "crown" | "mic" | "star" | "compass" | "flag" | "medal" | "spark";
}

export interface MemberProfile {
  member: {
    id: number;
    fullName: string;
    displayName: string;
    yearOfStudy: string | null;
    branch: string | null;
    rollNumber: string | null;
    pathway: string | null;
    currentLevel: number;
    mentor: string | null;
    email: string | null;
    phone: string | null;
    status: MemberStatus;
    speakingOptOut: boolean;
    optOutNote: string | null;
  };
  points: {
    currentMonthKey: string;
    currentMonthTotal: number;
    currentMonthRank: number | null;
    termTotal: number;
    months: { monthKey: string; label: string; total: number; items: PointsItem[] }[];
  };
  roles: {
    meetingNumber: number;
    date: string | null;
    role: MeetingRole;
    roleLabel: string;
    projectCode: string | null;
    pathName: string | null;
    speechTitle: string | null;
    counted: boolean;
  }[];
  roleCounts: { role: MeetingRole; label: string; count: number; lastDate: string | null }[];
  untriedRoles: string[];
  speeches: {
    meetingNumber: number;
    date: string | null;
    projectCode: string | null;
    pathName: string | null;
    title: string | null;
  }[];
  awards: { meetingNumber: number; date: string | null; award: AwardType; label: string }[];
  outside: {
    id: number;
    date: string;
    label: string;
    clubName: string | null;
    description: string | null;
    isOffline: boolean;
  }[];
  levels: { id: number; level: number; pathName: string | null; completedOn: string }[];
  levelProgress: { level: number; done: number; usual: number; nextCode: string | null };
  goals: { id: number; goal: string; status: GoalStatus; targetDate: string | null }[];
  attendance: { recordedMeetings: number; attended: number };
  termRoles: number;
  badges: MemberBadge[];
  lockedBadges: { title: string; hint: string }[];
  gapToNextRank: number | null;
}
