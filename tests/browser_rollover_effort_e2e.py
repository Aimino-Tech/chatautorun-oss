"""Normal queue/repeat survives provider effort change, absence or disabled picker."""
from browser_recovery_e2e import run
if __name__=="__main__":
    for case in ("effortrolloverresume","effortrollovermissing","effortrolloverdisabled"):
        run(case)
    print("ROLLOVER_EFFORT_ALL_PASS",flush=True)
