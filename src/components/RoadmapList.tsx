// src/components/RoadmapList.tsx
// the learner's roadmaps: cards on a wide screen, a short row for each on a phone.
// a phone deletes a roadmap from its own page

import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type RoadmapSummary } from "../services/api";
import { roadmapsChanged } from "../services/events";
import { dayFirst } from "../services/format";
import { fitOf, hueOf, lookOf } from "../services/look";
import { offline } from "../services/offline";
import { usePhone } from "../services/screen";
import ConfirmDialog from "./ConfirmDialog";
import { IconTrash } from "./icons";
import TopicIcon from "./TopicIcon";

const RoadmapList = ({ roadmaps, onDeleted }: { roadmaps: RoadmapSummary[]; onDeleted: (id: number) => void }) => {
  const phone = usePhone();
  // the roadmap waiting for a yes in the delete dialog
  const [asking, setAsking] = useState<RoadmapSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const remove = async () => {
    if (!asking || deleting) return;
    const { id } = asking;
    setDeleting(true);
    setDeleteError("");
    try {
      await api.deleteRoadmap(id);
      // the offline copy goes with it, so a deleted roadmap never reappears
      offline.remove(id);
      onDeleted(id);
      roadmapsChanged();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "The roadmap could not be deleted");
    } finally {
      setDeleting(false);
      setAsking(null);
    }
  };

  if (phone) {
    return (
      <ul className="roadmap-rows">
        {roadmaps.map((r) => (
          <li key={r.id}>
            <Link to={`/roadmap/${r.id}`} className={`roadmap-row ${hueOf(r)}`}>
              <span className="row-deck"><TopicIcon icon={lookOf(r).icon} size={44} /></span>
              <span className="row-text">
                <span className="row-topic">{r.topic}</span>
                <span className="row-next">{r.next ?? "Finished"}</span>
              </span>
              <span className="row-count num">{r.done}/{r.total}<span className="sr-only"> modules done</span></span>
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      {deleteError && <p className="error-text" role="alert">{deleteError}</p>}
      <div className="roadmaps-grid">
        {roadmaps.map((r) => {
          const pct = r.total ? Math.round((r.done / r.total) * 100) : 0;
          return (
            <article className={`roadmap-card ${hueOf(r)}`} key={r.id}>
              {/* the whole card is the link; the delete button stays on top of it */}
              <Link to={`/roadmap/${r.id}`} className="roadmap-card-link" aria-label={`Open ${r.topic}`} />
              <div className="roadmap-card-banner topic-banner">
                <div className="banner-words"><h3 className="roadmap-card-title banner-title" style={fitOf(r.topic)}>{r.topic}</h3></div>
                <TopicIcon icon={lookOf(r).icon} size={88} />
              </div>
              <div className="roadmap-card-body">
                <p className="roadmap-card-label">{r.next ? "Next module" : "Finished"}<span className="num">{r.done}/{r.total} done</span></p>
                <p className="roadmap-next title-medium">{r.next ?? "All modules done"}</p>
                <div className="progress-bar" role="progressbar" aria-label={`${r.done} of ${r.total} modules done`}
                     aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.done}>
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
                <div className="roadmap-card-foot">
                  <span className="small">Created {dayFirst(r.createdAt)}</span>
                  <button type="button" className="icon-btn roadmap-card-delete" onClick={() => setAsking(r)}
                          title="Delete roadmap" aria-label={`Delete ${r.topic}`}>
                    <IconTrash size={18} />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {asking && (
        <ConfirmDialog title="Delete roadmap" message={`Delete the roadmap "${asking.topic}"? This cannot be undone.`}
                       busy={deleting} onConfirm={remove} onCancel={() => setAsking(null)} />
      )}
    </>
  );
};

export default RoadmapList;
