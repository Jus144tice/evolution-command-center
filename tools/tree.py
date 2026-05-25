#!/usr/bin/env python3
"""Read-only lineage viewer. Walks an experiment directory and prints the family
tree with each organism's status -- without touching anything, so it is safe to
run against a live experiment (spec section 13: dashboards read, never interfere).

Usage:  python tools/tree.py [experiment_dir]   (default: ./experiment)
"""
import json
import os
import sys

GLYPH = {"viable": "+", "failed": "x", "rejected": "=", "running": "~"}


def load(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def main():
    exp = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "experiment")
    rows = []
    for root, _dirs, files in os.walk(exp):
        if "status.json" in files:
            rows.append((root, load(os.path.join(root, "status.json"))))
    rows.sort(key=lambda r: r[0])

    base_depth = exp.count(os.sep)
    for root, s in rows:
        depth = root.count(os.sep) - base_depth
        name = os.path.basename(root) or "seed"
        g = GLYPH.get(s.get("status"), "?")
        line = "%s%s %s  gen=%s  %s" % ("  " * depth, g, name, s.get("generation"), s.get("status"))
        kids = "v/f/r=%s/%s/%s" % (s.get("children_viable"), s.get("children_failed"),
                                   s.get("children_rejected"))
        err = s.get("last_error")
        line += "  " + kids + ("  err=%s" % err if err else "")
        print(line)

    summ = load(os.path.join(exp, "summary.json"))
    if summ:
        print("\nlegend: + viable   x failed   = rejected(identical)   ~ running")
        print("summary:", json.dumps(summ.get("by_status", {}), sort_keys=True),
              "| processes:", summ.get("processes_executed"),
              "| max gen:", summ.get("max_generation_reached"))


if __name__ == "__main__":
    main()
