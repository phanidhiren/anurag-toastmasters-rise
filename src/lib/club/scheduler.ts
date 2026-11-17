// Ported from the Floot app unchanged, apart from strict-mode types.
import type { CalendarKind, MeetingType } from "./types";

// Suggests meeting dates that avoid exams, holidays and other meetings, spread evenly
// across the chosen range. Pure: runs in the browser so the VP-Ed team can tweak and re-run.

export type DayType = "weekday" | "weekend" | "any";

export interface ScheduleRequest {
  key: string;
  meetingType: MeetingType;
  typeLabel: string | null;
  count: number;
  dayType: DayType;
}

export interface CalendarBlock {
  id: number;
  title: string;
  kind: CalendarKind;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD, inclusive
}

export interface ScheduleOptions {
  from: string;
  to: string;
  today: string;
  requests: ScheduleRequest[];
  blocks: CalendarBlock[];
  /** Days that already have a meeting or a plan. */
  taken: { date: string; label: string }[];
  /** Days to keep free before an exam starts. */
  examBufferDays: number;
  avoidHolidays: boolean;
  /** 1 = Monday … 5 = Friday. Empty = no preference. */
  preferredWeekdays: number[];
  /** 6 = Saturday, 0 = Sunday, null = no preference. */
  preferredWeekendDay: 0 | 6 | null;
}

export interface DateOption {
  date: string;
  reasons: string[];
  cautions: string[];
}

export interface SuggestedMeeting extends DateOption {
  requestKey: string;
  meetingType: MeetingType;
  typeLabel: string | null;
  alternatives: DateOption[];
}

export interface ScheduleResult {
  meetings: SuggestedMeeting[];
  unplaced: {
    requestKey: string;
    meetingType: MeetingType;
    typeLabel: string | null;
    missing: number;
    why: string;
  }[];
  /** Calendar entries inside the range, for context. */
  inRange: CalendarBlock[];
  freeDays: { weekday: number; weekend: number };
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MS_DAY = 86400000;

const toTime = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (t: number) => new Date(t).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => toIso(toTime(iso) + n * MS_DAY);
const diffDays = (a: string, b: string) => Math.round((toTime(a) - toTime(b)) / MS_DAY);
const dayOf = (iso: string) => new Date(toTime(iso)).getUTCDay();
const isWeekend = (iso: string) => {
  const d = dayOf(iso);
  return d === 0 || d === 6;
};
const shortDate = (iso: string) =>
  new Date(toTime(iso)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

interface DayInfo {
  blocked: string | null;
  blockedForOnline: string | null;
  cautions: string[];
  goodForOnline: string | null;
}

function describeDays(opts: ScheduleOptions, days: string[]): Map<string, DayInfo> {
  const takenByDate = new Map(opts.taken.map((t) => [t.date, t.label]));
  const info = new Map<string, DayInfo>();
  for (const day of days) {
    let blocked: string | null = null;
    let blockedForOnline: string | null = null;
    const cautions: string[] = [];
    let goodForOnline: string | null = null;
    const block = (why: string, alsoOnline: boolean) => {
      blocked ??= why;
      if (alsoOnline) blockedForOnline ??= why;
    };

    if (day < opts.today) block("In the past", true);
    const taken = takenByDate.get(day);
    if (taken) block(`${taken} is on this day`, true);

    for (const b of opts.blocks) {
      const inside = day >= b.startDate && day <= b.endDate;
      if (b.kind === "exam") {
        const before = diffDays(b.startDate, day);
        if (inside) block(`During ${b.title}`, true);
        else if (before > 0 && before <= opts.examBufferDays)
          block(`${before} day${before === 1 ? "" : "s"} before ${b.title}`, true);
        else if (before > opts.examBufferDays && before <= opts.examBufferDays + 4)
          cautions.push(`${b.title} starts ${before} days later`);
      } else if (b.kind === "holiday" && inside) {
        if (opts.avoidHolidays) block(`Holiday: ${b.title}`, false);
        goodForOnline = `Holiday (${b.title}), people may be away, so online works`;
      } else if (b.kind === "blocked" && inside) {
        block(b.title, true);
      } else if ((b.kind === "college_event" || b.kind === "club_event") && inside) {
        cautions.push(`Clashes with ${b.title}`);
      }
    }
    info.set(day, { blocked, blockedForOnline, cautions, goodForOnline });
  }
  return info;
}

const fits = (day: string, dayType: DayType) =>
  dayType === "any" ? true : dayType === "weekend" ? isWeekend(day) : !isWeekend(day);

function suggestSchedule(opts: ScheduleOptions): ScheduleResult {
  const from = opts.from < opts.today ? opts.today : opts.from;
  const days = from <= opts.to ? eachDay(from, opts.to) : [];
  const info = describeDays(opts, days);
  const usable = (day: string, type: MeetingType) => {
    const d = info.get(day);
    if (!d) return false;
    return type === "online" ? !d.blockedForOnline : !d.blocked;
  };
  const examsInRange = opts.blocks.some(
    (b) => b.kind === "exam" && b.endDate >= from && b.startDate <= opts.to,
  );

  // Spread against meetings that already exist near the range too.
  const anchors = opts.taken
    .map((t) => t.date)
    .filter((d) => Math.abs(diffDays(d, from)) <= 45 || Math.abs(diffDays(d, opts.to)) <= 45);
  const chosen: { date: string; slotIndex: number }[] = [];

  type Slot = { index: number; req: ScheduleRequest };
  const slots: Slot[] = [];
  for (const req of opts.requests)
    for (let i = 0; i < Math.max(0, req.count); i++) slots.push({ index: slots.length, req });

  const scoreDay = (day: string, req: ScheduleRequest, others: string[]) => {
    const d = info.get(day)!;
    const all = [...anchors, ...others];
    const gap = all.length ? Math.min(...all.map((o) => Math.abs(diffDays(day, o)))) : 99;
    let score = Math.min(gap, 14) * 10;
    if (gap === 0) score -= 1000;
    const dow = dayOf(day);
    if (!isWeekend(day) && opts.preferredWeekdays.includes(dow)) score += 15;
    if (isWeekend(day) && opts.preferredWeekendDay !== null && dow === opts.preferredWeekendDay)
      score += 15;
    if (req.meetingType === "online" && d.goodForOnline) score += 6;
    score -= d.cautions.filter((c) => c.startsWith("Clashes")).length * 25;
    score -= d.cautions.filter((c) => !c.startsWith("Clashes")).length * 6;
    return { score, gap };
  };

  const explain = (day: string, req: ScheduleRequest, others: string[]): DateOption => {
    const d = info.get(day)!;
    const { gap } = scoreDay(day, req, others);
    const reasons: string[] = [DAY_NAMES[dayOf(day)] ?? ""];
    if (examsInRange) reasons.push("Clear of exams");
    if (gap < 99) reasons.push(`${gap} day${gap === 1 ? "" : "s"} from the nearest other meeting`);
    if (req.meetingType === "online" && d.goodForOnline) reasons.push(d.goodForOnline);
    return { date: day, reasons, cautions: d.cautions };
  };

  // Greedy farthest-point placement: each step takes the free day that sits furthest from
  // every meeting already placed, which spreads meetings evenly across the range.
  const remaining = [...slots];
  const placed = new Map<number, string>();
  const failed: Slot[] = [];
  while (remaining.length) {
    let best: { slot: Slot; day: string; score: number } | null = null;
    for (const slot of remaining) {
      for (const day of days) {
        if (!fits(day, slot.req.dayType) || !usable(day, slot.req.meetingType)) continue;
        if (chosen.some((c) => c.date === day)) continue;
        const { score } = scoreDay(
          day,
          slot.req,
          chosen.map((c) => c.date),
        );
        const adjusted = score - diffDays(day, from) * 0.01; // earlier day wins ties
        if (!best || adjusted > best.score) best = { slot, day, score: adjusted };
      }
    }
    if (!best) {
      failed.push(...remaining.splice(0));
      break;
    }
    placed.set(best.slot.index, best.day);
    chosen.push({ date: best.day, slotIndex: best.slot.index });
    remaining.splice(remaining.indexOf(best.slot), 1);
  }

  const meetings: SuggestedMeeting[] = slots
    .filter((s) => placed.has(s.index))
    .map((s) => {
      const day = placed.get(s.index)!;
      const others = chosen.filter((c) => c.slotIndex !== s.index).map((c) => c.date);
      const alternatives = days
        .filter(
          (d) =>
            d !== day &&
            fits(d, s.req.dayType) &&
            usable(d, s.req.meetingType) &&
            !chosen.some((c) => c.date === d),
        )
        .map((d) => ({
          d,
          score: scoreDay(d, s.req, others).score - Math.abs(diffDays(d, day)) * 0.5,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 2)
        .map(({ d }) => explain(d, s.req, others));
      return {
        ...explain(day, s.req, others),
        requestKey: s.req.key,
        meetingType: s.req.meetingType,
        typeLabel: s.req.typeLabel,
        alternatives,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const unplacedMap = new Map<string, ScheduleResult["unplaced"][number]>();
  for (const s of failed) {
    const e = unplacedMap.get(s.req.key) ?? {
      requestKey: s.req.key,
      meetingType: s.req.meetingType,
      typeLabel: s.req.typeLabel,
      missing: 0,
      why: `No free ${s.req.dayType === "any" ? "" : `${s.req.dayType} `}days left between ${shortDate(from)} and ${shortDate(opts.to)} after exams, holidays and other meetings.`,
    };
    e.missing += 1;
    unplacedMap.set(s.req.key, e);
  }

  const freeDays = { weekday: 0, weekend: 0 };
  for (const d of days)
    if (usable(d, "regular")) freeDays[isWeekend(d) ? "weekend" : "weekday"] += 1;

  return {
    meetings,
    unplaced: [...unplacedMap.values()],
    inRange: opts.blocks.filter((b) => b.endDate >= from && b.startDate <= opts.to),
    freeDays,
  };
}

export const meetingScheduler = {
  suggestSchedule,
  eachDay,
  addDays,
  diffDays,
  isWeekend,
  dayOf,
  shortDate,
  DAY_NAMES,
};
