// src/components/RecoveryCode.tsx
// a recovery code, on the one occasion it can be seen

import { useState } from "react";

const RecoveryCode = ({ code }: { code: string }) => {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () => {
    // not every browser lets a page write to the clipboard, and the code can be written down
    (navigator.clipboard?.writeText(code) ?? Promise.reject(new Error("no clipboard")))
      .then(() => setCopied(true), () => setCopied(false));
  };
  return (
    <div className="recovery">
      <p className="recovery-code">{code}</p>
      <button type="button" className="btn-outlined" onClick={copy}>Copy the code</button>
      <p className="recovery-said" role="status">
        {copied === true && "Copied. Paste it somewhere safe."}
        {copied === false && "This browser would not copy it. Write the code down instead."}
      </p>
    </div>
  );
};

export default RecoveryCode;
