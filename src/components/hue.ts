// src/components/hue.ts
// one hue per roadmap, keyed by its place in the list, so the drawer dot and
// the dashboard banner of the same roadmap always share a colour

export const hueOf = (index: number) => `cell-${(index % 8) + 1}`;
