// src/components/RecoverySetting.tsx
// makes a recovery code from inside the account, for whoever has none or lost it

import { useState } from "react";
import { api, useAuth } from "../services/api";
import { PasswordField } from "./AuthFields";
import RecoveryCode from "./RecoveryCode";

const RecoverySetting = () => {
  const { user, setUser } = useAuth();
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const has = !!user?.hasRecovery;

  const close = () => { setAsking(false); setPassword(""); setError(""); };
  const make = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setCode((await api.newRecoveryCode(password)).recoveryCode);
      close();
      if (user) setUser({ ...user, hasRecovery: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The code could not be made.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`setting-card ${asking || code ? "" : "setting-row"}`}>
      <div className="setting-text">
        <h2>Recovery code</h2>
        <p>
          {code ? "Keep this code somewhere safe. It is shown once, and any older code no longer works."
            : has ? "Your account has a recovery code. If you lost it, make a new one and the old one stops working."
            : "Without a recovery code, nobody can let you back in if you forget your password."}
        </p>
      </div>
      {code ? (
        <>
          <RecoveryCode code={code} />
          <div className="card-actions"><button type="button" className="btn-outlined" onClick={() => setCode("")}>I have saved it</button></div>
        </>
      ) : asking ? (
        <form className="recovery-form" onSubmit={make}>
          <PasswordField value={password} onChange={setPassword} invalid={!!error} describedBy={error ? "recovery-error" : undefined} />
          {error && <p className="error-text" role="alert" id="recovery-error">{error}</p>}
          <div className="card-actions">
            <button type="button" className="btn-ghost" onClick={close}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy || !password}>{busy ? "Making the code..." : "Make the code"}</button>
          </div>
        </form>
      ) : (
        <div className="card-actions">
          <button type="button" className={has ? "btn-outlined" : "btn-primary"} onClick={() => setAsking(true)}>
            {has ? "Make a new code" : "Make a recovery code"}
          </button>
        </div>
      )}
    </div>
  );
};

export default RecoverySetting;
