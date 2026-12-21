# Queue runner

Small Hermes task queue runner for piece briefs. Standard-library Python 3
only, no packages.

It reads briefs from `queue/*.md` (local folder mode) or from one shared
branch in a small git repository (`--shared-repo`), keeps up to `N` Hermes
tasks running per laptop (capped at `N_MAX`, default 12), and starts **one
more** task only when CPU is below 60% AND memory is below 75% continuously
for 2 minutes. The 2-minute clock restarts after every start. It never starts
new tasks at or after `STOP_AT` (Asia/Kolkata, `HH:MM`) and, when
`START_AFTER` is set, only starts inside the daily window
`START_AFTER..STOP_AT` (a window such as `22:00` to `06:00` crosses midnight).

## Brief format

Each `queue/*.md` file starts with simple YAML front matter:

```markdown
---
piece: fix-invoice
branch: l2/fix-invoice
provider: deepseek
model: deepseek-flash
cwd: ~/projects/arzi          # optional, defaults to current directory
laptop: L1                    # optional: pin this piece to one laptop
---

Your prompt / instructions for the Hermes task go here.
```

`piece`, `branch`, `provider`, `model` are required. `cwd` is optional.
`laptop` is optional; when set, only the laptop with that name may claim and
start the piece.

## Hermes command line

The exact invocation matches `~/hermes-mcp-bridge/hermes_mcp_bridge.py`
(`_build_cmd` / `_spawn`):

```bash
hermes --in <cwd> -m <model> --provider <provider> --yolo -z "<prompt>"
```

with `cwd=<cwd>`, `PWD` and `TERMINAL_CWD` pinned to `<cwd>`, stdin from
`/dev/null`, and stdout+stderr redirected to the task log. The prompt is
`PIECE=<piece> BRANCH=<branch>` plus the brief body after the front matter.

## Shared queue for two laptops

Two laptops (for example `L1` and `L2`) share no disk, only a git remote.
Keep the shared piece list and claims in a small git repository and branch
(`--shared-branch`, default `l2/queue-state`). The branch contains:

```
queue/<brief>.md      shared piece list (briefs with front matter)
claims.json           {"claims": {piece: {piece, laptop, status, ...}}}
```

One-time setup (from any clone that can push to the shared remote):

```bash
git switch -c l2/queue-state
mkdir -p queue
# add queue/*.md briefs and an initial claims.json containing {"claims": {}}
echo '{"claims": {}}' > claims.json
git add queue claims.json && git commit -m "seed shared queue"
git push -u origin l2/queue-state
```

Then on each laptop, point `--shared-repo` at the remote URL and give it a
unique `--laptop` name (or set `LAPTOP`). Both laptops can use the same
branch; each needs its own local `--queue` path only for logs/status:

```bash
# Laptop L1
cd ~/projects/q2-queue-runner
python3 tools/queue-runner/queue_runner.py \
  --queue ./queue --laptop L1 \
  --shared-repo git@github.com:you/team-queue.git \
  --shared-branch l2/queue-state \
  --parallel 4 --start-after 22:00 --stop-at 06:00

# Laptop L2 (same remote, same branch, different laptop name)
python3 tools/queue-runner/queue_runner.py \
  --queue ./queue --laptop L2 \
  --shared-repo git@github.com:you/team-queue.git \
  --shared-branch l2/queue-state \
  --parallel 4 --start-after 22:00 --stop-at 06:00
```

`--laptop` (or `LAPTOP`) is required whenever `--shared-repo` is set. The
runner reads `queue/*.md` and `claims.json` from the shared branch, so
editing or pushing a new brief to that branch makes it visible to both
laptops on their next tick.

### Claims and failure handling

A claim is a commit on the shared branch pushed **without force**
(`git push origin HEAD:refs/heads/<shared-branch>`). A task starts only after
the claim push succeeds. If a push is rejected, the runner fetches the
branch again and re-reads `claims.json`:

- if another laptop already holds that piece, this laptop gives up the claim
  and does not start it;
- otherwise it retries a few times with a short random wait.

If the shared remote cannot be reached, the runner starts nothing and prints a
clear `shared remote unreachable ...; starting nothing` line.

`claims.json` records `laptop`, `claimed_at` when claimed, and `laptop`,
`finished_at`, `status` (`done` or `failed`) and `returncode` when the task
ends. `claims` entries are kept after completion, so a finished or failed
piece is never started again.

### Local-folder mode

When no `--shared-repo` is given, the runner keeps the original local mode:
briefs come from `--queue` and claims live in `<base>/claims.json` guarded by
`claims.lock` (`flock` + atomic replace). Everything works without any git
remote.

## Backlog

The target backlog is `3 x` this laptop's worker count (`min(parallel,
n_max)`). The runner cannot invent pieces, so it counts the unclaimed pieces
in the shared list (or local queue) that this laptop may take: valid briefs,
not already claimed, and either unpinned or pinned to this laptop. When that
count is below the target, `status.json` gets:

```json
{ "backlog_short": true, "backlog_needed": 3 }
```

and the runner prints one clear line, for example:

```
[queue-runner] backlog_short: true backlog_needed: 3 (eligible=9 target=12)
```

It prints again only when the backlog state or needed number changes, not on
every tick (state is remembered in `backlog.json`).

## Layout

Everything lives next to the queue directory (`<base> = dirname(queue)`):

```
queue/*.md            waiting briefs (local mode)
running/<name>.md     in-flight briefs (+ .log, .meta.json)
done/<name>.md        finished ok (+ .log, .meta.json)
failed/<name>.md      finished non-zero (+ .log, .meta.json)
claims.json           local claims keyed by piece
claims.lock           flock guarding claims.json read-modify-write
status.json           running, queued, done, failed, cpu, mem, backlog snapshot
health.json           sustained-health bookkeeping (ok_since)
backlog.json          last emitted backlog state (for once-per-change output)
.queue-state/         local clone cache of the shared branch (shared mode)
```

## Usage

```bash
# Shared mode on laptop L1, daily window 22:00..06:00 IST (crosses midnight).
START_AFTER=22:00 STOP_AT=06:00 N=4 python3 tools/queue-runner/queue_runner.py \
  --queue ./queue --laptop L1 --shared-repo <remote-url>

# Local-folder mode (no shared repo).
STOP_AT=04:20 N=4 python3 tools/queue-runner/queue_runner.py --queue ./queue

# One scheduling pass (if it starts a task, it waits for it to finish so
# briefs land in done/ or failed/); exits afterward.
python3 tools/queue-runner/queue_runner.py --queue ./queue --parallel 4 --once

# Dry run: prints what this laptop would claim and start plus backlog state;
# starts, moves, claims and pushes nothing.
python3 tools/queue-runner/queue_runner.py --queue ./queue --laptop L1 \
  --shared-repo <remote-url> --parallel 4 --dry-run --once

# Self-test (old local dry-run + Python unittest suite; fake hermes, fake
# clock/load, temp folders, local bare git repo; starts no real task)
bash tools/queue-runner/test_queue_runner.sh
```

Options / environment:

| Flag | Env | Default | Meaning |
| --- | --- | --- | --- |
| `--queue` | `QUEUE_DIR` | `./queue` | Queue folder in local mode; also base for logs/status/claims |
| `--parallel`, `-N` | `N` | `2` | Worker count / desired concurrent tasks |
| `--n-max` | `N_MAX` | `12` | Hard ceiling; parallel is capped to this |
| `--once` | | off | One scheduling pass, then exit |
| `--dry-run` | | off | Print planned claims/starts/backlog; never starts or changes anything |
| `--poll` | `POLL_S` | `5` | Seconds between passes in daemon mode |
| `--health-wait` | `HEALTH_WAIT_S` | `120` | Continuous seconds CPU/mem must be low |
| `--start-after` | `START_AFTER` | unset | `HH:MM` Asia/Kolkata; daily window start |
| `--stop-at` | `STOP_AT` | unset | `HH:MM` Asia/Kolkata; no new starts at/after |
| `--laptop` | `LAPTOP` | hostname in local mode | Laptop name; required with `--shared-repo` |
| `--shared-repo` | `SHARED_REPO` | unset | Git URL/path holding the shared queue branch |
| `--shared-branch` | `SHARED_BRANCH` | `l2/queue-state` | Branch for shared `queue/` and `claims.json` |
| `--hermes-bin` | `HERMES_BIN` | `which hermes` | Hermes launcher path |

## Scheduling gate

A new task starts only when ALL hold:

1. Running tasks (`len(running)`) is below `min(N, N_MAX)`.
2. CPU usage (from `/proc/stat` delta) is below 60%.
3. WSL memory used (`(MemTotal - MemAvailable) / MemTotal`) is below 75%.
4. Conditions 2 and 3 have held continuously for `--health-wait` seconds
   (default 120). `health.json` records `ok_since`; any unhealthy sample resets
   it, and every task start restarts the 2-minute clock so load can settle.
5. The laptop only starts **one more task** per healthy window.
6. Local time in `Asia/Kolkata` is before `STOP_AT` and at/after
   `START_AFTER` when set. With `START_AFTER=22:00` and `STOP_AT=06:00`, the
   allowed times are 22:00 through 23:59 and 00:00 through 05:59.

`--dry-run` prints the candidate claims/starts and current backlog without
waiting on the sustained-health window and without changing the queue folders
or the shared branch.

## Notes

- `STOP_AT` blocks only new starts; already-running tasks are allowed to finish.
- Daemon mode handles SIGINT/SIGTERM by reaping tracked tasks before exit.
- `--once` waits for tasks it started so the brief and its log reach
  `done/` or `failed/` before the process exits.
- Running by hand in `~/projects/queue-runner/`: copy `queue_runner.py`,
  `README.md`, `test_queue_runner.sh` and `test_queue_runner.py` there.
