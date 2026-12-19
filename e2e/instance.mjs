// isolated FOKUS instance for the e2e suite: a copy of server.py and the built frontend,
// a fresh database and its own port, so tests never touch the live instance.
// usage: node e2e/instance.mjs   (started by playwright.config.ts as the webServer)
import { execSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const inst = join(root, "e2e", ".instance");
const port = Number(process.env.FOKUS_TEST_PORT || 8799);

rmSync(inst, { recursive: true, force: true });
mkdirSync(inst, { recursive: true });
if (!existsSync(join(root, "dist", "index.html"))) {
  execSync("npm run build -- --base=/fokus/", { root, stdio: "inherit" });
}
cpSync(join(root, "dist"), join(inst, "dist"), { recursive: true });
writeFileSync(
  join(inst, "server.py"),
  readFileSync(join(root, "server.py"), "utf8").replace(/^PORT = \d+/m, `PORT = ${port}`),
);
console.log(`[instance] http://127.0.0.1:${port}/fokus  db in ${inst}`);
const server = spawn("python3", ["server.py"], { cwd: inst, stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => server.kill(sig));
server.on("exit", (code) => process.exit(code ?? 0));
