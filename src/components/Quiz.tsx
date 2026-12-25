// src/components/Quiz.tsx
// the check of one module, a question at a time: pick an answer, see at once whether
// it was right and why, go on. at the end only the missed questions come round again

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ModuleQuiz } from "../services/api";
import { reveal } from "../services/scroll";
import { IconCheck, IconClose } from "./icons";

interface Props {
  quiz: ModuleQuiz;
  passMark: number;
  onPass: () => void;
  // what to do next, shown under a passed result
  children: ReactNode;
}

const Quiz = ({ quiz, passMark, onPass, children }: Props) => {
  const total = quiz.questions.length;
  // the questions of this round, all of them first, then the missed ones
  const [round, setRound] = useState(() => quiz.questions.map((_, i) => i));
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [right, setRight] = useState<number[]>([]);

  const box = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLElement>(null);
  const moved = useRef(false);

  const finished = at >= round.length;
  const passed = right.length >= passMark;
  const missed = quiz.questions.map((_, i) => i).filter((i) => !right.includes(i));

  // a new question or the result takes the focus, so a screen reader reads it out and the
  // keyboard goes on from there. the first question waits for the learner
  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus({ preventScroll: true });
    reveal(box.current, "start");
  }, [at, round]);

  // the explanation and the way on must not hide under the edge of the screen
  useEffect(() => {
    if (checked) reveal(foot.current, "nearest");
  }, [checked]);

  if (finished) {
    return (
      <div className={`quiz-result ${passed ? "pass" : ""}`} ref={box}>
        <h3 className="quiz-score" tabIndex={-1} ref={(el) => { heading.current = el; }}>
          {right.length} of {total} correct
        </h3>
        {passed ? children : (
          <>
            <p>You need {passMark} to finish this module. Go over the ones you missed.</p>
            <button type="button" className="btn-primary" onClick={() => { setRound(missed); setAt(0); }}>
              {missed.length === 1 ? "Try the question you missed" : `Try the ${missed.length} you missed`}
            </button>
          </>
        )}
      </div>
    );
  }

  const number = round[at];
  const question = quiz.questions[number];
  const good = picked === question.answer;

  const check = () => {
    setChecked(true);
    if (good) setRight([...right, number]);
  };
  const next = () => {
    moved.current = true;
    setPicked(null);
    setChecked(false);
    setAt(at + 1);
    if (at + 1 === round.length && passed) onPass();
  };

  return (
    <div className="quiz-block" ref={box}>
      <div className="quiz-progress">
        <span className="num">Question {at + 1} of {round.length}</span>
        <div className="progress-bar" aria-hidden="true">
          <div className="progress-fill" style={{ width: `${((at + (checked ? 1 : 0)) / round.length) * 100}%` }} />
        </div>
      </div>

      <fieldset className="quiz-question" disabled={checked}>
        <legend className="quiz-q-text" tabIndex={-1} ref={(el) => { heading.current = el; }}>{question.q}</legend>
        <div className="quiz-options">
          {question.options.map((option, i) => {
            const correct = checked && i === question.answer;
            const wrong = checked && i === picked && !good;
            return (
              <label key={`${number}-${i}`}
                     className={`quiz-opt ${picked === i ? "picked" : ""} ${correct ? "correct" : ""} ${wrong ? "wrong" : ""}`}>
                <input type="radio" name={`check-${number}`} checked={picked === i} onChange={() => setPicked(i)} />
                <span className="quiz-radio" aria-hidden="true" />
                <span className="quiz-opt-text">{option}</span>
                {correct && <span className="quiz-opt-mark"><IconCheck size={18} /><span className="sr-only">Right answer</span></span>}
                {wrong && <span className="quiz-opt-mark"><IconClose size={18} /><span className="sr-only">Your answer</span></span>}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="quiz-foot" ref={foot}>
        <p className="quiz-why" role="status">
          {checked && <><strong>{good ? "Correct." : "Not quite."}</strong> {question.why}</>}
        </p>
        {checked ? (
          <button type="button" className="btn-primary" onClick={next}>
            {at + 1 < round.length ? "Next question" : "See my result"}
          </button>
        ) : (
          <button type="button" className="btn-primary" disabled={picked === null} onClick={check}>Check answer</button>
        )}
      </div>
    </div>
  );
};

export default Quiz;
