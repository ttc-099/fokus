// src/pages/Roadmaps.tsx
// every roadmap of the learner, a tab of its own on a phone

import { Link } from "react-router-dom";
import { LoadError } from "../components/LoadError";
import RoadmapList from "../components/RoadmapList";
import { usePageTitle } from "../services/pageTitle";
import { useRoadmaps } from "../services/roadmaps";

const Roadmaps = () => {
  usePageTitle("My roadmaps");
  const { roadmaps, failed, offlineOnly, load, forget } = useRoadmaps();
  return (
    <div className="page">
      <h1 className="page-title">My roadmaps</h1>
      {offlineOnly && <p className="offline-banner" role="status">You are offline, showing the roadmaps saved on this device.</p>}
      {failed ? (
        <LoadError message="Your roadmaps could not load right now. Check your connection and try again in a moment." onRetry={load} />
      ) : !roadmaps ? (
        <p className="loading">Loading...</p>
      ) : roadmaps.length === 0 ? (
        <section className="section-card review-empty">
          <h2>No roadmaps yet</h2>
          <p>Type a topic you want to learn, and its roadmap is kept here.</p>
          <Link to="/new" className="btn-primary">New roadmap</Link>
        </section>
      ) : (
        <RoadmapList roadmaps={roadmaps} onDeleted={forget} />
      )}
    </div>
  );
};

export default Roadmaps;
