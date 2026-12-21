# Queue runner

Small Hermes task queue runner for piece briefs. Standard-library Python 3
only, no packages.

The queue lives on a shared git branch, so every queue entry is **untrusted
data**. The runner never takes a folder, prompt, provider, model, permission
flag, environment value or command line flag from an entry. It reads those
only from its own local config file and fixed templates stored beside it.
No argument list is run through a shell.

It reads entries from `queue/*.md` (local folder mode) or from one shared
branch in a small git repository (`--shared-repo`), keeps up to `N` Hermes
tasks running per laptop (capped at `N_MAX`, default 12), and starts **one
more** task only when CPU is below 60% AND memory is below 75% continuously
for 2 minutes. The 2-minute clock restarts after every start. It never starts
new tasks at or after `STOP_AT` (Asia/Kolkata, `HH:MM`) and, when
`START_AFTER` is set, only starts inside the daily window
`START_AFTER..STOP_AT` (a window such as `22:00` to `06:00` crosses midnight).

## Local config file

The runner has its own local config, `queue-runner.config.json` beside
`queue_runner.py` (or `--config <path>` / `QUEUE_RUNNER_CONFIG`). Copy
`config.example.json` to that name and edit it. Queue entries cannot supply
or override any of these values.

```json
{
  "provider": "deepseek",
  "model": "deepseek-flash",
  "yolo": false,
  "allowed_roots": [
    "~/projects"
  ],
  "workspaces": {
    "arzi": "~/projects/arzi"
  },
  "base_pattern": "^(main|l2/next|l2/[a-z0-9][a-z0-9-]{0,47})$",
  "port_min": 4000,
  "port_max": 4999
}
```

- `provider` and `model`: passed to Hermes from local config only.
- `yolo`: default `false`. When `false`, the runner does **not** pass
  `--yolo`, so Hermes keeps its normal approval prompts. When `true`, the
  runner passes `--yolo`, which switches approvals off and lets the task run
  tools without asking. Turn it on only when you trust everyone who can push
  to the queue branch and the workspaces in this config. The default config
  does not switch approvals off.
- `allowed_roots`: the allow-list of parent folders. Each workspace path must
  resolve inside one of these roots.
- `workspaces`: short key -> folder path. Entries choose a workspace by key;
  they never name a path. Symlinks and `..` are resolved and real paths are
  compared. A config workspace that does not exist, is not a directory, or
  resolves outside `allowed_roots` is refused (including a symlink pointing
  outside and a path with `..` escaping the allow-list).
- `base_pattern`: regex allow-list for the entry's `base` branch.
- `port_min` / `port_max`: allowed range for the entry's optional `port`.

If the config is missing or wrong, the runner refuses entries and starts
nothing.

## Entry format

Each `queue/*.md` entry is front matter only. There is no free-form body
prompt.

```markdown
---
type: implement
piece: fix-invoice
branch: fix-invoice
base: l2/next
workspace: arzi
files: packages/core/src/a.ts, apps/web/src/b.ts
port: 4310
laptop: L1
---
```

Fixed piece types: `implement`, `fix`, `review`, `test`. Each type has a
template beside the runner in `briefs/<type>.md`. The runner builds the prompt
from that template, inserting the validated fields as quoted JSON data.

Typed fields:

| Field | Rule |
| --- | --- |
| `type` | one of the fixed piece types above |
| `piece` | lowercase `[a-z0-9-]`, starts with a letter or digit, max 60 chars |
| `branch` | lowercase `[a-z0-9-]`, max 60 chars; runner adds `l2/` |
| `base` | matches local `base_pattern` allow-list, max 64 chars |
| `workspace` | short key from local config workspaces, `[a-z0-9-]`, max 33 chars |
| `files` | optional comma-separated relative paths, max 50 files, each max 200 chars; no `..`, no leading `/`, `-`, `~` or `\`, no control characters or newlines, no empty/`.` segments |
| `port` | optional integer digits only, within config `port_min..port_max` |
| `laptop` | optional pin `[A-Za-z0-9_-]`, max 32 chars |

What is refused, as a whole entry, with a reason line that does not echo the
raw value:

- unknown fields, or any `provider`, `model`, `yolo`, `prompt`, `cwd`, `env`,
  flag or command-like field;
- a free-form body or unknown/missing front matter;
- an unknown piece type;
- any field value that fails its pattern, length limit or port range;
- a workspace key not in local config, or mapped to a refused folder;
- an entry changed after scan to something invalid.

A rejected entry is skipped, never launched, and is logged once per reason
state so it is not retried in a loop.

## Hermes command line

The runner launches Hermes with an argument list and no shell:

```text
hermes --in <configured workspace path> -m <config model> --provider <config provider> [-z <prompt>]
```

`--yolo` is added only when local config sets `"yolo": true`. Entry values
never become environment variables, options, provider/model values or
working folders. The working folder is the real path of the configured
workspace, and `PWD`/`TERMINAL_CWD` are set to that configured path only.
Stdin is `/dev/null`; stdout and stderr go to the task log. The prompt is the
fixed template for the piece type with validated fields inserted as quoted
data.

Every git call is also an argument list, uses `--` to end options, and
refuses repo or branch names starting with `-`.

## Shared queue for two laptops

Two laptops (for example `L1` and `L2`) share no disk, only a git remote.
Keep the shared piece list and claims in a small git repository and branch
(`--shared-branch`, default `l2/queue-state`). The branch contains:

```text
queue/<entry>.md      shared piece list (typed front matter only)
claims.json           {"claims": {piece: {piece, laptop, status, ...}}}
```

One-time setup (from a clone that can push to the shared remote):

```bash
git switch -c l2/queue-state
mkdir -p queue
# add queue/*.md entries and an initial claims.json containing {"claims": {}}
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
  --config ./queue-runner.config.json \
  --shared-repo git@github.com:you/team-queue.git \
  --shared-branch l2/queue-state \
  --parallel 4 --start-after 22:00 --stop-at 06:00

# Laptop L2 (same remote, same branch, different laptop name)
python3 tools/queue-runner/queue_runner.py \
  --queue ./queue --laptop L2 \
  --config ./queue-runner.config.json \
  --shared-repo git@github.com:you/team-queue.git \
  --shared-branch l2/queue-state \
  --parallel 4 --start-after 22:00 --stop-at 06:00
```

`--laptop` (or `LAPTOP`) is required whenever `--shared-repo` is set. The
runner reads `queue/*.md` and `claims.json` from the shared branch, so
editing or pushing a new entry to that branch makes it visible on the next
tick. Because anyone who can push to that branch can write entries, treat
all entries as untrusted until validated by the rules above.

### Claims, release and failure handling

A claim is a commit on the shared branch pushed **without force**
(`git push origin HEAD:refs/heads/<shared-branch>`). A task starts only after
the claim push succeeds. If a push is rejected, the runner fetches the
branch again and re-reads `claims.json`:

- if another laptop already holds that piece, this laptop gives up the claim
  and does not start it;
- otherwise it retries a few times with a short random wait.

After a claim succeeds, the runner reads the entry from the just-claimed tree
and validates it again. If the branch changed it into something invalid (or
changed the piece name), the runner releases the claim with a normal
non-force commit and launches nothing. If it changed to another valid entry
with the same piece name, exactly the re-validated text is written to
`running/` and launched.

The runner checks `STOP_AT`, `START_AFTER`, a stop request and CPU/memory
limits again before claiming, after the claim and after every slow step,
including immediately before launch. If any check fails, it releases the claim
with a normal non-force commit and never launches the task.

If the shared remote cannot be reached, the runner starts nothing and prints a
clear `shared remote unreachable ...; starting nothing` line.

`claims.json` records `laptop`, `claimed_at` when claimed, and `laptop`,
`finished_at`, `status` (`done` or `failed`) and `returncode` when the task
ends. `claims` entries are kept after completion, so a finished or failed
piece is never started again.

### Local-folder mode

When no `--shared-repo` is given, the runner keeps the original local mode:
entries come from `--queue` and claims live in `<base>/claims.json` guarded by
`claims.lock` (`flock` + atomic replace). Everything works without any git
remote. Entries are still validated, and an entry is re-read and validated
again after claim.

## Backlog

The target backlog is `3 x` this laptop's worker count (`min(parallel,
n_max)`). The runner cannot invent pieces, so it counts the unclaimed pieces
in the shared list (or local queue) that this laptop may take: valid entries,
not already claimed, and either unpinned or pinned to this laptop. When that
count is below the target, `status.json` gets:

```json
{ "backlog_short": true, "backlog_needed": 3 }
```

and the runner prints one clear line, for example:

```text
[queue-runner] backlog_short: true backlog_needed: 3 (eligible=9 target=12)
```

It prints again only when the backlog state or needed number changes, not on
every tick (state is remembered in `backlog.json`).

## What remains a risk

The allow-list, typed fields, local config and templates stop entries from
choosing arbitrary folders, prompts, providers, models, environment values or
flags. They do **not** decide who may write the queue. Anyone who can push to
the shared queue branch can add or change entries, claim other pieces, or
remove claims by pushing a normal commit. A valid-looking entry can still use
a worker slot, pick an allowed workspace and base branch, and ask the task to
work on allowed files. Protect write access to the shared queue branch, review
its history, and keep `yolo` off unless every writer and every allowed
workspace is trusted. Local config, templates, the runner script itself and
the machine accounts are trusted; entries are not.

## Layout

Everything lives next to the queue directory (`<base> = dirname(queue)`):

```text
queue/*.md            waiting entries (local mode)
running/<name>.md     in-flight entries (+ .log, .meta.json)
done/<name>.md        finished ok (+ .log, .meta.json)
failed/<name>.md      finished non-zero (+ .log, .meta.json)
claims.json           local claims keyed by piece
claims.lock           flock guarding claims.json read-modify-write
status.json           running, queued, done, failed, cpu, mem, backlog snapshot
health.json           sustained-health bookkeeping (ok_since)
backlog.json          last emitted backlog state (for once-per-change output)
rejected.json         last logged rejected-entry reasons (no retry loop)
.queue-state/         local clone cache of the shared branch (shared mode)
briefs/<type>.md      fixed prompt templates beside the runner
queue-runner.config.json   local config beside the runner (not shared)
config.example.json   config example beside the runner
```

## Usage

```bash
# Shared mode on laptop L1, daily window 22:00..06:00 IST (crosses midnight).
START_AFTER=22:00 STOP_AT=06:00 N=4 python3 tools/queue-runner/queue_runner.py \
  --queue ./queue --laptop L1 --config ./queue-runner.config.json \
  --shared-repo <remote-url>

# Local-folder mode (no shared repo).
STOP_AT=04:20 N=4 python3 tools/queue-runner/queue_runner.py \
  --queue ./queue --config ./queue-runner.config.json

# One scheduling pass (if it starts a task, it waits for it to finish so
# entries land in done/ or failed/); exits afterward.
python3 tools/queue-runner/queue_runner.py --queue ./queue \
  --config ./queue-runner.config.json --parallel 4 --once

# Dry run: prints what this laptop would claim and start plus backlog state;
# starts, moves, claims and pushes nothing.
python3 tools/queue-runner/queue_runner.py --queue ./queue --laptop L1 \
  --config ./queue-runner.config.json \
  --shared-repo <remote-url> --parallel 4 --dry-run --once

# Self-test (dry run + Python unittest suites; fake hermes, fake clock/load,
# temp folders, local bare git repo; starts no real task, pushes nowhere real)
bash tools/queue-runner/test_queue_runner.sh
```

Options / environment:

| Flag | Env | Default | Meaning |
| --- | --- | --- | --- |
| `--queue` | `QUEUE_DIR` | `./queue` | Queue folder in local mode; also base for logs/status/claims |
| `--config` | `QUEUE_RUNNER_CONFIG` | `queue-runner.config.json` beside script | Local runner config (provider/model/yolo/workspaces/allow-list) |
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
   allowed times are 22:00 through 23:59 and 00:00 through 05:59. Times are
   compared as timezone-aware Asia/Kolkata times.

Conditions 2, 3, stop time, start time and stop requests are checked again at
every step between deciding to claim and the final launch, so a slow fetch or
claim cannot slip past the window or limits.

`--dry-run` prints the candidate claims/starts and current backlog without
waiting on the sustained-health window and without changing the queue folders
or the shared branch.

## Notes

- `STOP_AT` blocks only new starts; already-running tasks are allowed to finish.
- Default config keeps approvals on (`"yolo": false`); `--yolo` is off by default.
- Daemon mode handles SIGINT/SIGTERM by reaping tracked tasks before exit and
  stops starting new tasks.
- `--once` waits for tasks it started so the entry and its log reach `done/`
  or `failed/` before the process exits.
- Running by hand in `~/projects/queue-runner/`: copy `queue_runner.py`,
  `README.md`, `config.example.json` (then copy to
  `queue-runner.config.json`), `briefs/`, `test_queue_runner.sh`,
  `test_queue_runner.py` and `test_queue_runner_safety.py` there.
