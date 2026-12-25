// src/pages/Dashboard.tsx
// home: the greeting, the roadmap to continue, the class-style cards for the
// rest, the topic box and the activity grid

import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, useAuth, type Activity, type Review } from "../services/api";
import CreateRoadmap from "../components/CreateRoadmap";
import { LoadError } from "../components/LoadError";
import TopicIcon from "../components/TopicIcon";
import { fitOf, hueOf, lookOf } from "../services/look";
import RoadmapList from "../components/RoadmapList";
import { dayKey, shortDay } from "../services/format";
import { OPENED } from "../services/opened";
import { usePageTitle } from "../services/pageTitle";
import { useRoadmaps } from "../services/roadmaps";
import { usePhone } from "../services/screen";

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
  const phone = usePhone();
  usePageTitle(phone ? "Home" : "My roadmaps");
  const { user } = useAuth();
  const { roadmaps, failed, offlineOnly, load, forget } = useRoadmaps();

  const [activity, setActivity] = useState<Activity | null>(null);
  const [activityError, setActivityError] = useState(false);
  const [allWeeks, setAllWeeks] = useState(false); // a phone shows this week until asked for more
  const [review, setReview] = useState<Review | null>(null);
  // the cards arrive together, so none of them pushes the page down under a thumb.
  // a slow review holds the others up for a second and a half at most
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setAsked(true), 1500);
    return () => clearTimeout(id);
  }, []);

  const loadActivity = () => {
    setActivityError(false);
    api.activity().then(setActivity).catch(() => setActivityError(true));
  };
  // the review is an extra here: without an answer its card just stays away
  const loadReview = () => api.review().then(setReview).catch(() => setReview(null)).then(() => setAsked(true));
  useEffect(() => { loadActivity(); loadReview(); }, []);

  const ready = asked && (roadmaps !== null || failed);
  const resume = roadmaps?.find((r) => r.done < r.total) ?? null;
  // a new learner has one thing to do here, so the page is that one thing
  const isNew = roadmaps?.length === 0 && !failed;
  const reviewReady = !isNew && !!review && review.due > 0;
  const resumeTarget = resume ? `/roadmap/${resume.id}/m/${resume.nextIndex ?? resume.done}` : "/";
  const resumePct = resume && resume.total ? Math.round((resume.done / resume.total) * 100) : 0;
  // the roadmap to continue is already on top of a phone, and the rest have their own tab
  const listed = phone ? roadmaps?.filter((r) => r !== resume).slice(0, 3) : roadmaps;
  const showList = !isNew && !(phone && listed?.length === 0);

  // the activity grid, five weeks ending this week
  const todayKey = dayKey(new Date());
  const weeks = activity ? activityWeeks(todayKey).slice(phone && !allWeeks ? -1 : 0) : [];
  // the same grid in words, for someone who cannot see the squares
  const activeDays = weeks.flatMap((w) => w.days)
    .map((day) => ({ key: day.key, count: activity?.days?.[day.key] ?? 0 }))
    .filter((day) => day.count > 0);

  return (
    <div className="page dash">
      <div className="page-bar">
        <h1 className="headline-small">Hello{user ? `, ${user.username}` : ""}</h1>
        {phone && user && (
          <Link to="/settings" className="avatar" aria-label="Settings">{user.username.slice(0, 2).toUpperCase()}</Link>
        )}
      </div>

      {offlineOnly && (
        <p className="offline-banner" role="status">
          You are offline, showing the roadmaps saved on this device. Creating new ones needs a connection.
        </p>
      )}

      {!ready ? <p className="hint loading">Loading...</p> : <div className={`dash-grid ${isNew ? "is-new" : ""} ${reviewReady ? "has-review" : ""}`}>
        {resume && (
          <section className={`continue-card topic-banner ${hueOf(resume)}`} style={fitOf(resume.topic)} aria-label="Continue learning">
            <div className="continue-info">
              <p className="continue-label">Continue learning</p>
              <h2 className="continue-topic banner-title">{resume.topic}</h2>
              <p className="continue-next"><span className="continue-next-label">Up next</span>{resume.next}</p>
            </div>
            <TopicIcon icon={lookOf(resume).icon} size={160} />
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
            <TopicIcon icon="alarm-clock" size={48} />
            <div className="review-card-text">
              <h2 className="title-medium" id="review-title">Daily review</h2>
              <p>
                {review.due} question{review.due === 1 ? "" : "s"}{phone ? " ready" : review.due === 1 ? " is ready" : " are ready"} from {review.modules} module{review.modules === 1 ? "" : "s"}{!phone && " you finished."}
              </p>
            </div>
            <Link to="/review?start" state={OPENED} className="btn-outlined"><span>Start<span className="wide-only"> the review</span></span></Link>
          </section>
        )}

        {showList && <section className="dash-main" aria-labelledby="dash-roadmaps-title">
          <div className="dash-section-head">
            <h2 className="dash-section-title" id="dash-roadmaps-title">{phone && resume ? "Other roadmaps" : "Your roadmaps"}</h2>
            {phone && roadmaps && <Link to="/roadmaps">See all</Link>}
          </div>
          {failed ? (
            <LoadError message="Your roadmaps could not load right now. Check your connection and try again in a moment." onRetry={load} />
          ) : !listed ? (
            <p className="hint loading">Loading...</p>
          ) : (
            <RoadmapList roadmaps={listed} onDeleted={(id) => { forget(id); loadReview(); }} />
          )}
        </section>}

        {(isNew || !phone) && <section className="create-card">
          <h2 className="create-title title-medium">{isNew ? "What do you want to learn?" : "New roadmap"}</h2>
          {isNew && (
            <p className="create-intro">
              Type any topic. You get a path of 5 to 12 short modules, and each one has videos, a guide to read and a few questions.
            </p>
          )}
          <CreateRoadmap placeholder={isNew ? "For example, databases" : "What do you want to learn?"} />
        </section>}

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
            <div className={`activity-grid ${weeks.length === 1 ? "one-week" : ""}`} role="img" aria-label={`Modules finished per day, ${weeks.length === 1 ? "this week" : "last five weeks"}`}>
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
                : <li>No modules finished {weeks.length === 1 ? "this week" : "in these five weeks"}</li>}
            </ul>
            {phone && (
              <button type="button" className="btn-ghost activity-more" onClick={() => setAllWeeks(!allWeeks)}>
                {allWeeks ? "Show this week" : "Show five weeks"}
              </button>
            )}
            </>
          ) : null}
        </section>}
      </div>}
    </div>
  );
};

export default Dashboard;
