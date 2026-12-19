// src/services/format.ts
// the date and text formats every page shares, so the app never mixes
// a us date, an iso date and a relative one for the same kind of value

// day first, month as a word: "2 Nov 2026"
export const dayFirst = (ts: number | null | undefined) =>
  ts ? new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "-";

// the server buckets activity by utc day (time.gmtime), so the calendar keys match it
export const utcDayKey = (d: Date) => d.toISOString().slice(0, 10);

// "3m ago", "2h ago", "5d ago"
export const ago = (ts: number | null) => {
  if (!ts) return "-";
  const s = Math.floor(Date.now() / 1000 - ts);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

// one csv cell: quoted, with any inner quote doubled
export const csvCell = (value: string | number | null | undefined) => `"${String(value ?? "").replace(/"/g, '""')}"`;
