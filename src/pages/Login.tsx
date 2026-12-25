// src/pages/Login.tsx
// sign in, create an account, or set a new password with the recovery code. then on to
// the page they came from (a protected route sends visitors here with ?next=) or home

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, useAuth } from "../services/api";
import { safeNext } from "../services/next";
import { usePageTitle } from "../services/pageTitle";
import { signedIn } from "../services/session";
import { CodeField, PasswordField, UsernameField } from "../components/AuthFields";
import RecoveryCode from "../components/RecoveryCode";
import { IconBack, IconCheck } from "../components/icons";

type Mode = "signin" | "register" | "reset";

const WORDS = {
  signin: { page: "Sign in", title: "Welcome", sub: "Sign in to continue to FOKUS", go: "Sign in", going: "Signing in..." },
  register: { page: "Create account", title: "Welcome", sub: "Create an account to start building roadmaps", go: "Create account", going: "Creating account..." },
  reset: {
    page: "New password", title: "Set a new password", go: "Set the new password", going: "Saving...",
    sub: "Use the recovery code you got when you made your account. You can also make one in Settings on a device that is still signed in.",
  },
};

const Login = () => {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  // the landing page links straight to the create-account tab
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));

  const [mode, setMode] = useState<Mode>(params.get("tab") === "register" ? "register" : "signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  // a new recovery code, shown before the app opens because it can never be shown again
  const [given, setGiven] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const words = WORDS[mode];
  const title = useRef<HTMLHeadingElement>(null);

  usePageTitle(given ? "Your recovery code" : words.page);
  useEffect(() => { if (given || mode === "reset") title.current?.focus(); }, [given, mode]);

  const pick = (next: Mode) => {
    setMode(next);
    setError("");
    if (next === "reset" || mode === "reset") setPassword("");
  };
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

  // runs one request at a time and says what went wrong with it
  const attempt = async (work: () => Promise<void>) => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const enter = async () => {
    setUser(await api.me());
    navigate(next);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    attempt(async () => {
      if (mode === "signin") {
        await api.login(username, password);
        signedIn();
        await enter();
        return;
      }
      const { recoveryCode } = mode === "register"
        ? await api.register(username, password)
        : await api.resetPassword(username, code, password);
      signedIn();
      setGiven(recoveryCode);
    });
  };

  // only the field at fault turns red. a wrong pair is about both
  const blames = (field: "username" | "password" | "code") => new RegExp(field, "i").test(error);
  // a field points at the error when there is one, and at its rule while a password is made
  const described = (rule: string, shown: boolean) =>
    [error && "auth-error", shown && rule].filter(Boolean).join(" ") || undefined;
  const makes = mode !== "signin"; // a new password is made here

  if (given) {
    return (
      <main className="auth-page">
        <div className="auth-card auth-last">
          <div className="auth-brand"><span className="brand-mark" aria-hidden="true">F</span><span className="brand-name">FOKUS</span></div>
          <div className="auth-head">
            <h1 className="auth-title" tabIndex={-1} ref={title}>Save your recovery code</h1>
            <p className="auth-sub">
              This code is the only way back into your account if you forget your password. It is shown once, so keep it
              in a password manager or write it down.
              {mode === "reset" && " Your old code no longer works."}
            </p>
          </div>
          <RecoveryCode code={given} />
          {error && <p className="error-text" role="alert">{error}</p>}
          <button type="button" className="btn-primary btn-block" disabled={busy} onClick={() => attempt(enter)}>
            {busy ? "Opening FOKUS..." : "I have saved it"}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        {mode === "reset"
          ? <button type="button" className="icon-btn auth-back" aria-label="Back to sign in" onClick={() => pick("signin")}><IconBack size={24} /></button>
          : <Link to="/" className="icon-btn auth-back" aria-label="Back"><IconBack size={24} /></Link>}
        <Link to="/" className="auth-brand" aria-label="FOKUS home">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span className="brand-name">FOKUS</span>
        </Link>
        <div className="auth-head">
          <h1 className="auth-title" tabIndex={-1} ref={title}>{words.title}</h1>
          <p className="auth-sub">{words.sub}</p>
        </div>

        {mode !== "reset" && (
          <div className="auth-tabs" role="tablist" aria-label="Sign in or create an account" onKeyDown={onTabKey}>
            {(["signin", "register"] as const).map((tab) => (
              <button
                key={tab} id={`tab-${tab}`} role="tab" aria-selected={mode === tab} aria-controls="auth-panel"
                className={`auth-tab ${mode === tab ? "active" : ""}`}
                onClick={() => pick(tab)} tabIndex={mode === tab ? 0 : -1}
                type="button"
              >
                {mode === tab && <IconCheck size={18} />}
                {WORDS[tab].page}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={submit} id="auth-panel" {...(mode === "reset" ? {} : { role: "tabpanel", "aria-labelledby": `tab-${mode}` })}>
          <UsernameField value={username} onChange={setUsername} invalid={blames("username")}
                         describedBy={described("username-rule", mode === "register")} />
          {/* the placeholders go once typing starts, the rules for a new account do not */}
          {mode === "register" && <p className="field-rule" id="username-rule">3 to 24 letters, numbers or underscores</p>}
          {mode === "reset" && <CodeField value={code} onChange={setCode} invalid={blames("code")} describedBy={described("", false)} />}
          <PasswordField value={password} onChange={setPassword} invalid={blames("password")} isNew={makes}
                         label={mode === "reset" ? "New password" : "Password"} describedBy={described("password-rule", makes)} />
          {makes && <p className="field-rule" id="password-rule">At least 6 characters</p>}

          {error && <p className="error-text" role="alert" id="auth-error">{error}</p>}

          <button className="btn-primary btn-block" type="submit" disabled={busy || !username || !password || (mode === "reset" && !code)}>
            {busy ? words.going : words.go}
          </button>
          {mode === "signin" && <button type="button" className="btn-ghost btn-block" onClick={() => pick("reset")}>Forgot your password?</button>}
          {mode === "reset" && <button type="button" className="btn-ghost btn-block" onClick={() => pick("signin")}>Back to sign in</button>}
        </form>
      </div>
    </main>
  );
};

export default Login;
