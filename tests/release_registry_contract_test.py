"""The release registry and final-marker oracle must reject omitted/partial tests."""
import pathlib,sys
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from tools import release_verify as gate

def rejects(fn):
    try:fn()
    except AssertionError:return
    raise AssertionError("gate accepted an invalid state")

gate.verify_registry()
original=list(gate.BROWSER_TESTS)
try:
    gate.BROWSER_TESTS.remove('tests/browser_root_stale_history_dictation_e2e.py')
    rejects(gate.verify_registry)
    gate.BROWSER_TESTS[:]=original+original[:1]
    rejects(gate.verify_registry)
finally:gate.BROWSER_TESTS[:]=original
original_js=list(gate.JS_TESTS)
try:
    gate.JS_TESTS.pop()
    rejects(gate.verify_registry)
finally:gate.JS_TESTS[:]=original_js
p='tests/browser_root_stale_history_dictation_e2e.py'
rejects(lambda:gate.verify_browser_completion(p,'ROOT_STALE_HISTORY_PLAIN_PASS\nROOT_STALE_HISTORY_DICTATION_PASS'))
gate.verify_browser_completion(p,'ROOT_STALE_HISTORY_DICTATION_ALL_PASS')
p='tests/browser_real_prosemirror_send_e2e.py'
rejects(lambda:gate.verify_browser_completion(p,'PROSEMIRROR_NATIVE_SEND_DURING_REVIEW_PASS'))
gate.verify_browser_completion(p,'PROSEMIRROR_NATIVE_SEND_DURING_REVIEW_PASS\nREAL_PROSEMIRROR_CLICK_FIRST_P0_PASS')
p='tests/browser_composer_queue_e2e.py'
rejects(lambda:gate.verify_browser_completion(p,'COMPOSER_QUEUE_FIRST_USE_BROWSER_PASS'))
gate.verify_browser_completion(p,'COMPOSER_QUEUE_CURRENT_ALL_PASS')
p='tests/browser_icp_workflows_e2e.py'
rejects(lambda:gate.verify_browser_completion(p,'ICP_U01_PASS\nICP_WORKFLOWS_PASS'))
gate.verify_browser_completion(p,'ICP_ALL_WORKFLOWS_PASS')
print('RELEASE_REGISTRY_CONTRACT_PASS')
