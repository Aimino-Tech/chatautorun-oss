# OSS v1.9.1.4 manual-test candidate

Package SHA-256: 55fef51db4d46686a6b97c075d8556bc4942805aa410731d57886aa60890f58b
Two deterministic builds are byte-identical.

## Exact ZIP browser fixtures
- browser_edit_next_capture_e2e: PASS
- browser_native_attachment_ingress_e2e: PASS
- browser_observer_large_turn_e2e: PASS
- browser_oss_no_rollover_e2e: PASS
- browser_plan_a_reply_barrier_e2e: not complete at source checkpoint
- browser_v19_inpage_controls_e2e: PASS

## Targeted unit tests
- Recovery, receipt and bootstrap: 33/33 passed.
- Selected worker regressions: 10/10 passed.

## Scope and limitations
Popup now reads only core preferences and makes no metrics request. Removed active rollover execution and worker handoff prepare/commit routes; legacy frozen state is not replayed. Existing full historical suite includes obsolete rollover and removed-feature assertions; no full-suite or live signed-in qualification is claimed. Manual-test candidate only.

## Exact file hashes
- LICENSE: 8e95628eb5afe88ace80825380a6a4577d83f3f552dfef78d13a9c1e3302ea8e
- PRIVACY.md: d33f4f6c925f798957ef8d18c52a089211fe91ffa5624fe2f805dca0572eaca8
- SECURITY.md: 9e1eea205165e90ee7fead974e68b000ad09eefb0ad8f9f0b88a2430f11fc650
- THIRD_PARTY_NOTICES.md: 8a9ada13998c9e82c44ae7376d814d7b61ae745c5092a847fb3e8043a42f2040
- background.js: f4dbdcba654c5d47ffa45908c83002b7b060af6a531aecc09fb5e57600e471a5
- composerQueueGuard.js: ecfa0c7d3789f80cc64111566588fa402c4631e48ff58c1e30ea23a787674835
- content.css: eb62fdb05df4f54b66bffd7fb04e7a67d6725e0ee29c425b96465b3b80d08942
- content.js: 8d30439efdb6f4605f296cbab3b4c551cb265004c7f28723cb7fd2acfd1658c8
- feature-help.js: adc5161a9324f1f5e4074c7df5f5265e6bbc4d4b7b7b5ad2ced4045a492c0301
- icons/icon128.png: b73239fef4a4019a50207fb0bcfba35ab9a604a4326ea83e14ab008d18afef32
- icons/icon16.png: 6114415cfc2409691de28700db3274f8a78819add4efc07dcef94be521ada939
- icons/icon32.png: 8d15fcb1b3c39b07bd1dd32e412282bea0f9074a3444e13832a7352330f582ce
- icons/icon48.png: 3f5d00f6690f631d93128c6703d6de779f96ccf304d7e1885bca20aedf60b101
- mainWorld.js: 1647c2d749d0344748afad3163aa2eed1413fcebf1c60bb653f9c592e9fe0d77
- manifest.json: fad6e19bb7d6934891426d7037eab55d0f22c6a3cff59eccecfeee4dfa855e1c
- popup.html: 37ae4542dfc9688835b40135688297ede0695bf0025a77481caeeee923e92800
- popup.js: 9410bd1d3c31bbd2a51b648ad8f5f088621ec34aa157efdc6263ea3a4df4b7a9
- security-guard.js: b40c920740aca4790c5765deaf85fda0f3f9121684639c6eed0500cac3360f57
