// src/components/Questions.tsx
// questions one at a time: pick an answer, see at once whether it was right and why,
// go on. the check of a module and the daily review both run on this

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { QuizQuestion } from "../services/api";
import { FIRST_SPOT, type Spot } from "../services/checkPlace";
import { reveal } from "../services/scroll";
import { IconCheck, IconClose } from "./icons";
import Study from "./Study";

interface Props {
  questions: QuizQuestion[];
  // a later round starts by itself, so it takes the focus from the button that is gone
  takeFocus?: boolean;
  // where a question comes from, when they are mixed
  about?: (index: number) => string;
  onAnswer?: (index: number, picked: number) => void;
  // where to begin, and every step after that, for questions that can be left and taken up again
  start?: Spot;
  onMove?: (spot: Spot) => void;
  onClose: () => void;
  // the places of the questions answered rightly
  onDone: (right: number[]) => void;
}

const Questions = ({ questions, takeFocus = false, about, onAnswer, start = FIRST_SPOT, onMove, onClose, onDone }: Props) => {
  const [at, setAt] = useState(start.at);
  const [picked, setPicked] = useState(start.picked);
  const [checked, setChecked] = useState(start.picked !== null);
  const [right, setRight] = useState(start.right);

  const checkedAt = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const legend = useRef<HTMLLegendElement>(null);

  // a new question takes the focus, so a screen reader reads it out and the keyboard
  // goes on from there. the very first one waits for the learner
  useEffect(() => {
    if (at === 0 && !takeFocus) return;
    legend.current?.focus({ preventScroll: true });
    reveal(box.current, "start");
  }, [at, takeFocus]);

  // the explanation and the way on must not hide under the edge of the screen
  useEffect(() => {
    if (!checked) return;
    reveal(options.current?.querySelector(".correct") ?? null, "nearest");
    reveal(foot.current, "nearest");
  }, [checked]);

  const question = questions[at];
  const good = picked === question.answer;
  const isLast = at + 1 === questions.length;

  const check = () => {
    if (picked === null) return;
    checkedAt.current = Date.now();
    setChecked(true);
    const now = good ? [...right, at] : right;
    setRight(now);
    onAnswer?.(at, picked);
    onMove?.({ at, picked, right: now });
  };
  const next = () => {
    // both buttons stand in one place, so the second tap of a double tap would skip the reason
    if (Date.now() - checkedAt.current < 400) return;
    if (isLast) {
      onDone(right);
      return;
    }
    setPicked(null);
    setChecked(false);
    setAt(at + 1);
    onMove?.({ at: at + 1, picked: null, right });
  };

  const progress = (
    <div className="quiz-progress">
      <span className="num">Question {at + 1} of {questions.length}</span>
      <div className="progress-bar" aria-hidden="true">
        <div className="progress-fill" style={{ width: `${((at + (checked ? 1 : 0)) / questions.length) * 100}%` }} />
      </div>
    </div>
  );

  return (
    <div className="quiz-block" ref={box}>
      <Study label="Questions" onClose={onClose} progress={progress}>
        <div className="study-body" key={at}>
          <fieldset className="quiz-question" disabled={checked}>
            <legend className="quiz-legend" tabIndex={-1} ref={legend}>
              {about && <span className="quiz-about">{about(at)}</span>}
              <span className="quiz-q-text">{question.q}</span>
            </legend>
            <div className="quiz-options" ref={options}>
              {question.options.map((option, i) => {
                const correct = checked && i === question.answer;
                const wrong = checked && i === picked && !good;
                return (
                  <label key={i}
                         className={`quiz-opt ${picked === i ? "picked" : ""} ${correct ? "correct" : ""} ${wrong ? "wrong" : ""}`}>
                    <input type="radio" name={`question-${at}`} checked={picked === i} onChange={() => setPicked(i)} />
                    <span className="quiz-radio" aria-hidden="true" />
                    <span className="quiz-opt-text">{option}</span>
                    {correct && <span className="quiz-opt-mark"><IconCheck size={18} /><span className="sr-only">Right answer</span></span>}
                    {wrong && <span className="quiz-opt-mark"><IconClose size={18} /><span className="sr-only">Your answer</span></span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>

        <div className={`quiz-foot ${checked ? (good ? "good" : "bad") : ""}`} ref={foot}>
          <p className="quiz-why" role="status">
            {checked && <><strong>{good ? "Correct." : "Not quite."}</strong> {question.why}</>}
          </p>
          {checked ? (
            <button type="button" className="btn-primary" onClick={next}>{isLast ? "See my result" : "Next question"}</button>
          ) : (
            <button type="button" className="btn-primary" disabled={picked === null} onClick={check}>Check answer</button>
          )}
        </div>
      </Study>
    </div>
  );
};

interface ResultProps {
  title: string;
  good: boolean;
  marks: boolean[]; // one for each question, in the order they were asked
  onClose: () => void;
  children: ReactNode;
}

// how it went and what comes next. it takes the focus, like a new question does
export const Result = ({ title, good, marks, onClose, children }: ResultProps) => {
  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    reveal(box.current, "start");
  }, []);
  return (
    <Study label="Your result" tone={good ? "pass" : undefined} onClose={onClose}>
      <div className={`quiz-result ${good ? "pass" : ""}`} ref={box}>
        <div className="quiz-marks" aria-hidden="true">
          {marks.map((right, i) => (
            <span key={i} className={`quiz-mark ${right ? "right" : ""}`}>{right ? <IconCheck size={14} /> : <IconClose size={14} />}</span>
          ))}
        </div>
        <h3 className="quiz-score" tabIndex={-1} ref={heading}>{title}</h3>
        {children}
      </div>
    </Study>
  );
};

export default Questions;
