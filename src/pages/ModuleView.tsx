// src/pages/ModuleView.tsx
// one module as a guided player: watch the video, read the guide, pass the short
// check. a pass marks the module done and offers the next one.

import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api, ApiError, type Roadmap, type SourceLink } from "../services/api";
import { hasGuide, offline } from "../services/offline";
import { checkPlaces } from "../services/checkPlace";
import { useOpened } from "../services/opened";
import { usePageTitle } from "../services/pageTitle";
import { LoadError, PageLoadError } from "../components/LoadError";
import { reveal } from "../services/scroll";
import Quiz from "../components/Quiz";
import TopicIcon from "../components/TopicIcon";
import { fitOf, hueOf, lookOf } from "../services/look";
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

// said before the guide, so nobody takes it for a textbook
const GuideNote = ({ sources }: { sources: boolean }) => (
  <p className="guide-note">
    {sources ? "Written by AI with facts from Wikipedia. It can be wrong, so check the sources below the guide."
      : "Written by AI. It can be wrong, so look up anything that matters."}
  </p>
);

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

// who made a video and how long it takes. a search result can lack either
const by = ({ channel, length }: { channel?: string; length?: string }) => [channel, length].filter(Boolean).join(", ");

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

  // the check of this module: opened, passed on this visit, and its own fetch
  const { isOpen: quizOpen, open: openQuiz, close: closeQuiz } = useOpened("check");
  const [justPassed, setJustPassed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [practice, setPractice] = useState(false); // the module was done before this check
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
        if (err instanceof ApiError && err.status === 404) offline.remove(rid);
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

  // the module on the screen, and nothing once the page is left
  const here = useRef<string | null>(null);
  useEffect(() => {
    here.current = `${id}/${index}`;
    return () => { here.current = null; };
  }, [id, index]);

  // every module opens with a clean check
  useEffect(() => { setJustPassed(false); setQuizLoading(false); setQuizError(""); setDetailError(""); setResError(""); }, [indexParam]);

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
    if (!hasGuide(m)) fetchDetail(roadmap, index, alive);
    // a search that found nothing is worth another try on the next visit
    if (!m.resources?.videos.length) fetchResources(roadmap, index, alive);
    return () => { cancelled = true; };
  }, [roadmap?.id, indexParam]); // eslint-disable-line

  // a step chip (#watch, #read, #check) scrolls to its section, once the guide
  // and videos above it have settled
  useEffect(() => {
    if (!hash || !roadmap || detailPending || resPending) return;
    reveal(document.getElementById(hash.slice(1)), "start");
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
      setRoadmap(await api.setDone(roadmap.id, index, !m.done));
      refreshSidebar();
    } catch (err) {
      load(false);
      setActionError(err instanceof Error ? err.message : "The change could not be saved.");
    }
  };

  // where the way forward leads: the next module, or the finished roadmap
  const onward = isLast ? `/roadmap/${roadmap.id}` : `/roadmap/${roadmap.id}/m/${index + 1}`;
  const onwardLabel = isLast ? "Back to the roadmap" : `Continue to module ${index + 2}`;

  const markDone = async () => {
    if (m.done || saving) return true;
    setSaving(true);
    setActionError("");
    try {
      setRoadmap(await api.setDone(roadmap.id, index, true));
      checkPlaces.clear(roadmap.id, index);
      refreshSidebar();
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "The module could not be marked as done.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  // a check written earlier is already on the page and opens without the server
  const startQuiz = async () => {
    setQuizError("");
    if (hasQuiz) {
      openQuiz();
      return;
    }
    setQuizLoading(true);
    // writing the questions takes a while, and whoever has moved on is not called back
    const asked = here.current;
    try {
      const next = await api.moduleQuiz(roadmap.id, index);
      refreshSidebar();
      if (here.current !== asked) return;
      setRoadmap(next);
      openQuiz();
    } catch (err) {
      if (here.current !== asked) return;
      setQuizError(err instanceof ApiError && err.status === 429 ? err.message
        : "The check could not load right now. Try again, or mark the module as done yourself.");
    } finally {
      if (here.current === asked) setQuizLoading(false);
    }
  };

  const quiz = m.quiz;
  // a quiz with fewer questions than its pass mark cannot be passed, so it does not
  // count as one and Start the check asks for a new one
  const hasQuiz = !!quiz && quiz.questions.length >= Math.max(1, quiz.pass ?? 2);
  // the number of questions is set per module, so the pass mark travels with the quiz
  const passMark = hasQuiz ? (quiz.pass ?? Math.max(2, Math.ceil(quiz.questions.length * 2 / 3))) : 0;
  // a check that was left waits where it was, also a pass that could not be saved yet
  const kept = hasQuiz ? checkPlaces.get(roadmap.id, index, quiz) : null;
  const passedBefore = !!kept?.finished && kept.right.length >= passMark;
  const place = passedBefore && m.done ? null : kept;
  const passedUnsaved = passedBefore && !m.done;
  const passCheck = () => {
    setJustPassed(true);
    setPractice(m.done);
    if (m.done) checkPlaces.clear(roadmap.id, index);
    else if (!cannotSave) markDone();
  };
  const startAgain = () => {
    checkPlaces.clear(roadmap.id, index);
    openQuiz();
  };
  const checkIntro = !place
    ? m.done
      ? "You have finished this module. You can take the check again for practice."
      : "A few questions on what this module covered. Pass them and the module is marked as done."
    : passedUnsaved
      ? "You passed this check, but the result is not saved yet."
      : place.finished
        ? `You have ${place.right.length} of ${quiz!.questions.length} right. Go on with the ones you missed.`
        : `You stopped at question ${place.spot.at + 1} of ${place.asked.length}${place.round > 1 ? " from the ones you missed" : ""}. Your answers are kept.`;

  // progress is kept on the server, so offline a module cannot be marked done
  const cannotSave = offlineMode && !m.done;

  const sources: SourceLink[] = m.detail?.sources ?? [];
  const hasVideos = (m.resources?.videos?.length ?? 0) > 0;
  const video0 = m.resources?.videos?.[0];

  const sectionLink = (label: string) => `/roadmap/${roadmap.id}/m/${index}#${label.toLowerCase()}`;

  return (
    <div className="module-page">
      <div className="module-topbar">
        <Link to={`/roadmap/${roadmap.id}`} className="btn-ghost module-back"><IconBack size={17} /><span className="module-back-topic">{roadmap.topic}</span></Link>
        <span className="module-count">Module {index + 1} of {total}, {doneCount} done</span>
      </div>

      {offlineMode && (
        <p className="offline-banner" role="status">
          Offline copy. Guides already saved read fine. Videos, checks and new guides need a connection.
        </p>
      )}

      <header className={`module-hero topic-banner ${hueOf(roadmap)} ${m.done ? "is-done" : ""}`} style={fitOf(m.title)}>
        <div className="banner-words">
          <span className="module-hero-step">{m.done ? <IconCheck size={18} /> : index + 1}</span>
          <h1 className="banner-title">{m.title}</h1>
        </div>
        <TopicIcon icon={lookOf(roadmap).icon} size={96} />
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
              <p className="video-by">{by(video0)}</p>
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
                      <span className="video-row-channel">{by(v)}</span>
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
            <GuideNote sources={sources.length > 0} />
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
          <>
            <GuideNote sources={false} />
            <ProseGuide text={m.fullContent} />
          </>
        ) : !detailPending && !detailError ? (
          <p className="content-loading">No guide has been written for this module yet.</p>
        ) : null}
      </section>

      <section className="section-card" id="check" aria-label="Check">
        <h2><span className="step-badge">{stepNumber("Check")}</span> Check</h2>
        {!hasQuiz && offlineMode ? (
          <p className="quiz-intro">This check has not been written yet, and writing it needs a connection.</p>
        ) : quizLoading ? (
          <p className="content-loading" role="status"><span className="spinner" aria-hidden="true" /> Writing your questions...</p>
        ) : hasQuiz && quizOpen ? (
          <Quiz key={index} quiz={quiz} passMark={passMark} onClose={closeQuiz}
                start={place} onMove={(next) => checkPlaces.save(roadmap.id, index, quiz, next)} onPass={passCheck}>
            {m.done ? (
              <>
                <p>
                  {doneCount === total ? "That was the last one. Every module in this roadmap is done." : "This module is done."}
                  {!practice && " Its questions come back tomorrow in your daily review."}
                </p>
                <Link to={onward} replace className="btn-primary">{onwardLabel}</Link>
              </>
            ) : cannotSave ? (
              <p>Saving progress needs a connection, so this module is not marked as done yet.</p>
            ) : saving ? (
              <p className="content-loading" role="status"><span className="spinner" aria-hidden="true" /> Saving your progress...</p>
            ) : (
              <>
                <p>Your result is not saved yet.</p>
                <button type="button" className="btn-primary" onClick={markDone}>Save my progress</button>
              </>
            )}
          </Quiz>
        ) : (
          <div className="quiz-intro-card">
            <p className="quiz-intro">{checkIntro}</p>
            <div className="quiz-intro-actions">
              <button type="button" className={m.done ? "btn-outlined" : "btn-primary"} onClick={startQuiz}>
                {passedUnsaved ? "See my result" : place ? "Continue the check" : m.done ? "Take the check again" : "Start the check"}
              </button>
              {place && !passedUnsaved && (
                <button type="button" className="btn-ghost" onClick={startAgain}>Start again</button>
              )}
              {quizError && <p className="quiz-error" role="alert"><IconAlert size={15} /> {quizError}</p>}
            </div>
          </div>
        )}
      </section>

      {/* a pass carries its own way forward, so this is for coming back to a finished module,
          and for a check that would not load: that must never trap the learner */}
      <div className="module-actions">
        {m.done && !(justPassed && quizOpen) && (
          <>
            <Link to={onward} className="btn-primary">{onwardLabel}</Link>
            <button type="button" className="btn-ghost small-undo" onClick={toggle}>Mark as not done</button>
          </>
        )}
        {!m.done && quizError && !cannotSave && (
          <button type="button" className="btn-outlined" disabled={saving}
                  onClick={async () => { if (await markDone()) navigate(onward); }}>
            <IconCheck size={17} /> Mark as done and continue
          </button>
        )}
        {cannotSave && !justPassed && <p className="complete-hint">Saving progress needs a connection.</p>}
        {actionError && <p className="error-text" role="alert">{actionError}</p>}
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
        {/* a finished module already has its button to the next one above */}
        {!isLast && !m.done ? (
          <Link to={`/roadmap/${roadmap.id}/m/${index + 1}`} className="prevnext-btn prevnext-next">
            <span className="prevnext-text">
              <span className="prevnext-word">Next</span>
              <span className="prevnext-label">{roadmap.modules[index + 1].title}</span>
            </span>
            <IconNext size={16} />
          </Link>
        ) : <span />}
      </nav>

      {m.resources && m.resources.links.length > 0 && (
        <section className="section-card module-courses" aria-labelledby="courses-title">
          <h2 id="courses-title">Courses to go deeper</h2>
          <div className="link-list">
            {m.resources.links.map((l) => (
              <a key={l.url} className="course-row" href={l.url} target="_blank" rel="noopener noreferrer" title={l.name}>
                <span className="course-platform">{l.platform}</span>
                <span className="course-name">{l.name}</span>
                <IconExternal size={16} />
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default ModuleView;
