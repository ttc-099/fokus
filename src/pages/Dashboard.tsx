// src/pages/Dashboard.tsx
// home: the greeting, the roadmap to continue, the class-style cards for the
// rest, the topic box and the activity grid

import { Fragment, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { roadmapsChanged } from "../services/events";
import { api, useAuth, type Activity, type RoadmapSummary } from "../services/api";
import { IconPlus, IconTrash } from "../components/icons";
import { hueOf } from "../components/hue";
import { offline } from "../services/offline";
import { dayFirst, utcDayKey } from "../services/format";

const SUGGESTIONS = ["watercolor painting", "guitar basics", "chess openings", "sourdough baking"];

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// five weeks of utc days, monday first, ending with the current week. the
// server buckets completions by utc date, so the keys line up with its counts
const activityWeeks = (today: string) => {
  const now = new Date();
  const monday = (now.getUTCDay() + 6) % 7;
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - monday - 28);
  return Array.from({ length: 5 }, (_, w) => {
    const first = new Date(start + w * 7 * 86400000);
    return {
      month: MONTHS[first.getUTCMonth()],
      days: Array.from({ length: 7 }, (_, d) => {
        const key = utcDayKey(new Date(start + (w * 7 + d) * 86400000));
        return { key, future: key > today };
      }),
    };
  });
};

const Dashboard = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [roadmaps, setRoadmaps] = useState<RoadmapSummary[] | null>(null);
  const [activity, setActivity] = useState<Activity | null | undefined>(undefined);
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
  // the phone fab brings the topic box into view and focuses it
  const topicRef = useRef<HTMLInputElement>(null);

  // load the saved list and the activity once on mount; fall back to offline copies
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
    api.activity()
      .then(setActivity)
      .catch(() => setActivity(null));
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

  // the phone fab scrolls to the topic box and puts the caret in it
  const jumpToCreate = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    topicRef.current?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    topicRef.current?.focus({ preventScroll: true });
  };

  // the roadmap to resume: one that's started but unfinished beats one never opened
  const resume = roadmaps?.find((r) => r.done > 0 && r.done < r.total)
    ?? roadmaps?.find((r) => r.done < r.total) ?? null;
  const resumeTarget = resume ? `/roadmap/${resume.id}/m/${resume.nextIndex ?? resume.done}` : "/";
  const resumePct = resume && resume.total ? Math.round((resume.done / resume.total) * 100) : 0;

  // the activity grid, five weeks ending this week
  const todayKey = utcDayKey(new Date());
  const weeks = activity ? activityWeeks(todayKey) : [];

  return (
    <div className="page dash">
      <h1 className="headline-small">Hello{user ? `, ${user.username}` : ""}</h1>

      {resume && (
        <section className="continue-card" aria-label="Continue learning">
          <div className="continue-info">
            <p className="continue-label">Continue learning</p>
            <h2 className="continue-topic">{resume.topic}</h2>
            <p className="continue-next"><span className="continue-next-label">Up next</span>{resume.next}</p>
          </div>
          <div className="continue-side">
            <Link to={resumeTarget} className="btn-primary">Resume</Link>
          </div>
          <div className="continue-bar">
            <div className="progress-bar" role="progressbar" aria-label={`${resume.done} of ${resume.total} modules done`}
                 aria-valuemin={0} aria-valuemax={resume.total} aria-valuenow={resume.done}>
              <div className="progress-fill" style={{ width: `${resumePct}%` }} />
            </div>
            <span className="continue-progress num">{resume.done}/{resume.total} done</span>
          </div>
        </section>
      )}

      {offlineOnly && (
        <p className="offline-banner" role="status">
          You are offline, showing the roadmaps saved on this device. Creating new ones needs a connection.
        </p>
      )}

      <div className="dash-columns">
        <div className="dash-main">
          {roadmaps === null ? (
            <p className="hint loading">Loading...</p>
          ) : roadmaps.length === 0 && !busy ? (
            <div className="empty-state">
              <p className="title-medium">Nothing here yet.</p>
              <p>Type a topic in the New roadmap box, anything from "python" to "pottery", and a path is built with videos and courses.</p>
            </div>
          ) : (
            <div className="roadmaps-grid">
              {roadmaps.map((r, i) => {
                const pct = r.total ? Math.round((r.done / r.total) * 100) : 0;
                return (
                  <article className={`roadmap-card ${hueOf(i)}`} key={r.id}>
                    <div className="roadmap-card-banner">
                      <h3 className="roadmap-card-title">{r.topic}</h3>
                      <span className="roadmap-card-chip num">{r.done}/{r.total}</span>
                    </div>
                    <div className="roadmap-card-body">
                      <p className="roadmap-card-label">Next module</p>
                      {r.next
                        ? <p className="roadmap-next title-medium">{r.next}</p>
                        : <p className="roadmap-next title-medium">All modules done</p>}
                      <div className="progress-bar" role="progressbar" aria-label={`${r.done} of ${r.total} modules done`}
                           aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.done}>
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="roadmap-card-foot">
                        <span className="small">Created {dayFirst(r.createdAt)}</span>
                        <button type="button" className="icon-btn roadmap-card-delete" onClick={() => remove(r.id, r.topic)}
                                title="Delete roadmap" aria-label={`Delete ${r.topic}`}>
                          <IconTrash size={18} />
                        </button>
                      </div>
                    </div>
                    {/* the whole card is the link; the delete button stays on top of it */}
                    <Link to={`/roadmap/${r.id}`} className="roadmap-card-link" aria-label={`Open ${r.topic}`} />
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <aside className="dash-side">
          <section className="create-card">
            <h2 className="create-title title-medium">New roadmap</h2>
            <form className="new-roadmap-form" onSubmit={create}>
              <input
                ref={topicRef}
                className="text-field"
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
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" className="assist-chip" onClick={() => setTopic(s)}>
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
                  <p className="gate-sub">Try typing a real topic, like "python" or "cooking"</p>
                )}
                <button type="button" className="btn-ghost gate-cancel" onClick={() => setGate(null)}>
                  Cancel
                </button>
              </div>
            )}
          </section>

          <section className="activity-card" aria-label="Activity">
            <h2 className="title-medium">Activity</h2>
            {activity === null ? (
              <p className="small">Activity needs a connection.</p>
            ) : activity ? (
              <>
                <div className="activity-grid" role="img" aria-label="Modules finished per day, last five weeks">
                  <span className="activity-corner" />
                  {weeks.map((w, i) => (
                    <span key={i} className="activity-month" aria-hidden="true">
                      {i === 0 || w.month !== weeks[i - 1].month ? w.month : ""}
                    </span>
                  ))}
                  {WEEKDAYS.map((initial, d) => (
                    <Fragment key={d}>
                      <span className="activity-weekday" aria-hidden="true">{initial}</span>
                      {weeks.map((w, wi) => {
                        const day = w.days[d];
                        const count = activity.days?.[day.key] ?? 0;
                        return (
                          <span key={wi}
                                title={`${day.key}, ${count} module${count === 1 ? "" : "s"} done`}
                                className={`activity-day lvl${Math.min(count, 3)} ${day.key === todayKey ? "today" : ""} ${day.future ? "future" : ""}`} />
                        );
                      })}
                    </Fragment>
                  ))}
                </div>
                <p className="activity-week">
                  {activity.week > 0
                    ? `${activity.week} module${activity.week === 1 ? "" : "s"} done this week`
                    : "No completions this week yet"}
                </p>
              </>
            ) : null}
          </section>
        </aside>
      </div>

      <button type="button" className="fab dash-fab" onClick={jumpToCreate}>
        <IconPlus size={20} />
        New roadmap
      </button>
    </div>
  );
};

export default Dashboard;
