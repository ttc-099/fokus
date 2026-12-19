// src/services/events.ts
// one event every part of the app dispatches when a roadmap is created, toggled
// or deleted, so the side column and the lists refresh instead of showing
// something that no longer exists
export const roadmapsChanged = () => window.dispatchEvent(new Event("fokus:roadmap-updated"));
