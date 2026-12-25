// src/services/format.ts
// the date and text formats every page shares, so the app never mixes
// a us date, an iso date and a relative one for the same kind of value

// day first, month as a word: "2 Nov 2026"
export const dayFirst = (ts: number | null | undefined) =>
  ts ? new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "-";

// a calendar day on the learner's own clock, "2026-11-02", the key the activity feed uses
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// a day key from the server as "2 Nov"
export const shortDay = (key: string) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// "3m ago", "2h ago", "5d ago"
export const ago = (ts: number | null) => {
  if (!ts) return "-";
  const s = Math.floor(Date.now() / 1000 - ts);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

// one csv cell: quoted, with any inner quote doubled. learners choose the topics, and a
// spreadsheet runs a cell that starts like a formula, so those get a leading apostrophe
export const csvCell = (value: string | number | null | undefined) => {
  const text = String(value ?? "");
  return `"${(/^[=+\-@\t\r]./.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};
