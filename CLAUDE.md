# CLAUDE.md — operating context for this repo

> **Self-update rule (do this in the CURRENT session):** whenever you make a
> significant change — new/moved/renamed files, a new function worth looking up, a
> changed command, env var, test step, or any gotcha below — update this file
> immediately, don't defer to a later session. If the change is spec-level
> (behavior, lifecycle, safety, API, data model), also update [SPEC.md](SPEC.md).
> Keep the lookup tables accurate so future-you never has to grep/find.

## What this is

Two things in one repo:

1. **Experiment engine** — an artificial-life simulator. A seed Perl "organism"
   self-replicates with mutation; an immutable Python **supervisor daemon** gates,
   runs, and reaps mutated children inside a Docker sandbox. Live "daemon
   survivor" model: organisms are pure Perl that drop spawn requests into a spool
   and idle; the daemon (sole parent of all organisms) does everything risky.
2. **Command Center** — a local-only Next.js app (`command-center/`) that
   controls + visualizes the experiment, driving it in Docker via the `docker` CLI
   and reading a bind-mounted experiment dir. Never executes mutated code.

Full spec with section numbers (referenced in code comments as `spec §N`):
[SPEC.md](SPEC.md). Part I = engine, Part II = command center.

**Core safety invariant:** `SHA256(parent) != SHA256(child)` is enforced only in
the immutable supervisor (`handle_request`), never in mutable organism code.
Docker is the hard boundary; the daemon caps are the orderly layer inside it.

## Repo layout

```
evolution/
  SPEC.md  CLAUDE.md  README.md
  Dockerfile  docker-compose.yml  .dockerignore  .gitignore
  config.json            # default experiment config (spec defaults; 300s lifespan)
  config.smoke.json      # gentle config (low rate, ~4s lifespan) for the fast Docker smoke test
  config.demo.json       # interactive demo: gentle rate + modest fan-out + ~90s lifespan (responsive to explore)
  pyproject.toml         # pytest + ruff config
  run.ps1 run.sh         # build+run the experiment standalone in Docker (named volume)
  view.ps1               # inspect the named-volume experiment
  supervisor/supervisor.py   # IMMUTABLE daemon (the safety boundary)
  seed/organism.pl           # MUTABLE genome — MINIFIED "DNA" (no strict/warnings/my, 1-letter genes); modulino: G() unless caller
  seed/organism.readable.pl  # human-readable TWIN of organism.pl (same behaviour, normal style; not run/mutated; keep in sync)
  seed/organism.md           # genome docs / translation layer (also a runnable Perl polyglot)
  tools/tree.py              # read-only lineage viewer:  python tools/tree.py <expdir>
  tests/                     # pytest (Python): conftest.py, test_supervisor.py
  t/organism.t               # Perl Test::More (run: perl t/organism.t)
  command-center/
    app/                     # Next.js App Router pages + api routes
      page.tsx tree/ organisms/ stats/ system/ settings/ logs/ layout.tsx globals.css
      api/experiment/{status,start,stop,kill}/route.ts
      api/{tree,organisms}/... api/stats/{global,system,timeseries}/route.ts
      api/{settings,auth,events}/route.ts   # events = SSE
    lib/                     # server + client logic (see lookup table)
    components/              # React UI
    e2e/                     # Playwright (app.spec.ts, global-setup.ts builds fixture)
    *.config.* .eslintrc.json .prettierrc.json .env.example
```

## Functional lookup (capability → file → symbol)

Engine (Python `supervisor/supervisor.py` unless noted):
| Capability | Symbol |
|-----------|--------|
| Anti-clone gate + limits + path-escape check | `Supervisor.handle_request`, `Supervisor._within` |
| Launch a child / relaunch on resume | `Supervisor.launch` (`relaunch=`), `Supervisor.relaunch_frontier` |
| Viability + reaping | `Supervisor.monitor`, `Supervisor.reap` |
| Lifespan kill / guaranteed shutdown | `Supervisor.kill`, `Supervisor.shutdown_all`, `run_daemon` finally |
| Control polling (run/stop/kill) | `Supervisor.loop` (`read_control`), `Supervisor.read_control` |
| Resource sample + timeseries + state | `sample_resources`, `_sample_if_due`, `write_state` |
| Cleanup / quarantine | `handle_cleanup` |
| Status/metadata I/O | `write_status`, `update_status`, `read_json`, `write_json` (atomic+retry) |
| Subcommands | `cmd_run` (alias `init`), `cmd_resume`, `cmd_summary`, `main` |
| Mutation pass | `seed/organism.pl` gene `M` (twin: `mutate`) |
| Spawn request (atomic) | `seed/organism.pl` gene `Q` (twin: `request_spawn`) |
| Child budget (resume continuation) | `seed/organism.pl` gene `G` reads `EVO_CHILDREN_BUDGET` |
| Genome gene map (R/W/J/E/X/M/Q/G ↔ readable names) | `seed/organism.md` + `seed/organism.readable.pl` |

Command Center (`command-center/`):
| Capability | File → symbol |
|-----------|---------------|
| Start/Stop/Kill orchestration | `lib/control.ts` → `startExperiment`/`stopExperiment`/`killExperiment` |
| Docker vs local backend; liveness | `lib/runner.ts` → `launch`/`requestStop`/`terminate`/`isAlive` (`EVO_RUNNER`) |
| Filesystem readers (tree/organisms/stats/system/timeseries/logs) | `lib/experiment.ts` |
| id encoding (`~` path token) | `lib/experiment.ts` → `pathToId`/`idToDir` |
| Path/runtime config resolution | `lib/config.ts` → `paths`, `runtime`, `adminPassword`, `LOCKED_WHILE_RUNNING` |
| Settings read/write + lock | `lib/settings.ts` |
| Auth gate | `lib/auth.ts` → `authOk` |
| HTTP helpers | `lib/http.ts` → `ok`/`fail`/`handle` |
| Browser fetch (+password header) | `lib/client.ts` → `api` |
| Live data context (SSE + seed fetch) | `components/ExperimentProvider.tsx` → `useExperiment` |
| Family tree viz / layout | `components/FamilyTree.tsx` + `lib/tree-layout.ts` → `computeLayout` |
| Source viewer / Perl highlight | `components/PerlSource.tsx` + `lib/perl-highlight.ts` → `highlightLine` |
| Source DIFF viewer (vs seed default / parent / any viable; tree picker) | `OrganismDrawer.tsx` (SourceTab) + `components/SourceDiff.tsx` + `components/TreePicker.tsx` + `lib/diff.ts` → `diffLines` |
| Organism detail drawer | `components/OrganismDrawer.tsx` |
| Controls + quick metrics + login | `components/Sidebar.tsx` |
| Kill confirmation (type KILL) | `components/KillDialog.tsx` |
| SSE stream | `app/api/events/route.ts` |
| Status/color/format helpers | `lib/status.ts`, `lib/format.ts` |

## Runtime / control contract (files in the experiment dir)

- `state.json` — `{status, mode, pid, total_processes, spawn_attempts, live,
  max_generation, started_at, updated_at, resources{cpu_percent, memory_used_mb,
  memory_limit_mb, disk_used_mb, disk_limit_mb, process_count, max_process_count,
  uptime_seconds}}`. `status` ∈ running|stopping|paused|completed|killed.
- `control.json` — `{command: run|stop|kill}` (daemon polls; local backend writes it).
- `daemon.pid` — present iff a daemon is (was) running; removed on clean exit.
- `spool/req-*.json` — organism→daemon spawn requests.
- `timeseries.jsonl`, `events.log`, `summary.json`, per-organism `status.json`/`mutation.json`/logs.

## Env vars

Engine: `EVO_EXPERIMENT_DIR`, `EVO_CONFIG`, `EVO_SEED`, `EVO_PERL`,
`EVO_ORGANISM_DIR`, `EVO_ID`, `EVO_PARENT_ID`, `EVO_GENERATION`,
`EVO_CHILDREN_BUDGET`, `EVO_SPOOL`.
Command center: `EVO_RUNNER` (docker|local, default docker), `EVO_IMAGE`
(`evolution-sim:latest`), `EVO_CONTAINER` (`evolution-experiment`), `EVO_CPUS`,
`EVO_PYTHON`, `EVO_PERL`, `EVO_EXPERIMENT_DIR`, `EVO_CONFIG`, `ADMIN_PASSWORD`.

## Commands

```bash
# Build the sandbox image (rebuild after editing supervisor.py / organism.pl / config.json)
docker build -t evolution-sim:latest .

# Standalone experiment in Docker (the business-logic smoke test)
.\run.ps1                       # or run.sh ; uses named volume evo-experiment
# Smoke with bind mount so the host can read the tree (note MSYS_NO_PATHCONV):
MSYS_NO_PATHCONV=1 docker run --rm --network none --memory 512m --pids-limit 128 \
  --read-only --tmpfs /tmp -v "C:/.../somedir:/experiment" \
  -v "C:/Users/jenny/evolution/config.smoke.json:/app/config.json:ro" \
  evolution-sim:latest run
python tools/tree.py somedir    # view the resulting tree

# Command center (drives the experiment in Docker)
cd command-center && npm install && npm run start   # http://127.0.0.1:3000, press Start
```

## Testing protocol  ⭑ (follow this order)

1. **Deterministic tests first** (fast, no Docker needed):
   - Python: `python -m pytest -q`
   - Perl: `perl t/organism.t`   (NOT `prove` — broken here, see gotchas)
   - TS unit: `cd command-center && npm test`
   - TS e2e: `cd command-center && npm run test:e2e` (slower; production build + fixture)
2. **Smoke test** only when you changed business logic / the actual evolution
   (non-deterministic): run the Docker experiment with `config.smoke.json` and
   inspect the tree (`tools/tree.py`).
3. **Lint / format LAST:** `ruff check .`; in `command-center/`: `npm run lint`,
   `npm run format` / `npm run format:check`. These are formatting/style only —
   **do NOT re-run tests after them.**

## Environment gotchas (this is Windows + Git-Bash / msys)

- Interpreters: `python` = `C:\Python313\python.exe`; msys `perl` = `/usr/bin/perl`
  whose Windows path is `C:\Program Files\Git\usr\bin\perl.exe`. For the command
  center's **local** runner set `EVO_PERL` to that Windows path; for **docker**
  mode none of this matters (image uses `perl`/`python3`).
- Calling `docker` with `/container/paths` args **from bash**: prefix
  `MSYS_NO_PATHCONV=1` (and `MSYS2_ARG_CONV_EXCL="*"`) so msys doesn't rewrite
  `/experiment`, `/tmp:...`, `/app/...`. Node calling docker does NOT need this.
- `prove` is broken in this Perl (`TAP::Harness::Env` missing) → run `.t` files
  with `perl` directly. `perlcritic`/`perltidy` not installed → `perl -c` is the
  Perl lint gate. `pytest` preinstalled; `ruff` installed via pip.
- `psutil`: absent on host (→ CPU/RAM `n/a` in `local` mode), baked into the image
  (→ CPU/RAM populate in `docker` mode).
- Docker Desktop bind-mount **host→container** writes lag → graceful stop in docker
  mode uses `docker stop` (SIGTERM), not `control.json`. Container→host reads are
  fine (the dashboard reads the tree live).
- **Performance / responsiveness (so the command center always stays in control):**
  - Organisms run at lowest OS priority — `nice(19)` + `SCHED_IDLE` (preexec in
    `_make_preexec`), so they only run when the CPU is otherwise free. The
    supervisor stays at normal priority and always preempts them to write its
    heartbeat/stats. Verify in-container: organisms show `(nice,policy)=(19,5)`.
  - Liveness (`runner.ts isAlive`) is an **advancing heartbeat**: state.json's
    `updated_at` must keep changing (compared with host-clock deltas + equality), so
    it's immune to Docker Desktop WSL2 clock skew and never spawns `docker ps`.
  - The supervisor caps work per tick (`max_requests_per_tick`) and makes over-cap
    refusals cheap (drop the candidate, no per-refusal event) so a burst can't stall
    the loop / freeze the heartbeat. Disk cap uses a cached size; sampling is one walk.
  - **Keep `max_children_per_organism` modest (≤ ~10).** High fan-out creates many
    short-lived candidate files on the slow bind mount, which can saturate it and lag
    the dashboard. This is the #1 thing that makes the UI feel stuck.
- Windows `os.replace` can transiently fail → `write_json` retries (supervisor).
- E2e runs against `npm run build && npm run start` (not dev) to avoid Next dev
  cold-compile racing assertions; the fixture experiment is built by
  `e2e/global-setup.ts` and the UI never starts a real experiment.
- The daemon kills its whole population on ANY exit (finally) — verify no stray
  `perl`/`node`/containers after runs: `Get-Process perl,node`; `docker ps -a`.
- After editing `organism.pl` or `supervisor.py`, **rebuild the image** before
  using the command center / smoke test (they're baked in).
- **Genome is minified "DNA"** (`organism.pl`): no `use strict`/`use warnings`, no
  `my`, no comments, single-letter genes — so mutations hit dense code and matter.
  Keep the trio in sync: `organism.pl` ⇄ `organism.readable.pl` (twin) ⇄
  `organism.md` (docs). `t/organism.t` has a **drift guard** (DNA `M` must equal
  twin `mutate`). Gotcha: with bareword filehandles you must `close` after writing
  (golfed `W` does) or output stays buffered → empty files. Expected mutations per
  child ≈ `mutation_rate × genome_bytes` (~1736 B); raise the rate for more action.
  Always run the **Docker smoke test** after genome changes — unit tests alone
  won't catch a buffered-write/empty-file regression.
