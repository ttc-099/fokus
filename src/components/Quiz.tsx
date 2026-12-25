// src/components/Quiz.tsx
// the check of one module. at the end only the missed questions come round again

import { useState, type ReactNode } from "react";
import type { ModuleQuiz } from "../services/api";
import Questions, { Result } from "./Questions";

interface Props {
  quiz: ModuleQuiz;
  passMark: number;
  onPass: () => void;
  onClose: () => void;
  // what to do next, shown under a passed result
  children: ReactNode;
}

const Quiz = ({ quiz, passMark, onPass, onClose, children }: Props) => {
  const all = quiz.questions.map((_, i) => i);
  const [right, setRight] = useState<number[]>([]);
  // the questions of this round: all of them first, then the missed ones
  const [round, setRound] = useState({ number: 1, asked: all });
  const [finished, setFinished] = useState(false);
  const missed = all.filter((i) => !right.includes(i));

  if (!finished) {
    return (
      <Questions key={round.number} questions={round.asked.map((i) => quiz.questions[i])} takeFocus={round.number > 1} onClose={onClose}
                 onDone={(places) => {
                   const now = [...right, ...places.map((place) => round.asked[place])];
                   setRight(now);
                   setFinished(true);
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
                  onClick={() => { setRound({ number: round.number + 1, asked: missed }); setFinished(false); }}>
            {missed.length === 1 ? "Try the question you missed" : `Try the ${missed.length} you missed`}
          </button>
        </>
      )}
    </Result>
  );
};

export default Quiz;
