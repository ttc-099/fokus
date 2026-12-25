// src/components/Questions.tsx
// questions one at a time: pick an answer, see at once whether it was right and why,
// go on. the check of a module and the daily review both run on this

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { QuizQuestion } from "../services/api";
import { reveal } from "../services/scroll";
import { IconCheck, IconClose } from "./icons";

interface Props {
  questions: QuizQuestion[];
  // a later round starts by itself, so it takes the focus from the button that is gone
  takeFocus?: boolean;
  // where a question comes from, when they are mixed
  about?: (index: number) => string;
  onAnswer?: (index: number, picked: number) => void;
  // the places of the questions answered rightly
  onDone: (right: number[]) => void;
}

const Questions = ({ questions, takeFocus = false, about, onAnswer, onDone }: Props) => {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [right, setRight] = useState<number[]>([]);

  const box = useRef<HTMLDivElement>(null);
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
    if (checked) reveal(foot.current, "nearest");
  }, [checked]);

  const question = questions[at];
  const good = picked === question.answer;
  const isLast = at + 1 === questions.length;

  const check = () => {
    if (picked === null) return;
    setChecked(true);
    if (good) setRight([...right, at]);
    onAnswer?.(at, picked);
  };
  const next = () => {
    if (isLast) {
      onDone(right);
      return;
    }
    setPicked(null);
    setChecked(false);
    setAt(at + 1);
  };

  return (
    <div className="quiz-block" ref={box}>
      <div className="quiz-progress">
        <span className="num">Question {at + 1} of {questions.length}</span>
        <div className="progress-bar" aria-hidden="true">
          <div className="progress-fill" style={{ width: `${((at + (checked ? 1 : 0)) / questions.length) * 100}%` }} />
        </div>
      </div>

      <fieldset className="quiz-question" disabled={checked}>
        <legend className="quiz-legend" tabIndex={-1} ref={legend}>
          {about && <span className="quiz-about">{about(at)}</span>}
          <span className="quiz-q-text">{question.q}</span>
        </legend>
        <div className="quiz-options">
          {question.options.map((option, i) => {
            const correct = checked && i === question.answer;
            const wrong = checked && i === picked && !good;
            return (
              <label key={`${at}-${i}`}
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

      <div className="quiz-foot" ref={foot}>
        <p className="quiz-why" role="status">
          {checked && <><strong>{good ? "Correct." : "Not quite."}</strong> {question.why}</>}
        </p>
        {checked ? (
          <button type="button" className="btn-primary" onClick={next}>{isLast ? "See my result" : "Next question"}</button>
        ) : (
          <button type="button" className="btn-primary" disabled={picked === null} onClick={check}>Check answer</button>
        )}
      </div>
    </div>
  );
};

// how it went and what comes next. it takes the focus, like a new question does
export const Result = ({ title, good, children }: { title: string; good: boolean; children: ReactNode }) => {
  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    reveal(box.current, "start");
  }, []);
  return (
    <div className={`quiz-result ${good ? "pass" : ""}`} ref={box}>
      <h3 className="quiz-score" tabIndex={-1} ref={heading}>{title}</h3>
      {children}
    </div>
  );
};

export default Questions;
