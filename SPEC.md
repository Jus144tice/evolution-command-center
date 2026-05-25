# Specification — Mutating Self-Replicating Process Simulator & Command Center

This is the authoritative, **as-built** specification. The codebase references it
by section number in comments (e.g. `spec §7`, `spec section 11`). There are two
independent numbering schemes:

- **Part I — Experiment Engine** (§1–§16). Referenced by engine code:
  `supervisor/supervisor.py`, `seed/organism.pl`, `Dockerfile`, `config*.json`.
- **Part II — Command Center** (§1–§15). Referenced by `command-center/`.

A bare `spec §N` inside a file means the section in the Part that owns that file.
Where the implementation deliberately differs from the original brief, the
deviation is called out as **As built**.

> Maintenance: when behavior changes, update this file in the same session, and
> update [CLAUDE.md](CLAUDE.md) if the change affects repo layout, lookups, the
> testing protocol, or any gotcha recorded there.

---

# Part I — Experiment Engine

## 1. Purpose

An isolated experiment that simulates evolution through self-replication,
mutation, execution testing, and lineage tracking. It starts from a single "seed"
Perl script. Each living organism tries to create mutated children of itself. A
child joins the family tree only if it (a) differs from its parent, (b) actually
runs, and (c) stays within configured resource limits. The whole experiment runs
inside Docker as a nested folder tree representing the evolutionary family tree.

## 2. Core Concept

Each process is an **organism**. When run, an organism:

1. reads its own source code,
2. produces mutated copies of itself into child directories,
3. asks the immutable supervisor to validate + execute each child,
4. continues living until its lifespan ends.

**As built (live daemon survivor model):** organisms are pure Perl and launch no
processes. They write a mutated candidate child plus a *spawn request* into a
spool directory, then idle. A single immutable supervisor **daemon** is the sole
parent of every organism; it gates, launches, monitors, and reaps them. This
yields a genuinely concurrent population (many organisms alive at once) and keeps
the whole experiment to ~`max_total_processes + 1` OS processes.

## 3. Technology Constraints

- **Organisms: Perl.** Intentionally no `use strict`/`use warnings`. The genome
  (`seed/organism.pl`) is further **minified into "DNA"**: no comments, minimal
  whitespace, no `my`, single-letter "gene" subs (`R W J E X M Q G`), heavy use of
  Perl idioms. This is deliberate anti-readability so random byte mutations land on
  dense, meaningful code instead of comments/whitespace (spec §6). Two companions
  form a translation layer (kept in sync by hand, with a drift-guard test):
  `seed/organism.readable.pl` (annotated, behaviourally identical twin — not run or
  mutated) and `seed/organism.md` (gene/register docs; also a runnable Perl
  polyglot). Expected mutations per child ≈ `mutation_rate × genome_bytes`.
- **Supervisor: Python 3**, dependency-free (optional `psutil` enriches CPU/RAM).
- **Runtime: Docker.** The container has no host filesystem access except one
  mounted experiment volume, runs as a non-root user, with CPU/memory/PID limits,
  no network by default, and a read-only root filesystem where practical.

## 4. Directory Structure

The experiment is a tree; each organism owns a directory; each child lives under
its parent's `children/`.

```
/experiment/
  state.json          # live experiment state + resource sample (daemon-written, every tick)
  control.json        # command channel: {"command":"run|stop|kill"} (polled each tick)
  daemon.pid          # {"pid":...} written on start, removed on clean exit
  events.log          # append-only JSON-lines, all organisms (§9.3)
  timeseries.jsonl    # periodic metric samples for charts
  summary.json        # written when the daemon exits
  spool/              # spawn-request mailbox (organism -> daemon IPC)
  quarantine/         # (optional) quarantined failed children
  seed/
    organism.pl       # the genome (mutable)
    status.json       # §9.1
    mutation.json     # §9.2 (absent for the seed — it has no parent)
    stdout.log stderr.log events.log
    children/
      child-000001/
        organism.pl   # deleted on failure/rejection; retained if viable
        mutation.json status.json stdout.log stderr.log events.log
        children/ ...
```

## 5. Organism Lifecycle

**5.1 Startup.** On launch the organism reads `EVO_ORGANISM_DIR`, `EVO_CONFIG`,
`EVO_SPOOL`, `EVO_ID`, `EVO_GENERATION`, `EVO_CHILDREN_BUDGET`; loads config; reads
its own source.

**5.2 Reproduction loop.** For up to `EVO_CHILDREN_BUDGET` children (the remaining
quota for this life — see resume, Part II §5): allocate the next `child-NNNNNN/`,
read own source, apply the mutation pass (§6), write `organism.pl` + `mutation.json`,
drop an atomic spawn request into the spool, pause `reproduction_interval_seconds`.

**5.3 Survival.** After reproducing, if `idle_after_reproduction` is true the
organism idles until the daemon ends its lifespan at `child_max_runtime_seconds`
(its natural death); otherwise it exits cleanly. The daemon performs all gating,
viability, and lifecycle decisions (§7, §8).

## 6. Mutation Model

Per-character pass over the parent source. Each character has `mutation_rate`
probability of mutating; the operation is chosen uniformly:

- **replace** — substitute a character from the alphabet,
- **insert** — insert a character before this one,
- **delete** — drop this character.

The insertion/replacement alphabet is `mutation_alphabet` (letters, digits,
whitespace, punctuation, Perl symbols; no null bytes). Each operation is recorded
as `{offset, type, before, after}` in `mutation.json`. Implementation:
`mutate()` in `seed/organism.pl`.

## 7. Protected Anti-Cloning Rule  ⭑ core safety invariant

Before any child is executed:

```
SHA256(parent_source) must NOT equal SHA256(child_source)
```

This is enforced by the **immutable supervisor**, never by mutable organism code
(`Supervisor.handle_request` in `supervisor.py`). Organisms can only *request* a
spawn; they never execute a child and never launch a subprocess, so no mutation —
accidental or hostile — can bypass the rule. An identical candidate is marked
`rejected`, never executed, counted against the parent, and cleaned up (§12).
Defense in depth: the supervisor also rejects any request whose paths escape the
experiment directory (`Supervisor._within`).

## 8. Execution & Monitoring

**8.1 Child execution.** The daemon launches `perl organism.pl` with the child's
own working directory, `stdout.log`/`stderr.log`, and an environment carrying its
identity + budget. On POSIX it runs in its own session (so the whole subtree can
be killed) with optional `setrlimit` (`apply_rlimits`). Organisms run at the
**lowest OS priority** (`low_priority`: `nice(19)` + `SCHED_IDLE`) so they only run
when the CPU is otherwise free — the supervisor (which produces the dashboard's
data) and the host command center always take precedence. To stay responsive under
high fan-out the daemon caps requests serviced per tick (`max_requests_per_tick`),
makes over-cap refusals cheap (drop the candidate, no per-refusal logging), and
uses a cached tree size for the disk-cap check (refreshed once per sample, not per
request).

**8.2 Monitoring.** Each tick the daemon polls every live process and tracks age.

**8.3 Viability.** An organism is **viable** if it differs from its parent and
either stays alive past `minimum_viable_runtime_seconds` **or** exits cleanly with
an allowed status (`allowed_exit_codes`). It is **failed** if it dies before
becoming viable (crash / non-allowed exit). Statuses: `running` → `viable`, or
`failed`, or `rejected`. A viable organism that later dies (clean exit, or killed
at lifespan, or crash after viability) stays `viable`; `ended_reason` records how
(`killed_lifespan`, `exited`, `exited_clean`, `crashed`, …). Implementation:
`Supervisor.monitor` + `Supervisor.reap`.

Defaults: `child_startup_timeout_seconds: 5`, `minimum_viable_runtime_seconds: 2`,
`child_max_runtime_seconds: 300` (the lifespan).

## 9. Status & Metadata Files

**9.1 `status.json`** (one per organism, written only by the daemon):
`id, parent_id, generation, status, created_at, started_at, ended_at,
ended_reason, source_hash, parent_hash, children_attempted, children_viable,
children_failed, children_rejected, last_error, process_index, exit_code,
duration_seconds, last_reproduction_at`.

**9.2 `mutation.json`** (written by the organism that produced the child):
`parent_hash, child_hash, mutation_rate, mutation_count, mutations[]` where each
op is `{offset, type, before, after}`.

**9.3 Logs.** `stdout.log`, `stderr.log`, and append-only JSON-lines `events.log`
(per organism + a global one at the experiment root). Atomic writes (temp + rename,
with a Windows retry) so a concurrent reader never sees a half-written file.

## 10. Configuration (`config.json`)

| Key | Meaning |
|-----|---------|
| `mutation_rate` | per-character mutation probability (default `0.01`) |
| `mutation_alphabet` | insert/replace character pool (no null bytes) |
| `max_generations` | maximum lineage depth below the seed |
| `max_children_per_organism` | reproduction attempts per organism |
| `max_total_processes` | hard cap on organisms launched across the run |
| `max_total_disk_mb` | stop spawning once the tree exceeds this |
| `child_startup_timeout_seconds` | startup window (forward-compat) |
| `child_max_runtime_seconds` | organism **lifespan** (killed at this age) |
| `minimum_viable_runtime_seconds` | must survive this long to count viable |
| `reproduction_interval_seconds` | pause between an organism's spawn requests |
| `idle_after_reproduction` | true = live to lifespan; false = exit after reproducing |
| `tick_seconds` | daemon event-loop interval |
| `sample_interval_seconds` | resource/timeseries sampling cadence |
| `child_memory_mb` | per-child rlimit hint (POSIX) |
| `memory_limit_mb` | reported container memory limit (also the docker `--memory`) |
| `max_output_file_mb` | per-child `RLIMIT_FSIZE` hint |
| `allowed_exit_codes` | exit codes considered "ran cleanly" (default `[0]`) |
| `apply_rlimits` | apply POSIX `setrlimit` to children |
| `low_priority` | run organisms at `nice(19)` + `SCHED_IDLE` so they yield to the supervisor/host (default true) |
| `max_requests_per_tick` | cap on spawn requests serviced per loop tick (keeps the heartbeat fresh under bursts) |
| `cleanup_failed_children` / `delete_failed_source_only` / `quarantine_failed_children` | cleanup policy (§12) |
| `experiment_max_runtime_seconds` | hard wall-clock cap; daemon then shuts down |
| `network_enabled` | documentation flag — real control is the docker `--network` flag |

`config.smoke.json` is a gentle variant (low rate, short ~4s lifespan) for a quick
non-interactive smoke run; `config.demo.json` uses the default 1% mutation rate
but a shorter ~90s lifespan and smaller caps, for exploring live in the command
center.

## 11. Safety Constraints  ⭑

The trust boundary is **Docker**, not the experiment code (organisms mutate). The
run scripts / compose / the command center's docker backend enforce:
`--network none`, `--memory` + `--memory-swap` (no swap beyond limit), `--cpus`,
`--pids-limit`, `--cap-drop ALL`, `--security-opt no-new-privileges`,
`--read-only` + `--tmpfs /tmp`, non-root `evo` user (uid 1000), single writable
experiment mount. `/app` (supervisor + seed + config) is root-owned and
unmodifiable at runtime.

Inside that boundary the daemon adds: the immutable anti-clone gate (§7), the
process/generation/disk caps, path-escape rejection, and a **guaranteed
shutdown** — on normal completion, deadline, signal (`docker stop`/Ctrl-C), or an
unhandled exception, it kills its entire population in a `finally` block so no
orphaned survivor processes can leak.

## 12. Cleanup Behavior

For non-viable (failed or rejected) children, controlled by config:

- **default** (`cleanup_failed_children: true`, `delete_failed_source_only: true`):
  keep `status.json`, `mutation.json`, logs; delete only the mutated `organism.pl`.
- `delete_failed_source_only: false`: remove the whole child directory.
- `quarantine_failed_children: true`: move the child directory to
  `/experiment/quarantine/` instead.

Implementation: `handle_cleanup` in `supervisor.py`.

## 13. Machine-Readable Files / Future Hooks

All progress is plain JSON / JSON-lines so a dashboard can read it without
interfering (the Command Center, Part II, does exactly this). `state.json` is
rewritten every tick with the live population count and a resource sample. SQLite
is intentionally **not** used yet — the file format is the contract.

## 14. Success Criteria

Seed creates child directories; mutated child sources are produced; identical
children are rejected; non-running children are cleaned up / marked failed;
running children are marked viable; a nested lineage tree forms; status/log files
are written consistently; the whole thing runs safely inside Docker.

## 15. Non-Goals

No fitness scoring beyond "can it execute and survive", no distributed execution,
no network communication, no host integration, no human-authored mutation repair.

## 16. Architecture

Two parts, by trust:

- **Immutable supervisor** (`supervisor/supervisor.py`, Python) — the safety
  boundary: anti-clone gate, resource/lifecycle limits, execution, all metadata,
  and the control surface (run/stop/kill, resume, resource sampling).
- **Mutable organism** (`seed/organism.pl`, Perl) — the genome: self-read,
  mutate, request spawns, live. Minified "DNA" (see §3) with a readable twin
  (`organism.readable.pl`) and docs (`organism.md`). A modulino (`G() unless
  caller`) so its genes are unit-testable without running the reproduction loop.

The supervisor subcommands: `run` (fresh seed; alias `init`), `resume` (relaunch
the viable frontier from disk), `summary`. It is driven either directly (CLI /
Docker `CMD`) or by the Command Center via `control.json` + signals.

---

# Part II — Command Center

## 1. Purpose

A local-only Next.js web app to monitor and control the experiment: start, stop
(pause), kill/reset, view the live family tree, inspect organisms, view source,
and track experiment + system metrics.

## 2. Core Architecture

```
Browser UI ─► Next.js API (host, trusted) ─► docker run/stop ─► evolution-sim container ─► organism tree
  (client)      fs reads of the shared dir + the docker CLI        (--network none, caps)    (mutating Perl)
```

Three logical parts: the **Next.js app** (UI + API routes), the **Supervisor API**
(the API routes, server-side), and the **experiment runtime** (the Dockerized
daemon). **The UI never executes mutated code.** All dangerous actions go through
the trusted supervisor.

**As built:** the command center runs on the host (it is trusted, non-mutating
code) and drives the experiment in Docker via the `docker` CLI, sharing the
experiment directory as a bind mount. The mutating organisms run only in the
container. A `local` backend (host python/perl) exists for development. Backend is
selected by `EVO_RUNNER` (default `docker`). Liveness is read from the supervisor's
**advancing heartbeat** (state.json's `updated_at` must keep changing, compared via
host-clock deltas) rather than `docker ps` — cheap on the hot path and immune to
container/host clock skew.

## 3. App Requirements

**3.1 Local-only access.** Binds to `127.0.0.1:3000` by default (`-H 127.0.0.1`).
Not publicly exposed. Optional admin password (§10). A footer states it is local
and that the UI never runs organism code.

## 4. Main Screens

**4.1 Dashboard** (`app/page.tsx`) — experiment status; population / running /
viable / failed / rejected; reproduction attempts; generation depth; resource
bars (CPU/RAM/disk/processes); live recent-events feed; most-successful lineage.

**4.2 Family Tree** (`app/tree/page.tsx` + `components/FamilyTree.tsx`,
`lib/tree-layout.ts`) — live node-link tree. Node color by status (running/viable
green, failed red, rejected gray, killed dark, error orange). Zoom/pan, collapse,
search by id, filter by status/generation, highlight the most successful lineage,
click a node → detail drawer.

**4.3 Organism Detail** (`components/OrganismDrawer.tsx`) — id, parent, generation,
status, timestamps, source/parent hash, mutation rate/count, runtime, PID/process
index, working dir; replication stats (attempted/viable/failed/rejected, last
reproduction); tabs for source, mutation metadata, logs, and children; open
parent/children.

**4.4 Source Viewer + Diff** (`components/PerlSource.tsx` + `lib/perl-highlight.ts`;
diff via `components/SourceDiff.tsx` + `lib/diff.ts` + `components/TreePicker.tsx`) —
read-only Perl with line numbers + syntax highlighting, source hash, download. The
Source tab also **diffs** this organism against any other viable organism's source:
it defaults to the **seed**, has a one-click **parent** comparison, a **tree
picker** to choose any viable node, and a **source-only** view. Diff is an LCS line
diff with +/− line numbers and highlighting. **Never editable** (keeps the
experiment observational).

**4.5 Global Statistics** (`app/stats/page.tsx`) — totals, viability/failure
rates, average/median mutation count, max generation, average children per viable,
most prolific organism, most successful lineage, and time-series charts
(population, live, mutation count, generation depth over time).

**4.6 System Monitor** (`app/system/page.tsx`) — CPU/RAM/disk/process usage,
uptime, daemon liveness, and alerts (limits approaching, stalled, high failure
rate, supervisor down) + charts.

## 5. Command Semantics

**5.1 Start / Resume.** If no experiment exists → `run` (fresh seed). If a tree
exists (paused/completed) → `resume`: relaunch every viable organism that still
has reproduction budget so the experiment continues. Does not start failed or
rejected organisms.

**5.2 Stop (pause).** Gracefully end all running organisms and preserve everything
(folders, sources, metadata, lineage, state). **As built:** in docker mode this is
`docker stop` (SIGTERM → the daemon's handler reaps organisms and writes
`paused`), chosen over the `control.json` file because host→container bind-mount
writes don't propagate promptly. In local mode it writes `control.json`. Resume is
**from disk** (lifespans reset). Status: running → stopping → paused.

**5.3 Kill / Reset.** Stop everything, then **archive** the tree to
`archives/{timestamp}` (default, reversible) or hard-delete it, and reset to
not-started. Requires typing `KILL` in the confirmation dialog
(`components/KillDialog.tsx`).

## 6. API Specification

**6.1 Control** — `GET /api/experiment/status`, `POST /api/experiment/{start,stop,kill}`.
**6.2 Tree & organisms** — `GET /api/tree`, `/api/organisms`,
`/api/organisms/:id`, `/api/organisms/:id/{source,mutation,logs,children}`
(`:id` is a `~`-encoded path token, validated to stay within the experiment).
**6.3 Metrics** — `GET /api/stats/{global,system,timeseries}`.
**6.4 Live updates** — `GET /api/events` (SSE). Emits `snapshot` (status + system +
recent events) every tick and `tree` (tree + global stats) whenever the population
changes. Also: `GET/POST /api/settings`, `GET/POST /api/auth`.

## 7. Data Model

TypeScript shapes in `command-center/lib/types.ts`: `Organism`,
`ExperimentStatus`, `TreeNode`, `GlobalStats`, `SystemStats`, `TimeseriesPoint`,
`ExperimentEvent`, `LogBundle`, `Snapshot`. `Organism.id` is the unique
path-token; `name` is the short display id; `parentId` links to the parent token.

## 8. Persistence

The **filesystem is the source of truth** (status/mutation/logs/state/timeseries).
The API reads it directly (`lib/experiment.ts`). SQLite is the documented future
optimization but is **not** built in this version.

## 9. UI Layout

Top nav (Dashboard | Tree | Organisms | Stats | System | Logs | Settings); left
sidebar (status, Start/Stop/Kill, quick metrics, optional login); main content;
right drawer for the selected organism. Shell in `app/layout.tsx`; live data via
`components/ExperimentProvider.tsx` (SSE + an initial status fetch for fast paint).

## 10. Safety & Permissions

Local-only by default. Destructive Kill requires confirmation. Optional
`ADMIN_PASSWORD`: when set, Start/Stop/Kill and settings writes require the
password (sent as the `x-cc-password` header from the sidebar login); read-only
views stay open. `lib/auth.ts`.

## 11. Settings

`app/settings/page.tsx` + `lib/settings.ts` edit `config.json`. Some fields are
**locked while the experiment is running** (`mutation_rate`, `max_generations`,
`max_children_per_organism`, `max_total_processes`, `max_total_disk_mb`,
`child_max_runtime_seconds`). Live update interval is a client setting.

## 12. Error Handling

The UI surfaces supervisor/runtime unavailability, start/stop failures, and
corrupt/missing metadata with human-readable messages (`components/GlobalBanner.tsx`);
API routes return clean JSON errors (`lib/http.ts`); the System page raises
threshold alerts.

## 13. Future Enhancements

Mutation heatmap, lineage replay, fitness scoring, manual quarantine, export
archive, web log tail, SQLite index, multi-experiment control. (Parent/child —
and arbitrary — source diff is now implemented, see §4.4.)

## 14. MVP Scope

Dashboard; Start/Stop/Kill; live family tree; organism detail; read-only source
viewer; global statistics; system statistics; supervisor API integration; SSE
live updates; local-only. **All implemented.**

## 15. Success Criteria

Start/pause(preserve)/kill(confirm) from the UI; the tree updates live as viable
children appear; clicking an organism shows metadata + replication stats; source
viewable read-only; global + system stats visible; app stays local-only by
default. The supervisor remains the safety boundary between the UI and mutating
code.
