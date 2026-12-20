# Queue runner

Small Hermes task queue runner for piece briefs. Standard-library Python 3
only, no packages.

It reads briefs from `queue/*.md`, keeps up to `N` Hermes tasks running
(capped at `N_MAX`, default 12), and only starts a new task when CPU is below
60% and WSL memory is below 75% for 2 continuous minutes. It never starts new
tasks at or after `STOP_AT` (Asia/Kolkata, `HH:MM`).

## Brief format

Each `queue/*.md` file starts with simple YAML front matter:

```markdown
---
piece: queue-runner
branch: l2/queue-runner
provider: deepseek
model: deepseek-flash
cwd: ~/projects/n21-queue-runner   # optional, defaults to current directory
---

Your prompt / instructions for the Hermes task go here.
```

`piece`, `branch`, `provider`, `model` are required. `cwd` is optional.

## Hermes command line

The exact invocation matches `~/hermes-mcp-bridge/hermes_mcp_bridge.py`
(`_build_cmd` / `_spawn`):

```bash
hermes --in <cwd> -m <model> --provider <provider> --yolo -z "<prompt>"
```

with `cwd=<cwd>`, `PWD` and `TERMINAL_CWD` pinned to `<cwd>`, stdin from
`/dev/null`, and stdout+stderr redirected to the task log. The prompt is
`PIECE=<piece> BRANCH=<branch>` plus the brief body after the front matter.

## Layout

Everything lives next to the queue directory (`<base> = dirname(queue)`):

```
queue/*.md            waiting briefs
running/<name>.md     in-flight briefs (+ .log, .meta.json)
done/<name>.md        finished ok (+ .log, .meta.json)
failed/<name>.md      finished non-zero (+ .log, .meta.json)
claims.json           shared claims keyed by piece
claims.lock           flock guarding claims.json read-modify-write
status.json           running, queued, done, failed, cpu, mem snapshot
health.json           sustained-health bookkeeping (ok_since)
```

## Usage

```bash
# Daemon mode: keep scheduling until SIGINT/SIGTERM.
STOP_AT=04:20 N=4 python3 tools/queue-runner/queue_runner.py --queue ./queue

# One scheduling pass (if it starts tasks, it waits for them to finish so
# briefs land in done/ or failed/); exits afterward.
python3 tools/queue-runner/queue_runner.py --queue ./queue --parallel 4 --once

# Print what would start; starts nothing, moves nothing, claims nothing.
python3 tools/queue-runner/queue_runner.py --queue ./queue --parallel 4 --dry-run --once

# Also usable from ~/projects/queue-runner/
cd ~/projects/queue-runner && python3 queue_runner.py --queue ./queue --once

# Self-test (3 dummy briefs in a temp folder; starts no Hermes task)
bash tools/queue-runner/test_queue_runner.sh
```

Options / environment:

| Flag | Env | Default | Meaning |
| --- | --- | --- | --- |
| `--queue` | `QUEUE_DIR` | `./queue` | Queue folder containing `*.md` briefs |
| `--parallel`, `-N` | `N` | `2` | Desired concurrent tasks |
| `--n-max` | `N_MAX` | `12` | Hard ceiling; parallel is capped to this |
| `--once` | | off | One scheduling pass, then exit |
| `--dry-run` | | off | Print planned starts; never spawns or claims |
| `--poll` | `POLL_S` | `5` | Seconds between passes in daemon mode |
| `--health-wait` | `HEALTH_WAIT_S` | `120` | Continuous seconds CPU/mem must be low |
| `--stop-at` | `STOP_AT` | unset | `HH:MM` Asia/Kolkata; no new starts at/after |
| `--hermes-bin` | `HERMES_BIN` | `which hermes` | Hermes launcher path |

## Scheduling gate

A new task starts only when ALL hold:

1. Running tasks (`len(running)`) is below `min(N, N_MAX)`.
2. CPU usage (from `/proc/stat` delta) is below 60%.
3. WSL memory used (`(MemTotal - MemAvailable) / MemTotal`) is below 75%.
4. Conditions 2 and 3 have held continuously for `--health-wait` seconds
   (default 120). `health.json` records `ok_since`; any unhealthy sample resets it.
5. Local time in `Asia/Kolkata` is before `STOP_AT`.

`--dry-run` prints candidates without waiting on the sustained-health window
(it starts nothing), and shows current CPU/mem and gate values in its output.

## Claims

`claims.json` is the shared source of truth so the same `piece` is never
started twice, including across hosts once the file is shared through a git
branch:

```json
{
  "claims": {
    "queue-runner": {
      "piece": "queue-runner",
      "host": "laptop-1",
      "started_at": "2026-12-20T22:30:00+00:00",
      "brief": "queue-runner.md",
      "status": "running"
    }
  }
}
```

Claiming happens under an exclusive `flock` on `claims.lock`; `claims.json` is
written with a temp file + `os.replace` so readers never see a partial file.
A `piece` already present in `claims` (any host) is skipped. On completion the
claim is updated with `status`, `finished_at`, and `returncode` and kept so the
piece is never run twice. `--dry-run` reads claims but never adds any.

## Notes

- `STOP_AT` blocks only new starts; already-running tasks are allowed to finish.
- Daemon mode handles SIGINT/SIGTERM by reaping tracked tasks before exit.
- `--once` waits for tasks it started so the brief and its log reach
  `done/` or `failed/` before the process exits.
- Running by hand in `~/projects/queue-runner/`: copy `queue_runner.py`,
  `README.md`, and `test_queue_runner.sh` there (already mirrored).
