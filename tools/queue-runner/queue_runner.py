#!/usr/bin/env python3
"""Queue runner for Hermes piece briefs.

Reads brief files from `<base>/queue/*.md`, each with YAML front matter:

    ---
    piece: queue-runner
    branch: l2/queue-runner
    provider: deepseek
    model: deepseek-flash
    cwd: ~/projects/n21-queue-runner   # optional
    ---
    <prompt body>

While fewer than N tasks run, CPU < 60% and WSL memory < 75% continuously for
2 minutes, and the local Asia/Kolkata time is before STOP_AT, it starts the
next unclaimed brief by calling the Hermes CLI exactly like the Hermes MCP
bridge (hermes_mcp_bridge.py):

    hermes --in <cwd> -m <model> --provider <provider> --yolo -z <prompt>

Bookkeeping lives next to the queue directory:
    queue/*.md      waiting briefs
    running/*.md    in-flight briefs (+ .log, .meta.json)
    done/*.md       finished ok (+ .log, .meta.json)
    failed/*.md     finished non-zero (+ .log, .meta.json)
    claims.json     shared claims {piece: {piece, host, started_at, ...}}
    claims.lock     flock file guarding read-modify-write of claims.json
    status.json     running / queued / done / failed / cpu / mem snapshot
    health.json     sustained-health bookkeeping (ok_since timestamp)

Standard library only.
"""

from __future__ import annotations

import argparse
import fcntl
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import time
from datetime import datetime, time as dtime, timezone
from pathlib import Path

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None  # type: ignore

CPU_MAX_PCT = 60.0
MEM_MAX_PCT = 75.0
DEFAULT_HEALTH_WAIT_S = 120.0
DEFAULT_N_MAX = 12
DEFAULT_PARALLEL = 2
POLL_S = 5.0
STOP_TZ = "Asia/Kolkata"
META_SUFFIX = ".meta.json"


# --------------------------------------------------------------------------- #
# Utilities
# --------------------------------------------------------------------------- #

def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def atomic_write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2, sort_keys=True)
        fh.write("\n")
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)


def read_json(path: Path, default):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (FileNotFoundError, json.JSONDecodeError, ValueError):
        return default


def parse_front_matter(text: str):
    """Return (meta dict, body str). Minimal `key: value` YAML subset."""
    meta = {}
    body = text
    lines = text.splitlines()
    if lines and lines[0].strip() == "---":
        end = None
        for i in range(1, len(lines)):
            if lines[i].strip() == "---":
                end = i
                break
        if end is not None:
            for raw in lines[1:end]:
                line = raw.strip()
                if not line or line.startswith("#") or ":" not in line:
                    continue
                key, val = line.split(":", 1)
                key = key.strip()
                val = val.strip()
                if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
                    val = val[1:-1]
                meta[key] = val
            body = "\n".join(lines[end + 1:]).strip()
        else:
            body = "\n".join(lines[1:]).strip()
    return meta, body


def load_brief(path: Path):
    text = path.read_text(encoding="utf-8")
    meta, body = parse_front_matter(text)
    return meta, body, text


def valid_brief(meta: dict) -> str | None:
    for key in ("piece", "branch", "provider", "model"):
        if not str(meta.get(key, "")).strip():
            return f"missing front-matter field: {key}"
    return None


def piece_slug(piece: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "-", piece.strip()).strip("-") or "piece"


def brief_prompt(meta: dict, body: str, raw: str) -> str:
    text = body.strip() if body.strip() else raw.strip()
    return (
        f"PIECE={meta.get('piece')} BRANCH={meta.get('branch')}\n\n{text}"
    )


# --------------------------------------------------------------------------- #
# Resource probes
# --------------------------------------------------------------------------- #

def _cpu_times():
    with open("/proc/stat", "r", encoding="utf-8") as fh:
        parts = fh.readline().split()
    nums = [int(x) for x in parts[1:]]
    idle = nums[3] + (nums[4] if len(nums) > 4 else 0)
    total = sum(nums)
    return idle, total


def cpu_percent(interval: float = 0.2) -> float:
    try:
        idle1, total1 = _cpu_times()
        time.sleep(interval)
        idle2, total2 = _cpu_times()
        dt = total2 - total1
        if dt <= 0:
            return 0.0
        busy = dt - (idle2 - idle1)
        return round(max(0.0, min(100.0, busy * 100.0 / dt)), 1)
    except Exception:
        return 0.0


def mem_percent() -> float:
    info = {}
    try:
        with open("/proc/meminfo", "r", encoding="utf-8") as fh:
            for line in fh:
                k, _, rest = line.partition(":")
                parts = rest.split()
                if parts:
                    info[k.strip()] = int(parts[0])
        total = info.get("MemTotal", 0)
        avail = info.get("MemAvailable", info.get("MemFree", 0))
        if total <= 0:
            return 0.0
        return round((total - avail) * 100.0 / total, 1)
    except Exception:
        return 0.0


# --------------------------------------------------------------------------- #
# Claims (cross-host safe via flock + atomic replace)
# --------------------------------------------------------------------------- #

def claims_path_for(base: Path) -> Path:
    return base / "claims.json"


def with_claims_lock(base: Path, mutate=None):
    """Run mutate(claims_doc) under an exclusive lock and persist atomically."""
    base.mkdir(parents=True, exist_ok=True)
    lock_path = base / "claims.lock"
    cpath = claims_path_for(base)
    with open(lock_path, "w", encoding="utf-8") as lf:
        fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
        try:
            doc = read_json(cpath, None)
            if not isinstance(doc, dict) or not isinstance(doc.get("claims"), dict):
                doc = {"claims": {}}
            result = mutate(doc) if mutate else None
            if mutate is not None:
                atomic_write_json(cpath, doc)
            return result
        finally:
            fcntl.flock(lf.fileno(), fcntl.LOCK_UN)


def read_claims(base: Path) -> dict:
    doc = read_json(claims_path_for(base), {"claims": {}})
    if not isinstance(doc, dict) or not isinstance(doc.get("claims"), dict):
        return {}
    return doc["claims"]


def ensure_claims_file(base: Path) -> None:
    base.mkdir(parents=True, exist_ok=True)
    cpath = claims_path_for(base)
    if not cpath.exists():
        with open(base / "claims.lock", "w", encoding="utf-8") as lf:
            fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
            try:
                if not cpath.exists():
                    atomic_write_json(cpath, {"claims": {}})
            finally:
                fcntl.flock(lf.fileno(), fcntl.LOCK_UN)


def try_claim(base: Path, piece: str, brief_name: str, host: str) -> bool:
    """Atomically claim a piece if nobody (including us) has claimed it."""
    def mutate(doc):
        claims = doc["claims"]
        if piece in claims:
            return False
        claims[piece] = {
            "piece": piece,
            "host": host,
            "started_at": now_iso(),
            "brief": brief_name,
            "status": "running",
        }
        return True

    return bool(with_claims_lock(base, mutate))


def release_claim(base: Path, piece: str) -> None:
    def mutate(doc):
        doc["claims"].pop(piece, None)
    with_claims_lock(base, mutate)


def finish_claim(base: Path, piece: str, status: str, returncode) -> None:
    def mutate(doc):
        entry = doc["claims"].get(piece)
        if entry is None:
            return
        entry["status"] = status
        entry["finished_at"] = now_iso()
        entry["returncode"] = returncode
    with_claims_lock(base, mutate)


# --------------------------------------------------------------------------- #
# Stop time
# --------------------------------------------------------------------------- #

def parse_stop_at(value: str | None):
    if not value:
        return None
    m = re.match(r"^(\d{1,2}):(\d{2})$", value.strip())
    if not m:
        return None
    hh, mm = int(m.group(1)), int(m.group(2))
    if not (0 <= hh <= 23 and 0 <= mm <= 59):
        return None
    return dtime(hh, mm)


def now_in_stop_tz():
    if ZoneInfo is not None:
        try:
            return datetime.now(ZoneInfo(STOP_TZ))
        except Exception:
            pass
    return datetime.now(timezone.utc)


def after_stop_at(stop_at) -> bool:
    if stop_at is None:
        return False
    now = now_in_stop_tz()
    return (now.hour, now.minute) >= (stop_at.hour, stop_at.minute)


# --------------------------------------------------------------------------- #
# Runner
# --------------------------------------------------------------------------- #

class Runner:
    def __init__(self, args):
        self.args = args
        self.queue_dir = Path(args.queue).expanduser().resolve()
        self.base = self.queue_dir.parent
        self.queue_dir.mkdir(parents=True, exist_ok=True)
        self.running_dir = self.base / "running"
        self.done_dir = self.base / "done"
        self.failed_dir = self.base / "failed"
        self.dry_run = bool(args.dry_run)
        if not self.dry_run:
            for d in (self.running_dir, self.done_dir, self.failed_dir):
                d.mkdir(parents=True, exist_ok=True)
        self.n_max = max(1, int(args.n_max))
        self.parallel = max(1, min(int(args.parallel), self.n_max))
        self.health_wait = max(0.0, float(args.health_wait))
        self.stop_at = parse_stop_at(args.stop_at)
        self.hermes_bin = args.hermes_bin or shutil.which("hermes") or str(
            Path.home() / ".local" / "bin" / "hermes"
        )
        self.host = socket.gethostname()
        self.children = {}  # piece -> task dict
        self._last_cpu = 0.0
        self._last_mem = 0.0

    # ---- queue scanning ------------------------------------------------- #

    def scan_queue(self):
        briefs = []
        for path in sorted(self.queue_dir.glob("*.md")):
            try:
                meta, body, raw = load_brief(path)
            except Exception as exc:
                briefs.append({
                    "path": path, "meta": {}, "body": "", "raw": "",
                    "invalid": f"unreadable: {exc}",
                })
                continue
            err = valid_brief(meta)
            briefs.append({
                "path": path, "meta": meta, "body": body, "raw": raw,
                "invalid": err,
            })
        return briefs

    def sample_resources(self, interval: float = 0.2):
        self._last_cpu = cpu_percent(interval)
        self._last_mem = mem_percent()
        return self._last_cpu, self._last_mem

    def update_health_gate(self, healthy: bool) -> bool:
        """Track continuous healthy window in health.json. True when gate open."""
        hpath = self.base / "health.json"
        now = time.time()
        doc = read_json(hpath, {})
        ok_since = doc.get("ok_since") if isinstance(doc, dict) else None
        if not healthy:
            ok_since = None
        elif ok_since is None:
            ok_since = now
        if self.dry_run:
            # never persist dry-run state
            pass
        else:
            atomic_write_json(hpath, {"ok_since": ok_since, "updated_at": now_iso()})
        if ok_since is None:
            return False
        return (now - float(ok_since)) >= self.health_wait

    # ---- spawn / reap --------------------------------------------------- #

    def make_cmd(self, brief):
        meta = brief["meta"]
        cwd = str(Path(meta.get("cwd") or os.getcwd()).expanduser())
        prompt = brief_prompt(meta, brief["body"], brief["raw"])
        cmd = [self.hermes_bin, "--in", cwd]
        cmd += ["-m", meta["model"]]
        cmd += ["--provider", meta["provider"]]
        cmd += ["--yolo"]
        cmd += ["-z", prompt]
        return cmd, cwd, prompt

    def start_brief(self, brief):
        meta = brief["meta"]
        piece = str(meta["piece"]).strip()
        path: Path = brief["path"]
        slug = piece_slug(piece)
        if not try_claim(self.base, piece, path.name, self.host):
            return None

        # Never overwrite an existing running brief name.
        running_brief = self.running_dir / path.name
        if running_brief.exists():
            running_brief = self.running_dir / f"{slug}-{int(time.time())}.md"
        log_path = self.running_dir / (running_brief.stem + ".log")
        meta_path = self.running_dir / (running_brief.stem + META_SUFFIX)
        try:
            os.replace(path, running_brief)
        except Exception as exc:
            release_claim(self.base, piece)
            print(f"[queue-runner] could not move {path}: {exc}", file=sys.stderr)
            return None

        cmd, cwd, prompt = self.make_cmd(brief)
        env = os.environ.copy()
        env["PWD"] = cwd
        env["TERMINAL_CWD"] = cwd
        env.setdefault("OLDPWD", cwd)
        env.setdefault("PATH", "/usr/local/bin:/usr/bin:/bin:" + str(Path.home() / ".local/bin"))
        env.setdefault("HOME", str(Path.home()))

        log_fh = open(log_path, "wb")
        try:
            proc = subprocess.Popen(
                cmd,
                cwd=cwd,
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=log_fh,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        except Exception as exc:
            log_fh.write(f"failed to start hermes: {exc}\n".encode())
            log_fh.close()
            fail_brief = self.failed_dir / running_brief.name
            try:
                os.replace(running_brief, fail_brief)
                os.replace(log_path, self.failed_dir / log_path.name)
            except Exception:
                pass
            finish_claim(self.base, piece, "failed", None)
            print(f"[queue-runner] failed to spawn {piece}: {exc}", file=sys.stderr)
            return None
        finally:
            try:
                if not log_fh.closed:
                    log_fh.close()
            except Exception:
                pass

        started_at = now_iso()
        rec = {
            "piece": piece,
            "branch": meta.get("branch"),
            "file": running_brief.name,
            "log": log_path.name,
            "pid": proc.pid,
            "started_at": started_at,
            "host": self.host,
            "cwd": cwd,
        }
        atomic_write_json(meta_path, rec)
        task = {
            "piece": piece,
            "proc": proc,
            "brief": running_brief,
            "log": log_path,
            "meta_path": meta_path,
            "started_at": started_at,
        }
        self.children[piece] = task
        print(f"[queue-runner] started {piece} pid={proc.pid} log={log_path}")
        return task

    def finalize(self, piece: str, returncode):
        task = self.children.pop(piece, None)
        if task is None:
            return
        ok = returncode == 0
        dest_dir = self.done_dir if ok else self.failed_dir
        dest_dir.mkdir(parents=True, exist_ok=True)
        brief_dst = dest_dir / task["brief"].name
        log_dst = dest_dir / task["log"].name
        meta_dst = dest_dir / task["meta_path"].name
        try:
            if task["brief"].exists():
                os.replace(task["brief"], brief_dst)
            if task["log"].exists():
                os.replace(task["log"], log_dst)
            rec = read_json(task["meta_path"], {}) if task["meta_path"].exists() else {}
            rec.update({
                "piece": piece,
                "returncode": returncode,
                "finished_at": now_iso(),
                "result": "done" if ok else "failed",
                "log": log_dst.name,
            })
            if rec:
                atomic_write_json(meta_dst, rec)
            if task["meta_path"].exists():
                task["meta_path"].unlink()
        except Exception as exc:
            print(f"[queue-runner] finalize {piece} error: {exc}", file=sys.stderr)
        finish_claim(self.base, piece, "done" if ok else "failed", returncode)
        print(f"[queue-runner] {'done' if ok else 'failed'} {piece} rc={returncode} -> {dest_dir}")

    def reap(self):
        for piece, task in list(self.children.items()):
            rc = task["proc"].poll()
            if rc is not None:
                self.finalize(piece, rc)

    # ---- status --------------------------------------------------------- #

    def build_status(self, gate_open: bool, after_stop: bool, health_ok_since):
        running = []
        for piece, task in self.children.items():
            running.append({
                "piece": piece,
                "file": task["brief"].name,
                "log": task["log"].name,
                "pid": task["proc"].pid,
                "started_at": task["started_at"],
                "host": self.host,
            })
        # Include untracked briefs left in running/ from a previous invocation.
        seen_files = {r["file"] for r in running}
        if self.running_dir.exists():
            for p in sorted(self.running_dir.glob("*.md")):
                if p.name in seen_files:
                    continue
                meta, _, _ = load_brief(p)
                running.append({
                    "piece": meta.get("piece", p.stem),
                    "file": p.name,
                    "log": p.with_suffix(".log").name,
                    "pid": None,
                    "started_at": None,
                    "host": None,
                })

        claims = read_claims(self.base) if claims_path_for(self.base).exists() else {}
        queued = []
        for b in self.scan_queue():
            piece = str(b["meta"].get("piece", "")).strip() or b["path"].stem
            queued.append({
                "piece": piece,
                "file": b["path"].name,
                "branch": b["meta"].get("branch"),
                "claimed": piece in claims,
                "invalid": b.get("invalid"),
            })

        def scan_dir(d: Path):
            items = []
            if d.exists():
                for p in sorted(d.glob("*.md")):
                    meta, _, _ = load_brief(p)
                    items.append({
                        "piece": meta.get("piece", p.stem),
                        "file": p.name,
                        "log": p.with_suffix(".log").name if p.with_suffix(".log").exists() else None,
                    })
            return items

        done = scan_dir(self.done_dir)
        failed = scan_dir(self.failed_dir)
        status = {
            "updated_at": now_iso(),
            "host": self.host,
            "dry_run": self.dry_run,
            "running": running,
            "queued": queued,
            "done": done,
            "failed": failed,
            "counts": {
                "running": len(running),
                "queued": len(queued),
                "done": len(done),
                "failed": len(failed),
            },
            "cpu": self._last_cpu,
            "mem": self._last_mem,
            "gates": {
                "parallel": self.parallel,
                "n_max": self.n_max,
                "cpu_max": CPU_MAX_PCT,
                "mem_max": MEM_MAX_PCT,
                "health_wait_s": self.health_wait,
                "health_ok_since": health_ok_since,
                "gate_open": gate_open,
                "after_stop_at": after_stop,
                "stop_at": self.stop_at.strftime("%H:%M") if self.stop_at else None,
                "stop_tz": STOP_TZ,
                "hermes_bin": self.hermes_bin,
            },
        }
        if not self.dry_run:
            atomic_write_json(self.base / "status.json", status)
        else:
            # Dry-run still writes status.json (it is bookkeeping, not scheduling).
            atomic_write_json(self.base / "status.json", status)
        return status

    # ---- scheduling ----------------------------------------------------- #

    def schedule_pass(self, dry_run: bool, once: bool):
        cpu, mem = self.sample_resources()
        stop_blocked = after_stop_at(self.stop_at)
        healthy = cpu < CPU_MAX_PCT and mem < MEM_MAX_PCT
        gate_open = self.update_health_gate(healthy)
        health_doc = read_json(self.base / "health.json", {})
        ok_since = health_doc.get("ok_since") if isinstance(health_doc, dict) else None

        claims = read_claims(self.base) if claims_path_for(self.base).exists() else {}
        free = self.parallel - len(self.children)
        candidates = []
        skipped_claimed = []
        skipped_invalid = []
        for b in self.scan_queue():
            meta = b["meta"]
            piece = str(meta.get("piece", "")).strip() or b["path"].stem
            if b.get("invalid"):
                skipped_invalid.append((piece, b["invalid"]))
                continue
            if piece in claims:
                skipped_claimed.append(piece)
                continue
            candidates.append((piece, b))

        print(
            f"[queue-runner] cpu={cpu}% mem={mem}% running={len(self.children)}/"
            f"{self.parallel} gate_open={gate_open} "
            f"after_stop_at={stop_blocked} free_slots={max(0, free)}"
        )

        started = []
        if dry_run:
            ensure_claims_file(self.base)
            limit = max(0, free)
            picks = [c for c in candidates if c[0] not in {p for p, _ in skipped_invalid}][:limit]
            for piece, b in picks:
                meta = b["meta"]
                cmd, cwd, _ = self.make_cmd(b)
                print(
                    f"[dry-run] would start piece={piece} branch={meta.get('branch')} "
                    f"brief={b['path'].name} provider={meta.get('provider')} "
                    f"model={meta.get('model')} cwd={cwd}"
                )
                print(f"[dry-run]   cmd: {' '.join(cmd[:8])} -z <prompt>")
                started.append({"piece": piece, "file": b["path"].name, "cmd": cmd[:8] + ["-z", "<prompt>"]})
            if not picks:
                print("[dry-run] would start nothing")
            self.build_status(gate_open, stop_blocked, ok_since)
            print(f"[queue-runner] dry-run complete; status={self.base / 'status.json'}")
            return started

        if stop_blocked:
            print(f"[queue-runner] STOP_AT {self.stop_at.strftime('%H:%M')} {STOP_TZ} passed; not starting new tasks")
        elif not gate_open:
            reason = "health thresholds" if not healthy else f"sustained healthy window (<{int(self.health_wait)}s)"
            print(f"[queue-runner] gate closed ({reason}); not starting new tasks")
        else:
            while self.children and len(self.children) >= self.parallel:
                break
            for piece, b in candidates:
                if len(self.children) >= self.parallel:
                    break
                task = self.start_brief(b)
                if task:
                    started.append({"piece": piece, "file": b["path"].name})

        self.build_status(gate_open, stop_blocked, ok_since)
        if once and self.children:
            # One pass: wait for what we just started so briefs reach done/failed.
            print(f"[queue-runner] --once waiting for {len(self.children)} task(s)")
            while self.children:
                self.reap()
                if self.children:
                    time.sleep(1.0)
            self.build_status(gate_open, stop_blocked, ok_since)
        return started

    def run(self):
        once = bool(self.args.once)
        if once:
            self.schedule_pass(self.dry_run, True)
            return
        print(f"[queue-runner] watching {self.queue_dir} (parallel={self.parallel}, n_max={self.n_max})")
        stopping = {"flag": False}

        def handle_signal(signum, frame):
            stopping["flag"] = True
            print(f"[queue-runner] signal {signum}; finishing tracked tasks then exiting")

        signal.signal(signal.SIGINT, handle_signal)
        signal.signal(signal.SIGTERM, handle_signal)
        while not stopping["flag"]:
            self.reap()
            self.schedule_pass(False, False)
            deadline = time.time() + float(self.args.poll)
            while time.time() < deadline and not stopping["flag"]:
                self.reap()
                time.sleep(min(0.5, max(0.05, deadline - time.time())))
        while self.children:
            self.reap()
            if self.children:
                time.sleep(1.0)
        self.build_status(False, after_stop_at(self.stop_at), None)


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #

def parse_args(argv=None):
    p = argparse.ArgumentParser(
        description="Hermes queue runner for piece briefs (queue/*.md).",
    )
    p.add_argument(
        "--queue",
        default=os.environ.get("QUEUE_DIR", "queue"),
        help="queue folder with *.md briefs (default: ./queue or $QUEUE_DIR)",
    )
    p.add_argument(
        "--parallel", "-N",
        type=int,
        default=int(os.environ.get("N", os.environ.get("PARALLEL", str(DEFAULT_PARALLEL)))),
        help="max concurrent hermes tasks (default: $N or 2)",
    )
    p.add_argument(
        "--n-max",
        type=int,
        default=int(os.environ.get("N_MAX", str(DEFAULT_N_MAX))),
        help="hard ceiling for concurrency (default: $N_MAX or 12)",
    )
    p.add_argument("--once", action="store_true", help="run one scheduling pass and exit")
    p.add_argument("--dry-run", action="store_true", help="print what would start; start nothing")
    p.add_argument(
        "--poll",
        type=float,
        default=float(os.environ.get("POLL_S", str(POLL_S))),
        help="seconds between scheduling passes in daemon mode",
    )
    p.add_argument(
        "--health-wait",
        type=float,
        default=float(os.environ.get("HEALTH_WAIT_S", str(DEFAULT_HEALTH_WAIT_S))),
        help="seconds the CPU/memory condition must hold continuously (default 120)",
    )
    p.add_argument(
        "--stop-at",
        default=os.environ.get("STOP_AT"),
        help="HH:MM in Asia/Kolkata; never start new tasks at/after this time",
    )
    p.add_argument(
        "--hermes-bin",
        default=os.environ.get("HERMES_BIN"),
        help="path to hermes CLI (default: which hermes)",
    )
    return p.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    if args.stop_at and parse_stop_at(args.stop_at) is None:
        print(f"[queue-runner] warning: invalid STOP_AT {args.stop_at!r} (expected HH:MM)", file=sys.stderr)
    Runner(args).run()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
