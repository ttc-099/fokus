// src/services/next.ts
// where to send someone after they sign in. only a path inside this app
// is accepted, so a crafted ?next= can never bounce them to another site
export const safeNext = (raw: string | null | undefined): string => {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return "/";
  return raw;
};

export const withNext = (path: string, search = "") => `?next=${encodeURIComponent(path + search)}`;
