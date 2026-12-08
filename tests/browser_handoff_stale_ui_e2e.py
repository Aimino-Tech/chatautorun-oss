"""Stale old React history on new-chat route: safe bounded recovery."""
from browser_recovery_e2e import run

if __name__ == "__main__":
    for case in ("staleold", "stalehuman"):
        print("STALE_HANDOFF_CASE", case, flush=True)
        run(case)
    print("STALE_HANDOFF_BROWSER_PASS", flush=True)
