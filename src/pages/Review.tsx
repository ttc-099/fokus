// src/pages/Review.tsx
// the daily review: questions from finished modules, a few days after they were learned.
// each answer is saved as it is given, so leaving in the middle loses nothing

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Review as ReviewData, type ReviewQuestion } from "../services/api";
import { roadmapsChanged } from "../services/events";
import { shortDay } from "../services/format";
import { useOpened } from "../services/opened";
import { usePageTitle } from "../services/pageTitle";
import { usePhone } from "../services/screen";
import { LoadError } from "../components/LoadError";
import TopicIcon from "../components/TopicIcon";
import Questions, { Result } from "../components/Questions";

const count = (n: number) => `${n} question${n === 1 ? "" : "s"}`;

interface Answer { question: ReviewQuestion; picked: number }

const Review = () => {
  usePageTitle("Daily review");
  const phone = usePhone();
  const { isOpen, open, close } = useOpened("start");
  // the tab of a phone says what is ready, and the questions open over it
  const asking = isOpen || !phone;
  const [review, setReview] = useState<ReviewData | null>(null);
  const [failed, setFailed] = useState(false);
  const [set, setSet] = useState(1); // a second helping starts the questions afresh
  const [right, setRight] = useState<number[] | null>(null); // null while questions are open
  // what is left once this set is saved, null until the server has said
  const [after, setAfter] = useState<ReviewData | null>(null);
  const [unsaved, setUnsaved] = useState<Answer[]>([]);
  const saving = useRef<Promise<Answer | null>[]>([]);

  const load = () => {
    setFailed(false);
    api.review().then(setReview).catch(() => setFailed(true));
  };
  // opened, and again after leaving the questions, once the last answers are in
  useEffect(() => {
    let left = false;
    Promise.all(saving.current).then(() => {
      if (left) return;
      setRight(null);
      setAfter(null);
      load();
    });
    return () => { left = true; };
  }, [asking]);

  // the answer itself when it could not be saved
  const save = (answer: Answer) =>
    api.answerReview(answer.question, answer.picked).then(() => {
      roadmapsChanged(); // the count in the menu
      return null;
    }, () => answer);

  // waits for the answers still on their way, then asks what is left for today
  const settle = async () => {
    const lost = (await Promise.all(saving.current)).filter((a) => a !== null);
    saving.current = [];
    setUnsaved(lost);
    setAfter(await api.review().catch(() => null));
    roadmapsChanged(); // once more, now that every answer is in
  };
  const saveAgain = () => {
    saving.current = unsaved.map(save);
    setUnsaved([]);
    settle();
  };

  const more = () => {
    setReview(after);
    setAfter(null);
    setRight(null);
    setSet(set + 1);
  };

  const questions = review?.questions ?? [];
  const missed = right ? questions.filter((_, i) => !right.includes(i)) : [];
  // one link for each module with a missed question
  const toRead = [...new Map(missed.map((q) => [`${q.roadmapId}/m/${q.index}`, q])).entries()];

  return (
    <div className="page review-page">
      <h1 className="page-title">Daily review</h1>
      {failed ? (
        <LoadError message="Your review could not load right now. Check your connection and try again in a moment." onRetry={load} />
      ) : !review ? (
        <p className="loading">Loading...</p>
      ) : questions.length === 0 ? (
        <section className="section-card review-empty">
          <h2>Nothing to review today</h2>
          <p>
            {review.nextDay
              ? `${count(review.nextCount)} will be ready on ${shortDay(review.nextDay)}.`
              : "When you finish a module, its questions come back here the next day, so that you remember them for longer."}
          </p>
          <Link to="/" className="btn-primary">Go to my roadmaps</Link>
        </section>
      ) : !asking ? (
        <section className="review-start">
          <TopicIcon icon="brain" size={112} />
          <h2>{count(review.due)} ready</h2>
          <p>
            They come from {review.modules} module{review.modules === 1 ? "" : "s"} you finished.
            {review.due > questions.length && ` You get ${questions.length} at a time.`}
          </p>
          <button type="button" className="btn-primary" onClick={open}>Start</button>
        </section>
      ) : (
        <section className="section-card" aria-label="Questions">
          {right === null ? (
            <Questions key={set} questions={questions} takeFocus={set > 1} onClose={close}
                       about={(i) => `${questions[i].module} in ${questions[i].topic}`}
                       onAnswer={(i, picked) => saving.current.push(save({ question: questions[i], picked }))}
                       onDone={(places) => { setRight(places); settle(); }} />
          ) : (
            <Result title={`You remembered ${right.length} of ${questions.length}`} good={missed.length === 0}
                    marks={questions.map((_, i) => right.includes(i))} onClose={close}>
              <p>
                {missed.length === 0
                  ? "Each of these comes back later, after a longer break every time."
                  : `The ${missed.length === 1 ? "one" : missed.length} you missed will come back tomorrow. You can read the guide again first.`}
              </p>
              {toRead.length > 0 && (
                <ul className="review-read">
                  {toRead.map(([path, q]) => (
                    <li key={path}><Link to={`/roadmap/${path}#read`}>{q.module}</Link> <span>{q.topic}</span></li>
                  ))}
                </ul>
              )}
              {unsaved.length > 0 ? (
                <LoadError message={`${unsaved.length === 1 ? "One answer is" : `${unsaved.length} answers are`} not saved yet.`} onRetry={saveAgain} />
              ) : after && after.due > 0 ? (
                <div className="review-actions">
                  <button type="button" className="btn-primary" onClick={more}>Review {after.questions.length} more</button>
                  <Link to="/" className="btn-outlined">Stop for today</Link>
                </div>
              ) : (
                <div className="review-actions"><Link to="/" className="btn-primary">Back to my roadmaps</Link></div>
              )}
            </Result>
          )}
        </section>
      )}
    </div>
  );
};

export default Review;
