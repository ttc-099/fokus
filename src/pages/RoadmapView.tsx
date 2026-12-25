// src/pages/RoadmapView.tsx
// one saved roadmap: the vertical module timeline. tapping a module opens
// its own page. everything is stored server-side by id, refreshes restore it.

import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError, useAuth, type Roadmap } from "../services/api";
import { offline, savedLabel } from "../services/offline";
import { dayFirst } from "../services/format";
import { IconBack, IconBookmark, IconCheck, IconChevron, IconEdit, IconTrash } from "../components/icons";
import { roadmapsChanged } from "../services/events";
import { usePageTitle } from "../services/pageTitle";
import { usePhone } from "../services/screen";
import ConfirmDialog from "../components/ConfirmDialog";
import { PageLoadError } from "../components/LoadError";
import LookPicker from "../components/LookPicker";
import TopicIcon from "../components/TopicIcon";
import { hueOf, lookOf } from "../services/look";

const RoadmapView = () => {
  const { user } = useAuth();
  const phone = usePhone();
  const { id } = useParams();
  const navigate = useNavigate();

  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [offlineCopy, setOfflineCopy] = useState<{ savedAt: number } | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [actionError, setActionError] = useState("");
  const [asking, setAsking] = useState(false); // the delete dialog is open
  const [deleting, setDeleting] = useState(false);
  const [dressing, setDressing] = useState(false); // the icon and colour picker is open
  usePageTitle(roadmap?.topic);

  // fetch the roadmap whenever the id in the url changes; fall back to a saved copy.
  // only a 404 means there is no such roadmap, anything else is worth another try
  const load = () => {
    const rid = Number(id);
    setFromCache(false);
    setMissing(false);
    setLoadFailed(false);
    setActionError("");
    api.getRoadmap(rid)
      .then(setRoadmap)
      .catch((err) => {
        const saved = offline.get(rid);
        if (saved) {
          setRoadmap(saved.roadmap);
          setFromCache(true);
        } else if (err instanceof ApiError && err.status === 404) {
          setMissing(true);
        } else {
          setLoadFailed(true);
        }
      });
    const saved = offline.get(rid);
    setOfflineCopy(saved ? { savedAt: saved.savedAt } : null);
  };
  useEffect(load, [id]);

  const saveOffline = () => {
    if (!roadmap) return;
    // the browser can refuse the write (quota, private mode); say so instead of "Saved"
    if (offline.save(roadmap)) {
      setOfflineCopy({ savedAt: Date.now() });
      setActionError("");
    } else {
      setActionError("This browser would not store the copy, so the roadmap is not saved for offline use.");
    }
  };

  const removeOffline = () => {
    if (!roadmap) return;
    offline.remove(roadmap.id);
    setOfflineCopy(null);
    if (fromCache) setMissing(true);
  };

  const remove = async () => {
    if (!roadmap || deleting) return;
    setDeleting(true);
    try {
      await api.deleteRoadmap(roadmap.id);
      // the offline copy goes with it, so a deleted roadmap never reappears
      offline.remove(roadmap.id);
      roadmapsChanged();
      navigate("/");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "The roadmap could not be deleted");
      setDeleting(false);
      setAsking(false);
    }
  };

  if (missing) {
    return (
      <div className="page">
        <h1 className="page-title">Not found</h1>
        <p className="hint">This roadmap does not exist, or it is not yours.</p>
        <Link to="/" className="btn-secondary">Back to my roadmaps</Link>
      </div>
    );
  }

  if (loadFailed) return <PageLoadError what="This roadmap" onRetry={load} />;

  if (!roadmap) {
    return <div className="page"><p className="loading">Loading...</p></div>;
  }

  const total = roadmap.modules.length;
  const doneCount = roadmap.modules.filter((m) => m.done).length;
  // the first module not yet done is "up next"
  const nextIndex = roadmap.modules.findIndex((x) => !x.done);
  const allDone = total > 0 && doneCount === total;
  const percent = total ? Math.round((doneCount / total) * 100) : 0;
  const finishedAt = allDone ? Math.max(...roadmap.modules.map((x) => x.doneAt ?? 0)) : 0;

  const moduleWord = total === 1 ? "module" : "modules";

  return (
    <div className="roadmap-page">
      <div className="roadmap-header">
        <div className="roadmap-header-row">
          <Link to={phone ? "/roadmaps" : "/"} className="btn-ghost roadmap-back" aria-label="My roadmaps">
            <IconBack size={phone ? 24 : 17} /><span className="action-text">My roadmaps</span>
          </Link>
          <span className="roadmap-actions">
            <button type="button" className={`btn-ghost action-icon ${offlineCopy ? "is-saved" : ""}`}
                    onClick={offlineCopy ? removeOffline : saveOffline}
                    aria-pressed={!!offlineCopy}
                    title={offlineCopy ? "Remove the offline copy" : "Keep a copy of this roadmap on this device"}
                    aria-label="Save this roadmap offline">
              <IconBookmark size={16} /><span className="action-text">{offlineCopy ? "Saved" : "Save offline"}</span>
            </button>
            <button type="button" className="btn-danger-ghost action-icon" onClick={() => setAsking(true)} disabled={deleting}
                    title="Delete roadmap" aria-label="Delete this roadmap">
              <IconTrash size={17} /><span className="action-text">Delete</span>
            </button>
          </span>
        </div>
        {actionError && <p className="error-text" role="alert">{actionError}</p>}
        {asking && (
          <ConfirmDialog title="Delete roadmap" message={`Delete the roadmap "${roadmap.topic}"? This cannot be undone.`}
                         busy={deleting} onConfirm={remove} onCancel={() => setAsking(false)} />
        )}
        {dressing && (
          <LookPicker roadmap={roadmap} onClose={() => setDressing(false)}
                      onSave={async (look) => { setRoadmap(await api.setLook(roadmap.id, look)); roadmapsChanged(); }} />
        )}
        <div className="roadmap-head">
          <div className={`roadmap-head-main topic-banner ${hueOf(roadmap)}`}>
            <h1 className="headline-small">{roadmap.topic}</h1>
            <p className="roadmap-progress-line">{doneCount} of {total} {moduleWord} done</p>
            <div className="progress-bar roadmap-bar" role="progressbar" aria-label="Modules done"
                 aria-valuemin={0} aria-valuemax={total} aria-valuenow={doneCount}>
              <div className="progress-fill" style={{ width: `${percent}%` }} />
            </div>
            <p className="roadmap-facts">Started {dayFirst(roadmap.createdAt)}{finishedAt > 0 && `, finished ${dayFirst(finishedAt)}`}</p>
            {fromCache ? <TopicIcon icon={lookOf(roadmap).icon} size={152} /> : (
              <button type="button" className="look-open" onClick={() => setDressing(true)} aria-label="Change the icon and colour" title="Change the icon and colour">
                <TopicIcon icon={lookOf(roadmap).icon} size={152} />
                <span className="look-pen"><IconEdit size={16} /></span>
              </button>
            )}
          </div>
          {!allDone && (
            <div className="roadmap-head-cta">
              <Link to={`/roadmap/${roadmap.id}/m/${nextIndex}`} className="btn-primary">
                {doneCount === 0 ? "Start module 1" : `Continue with module ${nextIndex + 1}`}
              </Link>
            </div>
          )}
        </div>
      </div>

      {allDone && (
        <section className="finish-card" aria-labelledby="finish-title">
          <h2 className="title-medium" id="finish-title">You finished this roadmap</h2>
          <p>Every module below stays open, and you can take any check again for practice.</p>
          <div className="finish-actions">
            <Link to="/" className="btn-primary">Learn something new</Link>
            <Link to={`/roadmap/${roadmap.id}/m/0`} className="btn-outlined">Review from module 1</Link>
          </div>
        </section>
      )}

      {/* generation trace: engine internals, admin accounts only */}
      {user?.isAdmin && roadmap.trace && roadmap.traceTotals && (
        <div className="trace-panel">
          <button
            type="button"
            className="trace-toggle"
            aria-expanded={traceOpen}
            aria-controls="generation-trace"
            onClick={() => setTraceOpen(!traceOpen)}
          >
            <span className="trace-toggle-title">Generation trace</span>
            <span className="trace-toggle-meta">
              {roadmap.traceTotals.calls} LLM call{roadmap.traceTotals.calls === 1 ? "" : "s"}
              {", "}{roadmap.traceTotals.tokens.toLocaleString()} tokens
              {", "}{roadmap.traceTotals.tps} tok/s
            </span>
            <span className="trace-caret" aria-hidden="true"><IconChevron size={18} /></span>
          </button>
          {traceOpen && (
            <div id="generation-trace" className="trace-body">
              {roadmap.trace.agents.map((a) => (
                <div key={a.agent} className="trace-agent">
                  <span className="trace-agent-name">
                    {a.agent.charAt(0).toUpperCase() + a.agent.slice(1)}
                  </span>
                  <span className="trace-agent-ms">{a.ms} ms</span>
                  <span className="trace-agent-detail">
                    {a.calls.length === 0
                      ? "No LLM calls (tool only)"
                      : a.calls.map((c, i) => (
                          <span key={i} className="trace-call">
                            {c.prompt_tokens.toLocaleString()} in + {c.completion_tokens.toLocaleString()} out
                            {", "}{c.tps} tok/s{", "}{c.ms} ms
                          </span>
                        ))}
                  </span>
                </div>
              ))}
              <div className="trace-total">
                <span>total</span>
                <span>
                  {roadmap.traceTotals.calls} call{roadmap.traceTotals.calls === 1 ? "" : "s"}
                  {", "}{roadmap.traceTotals.tokens.toLocaleString()} tokens
                  {", "}{roadmap.traceTotals.ms} ms
                  {", "}{roadmap.traceTotals.tps} tok/s
                  {", about "}${roadmap.traceTotals.cost_usd.toFixed(4)}
                </span>
              </div>
              <p className="trace-note">
                The researcher builds a source pack from Wikipedia, the builder writes the modules for that topic, and
                the validator enforces the contract and rebuilds once if short. Costs use indicative Groq pricing, while
                the demo itself runs on the free tier.
              </p>
            </div>
          )}
        </div>
      )}

      {fromCache && (
        <p className="offline-banner" role="status">
          Offline copy from {offlineCopy ? savedLabel(offlineCopy.savedAt) : "this device"}.
          Videos, checks and new guides need a connection.
        </p>
      )}

      <div className="timeline">
        {roadmap.modules.map((m, index) => (
          <Link
            key={index}
            to={`/roadmap/${roadmap.id}/m/${index}`}
            className={`timeline-row ${m.done ? "done" : ""} ${index === nextIndex ? "next" : ""}`}
          >
            <span className={`cell-step cell-${(index % 8) + 1}`}>
              {m.done ? <IconCheck size={18} /> : index + 1}
            </span>
            <span className="timeline-card">
              <span className="cell-head">
                <span className="cell-name">{m.title}</span>
                {m.done ? (
                  <span className="row-state done">Done</span>
                ) : index === nextIndex ? (
                  <span className="row-state next">Up next</span>
                ) : null}
              </span>
              <span className="cell-desc">{m.content}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
};

export default RoadmapView;
