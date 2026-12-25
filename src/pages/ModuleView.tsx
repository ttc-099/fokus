// src/pages/ModuleView.tsx
// one module as a guided player: watch the video, read the guide,
// pass the short check, then continue to the next module.

import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api, ApiError, type Roadmap, type SourceLink } from "../services/api";
import { offline } from "../services/offline";
import { usePageTitle } from "../services/pageTitle";
import { LoadError, PageLoadError } from "../components/LoadError";
import {
  IconBack, IconBook, IconCheck, IconExternal, IconNext, IconPlay, IconQuiz, IconAlert,
} from "../components/icons";

// the three-step flow. the chips above the sections, the anchor each one
// scrolls to and the number on each section heading all come from this list
const STEPS = [
  { label: "Watch", icon: <IconPlay size={16} /> },
  { label: "Read", icon: <IconBook size={16} /> },
  { label: "Check", icon: <IconQuiz size={16} /> },
] as const;
const stepNumber = (label: string) => STEPS.findIndex((s) => s.label === label) + 1;

// guides render as free-form prose: paragraphs only, no headings or lists
const ProseGuide = ({ text }: { text: string }) => (
  <div className="guide-body">
    {text.split(/\n+/).map((line, i) => {
      const t = line.trim();
      // "Sources:" lines are rendered separately from structured data
      if (!t || /^sources?:/i.test(t)) return null;
      return <p key={i}>{t}</p>;
    })}
  </div>
);

const ModuleView = () => {
  const { id, index: indexParam } = useParams();
  const index = Number(indexParam);
  const navigate = useNavigate();
  const { hash } = useLocation();

  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [detailPending, setDetailPending] = useState(false);
  const [resPending, setResPending] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [resError, setResError] = useState("");
  const [actionError, setActionError] = useState("");

  const openTitle = roadmap?.modules[index]?.title;
  usePageTitle(openTitle && `Module ${index + 1}, ${openTitle}`);

  // the check state for this module
  const [answers, setAnswers] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState("");

  // nudge the course sidebar when guides, videos or quiz state change
  const refreshSidebar = () => window.dispatchEvent(new Event("fokus:roadmap-updated"));

  const load = (reset: boolean) => {
    const rid = Number(id);
    if (reset) setRoadmap(null);
    setMissing(false);
    setLoadFailed(false);
    setActionError("");
    api.getRoadmap(rid)
      .then((r) => { setRoadmap(r); setOfflineMode(false); })
      .catch((err) => {
        const saved = offline.get(rid);
        if (saved) {
          setRoadmap(saved.roadmap);
          setOfflineMode(true);
        } else if (err instanceof ApiError && err.status === 404) {
          setMissing(true);
        } else {
          setLoadFailed(true);
        }
      });
  };

  // fetch the page data, then lazily fill in guide + resources.
  // a new roadmap starts blank; the next module in the same roadmap keeps the page
  // runs on a route change only. adding roadmap?.id would reload the page the moment the roadmap arrives
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(Number(id) !== roadmap?.id); }, [id, indexParam]);

  // every module opens with a clean check
  useEffect(() => { setAnswers([]); setSubmitted(false); setQuizError(""); setDetailError(""); setResError(""); }, [indexParam]);

  // the guide and the videos load side by side, so an answer can predate the other one's.
  // whatever is already on the page for a module stays when the newer copy lacks it
  const show = (next: Roadmap) => setRoadmap((now) => now?.id !== next.id ? next : {
    ...next,
    modules: next.modules.map((x, i) => ({
      ...x,
      detail: x.detail ?? now.modules[i]?.detail,
      resources: x.resources ?? now.modules[i]?.resources,
    })),
  });

  const fetchDetail = async (r: Roadmap, i: number, alive: () => boolean = () => true) => {
    setDetailPending(true);
    setDetailError("");
    try {
      const next = await api.moduleDetail(r.id, i);
      if (!alive()) return;
      show(next);
      refreshSidebar();
    } catch (err) {
      if (alive()) setDetailError(err instanceof Error ? err.message : "The guide could not load right now.");
    } finally {
      if (alive()) setDetailPending(false);
    }
  };

  const fetchResources = async (r: Roadmap, i: number, alive: () => boolean = () => true) => {
    setResPending(true);
    setResError("");
    try {
      const next = await api.moduleResources(r.id, i);
      if (!alive()) return;
      show(next);
      refreshSidebar();
    } catch (err) {
      if (alive()) setResError(err instanceof Error ? err.message : "Videos could not load right now.");
    } finally {
      if (alive()) setResPending(false);
    }
  };

  useEffect(() => {
    if (!roadmap || offlineMode || !Number.isInteger(index) || index < 0 || index >= roadmap.modules.length) return;
    const m = roadmap.modules[index];
    let cancelled = false;
    const alive = () => !cancelled;
    // modules from the bullet/section era lack the prose format (v2), and a few were
    // stored empty: regenerate those; original free-form texts stay untouched
    const hasProse = (!!m.detail?.v && !!m.detail.content) || !!m.fullContent;
    if (!hasProse) fetchDetail(roadmap, index, alive);
    // a search that found nothing is worth another try on the next visit
    if (!m.resources?.videos.length) fetchResources(roadmap, index, alive);
    return () => { cancelled = true; };
  }, [roadmap?.id, indexParam]); // eslint-disable-line

  // a step chip (#watch, #read, #check) scrolls to its section, once the guide
  // and videos above it have settled
  useEffect(() => {
    if (!hash || !roadmap || detailPending || resPending) return;
    const el = document.getElementById(hash.slice(1));
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }, [hash, indexParam, roadmap?.id, detailPending, resPending]); // eslint-disable-line

  if (missing) {
    return (
      <div className="page">
        <h1 className="page-title">Not found</h1>
        <p className="hint">This module does not exist, or the roadmap is not yours.</p>
        <Link to="/" className="btn-secondary">Back to my roadmaps</Link>
      </div>
    );
  }

  if (loadFailed) return <PageLoadError what="This module" onRetry={() => load(false)} />;

  if (!roadmap) {
    return <div className="page"><p className="loading">Loading...</p></div>;
  }

  // a bad index (not a number, or past the end) is a missing page, not an endless load
  if (!Number.isInteger(index) || index < 0 || index >= roadmap.modules.length) {
    return (
      <div className="page">
        <h1 className="page-title">Not found</h1>
        <p className="hint">{Number.isInteger(index) ? `Module ${index + 1}` : "That module"} is not part of this roadmap.</p>
        <Link to={`/roadmap/${roadmap.id}`} className="btn-secondary">Back to {roadmap.topic}</Link>
      </div>
    );
  }

  const m = roadmap.modules[index];
  const total = roadmap.modules.length;
  const doneCount = roadmap.modules.filter((x) => x.done).length;
  const isLast = index === total - 1;

  const toggle = async () => {
    // optimistic flip, server call, refetch on failure
    setRoadmap({
      ...roadmap,
      modules: roadmap.modules.map((x, i) => (i === index ? { ...x, done: !x.done } : x)),
    });
    try {
      setRoadmap(await api.toggleModule(roadmap.id, index));
      refreshSidebar();
    } catch {
      load(false);
    }
  };

  // one tap: mark done if needed, then move to the next module
  const completeAndContinue = async () => {
    if (!m.done) {
      try { setRoadmap(await api.toggleModule(roadmap.id, index)); refreshSidebar(); }
      catch (err) {
        setActionError(err instanceof Error ? err.message : "The module could not be marked done.");
        return;
      }
    }
    if (!isLast) {
      navigate(`/roadmap/${roadmap.id}/m/${index + 1}`);
    } else {
      navigate(`/roadmap/${roadmap.id}`);
    }
  };

  const startQuiz = async () => {
    setQuizError("");
    setQuizLoading(true);
    try {
      const r = await api.moduleQuiz(roadmap.id, index);
      setRoadmap(r);
      refreshSidebar();
      setAnswers([]);
      setSubmitted(false);
    } catch {
      setQuizError("The check could not load right now. You can still continue.");
    } finally {
      setQuizLoading(false);
    }
  };

  const quiz = m.quiz;
  // a quiz with fewer questions than its pass mark cannot be passed, so it does not
  // count as one and Start the check asks for a new one
  const hasQuiz = !!quiz && quiz.questions.length >= Math.max(1, quiz.pass ?? 2);
  const score = hasQuiz ? quiz.questions.reduce((s, q, i) => s + (answers[i] === q.answer ? 1 : 0), 0) : 0;
  // the number of questions is set per module, so the pass mark travels with the quiz
  const passMark = hasQuiz ? (quiz.pass ?? Math.max(2, Math.ceil(quiz.questions.length * 2 / 3))) : 0;
  const quizPassed = hasQuiz && submitted && score >= passMark;
  const allAnswered = hasQuiz && quiz.questions.every((_, i) => answers[i] !== undefined);
  // the check gates continuing. offline it cannot be generated, and a check that
  // could not be generated must never trap the learner, so neither gates
  const checkRequired = hasQuiz || !offlineMode;
  const canContinue = m.done || !checkRequired || quizPassed || !!quizError;
  // progress is kept on the server, so offline a module cannot be marked done
  const cannotSave = offlineMode && !m.done;

  const sources: SourceLink[] = m.detail?.sources ?? [];
  const hasVideos = (m.resources?.videos?.length ?? 0) > 0;
  const video0 = m.resources?.videos?.[0];

  const sectionLink = (label: string) => `/roadmap/${roadmap.id}/m/${index}#${label.toLowerCase()}`;

  return (
    <div className={`module-page cell-${(index % 8) + 1}`}>
      <div className="module-topbar">
        <Link to={`/roadmap/${roadmap.id}`} className="btn-ghost module-back"><IconBack size={17} /><span className="module-back-topic">{roadmap.topic}</span></Link>
        <span className="module-count">Module {index + 1} of {total}, {doneCount} done</span>
      </div>

      {offlineMode && (
        <p className="offline-banner" role="status">
          Offline copy. Guides already saved read fine. Videos, checks and new guides need a connection.
        </p>
      )}

      <header className={`module-hero ${m.done ? "is-done" : ""}`}>
        <span className="module-hero-step">{m.done ? <IconCheck size={18} /> : index + 1}</span>
        <h1>{m.title}</h1>
        <p>{m.content}</p>
      </header>

      <nav className="module-steps" aria-label="The three steps of this module">
        {STEPS.map((step) => (
          <Link to={sectionLink(step.label)} key={step.label} className="step-chip">
            {step.icon}{step.label}
          </Link>
        ))}
      </nav>

      <section className="section-card" id="watch" aria-label="Watch">
        <h2><span className="step-badge">{stepNumber("Watch")}</span> Watch</h2>
        {resPending && !hasVideos && <p className="content-loading" role="status"><span className="spinner" aria-hidden="true" /> Finding videos...</p>}
        {resError && !hasVideos && (
          <LoadError message={resError} onRetry={() => fetchResources(roadmap, index)} />
        )}
        {m.resources ? (
          hasVideos && video0 ? (
            <>
              {/* an offline embed is a dead black box; link out instead and keep the page honest */}
              {!offlineMode && (
                <div className="video-embed video-embed-page">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${video0.id}`}
                    title={video0.title}
                    loading="lazy"
                    allowFullScreen
                  />
                </div>
              )}
              <p className="video-title-line">{video0.title}</p>
              <a className="video-now" href={`https://www.youtube.com/watch?v=${video0.id}`}
                 target="_blank" rel="noopener noreferrer">
                {offlineMode ? <><IconPlay size={16} /> Play on YouTube</> : <>Watch on YouTube <IconExternal size={16} /></>}
              </a>
              {m.resources.videos.length > 1 && (
                <div className="video-list">
                  {m.resources.videos.slice(1).map((v) => (
                    <a key={v.id} className="video-row" href={`https://www.youtube.com/watch?v=${v.id}`}
                       target="_blank" rel="noopener noreferrer">
                      <span className="video-row-title"><IconPlay size={14} /> {v.title}</span>
                      <span className="video-row-channel">{v.channel}</span>
                      <span className="video-row-open" aria-hidden="true"><IconExternal size={16} /></span>
                    </a>
                  ))}
                </div>
              )}
            </>
          ) : !resPending && !resError ? <p className="content-loading">No videos found for this module.</p> : null
        ) : !resPending && !resError ? <p className="content-loading">Videos load the first time you open a module</p> : null}
      </section>

      <section className="section-card" id="read" aria-label="Read">
        <h2><span className="step-badge">{stepNumber("Read")}</span> Read</h2>
        {detailPending && <p className="content-loading" role="status"><span className="spinner" aria-hidden="true" /> Writing your study guide...</p>}
        {detailError && (
          <LoadError message={detailError} onRetry={() => fetchDetail(roadmap, index)} />
        )}
        {m.detail && (m.detail.v ?? 0) >= 2 && m.detail.content ? (
          <>
            <ProseGuide text={m.detail.content} />
            {m.detail.worked && m.detail.worked.steps.length > 1 && (
              <div className="worked">
                <h3 className="worked-label">Worked example</h3>
                <p className="worked-setup">{m.detail.worked.setup}</p>
                <ol className="worked-steps">
                  {m.detail.worked.steps.map((st, si) => (
                    <li key={si}><span className="worked-num">{si + 1}</span><span>{st}</span></li>
                  ))}
                </ol>
                {m.detail.worked.result && (
                  <p className="worked-result">{m.detail.worked.result}</p>
                )}
                {m.detail.worked.watchout && (
                  <p className="worked-watchout"><IconAlert size={15} /> {m.detail.worked.watchout}</p>
                )}
              </div>
            )}
            {sources.length > 0 && (
              <>
                <h3>Sources</h3>
                <div className="sources-list">
                  {sources.map((s) => (
                    <a key={s.url} className="source-chip" href={s.url} target="_blank" rel="noopener noreferrer">
                      <span className="source-chip-title">{s.title}</span> <IconExternal size={16} />
                    </a>
                  ))}
                </div>
              </>
            )}
          </>
        ) : m.fullContent ? (
          <ProseGuide text={m.fullContent} />
        ) : !detailPending && !detailError ? (
          <p className="content-loading">No guide has been written for this module yet.</p>
        ) : null}
        {m.resources && m.resources.links.length > 0 && (
          <>
            <h3>Courses to go deeper</h3>
            <div className="link-list link-list-page">
              {m.resources.links.map((l) => (
                <a key={l.url} className="course-row" href={l.url} target="_blank" rel="noopener noreferrer" title={l.name}>
                  <span className="course-platform">{l.platform}</span>
                  <span className="course-name">{l.name}</span>
                  <IconExternal size={16} />
                </a>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="section-card" id="check" aria-label="Check">
        <h2><span className="step-badge">{stepNumber("Check")}</span> Check</h2>
        {!hasQuiz && !quizLoading && offlineMode && (
          <p className="quiz-intro">This check has not been generated yet, which needs a connection.</p>
        )}
        {!hasQuiz && !quizLoading && !offlineMode && (
          <div className="quiz-intro-card">
            <p className="quiz-intro">
              A short check on what this module covered, a few questions, some asking you to use
              the idea rather than recall it. Pass the check and the next module unlocks.
            </p>
            <div className="quiz-intro-actions">
              <button type="button" className="btn-primary" onClick={startQuiz}>Start the check</button>
              {quizError && <p className="quiz-error" role="alert"><IconAlert size={15} /> {quizError}</p>}
            </div>
          </div>
        )}

        {quizLoading && <p className="content-loading" role="status"><span className="spinner" aria-hidden="true" /> Writing your questions...</p>}

        {hasQuiz && (
          <div className="quiz-block">
            {quiz.questions.map((q, qi) => (
              <fieldset className="quiz-question" key={qi} disabled={submitted}>
                <legend className="quiz-q-text">{qi + 1}. {q.q}</legend>
                {q.kind && q.kind !== "recall" && (
                  <span className={`quiz-kind ${q.kind}`}>
                    {q.kind === "apply" ? "Applying it" : "Common mistake"}
                  </span>
                )}
                <div className="quiz-options">
                  {q.options.map((opt, oi) => {
                    const picked = answers[qi] === oi;
                    const correct = submitted && oi === q.answer;
                    const wrong = submitted && picked && oi !== q.answer;
                    return (
                      <label
                        key={oi}
                        className={`quiz-opt ${picked ? "picked" : ""} ${correct ? "correct" : ""} ${wrong ? "wrong" : ""}`}
                      >
                        <input
                          type="radio"
                          name={`check-q-${qi}`}
                          value={oi}
                          checked={picked}
                          onChange={() => {
                            const next = [...answers];
                            next[qi] = oi;
                            setAnswers(next);
                          }}
                        />
                        <span className="quiz-radio" aria-hidden="true" />
                        <span className="quiz-opt-text">{opt}</span>
                        <span className="quiz-opt-letter" aria-hidden="true">{"ABCD"[oi]}</span>
                      </label>
                    );
                  })}
                </div>
                {submitted && (
                  <p className={`quiz-why ${answers[qi] === q.answer ? "ok" : ""}`}>
                    {answers[qi] === q.answer ? "Correct. " : `Not quite, the answer is ${"ABCD"[q.answer]}. `}
                    {q.why}
                  </p>
                )}
              </fieldset>
            ))}

            {!submitted ? (
              <button type="button" className="btn-primary" disabled={!allAnswered} onClick={() => setSubmitted(true)}>
                Check my answers
              </button>
            ) : (
              <div className={`quiz-result ${quizPassed ? "pass" : ""}`} aria-live="polite">
                <p className={quizPassed ? "quiz-score ok" : "quiz-score"}>
                  {score} of {quiz.questions.length} correct.
                  {quizPassed
                    ? " The next module is unlocked below."
                    : ` ${passMark} needed to pass. Try once more.`}
                </p>
                {!quizPassed && (
                  <button type="button" className="btn-secondary" onClick={() => setSubmitted(false)}>
                    Try again
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <div className="module-actions">
        <button
          type="button"
          className="btn-primary"
          onClick={completeAndContinue}
          disabled={cannotSave || !canContinue}
        >
          <IconCheck size={17} />
          {m.done
            ? (isLast ? "Back to the roadmap" : "Continue to next module")
            : (isLast ? "Complete this module" : "Complete and continue")}
        </button>
        {actionError && <p className="error-text" role="alert">{actionError}</p>}
        {m.done && (
          <button type="button" className="btn-ghost small-undo" onClick={toggle}>Mark as not done</button>
        )}
        {cannotSave ? (
          <p className="complete-hint">Saving progress needs a connection.</p>
        ) : !canContinue ? (
          <p className="complete-hint">Pass the check above to unlock continuing.</p>
        ) : null}
      </div>

      <nav className="prevnext" aria-label="Neighbouring modules">
        {index > 0 ? (
          <Link to={`/roadmap/${roadmap.id}/m/${index - 1}`} className="prevnext-btn prevnext-prev">
            <IconBack size={16} />
            <span className="prevnext-text">
              <span className="prevnext-word">Previous</span>
              <span className="prevnext-label">{roadmap.modules[index - 1].title}</span>
            </span>
          </Link>
        ) : <span />}
        {!isLast ? (
          <Link to={`/roadmap/${roadmap.id}/m/${index + 1}`} className="prevnext-btn prevnext-next">
            <span className="prevnext-text">
              <span className="prevnext-word">Next</span>
              <span className="prevnext-label">{roadmap.modules[index + 1].title}</span>
            </span>
            <IconNext size={16} />
          </Link>
        ) : <span />}
      </nav>
    </div>
  );
};

export default ModuleView;
