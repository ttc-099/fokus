// src/pages/Login.tsx
// sign in or create an account, then land on the page they came from
// (a protected route sends visitors here with ?next=) or on the dashboard

import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, useAuth } from "../services/api";
import { safeNext } from "../services/next";
import { IconCheck, IconEye, IconEyeOff } from "../components/icons";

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

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      if (mode === "signin") {
        await api.login(username, password);
      } else {
        await api.register(username, password);
      }
      setUser(await api.me());
      navigate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span className="brand-name">FOKUS</span>
        </div>
        <div className="auth-head">
          <h1 className="auth-title">Welcome</h1>
          <p className="auth-sub">Sign in to continue to FOKUS</p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Sign in or create an account">
          <button
            id="tab-signin" role="tab" aria-selected={mode === "signin"} aria-controls="auth-panel"
            className={`auth-tab ${mode === "signin" ? "active" : ""}`}
            onClick={() => { setMode("signin"); setError(""); }}
            type="button"
          >
            {mode === "signin" && <IconCheck size={18} />}
            Sign in
          </button>
          <button
            id="tab-register" role="tab" aria-selected={mode === "register"} aria-controls="auth-panel"
            className={`auth-tab ${mode === "register" ? "active" : ""}`}
            onClick={() => { setMode("register"); setError(""); }}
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
              placeholder="3-24 letters, numbers or _"
            />
            <label htmlFor="username">Username</label>
          </div>
          <div className="o-field">
            <div className="pass-wrap">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                placeholder="At least 6 characters"
              />
              <label htmlFor="password">Password</label>
              <button
                type="button"
                className="icon-btn pass-toggle"
                aria-label={showPassword ? "Hide the password" : "Show the password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <IconEyeOff /> : <IconEye />}
              </button>
            </div>
          </div>

          {error && <p className="error-text" role="alert">{error}</p>}

          <button className="btn-primary btn-block" type="submit" disabled={busy || !username || !password}>
            {busy ? (mode === "signin" ? "Signing in..." : "Creating account...") : mode === "signin" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="auth-note">
          Roadmaps come from a free AI with Wikipedia research, real YouTube videos and course links.
        </p>
      </div>
    </div>
  );
};

export default Login;
