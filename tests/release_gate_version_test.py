#!/usr/bin/env python3
from __future__ import annotations
import hashlib
import json
import pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]
version = json.loads((ROOT / 'manifest.json').read_text())['version']
doc = (ROOT / 'docs/LAUNCH_GATE.md').read_text()
store_zip = ROOT / 'dist' / ('turnrelay-chrome-v' + version + '.zip')
assert store_zip.is_file(), 'missing built Store ZIP: ' + str(store_zip)
assert '**Status:** v' + version + ' engineering candidate' in doc
heading = '## Current v' + version + ' engineering snapshot'
assert heading in doc, 'missing current release snapshot for ' + version
current = doc.split(heading, 1)[1].split('Historical version sections below', 1)[0]
zip_relative = 'dist/turnrelay-chrome-v' + version + '.zip'
assert zip_relative in current
sha = hashlib.sha256(store_zip.read_bytes()).hexdigest()
assert sha in current, 'current launch-gate snapshot has stale Store ZIP SHA: ' + sha
assert 'NOT COMPLETE' in current, 'browser-gate state must be explicit'
assert 'not signed-in provider acceptance' in current
assert 'not submitted' in current.lower()
upload_lines = [line for line in doc.splitlines() if 'Upload ' in line and 'via publisher dashboard' in line]
assert len(upload_lines) == 1, 'expected exactly one publisher upload checklist line'
assert zip_relative in upload_lines[0], 'publisher checklist points to a stale Store ZIP'
print('RELEASE_GATE_VERSION_CONSISTENCY_PASS', version, store_zip.name, sha)
