# Inspect the results stored in the (isolated) evo-experiment volume.
# Usage:  .\view.ps1            # prints summary.json + the lineage tree
#         .\view.ps1 -Shell     # opens a read-only shell into the volume
param([switch]$Shell)

if ($Shell) {
    docker run --rm -it --network none -v evo-experiment:/experiment:ro `
        debian:bookworm-slim bash
} else {
    docker run --rm --network none -v evo-experiment:/experiment:ro `
        debian:bookworm-slim sh -c `
        "echo '=== summary.json ==='; cat /experiment/summary.json 2>/dev/null; echo; echo '=== lineage tree (depth 4) ==='; find /experiment -maxdepth 8 -name status.json | sort | sed 's#/experiment/##; s#/status.json##'"
}
