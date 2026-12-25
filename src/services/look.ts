// src/services/look.ts
// the icon and the colour of a roadmap. until the learner picks them, the icon comes
// from the words of the topic and the colour from the id, so both stay the same everywhere

import type { CSSProperties } from "react";
import type { Look } from "./api";
import { pictureOf, suited } from "./icons";

export const HUES = ["Blue", "Green", "Amber", "Red", "Purple", "Teal", "Pink", "Indigo"];

interface Dressed { id: number; topic: string; look?: Look | null }

export const lookOf = ({ id, topic, look }: Dressed): Look => ({
  icon: look && pictureOf(look.icon) ? look.icon : suited(topic)[0] ?? "books",
  hue: look?.hue ?? (id % HUES.length) + 1,
});

export const hueOf = (roadmap: Dressed) => `cell-${lookOf(roadmap).hue}`;

// the length of the longest word, so a title can shrink until that word fits its line
export const fitOf = (title: string) =>
  ({ "--longest": Math.max(1, ...title.split(/[\s-]+/).map((word) => word.length)) }) as CSSProperties;
