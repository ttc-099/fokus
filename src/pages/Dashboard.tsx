// src/pages/Dashboard.tsx
// home: greeting, create a new roadmap, continue your saved ones

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { roadmapsChanged } from "../services/events";
import { api, useAuth, type RoadmapSummary } from "../services/api";
import { IconPlus, IconTrash } from "../components/icons";
import { offline } from "../services/offline";
import { dayFirst } from "../services/format";

// tell the side column (and anyone else listening) that a roadmap came or went

const Dashboard = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [roadmaps, setRoadmaps] = useState<RoadmapSummary[] | null>(null);
  const [topic, setTopic] = useState("");
  // the create box is locked from the first submit (the topic check) until the
  // roadmap opens or the gate answers, so a second tap cannot start a second run
  const [phase, setPhase] = useState<"idle" | "checking" | "creating">("idle");
  const busy = phase !== "idle";
  const [error, setError] = useState("");
  // which pipeline stage to name while generating (research, write, check)
  const [genStep, setGenStep] = useState(0);
  // set when the topic gate rejects the input
  const [gate, setGate] = useState<{ message: string; suggestions: string[] } | null>(null);

  // load the saved list once on mount; fall back to offline copies
  const [offlineOnly, setOfflineOnly] = useState(false);
  useEffect(() => {
    api.listRoadmaps()
      .then((list) => { setRoadmaps(list); setOfflineOnly(false); })
      .catch(() => {
        const saved = offline.list();
        setRoadmaps(saved.map(({ roadmap: r }) => ({
          id: r.id, topic: r.topic, createdAt: r.createdAt,
          total: r.modules.length,
          done: r.modules.filter((m) => m.done).length,
          next: r.modules.find((m) => !m.done)?.title ?? null,
          nextIndex: r.modules.findIndex((m) => !m.done),
        })));
        setOfflineOnly(true);
      });
  }, []);

  // while generating, walk the three real pipeline stages so the wait is not a blank spin
  useEffect(() => {
    if (phase !== "creating") {
      setGenStep(0);
      return;
    }
    const id = setInterval(() => setGenStep((n) => (n < 2 ? n + 1 : n)), 1400);
    return () => clearInterval(id);
  }, [phase]);

  const createWith = async (topicToUse: string) => {
    setError("");
    setGate(null);
    setPhase("creating");
    try {
      const roadmap = await api.createRoadmap(topicToUse);
      roadmapsChanged();
      navigate(`/roadmap/${roadmap.id}`);
    } catch (err) {
      // refusals with suggestions open the did-you-mean panel
      const suggestions = (err as Error & { suggestions?: string[] }).suggestions;
      if (Array.isArray(suggestions)) {
        setGate({
          message: err instanceof Error ? err.message : "That topic did not pass the check",
          suggestions,
        });
      } else {
        setError(err instanceof Error ? err.message : "Generation failed, try again");
      }
      setPhase("idle");
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    const trimmed = topic.trim();
    setPhase("checking");
    // gate first: block key spam before it costs an ai call
    try {
      const check = await api.validateTopic(trimmed);
      if (!check.ok) {
        setGate({ message: "That does not look like a real topic", suggestions: check.suggestions });
        setPhase("idle");
        return;
      }
    } catch {
      // gate unavailable: let the create endpoint decide
    }
    await createWith(trimmed);
  };

  const remove = async (id: number, name: string) => {
    if (!confirm(`Delete the roadmap "${name}"? This cannot be undone.`)) return;
    try {
      await api.deleteRoadmap(id);
      // the offline copy goes with it, so a deleted roadmap never reappears
      offline.remove(id);
      setRoadmaps((rs) => (rs ? rs.filter((r) => r.id !== id) : rs));
      roadmapsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The roadmap could not be deleted");
    }
  };

  // the roadmap to resume: one that's started but unfinished beats one never opened
  const resume = roadmaps?.find((r) => r.done > 0 && r.done < r.total)
    ?? roadmaps?.find((r) => r.done < r.total) ?? null;
  const resumeTarget = resume ? `/roadmap/${resume.id}/m/${resume.nextIndex ?? resume.done}` : "/";

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Hello{user ? `, ${user.username}` : ""}</h1>
      </div>

      {resume && (
        <div className="continue-card">
          <div className="continue-info">
            <p className="continue-label">Continue learning</p>
            <h2 className="continue-topic">{resume.topic}</h2>
            <p className="continue-next">Next: {resume.next}</p>
          </div>
          <div className="continue-side">
            <span className="continue-progress">{resume.done}/{resume.total} done</span>
            <Link to={resumeTarget} className="btn-primary">Resume</Link>
          </div>
        </div>
      )}

      {offlineOnly && (
        <p className="offline-banner" role="status">
          You are offline. Showing the roadmaps saved on this device; creating new ones needs a connection.
        </p>
      )}

      <div className="create-card">
        <form className="new-roadmap-form" onSubmit={create}>
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="What do you want to learn?"
            disabled={busy}
            aria-label="Topic to learn"
          />
          <button type="submit" className="btn-primary" disabled={busy || topic.trim().length < 2}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <IconPlus size={17} />}
            {phase === "checking" ? "Checking..." : phase === "creating" ? "Generating..." : "New roadmap"}
          </button>
        </form>
        {!busy && (
          <div className="try-row">
            <span className="try-label">Try:</span>
            {["watercolor painting", "guitar basics", "chess openings", "sourdough baking"].map((s) => (
              <button key={s} type="button" className="try-chip" onClick={() => setTopic(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {phase === "creating" && (
          <div className="gen-wait" role="status" aria-live="polite">
            <span className="spinner lg" aria-hidden="true" />
            <span className="gen-wait-text">
              <span className="gen-wait-title">
                {["Researching your topic", "Writing the modules", "Checking the sequence"][genStep]}
              </span>
              <span className="gen-wait-sub">
                Building a path for "{topic.trim()}", this usually takes a few seconds.
              </span>
              <span className="gen-wait-step">
                {["Reading sources", "Ordering beginner to advanced", "Verifying the modules"][genStep]}, step {genStep + 1} of 3
              </span>
            </span>
          </div>
        )}
        {error && <p className="error-text" role="alert">{error}</p>}

        {gate && (
          <div className="gate-panel" role="alertdialog" aria-label="topic check">
            <p className="gate-title">{gate.message}</p>
            {gate.suggestions.length > 0 ? (
              <>
                <p className="gate-sub">Did you mean any of these?</p>
                <div className="gate-chips">
                  {gate.suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="gate-chip"
                      disabled={busy}
                      onClick={() => { setTopic(s); createWith(s); }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="gate-sub">Try typing a real topic, like &quot;python&quot; or &quot;cooking&quot;</p>
            )}
            <button type="button" className="gate-cancel" onClick={() => setGate(null)}>
              Cancel
            </button>
          </div>
        )}
      </div>

      {roadmaps === null ? (
        <p className="hint loading">Loading...</p>
      ) : roadmaps.length === 0 && !busy ? (
        <div className="empty-state">
          <p>Nothing here yet.</p>
          <p>Type a topic above, anything from "python" to "pottery", and the AI builds a path with videos and courses.</p>
        </div>
      ) : (
        <div className="roadmaps-grid">
          {roadmaps.map((r) => (
            <div className="roadmap-card" key={r.id}>
              <div className="roadmap-card-top">
                <h3>{r.topic}</h3>
                <button type="button" className="icon-btn" onClick={() => remove(r.id, r.topic)}
                        title="Delete roadmap" aria-label={`Delete ${r.topic}`}>
                  <IconTrash size={16} />
                </button>
              </div>
              {/* one segment per module: filled when done, echoes the timeline */}
              <div className="seg-bar" role="progressbar" aria-label={`${r.done} of ${r.total} modules done`}
                   aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.done}>
                {Array.from({ length: r.total }, (_, i) => (
                  <span key={i} className={`seg ${i < r.done ? "on" : ""}`} />
                ))}
              </div>
              <div className="roadmap-card-meta">
                <span>{r.done}/{r.total} modules</span>
                <span>{dayFirst(r.createdAt)}</span>
              </div>
              {r.next
                ? <p className="roadmap-next">Next: {r.next}</p>
                : <p className="roadmap-next done">All modules done</p>}
              {/* the whole card is the link; the delete button above stays on top of it */}
              <Link to={`/roadmap/${r.id}`} className="roadmap-card-link" aria-label={`Open ${r.topic}`} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Dashboard;
