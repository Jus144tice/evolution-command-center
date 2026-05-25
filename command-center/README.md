# Evolution Command Center

A local-only Next.js control plane for the Mutating Self-Replicating Process
Simulator (the experiment in the parent directory). It starts/stops/kills the
experiment, shows the live family tree, and inspects organisms, source, stats and
system resources.

```
Browser UI ─► Next.js API (host, trusted) ─► docker run ─► evolution-sim container ─► organism tree
  (client)      fs reads of shared dir + docker CLI         (--network none, caps)     (mutating Perl)
```

**The UI never executes organism code, and by default the mutating organisms only
ever run inside the sandboxed Docker container** (`--network none`, memory/CPU/PID
caps, read-only FS, non-root). The command center is trusted host code: it starts
the runtime with `docker run`, stops it with `docker stop` (SIGTERM → the daemon
shuts down gracefully), and reads the experiment tree from a bind-mounted shared
directory. It never touches a mutating process.

> Two backends, selected by `EVO_RUNNER`: **`docker`** (default — organisms run in
> the container) and **`local`** (dev only — runs the supervisor with host
> python/perl). The control/read model is identical; only where the daemon runs
> differs.

## Architecture / boundary

- **Read path** — API routes read the experiment's JSON/log files directly
  (`status.json`, `mutation.json`, `state.json`, `timeseries.jsonl`, `events.log`,
  `stdout/stderr`). The filesystem is the source of truth (spec §8).
- **Control path** — `start`/`stop`/`kill` spawn or signal the daemon:
  - **Start** runs `supervisor.py run` (fresh seed) or `resume` (continue the
    viable frontier from disk) depending on whether a tree already exists.
  - **Stop** writes `control.json {command:"stop"}`; the daemon kills its
    organisms, writes `status:"paused"`, and exits — nothing is deleted.
  - **Kill** writes `{command:"kill"}`, waits for exit, then **archives** the tree
    to `../archives/{timestamp}` (default) or hard-deletes it. Requires typing
    `KILL`.
- **Live updates** — a single SSE stream (`/api/events`) pushes a `snapshot`
  (status + system + recent events) every tick and a `tree` (tree + global stats)
  whenever the population changes (spec §6.4).

## Running it

```bash
# 1. Build the sandboxed experiment image (from the repo root, one level up):
docker build -t evolution-sim .

# 2. Start the command center:
cd command-center
npm install
npm run start                    # or: npm run dev   — http://localhost:3000 (127.0.0.1)
```

That's it — press **Start** in the UI. The command center runs `docker run` to
launch the experiment in its sandbox; the live family tree updates as organisms
appear. Nothing mutating runs on your host.

Optional `.env.local` (copy from `.env.example`):

```
EVO_CONFIG=config.smoke.json     # short lifespans for a quick, lively demo
EVO_CPUS=1.0                     # container CPU cap
# EVO_RUNNER=local               # dev-only: run on host with EVO_PYTHON / EVO_PERL
```

Defaults are relative to the repo root one level up. Docker mode needs only the
`docker` CLI on PATH and the `evolution-sim` image built.

## Pages (spec §4)

| Page          | What it shows                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard** | Status, population, viability/failure, generation, resource bars, live event feed                                                                   |
| **Tree**      | Live family tree — zoom/pan/collapse, status colors, search, status/generation filters, most-successful-lineage highlight; click a node for details |
| **Organisms** | Sortable/filterable table of every organism; click a row for details                                                                                |
| **Stats**     | Global analytics + time-series charts (population, live, mutation count, generation depth)                                                          |
| **System**    | CPU/RAM/disk/process usage, uptime, alerts (limits approaching, stalled, high failure) + charts                                                     |
| **Logs**      | Live experiment-wide event feed (per-organism logs are in the detail drawer)                                                                        |
| **Settings**  | Edit `config.json`; fields like mutation rate / limits are locked while running (spec §11)                                                          |

The **organism detail drawer** (right side) has Overview, Source (read-only Perl,
download, hash), Mutation (ops table), Logs (stdout/stderr/events) and Children
tabs (spec §4.3–4.4). Source is never editable.

## Safety (spec §3, §10)

- Dev/prod servers bind to `127.0.0.1` only (`-H 127.0.0.1`). Don't expose it.
- Optional `ADMIN_PASSWORD`: when set, Start/Stop/Kill and settings writes require
  the password (entered in the sidebar, sent as `x-cc-password`); read-only views
  stay open.
- Kill requires typing `KILL` and defaults to a reversible **archive** reset.

## API (spec §6)

`GET /api/experiment/status` · `POST /api/experiment/{start,stop,kill}` ·
`GET /api/tree` · `GET /api/organisms[ /:id /:id/source /:id/mutation /:id/logs /:id/children ]` ·
`GET /api/stats/{global,system,timeseries}` · `GET/POST /api/settings` ·
`GET /api/events` (SSE) · `GET/POST /api/auth`.

## Tests & linting

```bash
npm test               # Vitest unit tests (lib/*.test.ts)
npm run test:coverage  # + coverage report
npm run test:e2e       # Playwright (first time: npx playwright install chromium)
npm run lint           # ESLint (next/core-web-vitals)
npm run format:check   # Prettier
npm run typecheck      # tsc --noEmit
```

- **Unit (Vitest)** — pure helpers (`format`, `status`, `perl-highlight`,
  `tree-layout`) and the filesystem `experiment` readers exercised against a temp
  fixture tree. The highlighter and tree-layout were extracted from their
  components into `lib/` precisely so they're testable.
- **E2E (Playwright)** — runs against a production build pointed at a read-only
  fixture experiment (built by `e2e/global-setup.ts`); it tests the control-plane
  UI without ever starting the runtime, so it executes no organism code.

## Notes / limits (this version)

- **CPU/RAM** are reported via `psutil`, which is baked into the `evolution-sim`
  image — so they populate out of the box in Docker mode. In `local` mode, install
  it for your host python (`pip install psutil`) or they show `n/a`. Disk usage and
  process counts are always available.
- No SQLite yet — the file format is the contract (spec §8 lists SQLite as the
  preferred future optimization; reads are direct for now).
- Single-experiment control plane; multiple concurrent experiments are out of
  scope for the MVP.
