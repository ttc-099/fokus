// src/components/TopicIcon.tsx
// a 3D icon. it only decorates, the topic stands beside it in words

import { pictureOf } from "../services/icons";

const TopicIcon = ({ icon, size, className = "" }: { icon: string; size: number; className?: string }) => (
  <img className={`topic-icon ${className}`} src={pictureOf(icon, size <= 48)} alt="" width={size} height={size} loading="lazy" draggable={false} />
);

export default TopicIcon;
