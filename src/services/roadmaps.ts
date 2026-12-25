// src/services/roadmaps.ts
// the learner's list of roadmaps, from the server or from the copies on this device

import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, type RoadmapSummary } from "./api";
import { offline } from "./offline";

export const savedSummaries = (): RoadmapSummary[] => offline.list().map(({ roadmap: r }) => ({
  id: r.id, topic: r.topic, createdAt: r.createdAt, look: r.look,
  total: r.modules.length,
  done: r.modules.filter((m) => m.done).length,
  next: r.modules.find((m) => !m.done)?.title ?? null,
  nextIndex: r.modules.findIndex((m) => !m.done),
}));

// the roadmap studied or created last leads, finished ones go to the end
const touched = (r: RoadmapSummary) => Math.max(r.lastDone ?? 0, r.createdAt);
const inOrder = (list: RoadmapSummary[]) => [...list].sort((a, b) =>
  Number(a.done === a.total) - Number(b.done === b.total) || touched(b) - touched(a));

export const useRoadmaps = () => {
  const [list, setList] = useState<RoadmapSummary[] | null>(null); // null while loading
  const [failed, setFailed] = useState(false);
  const [offlineOnly, setOfflineOnly] = useState(false);

  const load = () => {
    setFailed(false);
    api.listRoadmaps()
      .then((fresh) => { setList(fresh); setOfflineOnly(false); })
      .catch(() => {
        // with nothing saved here either, say so: an empty list would look like lost work
        const saved = savedSummaries();
        if (saved.length === 0) {
          setFailed(true);
          return;
        }
        setList(saved);
        setOfflineOnly(true);
      });
  };
  useEffect(() => {
    load();
    // a roadmap can be finished in the background after its learner has gone elsewhere
    window.addEventListener("fokus:roadmap-updated", load);
    return () => window.removeEventListener("fokus:roadmap-updated", load);
  }, []);

  const forget = (id: number) => setList((now) => now && now.filter((r) => r.id !== id));
  return { roadmaps: list && inOrder(list), failed, offlineOnly, load, forget };
};

// how many questions wait in the daily review, for the menu and the tabs
export const useDue = (wanted: boolean) => {
  const { pathname } = useLocation();
  const [due, setDue] = useState(0);
  useEffect(() => {
    if (!wanted) return;
    const reload = () => { api.review().then((r) => setDue(r.due)).catch(() => setDue(0)); };
    reload();
    window.addEventListener("fokus:roadmap-updated", reload);
    return () => window.removeEventListener("fokus:roadmap-updated", reload);
  }, [pathname, wanted]);
  return due;
};
