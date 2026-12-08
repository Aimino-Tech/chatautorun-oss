# SB11 OSS Base — Keep/Remove and Release Contract

**Version:** 1.0 · 26 November 2026
**Status:** implementation-ready scope; documentation only
**Visibility:** private until explicit release approval


> Owner-approved baseline update: this rebuild uses upstream main v1.9.0.190, commit b1dc28697317bdc5f4339e64464bb9881292fbf5, instead of the historical v1.8.64 baseline below. The keep/remove and verification requirements remain in force. The newer manifest does not reference composer-oss.js.

## 1. Immutable source baseline

Use only Aimino-Tech/sb_011_chatgpt-tool-suite-hardened, main, version 1.8.64, commit 56ce72472a77a5a3f6edbaad3a355f9ada715282. Do not branch from dev, roll back, rewrite the queue, or import generated dist output. The working source checkout has generated build artifacts; port from the pinned Git tree, not from a dirty working directory.

The current manifest is MV3, Chrome 120+, and references composer-oss.js. This file is mandatory in every package built from this manifest.

## 2. Keep exactly

- Native ChatGPT queue, per-conversation state and FIFO ordering.
- After-reply Auto-Send: retain the existing Plan A reply barrier, stable-idle check and native-send path.
- Edit, reorder, remove and repeat prompts.
- Explicit Send Now, through the same guarded sender and claim/receipt path.
- Native send confirmation, duplicate prevention, uncertain-send review and reload recovery.
- User-draft and IME protection.
- Existing long-chat performance optimizations that are required for queue reliability.
- Existing route validation, tab ownership, serialized storage mutations and queue recovery sweep.

The existing queue remains the only queue and the only sender.

## 3. Remove completely

### Timed Plan B
Remove the timed-dispatch mode end-to-end, not just its controls:
- countdown and timed-dispatch UI;
- Plan B scheduler, deadlines, dispatch branches and settings;
- Plan B-specific persisted fields, migrations and diagnostics;
- Plan B-only tests and permission dependencies.

### Anti-Freeze
Remove the one-shot hard-send recovery path and its deadline/attempt state. Do not remove the Plan A reply barrier or ordinary queue recovery. Anti-Freeze is not the same thing as After-reply Auto-Send.

### Office Formula Copy
Remove the feature end-to-end:
- formula extraction, clipboard payload and image fallback code;
- automatic Ctrl/Cmd+C interception and selection button;
- popup controls, diagnostics, settings and migrations;
- main-world formula-copy settings/events.

After all retained call sites are gone, remove clipboardWrite from manifest permissions. Do not remove permissions by guesswork.

### Repository boundary
This repository contains only the queue runtime, queue safety/recovery mechanisms, and the documentation, tests and deterministic build tooling needed to maintain that queue. Unrelated product features, conversation-history extraction, external model runtimes, cloud services and other integrations are not part of this repository.

## 4. Verified source map

| Concern | v1.8.64 source seam | Decision |
|---|---|---|
| Manifest/runtime | manifest.json | Keep; include every referenced file |
| Queue state, claims, receipts, recovery | background.js | Keep |
| Queue UI, After-reply, Send Now, reply barrier, rate-limit gate | content.js | Keep core; remove Plan B and Anti-Freeze branches |
| Long-chat response observation/cache | mainWorld.js | Keep required optimization; remove formula-copy hooks |
| Composer integration | composer-oss.js | Keep; required by manifest |
| Early command/input guard | composerQueueGuard.js | Keep |
| Page safety | security-guard.js | Keep |
| Popup | popup.html, popup.js | Keep queue controls; remove formula UI/settings |
| Styling | content.css | Keep queue styles; remove removed-feature styles |
| Queue recovery | background.js, queueRecoverySweep.v2 | Keep; this is why alarms is still required |

Important implementation details found in the pinned source:
- background.js serializes route-record mutations and validates sender/tab ownership.
- Existing queue message handlers include cgpt-bg-hydrate, cgpt-bg-enqueue, cgpt-bg-update, cgpt-bg-claim, cgpt-bg-complete, cgpt-bg-recover-ack, cgpt-bg-release and cgpt-bg-request-send-now.
- content.js already has processNextPromptQueue, processNextPromptQueueOnce, readPlanAReplyEvidence, armPlanAReplyBarrier, observePlanAReplyBarrier, durableUserTurnSignature, writeComposerText and hasRateLimitNotice.
- background.js uses chrome.alarms for queueRecoverySweep.v2. Keep the alarms permission unless a replacement is proven and the existing recovery tests still pass.
- The current manifest has storage, activeTab, scripting, clipboardWrite and alarms. Remove clipboardWrite only after the formula-copy code and all other clipboard-write call sites are gone. Do not add cookies or webRequest.

## 5. Migration rules

Existing users must not lose queued prompts:
- Preserve prompt text, item IDs, repeat counts, order, route binding and confirmed receipt metadata.
- Remove Plan B timing/configuration fields and Anti-Freeze deadline/attempt fields.
- Never turn a possibly-sent legacy Plan B item into a fresh send. Preserve its uncertain/pending checkpoint as locked for the existing manual-review path.
- Preserve any native send claim until the existing receipt/recovery path resolves it.
- Migration must be idempotent and must not copy queue or workflow state to another conversation.

## 6. Build contract

Neither existing build is the public OSS build:
- build_main.py includes internal documentation and QA material; do not ship it.
- build_store.py has a separate Store feature selection and its positive file list omits composer-oss.js even though manifest.json references it. It also disables formula copy by transforming the package rather than removing the source feature.

Create one tools/build_oss.py with:
1. a positive allowlist containing only manifest-required runtime files, icons and reviewed public legal/privacy/security documents;
2. manifest completeness checks for scripts, CSS, background worker, popup, icons and web-accessible resources;
3. forbidden-feature scans for Plan B, Anti-Freeze and formula-copy runtime symbols;
4. no tests, internal notes, logs, screenshots, publisher kits, credentials, .env files or dist inputs in the ZIP;
5. sorted entries, fixed ZIP timestamps/permissions, fixed compression settings and atomic output;
6. ZIP integrity and exact file-set checks;
7. per-file SHA-256 plus final package SHA-256.

Two builds from the same commit and environment must produce the same checksum.

## 7. Test and release gate

Preserve and extend the existing harnesses; do not add a new browser framework:
- tests/background-queue.test.js
- tests/content-queue.test.js
- tests/native-receipt-proof.test.js
- tests/background-alarms-autorecover.test.js
- browser E2E for Plan A reply barrier, provider receipt, enqueue race, chat switch, stale draft, singleton/reload and worker recovery.

Add negative tests proving:
- no timed Plan B dispatch or Plan B scheduler remains;
- no Anti-Freeze hard-send path remains;
- no formula-copy UI, settings, clipboard logic or permission remains;
- legacy pending/uncertain sends are never blindly retried.

A local direct test probe did not establish a fully green baseline: the selected background/receipt tests ran, but the standalone content-queue invocation hit a harness error around chrome.runtime.getURL. Freeze the canonical test command and make the harness green before changing runtime behavior. Do not report the baseline as fully green until that is proven.

Release is done only when the exact ZIP is installed in a clean Chrome profile and the queue, draft, route, duplicate, receipt, recovery and long-chat tests pass against that ZIP. Record source SHA, browser version, test results and package checksum.

## 8. Licence, privacy and publication

The pinned source root is MIT and carries the notice Copyright (c) 2026 ch040602. Preserve the original notice and THIRD_PARTY_NOTICES.md; verify contributor/source provenance before public redistribution. Do not silently reattribute upstream code.

Keep the queue local. No Aimino prompt-processing backend, no transcript relay, no ChatGPT API key, no cookie/token capture, no cookies/webRequest permission and no third-party analytics. Keep the manifest's ChatGPT host scope and restrictive extension CSP. Review public privacy/security documents against the actual shipped code.

**Current state:** specification only. The target repository has no ported product code or installable package. Keep it private until explicit owner approval.\n

### Owner scope update (2026-12-04)
Remove automatic chat rollover and the popup's More settings, metrics and diagnostics panels. Preserve internal performance optimizations, ordinary connection/receipt recovery and native scheduling. Do not navigate or transfer queued prompts at the conversation limit. Legacy in-progress transfer state remains protected against duplicate delivery.
