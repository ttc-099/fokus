#!/usr/bin/env python3
# fokus host: static dist + spa fallback + full app backend
# - auth: register / login / logout with scrypt passwords + cookie sessions
# - roadmaps: saved per user in sqlite, ai-generated (groq free tier + wikipedia)
# - GET  -> ./dist files, unknown extensionless paths fall back to index.html
# no deps beyond the python stdlib; the groq key stays on the gateway

import gzip
import hashlib
import hmac
import io
import json
import os
import random
import re
import secrets
import sqlite3
import threading
import time
import traceback
import unicodedata
import urllib.parse
import urllib.request
from collections import OrderedDict, defaultdict, deque
from contextlib import contextmanager
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

BASE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(BASE, "dist")
DB = os.path.join(BASE, "fokus.db")
PORT = 8774
SERVER_STARTED = None  # set at serve time
ENV_FILE = "/opt/data/.env"

GROQ_KEY = ""
ADMIN_USERS = set()
try:
    with open(ENV_FILE) as f:
        for line in f:
            m = re.match(r"^GROQ_API_KEY=(.+)$", line.strip())
            if m:
                GROQ_KEY = m.group(1).strip()
                continue
            m = re.match(r"^FOKUS_ADMIN=(.+)$", line.strip())
            if m:
                # comma separated usernames that can see engine internals
                ADMIN_USERS = {u.strip().lower() for u in m.group(1).split(",") if u.strip()}
except FileNotFoundError:
    pass

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
MODEL = "openai/gpt-oss-20b"
SESSION_DAYS = 30


# ---- storage: sqlite, one connection per request (thread safe by construction)
@contextmanager
def db():
    # commits when the block ends, rolls back when it raises, and always closes
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init_db():
    with db() as c:
        c.execute("""CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at REAL NOT NULL,
            is_admin INTEGER NOT NULL DEFAULT 0)""")
        # migration: older users tables get the admin flag column
        ucols = {r[1] for r in c.execute("PRAGMA table_info(users)")}
        if "is_admin" not in ucols:
            c.execute("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0")
        # migration: the recovery code, null for accounts made before there was one
        if "recovery_hash" not in ucols:
            c.execute("ALTER TABLE users ADD COLUMN recovery_hash TEXT")
        # admin accounts come from the FOKUS_ADMIN env var (comma separated)
        for name in ADMIN_USERS:
            c.execute("UPDATE users SET is_admin = 1 WHERE username = ?", (name,))
        c.execute("""CREATE TABLE IF NOT EXISTS counters (
            name TEXT PRIMARY KEY,
            value INTEGER NOT NULL)""")
        c.execute("""CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            expires_at REAL NOT NULL)""")
        c.execute("""CREATE TABLE IF NOT EXISTS roadmaps (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            topic TEXT NOT NULL,
            modules TEXT NOT NULL,
            created_at REAL NOT NULL)""")
        # migration: older rows get a null trace column
        cols = {r[1] for r in c.execute("PRAGMA table_info(roadmaps)")}
        if "trace" not in cols:
            c.execute("ALTER TABLE roadmaps ADD COLUMN trace TEXT")
        # migration: the icon and colour a learner picked, null until then
        if "look" not in cols:
            c.execute("ALTER TABLE roadmaps ADD COLUMN look TEXT")


# ---- passwords: scrypt with a random salt, constant-time compare
def hash_password(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2 ** 14, r=8, p=1)
    return f"{salt.hex()}${digest.hex()}"


def verify_password(password, stored):
    try:
        salt_hex, digest_hex = stored.split("$", 1)
        digest = hashlib.scrypt(password.encode(),
                                salt=bytes.fromhex(salt_hex), n=2 ** 14, r=8, p=1)
        return hmac.compare_digest(digest.hex(), digest_hex)
    except Exception:
        return False


# ---- recovery codes: the only way back in without the password. like the password,
# only a hash is kept, so a code is shown once and never again
CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # nothing that looks like something else


def plain_code(code):
    # typed with or without the dashes, in any case
    return re.sub(r"[^A-Z0-9]", "", str(code).upper())


def new_recovery_code(c, user_id):
    # replaces the code before it
    code = "-".join("".join(secrets.choice(CODE_LETTERS) for _ in range(4)) for _ in range(4))
    c.execute("UPDATE users SET recovery_hash = ? WHERE id = ?", (hash_password(plain_code(code)), user_id))
    return code


def find_user(c, username):
    # a phone likes to start with a capital. the exact name goes first, because
    # older accounts can differ in nothing but their capitals
    rows = c.execute("SELECT * FROM users WHERE username = ? COLLATE NOCASE", (username,)).fetchall()
    return next((r for r in rows if r["username"] == username), rows[0] if len(rows) == 1 else None)


# ---- sessions: opaque token in an HttpOnly cookie, row per session in sqlite
def create_session(user_id):
    token = secrets.token_urlsafe(32)
    with db() as c:
        c.execute("DELETE FROM sessions WHERE expires_at < ?", (time.time(),))
        c.execute("INSERT INTO sessions VALUES (?,?,?)",
                  (token, user_id, time.time() + SESSION_DAYS * 86400))
    return token


def session_user(request):
    # pull the cookie header, find fokus_session, look up a live session row
    cookie = request.headers.get("Cookie", "")
    token = ""
    for part in cookie.split(";"):
        if part.strip().startswith("fokus_session="):
            token = part.strip().split("=", 1)[1]
    if not token:
        return None
    with db() as c:
        row = c.execute(
            "SELECT u.id, u.username, u.created_at, u.is_admin, u.recovery_hash IS NOT NULL AS has_recovery FROM sessions s "
            "JOIN users u ON u.id = s.user_id "
            "WHERE s.token = ? AND s.expires_at > ?", (token, time.time())).fetchone()
    return dict(row) if row else None


def delete_session(request):
    cookie = request.headers.get("Cookie", "")
    for part in cookie.split(";"):
        if part.strip().startswith("fokus_session="):
            with db() as c:
                c.execute("DELETE FROM sessions WHERE token = ?",
                          (part.strip().split("=", 1)[1],))


# ---- rate limits: ai calls per ip + global daily cap, auth attempts tighter
AI_WINDOW, AI_MAX = 600, 20
AUTH_WINDOW, AUTH_MAX = 3600, 15
GLOBAL_DAY, GLOBAL_MAX = 86400, 300
_ai_hits = defaultdict(deque)
_auth_hits = defaultdict(deque)
_global_hits = deque()


def rate_ok(bucket_map, key, window, limit):
    now = time.time()
    q = bucket_map[key]
    while q and q[0] < now - window:
        q.popleft()
    if len(q) >= limit:
        return False
    q.append(now)
    return True


def ai_allowed(ip):
    if not rate_ok(_ai_hits, ip, AI_WINDOW, AI_MAX):
        return False
    now = time.time()
    while _global_hits and _global_hits[0] < now - GLOBAL_DAY:
        _global_hits.popleft()
    if len(_global_hits) >= GLOBAL_MAX:
        return False
    _global_hits.append(now)
    return True


# ---- new roadmaps that can still be cancelled. the browser names every run, and
# (user id, run) leads to CANCELLED, or to the id of the roadmap once it is saved
CANCELLED = "cancelled"
RUNS_KEPT = 500
_runs = OrderedDict()
_runs_lock = threading.Lock()


def note_run(key, state):
    # call with the lock held. the oldest runs are long over and go first
    _runs[key] = state
    while len(_runs) > RUNS_KEPT:
        _runs.popitem(last=False)


def is_cancelled(key):
    with _runs_lock:
        return _runs.get(key) == CANCELLED


# ---- outbound http helper (no deps)
def http_json(url, payload=None, headers=None, timeout=45):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method="POST" if data else "GET")
    req.add_header("Content-Type", "application/json")
    # groq + wikipedia both 403 the default python-urllib user-agent
    req.add_header("User-Agent", "fokus-demo/1.0 (gateway hosted; contact via funnel)")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


# ---- wikipedia research: search once, then intro extracts in one request
def wiki_research(query, n=3):
    try:
        s = http_json(
            "https://en.wikipedia.org/w/api.php?"
            + urllib.parse.urlencode(
                {"action": "query", "list": "search", "srsearch": query,
                 "srlimit": n, "format": "json"}),
            timeout=6)
        titles = [r["title"] for r in s["query"]["search"]]
        if not titles:
            return []
        e = http_json(
            "https://en.wikipedia.org/w/api.php?"
            + urllib.parse.urlencode(
                {"action": "query", "prop": "extracts", "exintro": 1,
                 "explaintext": 1, "format": "json", "redirects": 1,
                 "titles": "|".join(titles)}),
            timeout=6)
        out = []
        for p in e["query"]["pages"].values():
            text = (p.get("extract") or "")[:600]
            if text:
                out.append({"title": p["title"], "text": text,
                            "url": "https://en.wikipedia.org/wiki/"
                                   + urllib.parse.quote(p["title"].replace(" ", "_"))})
        return out[:n]
    except Exception:
        return []


# ---- llm telemetry: every groq call logs tokens, latency, tok/s
# (filled during a generation, drained by the agent pipeline below).
# one list per thread, so two people generating at once never mix their traces
class _LlmCalls(threading.local):
    def __init__(self):
        self.items = []


LLM_CALLS = _LlmCalls()

# indicative groq pricing per million tokens (we ride the free tier,
# but cost-per-request is a first-class metric in the ui)
COST_IN, COST_OUT = 0.05, 0.10


def groq_chat(messages, max_tokens=1400, retries=2):
    # no response_format: groq's json_object validation chokes on gpt-oss
    # reasoning output intermittently, so we parse the text defensively.
    # the model sometimes answers in prose instead of json, and the free tier
    # returns 429 on bursts, so retry both before surfacing an error.
    last = None
    for attempt in range(retries + 1):
        try:
            return _groq_once(messages, max_tokens)
        except ValueError as e:
            # prose instead of json: nudge it harder and try again
            last = e
            messages = messages + [{"role": "user",
                                    "content": "Output only a JSON object, nothing else."}]
        except urllib.error.HTTPError as e:
            last = e
            if e.code not in (429, 500, 502, 503):
                raise
            time.sleep(2 + attempt * 3)
    raise last


def _groq_once(messages, max_tokens=1400):
    t0 = time.time()
    r = http_json(GROQ_URL,
                  payload={"model": MODEL,
                           "messages": messages,
                           "temperature": 0.7,
                           "max_tokens": max_tokens},
                  headers={"Authorization": "Bearer " + GROQ_KEY},
                  timeout=45)
    dt = max(time.time() - t0, 0.001)
    u = r.get("usage") or {}
    LLM_CALLS.items.append({"model": MODEL,
                            "ms": int(dt * 1000),
                            "prompt_tokens": u.get("prompt_tokens", 0),
                            "completion_tokens": u.get("completion_tokens", 0),
                            "tps": round(u.get("completion_tokens", 0) / dt, 1)})
    text = r["choices"][0]["message"]["content"].strip()
    # strip markdown fences, take the outermost {...} block
    text = re.sub(r"^```(json)?|```$", "", text, flags=re.MULTILINE).strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no json object in model output")
    return json.loads(text[start:end + 1])


def research_block(sources):
    if not sources:
        return "(no research found, use your own knowledge)"
    return " ".join(f'[Wikipedia: {s["title"]}] {s["text"]}' for s in sources)


# ---- ai generation: an explicit agent pipeline
# researcher (wikipedia) -> builder (llm writes 5 to 12 modules) -> validator
# (checks the contract, triggers one rebuild if the model stopped short).
# each stage is timed and its llm calls recorded, so every roadmap row
# carries a granular trace: per-call tokens, tok/s and wall time.
def generate_modules(topic):
    trace = {"model": MODEL, "agents": []}
    state = {}

    def stage(name, fn):
        # run one agent, drain the llm calls it made into its trace entry
        LLM_CALLS.items = []
        t0 = time.time()
        out = fn()
        trace["agents"].append({"agent": name,
                                "ms": int((time.time() - t0) * 1000),
                                "calls": list(LLM_CALLS.items)})
        return out

    def research():
        state["sources"] = wiki_research(topic)
        return state["sources"]

    def build():
        base_prompt = (
            'Create a JSON object {"modules": array of items}. '
            'Decide how many items the topic genuinely needs: a broad field may need 12, '
            'a narrow skill may need 5. Between 5 and 12, sized to the real scope, never padded. '
            'Each item: {"title": a stage name of max 6 words, '
            '"content": 2 sentences, what to learn at this stage and why it matters}. '
            f'Topic: "{topic}". '
            'Sequence from complete beginner to advanced, titles specific to this topic. '
            f'Wikipedia research to ground it: {research_block(state["sources"])}')
        state["msgs"] = [
            {"role": "system",
             "content": "You design beginner-to-advanced learning roadmaps. Output strict JSON only, no prose."},
            {"role": "user", "content": base_prompt}]
        return groq_chat(state["msgs"], max_tokens=4000).get("modules", [])

    def validate(mods):
        # validator: keep the model's own module count, rebuild only if unusable
        count = len(mods) if isinstance(mods, list) else 0
        if 5 <= count <= 12:
            return mods
        state["msgs"].append(
            {"role": "user",
             "content": f"Return the full roadmap as JSON. Your previous answer had {count} modules; it needs between 5 and 12, sized to the topic."})
        # a second answer that is still too long keeps its first twelve modules
        return (groq_chat(state["msgs"], max_tokens=4000).get("modules") or [])[:12]

    sources = stage("Researcher", research)
    mods = stage("Builder", build)
    mods = stage("Validator", lambda: validate(mods))
    modules = [{"title": str(m.get("title", ""))[:60],
                "content": str(m.get("content", ""))[:400],
                "fullContent": None, "done": False}
               for m in mods if isinstance(m, dict)]
    return modules, [{"title": s["title"], "url": s["url"]} for s in sources], trace


def trace_totals(trace):
    # roll a trace up into llm-native totals: calls, tokens, tok/s, cost
    if not trace:
        return {"calls": 0, "prompt_tokens": 0, "completion_tokens": 0,
                "tokens": 0, "ms": 0, "tps": 0, "cost_usd": 0}
    calls = [c for a in trace["agents"] for c in a["calls"]]
    pin = sum(c["prompt_tokens"] for c in calls)
    pout = sum(c["completion_tokens"] for c in calls)
    ms = sum(c["ms"] for c in calls)
    return {"calls": len(calls),
            "prompt_tokens": pin, "completion_tokens": pout, "tokens": pin + pout,
            "ms": ms,
            "tps": round(pout / max(ms / 1000, 0.001), 1),
            "cost_usd": round((pin * COST_IN + pout * COST_OUT) / 1e6, 6)}


def generate_detail(topic, title, index):
    # a module title plus topic can miss on wikipedia search. fall back to the
    # topic alone so the guide keeps its grounding and its sources
    sources = wiki_research(f"{topic} {title}", n=2) or wiki_research(topic, n=2)
    data = groq_chat([
        {"role": "system",
         "content": "You write focused study guides. Output strict JSON only, no prose."},
        {"role": "user",
         "content":
             'Create a JSON object {"content": one string}. The string: a 150-220 word '
             'free-form study guide for module ' + str(index) + f' ("{title}") of a learning path on "{topic}". '
             'Write it as 2-3 natural flowing paragraphs, like a friendly tutor explaining the module. '
             'Weave in the key concepts and one common beginner mistake inside the paragraphs. '
             'Strictly no bullet points, no numbered lists, no headings, no markdown. '
             'Also include "worked", a fully worked example of the core skill of this stage: '
             '{"setup": the concrete situation in one line, "steps": [3 to 5 short numbered actions, '
             'each one sentence, concrete and specific to the topic], "result": what the learner ends '
             'up with, one sentence, "watchout": the specific mistake people make at one of these '
             'steps, one sentence}. The example must be something the learner could actually do right '
             'now at this level, not a summary of the idea. '
             f'Wikipedia research: {research_block(sources)}'},
    ], max_tokens=6000)  # gpt-oss spends ~1.5k on reasoning before any output
    worked = data.get("worked") if isinstance(data.get("worked"), dict) else None
    if worked:
        raw_steps = [str(x).strip() for x in (worked.get("steps") or [])][:5]
        # the ui numbers the steps itself, so drop any "1." / "1)" the model adds
        steps = [re.sub(r"^\s*\d+\s*[.)]\s*", "", x) for x in raw_steps]
        worked = {"setup": str(worked.get("setup", "")).strip()[:300],
                  "steps": [x[:240] for x in steps if x],
                  "result": str(worked.get("result", "")).strip()[:300],
                  "watchout": str(worked.get("watchout", "")).strip()[:300]}
        if len(worked["steps"]) < 2:
            worked = None
    content = str(data.get("content", "")).strip()
    if len(content.split()) < 60:
        raise ValueError("the guide came back empty or cut short")
    return {
        "v": 3,
        "content": content,
        "worked": worked,
        "sources": [{"title": s["title"], "url": s["url"]} for s in sources],
    }


def generate_quiz(topic, title, index, guide="", watched=None):
    # a check sized to the module: what the guide actually covered decides how many
    # targeted questions there are, and they must span recall, application and a trap
    guide_block = (guide or "")[:2600] if guide else ""
    data = groq_chat([
        {"role": "system",
         "content": "You write targeted comprehension checks. Output strict JSON only, no prose."},
        {"role": "user",
         "content":
             'Create a JSON object {"questions": [...]} checking whether someone really '
             f'understood module {index} ("{title}") of a learning path on "{topic}". '
             'Decide the count from the material: pick the number needed to cover every distinct '
             'concept in the guide, between 3 and 5. Do not pad, do not repeat a concept. '
             'Each question must be targeted at a specific idea, not general trivia, and across '
             'the set cover at least one of these kinds: '
             '{"kind": "recall", ...} remembering a definition or term; '
             '{"kind": "apply", ...} using the idea in a situation they have not seen; '
             '{"kind": "trap", ...} a common beginner mistake stated so the wrong answer looks tempting. '
             'Each item: {"q": the question, "kind": one of recall/apply/trap, '
             '"concept": the specific idea it tests (3-6 words), "options": [4 short answers], '
             '"answer": index of the correct option (0-3), "why": one sentence a learner learns something from, explaining why the right answer is right rather than just naming the concept. '
             'Never refer to an option by its letter or position. '
             'Exactly one option is correct, the others plausible but wrong. '
             'Keep every option under 90 characters, plain text, no markdown. '
             + (f"Study guide the learner just read: {guide_block}" if guide_block
                else "Write questions that test the module scope stated above.")
             + (" Videos they watched: " + "; ".join(watched[:3]) +
                ". Cover the concepts those videos and the guide share; if a concept is only "
                "in the videos, test that too, so the check matches what they actually saw."
                if watched else "")},
    ], max_tokens=4000)  # reasoning + up to five questions
    out = []
    for q in (data.get("questions") or [])[:6]:
        if not isinstance(q, dict):
            continue
        opts = [str(o).strip() for o in (q.get("options") or [])][:4]
        try:
            ans = int(q.get("answer", -1))
        except Exception:
            ans = -1
        text = str(q.get("q", "")).strip()
        kind = str(q.get("kind", "")).strip().lower()
        if kind not in ("recall", "apply", "trap"):
            kind = "recall"
        if len(opts) == 4 and 0 <= ans < 4 and text:
            # models like to put the right answer first, so the order is drawn here
            order = random.sample(range(4), 4)
            opts, ans = [opts[i] for i in order], order.index(ans)
            out.append({"q": text, "kind": kind,
                        "concept": str(q.get("concept", "")).strip()[:60],
                        "options": opts, "answer": ans,
                        "why": str(q.get("why", "")).strip()})
    # 3 to 5 questions, and the pass mark is two thirds of whatever was asked
    out = out[:5]
    if len(out) < 3:
        raise ValueError("fewer than three usable questions")
    return {"v": 2, "questions": out, "pass": max(2, -(-len(out) * 2 // 3))}


# ---- youtube: scrape the results page (no key needed), verify via oembed
def youtube_videos(query, want=3):
    try:
        req = urllib.request.Request(
            "https://www.youtube.com/results?"
            + urllib.parse.urlencode({"search_query": query}),
            headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0",
                     "Accept-Language": "en-US,en;q=0.9"})
        with urllib.request.urlopen(req, timeout=8) as r:
            html = r.read().decode("utf-8", "ignore")
        # pull the fields out of each videoRenderer block
        out, seen = [], set()
        for chunk in html.split('"videoRenderer":{')[1:]:
            block = chunk[:3000]
            vid = re.search(r'"videoId":"([\w-]{11})"', block)
            title = re.search(r'"title":\{"runs":\[\{"text":"([^"]{2,120})"', block)
            channel = re.search(r'"ownerText":\{"runs":\[\{"text":"([^"]{1,60})"', block)
            length = re.search(r'"lengthText":\{[^}]*"simpleText":"([\d:]+)"', block)
            if not (vid and title) or vid.group(1) in seen:
                continue
            # skip shorts when the duration is known (under 2 minutes)
            if length:
                secs = sum(int(p) * 60 ** i for i, p in enumerate(reversed(length.group(1).split(":"))))
                if secs < 120:
                    continue
            seen.add(vid.group(1))
            out.append({"id": vid.group(1), "title": title.group(1),
                        "channel": channel.group(1) if channel else "",
                        "length": length.group(1) if length else ""})
            if len(out) >= want + 4:
                break
        # rank by title overlap with the stage, so a same-name-but-wrong-topic video
        # does not ride in on search position alone
        words = {w.lower() for w in re.findall(r"[a-z]{4,}", query)}
        def score(v):
            t = {w.lower() for w in re.findall(r"[a-z]{4,}", v.get("title", ""))}
            return len(words & t)
        out.sort(key=score, reverse=True)
        out = [v for v in out if score(v) > 0] or out

        # verify each candidate really exists (and drop dead/embed-blocked ones)
        verified = []
        for v in out:
            if len(verified) >= want:
                break
            try:
                o = http_json("https://www.youtube.com/oembed?"
                              + urllib.parse.urlencode(
                                  {"url": f"https://www.youtube.com/watch?v={v['id']}",
                                   "format": "json"}), timeout=6)
                v["title"] = str(o.get("title", v["title"]))[:110]
                v["channel"] = str(o.get("author_name", v["channel"]))[:60]
                verified.append(v)
            except Exception:
                continue
        return verified
    except Exception:
        return []


def course_links(topic, title):
    # deterministic deep links to real platform searches: always valid, never fabricated
    q = urllib.parse.quote_plus(f"{topic} {title}")
    return [
        {"name": f"{title} courses", "platform": "Coursera",
         "url": f"https://www.coursera.org/search?query={urllib.parse.quote_plus(title)}"},
        {"name": f"{title} courses", "platform": "Udemy",
         "url": f"https://www.udemy.com/courses/search/?q={urllib.parse.quote_plus(title)}"},
        {"name": f"{title} lessons", "platform": "Khan Academy",
         "url": f"https://www.khanacademy.org/search?page_search_query={urllib.parse.quote_plus(title)}"},
        {"name": f"free {title} tutorials", "platform": "freeCodeCamp",
         "url": f"https://www.freecodecamp.org/news/search?query={urllib.parse.quote_plus(title)}"},
        {"name": f"more videos on {title}", "platform": "YouTube",
         "url": f"https://www.youtube.com/results?search_query={q}"},
    ]



# ---- topic gate: algorithmic nonsense detection before spending an ai call
QWERTY_RUNS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890"]
ACRONYM_OK = {"html", "css", "sql", "tsql", "php", "api", "aws", "gcp", "seo", "ui",
              "ux", "csv", "json", "xml", "http", "tcp", "ip", "os", "db", "oop",
              "ml", "ai", "js", "ts", "c", "go", "r", "k8s", "npm", "ci", "cd"}
VOWELS = set("aeiouy")


def shannon_entropy(s):
    if not s:
        return 0.0
    freq = {c: s.count(c) for c in set(s)}
    n = len(s)
    return -sum((f / n) * __import__("math").log2(f / n) for f in freq.values())


def token_nonsense(tok):
    # returns a score; >= 3 means this token is likely key spam
    import math, re as _re
    score = 0
    t = tok.lower()
    alpha = [c for c in t if c.isalpha()]
    # long runs along a keyboard row (either direction)
    for row in QWERTY_RUNS:
        for i in range(len(row) - 3):
            frag = row[i:i + 4]
            if frag in t or frag[::-1] in t:
                score += 3
                break
    # same character repeated 4+ times
    if _re.search(r"(.)\1{3,}", t):
        score += 2
    # periodic repeats like ababab / abcabcabc
    for p in (1, 2, 3):
        if len(t) >= p * 3 and t == t[:p] * (len(t) // p):
            score += 3
            break
    # very low character entropy
    if len(alpha) >= 6 and shannon_entropy(t) < 2.3:
        score += 2
    # consonant soup: real English needs vowels (tech acronyms excepted)
    if len(alpha) >= 4 and not (set(alpha) & VOWELS) and t not in ACRONYM_OK:
        score += 3
    return score


def wiki_corroborates(topic):
    # does wikipedia know this topic? fuzzy search returns junk for gibberish,
    # so require a returned title to actually share the query as a word/substring
    try:
        r = http_json(
            "https://en.wikipedia.org/w/api.php?"
            + urllib.parse.urlencode(
                {"action": "query", "list": "search", "srsearch": topic,
                 "srlimit": 5, "format": "json"}), timeout=6)
        q = topic.lower()
        for item in r["query"]["search"]:
            title = item["title"].lower()
            if q in title or title in q:
                return True
            # any full word of the query appearing in a title counts
            if any(w in title for w in q.split() if len(w) >= 3):
                return True
        return False
    except Exception:
        return True  # wiki unreachable: never block a maybe-real topic on a network error


def topic_check(topic):
    # returns (ok, suggestions) — suggestions come from wikipedia on the
    # most real-looking word, so "pythonsdfg" can still rescue "python"
    tokens = [t for t in re.split(r"[^A-Za-z0-9+#]+", topic.lower()) if t]
    scored = [(token_nonsense(t), t) for t in tokens]
    total = sum(s for s, _ in scored)
    ok = total < 3
    if total == 2:
        # borderline (e.g. low-entropy "hjhdhdehe" or repeat-y "banana"):
        # let wikipedia decide — real words have articles, key spam does not
        ok = wiki_corroborates(topic)
    suggestions = []
    if not ok:
        # pick the longest token that itself looks sane and has a vowel
        candidates = sorted((t for s, t in scored if s == 0 and set(t) & VOWELS),
                            key=len, reverse=True)
        if not candidates:
            # key spam glued onto a real word ("pythonsdfg"): probe prefixes
            longest = max((t for _, t in scored), key=len, default="")
            probes = [longest[:max(4, int(len(longest) * f))]
                      for f in (0.8, 0.6, 0.45)]
            candidates = list(dict.fromkeys(probes))
        for cand in candidates[:2]:
            try:
                r = http_json(
                    "https://en.wikipedia.org/w/api.php?"
                    + urllib.parse.urlencode(
                        {"action": "query", "list": "search", "srsearch": cand,
                         "srlimit": 4, "format": "json"}), timeout=6)
                seen = set()
                for item in r["query"]["search"]:
                    title = item["title"]
                    if ":" in title or title.lower() in seen:
                        continue
                    seen.add(title.lower())
                    suggestions.append(title)
                    if len(suggestions) >= 3:
                        break
            except Exception:
                pass
            if suggestions:
                break
    return ok, suggestions


def llm_topic_check(topic):
    # real word != learnable subject: a tiny judge call separates
    # "guitar" (learnable) from "banana" (a fruit, not a course)
    data = groq_chat([
        {"role": "system",
         "content": "You decide whether topics are learnable. Output strict JSON only."},
        {"role": "user",
         "content":
             'Would "' + topic + '" work as the subject of a structured learning roadmap: '
             'a skill, craft, art, sport, language, field of study, or discipline someone '
             'can practice and improve at? Answer as JSON {"ok": true/false, '
             '"suggestions": array of up to 3 strings}. If not ok, suggestions are nearby '
             'learnable topics the person might have meant (e.g. "banana" -> '
             '["baking", "fruit carving", "nutrition basics"]). If ok, suggestions is [].'},
    ], max_tokens=300)
    return bool(data.get("ok")), [str(s)[:60] for s in data.get("suggestions", [])][:3]


def bump_counter(name, by=1):
    with db() as c:
        c.execute("INSERT INTO counters (name, value) VALUES (?,?) "
                  "ON CONFLICT(name) DO UPDATE SET value = value + excluded.value",
                  (name, by))


def _agent_averages(rows):
    # mean wall time per pipeline agent across all traced roadmaps
    agg = {}
    for r in rows:
        if not r["trace"]:
            continue
        for a in json.loads(r["trace"]).get("agents", []):
            name = a["agent"].capitalize()
            e = agg.setdefault(name, [0, 0])
            e[0] += a["ms"]; e[1] += 1
    return agg


def roadmap_json(row, admin=False):
    # engine internals (trace + totals) only ship to admin accounts
    trace = json.loads(row["trace"]) if row["trace"] else None
    return {"id": row["id"], "topic": row["topic"],
            "createdAt": row["created_at"],
            "look": json.loads(row["look"]) if row["look"] else None,
            "modules": json.loads(row["modules"]),
            "trace": trace if admin else None,
            "traceTotals": trace_totals(trace) if admin else None}


def roadmap_summary(row):
    modules = json.loads(row["modules"])
    next_index = next((i for i, m in enumerate(modules) if not m.get("done")), None)
    next_mod = modules[next_index]["title"] if next_index is not None else None
    return {"id": row["id"], "topic": row["topic"],
            "createdAt": row["created_at"],
            "look": json.loads(row["look"]) if row["look"] else None,
            "total": len(modules),
            "done": sum(1 for m in modules if m.get("done")),
            "next": next_mod,
            "nextIndex": next_index,
            "lastDone": max((m.get("doneAt") or 0 for m in modules), default=0) or None}


def load_owned(c, user_id, roadmap_id):
    row = c.execute("SELECT * FROM roadmaps WHERE id = ? AND user_id = ?",
                    (roadmap_id, user_id)).fetchone()
    return row


def is_usable(field, value):
    # a stored answer worth serving again. anything else is generated afresh
    if not value:
        return False
    if field == "detail":
        return (value.get("v") or 0) >= 2 and bool(value.get("content"))
    if field == "quiz":
        questions = value.get("questions") or []
        return len(questions) >= max(2, value.get("pass") or 2)
    return bool(value.get("videos"))  # resources


def update_module(user_id, roadmap_id, index, change):
    # read, change one module and write back inside one write transaction. a guide takes
    # seconds to generate, so writing back the copy read before it would undo anything the
    # learner did meanwhile
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        row = load_owned(c, user_id, roadmap_id)
        if not row:
            return None
        modules = json.loads(row["modules"])
        change(modules[index])
        c.execute("UPDATE roadmaps SET modules = ? WHERE id = ?",
                  (json.dumps(modules), roadmap_id))
        return load_owned(c, user_id, roadmap_id)


# ---- daily review: the questions of finished modules come back after longer and longer breaks
DAY = 86400
REVIEW_DAYS = (1, 3, 7, 14, 30, 60)
REVIEW_SIZE = 10  # one sitting, so a long absence never ends in a wall of questions


def review_state(module, number):
    # a question is first asked the day after its module was finished
    saved = (module.get("reviews") or {}).get(str(number))
    return saved or {"step": 0, "due": (module.get("doneAt") or 0) + REVIEW_DAYS[0] * DAY}


def local_day(ts, offset):
    # the number of the learner's own calendar day, so a question answered late in the
    # evening is ready the next morning and not only the next evening
    return int((ts + offset * 60) // DAY)


def review_questions(rows, offset, now):
    # every question of every finished module, with the day it is due
    found = []
    for row in rows:
        for index, module in enumerate(json.loads(row["modules"])):
            quiz = module.get("quiz")
            if not module.get("done") or not is_usable("quiz", quiz):
                continue
            for number, q in enumerate(quiz["questions"]):
                day = local_day(review_state(module, number)["due"], offset)
                found.append((day, number, {
                    "roadmapId": row["id"], "topic": row["topic"], "index": index,
                    "module": module["title"], "question": number, "q": q["q"],
                    "options": q["options"], "answer": q["answer"], "why": q.get("why", "")}))
    # the longest overdue first, and modules mixed within a day
    found.sort(key=lambda f: (f[0], f[1]))
    today = local_day(now, offset)
    due = [f[2] for f in found if f[0] <= today]
    later = [f[0] for f in found if f[0] > today]
    return {"due": len(due),
            "modules": len({(q["roadmapId"], q["index"]) for q in due}),
            "questions": due[:REVIEW_SIZE],
            "nextDay": time.strftime("%Y-%m-%d", time.gmtime(later[0] * DAY)) if later else None,
            "nextCount": later.count(later[0]) if later else 0}


def grade_review(module, number, picked, offset, now):
    # moves one question along its breaks. a question that is not due stays where it is,
    # so sending the same answer twice counts once
    state = review_state(module, number)
    right = picked == module["quiz"]["questions"][number]["answer"]
    if local_day(state["due"], offset) <= local_day(now, offset):
        step = min(state["step"] + 1, len(REVIEW_DAYS) - 1) if right else 0
        module.setdefault("reviews", {})[str(number)] = {
            "step": step, "due": now + REVIEW_DAYS[step] * DAY}
    return right


# ---- request handler
MAX_BODY = 64 * 1024


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST, **kwargs)

    def log_message(self, fmt, *args):
        pass  # keep quiet, no keys, users, or topics in logs

    def client_ip(self):
        return self.headers.get("X-Forwarded-For", self.client_address[0]).split(",")[0].strip()

    def _json(self, code, obj, set_cookie=None):
        body = json.dumps(obj).encode()
        with self.page_may_close():
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            if set_cookie is not None:
                self.send_header("Set-Cookie", set_cookie)
            self.end_headers()
            self.wfile.write(body)

    @contextmanager
    def page_may_close(self):
        # the browser closed the page before the answer arrived, nobody is left to tell
        try:
            yield
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True

    def _cookie(self, token):
        return (f"fokus_session={token}; Path=/; Max-Age={SESSION_DAYS * 86400}; "
                "HttpOnly; SameSite=Lax; Secure")

    def _clear_cookie(self):
        return "fokus_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure"

    def _read_body(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if not 0 <= length <= MAX_BODY:
                return None
            return json.loads(self.rfile.read(length) or b"{}")
        except Exception:
            return None

    # ---- routing ---------------------------------------------------------
    def do_POST(self):
        return self.answer(self.route_post)

    def do_DELETE(self):
        # deletes share the post routing, they just carry no body
        self._delete = True
        return self.answer(self.route_post)

    def do_GET(self):
        return self.answer(self.route_get)

    def answer(self, route):
        # a crash must still answer with json, or the browser reports it as being offline
        try:
            return route()
        except Exception:
            # log the real traceback, the browser only sees a generic 500
            self.log_error_to_file()
            try:
                return self._json(500, {"error": "Something went wrong on our side. Try again in a moment."})
            except Exception:
                pass

    def log_error_to_file(self):
        try:
            with open(os.path.join(BASE, "fokus-error.log"), "a") as f:
                f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + "-" * 40 + "\n")
                traceback.print_exc(file=f)
        except Exception:
            pass

    def route_post(self):
        path = self.strip_prefix(self.path.split("?")[0]).rstrip("/")
        if getattr(self, "_delete", False):
            body = {}
            m = re.fullmatch(r"/api/roadmaps/(\d+)", path)
            if m:
                return self.handle_delete_user(m.group(1))
            return self._json(404, {"error": "not found"})
        body = self._read_body()
        if body is None:
            return self._json(400, {"error": "bad json"})

        # auth endpoints (no session needed, tighter rate limit)
        if path in ("/api/auth/register", "/api/auth/login", "/api/auth/reset"):
            if not rate_ok(_auth_hits, self.client_ip(), AUTH_WINDOW, AUTH_MAX):
                return self._json(429, {"error": "There were too many attempts from here. Wait an hour and try again."})
            return self.handle_reset(body) if path.endswith("reset") else self.handle_auth(path, body)

        # everything below needs a logged-in user
        user = session_user(self)
        if not user:
            return self._json(401, {"error": "not signed in"})
        if path == "/api/auth/logout":
            delete_session(self)
            return self._json(200, {"ok": True}, set_cookie=self._clear_cookie())
        if path == "/api/recovery-code":
            return self.handle_recovery_code(user, body)
        if path == "/api/validate-topic" and isinstance(body.get("topic"), str):
            # nonsense gate: algorithmic check, no ai cost
            ok, suggestions = topic_check(str(body.get("topic", "")))
            return self._json(200, {"ok": ok, "suggestions": suggestions})
        if path == "/api/roadmaps" and isinstance(body.get("topic"), str):
            # strictly-admin: admins manage the instance, they don't learn
            if user["is_admin"]:
                return self._json(403, {"error": "Admin accounts manage the instance, not learn in it"})
            return self.handle_create(user, body)
        if path == "/api/roadmaps/cancel" and isinstance(body.get("run"), str):
            return self.handle_cancel(user, body["run"][:64])
        if path == "/api/review":
            return self.handle_review(user, body)
        m = re.fullmatch(r"/api/roadmaps/(\d+)/(toggle|detail|resources|quiz)", path)
        if m:
            return self.handle_module(user, int(m.group(1)), m.group(2), body)
        m = re.fullmatch(r"/api/roadmaps/(\d+)/look", path)
        if m:
            return self.handle_look(user, int(m.group(1)), body)
        m = re.fullmatch(r"/api/roadmaps/(\d+)", path)
        if m:
            return self.handle_delete(user, int(m.group(1)))
        return self._json(404, {"error": "not found"})

    def route_get(self):
        path = self.strip_prefix(self.path.split("?")[0]).rstrip("/")
        if path == "/api/me":
            user = session_user(self)
            if not user:
                return self._json(401, {"error": "not signed in"})
            return self._json(200, {"username": user["username"],
                                    "createdAt": user["created_at"],
                                    "isAdmin": bool(user["is_admin"]),
                                    "hasRecovery": bool(user["has_recovery"])})
        if path == "/api/roadmaps":
            user = session_user(self)
            if not user:
                return self._json(401, {"error": "not signed in"})
            with db() as c:
                rows = c.execute(
                    "SELECT * FROM roadmaps WHERE user_id = ? ORDER BY created_at DESC",
                    (user["id"],)).fetchall()
            return self._json(200, [roadmap_summary(r) for r in rows])
        m = re.fullmatch(r"/api/roadmaps/(\d+)", path)
        if m:
            # one full roadmap, so a refresh of /roadmap/<id> restores everything
            user = session_user(self)
            if not user:
                return self._json(401, {"error": "not signed in"})
            with db() as c:
                row = load_owned(c, user["id"], int(m.group(1)))
            if not row:
                return self._json(404, {"error": "This roadmap no longer exists."})
            return self._json(200, roadmap_json(row, admin=bool(user["is_admin"])))
        if path == "/api/review":
            user = session_user(self)
            if not user:
                return self._json(401, {"error": "not signed in"})
            with db() as c:
                rows = c.execute("SELECT id, topic, modules FROM roadmaps WHERE user_id = ?",
                                 (user["id"],)).fetchall()
            return self._json(200, review_questions(rows, self.clock_offset(), time.time()))
        if path == "/api/activity":
            # completion dates for the sidebar calendar: last 35 days per day count
            user = session_user(self)
            if not user:
                return self._json(401, {"error": "not signed in"})
            offset = self.clock_offset()
            days, week, total = {}, 0, None
            # this week starts on the learner's own monday, as the calendar beside it does
            today = int((time.time() + offset * 60) // 86400)  # days since thursday 1 january 1970
            monday = (today - (today + 3) % 7) * 86400 - offset * 60
            with db() as c:
                rows = c.execute("SELECT modules FROM roadmaps WHERE user_id = ?",
                                 (user["id"],)).fetchall()
            for row in rows:
                for mod in json.loads(row["modules"]):
                    ts = mod.get("doneAt")
                    if not ts:
                        continue
                    day = time.strftime("%Y-%m-%d", time.gmtime(ts + offset * 60))
                    days[day] = days.get(day, 0) + 1
                    total = (total or 0) + 1
                    if ts >= monday:
                        week += 1
            return self._json(200, {"days": days, "week": week, "total": total or 0})
        if path == "/api/metrics":
            # llm-native engine metrics rolled up across all roadmaps (admin only)
            user = session_user(self)
            if not user:
                return self._json(401, {"error": "not signed in"})
            if not user["is_admin"]:
                return self._json(403, {"error": "admin only"})
            with db() as c:
                rows = c.execute("SELECT trace FROM roadmaps WHERE user_id = ?",
                                 (user["id"],)).fetchall()
            agg = {"roadmaps": len(rows), "calls": 0, "tokens": 0, "ms": 0, "cost_usd": 0}
            out_toks = 0
            for row in rows:
                if not row["trace"]:
                    continue
                t = trace_totals(json.loads(row["trace"]))
                agg["calls"] += t["calls"]
                agg["tokens"] += t["tokens"]
                agg["ms"] += t["ms"]
                agg["cost_usd"] = round(agg["cost_usd"] + t["cost_usd"], 6)
                out_toks += t["completion_tokens"]
            agg["tps"] = round(out_toks / max(agg["ms"] / 1000, 0.001), 1)
            agg["cost_usd"] = round(agg["cost_usd"], 4)
            return self._json(200, agg)
        if path == "/api/admin/stats":
            # whole-instance stats for the admin dashboard (admin only)
            user = session_user(self)
            if not user:
                return self._json(401, {"error": "not signed in"})
            if not user["is_admin"]:
                return self._json(403, {"error": "admin only"})
            now = time.time()
            week_ago = now - 7 * 86400
            with db() as c:
                users = c.execute("SELECT username, created_at FROM users WHERE is_admin = 0").fetchall()
                rows = c.execute(
                    "SELECT r.topic, r.created_at, r.modules, r.trace, u.username "
                    "FROM roadmaps r JOIN users u ON u.id = r.user_id "
                    "ORDER BY r.created_at DESC").fetchall()
                rejected = c.execute(
                    "SELECT value FROM counters WHERE name = 'gate_rejections'").fetchone()
            modules_total = modules_done = 0
            per_user, per_day = {}, {}
            day0 = time.strftime("%Y-%m-%d", time.gmtime(now - 13 * 86400))
            llm = {"calls": 0, "tokens": 0, "ms": 0, "cost_usd": 0.0, "out_tokens": 0}
            for row in rows:
                mods = json.loads(row["modules"])
                done = sum(1 for m in mods if m.get("done"))
                modules_total += len(mods)
                modules_done += done
                u = per_user.setdefault(row["username"], {"roadmaps": 0, "done": 0, "last": 0.0})
                u["roadmaps"] += 1
                u["done"] += done
                # last activity: newest roadmap or newest module completion
                u["last"] = max(u["last"], row["created_at"])
                for m in mods:
                    if m.get("doneAt"):
                        u["last"] = max(u["last"], m["doneAt"])
                day = time.strftime("%Y-%m-%d", time.gmtime(row["created_at"]))
                if day >= day0:
                    per_day[day] = per_day.get(day, 0) + 1
                if row["trace"]:
                    t = trace_totals(json.loads(row["trace"]))
                    llm["calls"] += t["calls"]
                    llm["tokens"] += t["tokens"]
                    llm["ms"] += t["ms"]
                    llm["cost_usd"] += t["cost_usd"]
                    llm["out_tokens"] += t["completion_tokens"]
            # full 14-day series including zero days
            series = []
            for i in range(13, -1, -1):
                d = time.strftime("%Y-%m-%d", time.gmtime(now - i * 86400))
                series.append({"day": d, "roadmaps": per_day.get(d, 0)})
            top = sorted(per_user.items(), key=lambda kv: -kv[1]["roadmaps"])[:8]
            # tokens per day + avg generation time from traces
            tok_day, gen_ms = {}, []
            for row in rows:
                if row["trace"]:
                    t = trace_totals(json.loads(row["trace"]))
                    gen_ms.append(t["ms"])
                    day = time.strftime("%Y-%m-%d", time.gmtime(row["created_at"]))
                    if day >= day0:
                        tok_day[day] = tok_day.get(day, 0) + t["tokens"]
            token_series = [{"day": d["day"], "tokens": tok_day.get(d["day"], 0)} for d in series]
            first = min((r["created_at"] for r in rows), default=None)
            span_days = max(1, (now - first) / 86400) if first else 14
            # the last fortnight's spend, stretched to 30 days
            recent_cost = sum(trace_totals(json.loads(r["trace"]))["cost_usd"] for r in rows
                              if r["trace"] and r["created_at"] >= now - 14 * 86400)
            month_cost = round(recent_cost / min(span_days, 14) * 30, 4)
            try:
                db_size = os.path.getsize(DB)
            except Exception:
                db_size = 0
            return self._json(200, {
                "users": len(users),
                "newUsersWeek": sum(1 for u in users if u["created_at"] >= week_ago),
                "activeWeek": sum(1 for v in per_user.values() if v["last"] >= week_ago),
                "roadmaps": len(rows),
                "modules": modules_total,
                "modulesDone": modules_done,
                "llm": {"calls": llm["calls"], "tokens": llm["tokens"],
                        "tps": round(llm["out_tokens"] / max(llm["ms"] / 1000, 0.001), 1),
                        "costUsd": round(llm["cost_usd"], 4)},
                "gateRejections": rejected["value"] if rejected else 0,
                "avgGenMs": round(sum(gen_ms) / len(gen_ms)) if gen_ms else 0,
                "lastCreated": max((r["created_at"] for r in rows), default=None),
                "tokenSeries": token_series,
                "models": [{"model": MODEL, "calls": llm["calls"], "tokens": llm["tokens"],
                            "tps": round(llm["out_tokens"] / max(llm["ms"] / 1000, 0.001), 1),
                            "costUsd": round(llm["cost_usd"], 4)}],
                "monthCost": month_cost,
                "dbInfo": {"path": DB, "sizeKb": round(db_size / 1024), "roadmaps": len(rows)},
                "serverStarted": SERVER_STARTED or now,
                "funnel": {"started": len(rows),
                           "touched": sum(1 for r in rows if any(m.get("done") for m in json.loads(r["modules"]))),
                           "finished": sum(1 for r in rows if all(m.get("done") for m in json.loads(r["modules"])) and json.loads(r["modules"]))},
                "completionRate": round(100 * modules_done / modules_total, 1) if modules_total else 0,
                "attention": [{"topic": r["topic"], "owner": r["username"], "ageDays": int((now - r["created_at"]) / 86400)}
                              for r in rows
                              if not any(m.get("done") for m in json.loads(r["modules"])) and now - r["created_at"] > 3 * 86400][:5],
                "slowest": sorted([{"topic": r["topic"],
                                    "ms": trace_totals(json.loads(r["trace"]))["ms"],
                                    "tokens": trace_totals(json.loads(r["trace"]))["tokens"]}
                                   for r in rows if r["trace"]],
                                  key=lambda x: -x["ms"])[:5],
                "agentAverages": (lambda ag: {k: round(v[0] / v[1]) for k, v in ag.items()})((
                    lambda: ({}))() if not rows else _agent_averages(rows)),
                "config": {"admins": sorted(ADMIN_USERS), "sessionDays": SESSION_DAYS,
                           "authRateLimit": AUTH_MAX, "authWindowSeconds": AUTH_WINDOW,
                           "aiPerWindow": AI_MAX, "aiWindowSeconds": AI_WINDOW},
                "series": series,
                "topUsers": [{"username": k, "roadmaps": v["roadmaps"], "done": v["done"]} for k, v in top],
                "recent": [{"topic": r["topic"], "owner": r["username"],
                            "created": r["created_at"],
                            "done": sum(1 for m in json.loads(r["modules"]) if m.get("done")),
                            "total": len(json.loads(r["modules"]))}
                           for r in rows[:8]]})
        m = re.fullmatch(r"/api/admin/(users|roadmaps)", path)
        if m:
            # admin sub-pages: per-user activity and the instance content list
            user = session_user(self)
            if not user:
                return self._json(401, {"error": "not signed in"})
            if not user["is_admin"]:
                return self._json(403, {"error": "admin only"})
            with db() as c:
                users = c.execute("SELECT username, created_at FROM users").fetchall()
                rows = c.execute(
                    "SELECT r.id, r.topic, r.created_at, r.modules, r.trace, u.username "
                    "FROM roadmaps r JOIN users u ON u.id = r.user_id "
                    "ORDER BY r.created_at DESC").fetchall()
            if m.group(1) == "users":
                per = {}
                seen = set()
                for r in rows:
                    mods = json.loads(r["modules"])
                    p = per.setdefault(r["username"],
                                       {"roadmaps": 0, "done": 0, "lastActive": r["created_at"]})
                    p["roadmaps"] += 1
                    p["done"] += sum(1 for x in mods if x.get("done"))
                    if r["username"] not in seen:
                        seen.add(r["username"])
                        p["lastTopic"] = r["topic"]
                    for x in mods:
                        if x.get("doneAt"):
                            p["lastActive"] = max(p["lastActive"], x["doneAt"])
                # per-user completion calendar (last 35 days) for the admin expansion
                for r in rows:
                    p = per.setdefault(r["username"], {"roadmaps": 0, "done": 0, "lastActive": r["created_at"], "days": {}})
                    p.setdefault("days", {})
                    for x in json.loads(r["modules"]):
                        if x.get("doneAt"):
                            day = time.strftime("%Y-%m-%d", time.gmtime(x["doneAt"]))
                            p["days"][day] = p["days"].get(day, 0) + 1
                return self._json(200, [
                    {"username": u["username"], "joined": u["created_at"],
                     **per.get(u["username"], {"roadmaps": 0, "done": 0, "lastActive": None, "days": {}})}
                    for u in users])
            out = []
            for r in rows:
                mods = json.loads(r["modules"])
                t = trace_totals(json.loads(r["trace"])) if r["trace"] else None
                out.append({"id": r["id"], "topic": r["topic"], "owner": r["username"],
                            "created": r["created_at"],
                            "done": sum(1 for x in mods if x.get("done")),
                            "total": len(mods),
                            "genMs": t["ms"] if t else None,
                            "tokens": t["tokens"] if t else None,
                            "hasResources": any(x.get("resources") for x in mods)})
            return self._json(200, out)
        if path.startswith("/api/"):
            return self._json(404, {"error": "not found"})
        with self.page_may_close():
            return super().do_GET()

    # ---- endpoint bodies --------------------------------------------------
    def handle_auth(self, path, body):
        username = str(body.get("username", "")).strip()
        password = str(body.get("password", ""))
        if not re.fullmatch(r"[A-Za-z0-9_]{3,24}", username):
            return self._json(400, {"error": "Your username needs 3 to 24 letters, numbers or underscores."})
        if len(password) < 6:
            return self._json(400, {"error": "Your password needs at least 6 characters."})
        with db() as c:
            if path == "/api/auth/register":
                # OK_x and ok_x would be told apart by nobody
                existing = c.execute("SELECT id FROM users WHERE username = ? COLLATE NOCASE",
                                     (username,)).fetchone()
                if existing:
                    return self._json(409, {"error": "That username is taken. Try another one."})
                cur = c.execute("INSERT INTO users (username, password_hash, created_at, is_admin) "
                                "VALUES (?,?,?,?)",
                                (username, hash_password(password), time.time(),
                                 1 if username.lower() in ADMIN_USERS else 0))
                user_id = cur.lastrowid
                said = {"username": username, "recoveryCode": new_recovery_code(c, user_id)}
            else:
                row = find_user(c, username)
                if not row or not verify_password(password, row["password_hash"]):
                    return self._json(401, {"error": "That username and password do not match."})
                user_id = row["id"]
                said = {"username": row["username"]}
        token = create_session(user_id)
        return self._json(200, said, set_cookie=self._cookie(token))

    def handle_reset(self, body):
        # a new password for whoever has the recovery code. the code is used up, a new one
        # takes its place, and every device that was signed in has to sign in again
        password = str(body.get("password", ""))
        if len(password) < 6:
            return self._json(400, {"error": "Your password needs at least 6 characters."})
        with db() as c:
            row = find_user(c, str(body.get("username", "")).strip())
            if not row or not verify_password(plain_code(body.get("code", "")), row["recovery_hash"]):
                return self._json(401, {"error": "That username and recovery code do not match."})
            c.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(password), row["id"]))
            c.execute("DELETE FROM sessions WHERE user_id = ?", (row["id"],))
            code = new_recovery_code(c, row["id"])
        return self._json(200, {"username": row["username"], "recoveryCode": code},
                          set_cookie=self._cookie(create_session(row["id"])))

    def handle_recovery_code(self, user, body):
        # the password is asked again, so a phone left on a table does not give the account away
        if not rate_ok(_auth_hits, self.client_ip(), AUTH_WINDOW, AUTH_MAX):
            return self._json(429, {"error": "There were too many attempts from here. Wait an hour and try again."})
        with db() as c:
            row = c.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
            if not verify_password(str(body.get("password", "")), row["password_hash"]):
                return self._json(403, {"error": "That password is not right."})
            code = new_recovery_code(c, user["id"])
        return self._json(200, {"recoveryCode": code})

    def handle_create(self, user, body):
        # validate the topic, then spend one ai call on it
        run = (user["id"], body["run"][:64]) if isinstance(body.get("run"), str) else None
        cancelled = {"error": "This roadmap was cancelled."}
        topic = re.sub(r"\s+", " ", body.get("topic", "")).strip()[:80]
        # vowel signs of hindi, thai and others are marks (M), not letters
        refused = sorted({ch for ch in topic if not (ch.isalnum() or ch in " _&+-'’.(),#/:?!%"
                                                     or unicodedata.category(ch)[0] == "M")})
        if refused:
            return self._json(400, {"error": f"A topic cannot contain {' '.join(refused[:5])} so take that out and try again."})
        if len(topic) < 2 or not any(ch.isalnum() for ch in topic):
            return self._json(400, {"error": "A topic needs a word of at least 2 characters."})
        # nonsense gate: refuse key spam before it reaches the ai
        ok, suggestions = topic_check(topic)
        if not ok:
            bump_counter("gate_rejections")
            return self._json(422, {"error": "We did not recognise that topic",
                                    "suggestions": suggestions})
        if not ai_allowed(self.client_ip()):
            return self._json(429, {"error": "You have asked for a lot at once. Wait about 10 minutes and try again."})
        if is_cancelled(run):
            return self._json(409, cancelled)
        if not GROQ_KEY:
            return self._json(503, {"error": "New roadmaps are switched off on this server right now."})
        # learnability gate: a tiny judge call, so "banana" gets redirected
        # to real topics instead of generating a course about a fruit
        try:
            learnable, judge_sugg = llm_topic_check(topic)
        except Exception:
            learnable, judge_sugg = True, []  # judge down: don't block real users
        if not learnable:
            bump_counter("gate_rejections")
            return self._json(422, {"error": "That's a real word, but not much to learn there",
                                    "suggestions": judge_sugg})
        if is_cancelled(run):
            return self._json(409, cancelled)
        try:
            modules, _sources, trace = generate_modules(topic)
        except Exception:
            return self._json(502, {"error": "The roadmap could not be written this time. Try again."})
        if len(modules) < 4:
            return self._json(502, {"error": "The roadmap came back too short. Try again."})
        # a cancel comes either before the roadmap is saved or after it, never in between
        with _runs_lock:
            if _runs.get(run) == CANCELLED:
                return self._json(409, cancelled)
            with db() as c:
                cur = c.execute(
                    "INSERT INTO roadmaps (user_id, topic, modules, created_at, trace) "
                    "VALUES (?,?,?,?,?)",
                    (user["id"], topic, json.dumps(modules), time.time(),
                     json.dumps(trace)))
                row = load_owned(c, user["id"], cur.lastrowid)
            if run:
                note_run(run, row["id"])
        return self._json(200, roadmap_json(row, admin=bool(user["is_admin"])))

    def handle_cancel(self, user, name):
        # stops a run that is still being written, and takes back one that was just saved
        run = (user["id"], name)
        with _runs_lock:
            saved = _runs.get(run)
            note_run(run, CANCELLED)
            if saved not in (None, CANCELLED):
                with db() as c:
                    c.execute("DELETE FROM roadmaps WHERE id = ? AND user_id = ?", (saved, user["id"]))
        return self._json(200, {"ok": True})

    def handle_look(self, user, roadmap_id, body):
        # the icon is a name the app knows, the colour one of its eight hues
        icon, hue = body.get("icon"), body.get("hue")
        if not (isinstance(icon, str) and re.fullmatch(r"[a-z0-9-]{1,40}", icon)
                and type(hue) is int and 1 <= hue <= 8):
            return self._json(400, {"error": "bad look"})
        with db() as c:
            c.execute("UPDATE roadmaps SET look = ? WHERE id = ? AND user_id = ?",
                      (json.dumps({"icon": icon, "hue": hue}), roadmap_id, user["id"]))
            row = load_owned(c, user["id"], roadmap_id)
        if not row:
            return self._json(404, {"error": "This roadmap no longer exists."})
        return self._json(200, roadmap_json(row))

    def handle_module(self, user, roadmap_id, action, body):
        try:
            index = int(body.get("index", -1))
        except Exception:
            index = -1
        with db() as c:
            row = load_owned(c, user["id"], roadmap_id)
        if not row:
            return self._json(404, {"error": "This roadmap no longer exists."})
        modules = json.loads(row["modules"])
        if index < 0 or index >= len(modules):
            return self._json(400, {"error": "invalid module index"})

        if action == "toggle":
            # set the done flag (and remember when) then save. the app says what it wants,
            # so a second tab or a repeated request never undoes the first. without a wish it flips
            wanted = body.get("done")

            def flip(module):
                if wanted is not None and bool(module.get("done")) == bool(wanted):
                    return
                module["done"] = not module.get("done")
                if module["done"]:
                    module["doneAt"] = time.time()
                else:
                    module.pop("doneAt", None)
            row = update_module(user["id"], roadmap_id, index, flip)
        else:
            # a guide, a video list and a check are each generated once and stored
            module = modules[index]
            if is_usable(action, module.get(action)):
                return self._json(200, roadmap_json(row))
            if not ai_allowed(self.client_ip()):
                return self._json(429, {"error": "You have asked for a lot at once. Wait about 10 minutes and try again."})
            try:
                made = self.generate(action, row["topic"], module, index + 1)
            except Exception:
                what = {"detail": "guide", "quiz": "check"}.get(action, "video list")
                return self._json(502, {"error": f"The {what} could not be made this time. Try again."})

            def keep(module):
                # two tabs can ask for the same thing. the first answer stays
                if not is_usable(action, module.get(action)):
                    module[action] = made
                    if action == "detail":
                        module["fullContent"] = None
            row = update_module(user["id"], roadmap_id, index, keep)
        if not row:
            return self._json(404, {"error": "This roadmap no longer exists."})
        return self._json(200, roadmap_json(row))

    def clock_offset(self):
        # minutes ahead of utc, so a module finished at 7 in the morning in kuala
        # lumpur counts for that day and not the one before
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        try:
            return max(-840, min(840, int(query.get("offset", ["0"])[0])))
        except ValueError:
            return 0

    def handle_review(self, user, body):
        # one answer of the daily review, saved as soon as it is given
        roadmap_id, index, number, picked = (
            body.get(key) for key in ("roadmapId", "index", "question", "picked"))
        if not all(type(n) is int and 0 <= n < 2 ** 53 for n in (roadmap_id, index, number, picked)):
            return self._json(400, {"error": "bad answer"})
        with db() as c:
            row = load_owned(c, user["id"], roadmap_id)
        modules = json.loads(row["modules"]) if row else []
        if index >= len(modules):
            return self._json(404, {"error": "That question no longer exists."})
        quiz = modules[index].get("quiz")
        if (not modules[index].get("done") or not is_usable("quiz", quiz)
                or number >= len(quiz["questions"])):
            return self._json(404, {"error": "That question no longer exists."})
        offset, now, result = self.clock_offset(), time.time(), {}

        def grade(module):
            result["right"] = grade_review(module, number, picked, offset, now)
        if not update_module(user["id"], roadmap_id, index, grade):
            return self._json(404, {"error": "That question no longer exists."})
        return self._json(200, result)

    @staticmethod
    def generate(action, topic, module, number):
        title = module["title"]
        if action == "detail":
            return generate_detail(topic, title, number)
        if action == "resources":
            # real youtube videos + course deep links. a search that finds nothing is
            # stored for its links and tried again on the next visit
            return {"videos": youtube_videos(f"{topic} {title} tutorial"),
                    "links": course_links(topic, title)}
        videos = (module.get("resources") or {}).get("videos") or []
        return generate_quiz(
            topic, title, number,
            guide=(module.get("detail") or {}).get("content", ""),
            watched=[v["title"] for v in videos if v.get("title")])

    def handle_delete(self, user, roadmap_id):
        with db() as c:
            row = load_owned(c, user["id"], roadmap_id)
            if not row:
                return self._json(404, {"error": "This roadmap no longer exists."})
            c.execute("DELETE FROM roadmaps WHERE id = ?", (roadmap_id,))
        return self._json(200, {"ok": True})

    def handle_delete_user(self, roadmap_id_str):
        # DELETE requests arrive here: auth first, then reuse handle_delete
        user = session_user(self)
        if not user:
            return self._json(401, {"error": "not signed in"})
        if not roadmap_id_str.isdigit():
            return self._json(400, {"error": "bad roadmap id"})
        return self.handle_delete(user, int(roadmap_id_str))

    # ---- static files ------------------------------------------------------
    @staticmethod
    def strip_prefix(path):
        # funnel strips the /fokus mount prefix, but accept it if present
        for prefix in ("/fokus", "/fokus/"):
            if path.startswith(prefix):
                return path[len("/fokus"):]
        return path

    def translate_path(self, path):
        path = self.strip_prefix(path.split("?", 1)[0].split("#", 1)[0])
        candidate = super().translate_path(path)
        # SPA fallback: unknown extensionless paths -> index.html
        if not os.path.exists(candidate) and not os.path.basename(candidate).count("."):
            return os.path.join(DIST, "index.html")
        return candidate

    def send_head(self):
        # the script and the styles travel at about a third of their size. their names
        # carry a hash, so each is packed once and kept
        path = self.translate_path(self.path)
        if (not self.strip_prefix(self.path).startswith("/assets/") or not path.endswith((".js", ".css"))
                or "gzip" not in self.headers.get("Accept-Encoding", "") or not os.path.isfile(path)):
            return super().send_head()
        if path not in PACKED:
            with open(path, "rb") as f:
                PACKED[path] = gzip.compress(f.read())
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Encoding", "gzip")
        self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(PACKED[path])))
        self.end_headers()
        return io.BytesIO(PACKED[path])

    def list_directory(self, path):
        self.send_error(404)

    def send_response(self, code, message=None):
        self._status = code
        super().send_response(code, message)

    def end_headers(self):
        # vite puts a hash of the content in every name under assets/, so those files
        # never change and a browser can keep them. everything else is always fetched
        built = self.strip_prefix(self.path).startswith("/assets/") and self._status in (200, 304)
        self.send_header("Cache-Control",
                         "public, max-age=31536000, immutable" if built else "no-store")
        super().end_headers()


SERVER_STARTED = time.time()
PACKED = {}  # the built files as gzip, by path

if __name__ == "__main__":
    init_db()
    os.chdir(DIST)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
