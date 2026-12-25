// src/services/checkPlace.ts
// where a learner is in the check of a module. it is kept on this device after every
// answer, so a closed app or a call never sends anyone back to question 1

import type { ModuleQuiz } from "./api";

// the place in one round of questions
export interface Spot {
  at: number;
  picked: number | null; // the answer already checked, while its explanation is on the screen
  right: number[]; // the places answered rightly in this round
}

export interface CheckPlace {
  round: number;
  asked: number[]; // the questions of this round: all of them first, then the missed ones
  right: number[]; // the questions answered rightly in the rounds before
  finished: boolean; // the round is over and its result is on the screen
  spot: Spot;
}

export const FIRST_SPOT: Spot = { at: 0, picked: null, right: [] };

const KEY = "fokus.checks.v1";
const MOST = 20; // checks kept at once, the oldest go first

interface Kept { questions: string; place: CheckPlace }

const read = (): [string, Kept][] => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(kept) ? kept : [];
  } catch {
    return [];
  }
};
const write = (kept: [string, Kept][]) => {
  try {
    if (kept.length) localStorage.setItem(KEY, JSON.stringify(kept.slice(-MOST)));
    else localStorage.removeItem(KEY);
  } catch { /* a full or blocked storage only costs the place */ }
};

const nameOf = (roadmapId: number, index: number) => `${roadmapId}/${index}`;
// a check that was written again has other questions, and an old place means nothing in it
const questionsOf = (quiz: ModuleQuiz) => JSON.stringify(quiz.questions.map((q) => [q.q, q.options]));

export const checkPlaces = {
  get(roadmapId: number, index: number, quiz: ModuleQuiz): CheckPlace | null {
    const kept = read().find(([name]) => name === nameOf(roadmapId, index))?.[1];
    return kept && kept.questions === questionsOf(quiz) ? kept.place : null;
  },
  save(roadmapId: number, index: number, quiz: ModuleQuiz, place: CheckPlace) {
    const name = nameOf(roadmapId, index);
    write([...read().filter(([other]) => other !== name), [name, { questions: questionsOf(quiz), place }]]);
  },
  clear(roadmapId: number, index: number) {
    write(read().filter(([name]) => name !== nameOf(roadmapId, index)));
  },
  clearAll() {
    write([]);
  },
};
