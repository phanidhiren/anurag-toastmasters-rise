import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { signOut, useSession } from "@/lib/session";
import "./atm.css";

/** Temporary landing page after sign-in while the member pages are being built. */
export function HomeSoon() {
  const navigate = useNavigate();
  const { user, loading } = useSession();

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/", replace: true });
  }, [loading, user, navigate]);

  if (!user)
    return <main style={{ minHeight: "100dvh", background: "var(--atm-bg)" }} aria-busy="true" />;

  const name = (user.user_metadata?.["full_name"] as string | undefined) ?? user.email ?? "there";
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background: "radial-gradient(70% 50% at 50% 0%, var(--atm-soft) 0%, var(--atm-bg) 70%)",
        color: "var(--atm-ink)",
      }}
    >
      <div
        className="atm-card atm-rise"
        style={{ maxWidth: 440, padding: "36px 32px", textAlign: "center" }}
      >
        <h1 className="atm-display" style={{ margin: 0, fontSize: 28 }}>
          You're in, {name.split(" ")[0]}
        </h1>
        <p style={{ color: "var(--atm-muted)", lineHeight: 1.5 }}>
          The new ATM Rise is still being built. Your pages will appear here soon. Until then, keep
          using the current site.
        </p>
        <button type="button" className="atm-link" onClick={() => signOut()}>
          Sign out
        </button>
      </div>
    </main>
  );
}
