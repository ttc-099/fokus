// src/components/TabBar.tsx
// the way around on a phone, at the bottom of the screen where a thumb is.
// inside a module it is gone, the lesson has the whole screen

import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../services/api";
import { useDue } from "../services/roadmaps";
import { IconChart, IconDeck, IconGrid, IconHome, IconLayers, IconPlus, IconReview, IconSettings, IconUsers } from "./icons";

interface Tab { to: string; label: string; icon: ReactNode; on?: boolean; count?: number }

const TabBar = () => {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const isAdmin = !!user?.isAdmin;
  const due = useDue(!isAdmin);
  if (/^\/roadmap\/\d+\/m\//.test(pathname)) return null;

  const tabs: Tab[] = isAdmin
    ? [
        { to: "/admin", label: "Overview", icon: <IconGrid size={24} />, on: pathname === "/" },
        { to: "/admin/usage", label: "Usage", icon: <IconChart size={24} /> },
        { to: "/admin/users", label: "Users", icon: <IconUsers size={24} /> },
        { to: "/admin/content", label: "Content", icon: <IconLayers size={24} /> },
        { to: "/settings", label: "Settings", icon: <IconSettings size={24} /> },
      ]
    : [
        { to: "/", label: "Home", icon: <IconHome size={24} /> },
        { to: "/review", label: "Review", icon: <IconReview size={24} />, count: due },
        { to: "/new", label: "New", icon: <IconPlus size={24} /> },
        { to: "/roadmaps", label: "Roadmaps", icon: <IconDeck size={24} />, on: pathname.startsWith("/roadmap/") },
      ];

  return (
    <nav className="tab-bar" aria-label="Main">
      {tabs.map((tab) => {
        const on = tab.on || pathname === tab.to;
        return (
          <Link key={tab.to} to={tab.to} className={`tab ${on ? "active" : ""}`} aria-current={on ? "page" : undefined}>
            <span className="tab-icon">
              {tab.icon}
              {!!tab.count && <span className="tab-count num">{tab.count}<span className="sr-only"> ready</span></span>}
            </span>
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
};

export default TabBar;
