// Ported from the Floot app unchanged, apart from strict-mode type assertions.
/* eslint-disable no-misleading-character-class, no-useless-escape -- emoji and dash patterns kept exactly as in the proven Floot parser */
import type { AwardType, MeetingRole, MeetingType } from "./types";

// Reads the club's WhatsApp messages (meeting rosters, attendance lists,
// table topics speakers and best-performer winners) into structured drafts.
// Pure functions, safe to run in the browser.

export interface ParserMember {
  id: number;
  fullName: string;
  displayName: string;
  aliases?: string[];
}

export type MatchStatus = "matched" | "unsure" | "guest" | "unmatched";

export interface NameMatch {
  raw: string;
  cleaned: string;
  status: MatchStatus;
  memberId: number | null;
  candidates: number[];
  note?: string;
}

export interface DraftRole {
  key: string;
  role: MeetingRole;
  slot: number | null;
  name: NameMatch;
  projectCode: string | null;
  pathName: string | null;
  speechTitle: string | null;
}

export interface DraftAward {
  key: string;
  award: AwardType;
  name: NameMatch;
}

export interface DraftPerson {
  key: string;
  name: NameMatch;
}

export interface MeetingDraft {
  meetingNumber: number | null;
  date: string | null; // YYYY-MM-DD
  startTime: string | null;
  theme: string | null;
  venue: string | null;
  meetingType: MeetingType;
  typeLabel: string | null;
  roles: DraftRole[] | null; // null = message had no roster
  attendance: DraftPerson[] | null;
  tableTopics: DraftPerson[] | null;
  awards: DraftAward[] | null;
  noAwards: boolean; // message said there were no best performers
  warnings: string[];
}

const PATHWAYS = [
  "Presentation Mastery",
  "Dynamic Leadership",
  "Engaging Humour",
  "Motivational Strategies",
  "Persuasive Influence",
  "Visionary Communication",
  "Leadership Development",
  "Effective Coaching",
  "Innovative Planning",
  "Strategic Relationships",
  "Team Collaboration",
];

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

let keyCounter = 0;
const nextKey = () => `k${++keyCounter}`;

/** Removes emoji, ™️ marks and stray symbols, keeps letters, digits and basic punctuation. */
function stripDecor(s: string): string {
  return s
    .replace(/[\u2122\u00AE\u00A9]/g, " ")
    .replace(
      /[\u{1F000}-\u{1FFFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{25A0}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu,
      " ",
    )
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev! + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

const normalize = (s: string) =>
  stripDecor(s)
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const tokensOf = (s: string) =>
  normalize(s)
    .split(" ")
    .filter((t) => t.length > 1);

interface IndexedMember {
  id: number;
  keys: string[];
  tokens: string[];
}

function indexMembers(members: ParserMember[]): IndexedMember[] {
  return members.map((m) => {
    const names = [m.fullName, m.displayName, ...(m.aliases ?? [])];
    return {
      id: m.id,
      keys: names.map(normalize),
      tokens: [...new Set(names.flatMap(tokensOf))],
    };
  });
}

function tokenMatches(token: string, memberToken: string): "exact" | "fuzzy" | null {
  if (token === memberToken) return "exact";
  if (
    token.length >= 4 &&
    memberToken.length >= 4 &&
    levenshtein(token, memberToken) <= (token.length >= 7 ? 2 : 1)
  )
    return "fuzzy";
  return null;
}

/** Matches a written name (e.g. "™️ Sreeyam", "DTM Srinidhi", "Guest Sai") to a member. */
function matchName(rawInput: string, index: IndexedMember[]): NameMatch {
  const raw = stripDecor(rawInput)
    .replace(/[.,;:]+$/g, "")
    .trim();
  const lower = raw.toLowerCase();
  // DTMs and other titled outside guests, or explicit guests.
  if (/^(dtm|guest)\b/.test(lower) || /\bguest\b/.test(lower)) {
    return {
      raw,
      cleaned: raw.replace(/^guest\s+/i, ""),
      status: "guest",
      memberId: null,
      candidates: [],
      note: "Outside guest",
    };
  }
  const cleaned = raw.replace(/^(tm|mr|ms|mrs|dr)\.?\s+/i, "").trim();
  const norm = normalize(cleaned);
  if (!norm) return { raw, cleaned, status: "unmatched", memberId: null, candidates: [] };

  const exact = index.filter((m) => m.keys.includes(norm));
  if (exact.length === 1)
    return { raw, cleaned, status: "matched", memberId: exact[0]!.id, candidates: [exact[0]!.id] };

  const tokens = tokensOf(cleaned);
  if (tokens.length === 0)
    return { raw, cleaned, status: "unmatched", memberId: null, candidates: [] };
  const scored = index
    .map((m) => {
      let fuzzy = false;
      const ok = tokens.every((t) => {
        const results = m.tokens.map((mt) => tokenMatches(t, mt));
        if (results.includes("exact")) return true;
        if (results.includes("fuzzy")) {
          fuzzy = true;
          return true;
        }
        return false;
      });
      return ok ? { id: m.id, fuzzy } : null;
    })
    .filter((x): x is { id: number; fuzzy: boolean } => !!x);

  const exactHits = scored.filter((s) => !s.fuzzy);
  if (exactHits.length === 1)
    return {
      raw,
      cleaned,
      status: "matched",
      memberId: exactHits[0]!.id,
      candidates: [exactHits[0]!.id],
    };
  if (exactHits.length > 1) {
    return {
      raw,
      cleaned,
      status: "unsure",
      memberId: null,
      candidates: exactHits.map((s) => s.id),
      note: "More than one member matches",
    };
  }
  if (scored.length === 1) {
    return {
      raw,
      cleaned,
      status: "unsure",
      memberId: scored[0]!.id,
      candidates: [scored[0]!.id],
      note: "Spelling differs, please confirm",
    };
  }
  if (scored.length > 1) {
    return {
      raw,
      cleaned,
      status: "unsure",
      memberId: null,
      candidates: scored.map((s) => s.id),
      note: "More than one member matches",
    };
  }
  return {
    raw,
    cleaned,
    status: "unmatched",
    memberId: null,
    candidates: [],
    note: "Not in the member list. Saved as a guest unless you pick a member",
  };
}

function parseDate(text: string): string | null {
  const m = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?([A-Za-z]{3,9})[,\s]+(\d{4})/);
  if (m) {
    const month = MONTHS[m[2]!.toLowerCase()];
    if (month)
      return `${m[3]}-${String(month).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
  }
  const n = text.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (n) {
    const year = n[3]!.length === 2 ? `20${n[3]}` : n[3]!;
    return `${year}-${String(Number(n[2])).padStart(2, "0")}-${String(Number(n[1])).padStart(2, "0")}`;
  }
  return null;
}

function parseProject(text: string): { code: string | null; path: string | null } {
  const code = text.match(/L(?:evel)?\s*(\d)\s*[,\s]*P(?:roject)?\s*(\d)/i);
  const lowered = text.toLowerCase().replace(/humor\b/, "humour");
  const path =
    PATHWAYS.find((p) => lowered.includes(p.toLowerCase())) ??
    (/elective/i.test(text) ? "Elective" : null);
  return {
    code: code ? `L${code[1]}P${code[2]}` : /ice[\s-]?breaker/i.test(text) ? "L1P1" : null,
    path,
  };
}

/** Maps a roster label (text before the colon) to a role. Order matters. */
function roleFromLabel(label: string): { role: MeetingRole; slot: number | null } | null {
  const l = normalize(label);
  const num = label.match(/(\d+)(?:\.\d+)?/);
  const slot = num ? Number(num[1]) : null;
  if (/\b(ttm|table topics? master) ?eval/.test(l) || /\btt evaluator\b/.test(l))
    return { role: "ttm_evaluator", slot: null };
  if (/\bchief saa\b/.test(l)) return { role: "chief_saa", slot: null };
  if (/\bsaa\b|sergeant/.test(l)) return { role: "saa", slot: null };
  if (/\btmod\b|toastmaster of the day/.test(l)) return { role: "tmod", slot: null };
  if (/listener/.test(l)) return { role: "active_listener", slot: null };
  if (/\bge\b|general evaluator/.test(l)) return { role: "ge", slot: null };
  if (/\btimer\b/.test(l)) return { role: "timer", slot: null };
  if (/\bah\b|ah counter/.test(l)) return { role: "ah_counter", slot: null };
  if (/\bwmg\b|grammarian|word master/.test(l)) return { role: "grammarian", slot: null };
  if (/\bttm\b|table topics? master/.test(l)) return { role: "ttm", slot: null };
  if (/joke ?master/.test(l)) return { role: "joke_master", slot: null };
  if (/pitch ?master/.test(l)) return { role: "pitch_master", slot: null };
  if (/\bmoc\b|master of ceremon/.test(l)) return { role: "moc", slot: null };
  if (/ballot/.test(l)) return { role: "ballot_counter", slot: null };
  if (/test speaker/.test(l)) return { role: "test_speaker", slot: null };
  if (/contest chair/.test(l)) return { role: "contest_chair", slot: null };
  if (/chief judge/.test(l)) return { role: "chief_judge", slot: null };
  if (/\bspeaker\b/.test(l)) return { role: "speaker", slot };
  if (/\bevaluator\b/.test(l)) return { role: "evaluator", slot };
  return null;
}

const AWARD_PATTERNS: { re: RegExp; award: AwardType }[] = [
  { re: /^short[\s-]*term\s+role\s*player/i, award: "best_short_term_role" },
  { re: /^long[\s-]*term\s+role\s*player/i, award: "best_long_term_role" },
  { re: /^table\s+topics?\s+speaker/i, award: "best_table_topics" },
  { re: /^active\s+listener/i, award: "best_active_listener" },
  { re: /^evaluator/i, award: "best_evaluator" },
  { re: /^speaker/i, award: "best_speaker" },
];

function splitNames(text: string): string[] {
  return text
    .split(/,|\n|\band\b|&/i)
    .map((s) =>
      stripDecor(s)
        .replace(/^[-•\d.)\s]+/, "")
        .replace(/[.]+$/, "")
        .trim(),
    )
    .filter((s) => s.length > 1 && !/^(nil|none|na|n\/a)$/i.test(s));
}

const HEADER_ATTENDANCE = /^\s*(attendance|present|attendees)\b\s*[:\-]?\s*(.*)$/i;
const HEADER_TT = /^\s*table\s*topics?\s*speakers?\s*[:\-]?\s*(.*)$/i;
const IS_AWARD_LINE = /^\s*(best\b|no best)/i;
const IS_FIELD = /^\s*(date|time|venue|theme|role\s*players?)\b/i;

function parseMeetingChunk(
  chunk: string,
  index: IndexedMember[],
  meetingNumber: number | null,
): MeetingDraft {
  const draft: MeetingDraft = {
    meetingNumber,
    date: null,
    startTime: null,
    theme: null,
    venue: null,
    meetingType: "regular",
    typeLabel: null,
    roles: null,
    attendance: null,
    tableTopics: null,
    awards: null,
    noAwards: false,
    warnings: [],
  };
  const header = chunk.split("\n").slice(0, 3).join(" ");
  if (/open\s*house/i.test(header)) {
    draft.meetingType = "open_house";
    draft.typeLabel = "Open House";
  } else if (/contest/i.test(header)) draft.meetingType = "contest";
  else if (/caf[eé]/i.test(header)) draft.meetingType = "cafe";
  else if (/online/i.test(header)) draft.meetingType = "online";

  const lines = chunk.split("\n").map((l) => l.replace(/\r/g, ""));
  let section: "roster" | "attendance" | "tt" | "awards" = "roster";
  const attendanceNames: string[] = [];
  const ttNames: string[] = [];
  const awardLines: string[] = [];
  const roles: DraftRole[] = [];
  let lastSpeaker: DraftRole | null = null;

  for (const rawLine of lines) {
    const line = stripDecor(rawLine);
    if (!line) continue;

    const att = line.match(HEADER_ATTENDANCE);
    if (att) {
      section = "attendance";
      if (att[2]) attendanceNames.push(...splitNames(att[2]));
      continue;
    }
    const tt = line.match(HEADER_TT) ?? line.match(/^\s*table\s*topics?\s*speakers?\s+(.+)$/i);
    if (tt) {
      section = "tt";
      if (tt[1]) ttNames.push(...splitNames(tt[1]));
      continue;
    }
    if (IS_AWARD_LINE.test(line)) {
      section = "awards";
      awardLines.push(line);
      continue;
    }

    const colon = line.indexOf(":");
    const label = colon > -1 ? line.slice(0, colon) : "";
    const value =
      colon > -1
        ? line
            .slice(colon + 1)
            .replace(/^[\s:-]+/, "")
            .trim()
        : "";

    if (IS_FIELD.test(line) && colon > -1) {
      section = "roster";
      const field = normalize(label);
      if (field.startsWith("date")) draft.date = parseDate(value) ?? draft.date;
      else if (field.startsWith("time")) draft.startTime = value || null;
      else if (field.startsWith("venue")) draft.venue = value || null;
      else if (field.startsWith("theme")) draft.theme = value.replace(/^-+\s*/, "").trim() || null;
      continue;
    }

    if (colon > -1 && /^\s*project\b/i.test(label)) {
      if (lastSpeaker) {
        const p = parseProject(value);
        lastSpeaker.projectCode = p.code;
        lastSpeaker.pathName = p.path;
      }
      continue;
    }
    if (colon > -1 && /^\s*title\b/i.test(label)) {
      if (lastSpeaker)
        lastSpeaker.speechTitle = value.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim() || null;
      continue;
    }

    if (colon > -1 && value) {
      const role = roleFromLabel(label);
      if (role) {
        section = "roster";
        const entry: DraftRole = {
          key: nextKey(),
          role: role.role,
          slot: role.slot,
          name: matchName(value, index),
          projectCode: null,
          pathName: null,
          speechTitle: null,
        };
        roles.push(entry);
        lastSpeaker = role.role === "speaker" ? entry : lastSpeaker;
        continue;
      }
    }

    if (section === "attendance") attendanceNames.push(...splitNames(line));
    else if (section === "tt") ttNames.push(...splitNames(line));
    else if (section === "awards") awardLines.push(line);
  }

  if (roles.length > 0) draft.roles = roles;
  if (attendanceNames.length > 0) {
    draft.attendance = dedupe(
      attendanceNames.map((n) => ({ key: nextKey(), name: matchName(n, index) })),
    );
  }
  if (ttNames.length > 0)
    draft.tableTopics = ttNames.map((n) => ({ key: nextKey(), name: matchName(n, index) }));

  if (awardLines.length > 0) {
    const joined = awardLines.join(" ");
    if (
      /no best/i.test(joined) &&
      !/\bbest\s+(short|long|speaker|evaluator|table|active)/i.test(
        joined.replace(/no best[^.]*/i, ""),
      )
    ) {
      draft.noAwards = true;
      draft.awards = [];
    } else {
      const awards: DraftAward[] = [];
      for (const segment of joined
        .split(/\bbest\b/i)
        .map((s) => s.trim())
        .filter(Boolean)) {
        const pattern = AWARD_PATTERNS.find((p) => p.re.test(segment));
        if (!pattern) continue;
        const name = segment
          .replace(pattern.re, "")
          .replace(/^[\s:\-–]+/, "")
          .trim();
        if (!name) continue;
        awards.push({ key: nextKey(), award: pattern.award, name: matchName(name, index) });
      }
      draft.awards = awards;
    }
  }

  // Checks that help catch mistakes before saving.
  if (draft.attendance) {
    const present = new Set(draft.attendance.map((a) => a.name.memberId).filter(Boolean));
    const missing = [
      ...(draft.roles ?? [])
        .filter((r) => r.name.memberId && !present.has(r.name.memberId))
        .map((r) => r.name.cleaned),
      ...(draft.tableTopics ?? [])
        .filter((t) => t.name.memberId && !present.has(t.name.memberId))
        .map((t) => t.name.cleaned),
    ];
    if (missing.length > 0) {
      draft.warnings.push(
        `Not on the attendance list: ${[...new Set(missing)].join(", ")}. Their roles won't count unless they're marked present.`,
      );
    }
  }
  if (!draft.meetingNumber) draft.warnings.push("No meeting number found. Enter it before saving.");
  return draft;
}

function dedupe(people: DraftPerson[]): DraftPerson[] {
  const seen = new Set<string>();
  return people.filter((p) => {
    const k = p.name.memberId ? `m${p.name.memberId}` : `g${normalize(p.name.cleaned)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export const clubMessageParser = {
  /** Splits a pasted message into one draft per meeting it mentions. */
  parse(text: string, members: ParserMember[]): MeetingDraft[] {
    const index = indexMembers(members);
    const normalized = text.replace(/\r\n/g, "\n");
    const marker = /^[^\n]*?\bmeeting\s*(?:no\.?|number)?\s*#?\s*(\d{2,4})\b[^\n]*$/gim;
    const hits: { index: number; number: number }[] = [];
    let m: RegExpExecArray | null;
    while ((m = marker.exec(normalized))) hits.push({ index: m.index, number: Number(m[1]) });

    if (hits.length === 0) return [parseMeetingChunk(normalized, index, null)];
    const drafts: MeetingDraft[] = [];
    const prefix = normalized.slice(0, hits[0]!.index).trim();
    hits.forEach((hit, i) => {
      const end = i + 1 < hits.length ? hits[i + 1]!.index : normalized.length;
      let chunk = normalized.slice(hit.index, end);
      // A short note before the first meeting header (e.g. "239 was MOT") is ignored.
      if (i === 0 && prefix && prefix.split("\n").length > 3) chunk = `${prefix}\n${chunk}`;
      drafts.push(parseMeetingChunk(chunk, index, hit.number));
    });
    // Merge drafts that refer to the same meeting.
    const merged = new Map<number, MeetingDraft>();
    for (const d of drafts) {
      const existing = d.meetingNumber ? merged.get(d.meetingNumber) : undefined;
      if (!existing) {
        merged.set(d.meetingNumber ?? -merged.size - 1, d);
        continue;
      }
      existing.date ??= d.date;
      existing.theme ??= d.theme;
      existing.venue ??= d.venue;
      existing.roles ??= d.roles;
      existing.attendance ??= d.attendance;
      existing.tableTopics ??= d.tableTopics;
      existing.awards ??= d.awards;
      existing.warnings.push(...d.warnings);
    }
    return [...merged.values()].filter(
      (d) => d.roles || d.attendance || d.tableTopics || d.awards || d.date,
    );
  },
  matchName(raw: string, members: ParserMember[]) {
    return matchName(raw, indexMembers(members));
  },
};
