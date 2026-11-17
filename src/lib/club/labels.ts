import type {
  AccessLevel,
  AwardType,
  CalendarKind,
  MeetingRole,
  MeetingType,
  PlanStatus,
  MemberStatus,
  OutsideActivityType,
} from "./types";

export const roleLabel: Record<MeetingRole, string> = {
  saa: "SAA",
  tmod: "TMOD",
  ge: "General Evaluator",
  timer: "Timer",
  ah_counter: "Ah Counter",
  grammarian: "Grammarian",
  ttm: "Table Topics Master",
  ttm_evaluator: "TTM Evaluator",
  active_listener: "Active Listener",
  speaker: "Speaker",
  evaluator: "Evaluator",
  table_topic: "Table Topic",
  joke_master: "Joke Master",
  moc: "MOC",
  pitch_master: "Pitch Master",
  chief_saa: "Chief SAA",
  ballot_counter: "Ballot Counter",
  test_speaker: "Test Speaker",
  contest_chair: "Contest Chair",
  chief_judge: "Chief Judge",
  other: "Other role",
};

export const awardLabel: Record<AwardType, string> = {
  best_speaker: "Best Speaker",
  best_evaluator: "Best Evaluator",
  best_table_topics: "Best Table Topics Speaker",
  best_short_term_role: "Best Short-Term Role Player",
  best_long_term_role: "Best Long-Term Role Player",
  best_active_listener: "Best Active Listener",
  best_other: "Best Performer",
};

export const outsideLabel: Record<OutsideActivityType, string> = {
  attended_other_club: "Attended another club",
  saa: "SAA",
  active_listener: "Active Listener",
  table_topic: "Table Topic",
  timer: "Timer",
  ah_counter: "Ah Counter",
  grammarian: "Grammarian",
  ttm: "Table Topics Master",
  ge: "General Evaluator",
  tmod: "TMOD",
  speaker: "Speaker",
  evaluator: "Evaluator",
  best_performer: "Best performer",
  chief_saa: "Chief SAA",
  ballot_counter: "Ballot Counter",
  test_speaker: "Test Speaker",
  contest_chair: "Contest Chair",
  chief_judge: "Chief Judge",
  other: "Other",
};

export const meetingTypeLabel: Record<MeetingType, string> = {
  regular: "Regular",
  open_house: "Open House",
  contest: "Contest",
  cafe: "Café",
  online: "Online",
  special: "Special",
};

export const calendarKindLabel: Record<CalendarKind, string> = {
  exam: "Exams",
  holiday: "Holiday",
  college_event: "College event",
  club_event: "Club event",
  blocked: "Blocked",
};

export const planStatusLabel: Record<PlanStatus, string> = {
  draft: "Draft",
  confirmed: "Confirmed",
  held: "Held",
  cancelled: "Cancelled",
};

export const planStatusPill: Record<PlanStatus, string> = {
  draft: "grey",
  confirmed: "green",
  held: "",
  cancelled: "red",
};

export const feedbackCategoryLabel = {
  suggestion: "Suggestion",
  request: "Request",
  complaint: "Concern",
  appreciation: "Appreciation",
} as const;
export const feedbackStatusLabel = {
  new: "New",
  in_progress: "Working on it",
  done: "Done",
} as const;

export const memberStatusLabel: Record<MemberStatus, string> = {
  active: "Active",
  not_renewed: "Not renewed",
  inactive: "Left the club",
};

export const PATHWAYS = [
  "Presentation Mastery",
  "Dynamic Leadership",
  "Engaging Humour",
  "Motivational Strategies",
  "Persuasive Influence",
  "Visionary Communication",
];

/** Roles scored with contest points rather than in-club points. */
export const CONTEST_ROLES: string[] = [
  "chief_saa",
  "ballot_counter",
  "test_speaker",
  "contest_chair",
  "chief_judge",
];

export const accessRank: Record<AccessLevel, number> = {
  owner: 5,
  admin: 4,
  editor: 3,
  viewer: 2,
  member: 1,
  none: 0,
};
export const accessLabel: Record<AccessLevel, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
  member: "Member",
  none: "No access",
};
export const atLeast = (level: AccessLevel | null | undefined, required: AccessLevel) =>
  !!level && accessRank[level] >= accessRank[required];
export const isStaff = (level: AccessLevel | null | undefined) => atLeast(level, "viewer");

const IST_MS = 5.5 * 3600 * 1000;

/** Today's date in India, as YYYY-MM-DD. */
export const todayIst = () => new Date(Date.now() + IST_MS).toISOString().slice(0, 10);
/** Current month key in India time, e.g. "2026-11". */
export const currentMonthKey = () => todayIst().slice(0, 7);

/** "2026-10" -> "October 2026" */
export function monthName(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, 1)).toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "14 Oct 2026" */
export function fmtDate(value: string | null | undefined) {
  if (!value) return "Date not recorded";
  const d = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "Sat, 21 Nov" */
export function fmtDay(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** 5 -> "5", 2.5 -> "2.5" */
export const fmtPoints = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** First month of the term the app tracks. */
export const TERM_START_MONTH = "2026-07";

/** Month keys from the start of the term to the current month (inclusive). */
export function termMonths(startMonth = TERM_START_MONTH): string[] {
  const current = currentMonthKey();
  const months: string[] = [];
  let [y, m] = startMonth.split("-").map(Number) as [number, number];
  const [cy, cm] = current.split("-").map(Number) as [number, number];
  while (y < cy || (y === cy && m <= cm)) {
    months.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
