"""Release regression for the two signed-in 1.8.58 full-chat failures.

Runs isolated Chromium on the extracted release package, not real provider requests.
"""
from browser_recovery_e2e import run

if __name__ == "__main__":
    run("dualsurface")
    run("orphan")
    run("atomicshort")
    run("lateid")
