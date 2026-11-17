import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { useSaveMember } from "@/lib/club/api";
import { PATHWAYS } from "@/lib/club/labels";

export interface MemberFormValues {
  fullName: string;
  displayName: string;
  aliases: string[];
  yearOfStudy: string | null;
  branch: string | null;
  rollNumber: string | null;
  pathway: string | null;
  currentLevel: number;
  mentor: string | null;
  email: string | null;
  phone: string | null;
  speakingOptOut: boolean;
  optOutNote: string | null;
  notes: string | null;
}

const blank: MemberFormValues = {
  fullName: "",
  displayName: "",
  aliases: [],
  yearOfStudy: null,
  branch: null,
  rollNumber: null,
  pathway: null,
  currentLevel: 1,
  mentor: null,
  email: null,
  phone: null,
  speakingOptOut: false,
  optOutNote: null,
  notes: null,
};
const orNull = (s: string) => (s.trim() ? s.trim() : null);

/** Add a member, or edit one's details (admins). Membership status is changed separately so it's recorded. */
export function MemberForm({
  memberId,
  initial,
  onClose,
  onSaved,
}: {
  memberId: number | null;
  initial?: MemberFormValues;
  onClose: () => void;
  onSaved?: (id: number) => void;
}) {
  const save = useSaveMember();
  const [v, setV] = useState(() => {
    const i = initial ?? blank;
    return {
      fullName: i.fullName,
      displayName: i.displayName,
      aliases: i.aliases.join(", "),
      yearOfStudy: i.yearOfStudy ?? "",
      branch: i.branch ?? "",
      rollNumber: i.rollNumber ?? "",
      pathway: i.pathway ?? "",
      currentLevel: String(i.currentLevel),
      mentor: i.mentor ?? "",
      email: i.email ?? "",
      phone: i.phone ?? "",
      speakingOptOut: i.speakingOptOut,
      optOutNote: i.optOutNote ?? "",
      notes: i.notes ?? "",
    };
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((x) => ({ ...x, [k]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        action: "save_profile",
        memberId,
        fields: {
          fullName: v.fullName.trim(),
          displayName: v.displayName.trim() || v.fullName.trim().split(/\s+/)[0] || "",
          aliases: v.aliases
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean),
          yearOfStudy: orNull(v.yearOfStudy),
          branch: orNull(v.branch),
          rollNumber: orNull(v.rollNumber),
          pathway: orNull(v.pathway),
          currentLevel: Number(v.currentLevel),
          mentor: orNull(v.mentor),
          email: orNull(v.email),
          phone: orNull(v.phone),
          speakingOptOut: v.speakingOptOut,
          optOutNote: orNull(v.optOutNote),
          notes: orNull(v.notes),
        },
      },
      {
        onSuccess: (r) => {
          if (r && "memberId" in r && typeof r.memberId === "number") onSaved?.(r.memberId);
          onClose();
        },
      },
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={memberId ? "Edit member" : "Add member"}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <header>
          <div>
            <span className="eyebrow">{memberId ? "Edit details" : "New member"}</span>
            <h2 className="h2">{memberId ? v.fullName || "Member" : "Add a member"}</h2>
          </div>
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="grid2">
          <label className="field wide">
            Full name
            <input
              className="input"
              required
              minLength={2}
              value={v.fullName}
              onChange={set("fullName")}
            />
          </label>
          <label className="field">
            Short name <span className="hint">Shown on Home, e.g. "Phani"</span>
            <input className="input" value={v.displayName} onChange={set("displayName")} />
          </label>
          <label className="field">
            Other spellings{" "}
            <span className="hint">Comma-separated. Helps the Paste Box match names.</span>
            <input className="input" value={v.aliases} onChange={set("aliases")} />
          </label>
          <label className="field">
            Year of study
            <input
              className="input"
              value={v.yearOfStudy}
              onChange={set("yearOfStudy")}
              placeholder="e.g. 2nd Year"
            />
          </label>
          <label className="field">
            Branch
            <input
              className="input"
              value={v.branch}
              onChange={set("branch")}
              placeholder="e.g. CSE-A"
            />
          </label>
          <label className="field">
            Roll number
            <input className="input" value={v.rollNumber} onChange={set("rollNumber")} />
          </label>
          <label className="field">
            Mentor
            <input className="input" value={v.mentor} onChange={set("mentor")} />
          </label>
          <label className="field">
            Pathway
            <select className="select" value={v.pathway} onChange={set("pathway")}>
              <option value="">Not chosen yet</option>
              {[...new Set([...PATHWAYS, ...(v.pathway ? [v.pathway] : [])])].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Working on level
            <select className="select" value={v.currentLevel} onChange={set("currentLevel")}>
              {[1, 2, 3, 4, 5].map((l) => (
                <option key={l} value={String(l)}>
                  Level {l}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Email
            <input className="input" type="email" value={v.email} onChange={set("email")} />
          </label>
          <label className="field">
            Phone
            <input className="input" type="tel" value={v.phone} onChange={set("phone")} />
          </label>
          <label className="switchrow wide">
            <input
              type="checkbox"
              checked={v.speakingOptOut}
              onChange={(e) => setV((x) => ({ ...x, speakingOptOut: e.target.checked }))}
            />
            <span>
              <strong>Not speaking for now</strong>
              <span className="muted small" style={{ display: "block" }}>
                They won't be suggested for speeches and can't join the speech queue.
              </span>
            </span>
          </label>
          {v.speakingOptOut && (
            <label className="field wide">
              Reason <span className="hint">Optional</span>
              <input className="input" value={v.optOutNote} onChange={set("optOutNote")} />
            </label>
          )}
          <label className="field wide">
            Notes <span className="hint">Only the VP-Ed team sees this</span>
            <textarea className="textarea" rows={3} value={v.notes} onChange={set("notes")} />
          </label>
        </div>
        <footer>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn"
            disabled={save.isPending || v.fullName.trim().length < 2}
          >
            {save.isPending ? "Saving…" : memberId ? "Save details" : "Add member"}
          </button>
        </footer>
      </form>
    </div>
  );
}
