import { useState, type FormEvent } from "react";
import {
  EyeOff,
  Heart,
  Lightbulb,
  MessageCircleWarning,
  MessageSquarePlus,
  Send,
} from "lucide-react";
import { useMyFeedback, useSendFeedback } from "@/lib/club/api";
import { fmtDate } from "@/lib/club/labels";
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
    </>
  );
}
