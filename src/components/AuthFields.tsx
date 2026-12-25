// src/components/AuthFields.tsx
// the fields for a name, a password and a recovery code, the same wherever they are asked for

import { useState } from "react";
import { IconEye, IconEyeOff } from "./icons";

interface Props {
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
}

export const UsernameField = ({ value, onChange, invalid, describedBy }: Props) => (
  <div className="o-field">
    <input
      id="username"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoComplete="username"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      placeholder="3-24 letters, numbers or _"
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
    />
    <label htmlFor="username">Username</label>
  </div>
);

export const CodeField = ({ value, onChange, invalid, describedBy }: Props) => (
  <div className="o-field">
    <input
      id="recovery-code"
      className="code-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoComplete="off"
      autoCapitalize="characters"
      autoCorrect="off"
      spellCheck={false}
      placeholder="XXXX-XXXX-XXXX-XXXX"
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
    />
    <label htmlFor="recovery-code">Recovery code</label>
  </div>
);

export const PasswordField = ({ value, onChange, invalid, describedBy, isNew = false, label = "Password" }:
  Props & { isNew?: boolean; label?: string }) => {
  const [shown, setShown] = useState(false);
  return (
    <div className="o-field">
      <div className="pass-wrap">
        <input
          id="password"
          type={shown ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={isNew ? "new-password" : "current-password"}
          placeholder="At least 6 characters"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
        />
        <label htmlFor="password">{label}</label>
        <button
          type="button"
          className="icon-btn pass-toggle"
          aria-label="Show the password"
          title={shown ? "Hide the password" : "Show the password"}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? <IconEyeOff /> : <IconEye />}
        </button>
      </div>
    </div>
  );
};
