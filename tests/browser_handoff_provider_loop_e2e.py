"""Three sequential ChatGPT-provided summaries; isolated Chromium only."""
from browser_recovery_e2e import run
if __name__=='__main__':
 for case in ('nativeprefillloops','nativeprefillnosend'):
  print('PROVIDER_ROLLOVER_CASE',case,flush=True)
  run(case)
 print('PROVIDER_ROLLOVER_LOOP_BROWSER_PASS',flush=True)
