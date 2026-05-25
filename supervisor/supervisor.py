#!/usr/bin/env python3
"""
Immutable supervisor *daemon* for the Mutating Self-Replicating Process Simulator.

This file is the TRUSTED, *immutable* part of the experiment (spec sections 7 and 16).
It runs as a single long-lived process that owns an event loop and is the sole
parent of every organism. The "live daemon survivor" lifecycle:

  * Organisms (mutable Perl genomes) never execute children themselves. They write
    a mutated candidate child + a "spawn request" into a spool directory, then keep
    *living* until their lifespan ends.
  * On every tick the daemon services spawn requests (enforcing
    SHA256(parent) != SHA256(child) plus the generation/process/disk limits),
    marks anything alive past `minimum_viable_runtime_seconds` as VIABLE, kills
    anything past `child_max_runtime_seconds` (its lifespan), and reaps exits.

It is also the SAFETY BOUNDARY for the web command center (the "Command Center"
spec). The web app never touches an organism process; it only writes intent to
`control.json` and reads the daemon's status files. The daemon polls control.json
each tick and obeys: run / stop (graceful pause, state preserved) / kill.

Subcommands:
    run       plant a fresh seed and run the daemon          (alias: init)
    resume    relaunch the viable frontier from disk and run the daemon
    summary   print a machine-readable summary of the tree
"""

import argparse
import datetime
import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import time

IS_POSIX = os.name == "posix"
if IS_POSIX:
    import resource

try:
    import psutil  # optional: enriches CPU/RAM sampling for the System Monitor
except ImportError:
    psutil = None


# --------------------------------------------------------------------------- #
# small utilities
# --------------------------------------------------------------------------- #
def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def load_config(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def read_json(path, default=None):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, ValueError):
        return default


def write_json(path, obj):
    """Atomic JSON write so a concurrent reader (the dashboard) never sees a
    half-written file (spec section 13). The replace is retried because on Windows
    an AV/indexer may briefly hold the just-closed temp file."""
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=2, sort_keys=True)
    for attempt in range(10):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if attempt == 9:
                raise
            time.sleep(0.02)


def experiment_dir():
    return os.environ.get("EVO_EXPERIMENT_DIR") or "/experiment"


def append_event(org_dir, event):
    """Append one JSON line to the organism's events.log and to the global log
    (spec section 9.3: append-only JSON lines for future ingestion)."""
    event = dict(event)
    event.setdefault("ts", now_iso())
    line = json.dumps(event, sort_keys=True) + "\n"
    for target in (org_dir, experiment_dir()):
        try:
            with open(os.path.join(target, "events.log"), "a", encoding="utf-8") as f:
                f.write(line)
        except OSError:
            pass


def dir_size_bytes(path):
    total = 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            try:
                total += os.path.getsize(os.path.join(root, name))
            except OSError:
                pass
    return total


def status_path(d):
    return os.path.join(d, "status.json")


def write_status(org_dir, **fields):
    """Create/replace status.json (spec section 9.1), preserving counters."""
    base = {
        "id": None, "parent_id": None, "generation": 0, "status": "running",
        "created_at": now_iso(), "started_at": None, "ended_at": None,
        "ended_reason": None, "source_hash": None, "parent_hash": None,
        "children_attempted": 0, "children_viable": 0, "children_failed": 0,
        "children_rejected": 0, "last_error": None, "process_index": None,
        "exit_code": None, "duration_seconds": None,
    }
    existing = read_json(status_path(org_dir))
    if existing:
        for k in ("children_attempted", "children_viable", "children_failed",
                  "children_rejected", "created_at", "process_index"):
            if k in existing:
                base[k] = existing[k]
    base.update(fields)
    write_json(status_path(org_dir), base)


def update_status(org_dir, **fields):
    obj = read_json(status_path(org_dir), {})
    obj.update(fields)
    write_json(status_path(org_dir), obj)


# --------------------------------------------------------------------------- #
# process control (spec section 8, 11)
# --------------------------------------------------------------------------- #
def _make_preexec(cfg):
    if not IS_POSIX:
        return None
    apply = bool(cfg.get("apply_rlimits", True))
    low_priority = bool(cfg.get("low_priority", True))
    cpu = int(cfg.get("child_max_runtime_seconds", 300))
    fsize = int(cfg.get("max_output_file_mb", 16)) * 1024 * 1024

    def preexec():
        os.setsid()
        if low_priority:
            # Organisms must ALWAYS yield to the supervisor (which produces the
            # dashboard's data) and to the host. Lowest niceness + the idle
            # scheduling class: the OS runs them only when the CPU is otherwise
            # free, so the supervisor's heartbeat/stats stay current and the
            # command center stays responsive (spec §8.1, §11).
            try:
                os.nice(19)
            except OSError:
                pass
            try:
                if hasattr(os, "SCHED_IDLE"):
                    os.sched_setscheduler(0, os.SCHED_IDLE, os.sched_param(0))
            except (AttributeError, OSError, ValueError):
                pass
        if apply:
            for res, soft, hard in ((resource.RLIMIT_CPU, cpu, cpu + 5),
                                    (resource.RLIMIT_FSIZE, fsize, fsize),
                                    (resource.RLIMIT_NOFILE, 256, 256)):
                try:
                    resource.setrlimit(res, (soft, hard))
                except (ValueError, OSError):
                    pass

    return preexec


def _launch_kwargs(cfg):
    if IS_POSIX:
        return {"preexec_fn": _make_preexec(cfg)}
    if hasattr(subprocess, "CREATE_NEW_PROCESS_GROUP"):
        return {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP}
    return {}


def _kill_tree(proc):
    if IS_POSIX:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
            return
        except OSError:
            pass
    else:
        try:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                           capture_output=True)
            return
        except Exception:
            pass
    try:
        proc.kill()
    except OSError:
        pass


def child_env(cfg_path, exp, org_dir, org_id, parent_id, generation, budget):
    env = dict(os.environ)
    env["EVO_EXPERIMENT_DIR"] = exp
    env["EVO_SPOOL"] = os.path.join(exp, "spool")
    env["EVO_CONFIG"] = os.path.abspath(cfg_path)
    env["EVO_ORGANISM_DIR"] = os.path.abspath(org_dir)
    env["EVO_ID"] = str(org_id)
    env["EVO_PARENT_ID"] = "" if parent_id is None else str(parent_id)
    env["EVO_GENERATION"] = str(generation)
    env["EVO_CHILDREN_BUDGET"] = str(budget)
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    return env


# --------------------------------------------------------------------------- #
# cleanup / quarantine (spec section 12)
# --------------------------------------------------------------------------- #
def handle_cleanup(cfg, child_dir, exp):
    if cfg.get("quarantine_failed_children", False):
        qroot = os.path.join(exp, "quarantine")
        os.makedirs(qroot, exist_ok=True)
        dest = os.path.join(qroot, os.path.basename(child_dir) + "-" + str(int(time.time() * 1000)))
        try:
            shutil.move(child_dir, dest)
        except (OSError, shutil.Error):
            pass
        return
    if cfg.get("cleanup_failed_children", True):
        if cfg.get("delete_failed_source_only", True):
            try:
                os.remove(os.path.join(child_dir, "organism.pl"))
            except OSError:
                pass
        else:
            try:
                shutil.rmtree(child_dir)
            except OSError:
                pass


# --------------------------------------------------------------------------- #
# the daemon
# --------------------------------------------------------------------------- #
class Supervisor:
    def __init__(self, cfg, cfg_path, exp, mode="run"):
        self.cfg = cfg
        self.cfg_path = cfg_path
        self.exp = os.path.abspath(exp)
        self.spool = os.path.join(self.exp, "spool")
        os.makedirs(self.spool, exist_ok=True)

        self.live = {}            # pid -> info dict
        self.total_births = 0     # total organisms ever launched (the §10 cap)
        self.spawn_attempts = 0
        self.max_gen_seen = 0
        self.stop = False         # set by a signal handler for graceful shutdown
        self.mode = mode
        self.status = "running"
        self.shutdown_reason = None

        self.started_wall = time.time()
        self.started_iso = now_iso()
        self._last_sample = 0.0
        self.resources = {}
        self._disk_mb = 0.0       # cached tree size, refreshed each sample (not per request)

        self.tick = float(cfg.get("tick_seconds", 0.2))
        self.sample_interval = float(cfg.get("sample_interval_seconds", 2.0))
        self.allowed = set(cfg.get("allowed_exit_codes", [0]))
        self.min_rt = float(cfg.get("minimum_viable_runtime_seconds", 2))
        self.max_rt = float(cfg.get("child_max_runtime_seconds", 300))
        self.max_gen = int(cfg.get("max_generations", 20))
        self.max_total = int(cfg.get("max_total_processes", 100))
        self.max_children = int(cfg.get("max_children_per_organism", 10))
        self.max_disk = float(cfg.get("max_total_disk_mb", 500))
        self.mem_limit = float(cfg.get("memory_limit_mb", 512))
        # Cap requests serviced per tick so a burst (high fan-out) can't block the
        # loop and let the heartbeat/stats fall behind; leftovers wait for next tick.
        self.max_requests_per_tick = int(cfg.get("max_requests_per_tick", 64))

    # -- paths / control --------------------------------------------------- #
    def _within(self, p):
        ap = os.path.abspath(p)
        return ap == self.exp or ap.startswith(self.exp + os.sep)

    def control_path(self):
        return os.path.join(self.exp, "control.json")

    def read_control(self):
        c = read_json(self.control_path(), {})
        return (c or {}).get("command", "run")

    def write_control(self, command):
        write_json(self.control_path(), {"command": command, "ts": now_iso()})

    # -- state / metrics --------------------------------------------------- #
    def sample_resources(self, disk_mb):
        res = {
            "disk_used_mb": disk_mb,
            "disk_limit_mb": self.max_disk,
            "process_count": len(self.live),
            "max_process_count": self.max_total,
            "memory_limit_mb": self.mem_limit,
            "uptime_seconds": round(time.time() - self.started_wall, 1),
            "cpu_percent": None,
            "memory_used_mb": None,
        }
        if psutil is not None:
            try:
                res["cpu_percent"] = round(psutil.cpu_percent(interval=None), 1)
                rss = 0
                pids = [os.getpid()] + [info["proc"].pid for info in self.live.values()]
                for pid in pids:
                    try:
                        rss += psutil.Process(pid).memory_info().rss
                    except psutil.Error:
                        pass
                res["memory_used_mb"] = round(rss / (1024 * 1024), 2)
            except Exception:
                pass
        return res

    def _sample_if_due(self):
        now = time.monotonic()
        if now - self._last_sample < self.sample_interval and self.resources:
            return
        self._last_sample = now
        # One walk computes tree size + status counts + mutation counts (was two).
        total_bytes = 0
        counts = {"viable": 0, "failed": 0, "rejected": 0, "running": 0}
        muts = []
        for root, _d, files in os.walk(self.exp):
            for name in files:
                try:
                    total_bytes += os.path.getsize(os.path.join(root, name))
                except OSError:
                    pass
            if "status.json" in files:
                s = read_json(os.path.join(root, "status.json"), {})
                if s.get("status") in counts:
                    counts[s["status"]] += 1
                m = read_json(os.path.join(root, "mutation.json"))
                if m and isinstance(m.get("mutation_count"), (int, float)):
                    muts.append(m["mutation_count"])
        self._disk_mb = round(total_bytes / (1024 * 1024), 2)
        self.resources = self.sample_resources(self._disk_mb)
        sample = {"ts": now_iso(), "live": len(self.live),
                  "total_processes": self.total_births,
                  "spawn_attempts": self.spawn_attempts,
                  "max_generation": self.max_gen_seen,
                  "disk_used_mb": self._disk_mb,
                  "cpu_percent": self.resources["cpu_percent"],
                  "memory_used_mb": self.resources["memory_used_mb"]}
        sample.update(counts)
        sample["organisms"] = sum(counts.values())
        sample["avg_mutation_count"] = round(sum(muts) / len(muts), 2) if muts else 0
        try:
            with open(os.path.join(self.exp, "timeseries.jsonl"), "a", encoding="utf-8") as f:
                f.write(json.dumps(sample, sort_keys=True) + "\n")
        except OSError:
            pass

    def write_state(self):
        self._sample_if_due()
        write_json(os.path.join(self.exp, "state.json"), {
            "status": self.status,
            "mode": self.mode,
            "pid": os.getpid(),
            "total_processes": self.total_births,
            "spawn_attempts": self.spawn_attempts,
            "live": len(self.live),
            "max_generation": self.max_gen_seen,
            "started_at": self.started_iso,
            "updated_at": now_iso(),
            "config_path": self.cfg_path,
            "resources": self.resources,
        })

    def bump(self, parent_dir, outcome):
        if not parent_dir:
            return
        obj = read_json(status_path(parent_dir), {})
        obj["children_attempted"] = obj.get("children_attempted", 0) + 1
        key = {"viable": "children_viable", "failed": "children_failed",
               "rejected": "children_rejected"}.get(outcome)
        if key:
            obj[key] = obj.get(key, 0) + 1
        obj["last_reproduction_at"] = now_iso()
        write_json(status_path(parent_dir), obj)

    # -- launching --------------------------------------------------------- #
    def launch(self, org_dir, org_id, parent_dir, parent_id, generation,
               source_hash, parent_hash, relaunch=False, budget=None):
        if budget is None:
            budget = self.max_children
        env = child_env(self.cfg_path, self.exp, org_dir, org_id, parent_id, generation, budget)
        perl = os.environ.get("EVO_PERL", "perl")
        out = open(os.path.join(org_dir, "stdout.log"), "ab")
        err = open(os.path.join(org_dir, "stderr.log"), "ab")
        proc = subprocess.Popen([perl, os.path.join(org_dir, "organism.pl")],
                                cwd=org_dir, stdout=out, stderr=err, env=env,
                                **_launch_kwargs(self.cfg))
        if not relaunch:
            self.total_births += 1
        self.max_gen_seen = max(self.max_gen_seen, generation)
        existing = read_json(status_path(org_dir), {})
        idx = existing.get("process_index") or self.total_births
        self.live[proc.pid] = {
            "dir": org_dir, "id": org_id, "parent_dir": parent_dir,
            "parent_id": parent_id, "generation": generation, "proc": proc,
            "out": out, "err": err, "start": time.monotonic(),
            "viable": False, "killed": False, "index": idx,
        }
        write_status(org_dir, id=org_id, parent_id=parent_id, generation=generation,
                     status="running", started_at=now_iso(), ended_at=None, exit_code=None,
                     source_hash=source_hash, parent_hash=parent_hash, process_index=idx)
        append_event(org_dir, {"event": "started", "process_index": idx, "relaunch": relaunch,
                               "source_hash": source_hash, "parent_hash": parent_hash})

    def relaunch_frontier(self):
        """Resume from disk (spec section 5.1): relaunch every viable organism that
        still has reproduction budget so the experiment continues growing."""
        count = 0
        for root, _d, files in os.walk(self.exp):
            if "status.json" not in files or "organism.pl" not in files:
                continue
            s = read_json(status_path(root), {})
            if s.get("status") != "viable":
                continue
            attempted = int(s.get("children_attempted", 0) or 0)
            if attempted >= self.max_children:
                continue
            parent_dir = None
            if os.path.basename(os.path.dirname(root)) == "children":
                parent_dir = os.path.dirname(os.path.dirname(root))
            self.launch(root, s.get("id") or os.path.basename(root), parent_dir,
                        s.get("parent_id"), int(s.get("generation", 0) or 0),
                        s.get("source_hash"), s.get("parent_hash"),
                        relaunch=True, budget=self.max_children - attempted)
            count += 1
        append_event(self.exp, {"event": "resumed", "relaunched": count})
        print("[supervisor] resumed: relaunched %d viable organism(s)" % count)
        return count

    # -- spawn requests (the gate) ----------------------------------------- #
    def spool_pending(self):
        try:
            return any(n.endswith(".json") and not n.startswith(".")
                       for n in os.listdir(self.spool))
        except OSError:
            return False

    def service_requests(self):
        try:
            names = sorted(n for n in os.listdir(self.spool)
                           if n.endswith(".json") and not n.startswith("."))
        except OSError:
            return
        for n in names[: self.max_requests_per_tick]:
            path = os.path.join(self.spool, n)
            req = read_json(path)
            try:
                os.remove(path)
            except OSError:
                pass
            if req:
                self.handle_request(req)

    def handle_request(self, req):
        self.spawn_attempts += 1
        child_dir = req.get("child_dir")
        parent_dir = req.get("parent_dir")
        child_id = req.get("child_id")
        parent_id = req.get("parent_id")
        try:
            generation = int(req.get("generation", 0))
        except (TypeError, ValueError):
            return

        if not (child_dir and parent_dir and self._within(child_dir) and self._within(parent_dir)):
            append_event(self.exp, {"event": "spawn_error", "reason": "path_outside_experiment",
                                    "child_dir": child_dir})
            return

        reason = None
        if generation > self.max_gen:
            reason = "max_generations"
        elif self.total_births >= self.max_total:
            reason = "max_total_processes"
        elif self._disk_mb >= self.max_disk:  # cached; refreshed each sample, not per request
            reason = "max_total_disk_mb"
        if reason:
            # Over a limit. At high fan-out these dominate, so keep them cheap: drop
            # the whole candidate and DON'T log per-refusal events (which would be
            # two bind-mount writes each and could stall the loop). They are still
            # reflected in spawn_attempts.
            try:
                shutil.rmtree(child_dir)
            except OSError:
                pass
            return

        parent_src = os.path.join(parent_dir, "organism.pl")
        child_src = os.path.join(child_dir, "organism.pl")
        if not (os.path.exists(parent_src) and os.path.exists(child_src)):
            append_event(parent_dir, {"event": "spawn_error", "child_id": child_id,
                                      "reason": "missing_source"})
            self.bump(parent_dir, "rejected")
            return
        parent_hash = sha256_file(parent_src)
        child_hash = sha256_file(child_src)
        if parent_hash == child_hash:                     # spec section 7
            write_status(child_dir, id=child_id, parent_id=parent_id, generation=generation,
                         status="rejected", source_hash=child_hash, parent_hash=parent_hash,
                         ended_at=now_iso(), ended_reason="identical", last_error="identical_to_parent")
            append_event(child_dir, {"event": "rejected", "reason": "identical_to_parent",
                                     "child_hash": child_hash})
            self.bump(parent_dir, "rejected")
            handle_cleanup(self.cfg, child_dir, self.exp)
            return

        self.launch(child_dir, child_id, parent_dir, parent_id, generation, child_hash, parent_hash)

    # -- lifecycle monitor ------------------------------------------------- #
    def monitor(self):
        now = time.monotonic()
        for pid in list(self.live.keys()):
            info = self.live[pid]
            code = info["proc"].poll()
            age = now - info["start"]
            if code is None:
                if not info["viable"] and age >= self.min_rt:
                    info["viable"] = True
                    update_status(info["dir"], status="viable")
                    append_event(info["dir"], {"event": "viable", "age_seconds": round(age, 3)})
                    self.bump(info["parent_dir"], "viable")
                if age >= self.max_rt:
                    self.kill(info)
            else:
                self.reap(info, code, age)
                self.live.pop(pid, None)

    def kill(self, info):
        if info["killed"]:
            return
        info["killed"] = True
        _kill_tree(info["proc"])
        append_event(info["dir"], {"event": "lifespan_reached", "action": "terminate"})

    def reap(self, info, code, age):
        try:
            info["out"].close()
            info["err"].close()
        except OSError:
            pass
        clean = (code in self.allowed) and not info["killed"]
        if info["viable"]:
            status = "viable"
            reason = "killed_lifespan" if info["killed"] else ("exited" if clean else "exited_error")
            last_error = None
        elif clean:
            status = "viable"
            info["viable"] = True
            reason = "exited_clean"
            last_error = None
            self.bump(info["parent_dir"], "viable")
        else:
            status = "failed"
            reason = "killed_early" if info["killed"] else "crashed"
            last_error = "nonzero_exit:%s" % code
            self.bump(info["parent_dir"], "failed")

        update_status(info["dir"], status=status, ended_at=now_iso(), exit_code=code,
                      duration_seconds=round(age, 3), ended_reason=reason, last_error=last_error)
        append_event(info["dir"], {"event": status, "exit_code": code,
                                   "ended_reason": reason, "duration_seconds": round(age, 3)})
        if status == "failed":
            handle_cleanup(self.cfg, info["dir"], self.exp)

    # -- main loop --------------------------------------------------------- #
    def loop(self):
        deadline = time.monotonic() + float(self.cfg.get("experiment_max_runtime_seconds", 3600))
        shutting = False
        while True:
            command = self.read_control()
            if not shutting:
                if command in ("stop", "kill"):
                    self.shutdown_reason = command
                    shutting = True
                elif self.stop:
                    self.shutdown_reason = "stop"
                    shutting = True
                elif time.monotonic() > deadline:
                    self.shutdown_reason = "completed"
                    shutting = True

            if shutting:
                self.status = "stopping"
                for info in list(self.live.values()):
                    self.kill(info)
            else:
                self.status = "running"
                self.service_requests()

            self.monitor()
            self.write_state()

            if not self.live and (shutting or not self.spool_pending()):
                break
            time.sleep(self.tick)

    def shutdown_all(self):
        """Guaranteed cleanup: kill + reap every tracked organism. Called from a
        finally block so a crash/signal/kill can never leak orphaned survivors."""
        for info in list(self.live.values()):
            self.kill(info)
        deadline = time.monotonic() + 5
        while self.live and time.monotonic() < deadline:
            now = time.monotonic()
            for pid in list(self.live.keys()):
                code = self.live[pid]["proc"].poll()
                if code is not None:
                    self.reap(self.live[pid], code, now - self.live[pid]["start"])
                    self.live.pop(pid, None)
            time.sleep(0.05)


# --------------------------------------------------------------------------- #
# daemon runner shared by `run` and `resume`
# --------------------------------------------------------------------------- #
def run_daemon(sup, setup):
    pidfile = os.path.join(sup.exp, "daemon.pid")
    write_json(pidfile, {"pid": os.getpid(), "started_at": sup.started_iso, "mode": sup.mode})
    sup.write_control("run")                     # clear any stale stop/kill command

    def _on_signal(_signum, _frame):
        sup.stop = True
    for signame in ("SIGTERM", "SIGINT", "SIGBREAK"):
        sig = getattr(signal, signame, None)
        if sig is not None:
            try:
                signal.signal(sig, _on_signal)
            except (ValueError, OSError):
                pass

    try:
        setup()
        sup.loop()
    finally:
        sup.shutdown_all()
        # final terminal status: stop -> paused, kill -> killed, else -> completed
        sup.status = {"stop": "paused", "kill": "killed"}.get(sup.shutdown_reason, "completed")
        sup.write_state()
        summary = summarize(sup.exp)
        summary["status"] = sup.status
        write_json(os.path.join(sup.exp, "summary.json"), summary)
        try:
            os.remove(pidfile)
        except OSError:
            pass
        append_event(sup.exp, {"event": "daemon_exit", "status": sup.status})
        print("[supervisor] daemon exit (%s):" % sup.status)
        print(json.dumps(summary, indent=2))


# --------------------------------------------------------------------------- #
# subcommands
# --------------------------------------------------------------------------- #
def cmd_run(args):
    cfg_path = os.path.abspath(args.config)
    cfg = load_config(cfg_path)
    exp = os.path.abspath(args.experiment)
    os.makedirs(exp, exist_ok=True)
    os.environ["EVO_EXPERIMENT_DIR"] = exp
    sup = Supervisor(cfg, cfg_path, exp, mode="run")

    def setup():
        seed_dir = os.path.join(exp, "seed")
        os.makedirs(os.path.join(seed_dir, "children"), exist_ok=True)
        seed_src = os.path.join(seed_dir, "organism.pl")
        shutil.copyfile(os.path.abspath(args.seed), seed_src)
        seed_hash = sha256_file(seed_src)
        print("[supervisor] seed planted in %s (hash %s...)" % (seed_dir, seed_hash[:12]))
        append_event(seed_dir, {"event": "seed_started", "source_hash": seed_hash})
        sup.launch(seed_dir, "seed", None, None, 0, seed_hash, None)

    run_daemon(sup, setup)
    return 0


def cmd_resume(args):
    cfg_path = os.path.abspath(args.config)
    cfg = load_config(cfg_path)
    exp = os.path.abspath(args.experiment)
    if not os.path.isdir(os.path.join(exp, "seed")):
        print("[supervisor] nothing to resume; no experiment at", exp, file=sys.stderr)
        return 1
    os.environ["EVO_EXPERIMENT_DIR"] = exp
    sup = Supervisor(cfg, cfg_path, exp, mode="resume")
    prev = read_json(os.path.join(exp, "state.json"), {})
    sup.total_births = int(prev.get("total_processes", 0) or 0)
    sup.spawn_attempts = int(prev.get("spawn_attempts", 0) or 0)
    sup.max_gen_seen = int(prev.get("max_generation", 0) or 0)

    run_daemon(sup, sup.relaunch_frontier)
    return 0


def summarize(exp):
    counts = {"running": 0, "viable": 0, "failed": 0, "rejected": 0}
    total = 0
    max_gen = 0
    for root, _dirs, files in os.walk(exp):
        if "status.json" in files:
            s = read_json(os.path.join(root, "status.json"), {})
            total += 1
            if s.get("status") in counts:
                counts[s["status"]] += 1
            try:
                max_gen = max(max_gen, int(s.get("generation", 0) or 0))
            except (TypeError, ValueError):
                pass
    state = read_json(os.path.join(exp, "state.json"), {})
    return {
        "experiment_dir": exp, "generated_at": now_iso(),
        "processes_executed": state.get("total_processes", 0),
        "spawn_attempts": state.get("spawn_attempts", 0),
        "max_generation_reached": max_gen, "organisms": total, "by_status": counts,
    }


def cmd_summary(args):
    print(json.dumps(summarize(os.path.abspath(args.experiment)), indent=2))
    return 0


def main():
    p = argparse.ArgumentParser(description="Immutable supervisor daemon for the evolution experiment")
    sub = p.add_subparsers(dest="cmd", required=True)

    d_exp = os.environ.get("EVO_EXPERIMENT_DIR", "/experiment")
    d_cfg = os.environ.get("EVO_CONFIG", "/app/config.json")
    d_seed = os.environ.get("EVO_SEED", "/app/seed/organism.pl")

    for name, fn, helptext in (("run", cmd_run, "plant a fresh seed and run the daemon"),
                               ("init", cmd_run, "alias of run"),
                               ("resume", cmd_resume, "relaunch the viable frontier and run")):
        sp = sub.add_parser(name, help=helptext)
        sp.add_argument("--experiment", default=d_exp)
        sp.add_argument("--config", default=d_cfg)
        sp.add_argument("--seed", default=d_seed)
        sp.set_defaults(func=fn)

    pr = sub.add_parser("summary", help="print a summary of the experiment tree")
    pr.add_argument("--experiment", default=d_exp)
    pr.set_defaults(func=cmd_summary)

    args = p.parse_args()
    sys.exit(args.func(args))


if __name__ == "__main__":
    main()
