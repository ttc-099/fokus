// src/components/hue.ts
// one hue per roadmap, keyed by its id, so a roadmap keeps its colour in the drawer
// and on the dashboard when others are added or deleted

export const hueOf = (roadmapId: number) => `cell-${(roadmapId % 8) + 1}`;
