"""Backend tests with the model, Wikipedia and YouTube replaced by fakes.

    python3 -m unittest discover -s tests

Every test drives the real server over HTTP on a free port with an empty database.
"""
import gzip
import http.client
import http.server
import importlib.util
import json
import os
import shutil
import tempfile
import threading
import time
import unittest
import unittest.mock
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

    def error_log(self):
        path = os.path.join(self.folder, "fokus-error.log")
        if not os.path.exists(path):
            return ""
        with open(path) as f:
            return f.read()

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

    def topics(self):
        return [r["topic"] for r in self.call("/api/roadmaps")[1]]

    def test_a_roadmap_cancelled_while_it_is_written_is_never_saved(self):
        started, finish = threading.Event(), threading.Event()
        modules = [{"title": f"Step {i}", "content": "about it"} for i in range(5)]

        def slow_model(*args, **kwargs):
            started.set()
            finish.wait(5)
            return {"modules": modules}

        self.server.topic_check = lambda topic: (True, [])
        self.server.llm_topic_check = lambda topic: (True, [])
        self.server.groq_chat = slow_model
        answer = []
        writing = threading.Thread(
            target=lambda: answer.append(self.call("/api/roadmaps", {"topic": "Juggling", "run": "one"})[0]))
        writing.start()
        self.assertTrue(started.wait(5))
        self.assertEqual(self.call("/api/roadmaps/cancel", {"run": "one"})[0], 200)
        finish.set()
        writing.join()
        self.assertEqual(answer, [409])
        self.assertEqual(self.topics(), ["Chess"])

        # another run is not touched, and a cancel that comes just after the save takes it back
        self.assertEqual(self.call("/api/roadmaps", {"topic": "Juggling", "run": "two"})[0], 200)
        self.assertEqual(sorted(self.topics()), ["Chess", "Juggling"])
        learner = self.cookie
        self.call("/api/auth/register", {"username": "stranger", "password": "secret1"})
        self.assertEqual(self.call("/api/roadmaps/cancel", {"run": "two"})[0], 200)
        self.cookie = learner
        self.assertEqual(sorted(self.topics()), ["Chess", "Juggling"])
        self.assertEqual(self.call("/api/roadmaps/cancel", {"run": "two"})[0], 200)
        self.assertEqual(self.topics(), ["Chess"])

    def test_a_cancelled_run_asks_the_model_nothing(self):
        self.server.topic_check = lambda topic: (True, [])
        self.server.groq_chat = unittest.mock.Mock()
        self.call("/api/roadmaps/cancel", {"run": "early"})
        self.assertEqual(self.call("/api/roadmaps", {"topic": "Juggling", "run": "early"})[0], 409)
        self.server.groq_chat.assert_not_called()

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

    def finish(self, index, days_ago, count=3):
        def change(module):
            module.update(done=True, doneAt=time.time() - days_ago * 86400,
                          quiz={"v": 2, "questions": quiz(count)["questions"], "pass": 2})
        self.server.update_module(1, self.roadmap, index, change)

    def review(self):
        return self.call("/api/review")[1]

    def answer(self, question, picked, index=0):
        return self.call("/api/review", {"roadmapId": self.roadmap, "index": index,
                                         "question": question, "picked": picked})

    def days_until(self, index, question):
        due = self.module(index)["reviews"][str(question)]["due"]
        return round((due - time.time()) / 86400)

    def test_a_finished_module_comes_back_the_next_day(self):
        self.assertEqual(self.review()["due"], 0)
        self.assertIsNone(self.review()["nextDay"])
        self.finish(0, days_ago=0)
        self.assertEqual(self.review()["due"], 0)
        tomorrow = time.strftime("%Y-%m-%d", time.gmtime(time.time() + 86400))
        self.assertEqual((self.review()["nextDay"], self.review()["nextCount"]), (tomorrow, 3))
        self.finish(0, days_ago=1)
        self.assertEqual((self.review()["due"], self.review()["modules"]), (3, 1))

    def test_a_right_answer_waits_longer_each_time_and_a_wrong_one_starts_again(self):
        self.finish(0, days_ago=2)
        for wait in (3, 7, 14, 30, 60, 60):
            self.assertEqual(self.answer(0, 0), (200, {"right": True}))
            self.assertEqual(self.days_until(0, 0), wait)

            def bring_forward(module):
                module["reviews"]["0"]["due"] = time.time()
            self.server.update_module(1, self.roadmap, 0, bring_forward)
        self.assertEqual(self.answer(0, 2), (200, {"right": False}))
        self.assertEqual(self.days_until(0, 0), 1)

    def test_the_same_answer_sent_twice_counts_once(self):
        self.finish(0, days_ago=2)
        self.answer(1, 0)
        self.answer(1, 0)
        self.assertEqual(self.days_until(0, 1), 3)
        self.assertEqual(self.review()["due"], 2)

    def test_a_sitting_has_ten_questions_and_the_longest_overdue_come_first(self):
        for index, days_ago in enumerate((2, 9, 4)):
            self.finish(index, days_ago, count=5)
        review = self.review()
        self.assertEqual((review["due"], len(review["questions"])), (15, 10))
        self.assertEqual([q["index"] for q in review["questions"]], [1] * 5 + [2] * 5)

    def test_the_review_follows_the_learners_clock(self):
        # finished late on one evening in kuala lumpur, ready the next morning there
        self.finish(0, days_ago=0)
        evening = 1772463600  # 23:00 on 2 march at utc+8
        rows = [{"id": 1, "topic": "Chess", "modules": json.dumps([
            {"title": "M", "done": True, "doneAt": evening,
             "quiz": {"questions": quiz(3)["questions"], "pass": 2}}])}]
        morning = evening + 9 * 3600
        self.assertEqual(self.server.review_questions(rows, 480, morning)["due"], 3)
        self.assertEqual(self.server.review_questions(rows, 480, evening + 600)["due"], 0)

    def test_the_review_only_takes_answers_to_real_questions_of_the_learner(self):
        self.finish(0, days_ago=2)
        self.assertEqual(self.answer(9, 0)[0], 404)
        self.assertEqual(self.answer(0, 0, index=1)[0], 404)  # not finished
        self.assertEqual(self.answer(0, 0, index=99)[0], 404)
        for bad in (-1, "0", None, True, 1.5):
            self.assertEqual(self.answer(bad, 0)[0], 400)
        self.call("/api/auth/register", {"username": "someone", "password": "secret1"})
        self.assertEqual(self.review()["due"], 0)
        self.assertEqual(self.answer(0, 0)[0], 404)
        self.cookie = ""
        self.assertEqual(self.call("/api/review")[0], 401)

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

    def test_a_picked_look_is_kept_and_a_bad_one_is_refused(self):
        path = f"/api/roadmaps/{self.roadmap}"
        self.assertIsNone(self.call(path)[1]["look"])
        look = {"icon": "swan", "hue": 3}
        self.assertEqual(self.call(path + "/look", look)[1]["look"], look)
        self.assertEqual(self.call(path)[1]["look"], look)
        self.assertEqual(self.call("/api/roadmaps")[1][0]["look"], look)
        for bad in ({}, {"icon": "swan"}, {"icon": "../x", "hue": 1}, {"icon": "swan", "hue": 9},
                    {"icon": "swan", "hue": True}, {"icon": 5, "hue": 1}):
            self.assertEqual(self.call(path + "/look", bad)[0], 400)
        self.assertEqual(self.call("/api/roadmaps/9999/look", look)[0], 404)
        self.assertEqual(self.call(path)[1]["look"], look)

    def test_saying_done_twice_keeps_it_done(self):
        path = f"/api/roadmaps/{self.roadmap}/toggle"
        first = self.call(path, {"index": 0, "done": True})[1]["modules"][0]
        again = self.call(path, {"index": 0, "done": True})[1]["modules"][0]
        self.assertTrue(first["done"] and again["done"])
        self.assertEqual(first["doneAt"], again["doneAt"])
        self.assertFalse(self.call(path, {"index": 0, "done": False})[1]["modules"][0]["done"])

    def test_a_name_is_the_same_with_other_capitals(self):
        self.assertEqual(self.call("/api/auth/register", {"username": "Learner", "password": "secret2"})[0], 409)
        self.assertEqual(self.call("/api/auth/login", {"username": "LEARNER", "password": "secret1"}),
                         (200, {"username": "learner"}))
        # two older accounts that differ only in capitals each keep their own
        with self.server.db() as c:
            c.execute("INSERT INTO users (username, password_hash, created_at, is_admin) VALUES (?,?,?,0)",
                      ("LearneR", self.server.hash_password("secret3"), time.time()))
        for name, password, status in (("learner", "secret1", 200), ("LearneR", "secret3", 200),
                                       ("LearneR", "secret1", 401), ("LEARNER", "secret1", 401)):
            self.assertEqual(self.call("/api/auth/login", {"username": name, "password": password})[0], status)

    def test_built_files_are_packed_for_browsers_that_ask(self):
        with self.request("/assets/app-1a2b.js", headers={"Accept-Encoding": "gzip"}) as res:
            self.assertEqual(res.headers["Content-Encoding"], "gzip")
            self.assertIn("immutable", res.headers["Cache-Control"])
            self.assertEqual(gzip.decompress(res.read()), b"x")
        with self.request("/assets/app-1a2b.js") as res:
            self.assertIsNone(res.headers["Content-Encoding"])
            self.assertEqual(res.read(), b"x")

    def test_the_week_starts_on_monday(self):
        now = time.time()
        today = int(now // 86400)
        monday = (today - (today + 3) % 7) * 86400
        for when, count in ((monday - 60, 0), (min(monday + 60, now), 1)):
            with self.server.db() as c:
                c.execute("UPDATE roadmaps SET modules = ? WHERE id = ?",
                          (json.dumps([{"title": "One", "done": True, "doneAt": when}]), self.roadmap))
            self.assertEqual(self.call("/api/activity?offset=0")[1]["week"], count)

    def test_topics_with_signs_and_vowel_marks_are_accepted(self):
        with unittest.mock.patch.object(self.server, "topic_check", return_value=(False, [])):
            for topic in ("C#", "AC/DC", "What is love?", "हिन्दी"):
                self.assertEqual(self.call("/api/roadmaps", {"topic": topic})[0], 422, topic)
        status, said = self.call("/api/roadmaps", {"topic": "<b>python</b>"})
        self.assertEqual(status, 400)
        self.assertIn("< >", said["error"])

    def test_a_recovery_code_sets_a_new_password_once(self):
        code = self.call("/api/auth/register", {"username": "forgetful", "password": "secret1"})[1]["recoveryCode"]
        self.assertRegex(code, r"^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$")
        with self.server.db() as c:
            stored = c.execute("SELECT recovery_hash FROM users WHERE username = 'forgetful'").fetchone()[0]
        self.assertNotIn(code.replace("-", ""), stored)
        old_session = self.cookie

        reset = lambda **change: self.call("/api/auth/reset", {
            "username": "forgetful", "code": code, "password": "secret2", **change})
        self.assertEqual(reset(code="AAAA-AAAA-AAAA-AAAA")[0], 401)
        self.assertEqual(reset(code="")[0], 401)
        self.assertEqual(reset(username="nobody")[0], 401)
        self.assertEqual(reset(password="short")[0], 400)
        # typed on a phone, without the dashes and in small letters
        status, said = reset(code=code.replace("-", " ").lower())
        self.assertEqual(status, 200)
        self.assertNotEqual(said["recoveryCode"], code)
        self.assertEqual(self.call("/api/me")[1]["username"], "forgetful")

        self.assertEqual(reset()[0], 401)  # the old code is used up
        self.cookie = old_session
        self.assertEqual(self.call("/api/me")[0], 401)
        for password, status in (("secret1", 401), ("secret2", 200)):
            self.assertEqual(self.call("/api/auth/login", {"username": "forgetful", "password": password})[0], status)

    def test_an_older_account_can_make_a_recovery_code(self):
        with self.server.db() as c:
            c.execute("UPDATE users SET recovery_hash = NULL")
        self.assertFalse(self.call("/api/me")[1]["hasRecovery"])
        self.assertEqual(self.call("/api/auth/reset", {"username": "learner", "code": "", "password": "secret2"})[0], 401)
        self.assertEqual(self.call("/api/recovery-code", {"password": "wrong-one"})[0], 403)
        code = self.call("/api/recovery-code", {"password": "secret1"})[1]["recoveryCode"]
        self.assertTrue(self.call("/api/me")[1]["hasRecovery"])
        self.assertEqual(self.call("/api/auth/reset", {"username": "learner", "code": code, "password": "secret2"})[0], 200)
        self.cookie = ""
        self.assertEqual(self.call("/api/recovery-code", {"password": "secret2"})[0], 401)

    def test_a_database_from_before_recovery_codes_still_opens(self):
        with self.server.db() as c:
            c.execute("ALTER TABLE users DROP COLUMN recovery_hash")
        self.server.init_db()
        self.assertEqual(self.call("/api/auth/login", {"username": "learner", "password": "secret1"})[0], 200)
        self.assertFalse(self.call("/api/me")[1]["hasRecovery"])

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

    def test_a_crash_while_reading_still_answers_with_json(self):
        with unittest.mock.patch.object(self.server, "roadmap_json", side_effect=RuntimeError("broken")):
            status, body = self.call(f"/api/roadmaps/{self.roadmap}")
        self.assertEqual(status, 500)
        self.assertIn("Something went wrong", body["error"])
        self.assertIn("RuntimeError: broken", self.error_log())

    def test_a_page_closed_before_the_answer_is_not_an_error(self):
        with unittest.mock.patch.object(self.server.Handler, "end_headers", side_effect=BrokenPipeError):
            for path, body in (("/api/me", None), ("/fokus/", None), ("/api/validate-topic", {"topic": ""})):
                with self.assertRaises((ConnectionError, http.client.HTTPException)):
                    self.request(path, body)
        self.assertEqual(self.error_log(), "")
        self.assertEqual(self.call("/api/me")[0], 200)

    def test_a_connection_lost_to_another_site_is_still_reported(self):
        with unittest.mock.patch.object(self.server, "roadmap_json", side_effect=ConnectionResetError):
            self.assertEqual(self.call(f"/api/roadmaps/{self.roadmap}")[0], 500)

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
