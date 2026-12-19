// capture and audit the pages at desktop and phone widths against the isolated instance.
// start the instance (node e2e/instance.mjs), copy dist into it after a build, then run
// `node e2e/shoot.cjs`. screenshots go to /opt/data/cache/scratch/fokus-m3. the audit prints
// overflow, tiny text, clipped text, low contrast and targets under 40px. the admin shots
// need a copy of the live database with a known password for demoiro, otherwise skip them.
// gradient banners report as contrast 1.00, that is the audit not seeing gradients.
const { chromium, devices } = require("@playwright/test");
const fs = require("fs");

const LIVE = "http://127.0.0.1:8799/fokus/";
const LOCAL = "http://127.0.0.1:8799/fokus/";
const OUT = "/opt/data/cache/scratch/fokus-m3";

async function audit(page, label) {
  return page.evaluate((label) => {
    const cw = document.documentElement.clientWidth;
    const issues = { label, overflow: document.documentElement.scrollWidth > cw + 1, tiny: 0, clipped: 0, lowContrast: 0, smallTargets: 0, samples: [] };
    const lum = (r, g, b) => {
      const f = (c) => {
        c /= 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const parse = (s) => {
      const m = s && s.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(",").map((x) => parseFloat(x));
      return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] };
    };
    const bgOf = (el) => {
      let node = el;
      while (node && node !== document.documentElement) {
        const c = parse(getComputedStyle(node).backgroundColor);
        if (c && c.a > 0.5) return c;
        node = node.parentElement;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const seen = new Set();
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      const fsz = parseFloat(cs.fontSize);
      const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (ownText) {
        if (fsz < 12) issues.tiny += 1;
        const fg = parse(cs.color);
        const bg = bgOf(el);
        if (fg && fg.a > 0) {
          const l1 = lum(fg.r, fg.g, fg.b) + 0.05;
          const l2 = lum(bg.r, bg.g, bg.b) + 0.05;
          const ratio = (Math.max(l1, l2) / Math.min(l1, l2)) * (fg.a < 1 ? fg.a : 1);
          const large = fsz >= 24 || (fsz >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
          if (ratio < (large ? 3 : 4.5)) {
            issues.lowContrast += 1;
            if (issues.samples.length < 6) issues.samples.push(`contrast ${ratio.toFixed(2)} ${cs.color} on rgb(${bg.r},${bg.g},${bg.b}) ${fsz}px "${el.textContent.trim().slice(0, 30)}"`);
          }
        }
        if (/(hidden|clip)/.test(cs.overflow + cs.overflowX + cs.overflowY) && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
          // an ellipsis on a title is fine, text hidden without one is not
          if (!/ellipsis/.test(cs.textOverflow)) {
            issues.clipped += 1;
            if (issues.samples.length < 6) issues.samples.push(`clipped "${el.textContent.trim().slice(0, 30)}"`);
          }
        }
      }
      const tag = el.tagName;
      if ((tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "SELECT") && cs.pointerEvents !== "none" && r.height > 0 && r.height < 40 && r.width > 0 && !seen.has(el)) {
        // inline text links inside prose are allowed to be shorter
        if (!(tag === "A" && cs.display === "inline")) {
          seen.add(el);
          issues.smallTargets += 1;
          if (issues.samples.length < 6) issues.samples.push(`target ${Math.round(r.height)}x${Math.round(r.width)} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 24)}"`);
        }
      }
    }
    return issues;
  }, label);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const results = [];
  for (const [device, ctxOpts, width] of [["desktop", { viewport: { width: 1280, height: 800 } }, 1280], ["phone", { ...devices["Pixel 5"] }, 393]]) {
    const ctx = await b.newContext({ ...ctxOpts, extraHTTPHeaders: { "X-Forwarded-For": `10.77.${width % 250}.${device === "phone" ? 2 : 1}` } });
    let p = await ctx.newPage();
    const shot = async (name, url, ready, opts = {}) => {
      await p.goto(url);
      if (ready) await p.waitForSelector(ready, { timeout: 45000 });
      await p.waitForTimeout(900);
      if (opts.before) await opts.before(p);
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${OUT}/${device}-${name}.png`, fullPage: !!opts.full });
      results.push(await audit(p, `${device} ${name}`));
    };
    await shot("1-landing", LIVE, "h1");
    await shot("2-login", LIVE + "login", "form");
    await p.getByPlaceholder(/3-24/).fill("learner1");
    await p.getByPlaceholder(/At least 6/).fill("fokus123");
    await p.getByRole("button", { name: "Sign in", exact: true }).last().click();
    await p.waitForURL(/\/fokus\/?$/);
    await shot("3-dashboard", LIVE, ".roadmap-card", { full: true });
    await shot("4-roadmap", LIVE + "roadmap/13", ".cell-name", { full: true });
    await shot("5-module", LIVE + "roadmap/13/m/2", ".worked", { before: async (pg) => pg.evaluate(() => { const h = [...document.querySelectorAll("h3")].find((x) => /Read/.test(x.textContent)); h && h.scrollIntoView({ block: "start" }); }) });
    await shot("6-settings", LIVE + "settings", ".setting-card", { full: true });
    if (device === "desktop") {
      // the admin console on the isolated instance, where demoiro can be registered with a known password
      // a fresh context, the learner session would redirect the form away
      await ctx.close();
      p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, extraHTTPHeaders: { "X-Forwarded-For": "10.77.3.3" } })).newPage();
      await p.goto(LOCAL + "login");
      await p.waitForTimeout(800);
      await p.getByPlaceholder(/3-24/).fill("demoiro");
      await p.getByPlaceholder(/At least 6/).fill("pw-admin-pass");
      await p.getByRole("button", { name: "Sign in", exact: true }).last().click();
      await p.waitForTimeout(2500);
      await shot("7-admin", LOCAL + "admin", ".admin-table", { full: true });
      await shot("8-admin-users", LOCAL + "admin/users", ".admin-user-toggle, .side-empty", { full: true });
    }
    await ctx.close();
  }
  await b.close();
  for (const r of results) {
    console.log(`${r.label}: overflow=${r.overflow} tiny=${r.tiny} clipped=${r.clipped} lowContrast=${r.lowContrast} smallTargets=${r.smallTargets}`);
    for (const s of r.samples) console.log(`   ${s}`);
  }
})().catch((e) => {
  console.error("FAIL", e.message.slice(0, 400));
  process.exit(1);
});
