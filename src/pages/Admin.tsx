// src/pages/Admin.tsx
// admin dashboard: instance-wide stats on users, roadmaps and llm usage.
// admin-only route (App.tsx sends everyone else away); each section carries
// its own error and retry, so one failing call never blanks the whole page.

import { Fragment, useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { api, useAuth, type AdminRoadmapRow, type AdminStats, type AdminUser } from "../services/api";
import { IconChevron } from "../components/icons";
import { LoadError } from "../components/LoadError";
import { ago, csvCell, dayFirst, shortDay } from "../services/format";
import { usePageTitle } from "../services/pageTitle";

// dark enough that white initials clear 4.5 to 1
const hues = ["#2563eb", "#047857", "#b45309", "#7c3aed", "#0e7490", "#be123c"];
const chipBg = (name: string) => hues[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length];

const TABS = ["overview", "usage", "users", "content"] as const;
type Tab = (typeof TABS)[number];

// a strip of bars, one per day. the tallest bar sets the scale
const Chart = ({ title, days, format, label }: {
  title: string; days: { day: string; count: number }[]; format: (n: number) => string;
  label?: (n: number) => string; // the short form above a bar, when format is a phrase
}) => {
  const peak = Math.max(1, ...days.map((d) => d.count));
  const first = days[0]?.day;
  const last = days[days.length - 1]?.day;
  return (
    <section className="setting-card" aria-label={title}>
      <h2>{title}</h2>
      {days.length === 0 ? (
        <p className="side-empty">Nothing recorded yet.</p>
      ) : (
        <>
          <div className="admin-chart" role="img"
               aria-label={`${title}, ${first && shortDay(first)} to ${last && shortDay(last)}, peak ${format(peak)}`}>
            {days.map((d) => (
              <div key={d.day} className="admin-bar-col" aria-hidden="true"
                   title={`${shortDay(d.day)}, ${format(d.count)}`}>
                <span className="admin-bar-count">{d.count > 0 ? (label ?? format)(d.count) : ""}</span>
                <span className="admin-bar-track"><span className="admin-bar" style={{ height: `${(d.count / peak) * 100}%` }} /></span>
              </div>
            ))}
          </div>
          <div className="admin-chart-dates" aria-hidden="true"><span>{first && shortDay(first)}</span><span>{last && shortDay(last)}</span></div>
          {/* the same bars in words, for someone who cannot see them */}
          <ul className="sr-only">
            {days.map((d) => <li key={d.day}>{shortDay(d.day)}, {format(d.count)}</li>)}
          </ul>
        </>
      )}
    </section>
  );
};

// a label and its value, one row each: the figure is stated once, not again in tiles
const Facts = ({ rows }: { rows: [string, string][] }) => (
  <table className="admin-table admin-kv">
    <tbody>
      {rows.map(([label, value]) => (
        <tr key={label}><th scope="row">{label}</th><td className="num">{value}</td></tr>
      ))}
    </tbody>
  </table>
);

const SectionError = ({ onRetry }: { onRetry: () => void }) => (
  <LoadError message="This section could not load. Try again in a moment." onRetry={onRetry} />
);

const Admin = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [usersError, setUsersError] = useState(false);
  const [content, setContent] = useState<AdminRoadmapRow[] | null>(null);
  const [contentError, setContentError] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"new" | "progress" | "owner">("new");
  const [openUser, setOpenUser] = useState<string | null>(null);
  const userDays = (u: { username: string }) => users?.find((x) => x.username === u.username)?.days ?? {};

  const rawTab = useParams().tab ?? "overview";
  const known = (TABS as readonly string[]).includes(rawTab);
  const tab: Tab = known ? (rawTab as Tab) : "overview";

  const loadStats = () => {
    setStatsError(false);
    api.adminStats().then(setStats).catch(() => setStatsError(true));
  };
  const loadUsers = () => {
    setUsersError(false);
    api.adminUsers().then(setUsers).catch(() => setUsersError(true));
  };
  const loadContent = () => {
    setContentError(false);
    api.adminRoadmaps().then(setContent).catch(() => setContentError(true));
  };

  // each tab loads only what it needs; the overview's numbers sit behind the usage tab too
  useEffect(() => {
    if ((tab === "overview" || tab === "usage") && !stats && !statsError) loadStats();
    if (tab === "users" && !users && !usersError) loadUsers();
    if ((tab === "content" || tab === "users") && !content && !contentError) loadContent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const title = tab === "overview" ? "Overview" : tab === "usage" ? "Usage & cost" : tab === "users" ? "Users" : "Content";
  usePageTitle(`${title}, admin`);

  // a url the console does not know goes to the overview instead of a blank page
  if (!known) return <Navigate to="/admin" replace />;
  if (!user?.isAdmin) return null;

  let filtered = (content ?? []).filter((r) =>
    !query || r.topic.toLowerCase().includes(query.toLowerCase())
    || r.owner.toLowerCase().includes(query.toLowerCase()));
  if (sort === "progress") filtered = [...filtered].sort((a, b) => b.done - a.done);
  else if (sort === "owner") filtered = [...filtered].sort((a, b) => a.owner.localeCompare(b.owner));

  const exportCsv = () => {
    const rows = [["Topic", "Owner", "Done", "Total", "Created", "Gen seconds", "Tokens"],
      ...filtered.map((r) => [r.topic, r.owner, String(r.done), String(r.total),
        new Date(r.created * 1000).toISOString().slice(0, 10),
        r.genMs ? (r.genMs / 1000).toFixed(1) : "-", r.tokens ? String(r.tokens) : "-"])];
    const csv = rows.map((x) => x.map(csvCell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "fokus-content.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page">
      <h1 className="page-title">{title}</h1>

      {(tab === "overview" || tab === "usage") && (
        statsError ? <SectionError onRetry={loadStats} />
        : !stats ? <p className="loading">Loading...</p>
        : tab === "overview" ? (
          <>
          <div className="admin-columns">
          <section className="setting-card" aria-label="Instance stats">
            <Facts rows={[
              ["Learners", `${stats.users}${stats.newUsersWeek > 0 ? ` (${stats.newUsersWeek} new this week)` : ""}`],
              ["Active learners this week", String(stats.activeWeek)],
              ["Roadmaps generated", stats.lastCreated ? `${stats.roadmaps} (last ${ago(stats.lastCreated)})` : String(stats.roadmaps)],
              ["Modules completed", `${stats.modulesDone} of ${stats.modules} (${stats.completionRate}%)`],
              ["Average generation", `${Math.round(stats.avgGenMs / 100) / 10}s per roadmap`],
              ["Nonsense topics rejected", String(stats.gateRejections)],
              ["Tokens used", stats.llm.tokens.toLocaleString()],
              ["Estimated spend", `$${stats.llm.costUsd.toFixed(4)}`],
              ["Database", `${stats.dbInfo.sizeKb} KB, ${stats.dbInfo.roadmaps} roadmaps`],
            ]} />
          </section>
          <Chart title="Roadmaps per day" days={stats.series.map((d) => ({ day: d.day, count: d.roadmaps }))}
                 format={(n) => `${n} roadmap${n === 1 ? "" : "s"}`} label={String} />
          </div>
          <section className="setting-card" aria-label="Recent roadmaps">
            <h2>Recent roadmaps</h2>
            {stats.recent.length === 0 ? (
              <p className="side-empty">Nothing generated yet.</p>
            ) : (
              <ul className="admin-recent">
                {stats.recent.map((r, i) => (
                  <li key={i}>
                    <span className="admin-owner-chip" aria-hidden="true">{r.owner.slice(0, 2).toUpperCase()}</span>
                    <span className="admin-recent-topic">{r.topic}</span>
                    <span className="admin-recent-owner">by {r.owner}</span>
                    <span className="admin-recent-progress">{r.done}/{r.total} done</span>
                    <span className="admin-recent-age">{dayFirst(r.created)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          </>
        ) : (
          <>
          <div className="admin-columns">
          <section className="setting-card" aria-label="Usage stats">
            <Facts rows={[
              ["LLM calls", stats.llm.calls.toLocaleString()],
              ["Tokens", stats.llm.tokens.toLocaleString()],
              ["Average speed", `${stats.llm.tps} tok/s`],
              ["Estimated spend", `$${stats.llm.costUsd.toFixed(4)}`],
              ["Projected monthly spend", stats.llm.costUsd > 0
                ? `$${stats.monthCost.toFixed(2)} at this pace`
                : "Still on Groq's free tier, so spend stays at zero."],
            ]} />
          </section>
          <Chart title="Tokens per day" days={stats.tokenSeries.map((d) => ({ day: d.day, count: d.tokens }))}
                 format={(n) => (n > 999 ? `${Math.round(n / 100) / 10}k` : String(n))} />
          </div>
          <section className="setting-card" aria-label="Models">
            <h2>Models</h2>
            <div className="table-scroll">
            <table className="admin-table admin-db">
              <thead><tr><th>Model</th><th className="num">Calls</th><th className="num">Tokens</th><th className="num">Tok/s</th><th className="num">Est cost</th></tr></thead>
              <tbody>
                {stats.models.map((m) => (
                  <tr key={m.model}>
                    <td>{m.model}</td><td className="num">{m.calls}</td>
                    <td className="num">{m.tokens.toLocaleString()}</td><td className="num">{m.tps}</td><td className="num">${m.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </section>
          <div className="admin-columns">
            <section className="setting-card" aria-label="Agent averages">
              <h2>Agent averages</h2>
              <div className="table-scroll">
              <table className="admin-table">
                <thead><tr><th>Agent</th><th className="num">Avg wall time</th></tr></thead>
                <tbody>
                  {Object.entries(stats.agentAverages).map(([a, ms]) => (
                    <tr key={a}><td>{a}</td><td className="num">{ms} ms</td></tr>
                  ))}
                </tbody>
              </table>
              </div>
            </section>
            <section className="setting-card" aria-label="Slowest generations">
              <h2>Slowest generations</h2>
              {stats.slowest.length === 0 ? <p className="side-empty">No traced generations yet.</p> : (
                <div className="table-scroll">
                <table className="admin-table">
                  <thead><tr><th>Topic</th><th className="num">Time</th><th className="num">Tokens</th></tr></thead>
                  <tbody>
                    {stats.slowest.map((x, i) => (
                      <tr key={i}><td>{x.topic}</td><td className="num">{(x.ms / 1000).toFixed(1)}s</td><td className="num">{x.tokens.toLocaleString()}</td></tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </section>
          </div>
          </>
        )
      )}

      {tab === "users" && (
        <section className="setting-card" aria-label="All users">
          {usersError ? <SectionError onRetry={loadUsers} />
            : users === null ? <p className="loading">Loading...</p>
            : users.length === 0 ? (
            <p className="side-empty">No accounts yet.</p>
          ) : (
            <div className="table-scroll">
            <table className="admin-table admin-db">
              <thead>
                <tr><th>Username</th><th className="num">Roadmaps</th><th className="num">Modules done</th><th>Latest topic</th><th>Last active</th></tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const fresh = Date.now() / 1000 - u.joined < 7 * 86400;
                  const today = u.lastActive && Date.now() / 1000 - u.lastActive < 86400;
                  const quiet = u.lastActive && Date.now() / 1000 - u.lastActive > 7 * 86400;
                  const open = openUser === u.username;
                  const detailId = `user-detail-${u.username}`;
                  const toggle = () => setOpenUser(open ? null : u.username);
                  return (
                  <Fragment key={u.username}>
                  {/* the whole row toggles for a mouse, the button does it for a keyboard */}
                  <tr className="admin-user-row" onClick={toggle}>
                    <td>
                      <button type="button" className="admin-user-toggle" aria-expanded={open} aria-controls={detailId}
                              onClick={(e) => { e.stopPropagation(); toggle(); }}>
                        <span className="admin-owner-chip" style={{ background: chipBg(u.username), color: "#fff" }} aria-hidden="true">
                          {u.username.slice(0, 2).toUpperCase()}
                        </span>
                        <span>{u.username}</span>
                        <span className="trace-caret" aria-hidden="true"><IconChevron size={16} /></span>
                      </button>
                      {fresh && <span className="row-chip">New</span>}
                      {today && <span className="row-chip ok">Active today</span>}
                      {quiet && <span className="row-chip warn">Quiet</span>}
                    </td>
                    <td className="num">{u.roadmaps}</td>
                    <td className="num">{u.done}</td>
                    <td>{u.lastTopic ?? "-"}</td>
                    <td>{ago(u.lastActive)}</td>
                  </tr>
                  {open && (
                    <tr className="admin-user-detail" id={detailId}><td colSpan={5}>
                      {contentError ? <SectionError onRetry={loadContent} /> : content === null ? <p className="loading">Loading...</p> : (
                        <>
                        <div className="cal-grid admin-user-cal" role="img" aria-label="Modules finished per day, last five weeks">
                          {Array.from({ length: 35 }, (_, i) => {
                            const d = new Date();
                            d.setDate(d.getDate() - (34 - i));
                            const key = d.toISOString().slice(0, 10);
                            const n = userDays(u)[key] ?? 0;
                            return <span key={key} title={`${key}: ${n} done`}
                                         className={`cal-day lvl${Math.min(n, 3)} ${key === new Date().toISOString().slice(0, 10) ? "today" : ""}`} />;
                          })}
                        </div>
                        <p className="admin-user-roadmaps">
                          Their roadmaps: {(content ?? []).filter((r) => r.owner === u.username).map((r) => `${r.topic} (${r.done}/${r.total})`).join(", ") || "None"}
                        </p>
                        </>
                      )}
                    </td></tr>
                  )}
                  </Fragment>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}
        </section>
      )}

      {tab === "content" && (
        <section className="setting-card" aria-label="All roadmaps">
          <div className="admin-toolbar">
            <input
              className="admin-search"
              placeholder="Filter by topic or owner"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter roadmaps"
            />
            <select className="admin-search" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}
                    aria-label="Sort roadmaps">
              <option value="new">Newest</option>
              <option value="progress">Most progressed</option>
              <option value="owner">By owner</option>
            </select>
            <button type="button" className="btn-secondary" onClick={exportCsv}>Export CSV</button>
          </div>
          {contentError ? <SectionError onRetry={loadContent} />
            : content === null ? <p className="loading">Loading...</p>
            : filtered.length === 0 ? (
            <p className="side-empty">No roadmaps match.</p>
          ) : (
            <div className="table-scroll">
            <table className="admin-table admin-db">
              <thead>
                <tr><th>Topic</th><th>Owner</th><th>Progress</th><th>Videos</th><th className="num">Tokens</th><th className="num">Gen time</th><th>Created</th></tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td>{r.topic}</td>
                    <td>{r.owner}</td>
                    <td>
                      <span className="seg-bar admin-seg" role="img" aria-label={`${r.done} of ${r.total} done`}>
                        {Array.from({ length: r.total }, (_, k) => (
                          <span key={k} className={`seg ${k < r.done ? "on" : ""}`} />
                        ))}
                      </span>
                    </td>
                    <td>{r.hasResources ? "Yes" : "No"}</td>
                    <td className="num">{r.tokens != null ? r.tokens.toLocaleString() : "-"}</td>
                    <td className="num">{r.genMs ? `${(r.genMs / 1000).toFixed(1)}s` : "-"}</td>
                    <td>{dayFirst(r.created)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default Admin;
