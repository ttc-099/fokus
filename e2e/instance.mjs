// isolated FOKUS instance for the e2e suite: a copy of server.py and the built frontend,
// a fresh database and its own port, so tests never touch the live instance.
// usage: node e2e/instance.mjs   (started by playwright.config.ts as the webServer)
import { execSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.FOKUS_TEST_PORT || 8799);
// a folder for each port, so two parts of the suite can run side by side
const inst = join(root, "e2e", ".instance", String(port));

function groqKey() {
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY;
  const gateway = "/opt/data/.env";
  const line = existsSync(gateway) && readFileSync(gateway, "utf8").match(/^GROQ_API_KEY=(.+)$/m);
  if (!line) throw new Error("GENERATION=1 needs GROQ_API_KEY in the environment");
  return line[1].trim();
}

rmSync(inst, { recursive: true, force: true });
mkdirSync(inst, { recursive: true });
if (!existsSync(join(root, "dist", "index.html"))) {
  execSync("npm run build -- --base=/fokus/", { cwd: root, stdio: "inherit" });
}
cpSync(join(root, "dist"), join(inst, "dist"), { recursive: true });

// the live server reads its admin names and model key from a file on the gateway. the instance
// gets its own file, so the admin tests run on any machine, and it holds a model key only for the
// generation tests.
const settings = [`FOKUS_ADMIN=${process.env.FOKUS_TEST_ADMIN || "demoiro"}`];
if (process.env.GENERATION === "1") settings.push(`GROQ_API_KEY=${groqKey()}`);
writeFileSync(join(inst, ".env"), settings.join("\n") + "\n", { mode: 0o600 });

writeFileSync(
  join(inst, "server.py"),
  readFileSync(join(root, "server.py"), "utf8")
    .replace(/^PORT = \d+/m, `PORT = ${port}`)
    .replace(/^ENV_FILE = .*$/m, `ENV_FILE = os.path.join(BASE, ".env")`),
);
console.log(`[instance] http://127.0.0.1:${port}/fokus  db in ${inst}`);
const server = spawn("python3", ["server.py"], { cwd: inst, stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => server.kill(sig));
server.on("exit", (code) => process.exit(code ?? 0));
