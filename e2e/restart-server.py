#!/usr/bin/env python3
"""restart the isolated test server (8799, or FOKUS_TEST_PORT) with fresh in-memory counters.

the auth rate limit lives in the server process, so a long session of test runs
trips the fixed-address rate limit test with a stale count. this stops the server
by its working directory (never by name) and starts a new one from the same
.instance folder, so the database copy and the dist copy survive.

    python3 e2e/restart-server.py
"""
import os
import signal
import subprocess
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
INSTANCE = os.path.join(ROOT, ".instance", os.environ.get("FOKUS_TEST_PORT", "8799"))
LOG = os.path.join(ROOT, "..", "e2e-instance.log")


def stop():
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        try:
            cwd = os.readlink(f"/proc/{pid}/cwd")
            args = open(f"/proc/{pid}/cmdline", "rb").read().decode().replace("\0", " ").strip()
        except OSError:
            continue
        if args == "python3 server.py" and cwd.startswith(INSTANCE):
            os.kill(int(pid), signal.SIGTERM)
            print("stopped", pid)
    time.sleep(1)


def start():
    if not os.path.exists(os.path.join(INSTANCE, "server.py")):
        raise SystemExit("no instance yet, run node e2e/instance.mjs once first")
    log = open(LOG, "ab")
    p = subprocess.Popen(
        ["python3", "server.py"],
        cwd=INSTANCE,
        stdout=log,
        stderr=log,
        stdin=subprocess.DEVNULL,
        start_new_session=True,
    )
    print("started", p.pid, "log", os.path.normpath(LOG))


if __name__ == "__main__":
    stop()
    start()
