import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { PauseCircle, PlayCircle, Search, UserPlus, UserX } from "lucide-react";
import { useMe, useMembers, useSaveMember } from "@/lib/club/api";
import { atLeast, fmtDate, fmtPoints, memberStatusLabel } from "@/lib/club/labels";
import type { MemberStatus } from "@/lib/club/types";
import { ErrorBox, Loading, PageHead, RequireLevel } from "../../AppShell";
import { MemberForm } from "./MemberForm";

type Filter = MemberStatus | "all";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "not_renewed", label: "Not renewed" },
  { key: "inactive", label: "Left" },
  { key: "all", label: "All" },
];

export function MembersPage() {
  return (
    <RequireLevel level="viewer">
      <Members />
    </RequireLevel>
  );
}

function Members() {
  const me = useMe();
  const members = useMembers();
  const save = useSaveMember();
  const navigate = useNavigate();
  const admin = atLeast(me.data?.user.accessLevel, "admin");
  const [filter, setFilter] = useState<Filter>("active");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(false);

  const all = members.data ?? [];
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { active: 0, not_renewed: 0, inactive: 0, all: all.length };
    for (const m of all) c[m.status] += 1;
    return c;
  }, [all]);
  const rows = useMemo(() => {
    const ql = query.trim().toLowerCase();
    return all
      .filter((m) => filter === "all" || m.status === filter)
      .filter(
        (m) =>
          !ql ||
          [m.fullName, m.displayName, m.branch ?? "", ...m.aliases].some((x) =>
            x.toLowerCase().includes(ql),
          ),
      );
  }, [all, filter, query]);

  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allShownSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const bulk = (status: MemberStatus) =>
    save.mutate(
      { action: "set_status", memberIds: [...selected], status, note: note.trim() || null },
      {
        onSuccess: () => {
          setSelected(new Set());
          setNote("");
        },
      },
    );

  return (
    <>
      <PageHead
        eyebrow="Club"
        title="Members"
        actions={
          admin && (
            <button type="button" className="btn" onClick={() => setAdding(true)}>
              <UserPlus size={16} /> Add member
            </button>
          )
        }
      >
        Everyone in the club with their points this month and this term.{" "}
        {admin ? "Tick members to mark several as not renewed or renewed at once." : ""}
      </PageHead>

      <div className="toolbar">
        <div className="seg" role="group" aria-label="Membership">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <span className="count">{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <label style={{ position: "relative", flex: "1 1 220px", maxWidth: 320 }}>
          <Search
            size={16}
            style={{ position: "absolute", left: 12, top: 14, color: "var(--atm-muted)" }}
            aria-hidden="true"
          />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="Search name, branch or spelling"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search members"
          />
        </label>
      </div>

      {members.error ? (
        <ErrorBox error={members.error} />
      ) : !members.data ? (
        <Loading height={420} />
      ) : (
        <section className="card" style={{ padding: 0, overflow: "hidden" }}>
          {rows.length === 0 ? (
            <p className="empty" style={{ margin: 16 }}>
              {filter === "not_renewed" ? "Nobody is marked as not renewed." : "No members match."}
            </p>
          ) : (
            <div className="tablewrap">
              <table className="table">
                <thead>
                  <tr>
                    {admin && (
                      <th className="check">
                        <input
                          type="checkbox"
                          aria-label="Select all shown"
                          checked={allShownSelected}
                          onChange={() =>
                            setSelected(
                              allShownSelected ? new Set() : new Set(rows.map((r) => r.id)),
                            )
                          }
                        />
                      </th>
                    )}
                    <th>Member</th>
                    <th>Pathway</th>
                    <th style={{ textAlign: "right" }}>This month</th>
                    <th style={{ textAlign: "right" }}>Term</th>
                    <th>Last role</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => (
                    <tr
                      key={m.id}
                      className={`click ${selected.has(m.id) ? "selected" : ""}`}
                      onClick={() =>
                        navigate({ to: "/members/$memberId", params: { memberId: String(m.id) } })
                      }
                    >
                      {admin && (
                        <td className="check" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${m.fullName}`}
                            checked={selected.has(m.id)}
                            onChange={() => toggle(m.id)}
                          />
                        </td>
                      )}
                      <td>
                        <div className="namecell">
                          <strong>
                            <Link
                              to="/members/$memberId"
                              params={{ memberId: String(m.id) }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {m.fullName}
                            </Link>
                          </strong>
                          <span className="muted small">
                            {[m.yearOfStudy, m.branch].filter(Boolean).join(" · ") ||
                              "No details yet"}
                            {m.linkedEmail ? " · signed in" : ""}
                          </span>
                        </div>
                      </td>
                      <td className="small">
                        {m.pathway ? (
                          `${m.pathway} · L${m.currentLevel}`
                        ) : (
                          <span className="muted">Not set</span>
                        )}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {fmtPoints(m.monthPoints)}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {fmtPoints(m.termPoints)}
                      </td>
                      <td className="small muted">
                        {m.lastRoleDate ? fmtDate(m.lastRoleDate) : "None yet"}
                      </td>
                      <td>
                        <span className={`pill statuspill ${m.status}`}>
                          {memberStatusLabel[m.status]}
                        </span>
                        {m.speakingOptOut && (
                          <span className="pill grey" style={{ marginLeft: 6 }}>
                            Not speaking
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {admin && selected.size > 0 && (
        <div className="bulkbar" role="region" aria-label="Bulk actions">
          <strong>{selected.size} selected</strong>
          <input
            className="input"
            placeholder="Note, e.g. Oct–Mar renewal"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            aria-label="Note"
          />
          <button
            type="button"
            className="btn small"
            style={{ background: "var(--atm-grad-gold)", color: "#3d2c00" }}
            disabled={save.isPending}
            onClick={() => bulk("not_renewed")}
          >
            <PauseCircle size={15} /> Not renewed
          </button>
          <button
            type="button"
            className="btn small"
            disabled={save.isPending}
            onClick={() => bulk("active")}
          >
            <PlayCircle size={15} /> Renewed
          </button>
          <button
            type="button"
            className="btn small ghost"
            disabled={save.isPending}
            onClick={() => bulk("inactive")}
          >
            <UserX size={15} /> Left the club
          </button>
          <button type="button" className="btn small ghost" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}

      {adding && (
        <MemberForm
          memberId={null}
          onClose={() => setAdding(false)}
          onSaved={(id) => navigate({ to: "/members/$memberId", params: { memberId: String(id) } })}
        />
      )}
    </>
  );
}
