// src/pages/Settings.tsx
// account + data management (only real controls)

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useAuth, type AdminStats, type RoadmapSummary } from "../services/api";
import { offline } from "../services/offline";
import { dayFirst, ago } from "../services/format";
import { signOut } from "../services/session";
import { usePageTitle } from "../services/pageTitle";
import { roadmapsChanged } from "../services/events";
import ConfirmDialog from "../components/ConfirmDialog";
import { LoadError } from "../components/LoadError";
import RecoverySetting from "../components/RecoverySetting";
import { IconBack } from "../components/icons";
import { usePhone } from "../services/screen";

const Settings = () => {
  usePageTitle("Settings");
  const { user, setUser } = useAuth();
  const phone = usePhone();
  const navigate = useNavigate();
  const [roadmaps, setRoadmaps] = useState<RoadmapSummary[] | null>(null);
  const [roadmapsError, setRoadmapsError] = useState(false);
  const [asking, setAsking] = useState(false); // the delete dialog is open
  const [cleared, setCleared] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [dataError, setDataError] = useState("");
  // instance facts are admin-only, so learners never ask for them (and never see a 403)
  const isAdmin = !!user?.isAdmin;
  const [instance, setInstance] = useState<AdminStats | null>(null);
  const [instanceError, setInstanceError] = useState(false);
  // where this copy of the app is actually served
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin + import.meta.env.BASE_URL), []);

  const loadRoadmaps = () => {
    setRoadmapsError(false);
    api.listRoadmaps().then(setRoadmaps).catch(() => { setRoadmaps(null); setRoadmapsError(true); });
  };
  const loadInstance = () => {
    setInstanceError(false);
    api.adminStats().then(setInstance).catch(() => setInstanceError(true));
  };
  useEffect(() => {
    if (isAdmin) loadInstance();
    else loadRoadmaps();
  }, [isAdmin]);

  const doSignOut = async () => {
    await signOut(setUser);
    navigate("/login", { replace: true });
  };

  const clearAll = async () => {
    if (!roadmaps || clearing || roadmaps.length === 0) return;
    setAsking(false);
    setClearing(true);
    setDataError("");
    let failed = 0;
    for (const r of roadmaps) {
      try {
        await api.deleteRoadmap(r.id);
        offline.remove(r.id);
      } catch {
        failed += 1;
      }
    }
    // whatever the server still has is the truth; refetch instead of guessing
    loadRoadmaps();
    setCleared(failed === 0);
    if (failed > 0) setDataError(`${failed} roadmap${failed === 1 ? "" : "s"} could not be deleted. Try again in a moment.`);
    setClearing(false);
    roadmapsChanged();
  };

  const model = instance?.models?.[0]?.model ?? "the configured model";

  return (
    <div className="page">
      <div className="page-bar page-bar-inner">
        {phone && !isAdmin && <Link to="/" className="icon-btn" aria-label="Back to home"><IconBack size={24} /></Link>}
        <h1 className="page-title">Settings</h1>
      </div>

      <div className="settings-stack">
        {isAdmin && (
          <div className="setting-card">
            <h2>Instance</h2>
            {instanceError ? <LoadError message="Instance facts could not load right now." onRetry={loadInstance} /> : (
            <table className="admin-table admin-kv">
              <tbody>
                <tr><th scope="row">Model</th><td>{model} on Groq, free tier</td></tr>
                <tr><th scope="row">Storage</th><td>SQLite on the gateway, served at {origin}</td></tr>
                <tr><th scope="row">Database</th><td className="break">{instance?.dbInfo.path ?? "..."} ({instance?.dbInfo.sizeKb ?? "..."} KB, {instance?.dbInfo.roadmaps ?? "..."} roadmaps)</td></tr>
                <tr><th scope="row">Server uptime</th><td>{instance ? ago(instance.serverStarted) : "..."}</td></tr>
                <tr><th scope="row">Admins</th><td>{instance?.config.admins.join(", ") ?? "-"}</td></tr>
                <tr><th scope="row">Sessions last</th><td>{instance?.config.sessionDays ?? "-"} days</td></tr>
                <tr><th scope="row">Sign-in limit</th><td>{instance?.config.authRateLimit ?? "-"} every {Math.round((instance?.config.authWindowSeconds ?? 3600) / 60)} minutes</td></tr>
                <tr><th scope="row">AI limit</th><td>{instance?.config.aiPerWindow ?? "-"} every {Math.round((instance?.config.aiWindowSeconds ?? 600) / 60)} minutes</td></tr>
              </tbody>
            </table>
            )}
          </div>
        )}
        <div className="setting-card setting-row">
          <div className="setting-text">
            <h2>Account</h2>
            <p>
              Signed in as <strong>{user?.username}</strong>
              {user && <> since {dayFirst(user.createdAt)}</>}.
            </p>
          </div>
          <div className="card-actions">
            <button type="button" className="btn-outlined" onClick={doSignOut}>Sign out</button>
          </div>
        </div>

        <RecoverySetting />

        {!isAdmin && (
        <div className="setting-card setting-row">
          <div className="setting-text">
            <h2>Data</h2>
            {roadmapsError ? (
              <LoadError message="Your roadmaps could not be counted right now." onRetry={loadRoadmaps} />
            ) : (
            <p>
              {roadmaps === null
                ? "Loading..."
                : `${roadmaps.length} roadmap${roadmaps.length === 1 ? " is" : "s are"} saved to your account. Signing out deletes nothing.`}
              {cleared && " All cleared."}
            </p>
            )}
            {dataError && <p className="error-text" role="alert">{dataError}</p>}
          </div>
          <div className="card-actions">
            <button type="button" className="btn-danger-ghost btn-danger-outlined" onClick={() => setAsking(true)}
                    disabled={clearing || !roadmaps || roadmaps.length === 0}>
              {clearing ? "Deleting..." : "Delete all roadmaps"}
            </button>
          </div>
        </div>
        )}
        {asking && roadmaps && (
          <ConfirmDialog title="Delete roadmaps"
                         message={roadmaps.length === 1 ? "Delete your only roadmap? This cannot be undone." : `Delete all ${roadmaps.length} roadmaps? This cannot be undone.`}
                         onConfirm={clearAll} onCancel={() => setAsking(false)} />
        )}
        <div className="setting-card">
          <div className="setting-text">
            <h2>About FOKUS</h2>
            <p>
              An AI model writes the roadmaps, guides and checks with facts from Wikipedia, and it can still be wrong, so
              open the sources under a guide when something matters. The videos are real YouTube videos, and the course
              links search Coursera, Udemy, Khan Academy and freeCodeCamp for you.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Settings;
