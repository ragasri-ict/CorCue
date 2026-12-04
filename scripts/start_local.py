"""Start local Corcue FastAPI backend and Vite frontend cleanly.

Works on Windows, macOS, and Linux from the repository root.
If raw PhysioNet files (data/raw/training) are absent, the backend still boots
cleanly and the frontend falls back to precomputed frozen replay artifacts.
"""

from __future__ import annotations

import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"


def _find_python() -> str:
    if sys.executable:
        return sys.executable
    return shutil.which("python3") or shutil.which("python") or "python"


def _find_npm() -> str:
    npm = shutil.which("npm")
    if npm:
        return npm
    raise RuntimeError("npm was not found on PATH. Install Node.js 18+ to start the frontend.")


def main() -> int:
    python_exe = _find_python()
    npm_exe = _find_npm()

    if not (FRONTEND_DIR / "node_modules").exists():
        print("frontend/node_modules missing; installing npm packages...")
        subprocess.run([npm_exe, "install"], cwd=str(FRONTEND_DIR), check=True)

    raw_available = (ROOT / "data" / "raw" / "training").exists()
    print(f"Corcue repository root : {ROOT}")
    print(f"Python executable      : {python_exe}")
    print(f"Local PhysioNet WFDB   : {'FOUND' if raw_available else 'ABSENT (static replay still works)'}")
    print("Starting FastAPI backend on http://127.0.0.1:8000 ...")

    api_proc = subprocess.Popen(
        [python_exe, "-m", "uvicorn", "corcue.api:app", "--host", "127.0.0.1", "--port", "8000"],
        cwd=str(ROOT),
    )

    print("Starting Vite frontend on http://127.0.0.1:5173 ...")
    web_proc = subprocess.Popen(
        [npm_exe, "run", "dev", "--", "--host", "127.0.0.1", "--port", "5173"],
        cwd=str(FRONTEND_DIR),
    )

    def _shutdown(*_args: object) -> None:
        for proc in (web_proc, api_proc):
            if proc.poll() is None:
                proc.terminate()
        for proc in (web_proc, api_proc):
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        sys.exit(0)

    signal.signal(signal.SIGINT, _shutdown)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _shutdown)

    print("\nCorcue Workspace ready: http://127.0.0.1:5173")
    print("Press Ctrl+C to stop both backend and frontend.\n")

    try:
        while True:
            if api_proc.poll() is not None:
                print(f"Backend exited unexpectedly with code {api_proc.returncode}")
                _shutdown()
            if web_proc.poll() is not None:
                print(f"Frontend exited unexpectedly with code {web_proc.returncode}")
                _shutdown()
            time.sleep(1.0)
    except KeyboardInterrupt:
        _shutdown()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
