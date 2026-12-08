#!/usr/bin/env python3
'''Run focused, complete unit suites for the OSS runtime boundary and receipt safety.

This is not the full historical regression suite. No test names are filtered.
Run node --test tests/*.test.js separately to see all inherited results.
'''
import subprocess
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
FILES = [
    "tests/background-alarms-autorecover.test.js",
    "tests/background-tab-bootstrap.test.js",
    "tests/composer-guard.test.js",
    "tests/native-receipt-proof.test.js",
    "tests/store-release.test.js",
]
sys.exit(subprocess.run(["node", "--test", *FILES], cwd=ROOT).returncode)
