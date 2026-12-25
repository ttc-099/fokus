// src/components/Quiz.tsx
// the check of one module. at the end only the missed questions come round again

import { useState, type ReactNode } from "react";
import type { ModuleQuiz } from "../services/api";
import { FIRST_SPOT, type CheckPlace } from "../services/checkPlace";
import Questions, { Result } from "./Questions";

interface Props {
  quiz: ModuleQuiz;
  passMark: number;
  start: CheckPlace | null; // where the learner left it, null for a new start
  onMove: (place: CheckPlace) => void;
  onPass: () => void;
  onClose: () => void;
  // what to do next, shown under a passed result
  children: ReactNode;
}

const Quiz = ({ quiz, passMark, start, onMove, onPass, onClose, children }: Props) => {
  const all = quiz.questions.map((_, i) => i);
  const [place, setPlace] = useState<CheckPlace>(
    start ?? { round: 1, asked: all, right: [], finished: false, spot: FIRST_SPOT });
  const { round, asked, right, finished, spot } = place;
  const missed = all.filter((i) => !right.includes(i));

  const move = (next: CheckPlace) => {
    setPlace(next);
    onMove(next);
  };

  if (!finished) {
    return (
      <Questions key={round} questions={asked.map((i) => quiz.questions[i])} takeFocus={round > 1} onClose={onClose}
                 start={spot} onMove={(next) => move({ ...place, spot: next })}
                 onDone={(places) => {
                   const now = [...right, ...places.map((at) => asked[at])];
                   move({ ...place, right: now, finished: true });
                   if (now.length >= passMark) onPass();
                 }} />
    );
  }

  const passed = right.length >= passMark;
  return (
    <Result title={`${right.length} of ${all.length} correct`} good={passed}
            marks={all.map((i) => right.includes(i))} onClose={onClose}>
      {passed ? children : (
        <>
          <p>You need {passMark} to finish this module. Go over the ones you missed.</p>
          <button type="button" className="btn-primary"
                  onClick={() => move({ round: round + 1, asked: missed, right, finished: false, spot: FIRST_SPOT })}>
            {missed.length === 1 ? "Try the question you missed" : `Try the ${missed.length} you missed`}
          </button>
        </>
      )}
    </Result>
  );
};

export default Quiz;
