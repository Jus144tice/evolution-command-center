#!/usr/bin/env bash
# Build and run the experiment with the full safety envelope (spec section 11).
# Usage:  ./run.sh
set -euo pipefail

docker build -t evolution-sim:latest .

# All hard safety limits live here, not in the (mutable) experiment code.
docker run --rm \
  --read-only \
  --network none \
  --memory 512m --memory-swap 512m \
  --cpus 1.0 \
  --pids-limit 128 \
  --cap-drop ALL \
  --security-opt no-new-privileges \
  --tmpfs /tmp:size=64m \
  -v evo-experiment:/experiment \
  evolution-sim:latest init
