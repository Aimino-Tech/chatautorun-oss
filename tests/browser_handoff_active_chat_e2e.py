"""Hours-active new chat resumes stale handoff and sends due Anti-Freeze once."""
from browser_recovery_e2e import run

if __name__=="__main__":
    for case in ("activechat","activechatmodechoice","activechatunrelated","independentqueue","independentlimit","streamretry","legacypendingrepeat","legacypendingonce"):
        print("ACTIVE_NEW_CHAT_CASE",case,flush=True)
        run(case)
    print("ACTIVE_NEW_CHAT_RECOVERY_BROWSER_PASS",flush=True)
