import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, Award } from "lucide-react";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/session";
import { RiseScene } from "@/components/three/RiseScene";
import "./atm.css";
import "./signin.css";
import "./fx.css";

function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#fff"
        d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.400 13.600 17.700 9.500 24 9.500z"
        opacity=".95"
      />
      <path
        fill="#fff"
        d="M46.500 24.500c0-1.600-.100-3.100-.400-4.500H24v9h12.700c-.600 3-2.300 5.500-4.800 7.200l7.700 6c4.500-4.200 6.900-10.300 6.900-17.700z"
        opacity=".8"
      />
      <path
        fill="#fff"
        d="M10.500 28.700c-.500-1.500-.800-3.100-.800-4.700s.300-3.200.800-4.700l-7.900-6.100C.900 16.500 0 20.100 0 24s.900 7.500 2.600 10.800l7.900-6.100z"
        opacity=".65"
      />
      <path
        fill="#fff"
        d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-5 2.300-8.200 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z"
        opacity=".85"
      />
    </svg>
  );
}

export function SignIn() {
  const navigate = useNavigate();
  const { user, loading } = useSession();
  const [busy, setBusy] = useState(false);
  const [other, setOther] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  // Already signed in (or just came back from Google): go straight in.
  useEffect(() => {
    if (!loading && user) navigate({ to: "/home", replace: true });
  }, [loading, user, navigate]);

  async function google() {
    setError("");
    setBusy(true);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.redirected) return;
    setBusy(false);
    if (result.error) setError("Google sign-in didn't go through. Please try again.");
  }

  async function withPassword(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (err) setError("That email and password don't match. Check them and try again.");
  }

  return (
    <main className="s-signin">
      <section className="hero">
        <div className="aurora" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="gridlines" aria-hidden="true" />
        <div className="brand atm-rise">
          <div className="mark" aria-hidden="true">
            <i />
            <b>ATM</b>
          </div>
          <div>
            <div className="brand-name">ATM Rise</div>
            <div className="brand-sub">Anurag Toastmasters Club</div>
          </div>
        </div>

        <div className="pitch">
          <h1 className="atm-display atm-rise" style={{ ["--d" as string]: ".08s" }}>
            Every role, speech and point. One place to <span className="fx-gold-text">rise.</span>
          </h1>
          <p className="atm-rise" style={{ ["--d" as string]: ".16s" }}>
            Track your Toastmasters journey, pick the roles you want, and see how close you are to
            Radiant Toastmaster of the Month.
          </p>
          <ul className="atm-rise" style={{ ["--d" as string]: ".24s" }}>
            {[
              "Your journey, private to you",
              "Points worked out automatically",
              "Pick roles and book your speech slot",
            ].map((t) => (
              <li key={t}>
                <Check size={20} color="#FFD966" strokeWidth={2.5} aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>

        <div
          className="chip atm-bob"
          aria-hidden="true"
          style={{ ["--r" as string]: "3deg", top: 84, right: 64 }}
        >
          <span className="coin atm-num">+5</span>
          <span>
            <strong>Speech logged</strong>
            <small>Points added</small>
          </span>
        </div>
        <div
          className="chip atm-bob"
          aria-hidden="true"
          style={{ ["--r" as string]: "-4deg", animationDelay: "-3s", top: 172, right: 28 }}
        >
          <Award size={22} color="#FFD966" aria-hidden="true" />
          <strong>Level 1 complete</strong>
        </div>

        <RiseScene />
        <span className="hint3d" aria-hidden="true">
          Tap anywhere here ✦
        </span>
      </section>

      <section className="side">
        <div
          className="panel atm-card atm-sheen atm-tilt atm-rise"
          style={{ ["--d" as string]: ".2s" }}
        >
          <div>
            <span className="eyebrow">Members only</span>
            <h2 className="atm-display">Sign in to ATM Rise</h2>
            <p>Use the Google account you'd like to link to your club membership.</p>
          </div>

          <button type="button" className="atm-cta" onClick={google} disabled={busy}>
            <GoogleG />
            Continue with Google
          </button>

          {error && (
            <div className="err" role="alert">
              {error}
            </div>
          )}

          {other ? (
            <form onSubmit={withPassword}>
              <label>
                Email
                <input
                  className="atm-input"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label>
                Password
                <input
                  className="atm-input"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button type="submit" className="atm-cta" disabled={busy}>
                Sign in
              </button>
            </form>
          ) : (
            <ol>
              <li>
                <span className="atm-num">1</span>Sign in with Google
              </li>
              <li>
                <span className="atm-num">2</span>Pick your name from the member list
              </li>
              <li>
                <span className="atm-num">3</span>The VP-Ed team approves you
              </li>
            </ol>
          )}

          <button type="button" className="atm-link" onClick={() => setOther((v) => !v)}>
            {other ? "Back to Google sign-in" : "Other ways to sign in"}
          </button>
        </div>
        <p className="foot">
          For members of Anurag Toastmasters Club. The information here is for club business only.
        </p>
      </section>
    </main>
  );
}
