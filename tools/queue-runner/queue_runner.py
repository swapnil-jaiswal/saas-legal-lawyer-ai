#!/usr/bin/env python3
"""Queue runner for Hermes piece briefs.

Reads brief files from `<base>/queue/*.md` (local mode) or from a team branch
in a small git repository (`--shared-repo` / `--shared-branch`), each with
YAML front matter:

    ---
    piece: queue-runner
    branch: l2/queue-runner
    provider: deepseek
    model: deepseek-flash
    cwd: ~/projects/n21-queue-runner   # optional
    laptop: L1                          # optional: pin to one laptop
    ---
    <prompt body>

While fewer than N tasks run, CPU < 60% and WSL memory < 75% continuously for
2 minutes (clock restarts after each start), the local Asia/Kolkata time is
inside START_AFTER/STOP_AT, and a piece is free for this laptop, it claims the
next brief and starts it by calling the Hermes CLI exactly like the Hermes MCP
bridge (hermes_mcp_bridge.py):

    hermes --in <cwd> -m <model> --provider <provider> --yolo -z <prompt>

Bookkeeping lives next to the queue directory:
    queue/*.md      waiting briefs (local mode)
    running/*.md    in-flight briefs (+ .log, .meta.json)
    done/*.md       finished ok (+ .log, .meta.json)
    failed/*.md     finished non-zero (+ .log, .meta.json)
    claims.json     local claims {piece: {piece, laptop, host, ...}}
    claims.lock     flock file guarding read-modify-write of claims.json
    status.json     running / queued / done / failed / cpu / mem snapshot
    health.json     sustained-health bookkeeping (ok_since timestamp)
    backlog.json    last emitted backlog_short/backlog_needed state

Shared mode keeps queue/*.md and claims.json on `--shared-branch` of
`--shared-repo`; claims are commits pushed without force.

Standard library only.
"""

from __future__ import annotations

import argparse
import fcntl
import json
import os
import random
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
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
DEFAULT_SHARED_BRANCH = "l2/queue-state"
BACKLOG_FACTOR = 3
POLL_S = 5.0
STOP_TZ = "Asia/Kolkata"
META_SUFFIX = ".meta.json"
SHARED_CLONE_DIRNAME = ".queue-state"
DEFAULT_CONFIG_NAME = "queue-runner.config.json"
TEMPLATE_DIRNAME = "briefs"

MAX_PIECE_LEN = 60
MAX_BRANCH_LEN = 60
MAX_BASE_LEN = 64
MAX_FILE_PATH_LEN = 200
MAX_FILES = 50
MAX_ENTRY_BYTES = 16384
MAX_REASON_FIELD_LEN = 32

PIECE_TYPES = ("implement", "fix", "review", "test")
ALLOWED_ENTRY_FIELDS = {
    "type", "piece", "branch", "base", "workspace", "files", "port", "laptop",
}
FORBIDDEN_ENTRY_FIELDS = {
    "provider", "model", "yolo", "prompt", "cwd", "env", "flags", "flag",
    "args", "command", "cmd", "shell", "permissions", "approval",
    "approval_mode", "dangerously_skip_permissions",
}
DEFAULT_BASE_PATTERN = r"^(main|l2/next|l2/[a-z0-9][a-z0-9-]{0,47})$"
NAME_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$")
WORKSPACE_KEY_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,32}$")
LAPTOP_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$")
FILE_RE = re.compile(r"^[A-Za-z0-9._/@-]+$")
SAFE_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.md$")


# --------------------------------------------------------------------------- #
# Utilities / time
# --------------------------------------------------------------------------- #

def now_epoch() -> float:
    return time.time()


def now_iso() -> str:
    return datetime.fromtimestamp(now_epoch(), timezone.utc).replace(
        microsecond=0
    ).isoformat()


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
    """Permissive front matter reader for status files written by the runner."""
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


def _safe_key(key: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_-]+", "?", str(key))
    return (cleaned or "field")[:MAX_REASON_FIELD_LEN]


def _safe_name(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", str(name))
    return (cleaned or "entry")[:80]


def _has_control(value: str) -> bool:
    return any(ord(ch) < 32 or ord(ch) == 127 for ch in value)


class ConfigError(Exception):
    pass


class Config:
    """Local runner configuration. Queue entries never supply these values."""

    def __init__(self, path: Path):
        self.path = Path(path)
        self.error = None
        self.provider = None
        self.model = None
        self.yolo = False
        self.base_pattern = DEFAULT_BASE_PATTERN
        self.port_min = 1024
        self.port_max = 65535
        self.allowed_roots = []
        self.workspaces = {}
        self._load()

    def _load(self) -> None:
        try:
            raw_text = self.path.read_text(encoding="utf-8")
            if len(raw_text.encode("utf-8")) > MAX_ENTRY_BYTES:
                raise ConfigError("config too large")
            data = json.loads(raw_text)
        except FileNotFoundError:
            self.error = "config file not found"
            return
        except ConfigError as exc:
            self.error = str(exc)
            return
        except Exception:
            self.error = "config unreadable or invalid JSON"
            return
        if not isinstance(data, dict):
            self.error = "config must be a JSON object"
            return
        try:
            provider = data.get("provider")
            model = data.get("model")
            if not isinstance(provider, str) or not re.fullmatch(
                r"[A-Za-z0-9][A-Za-z0-9._/-]{0,63}", provider or ""
            ):
                raise ConfigError("invalid provider in config")
            if not isinstance(model, str) or not re.fullmatch(
                r"[A-Za-z0-9][A-Za-z0-9._/-]{0,63}", model or ""
            ):
                raise ConfigError("invalid model in config")
            self.provider = provider
            self.model = model
            yolo = data.get("yolo", False)
            if not isinstance(yolo, bool):
                raise ConfigError("yolo must be true or false")
            self.yolo = yolo  # defaults to false; approvals stay on
            pattern = data.get("base_pattern", DEFAULT_BASE_PATTERN)
            if not isinstance(pattern, str) or len(pattern) > 200:
                raise ConfigError("invalid base_pattern in config")
            try:
                re.compile(pattern)
            except re.error:
                raise ConfigError("invalid base_pattern in config")
            self.base_pattern = pattern
            pmin = data.get("port_min", 1024)
            pmax = data.get("port_max", 65535)
            if (not isinstance(pmin, int) or isinstance(pmin, bool)
                    or not isinstance(pmax, int) or isinstance(pmax, bool)
                    or not (1 <= pmin <= pmax <= 65535)):
                raise ConfigError("invalid port range in config")
            self.port_min, self.port_max = pmin, pmax
        except ConfigError as exc:
            self.error = str(exc)
            return
        cfg_dir = self.path.resolve().parent
        roots = data.get("allowed_roots", [])
        if not isinstance(roots, list):
            roots = []
        root_paths = []
        for root in roots:
            if not isinstance(root, str) or not root or _has_control(root):
                continue
            try:
                p = Path(root).expanduser()
                if not p.is_absolute():
                    p = cfg_dir / p
                real = p.resolve(strict=True)
                if real.is_dir():
                    root_paths.append(real)
            except Exception:
                continue
        self.allowed_roots = root_paths
        ws = data.get("workspaces", {})
        if not isinstance(ws, dict):
            ws = {}
        for key, value in ws.items():
            if not isinstance(key, str) or not WORKSPACE_KEY_RE.fullmatch(key):
                continue
            if not isinstance(value, str) or not value or _has_control(value):
                self.workspaces[key] = {"valid": False, "error": "invalid path"}
                continue
            try:
                p = Path(value).expanduser()
                if not p.is_absolute():
                    p = cfg_dir / p
                if not p.exists():
                    self.workspaces[key] = {
                        "valid": False, "error": "folder does not exist"}
                    continue
                real = p.resolve(strict=True)
                if not real.is_dir():
                    self.workspaces[key] = {
                        "valid": False, "error": "not a directory"}
                    continue
                if not any(real == r or r in real.parents for r in root_paths):
                    self.workspaces[key] = {
                        "valid": False, "error": "outside allow-list"}
                    continue
                self.workspaces[key] = {"valid": True, "path": str(real)}
            except Exception:
                self.workspaces[key] = {
                    "valid": False, "error": "folder refused"}
        return

    def workspace(self, key: str):
        return self.workspaces.get(key)


def parse_entry_text(text: str):
    """Strictly parse an untrusted queue entry. Returns (meta, reason)."""
    if len(text.encode("utf-8", errors="replace")) > MAX_ENTRY_BYTES:
        return None, "entry too large"
    if _has_control(text.replace("\n", "").replace("\t", "")):
        # Control characters in values are checked per field too; keep parser simple.
        pass
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return None, "missing front matter start"
    end = None
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            end = i
            break
    if end is None:
        return None, "missing front matter end"
    meta = {}
    for raw_line in lines[1:end]:
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if ":" not in line:
            return None, "malformed front matter line"
        key, val = line.split(":", 1)
        key = key.strip()
        val = val.strip()
        if not key or _has_control(key) or len(key) > MAX_REASON_FIELD_LEN:
            return None, "invalid field name"
        if key in meta:
            return None, f"duplicate field {_safe_key(key)}"
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
            val = val[1:-1]
        meta[key] = val
    body = "\n".join(lines[end + 1:]).strip()
    if body:
        return None, "free-form body not allowed"
    return meta, None


def _valid_file_path(value: str) -> bool:
    if not value or len(value) > MAX_FILE_PATH_LEN:
        return False
    if _has_control(value) or "\n" in value or "\r" in value:
        return False
    if value.startswith(("/", "-", "~", "\\")):
        return False
    if "\\" in value or ".." in value:
        return False
    if not FILE_RE.fullmatch(value):
        return False
    parts = value.split("/")
    if any(part in ("", ".", "..") for part in parts):
        return False
    return True


def validate_entry(meta: dict, config: Config | None) -> tuple[dict | None, str | None]:
    if config is None or config.error:
        return None, "config unavailable"
    for key in meta:
        if key in ALLOWED_ENTRY_FIELDS:
            continue
        low = key.lower()
        if low in FORBIDDEN_ENTRY_FIELDS or low.startswith("--") or low.startswith("-"):
            return None, f"forbidden field {_safe_key(key)}"
        return None, f"unknown field {_safe_key(key)}"
    for key in ("type", "piece", "branch", "base", "workspace"):
        if key not in meta or not str(meta.get(key, "")).strip():
            return None, f"missing field {key}"
    etype = str(meta["type"])
    if len(etype) > 32:
        return None, "field too long: type"
    if etype not in PIECE_TYPES:
        return None, "unknown piece type"
    tpath = Path(__file__).resolve().parent / TEMPLATE_DIRNAME / f"{etype}.md"
    try:
        template = tpath.read_text(encoding="utf-8")
    except Exception:
        return None, "brief template missing"
    if not template.strip():
        return None, "brief template empty"

    piece = str(meta["piece"])
    if len(piece) > MAX_PIECE_LEN:
        return None, "field too long: piece"
    if not NAME_RE.fullmatch(piece):
        return None, "invalid piece"
    branch_name = str(meta["branch"])
    if len(branch_name) > MAX_BRANCH_LEN:
        return None, "field too long: branch"
    if not NAME_RE.fullmatch(branch_name):
        return None, "invalid branch"
    branch = f"l2/{branch_name}"

    base = str(meta["base"])
    if len(base) > MAX_BASE_LEN:
        return None, "field too long: base"
    if _has_control(base) or not re.fullmatch(config.base_pattern, base):
        return None, "base not allowed"
    if base.startswith("-") or ".." in base:
        return None, "base not allowed"

    workspace = str(meta["workspace"])
    if len(workspace) > 33:
        return None, "field too long: workspace"
    if not WORKSPACE_KEY_RE.fullmatch(workspace):
        return None, "invalid workspace"
    ws = config.workspace(workspace)
    if ws is None:
        return None, "unknown workspace"
    if not ws.get("valid"):
        return None, f"workspace refused: {ws.get('error', 'invalid')}"

    files = []
    if "files" in meta:
        raw_files = str(meta["files"])
        if len(raw_files) > MAX_FILE_PATH_LEN * MAX_FILES:
            return None, "field too long: files"
        if raw_files.strip():
            for item in raw_files.split(","):
                path = item.strip()
                if len(path) > MAX_FILE_PATH_LEN:
                    return None, "field too long: files"
                if not _valid_file_path(path):
                    return None, "invalid file path"
                files.append(path)
        if len(files) > MAX_FILES:
            return None, "too many files"

    port = None
    if "port" in meta:
        raw_port = str(meta["port"])
        if len(raw_port) > 5:
            return None, "field too long: port"
        if not re.fullmatch(r"[0-9]{1,5}", raw_port):
            return None, "invalid port"
        port = int(raw_port)
        if port < config.port_min or port > config.port_max:
            return None, "port out of range"

    laptop = ""
    if "laptop" in meta:
        laptop = str(meta["laptop"])
        if len(laptop) > 32:
            return None, "field too long: laptop"
        if not LAPTOP_RE.fullmatch(laptop):
            return None, "invalid laptop"

    validated = {
        "type": etype,
        "piece": piece,
        "branch": branch,
        "base": base,
        "workspace": workspace,
        "workspace_path": ws["path"],
        "files": files,
        "port": port,
        "laptop": laptop,
        "template": template,
    }
    return validated, None


def parse_and_validate(text: str, config: Config | None) -> dict:
    meta, err = parse_entry_text(text)
    if err:
        return {"meta": {}, "validated": None, "invalid": err, "raw": text}
    validated, err = validate_entry(meta, config)
    if err:
        return {"meta": {}, "validated": None, "invalid": err, "raw": text}
    clean_meta = {
        "type": validated["type"],
        "piece": validated["piece"],
        "branch": validated["branch"],
        "base": validated["base"],
        "workspace": validated["workspace"],
        "files": ", ".join(validated["files"]),
        "port": "" if validated["port"] is None else str(validated["port"]),
        "laptop": validated["laptop"],
    }
    return {"meta": clean_meta, "validated": validated, "invalid": None,
            "raw": text}


def piece_slug(piece: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "-", piece.strip()).strip("-") or "piece"


def render_brief_prompt(validated: dict) -> str:
    fields = {
        "piece": validated["piece"],
        "branch": validated["branch"],
        "base": validated["base"],
        "workspace": validated["workspace"],
        "workspace_path": validated["workspace_path"],
        "files": ", ".join(validated["files"]),
        "port": "" if validated["port"] is None else str(validated["port"]),
        "laptop": validated.get("laptop", ""),
        "type": validated["type"],
    }

    def sub(match):
        key = match.group(1)
        if key not in fields:
            return match.group(0)
        return json.dumps(fields[key])

    return re.sub(r"\{\{\s*([A-Za-z0-9_]+)\s*\}\}", sub,
                  validated["template"])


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
# Local claims (flock + atomic replace)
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


def _claim_entry(piece: str, brief_name: str, laptop: str, host: str, status: str):
    stamp = now_iso()
    return {
        "piece": piece,
        "laptop": laptop,
        "host": host,
        "claimed_at": stamp,
        "started_at": stamp,
        "brief": brief_name,
        "status": status,
    }


def try_claim(base: Path, piece: str, brief_name: str, laptop: str,
              host: str = "") -> bool:
    """Atomically claim a piece if nobody (including us) has claimed it."""
    def mutate(doc):
        claims = doc["claims"]
        if piece in claims:
            return False
        claims[piece] = _claim_entry(piece, brief_name, laptop, host, "running")
        return True

    return bool(with_claims_lock(base, mutate))


def record_local_claim(base: Path, piece: str, brief_name: str, laptop: str,
                       host: str = "") -> None:
    """Mirror a shared claim into the local base without gating on it."""
    def mutate(doc):
        if piece not in doc["claims"]:
            doc["claims"][piece] = _claim_entry(
                piece, brief_name, laptop, host, "running"
            )
    with_claims_lock(base, mutate)


def release_claim(base: Path, piece: str) -> None:
    def mutate(doc):
        doc["claims"].pop(piece, None)
    with_claims_lock(base, mutate)


def finish_claim(base: Path, piece: str, status: str, returncode,
                 laptop: str | None = None) -> None:
    def mutate(doc):
        entry = doc["claims"].get(piece)
        if entry is None:
            return
        entry["status"] = status
        entry["finished_at"] = now_iso()
        entry["returncode"] = returncode
        if laptop:
            entry["laptop"] = laptop
    with_claims_lock(base, mutate)


# --------------------------------------------------------------------------- #
# Daily window (Asia/Kolkata)
# --------------------------------------------------------------------------- #

def parse_stop_at(value: str | None):
    if not value:
        return None
    m = re.match(r"^(\d{1,2}):(\d{2})$", str(value).strip())
    if not m:
        return None
    hh, mm = int(m.group(1)), int(m.group(2))
    if not (0 <= hh <= 23 and 0 <= mm <= 59):
        return None
    return dtime(hh, mm)


def stop_zone():
    if ZoneInfo is not None:
        try:
            return ZoneInfo(STOP_TZ)
        except Exception:
            pass
    return timezone.utc


def now_in_stop_tz():
    return datetime.fromtimestamp(now_epoch(), stop_zone())


def in_allowed_window(start_after, stop_at, now: datetime) -> bool:
    """True when `now` is inside the daily HH:MM window in Asia/Kolkata."""
    if start_after is None and stop_at is None:
        return True
    if now.tzinfo is None:
        now = now.replace(tzinfo=stop_zone())
    else:
        now = now.astimezone(stop_zone())
    cur = (now.hour, now.minute)
    sa = (start_after.hour, start_after.minute) if start_after else None
    st = (stop_at.hour, stop_at.minute) if stop_at else None
    if sa is None:
        return cur < st
    if st is None:
        return cur >= sa
    if sa < st:
        return sa <= cur < st
    if sa > st:  # crosses midnight, e.g. 22:00 .. 06:00
        return cur >= sa or cur < st
    return False


def window_allows_now(start_after, stop_at) -> bool:
    return in_allowed_window(start_after, stop_at, now_in_stop_tz())


def after_stop_at(stop_at) -> bool:
    if stop_at is None:
        return False
    return not window_allows_now(None, stop_at)


# --------------------------------------------------------------------------- #
# Shared git state (queue/*.md + claims.json on a branch)
# --------------------------------------------------------------------------- #

class SharedError(Exception):
    pass


def normalize_repo_path(repo: str) -> str:
    text = str(repo)
    if "://" in text or text.startswith("git@") or text.startswith("file:"):
        return text
    return str(Path(text).expanduser().resolve())


class SharedRepo:
    """Git-backed shared queue list + claims. Never force-pushes."""

    def __init__(self, repo: str, branch: str, clone_dir: Path | None = None,
                 config: Config | None = None):
        self._arg_error = None
        if str(repo).startswith("-"):
            self._arg_error = "refusing repo starting with '-'"
        elif str(branch).startswith("-"):
            self._arg_error = "refusing branch starting with '-'"
        self.repo = normalize_repo_path(repo)
        self.branch = branch
        self.config = config
        self._temporary = clone_dir is None
        if clone_dir is None:
            self._temp_root = Path(tempfile.mkdtemp(prefix="qr-shared-"))
            self.clone_dir = self._temp_root / "repo"
        else:
            self._temp_root = None
            self.clone_dir = Path(clone_dir)
        self.last_error = ""

    @staticmethod
    def _refuse_dash(value: str, what: str) -> None:
        if str(value).startswith("-"):
            raise SharedError(f"refusing {what} starting with '-'")

    def cleanup(self) -> None:
        if self._temporary:
            shutil.rmtree(self._temp_root or self.clone_dir, ignore_errors=True)

    def _git(self, args, cwd: Path | None = None, check: bool = False,
             timeout: float = 30.0):
        env = os.environ.copy()
        env["GIT_TERMINAL_PROMPT"] = "0"
        env["GIT_AUTHOR_NAME"] = "queue-runner"
        env["GIT_AUTHOR_EMAIL"] = "queue-runner@localhost"
        env["GIT_COMMITTER_NAME"] = "queue-runner"
        env["GIT_COMMITTER_EMAIL"] = "queue-runner@localhost"
        run_cwd = str(cwd) if cwd is not None and Path(cwd).exists() else None
        try:
            if " -- " not in f" {' '.join(str(a) for a in args)} ":
                raise SharedError("internal error: git call without --")
            proc = subprocess.run(
                ["git", *args], cwd=run_cwd, capture_output=True, text=True,
                env=env, timeout=timeout, shell=False,
            )
        except Exception as exc:
            self.last_error = str(exc)
            if check:
                raise SharedError(self.last_error)
            return subprocess.CompletedProcess(["git", *args], 1, "", str(exc))
        if check and proc.returncode != 0:
            msg = (proc.stderr or proc.stdout or "").strip()
            self.last_error = msg or f"git {' '.join(args)} failed"
            raise SharedError(self.last_error)
        return proc

    def reachable(self) -> bool:
        parent = self.clone_dir.parent
        if self._arg_error:
            self.last_error = self._arg_error
            return False
        try:
            self._refuse_dash(self.repo, "repo")
            self._refuse_dash(self.branch, "branch")
        except SharedError as exc:
            self.last_error = str(exc)
            return False
        p = self._git(
            ["ls-remote", "--heads", "--", self.repo,
             f"refs/heads/{self.branch}"],
            cwd=parent if parent.exists() else None,
        )
        if p.returncode != 0:
            self.last_error = (p.stderr or p.stdout or "remote error").strip()
            return False
        if not p.stdout.strip():
            self.last_error = f"branch {self.branch} not found on remote"
            return False
        return True

    def sync(self) -> bool:
        """Fetch the shared branch into the local clone. False if unreachable."""
        try:
            if self._arg_error:
                self.last_error = self._arg_error
                return False
            self._refuse_dash(self.repo, "repo")
            self._refuse_dash(self.branch, "branch")
            if not (self.clone_dir / ".git").exists():
                if not self.reachable():
                    return False
                self.clone_dir.mkdir(parents=True, exist_ok=True)
                self._git(["init", "-q", "--"], cwd=self.clone_dir, check=True)
                self._git(
                    ["remote", "add", "--", "origin", self.repo],
                    cwd=self.clone_dir, check=True,
                )
            p = self._git(
                ["fetch", "-q", "--", "origin", f"refs/heads/{self.branch}"],
                cwd=self.clone_dir,
            )
            if p.returncode != 0:
                self.last_error = (p.stderr or p.stdout or "fetch failed").strip()
                return False
            self._git(
                ["checkout", "-q", "-B", self.branch, "FETCH_HEAD", "--"],
                cwd=self.clone_dir, check=True,
            )
            self._git(
                ["reset", "-q", "--hard", "FETCH_HEAD", "--"],
                cwd=self.clone_dir, check=True,
            )
            self._git(["clean", "-fdq", "--"], cwd=self.clone_dir)
            self._git(["config", "--", "user.name", "queue-runner"],
                      cwd=self.clone_dir)
            self._git(["config", "--", "user.email", "queue-runner@localhost"],
                      cwd=self.clone_dir)
            return True
        except Exception as exc:
            self.last_error = str(exc)
            return False

    def _load_claims(self) -> dict:
        doc = read_json(self.clone_dir / "claims.json", {"claims": {}})
        if not isinstance(doc, dict) or not isinstance(doc.get("claims"), dict):
            return {}
        return doc["claims"]

    def _write_claims(self, claims: dict) -> None:
        atomic_write_json(self.clone_dir / "claims.json", {"claims": claims})

    def snapshot(self):
        """Return ({claims, briefs}, None) or (None, error)."""
        if not self.sync():
            return None, self.last_error or "remote unreachable"
        claims = self._load_claims()
        briefs = []
        qdir = self.clone_dir / "queue"
        for path in sorted(qdir.glob("*.md")):
            name = path.name
            if not SAFE_NAME_RE.fullmatch(name):
                briefs.append({
                    "path": path, "name": _safe_name(name), "meta": {},
                    "validated": None, "raw": "", "shared": True,
                    "invalid": "invalid entry filename",
                })
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except Exception:
                briefs.append({
                    "path": path, "name": name, "meta": {},
                    "validated": None, "raw": "", "shared": True,
                    "invalid": "unreadable entry",
                })
                continue
            parsed = parse_and_validate(text, self.config)
            briefs.append({
                "path": path, "name": name, "meta": parsed["meta"],
                "validated": parsed["validated"], "raw": parsed["raw"],
                "invalid": parsed["invalid"], "shared": True,
            })
        return {"claims": claims, "briefs": briefs}, None

    def _push(self) -> subprocess.CompletedProcess:
        # No '+' and no --force: a rejected push is handled by refetch/retry.
        return self._git(
            ["push", "-q", "--", "origin", f"HEAD:refs/heads/{self.branch}"],
            cwd=self.clone_dir,
        )

    def claim_piece(self, piece: str, brief_name: str, laptop: str,
                    host: str = "", attempts: int = 5):
        """Claim via a non-force push. Returns (ok, reason)."""
        last_reason = "push rejected"
        for attempt in range(attempts):
            if not self.sync():
                return False, "unreachable"
            claims = self._load_claims()
            if piece in claims:
                return False, "claimed"
            claims[piece] = {
                "piece": piece,
                "laptop": laptop,
                "host": host,
                "status": "claimed",
                "claimed_at": now_iso(),
                "brief": brief_name,
            }
            self._write_claims(claims)
            self._git(["add", "--", "claims.json"], cwd=self.clone_dir, check=True)
            c = self._git(
                ["commit", "-q", "-m", f"claim {piece} by {laptop}", "--"],
                cwd=self.clone_dir,
            )
            if c.returncode != 0:
                last_reason = (c.stderr or c.stdout or "commit failed").strip()
            else:
                p = self._push()
                if p.returncode == 0:
                    return True, None
                last_reason = (p.stderr or p.stdout or "push rejected").strip()
            if attempt < attempts - 1:
                time.sleep(random.uniform(0.15, 0.45))
        return False, f"push rejected: {last_reason}"

    def release_piece(self, piece: str, laptop: str, attempts: int = 5) -> bool:
        """Release our claim with a normal non-force commit and push."""
        for attempt in range(attempts):
            if not self.sync():
                return False
            claims = self._load_claims()
            entry = claims.get(piece)
            if entry is None:
                return True
            if isinstance(entry, dict) and entry.get("laptop") not in (None, laptop):
                return False
            claims.pop(piece, None)
            self._write_claims(claims)
            self._git(["add", "--", "claims.json"], cwd=self.clone_dir, check=True)
            c = self._git(
                ["commit", "-q", "-m", f"release {piece} by {laptop}", "--"],
                cwd=self.clone_dir,
            )
            if c.returncode == 0:
                p = self._push()
                if p.returncode == 0:
                    return True
            if attempt < attempts - 1:
                time.sleep(random.uniform(0.15, 0.45))
        return False

    def finish_piece(self, piece: str, laptop: str, status: str, returncode,
                     attempts: int = 5) -> bool:
        """Record done/failed with laptop + time; push without force."""
        for attempt in range(attempts):
            if not self.sync():
                return False
            claims = self._load_claims()
            entry = claims.get(piece)
            if not isinstance(entry, dict):
                entry = {"piece": piece, "claimed_at": now_iso()}
                claims[piece] = entry
            entry["piece"] = piece
            entry["laptop"] = laptop
            entry["status"] = status
            entry["finished_at"] = now_iso()
            entry["returncode"] = returncode
            self._write_claims(claims)
            self._git(["add", "--", "claims.json"], cwd=self.clone_dir, check=True)
            c = self._git(
                ["commit", "-q", "-m", f"{status} {piece} by {laptop}", "--"],
                cwd=self.clone_dir,
            )
            if c.returncode == 0:
                p = self._push()
                if p.returncode == 0:
                    return True
            if attempt < attempts - 1:
                time.sleep(random.uniform(0.15, 0.45))
        return False


# --------------------------------------------------------------------------- #
# Runner
# --------------------------------------------------------------------------- #

class Runner:
    def __init__(self, args):
        self.args = args
        self.queue_dir = Path(args.queue).expanduser().resolve()
        self.base = self.queue_dir.parent
        self.running_dir = self.base / "running"
        self.done_dir = self.base / "done"
        self.failed_dir = self.base / "failed"
        self.dry_run = bool(args.dry_run)
        self.laptop = (
            getattr(args, "laptop", None)
            or os.environ.get("LAPTOP")
            or socket.gethostname()
        )
        self.shared_repo_arg = (
            getattr(args, "shared_repo", None)
            or os.environ.get("SHARED_REPO")
            or None
        )
        self.shared_branch = (
            getattr(args, "shared_branch", None)
            or os.environ.get("SHARED_BRANCH")
            or DEFAULT_SHARED_BRANCH
        )
        self.shared = None
        config_path = (
            getattr(args, "config", None)
            or os.environ.get("QUEUE_RUNNER_CONFIG")
            or str(Path(__file__).resolve().parent / DEFAULT_CONFIG_NAME)
        )
        self.config = Config(Path(config_path))
        self.config_error = self.config.error
        if self.shared_repo_arg:
            clone_dir = None if self.dry_run else self.base / SHARED_CLONE_DIRNAME
            self.shared = SharedRepo(
                self.shared_repo_arg, self.shared_branch, clone_dir=clone_dir,
                config=self.config,
            )
        if not self.dry_run:
            self.queue_dir.mkdir(parents=True, exist_ok=True)
            for d in (self.running_dir, self.done_dir, self.failed_dir):
                d.mkdir(parents=True, exist_ok=True)
        self.n_max = max(1, int(args.n_max))
        self.parallel = max(1, min(int(args.parallel), self.n_max))
        self.health_wait = max(0.0, float(args.health_wait))
        self.stop_at = parse_stop_at(args.stop_at)
        self.start_after = parse_stop_at(getattr(args, "start_after", None))
        self.hermes_bin = args.hermes_bin or shutil.which("hermes") or str(
            Path.home() / ".local" / "bin" / "hermes"
        )
        self.host = socket.gethostname()
        self.children = {}  # piece -> task dict
        self._last_cpu = 0.0
        self._last_mem = 0.0
        self._last_ok_since = None
        self._shared_briefs = []
        self._shared_claims = {}
        self.shared_error = None
        self.stop_requested = False
        self._rejected_logged = set()
        self.rejected_state_file = self.base / "rejected.json"
        self._last_backlog_state = None
        self._backlog_status = {
            "backlog_short": False,
            "backlog_needed": 0,
            "backlog_target": BACKLOG_FACTOR * self.parallel,
            "backlog_eligible": 0,
        }
        self.backlog_state_file = self.base / "backlog.json"

    # ---- queue scanning ------------------------------------------------- #

    def scan_queue(self):
        if self.shared is not None:
            return list(self._shared_briefs)
        briefs = []
        for path in sorted(self.queue_dir.glob("*.md")):
            name = path.name
            if not SAFE_NAME_RE.fullmatch(name):
                briefs.append({
                    "path": path, "name": _safe_name(name), "meta": {},
                    "validated": None, "raw": "", "invalid": "invalid entry filename",
                })
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except Exception:
                briefs.append({
                    "path": path, "name": name, "meta": {},
                    "validated": None, "raw": "", "invalid": "unreadable entry",
                })
                continue
            parsed = parse_and_validate(text, self.config)
            briefs.append({
                "path": path, "name": name, "meta": parsed["meta"],
                "validated": parsed["validated"], "raw": parsed["raw"],
                "invalid": parsed["invalid"],
            })
        return briefs

    def log_rejections(self, briefs):
        if self.config_error:
            marker = f"config:{self.config_error}"
            if marker not in self._rejected_logged:
                self._rejected_logged.add(marker)
                print(f"[queue-runner] config error: {self.config_error}; "
                      "no entries accepted")
            return
        if not self.dry_run:
            doc = read_json(self.rejected_state_file, {})
            if isinstance(doc, dict) and isinstance(doc.get("seen"), dict):
                self._rejected_logged.update(doc["seen"].keys())
        changed = False
        for b in briefs:
            if not b.get("invalid"):
                continue
            key = _safe_name(b.get("name") or Path(b["path"]).name)
            reason = str(b["invalid"])
            marker = f"{key}:{reason}"
            if marker in self._rejected_logged:
                continue
            self._rejected_logged.add(marker)
            changed = True
            print(f"[queue-runner] rejected {key}: {reason}")
        if changed and not self.dry_run:
            seen = {k: True for k in sorted(self._rejected_logged)
                    if not k.startswith("config:")}
            atomic_write_json(self.rejected_state_file, {"seen": seen})

    def refresh_shared(self):
        if self.shared is None:
            return True, None
        snap, err = self.shared.snapshot()
        if snap is None:
            self._shared_briefs = []
            self._shared_claims = {}
            self.shared_error = err
            return False, err
        self.shared_error = None
        self._shared_briefs = snap["briefs"]
        self._shared_claims = snap["claims"]
        return True, None

    def current_claims(self) -> dict:
        if self.shared is not None:
            return dict(self._shared_claims)
        if claims_path_for(self.base).exists():
            return read_claims(self.base)
        return {}

    def sample_resources(self, interval: float = 0.2):
        self._last_cpu = cpu_percent(interval)
        self._last_mem = mem_percent()
        return self._last_cpu, self._last_mem

    def update_health_gate(self, healthy: bool) -> bool:
        """Track continuous healthy window in health.json. True when gate open."""
        hpath = self.base / "health.json"
        now = now_epoch()
        doc = read_json(hpath, {})
        ok_since = doc.get("ok_since") if isinstance(doc, dict) else None
        if not healthy:
            ok_since = None
        elif ok_since is None:
            ok_since = now
        self._last_ok_since = ok_since
        if not self.dry_run:
            atomic_write_json(hpath, {"ok_since": ok_since, "updated_at": now_iso()})
        if ok_since is None:
            return False
        try:
            return (now - float(ok_since)) >= self.health_wait
        except (TypeError, ValueError):
            return False

    def reset_health_clock(self) -> float:
        """Restart the 2-minute healthy clock after a task start."""
        now = now_epoch()
        self._last_ok_since = now
        if not self.dry_run:
            atomic_write_json(
                self.base / "health.json",
                {"ok_since": now, "updated_at": now_iso()},
            )
        return now

    # ---- backlog -------------------------------------------------------- #

    def eligible_candidates(self, briefs, claims):
        out = []
        seen = set()
        for b in briefs:
            meta = b["meta"]
            piece = str(meta.get("piece", "")).strip() or b["path"].stem
            if b.get("invalid"):
                continue
            if piece in seen:
                continue
            if piece in claims:
                continue
            required = str(meta.get("laptop", "")).strip()
            if required and required != self.laptop:
                continue
            seen.add(piece)
            out.append((piece, b))
        return out

    def update_backlog(self, briefs, claims) -> dict:
        eligible = self.eligible_candidates(briefs, claims)
        target = BACKLOG_FACTOR * self.parallel
        count = len(eligible)
        short = count < target
        needed = max(0, target - count)
        self._backlog_status = {
            "backlog_short": short,
            "backlog_needed": needed,
            "backlog_target": target,
            "backlog_eligible": count,
        }
        state = [short, needed]
        line = (
            f"[queue-runner] backlog_short: {'true' if short else 'false'} "
            f"backlog_needed: {needed} (eligible={count} target={target})"
        )
        if self.dry_run:
            print(line)
            self._last_backlog_state = state
            return self._backlog_status
        prev = self._last_backlog_state
        if prev is None:
            doc = read_json(self.backlog_state_file, {})
            if isinstance(doc, dict) and isinstance(doc.get("state"), list):
                prev = doc.get("state")
        if state != prev:
            print(line)
            self._last_backlog_state = state
            atomic_write_json(self.backlog_state_file, {
                "backlog_short": short,
                "backlog_needed": needed,
                "backlog_target": target,
                "backlog_eligible": count,
                "state": state,
                "updated_at": now_iso(),
            })
        return self._backlog_status

    # ---- spawn / reap --------------------------------------------------- #

    def launch_guard(self):
        if self.stop_requested:
            return False, "stop requested"
        if not window_allows_now(self.start_after, self.stop_at):
            return False, "outside start/stop window"
        cpu, mem = self.sample_resources()
        if not (cpu < CPU_MAX_PCT and mem < MEM_MAX_PCT):
            return False, "resource limits exceeded"
        return True, None

    def _release_after_abort(self, piece: str):
        if self.shared is not None:
            self.shared.release_piece(piece, self.laptop)
            self._shared_claims.pop(piece, None)
        release_claim(self.base, piece)

    def _fresh_shared_brief(self, brief_name: str):
        if not SAFE_NAME_RE.fullmatch(brief_name):
            return {"name": _safe_name(brief_name), "invalid": "invalid entry filename",
                    "validated": None, "raw": ""}
        path = self.shared.clone_dir / "queue" / brief_name
        try:
            text = path.read_text(encoding="utf-8")
        except Exception:
            return {"name": brief_name, "path": path,
                    "invalid": "entry missing after claim",
                    "validated": None, "raw": ""}
        parsed = parse_and_validate(text, self.config)
        return {"name": brief_name, "path": path, "meta": parsed["meta"],
                "validated": parsed["validated"], "raw": parsed["raw"],
                "invalid": parsed["invalid"], "shared": True}

    def _fresh_local_brief(self, path: Path):
        try:
            text = path.read_text(encoding="utf-8")
        except Exception:
            return {"name": path.name, "path": path,
                    "invalid": "entry unreadable after claim",
                    "validated": None, "raw": ""}
        parsed = parse_and_validate(text, self.config)
        return {"name": path.name, "path": path, "meta": parsed["meta"],
                "validated": parsed["validated"], "raw": parsed["raw"],
                "invalid": parsed["invalid"]}

    def make_cmd(self, brief):
        validated = brief.get("validated")
        if not validated or self.config.error:
            raise ValueError("brief has not been validated")
        cwd = validated["workspace_path"]
        prompt = render_brief_prompt(validated)
        cmd = [self.hermes_bin, "--in", cwd]
        cmd += ["-m", self.config.model]
        cmd += ["--provider", self.config.provider]
        if self.config.yolo:
            cmd += ["--yolo"]
        cmd += ["-z", prompt]
        return cmd, cwd, prompt

    def start_brief(self, brief):
        if not brief.get("validated"):
            return None
        validated0 = brief["validated"]
        piece = validated0["piece"]
        path: Path = brief["path"]
        slug = piece_slug(piece)
        ok, why = self.launch_guard()
        if not ok:
            print(f"[queue-runner] not claiming {piece}: {why}")
            return None
        if self.shared is not None:
            ok, reason = self.shared.claim_piece(
                piece, path.name, self.laptop, self.host
            )
            if not ok:
                if reason != "claimed":
                    print(
                        f"[queue-runner] could not claim {piece}: {reason}",
                        file=sys.stderr,
                    )
                return None
            record_local_claim(self.base, piece, path.name, self.laptop, self.host)
            if piece not in self._shared_claims:
                self._shared_claims[piece] = {
                    "piece": piece, "laptop": self.laptop, "status": "claimed",
                    "claimed_at": now_iso(),
                }
            fresh = self._fresh_shared_brief(path.name)
        else:
            if not try_claim(
                self.base, piece, path.name, self.laptop, self.host
            ):
                return None
            fresh = self._fresh_local_brief(path)

        # Validate again after claim: the branch may have changed since scan.
        if not fresh.get("validated") or fresh.get("invalid"):
            reason = fresh.get("invalid") or "entry changed after claim"
            print(f"[queue-runner] rejected {_safe_name(path.name)} after claim: "
                  f"{reason}; releasing claim")
            self._release_after_abort(piece)
            return None
        if fresh["validated"]["piece"] != piece:
            print(f"[queue-runner] rejected {_safe_name(path.name)} after claim: "
                  "entry changed piece; releasing claim")
            self._release_after_abort(piece)
            return None
        validated = fresh["validated"]
        raw = fresh["raw"]
        ok, why = self.launch_guard()
        if not ok:
            print(f"[queue-runner] not launching {piece}: {why}; releasing claim")
            self._release_after_abort(piece)
            return None

        # Never overwrite an existing running brief name.
        running_brief = self.running_dir / path.name
        if running_brief.exists():
            running_brief = self.running_dir / f"{slug}-{int(time.time())}.md"
        log_path = self.running_dir / (running_brief.stem + ".log")
        meta_path = self.running_dir / (running_brief.stem + META_SUFFIX)
        try:
            running_brief.parent.mkdir(parents=True, exist_ok=True)
            running_brief.write_text(raw, encoding="utf-8")
            if not brief.get("shared"):
                try:
                    path.unlink()
                except FileNotFoundError:
                    pass
        except Exception as exc:
            if self.shared is not None:
                self.shared.finish_piece(piece, self.laptop, "failed", None)
            else:
                release_claim(self.base, piece)
            print(f"[queue-runner] could not move {path}: {exc}", file=sys.stderr)
            return None

        cmd, cwd, prompt = self.make_cmd({"validated": validated, "raw": raw})
        # Final guard immediately before launch, after every slow step.
        ok, why = self.launch_guard()
        if not ok:
            print(f"[queue-runner] not launching {piece}: {why}; releasing claim")
            try:
                running_brief.unlink()
            except Exception:
                pass
            if not brief.get("shared"):
                try:
                    path.write_text(raw, encoding="utf-8")
                except Exception:
                    pass
            self._release_after_abort(piece)
            return None
        env = os.environ.copy()
        env["PWD"] = cwd
        env["TERMINAL_CWD"] = cwd
        env.setdefault("OLDPWD", cwd)
        env.setdefault(
            "PATH", "/usr/local/bin:/usr/bin:/bin:" + str(Path.home() / ".local/bin")
        )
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
                shell=False,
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
            finish_claim(self.base, piece, "failed", None, self.laptop)
            if self.shared is not None:
                self.shared.finish_piece(piece, self.laptop, "failed", None)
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
            "branch": validated["branch"],
            "type": validated["type"],
            "file": running_brief.name,
            "log": log_path.name,
            "pid": proc.pid,
            "started_at": started_at,
            "host": self.host,
            "laptop": self.laptop,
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
                "laptop": self.laptop,
                "log": log_dst.name,
            })
            if rec:
                atomic_write_json(meta_dst, rec)
            if task["meta_path"].exists():
                task["meta_path"].unlink()
        except Exception as exc:
            print(f"[queue-runner] finalize {piece} error: {exc}", file=sys.stderr)
        finish_claim(self.base, piece, "done" if ok else "failed", returncode, self.laptop)
        if self.shared is not None:
            pushed = self.shared.finish_piece(
                piece, self.laptop, "done" if ok else "failed", returncode
            )
            if not pushed:
                print(
                    f"[queue-runner] warning: could not record {piece} result on "
                    f"shared branch {self.shared_branch}",
                    file=sys.stderr,
                )
        print(f"[queue-runner] {'done' if ok else 'failed'} {piece} rc={returncode} -> {dest_dir}")

    def reap(self):
        for piece, task in list(self.children.items()):
            rc = task["proc"].poll()
            if rc is not None:
                self.finalize(piece, rc)

    # ---- status --------------------------------------------------------- #

    def build_status(self, gate_open: bool, window_ok: bool, health_ok_since):
        running = []
        for piece, task in self.children.items():
            running.append({
                "piece": piece,
                "file": task["brief"].name,
                "log": task["log"].name,
                "pid": task["proc"].pid,
                "started_at": task["started_at"],
                "host": self.host,
                "laptop": self.laptop,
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
                    "laptop": None,
                })

        claims = self.current_claims()
        queued = []
        for b in self.scan_queue():
            piece = str(b["meta"].get("piece", "")).strip() or b["path"].stem
            queued.append({
                "piece": piece,
                "file": b["path"].name,
                "branch": b["meta"].get("branch"),
                "laptop": b["meta"].get("laptop"),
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
            "laptop": self.laptop,
            "dry_run": self.dry_run,
            "shared_repo": self.shared_repo_arg,
            "shared_branch": self.shared_branch if self.shared is not None else None,
            "shared_error": self.shared_error,
            "running": running,
            "queued": queued,
            "done": done,
            "failed": failed,
            "backlog_short": self._backlog_status["backlog_short"],
            "backlog_needed": self._backlog_status["backlog_needed"],
            "backlog_target": self._backlog_status["backlog_target"],
            "backlog_eligible": self._backlog_status["backlog_eligible"],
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
                "window_open": window_ok,
                "after_stop_at": not window_ok,
                "start_after": (
                    self.start_after.strftime("%H:%M") if self.start_after else None
                ),
                "stop_at": self.stop_at.strftime("%H:%M") if self.stop_at else None,
                "stop_tz": STOP_TZ,
                "hermes_bin": self.hermes_bin,
            },
        }
        # In shared dry-run, do not touch the local folder at all.
        if not (self.dry_run and self.shared is not None):
            atomic_write_json(self.base / "status.json", status)
        return status

    # ---- scheduling ----------------------------------------------------- #

    def schedule_pass(self, dry_run: bool, once: bool):
        cpu, mem = self.sample_resources()
        window_ok = window_allows_now(self.start_after, self.stop_at)
        healthy = cpu < CPU_MAX_PCT and mem < MEM_MAX_PCT
        gate_open = self.update_health_gate(healthy)
        ok_since = self._last_ok_since

        shared_ok = True
        if self.shared is not None:
            shared_ok, err = self.refresh_shared()
            if not shared_ok:
                print(
                    f"[queue-runner] shared remote unreachable: {err}; "
                    "starting nothing"
                )
        if shared_ok:
            briefs = self.scan_queue()
            claims = self.current_claims()
            self.log_rejections(briefs)
        else:
            briefs, claims = [], {}
        # The clock may have crossed STOP_AT/START_AFTER during the slow fetch.
        window_ok = window_allows_now(self.start_after, self.stop_at)

        self.update_backlog(briefs, claims)
        candidates = self.eligible_candidates(briefs, claims) if shared_ok else []

        free = self.parallel - len(self.children)
        print(
            f"[queue-runner] cpu={cpu}% mem={mem}% running={len(self.children)}/"
            f"{self.parallel} gate_open={gate_open} window_open={window_ok} "
            f"free_slots={max(0, free)}"
        )

        started = []
        if dry_run:
            if self.shared is None:
                ensure_claims_file(self.base)  # old local dry-run behaviour
            limit = max(0, free)
            picks = candidates[:limit] if shared_ok else []
            for piece, b in picks:
                meta = b["meta"]
                cmd, cwd, _ = self.make_cmd(b)
                print(
                    f"[dry-run] would claim piece={piece} laptop={self.laptop} "
                    f"branch={meta.get('branch')} brief={b.get('name', b['path'].name)}"
                )
                print(
                    f"[dry-run] would start piece={piece} branch={meta.get('branch')} "
                    f"brief={b.get('name', b['path'].name)} "
                    f"provider={self.config.provider} "
                    f"model={self.config.model} cwd={cwd}"
                )
                print(f"[dry-run]   cmd: {' '.join(cmd[:-2])} -z <prompt>")
                started.append({
                    "piece": piece,
                    "file": b.get("name", b["path"].name),
                    "cmd": cmd[:-2] + ["-z", "<prompt>"],
                })
            if not picks:
                print("[dry-run] would start nothing")
            self.build_status(gate_open, window_ok, ok_since)
            if self.shared is not None:
                self.shared.cleanup()
            print("[queue-runner] dry-run complete")
            return started

        if not shared_ok:
            pass
        elif self.stop_requested:
            print("[queue-runner] stop requested; not starting new tasks")
        elif not window_ok:
            if self.start_after is not None:
                sa = self.start_after.strftime("%H:%M")
                st = self.stop_at.strftime("%H:%M") if self.stop_at else "24:00"
                print(
                    f"[queue-runner] outside window START_AFTER={sa} "
                    f"STOP_AT={st} {STOP_TZ}; not starting new tasks"
                )
            else:
                print(
                    f"[queue-runner] STOP_AT "
                    f"{self.stop_at.strftime('%H:%M')} {STOP_TZ} passed; "
                    "not starting new tasks"
                )
        elif not gate_open:
            reason = (
                "health thresholds" if not healthy
                else f"sustained healthy window (<{int(self.health_wait)}s)"
            )
            print(f"[queue-runner] gate closed ({reason}); not starting new tasks")
        else:
            # One more task per healthy window; reset the 2-minute clock after.
            if len(self.children) < self.parallel:
                for piece, b in candidates:
                    if len(self.children) >= self.parallel:
                        break
                    task = self.start_brief(b)
                    if task:
                        started.append({
                            "piece": piece,
                            "file": b.get("name", b["path"].name),
                        })
                        ok_since = self.reset_health_clock()
                        break

        if self.shared is not None:
            self.refresh_shared()
        self.build_status(gate_open, window_ok, ok_since)
        if once and self.children:
            # One pass: wait for what we just started so briefs reach done/failed.
            print(f"[queue-runner] --once waiting for {len(self.children)} task(s)")
            while self.children:
                self.reap()
                if self.children:
                    time.sleep(1.0)
            if self.shared is not None:
                self.refresh_shared()
            self.build_status(gate_open, window_ok, ok_since)
        return started

    def run(self):
        once = bool(self.args.once)
        try:
            if once:
                self.schedule_pass(self.dry_run, True)
                return
            print(
                f"[queue-runner] watching {self.queue_dir} "
                f"(parallel={self.parallel}, n_max={self.n_max}, laptop={self.laptop})"
            )
            stopping = {"flag": False}

            def handle_signal(signum, frame):
                stopping["flag"] = True
                self.stop_requested = True
                print(f"[queue-runner] signal {signum}; finishing tracked tasks then exiting")

            signal.signal(signal.SIGINT, handle_signal)
            signal.signal(signal.SIGTERM, handle_signal)
            while not stopping["flag"]:
                self.reap()
                self.schedule_pass(self.dry_run, False)
                deadline = time.time() + float(self.args.poll)
                while time.time() < deadline and not stopping["flag"]:
                    self.reap()
                    time.sleep(min(0.5, max(0.05, deadline - time.time())))
            while self.children:
                self.reap()
                if self.children:
                    time.sleep(1.0)
            self.build_status(False, window_allows_now(self.start_after, self.stop_at), None)
        finally:
            if self.shared is not None:
                self.shared.cleanup()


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
        "--start-after",
        default=os.environ.get("START_AFTER"),
        help="HH:MM in Asia/Kolkata; daily window start (may cross midnight)",
    )
    p.add_argument(
        "--laptop",
        default=os.environ.get("LAPTOP"),
        help="laptop name (required with --shared-repo; env LAPTOP)",
    )
    p.add_argument(
        "--shared-repo",
        default=os.environ.get("SHARED_REPO"),
        help="git repo (URL or path) holding the shared queue branch",
    )
    p.add_argument(
        "--shared-branch",
        default=os.environ.get("SHARED_BRANCH", DEFAULT_SHARED_BRANCH),
        help=f"branch for shared queue/claims (default: {DEFAULT_SHARED_BRANCH})",
    )
    p.add_argument(
        "--hermes-bin",
        default=os.environ.get("HERMES_BIN"),
        help="path to hermes CLI (default: which hermes)",
    )
    p.add_argument(
        "--config",
        default=os.environ.get("QUEUE_RUNNER_CONFIG"),
        help=("local runner config JSON "
              f"(default: {DEFAULT_CONFIG_NAME} beside queue_runner.py)"),
    )
    return p.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    if args.stop_at and parse_stop_at(args.stop_at) is None:
        print(f"[queue-runner] warning: invalid STOP_AT {args.stop_at!r} (expected HH:MM)", file=sys.stderr)
    if args.start_after and parse_stop_at(args.start_after) is None:
        print(f"[queue-runner] warning: invalid START_AFTER {args.start_after!r} (expected HH:MM)", file=sys.stderr)
    if args.shared_repo and not args.laptop:
        print(
            "[queue-runner] error: --laptop (or LAPTOP) is required with --shared-repo",
            file=sys.stderr,
        )
        return 2
    Runner(args).run()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
