#!/usr/bin/env python3
"""Tests for queue_runner.py. Uses temp folders, a local bare git repo,
a fake hermes command, a fake clock and fake load readings."""

import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from datetime import datetime, time as dtime
from pathlib import Path
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import queue_runner as qr  # noqa: E402

IST = ZoneInfo("Asia/Kolkata")
BRANCH = "test/queue-state"


def brief_text(piece, *args, laptop=None, branch=None, **overrides):
    fields = {
        "type": "implement",
        "piece": piece,
        "branch": branch or piece,
        "base": "l2/next",
        "workspace": "work",
        "files": "src/a.ts",
        "port": "4310",
    }
    if laptop:
        fields["laptop"] = laptop
    fields.update(overrides)
    lines = ["---"]
    for key, value in fields.items():
        if value is not None:
            lines.append(f"{key}: {value}")
    lines.append("---")
    return "\n".join(lines) + "\n"


def git(cwd, *args, check=True):
    return subprocess.run(
        ["git", *args], cwd=str(cwd), capture_output=True, text=True, check=check
    )


def make_seed_repo(root: Path, briefs: dict, claims=None):
    """Create bare origin with branch l2/queue-state, return (bare, seed)."""
    bare = root / "origin.git"
    seed = root / "seed"
    git(root, "init", "--bare", "-q", str(bare))
    seed.mkdir(parents=True)
    git(seed, "init", "-q")
    git(seed, "config", "user.name", "seed")
    git(seed, "config", "user.email", "advocate@example.com")
    (seed / "queue").mkdir()
    for name, text in briefs.items():
        (seed / "queue" / name).write_text(text, encoding="utf-8")
    (seed / "claims.json").write_text(
        json.dumps(claims or {"claims": {}}, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    git(seed, "add", ".")
    git(seed, "commit", "-q", "-m", "seed shared queue")
    git(seed, "branch", "-M", BRANCH)
    git(seed, "remote", "add", "origin", str(bare))
    git(seed, "push", "-q", "origin", BRANCH)
    return bare, seed


def push_seed_changes(seed: Path, mutate):
    git(seed, "checkout", "-q", BRANCH)
    mutate(seed)
    git(seed, "add", ".")
    git(seed, "commit", "-q", "-m", "seed update")
    git(seed, "push", "-q", "origin", BRANCH)


def remote_tip(bare: Path) -> str:
    out = subprocess.run(
        ["git", "--git-dir", str(bare), "rev-parse", f"refs/heads/{BRANCH}"],
        capture_output=True, text=True, check=True,
    )
    return out.stdout.strip()


def remote_claims(bare: Path) -> dict:
    out = subprocess.run(
        ["git", "--git-dir", str(bare), "show", f"{BRANCH}:claims.json"],
        capture_output=True, text=True, check=True,
    )
    return json.loads(out.stdout)


def snapshot_tree(root: Path):
    root = Path(root)
    if not root.exists():
        return None
    out = {}
    for p in sorted(root.rglob("*")):
        rel = str(p.relative_to(root))
        if p.is_dir():
            out[rel] = "dir"
        else:
            out[rel] = p.read_text(encoding="utf-8", errors="replace")
    return out


class BaseCase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="qr-test-"))
        (self.tmp / "work").mkdir()
        self.orig = (qr.now_epoch, qr.cpu_percent, qr.mem_percent)
        self.now = 1_800_000_000.0
        self.cpu = 10.0
        self.mem = 10.0
        qr.now_epoch = lambda: self.now
        qr.cpu_percent = lambda interval=0.2: self.cpu
        qr.mem_percent = lambda: self.mem
        self.hermes = self.tmp / "fake-hermes"
        self.hermes_log = self.tmp / "hermes.log"
        self.hermes.write_text(
            "#!/bin/sh\n"
            "if printf '%s' \"$*\" | grep -q 'fail-piece'; then\n"
            "  printf 'failed-run\\n' >> \"$FAKE_HERMES_LOG\"; exit 1\n"
            "fi\n"
            "printf 'ok-run\\n' >> \"$FAKE_HERMES_LOG\"\n"
            "exit 0\n",
            encoding="utf-8",
        )
        self.hermes.chmod(0o755)
        os.environ["FAKE_HERMES_LOG"] = str(self.hermes_log)
        self.config_path = self.tmp / "runner-config.json"
        self.config_path.write_text(json.dumps({
            "provider": "deepseek",
            "model": "deepseek-flash",
            "yolo": False,
            "allowed_roots": [str(self.tmp)],
            "workspaces": {"work": str(self.tmp / "work")},
            "port_min": 4000,
            "port_max": 4999,
        }), encoding="utf-8")

    def tearDown(self):
        qr.now_epoch, qr.cpu_percent, qr.mem_percent = self.orig
        shutil.rmtree(self.tmp, ignore_errors=True)

    def make_base(self, name):
        base = self.tmp / name
        (base / "work").mkdir(parents=True)
        return base

    def add_local_briefs(self, base, pieces, laptop=None):
        q = base / "queue"
        q.mkdir(parents=True, exist_ok=True)
        for piece in pieces:
            (q / f"{piece}.md").write_text(
                brief_text(piece, base / "work", laptop=laptop), encoding="utf-8"
            )

    def write_health(self, base, ok_since=None):
        if ok_since is None:
            ok_since = self.now - 200
        (base / "health.json").write_text(
            json.dumps({"ok_since": ok_since}), encoding="utf-8"
        )

    def runner(self, base, *extra, parallel=2):
        argv = [
            "--queue", str(base / "queue"),
            "--parallel", str(parallel),
            "--hermes-bin", str(self.hermes),
            "--config", str(self.config_path),
            *extra,
        ]
        args = qr.parse_args(argv)
        return qr.Runner(args)

    def wait_children(self, runner, timeout=5.0):
        end = time.time() + timeout
        while runner.children and time.time() < end:
            runner.reap()
            time.sleep(0.01)
        self.assertFalse(runner.children, "fake task did not finish")

    def hermes_lines(self):
        if not self.hermes_log.exists():
            return []
        return [l for l in self.hermes_log.read_text(encoding="utf-8").splitlines() if l]


class WindowTests(BaseCase):
    def test_cross_midnight_window(self):
        sa, st = dtime(22, 0), dtime(6, 0)
        def allows(h, m):
            now = datetime(2026, 12, 21, h, m, tzinfo=IST)
            return qr.in_allowed_window(sa, st, now)
        self.assertFalse(allows(21, 59))
        self.assertTrue(allows(22, 0))
        self.assertTrue(allows(23, 30))
        self.assertTrue(allows(0, 0))
        self.assertTrue(allows(5, 59))
        self.assertFalse(allows(6, 0))
        self.assertFalse(allows(12, 0))

    def test_plain_window_and_stop_only(self):
        def allows(sa, st, h, m):
            now = datetime(2026, 12, 21, h, m, tzinfo=IST)
            return qr.in_allowed_window(sa, st, now)
        self.assertFalse(allows(dtime(9, 0), dtime(17, 0), 8, 59))
        self.assertTrue(allows(dtime(9, 0), dtime(17, 0), 9, 0))
        self.assertTrue(allows(dtime(9, 0), dtime(17, 0), 16, 59))
        self.assertFalse(allows(dtime(9, 0), dtime(17, 0), 17, 0))
        self.assertTrue(allows(None, dtime(4, 20), 4, 19))
        self.assertFalse(allows(None, dtime(4, 20), 4, 20))

    def test_runner_blocked_outside_midnight_window(self):
        base = self.make_local()
        self.add_local_briefs(base, ["p1"])
        # Noon IST is outside 22:00..06:00
        self.now = datetime(2026, 12, 21, 12, 0, tzinfo=IST).timestamp()
        self.write_health(base)
        r = self.runner(base, "--laptop", "L1", "--start-after", "22:00",
                        "--stop-at", "06:00", parallel=2)
        r.schedule_pass(False, False)
        self.assertEqual(self.hermes_lines(), [])
        # 23:30 IST is inside; health was already old enough
        self.now = datetime(2026, 12, 21, 23, 30, tzinfo=IST).timestamp()
        r.schedule_pass(False, False)
        self.wait_children(r)
        self.assertEqual(len(self.hermes_lines()), 1)

    def make_local(self):
        base = self.make_base("base")
        return base


class SharedTests(BaseCase):
    def shared_setup(self, name, pieces, laptop=None, parallel=2,
                     extra_manifest=None):
        root = self.tmp / name
        root.mkdir()
        briefs = {}
        for p in pieces:
            lap = laptop(p) if callable(laptop) else laptop
            briefs[f"{p}.md"] = brief_text(p, self.tmp / "work", laptop=lap)
        bare, seed = make_seed_repo(root, briefs)
        base = self.make_base(name + "-base")
        self.write_health(base)
        r = self.runner(
            base, "--laptop", "L1", "--shared-repo", str(bare),
            "--shared-branch", BRANCH, parallel=parallel,
        )
        return bare, seed, base, r

    def test_race_two_laptops_same_piece(self):
        root = self.tmp / "race"
        root.mkdir()
        bare, seed = make_seed_repo(
            root,
            {"p1.md": brief_text("p1", self.tmp / "work")},
        )
        b1, b2 = self.make_base("l1"), self.make_base("l2")
        self.write_health(b1)
        self.write_health(b2)
        r1 = self.runner(b1, "--laptop", "L1", "--shared-repo", str(bare),
                         "--shared-branch", BRANCH, parallel=1)
        r2 = self.runner(b2, "--laptop", "L2", "--shared-repo", str(bare),
                         "--shared-branch", BRANCH, parallel=1)
        barrier = threading.Barrier(2)
        errors = []

        def go(r):
            try:
                barrier.wait(timeout=5)
                r.schedule_pass(False, False)
            except Exception as exc:  # pragma: no cover
                errors.append(exc)

        t1 = threading.Thread(target=go, args=(r1,))
        t2 = threading.Thread(target=go, args=(r2,))
        t1.start(); t2.start(); t1.join(10); t2.join(10)
        self.assertEqual(errors, [])
        self.wait_children(r1)
        self.wait_children(r2)
        started = len(self.hermes_lines())
        self.assertEqual(started, 1, self.hermes_lines())
        claims = remote_claims(bare)["claims"]
        self.assertIn("p1", claims)
        self.assertIn(claims["p1"]["laptop"], ("L1", "L2"))
        self.assertTrue(claims["p1"].get("claimed_at"))
        self.assertEqual(claims["p1"].get("status"), "done")

    def test_rejected_push_retries_when_piece_still_free(self):
        bare, seed, base, r = self.shared_setup("retry", ["p1"], parallel=1)
        marker = bare / "rejected-once"
        hook = bare / "hooks" / "pre-receive"
        hook.write_text(
            "#!/bin/sh\n"
            f"if [ ! -f '{marker}' ]; then touch '{marker}'; "
            "echo rejected >&2; exit 1; fi\nexit 0\n",
            encoding="utf-8",
        )
        hook.chmod(0o755)
        r.schedule_pass(False, False)
        self.wait_children(r)
        self.assertTrue(marker.exists(), "hook did not reject first push")
        self.assertEqual(len(self.hermes_lines()), 1)
        claims = remote_claims(bare)["claims"]
        self.assertEqual(claims["p1"]["laptop"], "L1")
        self.assertEqual(claims["p1"]["status"], "done")

    def test_rejected_push_gives_up_when_other_laptop_wins(self):
        root = self.tmp / "giveup"
        root.mkdir()
        bare, seed = make_seed_repo(
            root, {"p1.md": brief_text("p1", self.tmp / "work")}
        )
        # Create a competing commit B where L2 holds p1, then reset seed to A.
        (seed / "claims.json").write_text(
            json.dumps({"claims": {"p1": {
                "piece": "p1", "laptop": "L2", "status": "claimed",
                "claimed_at": "2026-12-21T00:00:00+00:00",
            }}}, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        git(seed, "add", "claims.json")
        git(seed, "commit", "-q", "-m", "L2 claims p1")
        sha_b = git(seed, "rev-parse", "HEAD").stdout.strip()
        # Make the competing commit object available in the bare repo.
        git(seed, "push", "-q", "origin", "HEAD:refs/heads/tmp-candidate")
        git(seed, "reset", "-q", "--hard", "HEAD~1")
        base = self.make_base("giveup-base")
        self.write_health(base)
        # Client-side pre-push hook: simulate another laptop winning the
        # remote ref while our push is rejected.
        clone = base / ".queue-state"
        clone.mkdir(parents=True, exist_ok=True)
        git(clone, "init", "-q")
        git(clone, "remote", "add", "origin", str(bare))
        hook = clone / ".git" / "hooks" / "pre-push"
        hook.write_text(
            "#!/bin/sh\n"
            f"if [ ! -f '{base}/rejected-once' ]; then\n"
            f"  touch '{base}/rejected-once'\n"
            f"  git --git-dir='{bare}' update-ref refs/heads/{BRANCH} {sha_b}\n"
            "  echo rejected >&2; exit 1\n"
            "fi\nexit 0\n",
            encoding="utf-8",
        )
        hook.chmod(0o755)
        r = self.runner(base, "--laptop", "L1", "--shared-repo", str(bare),
                        "--shared-branch", BRANCH, parallel=1)
        r.schedule_pass(False, False)
        self.assertEqual(self.hermes_lines(), [])
        self.assertFalse((base / "running").exists() and
                         any((base / "running").iterdir()))
        self.assertEqual(remote_tip(bare), sha_b)
        claims = remote_claims(bare)["claims"]
        self.assertEqual(claims["p1"]["laptop"], "L2")

    def test_unreachable_remote_starts_nothing(self):
        base = self.make_base("unreach")
        self.add_local_briefs(base, ["local-only"])
        self.write_health(base)
        r = self.runner(base, "--laptop", "L1", "--shared-repo",
                        str(self.tmp / "missing-origin.git"),
                        "--shared-branch", BRANCH, parallel=1)
        buf = io.StringIO()
        with redirect_stdout(buf):
            r.schedule_pass(False, False)
        out = buf.getvalue().lower()
        self.assertIn("unreachable", out)
        self.assertEqual(self.hermes_lines(), [])
        self.assertEqual(r.children, {})
        self.assertTrue((base / "queue" / "local-only.md").exists())

    def test_backlog_numbers_and_print_once_per_change(self):
        root = self.tmp / "backlog"
        root.mkdir()
        claims = {"claims": {"old-done": {
            "piece": "old-done", "laptop": "L1", "status": "done",
            "claimed_at": "2026-01-01T00:00:00+00:00",
        }}}
        briefs = {
            "a.md": brief_text("a", self.tmp / "work"),
            "b.md": brief_text("b", self.tmp / "work"),
            "other.md": brief_text("other", self.tmp / "work", laptop="L2"),
            "old-done.md": brief_text("old-done", self.tmp / "work"),
        }
        bare, seed = make_seed_repo(root, briefs, claims=claims)
        base = self.make_base("backlog-base")
        self.cpu = 95.0  # gate closed; backlog is still reported
        r = self.runner(base, "--laptop", "L1", "--shared-repo", str(bare),
                        "--shared-branch", BRANCH, parallel=3)
        buf = io.StringIO()
        with redirect_stdout(buf):
            r.schedule_pass(False, False)
        out1 = buf.getvalue()
        self.assertIn("backlog_short: true", out1)
        self.assertIn("backlog_needed: 7", out1)
        st = json.loads((base / "status.json").read_text())
        self.assertTrue(st["backlog_short"])
        self.assertEqual(st["backlog_needed"], 7)
        self.assertEqual(st["backlog_target"], 9)
        self.assertEqual(st["backlog_eligible"], 2)

        buf2 = io.StringIO()
        with redirect_stdout(buf2):
            r.schedule_pass(False, False)
        self.assertNotIn("backlog_short", buf2.getvalue())

        push_seed_changes(seed, lambda s: (s / "queue" / "c.md").write_text(
            brief_text("c", self.tmp / "work"), encoding="utf-8"))
        buf3 = io.StringIO()
        with redirect_stdout(buf3):
            r.schedule_pass(False, False)
        out3 = buf3.getvalue()
        self.assertIn("backlog_short: true", out3)
        self.assertIn("backlog_needed: 6", out3)

        def add_many(s):
            for i in range(7):
                (s / "queue" / f"x{i}.md").write_text(
                    brief_text(f"x{i}", self.tmp / "work"), encoding="utf-8")
        push_seed_changes(seed, add_many)
        buf4 = io.StringIO()
        with redirect_stdout(buf4):
            r.schedule_pass(False, False)
        out4 = buf4.getvalue()
        self.assertIn("backlog_short: false", out4)
        self.assertIn("backlog_needed: 0", out4)
        st = json.loads((base / "status.json").read_text())
        self.assertFalse(st["backlog_short"])
        self.assertEqual(st["backlog_needed"], 0)

    def test_records_claimed_done_failed_with_laptop_and_time(self):
        bare, seed, base, r = self.shared_setup(
            "records", ["good-piece", "fail-piece"], parallel=1)
        r.schedule_pass(False, False)
        self.wait_children(r)
        claims = remote_claims(bare)["claims"]
        first = claims.get("good-piece") or claims.get("fail-piece")
        self.assertEqual(first["laptop"], "L1")
        self.assertTrue(first.get("claimed_at"))
        self.assertTrue(first.get("finished_at"))
        self.assertIn(first["status"], ("done", "failed"))
        # second piece starts only after another 2-minute healthy window
        self.now += 120
        r.schedule_pass(False, False)
        self.wait_children(r)
        claims = remote_claims(bare)["claims"]
        self.assertEqual(set(claims), {"good-piece", "fail-piece"})
        for entry in claims.values():
            self.assertEqual(entry["laptop"], "L1")
            self.assertTrue(entry.get("claimed_at"))
            self.assertTrue(entry.get("finished_at"))
        self.assertEqual(claims["good-piece"]["status"], "done")
        self.assertEqual(claims["fail-piece"]["status"], "failed")


class RuleTests(BaseCase):
    def test_two_minute_rule_one_start_and_spike_resets(self):
        base = self.make_base("health")
        self.add_local_briefs(base, ["p1", "p2"])
        r = self.runner(base, "--laptop", "L1", parallel=2)
        t0 = self.now
        # healthy sample starts the clock
        r.schedule_pass(False, False)
        self.assertEqual(self.hermes_lines(), [])
        self.now = t0 + 119
        r.schedule_pass(False, False)
        self.assertEqual(self.hermes_lines(), [])
        self.now = t0 + 120
        r.schedule_pass(False, False)
        self.wait_children(r)
        self.assertEqual(len(self.hermes_lines()), 1, "must start only one task")
        # clock restarted after start: 60s later still closed
        self.now = t0 + 180
        r.schedule_pass(False, False)
        self.assertEqual(len(self.hermes_lines()), 1)
        # spike resets the 2-minute clock
        self.now = t0 + 200
        self.cpu = 85.0
        r.schedule_pass(False, False)
        self.assertEqual(len(self.hermes_lines()), 1)
        self.cpu = 10.0
        self.now = t0 + 210
        r.schedule_pass(False, False)  # healthy clock restarts here
        self.now = t0 + 329  # 119s
        r.schedule_pass(False, False)
        self.assertEqual(len(self.hermes_lines()), 1)
        self.now = t0 + 330  # 120s
        r.schedule_pass(False, False)
        self.wait_children(r)
        self.assertEqual(len(self.hermes_lines()), 2)

    def test_dry_run_shared_changes_nothing(self):
        root = self.tmp / "dry"
        root.mkdir()
        briefs = {
            "p1.md": brief_text("p1", self.tmp / "work"),
            "p2.md": brief_text("p2", self.tmp / "work"),
        }
        bare, seed = make_seed_repo(root, briefs)
        base = self.make_base("dry-base")
        before_tip = remote_tip(bare)
        before_claims = remote_claims(bare)
        before_base = snapshot_tree(base)
        env = os.environ.copy()
        env["HERMES_BIN"] = str(self.hermes)
        proc = subprocess.run(
            [sys.executable, str(HERE / "queue_runner.py"),
             "--queue", str(base / "queue"),
             "--laptop", "L1", "--shared-repo", str(bare),
             "--shared-branch", BRANCH,
             "--config", str(self.config_path),
             "--parallel", "2", "--dry-run", "--once"],
            capture_output=True, text=True, env=env, timeout=30,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = proc.stdout
        self.assertIn("would start piece=p1", out)
        self.assertIn("would claim piece=p1", out)
        self.assertIn("backlog_short", out)
        self.assertEqual(remote_tip(bare), before_tip)
        self.assertEqual(remote_claims(bare), before_claims)
        self.assertEqual(snapshot_tree(base), before_base)
        self.assertEqual(self.hermes_lines(), [])

    def test_local_mode_still_runs(self):
        base = self.make_base("local")
        self.add_local_briefs(base, ["local1"])
        self.write_health(base)
        r = self.runner(base, parallel=1)
        r.schedule_pass(False, False)
        self.wait_children(r)
        self.assertEqual(len(self.hermes_lines()), 1)
        self.assertTrue((base / "done" / "local1.md").exists())
        claims = json.loads((base / "claims.json").read_text())["claims"]
        self.assertEqual(claims["local1"]["status"], "done")
        self.assertTrue(claims["local1"].get("started_at"))
        self.assertTrue(claims["local1"].get("finished_at"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
