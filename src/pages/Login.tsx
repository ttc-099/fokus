// src/pages/Login.tsx
// sign in or create an account, then land on the page they came from
// (a protected route sends visitors here with ?next=) or on the dashboard

import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, useAuth } from "../services/api";
import { safeNext } from "../services/next";
import { usePageTitle } from "../services/pageTitle";
import { signedIn } from "../services/session";
import { IconBack, IconCheck, IconEye, IconEyeOff } from "../components/icons";

const Login = () => {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  // the landing page links straight to the create-account tab
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));

  // mode switches between the two forms
  const [mode, setMode] = useState<"signin" | "register">(
    params.get("tab") === "register" ? "register" : "signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  usePageTitle(mode === "signin" ? "Sign in" : "Create account");

  const pick = (next: "signin" | "register") => { setMode(next); setError(""); };
  // arrows, home and end move between the two tabs, and only the chosen one is a tab stop
  const onTabKey = (e: React.KeyboardEvent) => {
    const other = mode === "signin" ? "register" : "signin";
    const target = { ArrowLeft: other, ArrowRight: other, Home: "signin", End: "register" } as const;
    const next = target[e.key as keyof typeof target];
    if (!next) return;
    e.preventDefault();
    pick(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    let made = false; // the account exists, whatever happens after
    try {
      if (mode === "signin") {
        await api.login(username, password);
      } else {
        await api.register(username, password);
        made = true;
      }
      signedIn();
      setUser(await api.me());
      navigate(next);
    } catch (err) {
      if (made) {
        pick("signin");
        setError("Your account is ready, but the server did not answer. Sign in to go on.");
        return;
      }
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  // only the field at fault turns red. a wrong pair is about both
  const blames = (field: "username" | "password") =>
    (new RegExp(field, "i").test(error) || undefined);
  // a field points at the error when there is one, and at its rule while an account is made
  const described = (rule: string) =>
    [error && "auth-error", mode === "register" && rule].filter(Boolean).join(" ") || undefined;

  return (
    <main className="auth-page">
      <div className="auth-card">
        <Link to="/" className="icon-btn auth-back" aria-label="Back"><IconBack size={24} /></Link>
        <Link to="/" className="auth-brand" aria-label="FOKUS home">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span className="brand-name">FOKUS</span>
        </Link>
        <div className="auth-head">
          <h1 className="auth-title">Welcome</h1>
          <p className="auth-sub">
            {mode === "signin" ? "Sign in to continue to FOKUS" : "Create an account to start building roadmaps"}
          </p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Sign in or create an account" onKeyDown={onTabKey}>
          <button
            id="tab-signin" role="tab" aria-selected={mode === "signin"} aria-controls="auth-panel"
            className={`auth-tab ${mode === "signin" ? "active" : ""}`}
            onClick={() => pick("signin")} tabIndex={mode === "signin" ? 0 : -1}
            type="button"
          >
            {mode === "signin" && <IconCheck size={18} />}
            Sign in
          </button>
          <button
            id="tab-register" role="tab" aria-selected={mode === "register"} aria-controls="auth-panel"
            className={`auth-tab ${mode === "register" ? "active" : ""}`}
            onClick={() => pick("register")} tabIndex={mode === "register" ? 0 : -1}
            type="button"
          >
            {mode === "register" && <IconCheck size={18} />}
            Create account
          </button>
        </div>

        <form onSubmit={submit} id="auth-panel" role="tabpanel" aria-labelledby={mode === "signin" ? "tab-signin" : "tab-register"}>
          <div className="o-field">
            <input
              id="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="3-24 letters, numbers or _"
              aria-invalid={blames("username")}
              aria-describedby={described("username-rule")}
            />
            <label htmlFor="username">Username</label>
          </div>
          {/* the placeholders go once typing starts, the rules for a new account do not */}
          {mode === "register" && <p className="field-rule" id="username-rule">3 to 24 letters, numbers or underscores</p>}
          <div className="o-field">
            <div className="pass-wrap">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                placeholder="At least 6 characters"
                aria-invalid={blames("password")}
                aria-describedby={described("password-rule")}
              />
              <label htmlFor="password">Password</label>
              <button
                type="button"
                className="icon-btn pass-toggle"
                aria-label="Show the password"
                title={showPassword ? "Hide the password" : "Show the password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <IconEyeOff /> : <IconEye />}
              </button>
            </div>
          </div>
          {mode === "register" && <p className="field-rule" id="password-rule">At least 6 characters</p>}

          {error && <p className="error-text" role="alert" id="auth-error">{error}</p>}

          <button className="btn-primary btn-block" type="submit" disabled={busy || !username || !password}>
            {busy ? (mode === "signin" ? "Signing in..." : "Creating account...") : mode === "signin" ? "Sign in" : "Create account"}
          </button>
        </form>
      </div>
    </main>
  );
};

export default Login;
