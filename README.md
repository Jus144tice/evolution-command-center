# Mutating Self-Replicating Process Simulator

An isolated artificial-life experiment (in the tradition of Tierra and Avida). A
single "seed" Perl script tries to make mutated copies of itself; a copy joins the
living population only if it (a) differs from its parent, (b) actually runs, and
(c) stays inside the configured resource limits. Random mutation of source code is
mostly lethal, so most lineages die quickly and a few survive and reproduce —
which is the whole point.

Everything runs inside Docker with no network, capped memory/CPU/processes, a
read-only root filesystem, a non-root user, and a single writable volume.

> Full referenceable specification: [SPEC.md](SPEC.md) (code comments cite it as
> `spec §N`). Contributor/agent context map: [CLAUDE.md](CLAUDE.md).

---

## Architecture: immutable supervisor daemon + mutable survivor organisms

The design follows spec §16 and the safety requirement in §7: the rules that must
never break are kept **out of the code that mutates.** This is the "live daemon
survivor" model — a genuinely concurrent population of organisms.

| Component | File | Trust | Job |
|-----------|------|-------|-----|
| **Supervisor daemon** | `supervisor/supervisor.py` (Python) | immutable | A single long-lived process; the sole parent of every organism. Owns an event loop that gates spawn requests (`SHA256(parent) != SHA256(child)` + limits), launches survivors, marks them viable once they outlive `minimum_viable_runtime`, kills them at their lifespan, reaps exits, and writes all status/metadata. |
| **Organism** | `seed/organism.pl` (Perl) | mutable (the "genome") | Pure Perl, launches no processes. Reads its own source, writes mutated candidate children, drops a **spawn request** into the spool for each, then *lives* until the daemon ends its lifespan. |

The key property: **an organism can only _request_ a spawn — it never executes a
child, and it never even launches a subprocess.** So no mutation of `organism.pl`,
accidental or deliberate, can bypass the anti-cloning rule, exceed the limits, or
touch anything outside the experiment tree (the daemon also rejects any request
whose paths escape the experiment directory). A mutation that breaks the
reproduction logic just ends that lineage — selection in action.

```
                          ┌─────────────────────────────────────────────┐
  organism (perl)         │           supervisor daemon (python)         │
  ───────────────         │           single parent + event loop         │
  read own source         │                                              │
  mutate → child dir      │  every tick:                                 │
  write mutation.json     │   • service spool: SHA256 parent≠child? (§7)  │
  drop request ──────────►│     within gen/process/disk limits?          │
  (spool/req-*.json)      │     → launch survivor (perl), track it        │
  live (idle)             │   • alive past min_runtime?  → mark VIABLE     │
  …until killed ◄─────────│   • alive past max_runtime?  → kill (lifespan) │
                          │   • exited?                  → reap, classify  │
                          │  on ANY exit: kill the whole population        │
                          └─────────────────────────────────────────────┘
```

Reproduction is **concurrent**: while a parent idles through its lifespan, its
launched children are alive at the same time, each reproducing in turn. In a
typical smoke run dozens of organisms are alive simultaneously.

### Lifecycle & viability (spec §8.3)

| Outcome | Meaning |
|---------|---------|
| `running` | currently alive |
| `viable` | stayed alive past `minimum_viable_runtime_seconds`, **or** exited cleanly with an allowed status. Stays viable after it eventually dies (`ended_reason` records how: `killed_lifespan`, `exited`, …). |
| `failed` | died before becoming viable (crashed / non-allowed exit). |
| `rejected` | byte-identical to its parent — never executed (the §7 rule). |

`child_max_runtime_seconds` is each organism's **lifespan**: by default healthy
organisms idle until the daemon terminates them at that age (a natural death). Set
`idle_after_reproduction: false` to instead have organisms exit cleanly right after
reproducing (shorter lives, faster runs).

---

## Quick start (Docker — the intended way)

```powershell
# Windows PowerShell
.\run.ps1          # build image + run with the full safety envelope
.\view.ps1         # print summary.json + the lineage tree from the volume
.\view.ps1 -Shell  # open a read-only shell into the experiment volume
```

```bash
# Linux/macOS
./run.sh
```

Or with Compose (needs Docker Compose v2):

```bash
docker compose up --build
```

> Docker image is not built yet — the project is still evolving. The commands above
> are ready when you want the sandboxed run.

The experiment lives in the **`evo-experiment` named volume**, isolated from your
host. `docker stop` triggers a graceful shutdown (SIGTERM) that kills the whole
population before exit.

## Local run (development, no Docker)

You lose the hard safety boundary; only do this on a machine you don't mind a buggy
Perl mutant scribbling temp files into. It writes only inside the `--experiment`
directory you pass, and the daemon kills every organism on exit.

```powershell
python supervisor/supervisor.py init `
  --experiment ./experiment `
  --config ./config.smoke.json `
  --seed ./seed/organism.pl
python tools/tree.py ./experiment       # view the lineage
```

`config.smoke.json` uses a gentle mutation rate and a short lifespan so a real
concurrent, multi-generation tree forms in ~10–20s. A sample run:

```
+ seed gen=0 viable  v/f/r=2/2/1
    + child-000004 gen=1 viable
        + child-000002 gen=2 viable
            + child-000001 gen=3 viable
                + child-000003 gen=4 viable
        + child-000003 gen=2 viable  v/f/r=3/1/0
    = child-000003 gen=1 rejected  err=identical_to_parent
    x child-000005 gen=1 failed    err=nonzero_exit:255
legend: + viable   x failed   = rejected(identical)   ~ running
summary: viable 28, failed 12, rejected 8 | processes 40 | max gen 4
```

> On Windows + Git-Bash, the Python supervisor needs an explicit path to Perl, e.g.
> `EVO_PERL="C:\Program Files\Git\usr\bin\perl.exe"`. Inside Docker this is just `perl`.

---

## Configuration (`config.json`)

| Key | Meaning |
|-----|---------|
| `mutation_rate` | Per-character chance of a mutation (spec default `0.01`). |
| `mutation_alphabet` | Pool of characters used for insert/replace (no null bytes). |
| `max_generations` | Maximum lineage depth below the seed. |
| `max_children_per_organism` | Reproduction attempts per organism. |
| `max_total_processes` | Hard cap on organisms launched across the whole run. |
| `max_total_disk_mb` | Stop spawning once the experiment tree exceeds this. |
| `child_max_runtime_seconds` | Organism **lifespan**; killed at this age. |
| `minimum_viable_runtime_seconds` | Must stay alive this long to count viable. |
| `reproduction_interval_seconds` | Pause between an organism's spawn requests (spreads births out). |
| `idle_after_reproduction` | `true` = live until lifespan ends (survivor model); `false` = exit after reproducing. |
| `tick_seconds` | Supervisor event-loop interval. |
| `child_memory_mb`, `max_output_file_mb` | rlimit hints (POSIX, belt-and-suspenders). |
| `allowed_exit_codes` | Exit codes considered "ran cleanly" (default `[0]`). |
| `apply_rlimits` | Apply POSIX `setrlimit` to children (Docker is the real boundary). |
| `cleanup_failed_children` / `delete_failed_source_only` / `quarantine_failed_children` | Cleanup policy (see below). |
| `experiment_max_runtime_seconds` | Hard wall-clock cap; daemon then shuts the whole population down. |
| `network_enabled` | Documentation flag — actual network control is the `--network` Docker flag. |

**Tuning survival:** `0.01`/char on a multi-KB Perl file is ~lethal — expect mostly
`failed`/`rejected` children at the default rate, which is realistic for random
source mutation. Lower `mutation_rate` (e.g. `0.0002`) to watch lineages survive and
deepen.

**Run length:** with `idle_after_reproduction: true`, every viable organism occupies
a slot for its full `child_max_runtime_seconds` lifespan, so the experiment fills
toward `max_total_processes` and then drains as lifespans expire. For quick runs, use
a short lifespan (the smoke config uses 4s).

**Cleanup** (spec §12) defaults to the recommended policy: keep each failed child's
metadata, logs and `mutation.json`, but delete its mutated `organism.pl` to save
space. Set `quarantine_failed_children: true` to move failures into
`/experiment/quarantine/` instead, or `delete_failed_source_only: false` to remove
the whole failed directory.

---

## Directory & file layout (spec §4, §9)

```
/experiment/
  state.json            # live counters: total processes, spawn attempts, current live count
  events.log            # append-only JSON-lines, all organisms (for future ingestion)
  summary.json          # written when the run ends
  spool/                # spawn-request mailbox (organism → daemon IPC)
  seed/
    organism.pl         # the genome (mutable)
    status.json         # id, parent_id, generation, status, hashes, counters, timings, ended_reason
    stdout.log / stderr.log / events.log
    children/
      child-000001/
        organism.pl     # (deleted on failure; retained if viable)
        mutation.json   # parent/child hash, rate, list of {offset,type,before,after}
        status.json
        stdout.log / stderr.log / events.log
        children/ ...
```

These are deliberately plain JSON / JSON-lines so a future dashboard (spec §13:
species tree, survival rates, live process status, mutation heatmap, source-diff
viewer) can read progress without interfering. `state.json` is rewritten every tick
with the current live population count for exactly that purpose. No SQLite in v1 —
the file format is the contract.

---

## Safety model (spec §11)

The trust boundary is **Docker**, not the experiment code, because organisms mutate.
`run.ps1`/`run.sh` and `docker-compose.yml` enforce:

- `--network none` — no network.
- `--memory 512m --memory-swap 512m` — bounded memory, no swap.
- `--cpus 1.0` — bounded CPU.
- `--pids-limit 128` — caps total processes. (The daemon model keeps the whole
  experiment to ~`max_total_processes + 1` processes — one daemon plus the live
  organisms — so it sits comfortably under this.)
- `--read-only` + `--tmpfs /tmp` — root filesystem read-only; only the `/experiment`
  volume and a small tmpfs are writable.
- `--cap-drop ALL --security-opt no-new-privileges` — no capabilities, no privilege
  escalation.
- non-root `evo` user (uid 1000); `/app` (supervisor + seed template + config) is
  owned by root and unmodifiable at runtime.

Inside that boundary the daemon adds: the immutable anti-clone gate, the
process/generation/disk caps, rejection of any request pointing outside the
experiment tree, and a **guaranteed shutdown** — on normal completion, the wall-clock
deadline, a signal (`docker stop`/Ctrl-C), or even an unhandled exception, it kills
its entire population in a `finally` block so no orphaned survivor processes can leak.

---

## How this maps to the success criteria (spec §14)

| Criterion | Where |
|-----------|-------|
| Seed creates child directories | `organism.pl` reproduction loop |
| Mutated child source produced | `mutate()` in `organism.pl`, recorded in `mutation.json` |
| Identical children rejected | `handle_request` SHA256 check in `supervisor.py` (status `rejected`) |
| Non-running children cleaned up / marked failed | `reap` + `handle_cleanup`, status `failed` |
| Running children marked viable | `monitor` viability check (alive past `min_runtime`) |
| Nested lineage tree | `children/child-NNNNNN/...` recursion |
| Consistent status/log files | `status.json`, `mutation.json`, `events.log`, atomic writes |
| Runs safely inside Docker | `Dockerfile` + run scripts / compose |

## Command Center (web UI)

A local-only Next.js control plane lives in [command-center/](command-center/). It
starts/stops/kills the experiment, renders the live family tree, and inspects
organisms, source, stats and system resources — all through the supervisor, never
by touching mutating code. **By default it runs the experiment inside the
`evolution-sim` container** (`--network none` + caps), so the mutating organisms
never execute on your host; the command center is trusted host code that drives the
container via `docker run`/`docker stop` and reads the bind-mounted experiment tree.

The supervisor grew a control surface for it: `control.json` (run/stop/kill polled
each tick), graceful SIGTERM shutdown, `daemon.pid`, a status state machine,
`run`/`resume` subcommands (resume relaunches the viable frontier from disk), and
resource/time-series sampling. See [command-center/README.md](command-center/README.md).

```bash
docker build -t evolution-sim .                   # build the sandbox image
cd command-center && npm install && npm run start # http://localhost:3000 — press Start
```

## Testing & linting

The evolutionary run itself is non-deterministic (covered by the Docker smoke
test); everything deterministic has unit coverage. Three stacks:

| Area | Tool | Run | Covers |
|------|------|-----|--------|
| Supervisor (Python) | pytest + ruff | `python -m pytest` · `ruff check .` | hashing, status/metadata I/O, cleanup policy, path sandboxing, summarize, and the **anti-clone gate** (identical → rejected, never launched) — `tests/` |
| Organism (Perl) | Test::More | `perl t/organism.t` | mutation pass, child-index allocation, file/JSON helpers, atomic spawn-request — `t/` (the file is a modulino, so tests load the subs without running the reproduction loop) |
| Command center (TS) | Vitest | `cd command-center && npm test` | formatters, status maps, Perl highlighter, tree layout, and the filesystem **experiment readers** against a temp fixture tree — `command-center/lib/*.test.ts` |
| Command center UI | Playwright | `cd command-center && npm run test:e2e` | dashboard, navigation, organism drawer + read-only source, live tree, kill-confirmation, settings — drives a real build against a read-only fixture experiment, runs no organism code |
| Web lint/format | ESLint + Prettier | `npm run lint` · `npm run format:check` | — |

```bash
# Python (host has pytest; install ruff once: pip install ruff)
python -m pytest -q && ruff check .

# Perl (the local msys `prove` harness is broken; run the file directly)
perl t/organism.t

# Command center
cd command-center
npm test                 # vitest unit tests
npm run test:e2e         # playwright (installs once: npx playwright install chromium)
npm run lint && npm run format:check
```

`config.smoke.json` remains the business-logic smoke test for the actual
evolution; run it in Docker (`docker build -t evolution-sim . && .\run.ps1`).

## Non-goals (spec §15)

No web dashboard, no distributed execution, no network communication, no host
integration, no fitness scoring beyond "can it execute and survive." The file
formats are designed so those can be added later without changing the engine.

## License

Licensed under the Apache License, Version 2.0 — see [LICENSE](LICENSE).
