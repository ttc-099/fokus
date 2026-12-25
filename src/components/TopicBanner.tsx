// src/components/TopicBanner.tsx
// the banner of a roadmap: its words at the left, its icon at the right.
// the roadmap page and the preview of the picker both show this one

import type { ReactNode } from "react";
import { fitOf } from "../services/look";

interface Props {
  topic: string;
  done: number;
  total: number;
  hue: string; // cell-1 to cell-8
  icon: ReactNode;
  facts?: string;
  preview?: boolean; // a picture of the banner, so it is no heading and no progress bar
}

const TopicBanner = ({ topic, done, total, hue, icon, facts, preview = false }: Props) => {
  const Title = preview ? "div" : "h1";
  const bar = preview ? { "aria-hidden": true } : {
    role: "progressbar", "aria-label": "Modules done", "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": done,
  };
  return (
    <div className={`roadmap-head-main topic-banner ${hue}`} style={fitOf(topic)}>
      <div className="banner-words">
        <Title className="banner-title">{topic}</Title>
        <p className="roadmap-progress-line">{done} of {total} {total === 1 ? "module" : "modules"} done</p>
        {facts && <p className="roadmap-facts">{facts}</p>}
      </div>
      {icon}
      <div className="progress-bar roadmap-bar" {...bar}>
        <div className="progress-fill" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
};

export default TopicBanner;
