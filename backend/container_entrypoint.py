"""Select dedicated startup for explicitly enabled public-preview and development modes.

Other modes preserve the supplied Docker command (including private preview gates).
Both isolated modes run the app directly rather than a legacy private-preview CMD.
"""
import os
import sys

if __name__ == "__main__":
    if os.environ.get("AUTH_MODE", "local").strip().lower() in {"public_demo", "development"}:
        cmd = [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0",
               "--port", os.environ.get("PORT", "8000")]
    else:
        cmd = sys.argv[1:]
    if not cmd:
        raise SystemExit("Container startup command is required.")
    os.execvp(cmd[0], cmd)
