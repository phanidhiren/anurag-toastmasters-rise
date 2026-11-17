import { useState, type FormEvent } from "react";
import {
  EyeOff,
  Heart,
  Lightbulb,
  MessageCircleWarning,
  MessageSquarePlus,
  Send,
} from "lucide-react";
import {
  useFeedbackInbox,
  useMe,
  useMyFeedback,
  useReplyFeedback,
  useSendFeedback,
} from "@/lib/club/api";
import type { FeedbackInboxItem } from "@/lib/club/planner.functions";
import { atLeast, fmtDate } from "@/lib/club/labels";
import type { FeedbackCategory, FeedbackStatus } from "@/lib/club/types";
import { ErrorBox, Loading, PageHead } from "../AppShell";

const CATEGORIES = [
  { key: "suggestion", label: "Suggestion", icon: Lightbulb },
  { key: "request", label: "Request", icon: MessageSquarePlus },
  { key: "complaint", label: "Concern", icon: MessageCircleWarning },
  { key: "appreciation", label: "Appreciation", icon: Heart },
] as const;
const CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  suggestion: "Suggestion",
  request: "Request",
  complaint: "Concern",
  appreciation: "Appreciation",
};
const STATUS: Record<FeedbackStatus, { label: string; pill: string }> = {
  new: { label: "New", pill: "" },
  in_progress: { label: "Working on it", pill: "gold" },
  done: { label: "Done", pill: "green" },
};

export function FeedbackPage() {
  const me = useMe();
  const team = atLeast(me.data?.user.accessLevel, "editor");
  const mine = useMyFeedback();
  const send = useSendFeedback();
  const [category, setCategory] = useState<FeedbackCategory>("suggestion");
  const [message, setMessage] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send.mutate(
      { category, message: message.trim(), anonymous },
      { onSuccess: () => setMessage("") },
    );
  };
  return (
    <>
      <PageHead eyebrow="Club" title="Feedback">
        Suggestions, requests, concerns and appreciation. Every message is read by the VP-Ed team.
      </PageHead>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <form onSubmit={submit} className="card">
          <h2>Share feedback</h2>
          <div
            className="kinds"
            role="radiogroup"
            aria-label="Type of feedback"
            style={{ gridTemplateColumns: "repeat(auto-fill, minmax(118px, 1fr))" }}
          >
            {CATEGORIES.map((c) => {
              const Icon = c.icon;
              return (
                <button
                  key={c.key}
                  type="button"
                  role="radio"
                  aria-checked={category === c.key}
                  className="kind"
                  onClick={() => setCategory(c.key)}
                >
                  <Icon size={18} aria-hidden="true" />
                  <strong>{c.label}</strong>
                </button>
              );
            })}
          </div>
          <label className="field">
            Your message
            <textarea
              className="textarea"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={5}
              maxLength={2000}
              placeholder={
                category === "appreciation"
                  ? "Who or what made your week at ATM?"
                  : category === "complaint"
                    ? "What's bothering you? The more specific, the easier it is to fix."
                    : "What would make the club better for you?"
              }
            />
          </label>
          <label className="switchrow">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
            />
            <span>
              <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <EyeOff size={14} /> Send anonymously
              </strong>
              <span className="muted small" style={{ display: "block" }}>
                Your name is hidden from everyone in the app, including the VP-Ed team. You can
                still read their reply here.
              </span>
            </span>
          </label>
          <button
            type="submit"
            className="btn"
            disabled={send.isPending || message.trim().length < 5}
          >
            <Send size={16} /> {send.isPending ? "Sending…" : "Send feedback"}
          </button>
        </form>

        <section className="card">
          <h2>Your feedback</h2>
          {mine.error ? (
            <ErrorBox error={mine.error} />
          ) : !mine.data ? (
            <Loading height={140} />
          ) : mine.data.length === 0 ? (
            <p className="empty">
              Nothing sent yet. Replies from the VP-Ed team will show up here.
            </p>
          ) : (
            <ul className="history">
              {mine.data.map((f) => (
                <li key={f.id}>
                  <div className="pills" style={{ alignItems: "center" }}>
                    <span className="pill grey">{CATEGORY_LABEL[f.category]}</span>
                    {f.isAnonymous && <span className="muted small">Anonymous</span>}
                    <span className={`pill ${STATUS[f.status].pill}`}>
                      {STATUS[f.status].label}
                    </span>
                    <span className="muted small" style={{ marginLeft: "auto" }}>
                      {fmtDate(f.createdAt)}
                    </span>
                  </div>
                  <p style={{ margin: 0, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{f.message}</p>
                  {f.reply && (
                    <div className="reply">
                      <strong style={{ display: "block", fontSize: 13 }}>
                        {f.repliedByName
                          ? `${f.repliedByName} replied`
                          : "Reply from the VP-Ed team"}
                      </strong>
                      {f.reply}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {team && <Inbox />}
    </>
  );
}

type InboxFilter = "open" | "all" | "done";

/** The VP-Ed team's inbox: every message, a status and a reply. Anonymous feedback never shows a name. */
function Inbox() {
  const inbox = useFeedbackInbox(true);
  const [filter, setFilter] = useState<InboxFilter>("open");
  const list = (inbox.data ?? []).filter((f) =>
    filter === "all" ? true : filter === "done" ? f.status === "done" : f.status !== "done",
  );
  const count = (k: InboxFilter) =>
    (inbox.data ?? []).filter((f) =>
      k === "all" ? true : k === "done" ? f.status === "done" : f.status !== "done",
    ).length;
  return (
    <section className="card">
      <div className="between" style={{ alignItems: "center" }}>
        <div>
          <span className="eyebrow">VP-Ed team</span>
          <h2 style={{ margin: 0 }}>Feedback inbox</h2>
        </div>
        <div className="seg" role="group" aria-label="Show">
          {(
            [
              ["open", "Open"],
              ["done", "Done"],
              ["all", "All"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {l}
              <span className="count">{count(k)}</span>
            </button>
          ))}
        </div>
      </div>
      {inbox.error ? (
        <ErrorBox error={inbox.error} />
      ) : !inbox.data ? (
        <Loading height={160} />
      ) : list.length === 0 ? (
        <p className="empty">
          {filter === "open" ? "All caught up. No open feedback." : "Nothing here yet."}
        </p>
      ) : (
        <ul className="history">
          {list.map((f) => (
            <InboxItem key={f.id} f={f} />
          ))}
        </ul>
      )}
    </section>
  );
}

function InboxItem({ f }: { f: FeedbackInboxItem }) {
  const save = useReplyFeedback();
  const [status, setStatus] = useState<FeedbackStatus>(f.status);
  const [reply, setReply] = useState(f.reply ?? "");
  const dirty = status !== f.status || reply.trim() !== (f.reply ?? "");
  return (
    <li>
      <div className="pills" style={{ alignItems: "center" }}>
        <span className="pill grey">{CATEGORY_LABEL[f.category]}</span>
        <strong className="small">
          {f.isAnonymous ? "Anonymous" : (f.authorName ?? "A member")}
        </strong>
        <span className={`pill ${STATUS[f.status].pill}`}>{STATUS[f.status].label}</span>
        <span className="muted small" style={{ marginLeft: "auto" }}>
          {fmtDate(f.createdAt)}
        </span>
      </div>
      <p style={{ margin: 0, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{f.message}</p>
      <label className="field">
        Reply <span className="hint">The member sees this on their Feedback page</span>
        <textarea
          className="textarea"
          rows={2}
          maxLength={2000}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Thanks for this! We'll…"
        />
      </label>
      <div className="toolbar">
        <select
          className="select"
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as FeedbackStatus)}
        >
          <option value="new">New</option>
          <option value="in_progress">Working on it</option>
          <option value="done">Done</option>
        </select>
        <button
          type="button"
          className="btn"
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate({ feedbackId: f.id, status, reply: reply.trim() || null })}
        >
          <Send size={15} />{" "}
          {save.isPending
            ? "Saving…"
            : reply.trim() && reply.trim() !== (f.reply ?? "")
              ? "Send reply"
              : "Save"}
        </button>
        {f.repliedByName && f.reply && (
          <span className="muted small">
            Replied by {f.repliedByName}
            {f.repliedAt ? ` · ${fmtDate(f.repliedAt)}` : ""}
          </span>
        )}
      </div>
    </li>
  );
}
