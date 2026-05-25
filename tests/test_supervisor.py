"""Unit tests for the deterministic parts of the immutable supervisor.

The evolution itself is non-deterministic (covered by the Docker smoke test); here
we test the trusted logic: hashing, status/metadata I/O, cleanup policy, path
sandboxing, summarize, and -- most importantly -- the anti-cloning gate (spec §7).
"""
import hashlib
import json
import os
import re

import pytest

import supervisor as sup


# --------------------------------------------------------------------------- #
# small helpers
# --------------------------------------------------------------------------- #
def write(path, data: bytes):
    with open(path, "wb") as f:
        f.write(data)


def make_org(dirpath, source: bytes = b"#!/usr/bin/perl\n1;\n"):
    os.makedirs(os.path.join(dirpath, "children"), exist_ok=True)
    write(os.path.join(dirpath, "organism.pl"), source)
    return dirpath


# --------------------------------------------------------------------------- #
# pure helpers
# --------------------------------------------------------------------------- #
def test_now_iso_is_utc_zulu():
    assert re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$", sup.now_iso())


def test_sha256_file_matches_hashlib(tmp_path):
    p = tmp_path / "f.bin"
    p.write_bytes(b"hello evolution")
    assert sup.sha256_file(str(p)) == hashlib.sha256(b"hello evolution").hexdigest()


def test_read_write_json_roundtrip(tmp_path):
    p = str(tmp_path / "x.json")
    sup.write_json(p, {"b": 2, "a": 1})
    assert sup.read_json(p) == {"a": 1, "b": 2}
    # atomic write leaves no temp file behind
    assert not os.path.exists(p + ".tmp")


def test_read_json_missing_returns_default():
    assert sup.read_json("/no/such/file.json", {"d": 1}) == {"d": 1}


def test_dir_size_bytes(tmp_path):
    (tmp_path / "a.txt").write_bytes(b"x" * 100)
    sub = tmp_path / "sub"
    sub.mkdir()
    (sub / "b.txt").write_bytes(b"y" * 50)
    assert sup.dir_size_bytes(str(tmp_path)) == 150


def test_write_status_schema_and_counter_preservation(tmp_path):
    d = str(tmp_path)
    sup.write_status(d, id="seed", generation=0, status="running")
    s = sup.read_json(os.path.join(d, "status.json"))
    for key in ("id", "generation", "status", "created_at", "children_attempted", "source_hash"):
        assert key in s
    assert s["children_attempted"] == 0

    # a later write preserves counters + created_at, updates status
    sup.write_status(d, status="viable")  # counters not passed
    s2 = sup.read_json(os.path.join(d, "status.json"))
    assert s2["status"] == "viable"
    assert s2["created_at"] == s["created_at"]


def test_update_status_merges(tmp_path):
    d = str(tmp_path)
    sup.write_status(d, id="x", status="running")
    sup.update_status(d, status="viable", exit_code=0)
    s = sup.read_json(os.path.join(d, "status.json"))
    assert s["status"] == "viable" and s["exit_code"] == 0 and s["id"] == "x"


def test_child_env_sets_expected_vars(tmp_path):
    env = sup.child_env("cfg.json", str(tmp_path), str(tmp_path / "org"), "child-1", "seed", 2, 7)
    assert env["EVO_ID"] == "child-1"
    assert env["EVO_PARENT_ID"] == "seed"
    assert env["EVO_GENERATION"] == "2"
    assert env["EVO_CHILDREN_BUDGET"] == "7"
    assert env["EVO_EXPERIMENT_DIR"] == str(tmp_path)


# --------------------------------------------------------------------------- #
# cleanup policy (spec §12)
# --------------------------------------------------------------------------- #
def test_cleanup_deletes_source_only_by_default(tmp_path):
    d = make_org(str(tmp_path / "child"))
    sup.write_status(d, status="failed")
    write(os.path.join(d, "mutation.json"), b"{}")
    cfg = {"cleanup_failed_children": True, "delete_failed_source_only": True}
    sup.handle_cleanup(cfg, d, str(tmp_path))
    assert not os.path.exists(os.path.join(d, "organism.pl"))  # source dropped
    assert os.path.exists(os.path.join(d, "status.json"))  # metadata kept
    assert os.path.exists(os.path.join(d, "mutation.json"))


def test_cleanup_full_delete(tmp_path):
    d = make_org(str(tmp_path / "child"))
    cfg = {"cleanup_failed_children": True, "delete_failed_source_only": False}
    sup.handle_cleanup(cfg, d, str(tmp_path))
    assert not os.path.exists(d)


def test_cleanup_quarantine_moves_dir(tmp_path):
    d = make_org(str(tmp_path / "child"))
    cfg = {"quarantine_failed_children": True}
    sup.handle_cleanup(cfg, d, str(tmp_path))
    assert not os.path.exists(d)
    q = tmp_path / "quarantine"
    assert q.exists() and any(q.iterdir())


# --------------------------------------------------------------------------- #
# summarize
# --------------------------------------------------------------------------- #
def test_summarize_counts_statuses(tmp_path):
    exp = tmp_path
    seed = make_org(str(exp / "seed"))
    sup.write_status(seed, id="seed", generation=0, status="viable")
    c1 = make_org(str(exp / "seed" / "children" / "child-000001"))
    sup.write_status(c1, id="child-000001", generation=1, status="viable")
    c2 = str(exp / "seed" / "children" / "child-000002")
    os.makedirs(c2)
    sup.write_status(c2, id="child-000002", generation=1, status="failed")
    sup.write_json(str(exp / "state.json"), {"total_processes": 2, "spawn_attempts": 3})

    summary = sup.summarize(str(exp))
    assert summary["organisms"] == 3
    assert summary["by_status"]["viable"] == 2
    assert summary["by_status"]["failed"] == 1
    assert summary["max_generation_reached"] == 1
    assert summary["spawn_attempts"] == 3


def test_sample_if_due_single_walk_disk_and_counts(tmp_path):
    exp = tmp_path
    seed = make_org(str(exp / "seed"), b"#!/usr/bin/perl\n" + b"x" * 50000)  # ~0.05 MB
    sup.write_status(seed, id="seed", status="viable")
    c1 = make_org(str(exp / "seed" / "children" / "child-000001"))
    sup.write_status(c1, status="failed")
    write(os.path.join(c1, "mutation.json"), b'{"mutation_count": 7}')

    s = sup.Supervisor({}, "cfg.json", str(exp))
    s._sample_if_due()

    assert s._disk_mb > 0  # cached tree size populated for the per-request disk check
    rec = json.loads((exp / "timeseries.jsonl").read_text().strip())
    assert rec["viable"] == 1 and rec["failed"] == 1 and rec["organisms"] == 2
    assert rec["avg_mutation_count"] == 7


# --------------------------------------------------------------------------- #
# the Supervisor gate (spec §7) -- without launching any real process
# --------------------------------------------------------------------------- #
@pytest.fixture
def sv(tmp_path, monkeypatch):
    """A Supervisor over a temp experiment with launch() stubbed out so the gate
    can be tested without spawning Perl."""
    cfg = {"max_generations": 5, "max_total_processes": 100, "max_total_disk_mb": 500,
           "max_children_per_organism": 10}
    s = sup.Supervisor(cfg, "cfg.json", str(tmp_path))
    calls = []
    monkeypatch.setattr(s, "launch", lambda *a, **k: calls.append((a, k)))
    s._launch_calls = calls
    return s


def _req(parent_dir, child_dir, generation=1):
    return {"child_dir": child_dir, "parent_dir": parent_dir, "child_id": "child-000001",
            "parent_id": "seed", "generation": generation}


def test_gate_rejects_identical_clone(sv, tmp_path):
    parent = make_org(str(tmp_path / "seed"), b"identical\n")
    child = make_org(str(tmp_path / "seed" / "children" / "child-000001"), b"identical\n")
    sv.handle_request(_req(parent, child))

    assert sv._launch_calls == []  # never executed
    status = sup.read_json(os.path.join(child, "status.json"))
    assert status["status"] == "rejected"
    assert status["last_error"] == "identical_to_parent"
    pstatus = sup.read_json(os.path.join(parent, "status.json"))
    assert pstatus["children_rejected"] == 1


def test_gate_launches_when_source_differs(sv, tmp_path):
    parent = make_org(str(tmp_path / "seed"), b"parent\n")
    child = make_org(str(tmp_path / "seed" / "children" / "child-000001"), b"MUTATED\n")
    sv.handle_request(_req(parent, child))
    assert len(sv._launch_calls) == 1  # executed exactly once


def test_gate_refuses_beyond_max_generations(sv, tmp_path):
    parent = make_org(str(tmp_path / "seed"), b"parent\n")
    child = make_org(str(tmp_path / "seed" / "children" / "child-000001"), b"diff\n")
    sv.handle_request(_req(parent, child, generation=999))
    assert sv._launch_calls == []


def test_gate_refuses_when_process_cap_reached(sv, tmp_path):
    sv.total_births = sv.max_total  # at capacity
    parent = make_org(str(tmp_path / "seed"), b"parent\n")
    child = make_org(str(tmp_path / "seed" / "children" / "child-000001"), b"diff\n")
    sv.handle_request(_req(parent, child))
    assert sv._launch_calls == []


def test_gate_rejects_paths_outside_experiment(sv, tmp_path):
    # child_dir points outside the experiment root -> refused, nothing launched
    outside = str(tmp_path.parent / "evil")
    parent = make_org(str(tmp_path / "seed"), b"parent\n")
    sv.handle_request(_req(parent, outside))
    assert sv._launch_calls == []


def test_within_path_sandbox(sv, tmp_path):
    assert sv._within(str(tmp_path / "seed"))
    assert sv._within(str(tmp_path))
    assert not sv._within(str(tmp_path.parent / "elsewhere"))


def test_bump_increments_outcome_counters(sv, tmp_path):
    parent = make_org(str(tmp_path / "seed"))
    sup.write_status(parent, id="seed", status="running")
    sv.bump(parent, "viable")
    sv.bump(parent, "viable")
    sv.bump(parent, "failed")
    s = sup.read_json(os.path.join(parent, "status.json"))
    assert s["children_attempted"] == 3
    assert s["children_viable"] == 2
    assert s["children_failed"] == 1
