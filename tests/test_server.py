"""Backend tests with the model, Wikipedia and YouTube replaced by fakes.

    python3 -m unittest discover -s tests

Every test drives the real server over HTTP on a free port with an empty database.
"""
import http.server
import importlib.util
import json
import os
import shutil
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GUIDE = {"content": "word " * 160}


def quiz(count):
    return {"questions": [{"q": f"question {i}", "kind": "recall", "concept": "c", "why": "w",
                           "options": ["a", "b", "c", "d"], "answer": 0} for i in range(count)]}


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.folder)
        os.makedirs(os.path.join(self.folder, "dist", "assets"))
        for name in ("index.html", os.path.join("assets", "app-1a2b.js")):
            with open(os.path.join(self.folder, "dist", name), "w") as f:
                f.write("x")
        # a copy keeps the database and the error log out of the repository
        shutil.copy(os.path.join(ROOT, "server.py"), self.folder)
        spec = importlib.util.spec_from_file_location("fokus_server", os.path.join(self.folder, "server.py"))
        self.server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.server)
        self.server.GROQ_KEY = "test"
        self.server.ADMIN_USERS = {"boss"}
        self.server.init_db()
        self.server.wiki_research = lambda *a, **k: []
        self.server.youtube_videos = lambda *a, **k: []

        httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), self.server.Handler)
        threading.Thread(target=httpd.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        self.base = f"http://127.0.0.1:{httpd.server_port}"
        self.cookie = ""
        self.call("/api/auth/register", {"username": "learner", "password": "secret1"})
        self.roadmap = self.add_roadmap()

    def add_roadmap(self, created=None, trace=None, count=5):
        modules = [{"title": f"Module {i}", "content": "about it", "done": False} for i in range(count)]
        with self.server.db() as c:
            return c.execute(
                "INSERT INTO roadmaps (user_id, topic, modules, created_at, trace) VALUES (1, 'Chess', ?, ?, ?)",
                (json.dumps(modules), created or time.time(), json.dumps(trace) if trace else None)).lastrowid

    def request(self, path, body=None, headers=None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.base + path, data=data,
                                     headers={"Cookie": self.cookie, **(headers or {})})
        try:
            return urllib.request.urlopen(req)
        except urllib.error.HTTPError as e:
            return e

    def call(self, path, body=None):
        with self.request(path, body) as res:
            if res.headers.get("Set-Cookie"):
                self.cookie = res.headers["Set-Cookie"].split(";")[0]
            return res.status, json.load(res)

    def module(self, index):
        return self.call(f"/api/roadmaps/{self.roadmap}")[1]["modules"][index]

    def act(self, action, index):
        return self.call(f"/api/roadmaps/{self.roadmap}/{action}", {"index": index})[0]

    def test_progress_made_while_a_guide_is_written_is_kept(self):
        started, finish = threading.Event(), threading.Event()

        def slow_model(*args, **kwargs):
            started.set()
            finish.wait(5)
            return GUIDE

        self.server.groq_chat = slow_model
        writing = threading.Thread(target=self.act, args=("detail", 1))
        writing.start()
        self.assertTrue(started.wait(5))
        self.assertEqual(self.act("toggle", 0), 200)
        finish.set()
        writing.join()
        self.assertTrue(self.module(0)["done"])
        self.assertTrue(self.module(1)["detail"]["content"])

    def test_a_roadmap_deleted_while_a_guide_is_written_stays_deleted(self):
        def delete_then_answer(*args, **kwargs):
            with self.server.db() as c:
                c.execute("DELETE FROM roadmaps")
            return GUIDE

        self.server.groq_chat = delete_then_answer
        self.assertEqual(self.act("detail", 0), 404)

    def test_a_check_with_too_few_questions_is_not_stored(self):
        for count in (0, 1, 2):
            self.server.groq_chat = lambda *a, n=count, **k: quiz(n)
            self.assertEqual(self.act("quiz", 0), 502)
            self.assertIsNone(self.module(0).get("quiz"))
        self.server.groq_chat = lambda *a, **k: quiz(3)
        self.assertEqual(self.act("quiz", 0), 200)
        self.assertEqual(self.module(0)["quiz"]["pass"], 2)

    def test_a_check_nobody_can_pass_is_written_again(self):
        def store(module):
            module["quiz"] = {"v": 2, "questions": quiz(1)["questions"], "pass": 2}

        self.server.update_module(1, self.roadmap, 0, store)
        self.server.groq_chat = lambda *a, **k: quiz(4)
        self.assertEqual(self.act("quiz", 0), 200)
        self.assertEqual(len(self.module(0)["quiz"]["questions"]), 4)

    def test_the_right_answer_is_not_always_first_and_still_right(self):
        self.server.groq_chat = lambda *a, **k: quiz(5)
        places = set()
        for index in range(5):
            self.assertEqual(self.act("quiz", index), 200)
            for question in self.module(index)["quiz"]["questions"]:
                self.assertEqual(question["options"][question["answer"]], "a")
                self.assertEqual(sorted(question["options"]), ["a", "b", "c", "d"])
                places.add(question["answer"])
        self.assertGreater(len(places), 1)

    def test_the_list_says_when_a_roadmap_was_last_studied(self):
        self.assertIsNone(self.call("/api/roadmaps")[1][0]["lastDone"])
        self.act("toggle", 1)
        self.assertAlmostEqual(self.call("/api/roadmaps")[1][0]["lastDone"], time.time(), delta=5)

    def test_an_empty_guide_is_an_error_and_can_be_retried(self):
        self.server.groq_chat = lambda *a, **k: {"content": ""}
        self.assertEqual(self.act("detail", 0), 502)
        self.assertIsNone(self.module(0).get("detail"))
        self.server.groq_chat = lambda *a, **k: GUIDE
        self.assertEqual(self.act("detail", 0), 200)

    def test_a_stored_guide_is_served_without_a_second_model_call(self):
        calls = []
        self.server.groq_chat = lambda *a, **k: calls.append(1) or GUIDE
        self.act("detail", 0)
        self.act("detail", 0)
        self.assertEqual(len(calls), 1)

    def test_videos_are_searched_again_after_an_empty_result(self):
        self.act("resources", 0)
        self.assertEqual(self.module(0)["resources"]["videos"], [])
        self.assertEqual(len(self.module(0)["resources"]["links"]), 5)
        self.server.youtube_videos = lambda *a, **k: [{"id": "abcdefghijk", "title": "Chess"}]
        self.act("resources", 0)
        self.assertEqual(len(self.module(0)["resources"]["videos"]), 1)

    def test_two_generations_at_once_keep_separate_traces(self):
        both = threading.Barrier(2, timeout=5)
        traces = {}

        def answer(url, payload=None, **kwargs):
            both.wait()
            modules = [{"title": f"m{i}", "content": "c"} for i in range(6)]
            return {"usage": {"prompt_tokens": 1, "completion_tokens": 1},
                    "choices": [{"message": {"content": json.dumps({"modules": modules})}}]}

        self.server.http_json = answer
        runs = [threading.Thread(target=lambda t=t: traces.update({t: self.server.generate_modules(t)[2]}))
                for t in ("chess", "origami")]
        [r.start() for r in runs]
        [r.join() for r in runs]
        for trace in traces.values():
            self.assertEqual([len(a["calls"]) for a in trace["agents"]], [0, 1, 0])

    def test_a_roadmap_never_has_more_than_twelve_modules(self):
        self.server.groq_chat = lambda *a, **k: {"modules": [{"title": f"m{i}", "content": "c"} for i in range(20)]}
        self.assertEqual(len(self.server.generate_modules("chess")[0]), 12)

    def test_activity_days_follow_the_learners_clock(self):
        # 23:30 utc on 1 march is half past seven the next morning in kuala lumpur
        def finish(module):
            module.update(done=True, doneAt=1772407800)

        self.server.update_module(1, self.roadmap, 0, finish)
        self.assertEqual(self.call("/api/activity")[1]["days"], {"2026-03-01": 1})
        self.assertEqual(self.call("/api/activity?offset=480")[1]["days"], {"2026-03-02": 1})
        self.assertEqual(self.call("/api/activity?offset=junk")[0], 200)

    def test_admin_figures_count_learners_and_recent_spend(self):
        def trace(tokens):
            return {"agents": [{"agent": "Builder", "ms": 1, "calls": [
                {"prompt_tokens": 0, "completion_tokens": tokens, "ms": 1, "tps": 1}]}]}

        self.add_roadmap(created=time.time() - 100 * 86400, trace=trace(90_000_000))
        self.add_roadmap(trace=trace(14_000_000))
        self.call("/api/auth/register", {"username": "boss", "password": "secret1"})
        stats = self.call("/api/admin/stats")[1]
        self.assertEqual(stats["users"], 1)
        self.assertAlmostEqual(stats["monthCost"], 3.0)

    def test_an_oversized_body_is_refused(self):
        self.assertEqual(self.call("/api/validate-topic", {"topic": "x" * 70_000})[0], 400)

    def test_only_built_assets_are_cached_and_folders_are_not_listed(self):
        with self.request("/fokus/assets/app-1a2b.js") as res:
            self.assertIn("immutable", res.headers["Cache-Control"])
        for path in ("/fokus/", "/fokus/assets/gone.js", "/fokus/api/me"):
            with self.request(path) as res:
                self.assertEqual(res.headers["Cache-Control"], "no-store")
        with self.request("/fokus/assets/") as res:
            self.assertEqual(res.status, 404)


if __name__ == "__main__":
    unittest.main()
