// src/components/Sidebar.tsx
// the navigation drawer under the app bar: the sections, every roadmap with
// its hue dot, and the account with sign out at the bottom. inside a roadmap the
// drawer is the course panel. a phone has the tabs instead, and inside a module
// the course panel shrinks to the bar on top

import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, useAuth, type RoadmapSummary } from "../services/api";
import { signOut } from "../services/session";
import { savedSummaries, useDue } from "../services/roadmaps";
import { usePhone } from "../services/screen";
import { IconMap, IconGrid, IconReview, IconSettings, IconChart, IconUsers, IconLayers, IconLogout } from "./icons";
import { hueOf } from "../services/look";
import CourseSidebar from "./CourseSidebar";

// the sections, then every roadmap with its hue dot
const SideNav = () => {
  const location = useLocation();
  const { user } = useAuth();
  // admins are strictly admins: skip the learner list entirely
  const isAdmin = !!user?.isAdmin;

  const [roadmaps, setRoadmaps] = useState<RoadmapSummary[] | null>(null);
  // true when the list came from this device rather than the server
  const [offlineOnly, setOfflineOnly] = useState(false);
  const due = useDue(!isAdmin); // questions ready in the daily review

  // the list refreshes when the route changes, and whenever another part of
  // the app creates, toggles or deletes something (the fokus:roadmap-updated event)
  useEffect(() => {
    if (isAdmin) return;
    const reload = () => {
      setOfflineOnly(false);
      api.listRoadmaps()
        .then(setRoadmaps)
        .catch(() => {
          // offline: the copies kept on this device are still openable
          setRoadmaps(savedSummaries());
          setOfflineOnly(true);
        });
    };
    reload();
    window.addEventListener("fokus:roadmap-updated", reload);
    return () => window.removeEventListener("fokus:roadmap-updated", reload);
  }, [location.pathname, isAdmin]);

  // which roadmap page is open right now (for the active pill)
  const openId = Number(location.pathname.match(/\/roadmap\/(\d+)/)?.[1]);
  // the admin console's overview is what "/" shows to an admin too
  const onOverview = location.pathname === "/" || location.pathname === "/admin";
  const onSettings = location.pathname === "/settings";
  const at = (path: string) => location.pathname === path;

  const nav: { to: string; label: string; icon: ReactNode; on: boolean; count?: number }[] = isAdmin
    ? [
        { to: "/admin", label: "Overview", icon: <IconGrid size={20} />, on: onOverview },
        { to: "/admin/usage", label: "Usage & cost", icon: <IconChart size={20} />, on: at("/admin/usage") },
        { to: "/admin/users", label: "Users", icon: <IconUsers size={20} />, on: at("/admin/users") },
        { to: "/admin/content", label: "Content", icon: <IconLayers size={20} />, on: at("/admin/content") },
        { to: "/settings", label: "Settings", icon: <IconSettings size={20} />, on: onSettings },
      ]
    : [
        { to: "/", label: "My roadmaps", icon: <IconMap size={20} />, on: onOverview },
        { to: "/review", label: "Daily review", icon: <IconReview size={20} />, on: at("/review"), count: due },
        { to: "/settings", label: "Settings", icon: <IconSettings size={20} />, on: onSettings },
      ];

  return (
    <>
      <nav className="side-nav" aria-label="Roadmaps and settings">
        {nav.map((item) => (
          <Link key={item.to} to={item.to} aria-current={item.on ? "page" : undefined}
                className={`side-link ${item.on ? "active" : ""}`}>
            <span className="side-ico">{item.icon}</span>
            <span>{item.label}</span>
            {!!item.count && <span className="side-count num">{item.count}<span className="sr-only"> ready</span></span>}
          </Link>
        ))}
      </nav>

      {!isAdmin && (
        <div className="side-section">
          <p className="side-title">Roadmaps</p>
          {roadmaps === null ? (
            <p className="side-empty">Loading...</p>
          ) : roadmaps.length === 0 ? (
            <p className="side-empty">Your roadmaps will be listed here</p>
          ) : (
            <div className="side-roadmaps">
              {offlineOnly && <p className="side-empty">Saved on this device</p>}
              {roadmaps.map((r) => (
                <Link key={r.id} to={`/roadmap/${r.id}`}
                      aria-current={openId === r.id ? "page" : undefined}
                      className={`side-roadmap ${hueOf(r)} ${openId === r.id ? "open" : ""}`}>
                  <span className="side-ico"><span className="side-dot" aria-hidden="true" /></span>
                  <span className="side-roadmap-topic">{r.topic}</span>
                  <span className={`side-roadmap-count ${r.done === r.total ? "complete" : ""}`}>
                    {r.done === r.total ? "done" : `${r.done}/${r.total}`}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
};

// the account and the way out
const SideAccount = () => {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  const doSignOut = async () => {
    await signOut(setUser);
    navigate("/login", { replace: true });
  };

  return (
    <div className="sidebar-footer">
      <div className="side-user">
        <span className="avatar" title={user.username}>{user.username.slice(0, 2).toUpperCase()}</span>
        <span className="side-username">{user.username}</span>
      </div>
      <button type="button" className="side-signout" onClick={doSignOut}>
        <IconLogout size={18} />
        <span>Sign out</span>
      </button>
    </div>
  );
};

const Sidebar = () => {
  const location = useLocation();
  const phone = usePhone();
  // inside a roadmap the drawer turns into the course panel
  const courseMatch = location.pathname.match(/^\/roadmap\/(\d+)(?:\/m\/(\d+))?/);

  if (courseMatch) {
    return (
      <CourseSidebar
        roadmapId={Number(courseMatch[1])}
        activeIndex={courseMatch[2] !== undefined ? Number(courseMatch[2]) : null}
      />
    );
  }

  if (phone) return null;
  return (
    <aside className="sidebar">
      <div className="sidebar-inner">
        <div className="side-scroll">
          <SideNav />
        </div>
        <SideAccount />
      </div>
    </aside>
  );
};

export default Sidebar;
