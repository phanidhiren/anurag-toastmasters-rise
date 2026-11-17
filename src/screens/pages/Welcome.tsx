import { celebrate } from "@/components/fx/confetti";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, Clock, LogOut, Search, UserRound } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { signOut, useSession } from "@/lib/session";
import { useClaimOptions, useMe, useSubmitClaim } from "@/lib/club/api";
import "../atm.css";
import "../app.css";

/** First sign-in: pick your name from the club list, then wait for the VP-Ed team to approve. */
export function WelcomePage() {
  const { user: authUser, loading } = useSession();
  const navigate = useNavigate();
  const me = useMe(!!authUser);
  const none = me.data?.user.accessLevel === "none";
  const waiting = !!me.data?.pendingClaim;
  const options = useClaimOptions(none && !waiting);
  const submit = useSubmitClaim();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    if (!loading && !authUser) navigate({ to: "/", replace: true });
  }, [loading, authUser, navigate]);
  useEffect(() => {
    if (me.data && (me.data.user.accessLevel !== "none" || me.data.user.paused))
      navigate({ to: "/home", replace: true });
  }, [me.data, navigate]);
  // While waiting, check for approval every 30 seconds.
  const { refetch } = me;
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => refetch(), 30000);
    return () => clearInterval(id);
  }, [waiting, refetch]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = options.data?.members ?? [];
    return q ? list.filter((m) => m.fullName.toLowerCase().includes(q)) : list;
  }, [options.data, query]);
  const selectedName = options.data?.members.find((m) => m.id === selected)?.fullName;

  return (
    <div className="welcome">
      <header>
        <span className="brandlink">
          <span className="brandmark" aria-hidden="true">
            <i />
            <b>ATM</b>
          </span>
          <span className="brandtext">
            <strong>ATM Rise</strong>
            <span>Anurag Toastmasters</span>
          </span>
        </span>
        <button type="button" className="btn ghost small" onClick={() => signOut()}>
          <LogOut size={16} /> Sign out
        </button>
      </header>
      <main>
        <div className="card atm-rise">
          <span className="eyebrow">Signed in as {me.data?.user.email ?? authUser?.email}</span>
          {!me.data ? (
            <div className="skel" style={{ height: 260 }} />
          ) : waiting ? (
            <>
              <span className="stepicon">
                <Clock size={22} />
              </span>
              <h1 className="h2" style={{ fontSize: 26 }}>
                Waiting for approval
              </h1>
              <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
                You asked to be linked to <strong>{me.data.pendingClaim!.memberName}</strong>.
                Someone from the VP-Ed team will approve it soon. Once they do, this page opens your
                dashboard.
              </p>
              <button
                type="button"
                className="btn ghost"
                onClick={() => me.refetch()}
                disabled={me.isFetching}
              >
                Check again
              </button>
            </>
          ) : (
            <>
              <h1 className="h2" style={{ fontSize: 26 }}>
                Which member are you?
              </h1>
              <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
                Pick your name from the club list. The VP-Ed team checks every request, so only you
                can see your details.
              </p>
              {me.data.lastRejectedClaim && (
                <p className="empty" style={{ margin: 0 }}>
                  Your earlier request for {me.data.lastRejectedClaim.memberName} wasn't approved.
                  Pick again, or message the VP-Ed team if your name is missing.
                </p>
              )}
              <label className="field">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Search size={14} /> Search your name
                </span>
                <input
                  className="input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  autoComplete="off"
                />
              </label>
              <div className="namelist" role="listbox" aria-label="Club members">
                {!options.data ? (
                  <div className="skel" style={{ height: 200 }} />
                ) : (
                  filtered.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="option"
                      aria-selected={selected === m.id}
                      className="nameopt"
                      onClick={() => setSelected(m.id)}
                    >
                      <UserRound size={16} aria-hidden="true" />
                      <span style={{ flex: 1 }}>{m.fullName}</span>
                      {selected === m.id && <Check size={16} />}
                    </button>
                  ))
                )}
                {options.data && filtered.length === 0 && (
                  <p className="empty">
                    No name matches "{query}". If you're a new member, ask the VP-Ed team to add
                    you.
                  </p>
                )}
              </div>
              <button
                type="button"
                className="atm-cta"
                disabled={!selected || submit.isPending}
                onClick={() =>
                  selected &&
                  submit.mutate(
                    { memberId: selected },
                    { onSuccess: () => celebrate({ count: 100 }) },
                  )
                }
              >
                {selectedName ? `I'm ${selectedName}` : "Select your name"}
              </button>
            </>
          )}
          {me.error && <div className="errorbox">{me.error.message}</div>}
        </div>
      </main>
      <Toaster position="top-center" richColors />
    </div>
  );
}
