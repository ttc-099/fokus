// src/components/OfflineNotice.tsx
// a thin strip that appears whenever the browser loses its connection,
// so saved copies do not look like broken pages. dismissable per outage.

import { useEffect, useState } from "react";
import { IconAlert, IconClose } from "./icons";

const OfflineNotice = () => {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const up = () => {
      setOffline(false);
      setDismissed(false); // a fresh outage shows the notice again
    };
    const down = () => setOffline(true);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  if (!offline || dismissed) return null;
  return (
    <div className="offline-notice" role="status">
      <span className="offline-text">
        <IconAlert size={18} />
        Offline. Saved roadmaps still open. Videos and new guides need a connection.
      </span>
      <button
        type="button"
        className="icon-btn offline-close"
        aria-label="Dismiss the offline notice"
        onClick={() => setDismissed(true)}
      >
        <IconClose size={18} />
      </button>
    </div>
  );
};

export default OfflineNotice;
