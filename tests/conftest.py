"""Make the immutable supervisor importable as `supervisor` for the unit tests."""
import pathlib
import sys

# Prepend the supervisor directory so `import supervisor` resolves to
# supervisor/supervisor.py (the module file), not the package directory.
_SUPERVISOR_DIR = pathlib.Path(__file__).resolve().parents[1] / "supervisor"
sys.path.insert(0, str(_SUPERVISOR_DIR))
