"""Human editor and ignored native click safety; isolated Chromium only."""
from browser_recovery_e2e import run
if __name__=='__main__':
 for case in ('nativeprefill','nativehuman','nativeprefillignored'):
  print('PROVIDER_ROLLOVER_SAFETY_CASE',case,flush=True)
  run(case)
 print('PROVIDER_ROLLOVER_SAFETY_BROWSER_PASS',flush=True)
