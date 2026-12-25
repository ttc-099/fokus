// src/pages/Dashboard.tsx
// home: the greeting, the roadmap to continue, the class-style cards for the
// rest, the topic box and the activity grid

import { Fragment, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { roadmapsChanged } from "../services/events";
import { api, ApiError, useAuth, type Activity, type Review, type RoadmapSummary } from "../services/api";
import { IconPlus, IconReview, IconTrash } from "../components/icons";
import { hueOf } from "../components/hue";
import ConfirmDialog from "../components/ConfirmDialog";
import { LoadError } from "../components/LoadError";
import { offline } from "../services/offline";
import { dayFirst, dayKey, shortDay } from "../services/format";
import { focusables, holdFocus } from "../services/focus";
import { usePageTitle } from "../services/pageTitle";

const SUGGESTIONS = ["watercolor painting", "guitar basics", "chess openings", "sourdough baking"];

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// five weeks of days on the learner's clock, monday first, ending with the current week
const activityWeeks = (today: string) => {
  const now = new Date();
  const monday = (now.getDay() + 6) % 7;
  // the date constructor rolls over months and clock changes by itself
  const dayAt = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - monday - 28 + n);
  return Array.from({ length: 5 }, (_, w) => {
    return {
      month: MONTHS[dayAt(w * 7).getMonth()],
      days: Array.from({ length: 7 }, (_, d) => {
        const key = dayKey(dayAt(w * 7 + d));
        return { key, future: key > today };
      }),
    };
  });
};

const doneCount = (n: number) => `${n} module${n === 1 ? "" : "s"} done`;

const Dashboard = () => {
  usePageTitle("My roadmaps");
  const navigate = useNavigate();
  const { user } = useAuth();

  const [roadmaps, setRoadmaps] = useState<RoadmapSummary[] | null>(null);
  const [roadmapsError, setRoadmapsError] = useState(false);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [activityError, setActivityError] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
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
  const gatePanel = useRef<HTMLDivElement>(null);
  const topicBox = useRef<HTMLInputElement>(null);
  // the roadmap waiting for a yes in the delete dialog
  const [asking, setAsking] = useState<RoadmapSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // load the saved list and the activity once on mount; fall back to offline copies.
  // with nothing saved here either, say so: an empty list would look like lost work
  const [offlineOnly, setOfflineOnly] = useState(false);
  const loadRoadmaps = () => {
    setRoadmapsError(false);
    api.listRoadmaps()
      .then((list) => { setRoadmaps(list); setOfflineOnly(false); })
      .catch(() => {
        const saved = offline.list();
        if (saved.length === 0) {
          setRoadmapsError(true);
          return;
        }
        setRoadmaps(saved.map(({ roadmap: r }) => ({
          id: r.id, topic: r.topic, createdAt: r.createdAt,
          total: r.modules.length,
          done: r.modules.filter((m) => m.done).length,
          next: r.modules.find((m) => !m.done)?.title ?? null,
          nextIndex: r.modules.findIndex((m) => !m.done),
        })));
        setOfflineOnly(true);
      });
  };
  const loadActivity = () => {
    setActivityError(false);
    api.activity().then(setActivity).catch(() => setActivityError(true));
  };
  // the review is an extra here: without an answer its card just stays away
  const loadReview = () => { api.review().then(setReview).catch(() => setReview(null)); };
  useEffect(() => { loadRoadmaps(); loadActivity(); loadReview(); }, []);

  // the topic check panel holds the keyboard until it is answered, then the box has it back
  const closeGate = () => {
    setGate(null);
    topicBox.current?.focus();
  };
  useEffect(() => {
    if (!gate) return;
    focusables(gatePanel.current)[0]?.focus();
    return holdFocus(gatePanel.current, closeGate);
  }, [gate]);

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
      if (err instanceof ApiError && err.suggestions) {
        setGate({ message: err.message, suggestions: err.suggestions });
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

  const remove = async () => {
    if (!asking || deleting) return;
    const { id } = asking;
    setDeleting(true);
    setDeleteError("");
    try {
      await api.deleteRoadmap(id);
      // the offline copy goes with it, so a deleted roadmap never reappears
      offline.remove(id);
      setRoadmaps((rs) => (rs ? rs.filter((r) => r.id !== id) : rs));
      loadReview();
      roadmapsChanged();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "The roadmap could not be deleted");
    } finally {
      setDeleting(false);
      setAsking(null);
    }
  };

  // the roadmap studied or created last leads, finished ones go to the end
  const touched = (r: RoadmapSummary) => Math.max(r.lastDone ?? 0, r.createdAt);
  const listed = roadmaps && [...roadmaps].sort((a, b) =>
    Number(a.done === a.total) - Number(b.done === b.total) || touched(b) - touched(a));
  const resume = listed?.find((r) => r.done < r.total) ?? null;
  // a new learner has one thing to do here, so the page is that one thing
  const isNew = roadmaps?.length === 0 && !roadmapsError;
  const reviewReady = !isNew && !!review && review.due > 0;
  const resumeTarget = resume ? `/roadmap/${resume.id}/m/${resume.nextIndex ?? resume.done}` : "/";
  const resumePct = resume && resume.total ? Math.round((resume.done / resume.total) * 100) : 0;

  // the activity grid, five weeks ending this week
  const todayKey = dayKey(new Date());
  const weeks = activity ? activityWeeks(todayKey) : [];
  // the same grid in words, for someone who cannot see the squares
  const activeDays = weeks.flatMap((w) => w.days)
    .map((day) => ({ key: day.key, count: activity?.days?.[day.key] ?? 0 }))
    .filter((day) => day.count > 0);

  return (
    <div className="page dash">
      <h1 className="headline-small">Hello{user ? `, ${user.username}` : ""}</h1>

      {offlineOnly && (
        <p className="offline-banner" role="status">
          You are offline, showing the roadmaps saved on this device. Creating new ones needs a connection.
        </p>
      )}

      <div className={`dash-grid ${isNew ? "is-new" : ""} ${reviewReady ? "has-review" : ""}`}>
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

        {reviewReady && (
          <section className="review-card" aria-labelledby="review-title">
            <span className="review-card-icon" aria-hidden="true"><IconReview size={20} /></span>
            <div className="review-card-text">
              <h2 className="title-medium" id="review-title">Daily review</h2>
              <p>
                {review.due} question{review.due === 1 ? " is" : "s are"} ready from {review.modules} module{review.modules === 1 ? "" : "s"} you finished.
              </p>
            </div>
            <Link to="/review" className="btn-outlined">Start the review</Link>
          </section>
        )}

        {!isNew && <section className="dash-main" aria-labelledby="dash-roadmaps-title">
          <h2 className="dash-section-title" id="dash-roadmaps-title">Your roadmaps</h2>
          {deleteError && <p className="error-text" role="alert">{deleteError}</p>}
          {roadmapsError ? (
            <LoadError message="Your roadmaps could not load right now. Check your connection and try again in a moment." onRetry={loadRoadmaps} />
          ) : listed === null ? (
            <p className="hint loading">Loading...</p>
          ) : (
            <div className="roadmaps-grid">
              {listed.map((r) => {
                const pct = r.total ? Math.round((r.done / r.total) * 100) : 0;
                return (
                  <article className={`roadmap-card ${hueOf(r.id)}`} key={r.id}>
                    {/* the whole card is the link; the delete button stays on top of it */}
                    <Link to={`/roadmap/${r.id}`} className="roadmap-card-link" aria-label={`Open ${r.topic}`} />
                    <div className="roadmap-card-banner">
                      <h3 className="roadmap-card-title">{r.topic}</h3>
                      <span className="roadmap-card-chip num">{r.done}/{r.total}</span>
                    </div>
                    <div className="roadmap-card-body">
                      <p className="roadmap-card-label">{r.next ? "Next module" : "Finished"}</p>
                      <p className="roadmap-next title-medium">{r.next ?? "All modules done"}</p>
                      <div className="progress-bar" role="progressbar" aria-label={`${r.done} of ${r.total} modules done`}
                           aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.done}>
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="roadmap-card-foot">
                        <span className="small">Created {dayFirst(r.createdAt)}</span>
                        <button type="button" className="icon-btn roadmap-card-delete" onClick={() => setAsking(r)}
                                title="Delete roadmap" aria-label={`Delete ${r.topic}`}>
                          <IconTrash size={18} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>}

        {asking && (
          <ConfirmDialog title="Delete roadmap" message={`Delete the roadmap "${asking.topic}"? This cannot be undone.`}
                         busy={deleting} onConfirm={remove} onCancel={() => setAsking(null)} />
        )}

        <section className="create-card">
          <h2 className="create-title title-medium">{isNew ? "What do you want to learn?" : "New roadmap"}</h2>
          {isNew && (
            <p className="create-intro">
              Type any topic. You get a path of 5 to 12 short modules, and each one has videos, a guide to read and a few questions.
            </p>
          )}
          <form className="new-roadmap-form" onSubmit={create}>
            <input
              ref={topicBox}
              className="text-field"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={isNew ? "For example, databases" : "What do you want to learn?"}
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
              </span>
            </div>
          )}
          {error && <p className="error-text" role="alert">{error}</p>}

          {gate && (
            <div className="gate-panel" role="alertdialog" aria-label="topic check" ref={gatePanel}>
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
              <button type="button" className="btn-ghost gate-cancel" onClick={closeGate}>
                Cancel
              </button>
            </div>
          )}
        </section>

        {!isNew && <section className="activity-card" aria-label="Activity">
          <div className="activity-head">
            <h2 className="title-medium">Activity</h2>
            {activity && (
              <p className="activity-week">
                {activity.week > 0
                  ? `${doneCount(activity.week)} this week`
                  : "None done this week"}
              </p>
            )}
          </div>
          {activityError ? (
            <LoadError message="Activity could not load right now." onRetry={loadActivity} />
          ) : activity ? (
            <>
            <div className="activity-grid" role="img" aria-label="Modules finished per day, last five weeks">
              <span className="activity-corner" />
              {WEEKDAYS.map((initial, d) => (
                <span key={d} className="activity-weekday" aria-hidden="true">{initial}</span>
              ))}
              {weeks.map((w, wi) => (
                <Fragment key={wi}>
                  <span className="activity-month" aria-hidden="true">
                    {wi === 0 || w.month !== weeks[wi - 1].month ? w.month : ""}
                  </span>
                  {w.days.map((day) => {
                    const count = activity.days?.[day.key] ?? 0;
                    return (
                      <span key={day.key}
                            title={`${shortDay(day.key)}, ${doneCount(count)}`}
                            className={`activity-day lvl${Math.min(count, 3)} ${day.key === todayKey ? "today" : ""} ${day.future ? "future" : ""}`} />
                    );
                  })}
                </Fragment>
              ))}
            </div>
            <div className="activity-legend" aria-hidden="true">
              <span>Less</span>
              <span className="activity-day" />
              <span className="activity-day lvl1" />
              <span className="activity-day lvl2" />
              <span className="activity-day lvl3" />
              <span>More</span>
            </div>
            <ul className="sr-only activity-days-text">
              {activeDays.length > 0
                ? activeDays.map((day) => <li key={day.key}>{shortDay(day.key)}, {doneCount(day.count)}</li>)
                : <li>No modules finished in these five weeks</li>}
            </ul>
            </>
          ) : null}
        </section>}
      </div>
    </div>
  );
};

export default Dashboard;
