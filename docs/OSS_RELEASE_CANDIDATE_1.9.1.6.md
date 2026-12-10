# OSS 1.9.1.6 candidate

Status: not stable approved.

Pending-send migration now retains manual review even if a native pending timestamp exists. Regression fixtures updated without blanket skips.

Historical suite: 238 passed, 74 failed, 0 skipped, 312 total. Previous: 212 passed, 100 failed.
Focused OSS suite: 47/47 passed. Exact packaged synthetic Chromium: 10/10 passed; after-reply barrier rerun with 150-second timeout passed.
Deterministic ZIP SHA256: 8ed3b6cd59140d605a177e4bbdb0eff65ba126d066e0adf5397de2a9a13461c9.

Remaining: individually disposition historical failures, signed-in acceptance and independent review. No stable approval yet.

## Remaining historical failures

```text
not ok 48 - orphan handoff recovery cannot resurrect an active or completed migrated queue
not ok 49 - atomic handoff replaces an empty prehydrated target and never restores spent repeats
not ok 50 - v1.9 interval 0.5 minutes survives native click accounting
not ok 51 - v1.9 interval 1440 minutes survives native click accounting
not ok 56 - Goal V2: explicit preview, atomic queue, receipt + stable reply, bounded continuation, pause and replacement
not ok 57 - Goal V2 pending item and profile survive atomic handoff without a second queue
not ok 60 - explicit timed first enqueue retains the supplied deadline
not ok 61 - Pinned Goal preserves verbatim original through steering, 50 receipt-confirmed rounds, explicit edit and stale peer conflict
not ok 62 - Goal V3 bounded machine control: exact token, unknown stops, confirmed receipt, ten-message ceiling
not ok 63 - Boost profiles choose distinct full outgoing templates, preserve exact user text and do not mutate queued prompts
not ok 64 - new-chat mode bootstrap is atomic, idempotent, route-scoped and cannot overwrite a peer
not ok 65 - paused Goal V3 settles terminal outcome on resume without extra sends
not ok 66 - first native root submission composes once and adopts only exact receipt on permanent route
not ok 67 - terminal-only root Goal summary is receipt-bound, durable, and absent summary falls back to original objective
not ok 68 - frozen rollover source rejects delayed peer mutation and preserves exact transfer
not ok 69 - auto continuation is tied to settled user and assistant proof at enqueue and claim
not ok 72 - explicit plain capture is mode-version fenced, yet accepted retries survive later Boost activation
not ok 74 - DL03 revision remains pending until verified receipt; paused activation is preserved
not ok 75 - explicit replacement cannot commit before receipt or silently activate paused Goal
not ok 76 - Goal edit owner closure unlocks only unsent edit; ambiguous revision keeps its claim and exact text
not ok 81 - boost-only queue entries are ordinary user-managed items, not locked Goal transactions
not ok 82 - Boost-only root and queued captures have clean natural instructions and preserve user text
not ok 83 - impact aggregates count exact fresh receipts, not clicks, and sample only continuous active time
not ok 84 - impact excludes a user-selected manual Send now while preserving the queue receipt path
not ok 85 - ten ordinary ChatGPT tabs aggregate ten seconds per second and survive worker restart
not ok 86 - impact preserves legacy historical values separately and never resets measured records on worker update
not ok 87 - refilling a normal queue during its final running reply preserves longest run
not ok 88 - Goal stop preserves a claimed delivery for review and pause forbids another claim
not ok 90 - independent manual send defers a delivered Goal but never bypasses its uncertain receipt
not ok 91 - compact Boost reserves one full initialization across tabs, persists only after receipt, and cannot be toggled afterward
not ok 92 - confirmed first Boost repetition becomes short on both receipt paths; exact repeat count survives
not ok 93 - unsent initialization can be removed; ambiguous discard cannot trigger a second full protocol
not ok 94 - Goal kickoff full once, compact CONTINUE and steering contain no replayed directive history, combined mode uses one reminder
not ok 95 - a legacy enabled conversation uses only compact reminders without pretending to have a receipt
not ok 96 - manual compact Boost send supersedes only confirmed Goal reply, not pending send
not ok 97 - terminal-only Goal resumes after independent send without replacing latest objective or requesting another summary
not ok 98 - capture metadata key order cannot block queue reorder, repeat or exclusive edit
not ok 99 - Goal kickoff takes priority, unsent objective replacement is atomic and manual dispatch retains receipt protection
not ok 100 - ticketed handoff commits from worker even after destination mirror is lost
not ok 101 - ticketed handoff without a mirror never overwrites unrelated destination work
not ok 102 - ten successive empty-queue handoffs preserve armed Goal, Boost and scheduling
not ok 104 - Goal completion time is recorded at confirmed receipt and frozen across duplicate replies and worker restart
not ok 105 - terminal repair corrects only a proven UNKNOWN result, without sending or fabricating time
not ok 106 - active stop-only Goal handoff requires new receipt; rejects stale proof; replay is idempotent
not ok 111 - abandoned Goal edit lease releases without activating a paused goal
not ok 182 - Plan B never fires before the user-selected minutes even when idle
not ok 183 - Plan B two independent boxes consume only the ACKed box's count
not ok 184 - Plan A / Plan B is an explicit exclusive selector and switching preserves per-box settings
not ok 185 - switch from B to A cannot retry an unconfirmed B send; review stays visible
not ok 186 - B to A persists with empty queue instead of reverting on re-read
not ok 187 - Plan B countdown follows FIFO head and preserves edits
not ok 188 - Plan B countdown labels paused and unconfirmed sends without false deadlines
not ok 191 - collapsed queue control still shows live countdown (and retains explicit Plan A)
not ok 192 - Plan B popup and inline status show effective interval and live countdown
not ok 194 - Plan B explicit test mode maps one minute to one second and sends a real UI-queued message
not ok 195 - turning off fast test mode restores full minute deadlines without immediate send
not ok 196 - Plan B retries a non-responsive Stop in bounded cycles without ever sending during active generation
not ok 202 - seconds selected persist with x2 repeated queue and second due time is 1-second unit
not ok 203 - 5-second Plan B on active thinking attempts Stop and native Send, counting down x2 after ACK
not ok 206 - Plan B pending ACK after reload decrements only one configured repetition
not ok 207 - Popup interval bridge switches real durations without diagnostic mode
not ok 211 - due Plan B ignores false human-typing marker but still sends only the queued text
not ok 213 - due Plan B may use unique native Send portaled outside the composer form
not ok 214 - due Plan B falls back to native form submission when Send toolbar is missing
not ok 216 - due Plan B dispatches if Thinking is visible but Stop control is not
not ok 219 - Plan B is FIFO: later countdowns wait for confirmed predecessor, not enqueue time
not ok 223 - removing queued head starts a fresh Plan B interval for the next item
not ok 238 - Plan A anti-freeze defaults to 30 min; one hard Stop→Send per expired repeat
not ok 239 - Plan A anti-freeze never overwrites a human draft or retries a failed hard attempt
not ok 240 - Plan A anti-freeze configuration persists and resets deadline, without altering Plan B
not ok 243 - handoff mode seeded exactly once; changed/new-chat preferences never overridden
not ok 244 - a stale permanent handoff owns only its source and destination, not an independent chat
not ok 9 - ./tests/debug-log-export.test.js
not ok 297 - plain capture can skip mode GET only with a confirmed off-mode route and version
```
