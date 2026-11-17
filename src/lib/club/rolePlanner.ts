// Ported from the Floot app unchanged, apart from strict-mode types.
import type { MeetingRole } from "./types";

// Scores members for each role of a planned meeting. Pure, so it re-runs instantly
// in the browser whenever the VP-Ed team changes the focus options.

export interface CandidateMember {
  id: number;
  name: string;
  speakingOptOut: boolean;
  optOutNote: string | null;
  isNew: boolean;
  /** Days since they last attended or held a role; null = never. */
  daysSinceActive: number | null;
  daysSinceLastRole: number | null;
  totalRoles: number;
  termRoles: number;
  speeches: number;
  roleHistory: Partial<Record<MeetingRole, { count: number; lastDaysAgo: number | null }>>;
  interests: MeetingRole[];
  interestNote: string | null;
  speechRequest: {
    id: number;
    projectCode: string | null;
    pathName: string | null;
    speechTitle: string | null;
    waitingDays: number;
  } | null;
}

export type PlannerFocus = "interested" | "new_members" | "inactive" | "never_tried" | "spread";

export interface RoleSlot {
  key: string;
  role: MeetingRole;
  slot: number | null;
}

export interface RolePick {
  memberId: number;
  name: string;
  score: number;
  reasons: string[];
  cautions: string[];
  interested: boolean;
}

const FOCUS_OPTIONS: { key: PlannerFocus; label: string; hint: string }[] = [
  { key: "interested", label: "Members who asked", hint: "Boost people who ticked this role" },
  {
    key: "new_members",
    label: "New members",
    hint: "Give newer members a turn, starting with lighter roles",
  },
  {
    key: "inactive",
    label: "Bring back inactive members",
    hint: "People who haven't come in 3+ weeks",
  },
  { key: "never_tried", label: "Roles they've never done", hint: "Help members try something new" },
  {
    key: "spread",
    label: "Share roles fairly",
    hint: "Hold back people who already had many roles this term",
  },
];

const HEAVY: MeetingRole[] = ["tmod", "ge", "evaluator", "ttm_evaluator", "moc"];
const LIGHT: MeetingRole[] = [
  "timer",
  "ah_counter",
  "grammarian",
  "saa",
  "active_listener",
  "table_topic",
  "joke_master",
];

function scoreFor(
  m: CandidateMember,
  role: MeetingRole,
  focus: Set<PlannerFocus>,
): RolePick | null {
  if (role === "speaker" && m.speakingOptOut) return null;
  const reasons: string[] = [];
  const cautions: string[] = [];
  let score = 0;

  // Time since their last role: the longer, the more it's their turn.
  score += Math.min(m.daysSinceLastRole ?? 60, 60) * 0.5;
  if (m.daysSinceLastRole === null) reasons.push("No role yet");
  else if (m.daysSinceLastRole >= 21) reasons.push(`No role in ${m.daysSinceLastRole} days`);

  const interested = m.interests.includes(role);
  if (interested) {
    score += focus.has("interested") ? 30 : 10;
    reasons.push("Asked for this role");
  }

  const history = m.roleHistory[role];
  if (!history || history.count === 0) {
    score += focus.has("never_tried") ? 20 : 4;
    if (focus.has("never_tried")) reasons.push("Never done this role");
  } else if (history.lastDaysAgo !== null && history.lastDaysAgo <= 30) {
    score -= 20;
    cautions.push(
      `Did this role ${history.lastDaysAgo} day${history.lastDaysAgo === 1 ? "" : "s"} ago`,
    );
  }

  if (focus.has("new_members") && m.isNew) {
    score += 25 + (LIGHT.includes(role) ? 10 : 0);
    reasons.push("New member");
  }

  if (focus.has("inactive") && (m.daysSinceActive === null || m.daysSinceActive >= 21)) {
    score += 25;
    reasons.push(
      m.daysSinceActive === null
        ? "Hasn't been to a meeting yet"
        : `Away for ${m.daysSinceActive} days`,
    );
  }

  if (focus.has("spread") && m.termRoles > 0) {
    score -= m.termRoles * 1.5;
    if (m.termRoles >= 6) cautions.push(`Already had ${m.termRoles} roles this term`);
  }

  // Readiness for the heavier roles.
  if (
    (role === "evaluator" || role === "ttm_evaluator") &&
    m.speeches === 0 &&
    !(m.roleHistory.evaluator?.count || m.roleHistory.ge?.count)
  ) {
    score -= 25;
    cautions.push("Hasn't given a speech yet");
  } else if ((role === "tmod" || role === "ge" || role === "moc") && m.totalRoles < 4) {
    score -= m.totalRoles < 2 ? 40 : 25;
    cautions.push("Still new, pair with a mentor");
  } else if (HEAVY.includes(role) && m.isNew && !interested) {
    score -= 8;
  }

  if (role === "speaker") {
    if (m.speechRequest) {
      score += 60;
      const r = m.speechRequest;
      reasons.unshift(
        `Asked to speak${r.projectCode ? ` (${r.projectCode})` : ""} ${r.waitingDays} day${r.waitingDays === 1 ? "" : "s"} ago`,
      );
    } else if (m.speeches === 0) {
      reasons.push("Ice Breaker still to do");
    }
  }

  return {
    memberId: m.id,
    name: m.name,
    score: Math.round(score * 10) / 10,
    reasons,
    cautions,
    interested,
  };
}

/** Top picks for every role slot. The same person may appear under several roles. */
function suggestRoles(
  slots: RoleSlot[],
  members: CandidateMember[],
  focus: Set<PlannerFocus>,
  picksPerRole = 5,
): Record<string, RolePick[]> {
  const out: Record<string, RolePick[]> = {};
  for (const s of slots) {
    out[s.key] = members
      .map((m) => scoreFor(m, s.role, focus))
      .filter((p): p is RolePick => p !== null)
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, picksPerRole);
  }
  return out;
}

/** The usual agenda, based on a regular ATM meeting. */
const DEFAULT_ROLE_TEMPLATE: { role: MeetingRole; count: number }[] = [
  { role: "saa", count: 1 },
  { role: "tmod", count: 1 },
  { role: "active_listener", count: 1 },
  { role: "ge", count: 1 },
  { role: "timer", count: 1 },
  { role: "ah_counter", count: 1 },
  { role: "grammarian", count: 1 },
  { role: "ttm", count: 1 },
  { role: "ttm_evaluator", count: 1 },
  { role: "speaker", count: 3 },
  { role: "evaluator", count: 3 },
];

/** Roles a meeting can include, in agenda order. */
const PLANNABLE_ROLES: MeetingRole[] = [
  "saa",
  "tmod",
  "active_listener",
  "ge",
  "timer",
  "ah_counter",
  "grammarian",
  "ttm",
  "ttm_evaluator",
  "joke_master",
  "pitch_master",
  "moc",
  "speaker",
  "evaluator",
  "chief_saa",
  "contest_chair",
  "chief_judge",
  "ballot_counter",
  "test_speaker",
];

export const rolePlanner = { suggestRoles, FOCUS_OPTIONS, DEFAULT_ROLE_TEMPLATE, PLANNABLE_ROLES };
