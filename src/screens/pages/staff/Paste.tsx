import { celebrate } from "@/components/fx/confetti";
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ClipboardPaste, FilePlus2, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { useMeetingDetail, useMeetings, useMembers, usePlan, useSavePlan } from "@/lib/club/api";
import type { PlanData } from "@/lib/club/planner.functions";
import { clubMessageParser, type MeetingDraft, type NameMatch } from "@/lib/club/parser";
import { ErrorBox, Loading, PageHead, RequireLevel } from "../../AppShell";
import { MeetingEditor, type EditorMember } from "./MeetingEditor";

const EXAMPLE = `ANURAG Toastmasters Meeting #243
Date: 21st October 2026
Theme:- ...
SAA: ™️ Name
TMOD: ™️ Name
Speaker - 1: ™️ Name
Project: L1P2 (Presentation Mastery)
Title: ...
Evaluator - 1: ™️ Name`;

const matched = (memberId: number | null, name: string): NameMatch =>
  memberId
    ? { raw: name, cleaned: name, status: "matched", memberId, candidates: [memberId] }
    : {
        raw: name,
        cleaned: name,
        status: "guest",
        memberId: null,
        candidates: [],
        note: "Outside guest",
      };

type Detail = NonNullable<ReturnType<typeof useMeetingDetail>["data"]>;

function draftFromDetail(d: Detail): MeetingDraft {
  return {
    meetingNumber: d.meeting.meetingNumber,
    date: d.meeting.date,
    startTime: d.meeting.startTime,
    theme: d.meeting.theme,
    venue: d.meeting.venue,
    meetingType: d.meeting.meetingType,
    typeLabel: d.meeting.typeLabel,
    roles: d.roles
      .filter((r) => r.role !== "table_topic")
      .map((r) => ({
        key: `e${r.id}`,
        role: r.role,
        slot: r.slot,
        name: matched(r.memberId, r.name),
        projectCode: r.projectCode,
        pathName: r.pathName,
        speechTitle: r.speechTitle,
      })),
    attendance: d.meeting.attendanceRecorded
      ? d.attendance.map((a) => ({ key: `a${a.memberId}`, name: matched(a.memberId, a.name) }))
      : [],
    tableTopics: d.roles
      .filter((r) => r.role === "table_topic")
      .map((r) => ({ key: `t${r.id}`, name: matched(r.memberId, r.name) })),
    awards: d.awards.map((a) => ({
      key: `w${a.id}`,
      award: a.award,
      name: matched(a.memberId, a.name),
    })),
    noAwards: false,
    warnings: [],
  };
}

/** A planned meeting turned into a meeting draft. Role holders start as present; adjust after the meeting. */
function draftFromPlan(d: PlanData, nameOf: Map<number, string>): MeetingDraft {
  const counters: Record<string, number> = {};
  const roles = d.roles.filter((r) => r.memberId || r.guestName);
  const holders = [...new Set(roles.map((r) => r.memberId).filter((x): x is number => x !== null))];
  const name = (id: number | null, fallback: string | null) =>
    id ? (nameOf.get(id) ?? fallback ?? "Member") : (fallback ?? "Guest");
  return {
    meetingNumber: d.plan.meetingNumber,
    date: d.plan.date,
    startTime: d.plan.startTime,
    theme: d.plan.theme,
    venue: d.plan.venue,
    meetingType: d.plan.meetingType,
    typeLabel: d.plan.typeLabel,
    roles: roles.map((r) => {
      const speech = r.role === "speaker" && r.memberId ? d.speechDetails[r.memberId] : undefined;
      const slot =
        r.role === "speaker" || r.role === "evaluator"
          ? (r.slot ?? (counters[r.role] = (counters[r.role] ?? 0) + 1))
          : null;
      return {
        key: `p${r.id}`,
        role: r.role,
        slot,
        name: matched(r.memberId, name(r.memberId, r.memberName ?? r.guestName)),
        projectCode: speech?.projectCode ?? null,
        pathName: speech?.pathName ?? null,
        speechTitle: speech?.speechTitle ?? null,
      };
    }),
    attendance: holders.map((id) => ({ key: `a${id}`, name: matched(id, name(id, null)) })),
    tableTopics: [],
    awards: [],
    noAwards: false,
    warnings: [],
  };
}

const blankDraft = (meetingNumber: number | null): MeetingDraft => ({
  meetingNumber,
  date: null,
  startTime: null,
  theme: null,
  venue: "D-Block Seminar Hall",
  meetingType: "regular",
  typeLabel: null,
  roles: [],
  attendance: [],
  tableTopics: [],
  awards: [],
  noAwards: false,
  warnings: [],
});

export function PastePage({
  meeting,
  isNew,
  plan,
}: {
  meeting: number | null;
  isNew: boolean;
  plan: number | null;
}) {
  return (
    <RequireLevel level="editor">
      {plan ? <FromPlan planId={plan} /> : <Paste editNumber={meeting} isNew={isNew} />}
    </RequireLevel>
  );
}

/** Log a meeting that was planned in the Meeting planner, then mark the plan as held. */
function FromPlan({ planId }: { planId: number }) {
  const membersQ = useMembers();
  const meetingsQ = useMeetings();
  const planQ = usePlan(planId);
  const savePlan = useSavePlan();
  const members: EditorMember[] = useMemo(
    () => (membersQ.data ?? []).map((m) => ({ id: m.id, fullName: m.fullName, status: m.status })),
    [membersQ.data],
  );
  const nameOf = useMemo(() => new Map(members.map((m) => [m.id, m.fullName])), [members]);
  const existing = useMemo(
    () => (meetingsQ.data ?? []).map((m) => m.meetingNumber),
    [meetingsQ.data],
  );
  const error = membersQ.error ?? meetingsQ.error ?? planQ.error;
  return (
    <>
      <PageHead eyebrow="VP-Ed" title="Log a planned meeting">
        Roles come from the plan and role holders start as present. Add everyone else who attended,
        table topics speakers and winners, then save.
      </PageHead>
      {error ? (
        <ErrorBox error={error} />
      ) : !membersQ.data || !meetingsQ.data || !planQ.data ? (
        <Loading height={500} />
      ) : (
        <MeetingEditor
          key={`plan-${planId}`}
          draft={draftFromPlan(planQ.data, nameOf)}
          members={members}
          existingMeetingNumbers={existing}
          mode="new"
          onSaved={() => {
            celebrate();
            savePlan.mutate(
              { action: "set_status", planId, status: "held" },
              {
                onError: () =>
                  toast.error(
                    "Meeting saved, but the plan couldn't be marked as held. Do it from the planner.",
                  ),
              },
            );
          }}
        />
      )}
    </>
  );
}

function Paste({ editNumber, isNew }: { editNumber: number | null; isNew: boolean }) {
  const membersQ = useMembers();
  const meetingsQ = useMeetings();
  const detailQ = useMeetingDetail(editNumber);
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<{ id: string; draft: MeetingDraft }[]>([]);
  const [readOnce, setReadOnce] = useState(false);

  const members: EditorMember[] = useMemo(
    () => (membersQ.data ?? []).map((m) => ({ id: m.id, fullName: m.fullName, status: m.status })),
    [membersQ.data],
  );
  const existing = useMemo(
    () => (meetingsQ.data ?? []).map((m) => m.meetingNumber),
    [meetingsQ.data],
  );
  const nextNumber = existing.length ? Math.max(...existing) + 1 : null;
  const loading = !membersQ.data || !meetingsQ.data;

  if (membersQ.error) return <ErrorBox error={membersQ.error} />;

  if (editNumber) {
    return (
      <>
        <PageHead eyebrow="VP-Ed" title={`Edit meeting #${editNumber}`}>
          Change anything below, then save. Points update straight away.
        </PageHead>
        {detailQ.error ? (
          <ErrorBox error={detailQ.error} />
        ) : loading || !detailQ.data ? (
          <Loading height={500} />
        ) : (
          <MeetingEditor
            key={`edit-${editNumber}`}
            draft={draftFromDetail(detailQ.data)}
            members={members}
            existingMeetingNumbers={existing}
            mode="edit"
          />
        )}
      </>
    );
  }
  if (isNew) {
    return (
      <>
        <PageHead eyebrow="VP-Ed" title="New meeting">
          Fill in the meeting by hand. To save time, paste the WhatsApp roster in the{" "}
          <Link to="/paste">Paste Box</Link> instead.
        </PageHead>
        {loading ? (
          <Loading height={500} />
        ) : (
          <MeetingEditor
            key="new"
            draft={blankDraft(nextNumber)}
            members={members}
            existingMeetingNumbers={existing}
            mode="new"
          />
        )}
      </>
    );
  }

  const read = () => {
    const parsed = clubMessageParser.parse(
      text,
      (membersQ.data ?? []).map((m) => ({
        id: m.id,
        fullName: m.fullName,
        displayName: m.displayName,
        aliases: m.aliases,
      })),
    );
    setDrafts(parsed.map((draft, i) => ({ id: `${Date.now()}-${i}`, draft })));
    setReadOnce(true);
  };

  return (
    <>
      <PageHead
        eyebrow="VP-Ed"
        title="Paste Box"
        actions={
          <Link to="/paste" search={{ new: 1 }} className="btn ghost">
            <FilePlus2 size={16} /> New meeting by hand
          </Link>
        }
      >
        Paste any club WhatsApp message: the meeting roster, the attendance list, table topics
        speakers or the winners. You can paste several meetings at once.
      </PageHead>
      <section className="card">
        <label htmlFor="paste-input" className="field" style={{ fontSize: 15 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <ClipboardPaste size={16} /> Message
          </span>
          <textarea
            id="paste-input"
            className="textarea"
            rows={12}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={EXAMPLE}
          />
        </label>
        <div className="between" style={{ alignItems: "center" }}>
          <span className="muted small" style={{ maxWidth: 520, lineHeight: 1.45 }}>
            Nothing is saved until you review it and press Save. Outside guests like DTMs are kept
            as guests and don't get points.
          </span>
          <span className="pills">
            {text && (
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setText("");
                  setDrafts([]);
                  setReadOnce(false);
                }}
              >
                Clear
              </button>
            )}
            <button type="button" className="btn" onClick={read} disabled={!text.trim() || loading}>
              <Wand2 size={16} /> Read message
            </button>
          </span>
        </div>
      </section>
      {readOnce && drafts.length === 0 && (
        <div className="empty" style={{ display: "flex", gap: 10 }}>
          <Sparkles size={20} />I couldn't find a meeting in that message. Check that it includes a
          meeting number like "Meeting #243", or create the meeting by hand.
        </div>
      )}
      {drafts.length > 0 && (
        <>
          <h2 className="section-title">
            {drafts.length === 1 ? "Here's what I found" : `Found ${drafts.length} meetings`} ·
            review and save
          </h2>
          {drafts.map(({ id, draft }) => (
            <MeetingEditor
              key={id}
              draft={draft}
              members={members}
              existingMeetingNumbers={existing}
              mode="paste"
              onDiscard={() => setDrafts((list) => list.filter((d) => d.id !== id))}
            />
          ))}
        </>
      )}
    </>
  );
}
