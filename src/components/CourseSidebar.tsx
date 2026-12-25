// src/components/CourseSidebar.tsx
// inside a roadmap the side column becomes the course outline: the topic,
// then one row per module in its own hue, with the open module's videos
// and its check listed under it, each with a type icon.

import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Roadmap } from "../services/api";
import { offline } from "../services/offline";
import { IconBack, IconCheck, IconChevron, IconMap, IconPlay, IconQuiz, IconSettings } from "./icons";

const CourseSidebar = ({ roadmapId, activeIndex }: { roadmapId: number; activeIndex: number | null }) => {
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  // "loading" until the first answer, then "ready" or "missing"
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [open, setOpen] = useState(false); // mobile: outline expanded?

  // refetch when the module changes, and whenever the page generates
  // a guide, videos or a check for the open module. offline, the copy kept
  // on this device stands in, so the tree never hangs on "Loading..."
  useEffect(() => {
    let cancelled = false;
    setState("loading");
    const show = (r: Roadmap | null) => {
      if (cancelled) return;
      setRoadmap(r);
      setState(r ? "ready" : "missing");
    };
    const reload = () =>
      api.getRoadmap(roadmapId)
        .then((r) => show(r))
        .catch(() => show(offline.get(roadmapId)?.roadmap ?? null));
    reload();
    window.addEventListener("fokus:roadmap-updated", reload);
    return () => {
      cancelled = true;
      window.removeEventListener("fokus:roadmap-updated", reload);
    };
  }, [roadmapId, activeIndex]);

  const total = roadmap?.modules.length ?? 0;
  const done = roadmap ? roadmap.modules.filter((m) => m.done).length : 0;

  return (
    // the roadmap page is itself the list of modules, so a phone shows the bar only inside one
    <aside className={`sidebar course-side ${activeIndex === null ? "at-roadmap" : ""}`}>
      <div className="sidebar-inner">
        <div className="course-head">
          <Link to="/" className="side-link"><span className="side-ico"><IconMap size={20} /></span><span>My roadmaps</span></Link>
        </div>

        {/* phones only: the way back, where you are, and the outline behind the arrow */}
        <div className="course-bar">
          <Link to={`/roadmap/${roadmapId}`} className="icon-btn" aria-label="Back to the roadmap"><IconBack size={20} /></Link>
          <button type="button" className="course-toggle" aria-expanded={open} aria-controls="course-modules"
                  onClick={() => setOpen(!open)}>
            <span className="course-toggle-topic">{roadmap?.topic ?? (state === "missing" ? "Course unavailable" : "Course")}</span>
            {roadmap && activeIndex !== null && (
              <span className="course-toggle-count num">Module {activeIndex + 1} of {total}</span>
            )}
            <span className="course-toggle-caret" aria-hidden="true"><IconChevron size={20} /></span>
          </button>
        </div>

        {state === "missing" ? (
          <p className="side-empty course-missing">This roadmap is not on this device. Reconnect to open it.</p>
        ) : (
        <div className="course-tree">
          {/* the outline head: the topic, then how many of its modules are done */}
          <div className="course-outline">
            <p className="course-outline-title">{roadmap?.topic ?? "Loading..."}</p>
            <span className="small course-outline-meta">{done}/{total} modules</span>
          </div>

          <nav className={`course-modules ${open ? "open" : ""}`} id="course-modules" aria-label="Course contents">
            {roadmap?.modules.map((m, i) => (
              <Fragment key={i}>
                <Link
                  to={`/roadmap/${roadmapId}/m/${i}`}
                  aria-current={i === activeIndex ? "page" : undefined}
                  className={`course-sub ${m.done ? "done" : ""} ${i === activeIndex ? "current" : ""}`}
                  onClick={() => setOpen(false)}
                >
                  <span className={`course-dot cell-${(i % 8) + 1}`} aria-hidden="true" />
                  <span className="course-sub-title">{m.title}</span>
                  {m.done ? <span className="course-sub-check"><IconCheck size={14} /></span> : null}
                </Link>

                {/* videos and the check of the module you are in */}
                {i === activeIndex && (
                  <>
                    {(m.resources?.videos ?? []).slice(0, 2).map((v) => (
                      <a
                        key={v.id}
                        className="course-item"
                        href={`https://www.youtube.com/watch?v=${v.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`${v.title} by ${v.channel}`}
                      >
                        <span className="course-ico video"><IconPlay size={9} /></span>
                        <span className="course-item-title">{v.title}</span>
                      </a>
                    ))}
                    {m.quiz && (
                      <Link
                        className="course-item"
                        to={`/roadmap/${roadmapId}/m/${i}#check`}
                        onClick={() => setOpen(false)}
                      >
                        <span className="course-ico quiz"><IconQuiz size={10} /></span>
                        <span className="course-item-title">Check</span>
                      </Link>
                    )}
                  </>
                )}
              </Fragment>
            ))}
          </nav>
        </div>
        )}

        <div className="course-footer">
          <Link to="/settings" className="side-link"><span className="side-ico"><IconSettings size={20} /></span><span>Settings</span></Link>
        </div>
      </div>
    </aside>
  );
};

export default CourseSidebar;
