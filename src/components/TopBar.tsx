// src/components/TopBar.tsx
// the bar with the brand and the account on a wide screen. a phone has none:
// each page there starts with its own title

import { Link } from "react-router-dom";
import { useAuth } from "../services/api";

const TopBar = () => {
  const { user } = useAuth();
  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="FOKUS home">
        <span className="brand-mark" aria-hidden="true">F</span>
        <span className="brand-name">FOKUS</span>
      </Link>
      {user && (
        <span className="avatar topbar-avatar" role="img" aria-label={user.username} title={user.username}>
          {user.username.slice(0, 2).toUpperCase()}
        </span>
      )}
    </header>
  );
};

export default TopBar;
