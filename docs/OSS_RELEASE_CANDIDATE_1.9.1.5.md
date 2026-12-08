# ChatAutoRun OSS 1.9.1.5 — private release candidate

Status: CONTINUE_REQUIRED for public release; private main integration requested by owner.
Previous private main: 429028429ece697411a609eae8dfe4b92f927d10.
This is not a public release approval.

## Verification
- Focused unit suites: 47 passed, zero failed, zero skipped.
- Chromium isolated synthetic fixture tests using the extracted RC9 extension: 10 of 10 suites passed (not signed-in ChatGPT UAT):
  - browser_root_late_id_capture_e2e
  - browser_root_stale_history_dictation_e2e
  - browser_stale_draft_e2e
  - browser_provider_receipt_e2e
  - browser_root_attachment_schedule_e2e
  - browser_plan_a_reply_barrier_e2e
  - browser_observer_large_turn_e2e
  - browser_oss_no_rollover_e2e
  - browser_queue_singleton_reload_e2e
  - browser_queue_enqueue_race_e2e
- Long-turn observer: 547200 characters, 800 paragraphs; safety lock retained and no send.
- Full historical suite on previous main: 209 passed, 106 failed, 0 skipped (315 tests).
- Current full historical suite: 212 passed, 100 failed, 0 skipped (312 tests).
- Failure title comparison: all 100 current failing titles also failed on previous main; no newly failing titles. Some tests were adapted to the OSS contract; title comparison is not proof that all historical failures are resolved. All inherited test files were retained; broad skip filters were removed.
- RC9 tested ZIP SHA-256: 004f9387fc6e819a70675c8f23f994e6a788eeca28b2fc989c61eb1fed02b197.
- RC10 candidate ZIP SHA-256: 4cb61282590a95a488175334ddd2c2ad2f135890aa07dd2756669fe3f08e2f3d.
- RC10 differs from RC9 only in PRIVACY.md; every runtime entry is byte-identical. Two RC10 builds are identical. The clean source export independently rebuilds the identical RC10 ZIP.
- Build checks enforce a positive allowlist, scoped manifest permissions and native POST pass-through. Source export is a new directory without private Git history; a basic secret-pattern check passed, not a comprehensive security/provenance audit.

## Remaining gates
Reconcile inherited suite expectations for removed features and repair retained queue/performance fixture failures; do not skip core tests to claim a green suite. Run authorized signed-in ChatGPT UAT against the final exact artifact, including native attachments and receipt/route recovery. Obtain independent review and confirm source provenance and publisher support/privacy contact. No release validator or independent reviewer is established for this candidate. Do not publish before owner approval and remaining gates.

## Public source
Recommended repository name: Aimino-Tech/chatautorun-oss. Initialize from the reviewed clean export using tools/export_public.py, not from private Git history. The new public repository has not been created.
