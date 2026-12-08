"""End-to-end rollover acceptance on the exact packaged Store ZIP.

All mouse clicks, form entry and native submissions occur in a separate local
TLS ChatGPT-shaped Chromium fixture, never the owner's live account.
"""
from browser_recovery_e2e import run

if __name__=='__main__':
    for case in ('direct','voicehandoff','localizedsend','unconfirmed'):
        print('ROLLOVER_CASE',case,flush=True)
        run(case)
    print('ROLLOVER_HANDOFF_BROWSER_E2E_PASS',flush=True)
