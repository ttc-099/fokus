// src/components/Sidebar.tsx
// the app's side column: brand, nav, the active roadmaps list,
// a five-week activity calendar, and the account at the bottom

import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, useAuth, type Activity, type RoadmapSummary } from "../services/api";
import { signOut } from "../services/session";
import { offline } from "../services/offline";
import { utcDayKey } from "../services/format";
import { IconMap, IconGrid, IconSettings, IconChart, IconUsers, IconLayers, IconLogout } from "./icons";
import CourseSidebar from "./CourseSidebar";

const Sidebar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, setUser } = useAuth();

  const [roadmaps, setRoadmaps] = useState<RoadmapSummary[] | null>(null);
  const [activity, setActivity] = useState<Activity | null | undefined>(undefined);
  // true when the lists came from this device rather than the server
  const [offlineOnly, setOfflineOnly] = useState(false);

  // the lists refresh when the route changes, and whenever another part of
  // the app creates, toggles or deletes something (the fokus:roadmap-updated event)
  // admins are strictly admins: skip the learner data entirely
  const isAdmin = !!user?.isAdmin;
  // inside a roadmap the side column turns into the course panel
  const courseMatch = location.pathname.match(/^\/roadmap\/(\d+)(?:\/m\/(\d+))?/);

  const reload = () => {
    setOfflineOnly(false);
    api.listRoadmaps()
      .then(setRoadmaps)
      .catch(() => {
        // offline: the copies kept on this device are still openable
        setRoadmaps(offline.list().map(({ roadmap: r }) => ({
          id: r.id, topic: r.topic, createdAt: r.createdAt,
          total: r.modules.length,
          done: r.modules.filter((m) => m.done).length,
          next: r.modules.find((m) => !m.done)?.title ?? null,
        })));
        setOfflineOnly(true);
      });
    api.activity()
      .then(setActivity)
      .catch(() => setActivity(null));
  };

  useEffect(() => {
    if (isAdmin || courseMatch) return;
    reload();
    window.addEventListener("fokus:roadmap-updated", reload);
    return () => window.removeEventListener("fokus:roadmap-updated", reload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, isAdmin]);

  if (courseMatch) {
    return (
      <CourseSidebar
        roadmapId={Number(courseMatch[1])}
        activeIndex={courseMatch[2] !== undefined ? Number(courseMatch[2]) : null}
      />
    );
  }

  const doSignOut = async () => {
    await signOut(setUser);
    navigate("/login", { replace: true });
  };

  // which roadmap page is open right now (for the active row highlight)
  const openId = Number(location.pathname.match(/\/roadmap\/(\d+)/)?.[1]);
  // the admin console's overview is what "/" shows to an admin too
  const onOverview = location.pathname === "/" || location.pathname === "/admin";
  const onSettings = location.pathname === "/settings";

  // last 35 days as a 7-column week grid, oldest first.
  // the keys are utc dates because that is how the server buckets completions
  const days: { key: string; count: number; today: boolean }[] = [];
  const todayKey = utcDayKey(new Date());
  for (let i = 34; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = utcDayKey(d);
    days.push({ key, count: activity?.days?.[key] ?? 0, today: key === todayKey });
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="brand-mark">F</span>
        <span className="brand-name">FOKUS</span>
      </div>

      <nav className="sidebar-nav" aria-label="Sections">
        {!isAdmin && (
          <Link to="/" aria-current={onOverview ? "page" : undefined}
                className={`side-link ${onOverview ? "active" : ""}`}>
            <IconMap size={19} />
            <span>My roadmaps</span>
          </Link>
        )}
        {!isAdmin && (
          <Link to="/settings" aria-current={onSettings ? "page" : undefined}
                className={`side-link ${onSettings ? "active" : ""}`}>
            <IconSettings size={19} />
            <span>Settings</span>
          </Link>
        )}
        {isAdmin && (
          <>
            <Link to="/admin" aria-current={onOverview ? "page" : undefined}
                  className={`side-link ${onOverview ? "active" : ""}`}>
              <IconGrid size={19} />
              <span>Overview</span>
            </Link>
            <Link to="/admin/usage" aria-current={location.pathname === "/admin/usage" ? "page" : undefined}
                  className={`side-link ${location.pathname === "/admin/usage" ? "active" : ""}`}>
              <IconChart size={19} />
              <span>Usage & cost</span>
            </Link>
            <Link to="/admin/users" aria-current={location.pathname === "/admin/users" ? "page" : undefined}
                  className={`side-link ${location.pathname === "/admin/users" ? "active" : ""}`}>
              <IconUsers size={19} />
              <span>Users</span>
            </Link>
            <Link to="/admin/content" aria-current={location.pathname === "/admin/content" ? "page" : undefined}
                  className={`side-link ${location.pathname === "/admin/content" ? "active" : ""}`}>
              <IconLayers size={19} />
              <span>Content</span>
            </Link>
            <Link to="/settings" aria-current={onSettings ? "page" : undefined}
                  className={`side-link ${onSettings ? "active" : ""}`}>
              <IconSettings size={19} />
              <span>Settings</span>
            </Link>
          </>
        )}
      </nav>

      {!isAdmin && (<>
      <div className="side-section">
        <h2 className="side-title">Active roadmaps</h2>
        {roadmaps === null ? (
          <p className="side-empty">Loading...</p>
        ) : roadmaps.length === 0 ? (
          <p className="side-empty">Nothing yet, create one on the dashboard</p>
        ) : (
          <>
          {offlineOnly && <p className="side-empty">Saved on this device</p>}
          <div className="side-roadmaps">
            {roadmaps.map((r) => (
              <Link key={r.id} to={`/roadmap/${r.id}`}
                    className={`side-roadmap ${openId === r.id ? "open" : ""}`}>
                <span className="side-roadmap-topic">{r.topic}</span>
                <span className={`side-roadmap-count ${r.done === r.total ? "complete" : ""}`}>
                  {r.done === r.total ? "done" : `${r.done}/${r.total}`}
                </span>
              </Link>
            ))}
          </div>
          </>
        )}
      </div>

      <div className="side-section side-calendar">
        <h2 className="side-title">Activity</h2>
        {activity === null ? (
          <p className="side-empty">Activity needs a connection.</p>
        ) : activity ? (
          <>
            <div className="cal-grid" role="img" aria-label="Modules finished per day, last five weeks">
              {days.map((d) => (
                <span key={d.key}
                      title={`${d.key}: ${d.count} module${d.count === 1 ? "" : "s"} done`}
                      className={`cal-day lvl${Math.min(d.count, 3)} ${d.today ? "today" : ""}`} />
              ))}
            </div>
            <p className="side-week">
              {activity.week > 0
                ? `${activity.week} module${activity.week === 1 ? "" : "s"} done this week`
                : "No completions this week yet"}
            </p>
          </>
        ) : null}
      </div>
      </>)}

      <div className="sidebar-footer">
        {user && (
          <>
            <div className="side-user">
              <span className="side-avatar">{user.username.slice(0, 2).toUpperCase()}</span>
              <span className="side-username">{user.username}</span>
            </div>
            <button type="button" className="side-signout" onClick={doSignOut}>
              <IconLogout size={16} />
              <span>Sign out</span>
            </button>
          </>
        )}
      </div>
    </aside>
  );
};

export default Sidebar;
