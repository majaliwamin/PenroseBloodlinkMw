"""Select a dedicated startup for the explicitly enabled public DEMO.

Other modes preserve the supplied Docker command (including private preview gates).
Public mode deliberately runs the app directly, not a legacy private-preview CMD.
"""
import os
import sys

if __name__ == "__main__":
    if os.environ.get("AUTH_MODE", "local").strip().lower() == "public_demo":
        cmd = [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0",
               "--port", os.environ.get("PORT", "8000")]
    else:
        cmd = sys.argv[1:]
    if not cmd:
        raise SystemExit("Container startup command is required.")
    os.execvp(cmd[0], cmd)
