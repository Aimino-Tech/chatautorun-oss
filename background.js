(() => {
    const CHAT_URLS = chrome.runtime.getManifest().host_permissions || [];
    const bootingTabs = new Set;
    function isChatTab(url) {
        try {
            const parsed = new URL(url);
            return parsed.protocol === "https:" && (parsed.hostname === "chatgpt.com" || parsed.hostname === "chat.openai.com");
        } catch {
            return !1;
        }
    }
    async function probeScript(tabId) {
        return new Promise(resolve => {
            let settled = !1;
            const timer = setTimeout(() => finish(!1), 800);
            const finish = value => {
                if (settled) return;
                settled = !0;
                clearTimeout(timer);
                resolve(value);
            };
            try {
                chrome.tabs.sendMessage(tabId, {
                    type: "cgpt-bg-ui-ping"
                }, response => {
                    finish(!chrome.runtime.lastError && response?.ok === !0 && response.version === chrome.runtime.getManifest().version && response.composerGuard === 13);
                });
            } catch {
                finish(!1);
            }
        });
    }
    async function bootstrapTab(tab) {
        if (!tab || !Number.isInteger(tab.id) || tab.status === "loading" || !isChatTab(tab.url) || !chrome.scripting || bootingTabs.has(tab.id)) return;
        bootingTabs.add(tab.id);
        try {
            if (await probeScript(tab.id)) return;
            await chrome.scripting.executeScript({
                target: {
                    tabId: tab.id
                },
                files: [ "security-guard.js" ],
                world: "ISOLATED"
            });
            await chrome.scripting.executeScript({
                target: {
                    tabId: tab.id
                },
                files: [ "mainWorld.js" ],
                world: "MAIN"
            });
            await chrome.scripting.executeScript({
                target: {
                    tabId: tab.id
                },
                files: [ "composerQueueGuard.js" ],
                world: "ISOLATED"
            });
            await chrome.scripting.insertCSS({
                target: {
                    tabId: tab.id
                },
                files: [ "content.css" ]
            });
            await chrome.scripting.executeScript({
                target: {
                    tabId: tab.id
                },
                files: [ "feature-help.js", "content.js" ],
                world: "ISOLATED"
            });
        } catch {} finally {
            bootingTabs.delete(tab.id);
        }
    }
    function bootstrapOpenTabs() {
        if (!chrome.tabs || !chrome.tabs.query || !chrome.scripting) return;
        chrome.tabs.query({
            url: CHAT_URLS
        }, tabs => {
            if (chrome.runtime.lastError) return;
            for (const tab of tabs || []) bootstrapTab(tab);
        });
    }
    chrome.runtime && chrome.runtime.onStartup && chrome.runtime.onStartup.addListener(bootstrapOpenTabs);
    chrome.tabs && chrome.tabs.onActivated && chrome.tabs.get && chrome.tabs.onActivated.addListener(({tabId: tabId}) => {
        chrome.tabs.get(tabId, tab => {
            chrome.runtime.lastError || bootstrapTab(tab);
        });
    });
    chrome.runtime && chrome.runtime.onInstalled && chrome.runtime.onInstalled.addListener(() => {
        setTimeout(bootstrapOpenTabs, 1800);
        chrome.storage.local.get(null, value => {
            const current = value || {};
            const patch = {};
            const defaultsVersion = String(current["cgptLongChatLoader.defaultsVersion"] || "");
            const looksLikeOldDefault = (!Object.prototype.hasOwnProperty.call(current, "visibleTurns") || Number(current.visibleTurns) === 3) && (!Object.prototype.hasOwnProperty.call(current, "loadMoreBatch") || Number(current.loadMoreBatch) === 3 || Number(current.loadMoreBatch) === 4) && (!Object.prototype.hasOwnProperty.call(current, "prefetchBatches") || Number(current.prefetchBatches) === 1) && (!Object.prototype.hasOwnProperty.call(current, "apiCacheMaxKb") || Number(current.apiCacheMaxKb) === 512) && (!Object.prototype.hasOwnProperty.call(current, "maintenanceIntervalSec") || Number(current.maintenanceIntervalSec) === 45);
            const visibleTurnsNum = Number(current.visibleTurns);
            const loadMoreBatchNum = Number(current.loadMoreBatch);
            const prefetchBatchesNum = Number(current.prefetchBatches);
            if (defaultsVersion !== "1.5.3" && looksLikeOldDefault) {
                patch.visibleTurns = 2;
                patch.loadMoreBatch = 2;
                patch.prefetchBatches = 0;
                patch.apiCacheMaxKb = 256;
                patch.maintenanceIntervalSec = 60;
                patch.autoCollapseLoadedMessages = !0;
            }
            (!Number.isFinite(visibleTurnsNum) || visibleTurnsNum > 8) && (patch.visibleTurns = 2);
            (!Number.isFinite(loadMoreBatchNum) || loadMoreBatchNum > 12) && (patch.loadMoreBatch = 2);
            (!Number.isFinite(prefetchBatchesNum) || prefetchBatchesNum > 2) && (patch.prefetchBatches = 0);
            Object.prototype.hasOwnProperty.call(current, "languageMode") || (patch.languageMode = "en");
            (!Number.isFinite(Number(current.apiCacheEntries)) || Number(current.apiCacheEntries) < 1) && (patch.apiCacheEntries = 1);
            (!Number.isFinite(Number(current.apiCacheMaxKb)) || Number(current.apiCacheMaxKb) > 4096) && (patch.apiCacheMaxKb = 256);
            Object.prototype.hasOwnProperty.call(current, "safeNetworkMode") || (patch.safeNetworkMode = !0);
            Object.prototype.hasOwnProperty.call(current, "autoCollapseLoadedMessages") || (patch.autoCollapseLoadedMessages = !0);
            Object.prototype.hasOwnProperty.call(current, "nextPromptQueueEnabled") || (patch.nextPromptQueueEnabled = !0);
            Object.prototype.hasOwnProperty.call(current, "nextPromptQueueShortcut") || (patch.nextPromptQueueShortcut = "Tab");
            patch["cgptLongChatLoader.defaultsVersion"] = "1.5.3";
            Object.keys(patch).length && chrome.storage.local.set(patch);
        });
    });
})();

(() => {
    if (!chrome.runtime?.onMessage || !chrome.storage?.local || !chrome.tabs) return;
    const STORE = "cgptLongChatLoader.backgroundQueues.v1";
    const validRepeat = n => Number.isInteger(n) && n >= 1 && n <= 50;
    const validRepeatItem = i => validRepeat(i?.repeatRemaining) && validRepeat(i?.repeatTotal) && i.repeatRemaining <= i.repeatTotal;
    function migrateRepeatBudget(record) {
        let changed = !1;
        for (const i of record.state.items) {
            if (validRepeatItem(i)) continue;
            if (i.sendPendingAt || getClaim(record, i.id) || record.handoffTicket) continue;
            if (!Number.isInteger(i.repeatRemaining) || i.repeatRemaining < 1 || !Number.isInteger(i.repeatTotal) || i.repeatTotal < i.repeatRemaining) continue;
            i.repeatRemaining = Math.min(50, i.repeatRemaining);
            i.repeatTotal = Math.min(50, i.repeatTotal);
            record.state.repeatLimitMigrated = !0;
            changed = !0;
        }
        return changed;
    }
    function validRepeatUpdate(record, items) {
        return items.every(i => validRepeatItem(i) || (() => {
            const old = safeItem(record.state, i.id);
            return !!old && !validRepeatItem(old) && old.repeatRemaining === i.repeatRemaining && old.repeatTotal === i.repeatTotal;
        })());
    }
    let transaction = Promise.resolve();
    function validRoute(route) {
        try {
            const url = new URL(route);
            return url.protocol === "https:" && (url.hostname === "chatgpt.com" || url.hostname === "chat.openai.com") && (/^\/c\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname) || !1) && url.search === "" && url.hash === "" && url.origin + url.pathname.replace(/\/$/, "") === route;
        } catch {
            return !1;
        }
    }
    function senderMayAccess(sender, route) {
        if (!validRoute(route) || !sender || !Number.isInteger(sender.tab?.id)) return !1;
        try {
            const tabUrl = new URL(sender.tab.url || "");
            const frameUrl = sender.url ? new URL(sender.url) : null;
            const currentRoute = tabUrl.origin + tabUrl.pathname.replace(/\/$/, "");
            return tabUrl.protocol === "https:" && currentRoute === route && (!sender.frameId || sender.frameId === 0) && tabUrl.searchParams.get("temporary-chat") !== "true" && (!frameUrl || frameUrl.origin === tabUrl.origin);
        } catch {
            return !1;
        }
    }
    function boundedRead(promise, label, ms = 5e3) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(label + "-timeout")), ms);
            Promise.resolve(promise).then(value => {
                clearTimeout(timer);
                resolve(value);
            }, error => {
                clearTimeout(timer);
                reject(error);
            });
        });
    }
    function storeGet() {
        return boundedRead(new Promise((resolve, reject) => chrome.storage.local.get(STORE, data => {
            chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve(data?.[STORE] && typeof data[STORE] === "object" ? data[STORE] : {
                routes: {}
            });
        })), "queue-storage-read");
    }
    function storeSet(value) {
        return new Promise((resolve, reject) => chrome.storage.local.set({
            [STORE]: value
        }, () => {
            chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve();
        }));
    }
    function serial(operation) {
        const next = transaction.then(async () => {
            const registry = await storeGet();
            let changed = !1;
            for (const [route, record] of Object.entries(registry.routes || {})) {
                if (!record?.state) continue;
                let dirty = migrateQueueFields(record.state, route);
                for (const k of [ "workflow", "boost", "modeActions", "modeVersion", "dotsCompletionAuthority", "impactAttempt", "impactRun" ]) if (Object.prototype.hasOwnProperty.call(record, k)) {
                    delete record[k];
                    dirty = !0;
                }
                if (dirty) {
                    record.revision = (record.revision || 0) + 1;
                    changed = !0;
                }
            }
            changed && await storeSet(registry);
            return operation(registry);
        });
        transaction = next.catch(() => {});
        return next;
    }
    function migrateQueueFields(state, route) {
        if (!state || typeof state !== "object") return !1;
        let changed = !1;
        const erase = (o, k) => {
            if (Object.prototype.hasOwnProperty.call(o, k)) {
                delete o[k];
                changed = !0;
            }
        };
        for (const item of Array.isArray(state.items) ? state.items : []) {
            if (!item || typeof item !== "object") continue;
            const pending = Number(item.planBPendingAt) || 0;
            if (pending) {
                if (!item.sendPendingAt) {
                    item.sendPendingAt = pending;
                    item.sendPendingRoute = route;
                    item.sendBaselineSignatures = [];
                }
                item.manualReviewRequired = true;
                state.userPaused = !0;
                state.reason = "legacy-unconfirmed-review";
                changed = !0;
            }
            if (item.planBLastSentAt && !item.lastReceiptAt) {
                item.lastReceiptAt = item.planBLastSentAt;
                changed = !0;
            }
            if (item.captureMeta?.goal || item.captureMeta?.boost?.enabled || item.goalBasis || String(item.id || "").startsWith("b2-") && !item.legacyAutomationReviewed) {
                !item.sendPendingAt && typeof item.captureMeta?.originalPrompt === "string" && item.captureMeta.originalPrompt.trim() && (item.prompt = item.captureMeta.originalPrompt);
                item.legacyAutomationReviewed = !0;
                state.userPaused = !0;
                state.reason = "legacy-automation-review";
                changed = !0;
            }
            for (const k of Object.keys(item)) (/^(planB|planAAntiFreeze)/.test(k) || [ "captureMeta", "goalBasis" ].includes(k)) && erase(item, k);
        }
        for (const k of Object.keys(state)) /^(planB|planAAntiFreeze)/.test(k) && erase(state, k);
        return changed;
    }
    function migrateUnconfiguredMode(state) {
        if (!state || !Array.isArray(state.items)) return !1;
        let changed = migrateQueueFields(state, state.routeKey);
        if (state.modeConfigured !== !0) {
            state.modeConfigured = !0;
            changed = !0;
        }
        if (state.planAWaitSeconds == null) {
            state.planAWaitSeconds = 3;
            changed = !0;
        }
        return changed;
    }
    function snapshot(state, route) {
        if (!state || typeof state !== "object" || state.routeKey !== route || !Array.isArray(state.items) || state.items.length > 100 || JSON.stringify(state).length > 25e4) return null;
        const copy = JSON.parse(JSON.stringify(state));
        migrateUnconfiguredMode(copy);
        return copy;
    }
    const attachmentIdentity = refs => Array.isArray(refs) ? refs.map(a => [ a.id, a.name, a.type, a.size ]) : null;
    function imageRefs(item) {
        return Array.isArray(item?.attachments) && item.attachments.length > 0 && item.attachments.length <= 10 && item.attachments.every(a => a && /^[a-f0-9-]{36}$/.test(a.id) && typeof a.name === "string" && a.name.length <= 255 && typeof a.type === "string" && a.type.length <= 127 && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(a.type) && Number.isInteger(a.size) && a.size >= 0 && a.size <= 20971520) && new Set(item.attachments.map(a => a.id)).size === item.attachments.length && item.attachments.reduce((n, a) => n + a.size, 0) <= 20971520;
    }
    function imageDb() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open("sb11-queue-images", 1);
            let expired = !1;
            const timer = setTimeout(() => {
                expired = !0;
                reject(new Error("image-open-timeout"));
            }, 5e3);
            req.onupgradeneeded = () => req.result.createObjectStore("files", {
                keyPath: "id"
            });
            req.onsuccess = () => {
                clearTimeout(timer);
                expired ? req.result.close() : resolve(req.result);
            };
            req.onerror = () => {
                clearTimeout(timer);
                reject(req.error);
            };
        });
    }
    async function imageTransaction(mode, operation) {
        const db = await imageDb();
        try {
            return await new Promise((resolve, reject) => {
                const tx = db.transaction("files", mode), store = tx.objectStore("files");
                let result;
                const timer = setTimeout(() => {
                    try {
                        tx.abort();
                    } catch {}
                    reject(new Error("image-transaction-timeout"));
                }, 5e3);
                tx.oncomplete = () => {
                    clearTimeout(timer);
                    resolve(result);
                };
                tx.onerror = tx.onabort = () => {
                    clearTimeout(timer);
                    reject(tx.error || new Error("image-store-failed"));
                };
                try {
                    operation(store, v => {
                        result = v;
                    });
                } catch (error) {
                    clearTimeout(timer);
                    try {
                        tx.abort();
                    } catch {}
                    reject(error);
                }
            });
        } finally {
            db.close();
        }
    }
    function imageRecords(refs) {
        return imageTransaction("readonly", (store, done) => {
            const rows = [];
            let left = refs.length;
            for (const ref of refs) {
                const req = store.get(ref.id);
                req.onsuccess = () => {
                    rows.push(req.result);
                    --left || done(rows);
                };
            }
        });
    }
    function safeItem(state, id) {
        return state?.items?.find(item => item.id === id);
    }
    function hasNativeEditPause(state) {
        return Boolean(state?.userPaused && String(state.reason || "").startsWith("user-edit:"));
    }
    function getClaims(record) {
        if (!record || typeof record !== "object") return {};
        record.claims && typeof record.claims === "object" && !Array.isArray(record.claims) || (record.claims = {});
        record.claim?.itemId && !record.claims[record.claim.itemId] && (record.claims[record.claim.itemId] = record.claim);
        delete record.claim;
        return record.claims;
    }
    function sameJsonValue(a, b) {
        if (a === b) return !0;
        if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return !1;
        const keys = Object.keys(a);
        return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && sameJsonValue(a[k], b[k]));
    }
    function protectedItemsPreserved(record, incoming, senderTabId) {
        const claims = getClaims(record);
        for (const item of incoming.items) {
            const original = safeItem(record.state, item.id);
            if (!sameJsonValue(null, null)) return !1;
            if ((item.attachments !== void 0 || original?.attachments !== void 0) && (!imageRefs(item) || !original || JSON.stringify(attachmentIdentity(original.attachments)) !== JSON.stringify(attachmentIdentity(item.attachments)))) return !1;
            if (Boolean(original?.attachmentTransferPending) !== Boolean(item.attachmentTransferPending)) return !1;
        }
        for (const old of record.state.items) {
            if (!pendingSend(old) && !old.attachmentTransferPending) continue;
            const next = safeItem(incoming, old.id);
            if (!next || next.prompt !== old.prompt || next.repeatRemaining !== old.repeatRemaining || (old.manualReviewRequired && (!next.manualReviewRequired || next.sendPendingAt !== old.sendPendingAt || next.sendPendingRoute !== old.sendPendingRoute))) return !1;
        }
        for (const claim of Object.values(claims)) {
            const previous = safeItem(record.state, claim.itemId);
            const next = safeItem(incoming, claim.itemId);
            if (!previous || !next || !next.sendPendingAt || next.sendPendingRoute !== record.state.routeKey || previous.prompt !== next.prompt || Number(previous.repeatRemaining) !== Number(next.repeatRemaining)) return !1;
            if (claim.tabId !== senderTabId && (Number(previous.sendPendingAt) !== Number(next.sendPendingAt) || Number(0) !== Number(0) || JSON.stringify(previous.sendBaselineSignatures || []) !== JSON.stringify(next.sendBaselineSignatures || []))) return !1;
        }
        return !0;
    }
    function getClaim(record, itemId) {
        return getClaims(record)[itemId] || null;
    }
    function claimsCount(record) {
        return Object.keys(getClaims(record)).length;
    }
    function noteCompletedItem(record, id) {
        Array.isArray(record.completedItemIds) || (record.completedItemIds = []);
        record.completedItemIds.includes(id) || record.completedItemIds.push(id);
        record.completedItemIds = record.completedItemIds.slice(-1024);
    }
    function rebaseUnclaimedEdits(base, incoming, current) {
        if (!base || !incoming || !current || base.routeKey !== current.routeKey || incoming.routeKey !== current.routeKey || !Array.isArray(base.items) || !Array.isArray(incoming.items) || !Array.isArray(current.items)) return null;
        const equal = sameJsonValue;
        const ids = base.items.map(item => item.id);
        if (ids.some((id, i) => id !== incoming.items[i]?.id || id !== current.items[i]?.id)) return null;
        const merged = JSON.parse(JSON.stringify(current));
        const itemEditable = new Set([ "prompt", "repeatRemaining", "repeatTotal", "manualSendRequestedAt" ]);
        const topEditable = new Set([ "modeConfigured", "planAWaitSeconds", "reason", "updatedAt", "queued", "userPaused" ]);
        if ((Boolean(base.userPaused) !== Boolean(incoming.userPaused) || base.reason !== incoming.reason) && (Boolean(base.userPaused) !== Boolean(current.userPaused) || base.reason !== current.reason)) return null;
        function apply(origin, update, target, editable, claimed = !1) {
            for (const key of new Set([ ...Object.keys(origin), ...Object.keys(update) ])) {
                if (equal(origin[key], update[key])) continue;
                if (!editable.has(key) || claimed) return !1;
                if ([ "prompt", "repeatRemaining", "repeatTotal", "manualSendRequestedAt" ].includes(key) && !equal(origin[key], target[key])) return !1;
                update[key] === void 0 ? delete target[key] : target[key] = update[key];
            }
            return !0;
        }
        if (!apply({
            ...base,
            items: []
        }, {
            ...incoming,
            items: []
        }, merged, topEditable)) return null;
        for (let i = 0; i < ids.length; i++) if (!apply(base.items[i], incoming.items[i], merged.items[i], itemEditable, Boolean(current.items[i].sendPendingAt || 0))) return null;
        const existing = new Map(merged.items.map(item => [ item.id, item ]));
        for (const item of incoming.items.slice(ids.length)) {
            if (!item || typeof item.id !== "string" || !item.id) return null;
            if (existing.has(item.id)) {
                if (!equal(existing.get(item.id), item)) return null;
            } else {
                if (merged.items.length >= 100) return null;
                const next = JSON.parse(JSON.stringify(item));
                merged.items.push(next);
                existing.set(item.id, next);
            }
        }
        merged.queued = merged.items.length > 0;
        return merged;
    }
    function pendingSend(item) {
        return Boolean(item?.sendPendingAt || 0);
    }
    [ "Deliver the requested outcome.", "Current objective (the latest instruction takes priority):", "{{objective}}", "Relevant earlier instructions (context only):", "{{history}}", "Work toward a usable result now. Match the user's requested language, format, scope and constraints. For straightforward tasks, answer directly. For complex work, identify what success requires and execute the highest-value remaining steps in dependency order. Use available tools and evidence when they materially help; do the authorized work rather than describing what could be done.", "Resolve uncertainty with proportionate research, inspection or a reversible assumption. Ask only when a missing decision, permission or fact genuinely prevents safe, useful progress. When an approach fails, identify the cause, try a materially different viable approach and preserve completed work. Do not repeat failed attempts without new evidence.", "Check the result against the actual request before declaring success. Verify important claims and deliverables with appropriate evidence; examine likely failure modes and fix meaningful defects. Never invent actions, results, citations or verification. Distinguish verified completion from assumptions and limitations.", "If the user changes direction, follow the latest instruction and retain only still-relevant earlier constraints. Do not stop at a plan, partial milestone or progress report when more useful work can be completed now. Do not manufacture extra work once the objective is satisfied. Respect explicit stop, wait, consent and safety boundaries.", "Give the user the usable result, with concise evidence and any material remaining gap. If genuinely blocked, state the exact blocker and the smallest useful next action. Avoid repeating previous findings, unnecessary ceremony and promises of future work." ].join("\n\n");
    const handlers = {
        "cgpt-bg-image-save": async (message, sender) => serial(async registry => {
            const route = message.route, files = message.files;
            if (!senderMayAccess(sender, route) || !imageRefs({
                attachments: files
            }) || !files.every(f => typeof f.data === "string" && f.data.length <= Math.ceil(f.size / 3) * 4)) return {
                ok: !1,
                error: "invalid-images"
            };
            const rows = files.map(f => {
                const raw = atob(f.data);
                if (raw.length !== f.size) throw new Error("image-size-mismatch");
                const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
                return {
                    id: f.id,
                    route: route,
                    name: f.name,
                    type: f.type,
                    size: f.size,
                    blob: new Blob([ bytes ], {
                        type: f.type
                    })
                };
            });
            await imageTransaction("readwrite", store => rows.forEach(row => store.add(row)));
            return {
                ok: !0
            };
        }),
        "cgpt-bg-image-transfer-complete": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const record = registry.routes?.[route], item = safeItem(record?.state, message.itemId);
            if (!imageRefs(item) || !item.attachmentTransferPending) return {
                ok: !1,
                error: "missing-transfer"
            };
            delete item.attachmentTransferPending;
            record.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                revision: record.revision,
                state: record.state
            };
        }),
        "cgpt-bg-image-load": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const item = safeItem(registry.routes?.[route]?.state, message.itemId);
            if (!imageRefs(item)) return {
                ok: !1,
                error: "missing-images"
            };
            const rows = await imageRecords(item.attachments);
            const files = [];
            for (const ref of item.attachments) {
                const row = rows.find(r => r?.id === ref.id);
                if (!row || row.route !== route || row.size !== ref.size || row.type !== ref.type || row.name !== ref.name) return {
                    ok: !1,
                    error: "missing-image"
                };
                const bytes = new Uint8Array(await boundedRead(row.blob.arrayBuffer(), "image-read"));
                let raw = "";
                for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
                files.push({
                    ...ref,
                    data: btoa(raw)
                });
            }
            return {
                ok: !0,
                files: files
            };
        }),
        "cgpt-bg-image-delete": async (message, sender) => serial(async registry => {
            const route = message.route, refs = message.attachments;
            if (!senderMayAccess(sender, route) || !imageRefs({
                attachments: refs
            })) return {
                ok: !1,
                error: "invalid-images"
            };
            const used = new Set(Object.values(registry.routes || {}).flatMap(r => (r.state?.items || []).flatMap(i => (i.attachments || []).map(a => a.id))));
            const rows = await imageRecords(refs);
            await imageTransaction("readwrite", store => rows.forEach(row => {
                row?.route !== route || used.has(row.id) || store.delete(row.id);
            }));
            return {
                ok: !0
            };
        }),
        "cgpt-bg-hydrate": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            registry.routes ||= {};
            let record = registry.routes[route];
            if (record) {
                if ([ migrateUnconfiguredMode(record.state), migrateRepeatBudget(record) ].some(Boolean)) {
                    record.revision = (record.revision || 0) + 1;
                    await storeSet(registry);
                } else if (Object.hasOwn(record, "lastOpenAt") || Object.hasOwn(record, "lastOpenError")) {
                    delete record.lastOpenAt;
                    delete record.lastOpenError;
                    await storeSet(registry);
                }
            } else {
                const initial = snapshot(message.state, route);
                if (!initial || initial.items.some(i => !1)) return {
                    ok: !1,
                    error: "invalid-snapshot"
                };
                record = {
                    state: initial,
                    revision: 1,
                    claims: {}
                };
                migrateRepeatBudget(record);
                registry.routes[route] = record;
                await storeSet(registry);
            }
            const claims = getClaims(record);
            return {
                ok: !0,
                revision: record.revision,
                state: record.state,
                pending: claimsCount(record) > 0,
                pendingItemIds: Object.keys(claims),
                pendingToken: null,
                pendingItemId: null,
                impactWatch: !1
            };
        }),
        "cgpt-bg-request-send-now": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const record = registry.routes?.[route];
            const state = record?.state;
            if (!state || !Array.isArray(state.items)) return {
                ok: !1,
                error: "missing-queue"
            };
            if (hasNativeEditPause(state)) return {
                ok: !1,
                error: "edit-in-progress"
            };
            const requestId = message.requestId;
            if (typeof requestId !== "string" || !/^send-now-[a-z0-9-]{5,90}$/.test(requestId)) return {
                ok: !1,
                error: "invalid-request-id"
            };
            if (record.processedSendNowIds?.includes(requestId)) return {
                ok: !0,
                alreadyApplied: !0,
                revision: record.revision,
                state: record.state
            };
            const index = state.items.findIndex(item => item.id === message.itemId);
            if (index < 0) return {
                ok: !1,
                error: "missing-item"
            };
            const claims = getClaims(record);
            const requested = state.items[index];
            if (record.handoffTicket || state.pausedForHandoff) return {
                ok: !1,
                error: "handoff-source-frozen"
            };
            if (claims[requested.id] || pendingSend(requested)) return {
                ok: !1,
                error: "already-claimed-or-missing"
            };
            if (index !== 0) {
                state.items.splice(index, 1);
                state.items.unshift(requested);
            }
            requested.manualSendRequestedAt || (requested.manualSendRequestedAt = Date.now());
            state.reason = "manual-send";
            state.updatedAt = Date.now();
            record.processedSendNowIds ||= [];
            record.processedSendNowIds.push(requestId);
            record.processedSendNowIds = record.processedSendNowIds.slice(-1024);
            record.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                revision: record.revision,
                state: record.state
            };
        }),
        "cgpt-bg-click-first-commit": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const attemptId = String(message.attemptId || "");
            if (!/^click-[a-z0-9-]{8,90}$/.test(attemptId)) return {
                ok: !1,
                error: "invalid-attempt-id"
            };
            registry.routes ||= {};
            let record = registry.routes[route];
            if (!record) {
                const initial = snapshot(message.fallbackState, route);
                if (!initial || initial.items.some(i => !validRepeatItem(i))) return {
                    ok: !1,
                    error: "missing-queue"
                };
                record = {
                    state: initial,
                    revision: 1,
                    claims: {}
                };
                registry.routes[route] = record;
            }
            record.processedNativeClickIds ||= [];
            if (record.processedNativeClickIds.includes(attemptId)) return {
                ok: !0,
                alreadyApplied: !0,
                revision: record.revision,
                state: record.state
            };
            const item = safeItem(record.state, message.itemId);
            if (!item) {
                if (record.completedItemIds?.includes(message.itemId)) return {
                    ok: !0,
                    alreadyConsumed: !0,
                    revision: record.revision,
                    state: record.state
                };
                return {
                    ok: !1,
                    error: "missing-item"
                };
            }
            if (record.handoffTicket || record.state.pausedForHandoff) return {
                ok: !1,
                error: "handoff-source-frozen"
            };
            const active = getClaim(record, message.itemId);
            if (item.manualReviewRequired) return {ok:false,error:"manual-review-required"};
            if ((active?.directClick || message.claimToken) && (!active?.directClick || active.token !== message.claimToken || active.tabId !== sender.tab.id || active.directAttemptId && active.directAttemptId !== attemptId)) return {
                ok: !1,
                error: "claim-mismatch"
            };
            if (String(message.expectedPrompt || "") !== String(item.prompt || "")) return {
                ok: !1,
                error: "queue-changed"
            };
            const index = record.state.items.findIndex(x => x.id === message.itemId);
            const remaining = Math.max(0, (Number(item.repeatRemaining) || 1) - 1);
            const now = Date.now();
            if (remaining > 0) {
                item.repeatRemaining = Math.min(50, remaining);
                if (item.repeatTotal > 50) {
                    item.repeatTotal = 50;
                    record.state.repeatLimitMigrated = !0;
                }
                item.sendPendingAt = 0;
                item.sendPendingRoute = "";
                item.sendBaselineSignatures = [];
                item.manualSendRequestedAt = 0;
                item.lastReceiptAt = now;
            } else {
                record.state.items.splice(index, 1);
                noteCompletedItem(record, message.itemId);
            }
            record.state.queued = record.state.items.length > 0;
            hasNativeEditPause(record.state) || (record.state.reason = "native-click-first");
            record.state.updatedAt = now;
            delete getClaims(record)[message.itemId];
            record.processedNativeClickIds.push(attemptId);
            record.processedNativeClickIds = record.processedNativeClickIds.slice(-1024);
            record.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                revision: record.revision,
                state: record.state
            };
        }),
        "cgpt-bg-enqueue": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const candidate = snapshot({
                routeKey: route,
                modeConfigured: !0,
                items: [ message.item ]
            }, route)?.items[0];
            if (!candidate || !validRepeatItem(candidate) || typeof candidate.id !== "string" || candidate.id.length > 128 || !candidate.id || typeof candidate.prompt !== "string" || !candidate.prompt.trim() && !imageRefs(candidate) || candidate.attachments !== void 0 && !imageRefs(candidate)) return {
                ok: !1,
                error: "invalid-item"
            };
            if (candidate.attachments) {
                const rows = await imageRecords(candidate.attachments);
                if (!candidate.attachments.every(a => rows.some(r => r?.id === a.id && r.route === route && r.size === a.size && r.name === a.name && r.type === a.type))) return {
                    ok: !1,
                    error: "missing-images"
                };
            }
            registry.routes ||= {};
            let record = registry.routes[route];
            let created = !1;
            if (!record) {
                const initial = snapshot(message.fallbackState, route);
                if (!initial || initial.items.some(i => !1)) return {
                    ok: !1,
                    error: "invalid-initial-state"
                };
                record = {
                    state: initial,
                    revision: 1,
                    claims: {}
                };
                registry.routes[route] = record;
                created = !0;
            }
            if (record.completedItemIds?.includes(candidate.id)) return {
                ok: !0,
                alreadyConsumed: !0,
                revision: record.revision,
                state: record.state
            };
            const existing = safeItem(record.state, candidate.id);
            if (existing) {
                if (existing.prompt !== candidate.prompt || JSON.stringify(attachmentIdentity(existing.attachments)) !== JSON.stringify(attachmentIdentity(candidate.attachments)) || Number(existing.repeatTotal) !== Number(candidate.repeatTotal)) return {
                    ok: !1,
                    error: "duplicate-id-conflict"
                };
                created && await storeSet(registry);
                return {
                    ok: !0,
                    revision: record.revision,
                    state: record.state
                };
            }
            if (record.handoffTicket || record.state.pausedForHandoff) return {
                ok: !1,
                error: "handoff-source-frozen"
            };
            if (hasNativeEditPause(record.state)) return {
                ok: !1,
                error: "edit-in-progress"
            };
            if (record.state.items.length >= 100 || JSON.stringify({
                ...record.state,
                items: [ ...record.state.items, candidate ]
            }).length > 25e4) return {
                ok: !1,
                error: "queue-full"
            };
            const newItem = JSON.parse(JSON.stringify(candidate));
            message.expectedModeVersion;
            record.state.items.length;
            record.state.items.push(newItem);
            record.state.queued = !0;
            record.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                revision: record.revision,
                state: record.state
            };
        }),
        "cgpt-bg-clear-queue": async (message, sender) => serial(async registry => {
            const route = message.route, r = registry.routes?.[route];
            if (!senderMayAccess(sender, route) || !r) return {
                ok: !1,
                error: "invalid-route"
            };
            if (r.revision !== message.revision || !Array.isArray(message.ids) || JSON.stringify(message.ids) !== JSON.stringify(r.state.items.map(i => i.id))) return {
                ok: !1,
                error: "revision-conflict"
            };
            if (r.handoffTicket || r.state.pausedForHandoff || hasNativeEditPause(r.state) || claimsCount(r) || r.state.items.some(i => pendingSend(i) || i.attachmentTransferPending || !1)) return {
                ok: !1,
                error: "locked"
            };
            const refs = r.state.items.flatMap(i => i.attachments || []);
            for (const i of r.state.items) noteCompletedItem(r, i.id);
            r.state.items = [];
            r.state.queued = !1;
            r.revision++;
            await storeSet(registry);
            if (refs.length) {
                const used = new Set(Object.values(registry.routes || {}).flatMap(x => (x.state?.items || []).flatMap(i => (i.attachments || []).map(a => a.id))));
                await imageTransaction("readwrite", store => refs.forEach(a => {
                    used.has(a.id) || store.delete(a.id);
                })).catch(() => {});
            }
            return {
                ok: !0,
                revision: r.revision,
                state: r.state
            };
        }),
        "cgpt-bg-edit-lease": async (m, sender) => serial(async registry => {
            const r = registry.routes?.[m.route];
            if (!senderMayAccess(sender, m.route) || !r) return {
                ok: !1,
                error: "invalid-route"
            };
            if (!hasNativeEditPause(r.state)) return {
                ok: !0,
                state: r.state,
                revision: r.revision
            };
            const token = r.state.reason, now = Date.now();
            let lease = r.nativeEditLease;
            if (lease?.token !== token) {
                lease = r.nativeEditLease = {
                    token: token,
                    until: now + 5e3
                };
                await storeSet(registry);
            } else if (now >= lease.until) {
                r.state.userPaused = !0;
                r.state.reason = "user-edit-timeout";
                delete r.nativeEditLease;
                r.revision++;
                r.expiredNativeEdit = {token, revision:r.revision};
                await storeSet(registry);
            } else if (m.renew === !0 && m.editToken === token) {
                lease.until = now + 5e3;
                await storeSet(registry);
            }
            return {
                ok: !0,
                state: r.state,
                revision: r.revision
            };
        }),
        "cgpt-bg-edit-release": async (m, sender) => serial(async registry => {
            const r = registry.routes?.[m.route];
            if (!senderMayAccess(sender, m.route) || !r || typeof m.editToken !== "string" || !m.editToken.startsWith("user-edit:") || typeof m.paused !== "boolean") return {
                ok: !1,
                error: "invalid-edit-release"
            };
            if (!hasNativeEditPause(r.state)) {
                const expired=r.expiredNativeEdit;
                if (r.state.reason==="user-edit-timeout" && expired?.token===m.editToken &&
                    expired.revision===r.revision && !r.handoffTicket && !r.state.pausedForHandoff &&
                    !claimsCount(r) && !r.state.items.some(pendingSend)) {
                    r.state.userPaused=m.paused;
                    r.state.reason="user-edit-restored";
                    delete r.expiredNativeEdit;
                    r.revision++;
                    await storeSet(registry);
                }
                return {ok:true,state:r.state,revision:r.revision};
            }
            if (r.state.reason !== m.editToken || r.handoffTicket || r.state.pausedForHandoff) return {
                ok: !1,
                error: "edit-conflict"
            };
            r.state.userPaused = m.paused;
            r.state.reason = "user-edit-restored";
            delete r.nativeEditLease;
            delete r.expiredNativeEdit;
            r.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                state: r.state,
                revision: r.revision
            };
        }),
        "cgpt-bg-edit-item": async (m, sender) => serial(async registry => {
            const r = registry.routes?.[m.route], i = safeItem(r?.state, m.itemId);
            if (!senderMayAccess(sender, m.route) || !r || !i || !hasNativeEditPause(r.state) || r.state.reason !== m.editToken || !m.editToken.startsWith("user-edit:" + i.id + ":") || r.handoffTicket || r.state.pausedForHandoff || i.attachmentTransferPending || getClaim(r, i.id) || pendingSend(i) || i.prompt !== m.expectedPrompt || i.repeatRemaining !== m.expectedRemaining) return {
                ok: !1,
                error: "edit-conflict"
            };
            const added = m.addedAttachments, removed = m.removedAttachmentIds;
            const old = i.attachments || [];
            if (removed !== void 0 && (!Array.isArray(removed) || new Set(removed).size !== removed.length || removed.some(id => !old.some(a => a.id === id)))) return {
                ok: !1,
                error: "invalid-images"
            };
            const removedSet = new Set(removed || []);
            let attachments = old.filter(a => !removedSet.has(a.id));
            if (added !== void 0) {
                if (!imageRefs({
                    attachments: added
                })) return {
                    ok: !1,
                    error: "invalid-images"
                };
                attachments = [ ...attachments, ...added ];
                if (!imageRefs({
                    attachments: attachments
                })) return {
                    ok: !1,
                    error: "invalid-images"
                };
                const used = new Set(Object.values(registry.routes || {}).flatMap(x => (x.state?.items || []).flatMap(item => (item.attachments || []).map(a => a.id))));
                if (added.some(a => used.has(a.id))) return {
                    ok: !1,
                    error: "invalid-images"
                };
                const rows = await imageRecords(added);
                if (!added.every(a => rows.some(row => row?.id === a.id && row.route === m.route && row.size === a.size && row.name === a.name && row.type === a.type))) return {
                    ok: !1,
                    error: "missing-images"
                };
            }
            if (typeof m.text !== "string" || m.text.length > 48e3 || !m.text.trim() && !attachments.length) return {
                ok: !1,
                error: "invalid-text"
            };
            let next = {
                ...i,
                prompt: m.text
            };
            attachments.length ? next.attachments = attachments : delete next.attachments;
            added && (next.attachmentTransferPending = !0);
            const state = {
                ...r.state,
                items: r.state.items.map(x => x.id === i.id ? next : x)
            };
            if (JSON.stringify(state).length > 25e4) return {
                ok: !1,
                error: "queue-full"
            };
            r.state = state;
            r.revision++;
            await storeSet(registry);
            if (removedSet.size) {
                const used = new Set(Object.values(registry.routes || {}).flatMap(x => (x.state?.items || []).flatMap(item => (item.attachments || []).map(a => a.id))));
                await imageTransaction("readwrite", store => old.forEach(a => {
                    removedSet.has(a.id) && !used.has(a.id) && store.delete(a.id);
                })).catch(() => {});
            }
            return {
                ok: !0,
                revision: r.revision,
                state: r.state
            };
        }),
        "cgpt-bg-edit-image-text": async (m, sender) => serial(async registry => {
            const r = registry.routes?.[m.route], i = safeItem(r?.state, m.itemId);
            if (!senderMayAccess(sender, m.route) || !r || !imageRefs(i) || i.attachmentTransferPending || r.revision !== m.revision || !hasNativeEditPause(r.state) || r.state.reason !== m.editToken || r.handoffTicket || r.state.pausedForHandoff || getClaim(r, i.id) || pendingSend(i)) return {
                ok: !1,
                error: "edit-conflict"
            };
            if (typeof m.text !== "string" || m.text.length > 48e3) return {
                ok: !1,
                error: "invalid-text"
            };
            const proposed = {
                ...r.state,
                items: r.state.items.map(x => x.id === i.id ? {
                    ...i,
                    prompt: m.text
                } : x)
            };
            if (JSON.stringify(proposed).length > 25e4) return {
                ok: !1,
                error: "queue-full"
            };
            r.state = proposed;
            r.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                revision: r.revision,
                state: r.state
            };
        }),
        "cgpt-bg-update": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const record = registry.routes?.[route];
            const incoming = snapshot(message.state, route);
            if (!record || !incoming) return {
                ok: !1,
                error: "missing-or-invalid"
            };
            if (!validRepeatUpdate(record, incoming.items)) return {
                ok: !1,
                error: "invalid-repeat-count"
            };
            if (record.handoffTicket) {
                const identity = q => JSON.stringify(q.items.map(i => [ i.id, i.prompt, i.repeatRemaining, i.repeatTotal, null ]));
                if (!incoming.pausedForHandoff || identity(incoming) !== identity(record.state)) return {
                    ok: !1,
                    error: "handoff-source-frozen"
                };
            }
            const proposed = message.revision === record.revision ? incoming : rebaseUnclaimedEdits(snapshot(message.baseState, route), incoming, record.state);
            if (!proposed) return {
                ok: !1,
                error: "revision-conflict",
                revision: record.revision
            };
            if (proposed.items.some(i => record.completedItemIds?.includes(i.id)) || !validRepeatUpdate(record, proposed.items) || !protectedItemsPreserved(record, proposed, sender.tab.id)) return {
                ok: !1,
                error: "locked"
            };
            record.state.items.some(i => !1);
            for (const old of record.state.items) ;
            const removedImages = record.state.items.filter(i => imageRefs(i) && !safeItem(proposed, i.id)).flatMap(i => i.attachments);
            proposed.userPaused || proposed.items.length;
            record.state = proposed;
            record.revision++;
            await storeSet(registry);
            removedImages.length && await imageTransaction("readwrite", store => removedImages.forEach(a => store.delete(a.id))).catch(() => {});
            return {
                ok: !0,
                revision: record.revision,
                state: record.state
            };
        }),
        "cgpt-bg-claim": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const record = registry.routes?.[route];
            const item = safeItem(record?.state, message.itemId);
            const claims = getClaims(record);
            if (record?.state?.pausedForHandoff) return {
                ok: !1,
                error: "handoff-source-frozen"
            };
            if (hasNativeEditPause(record?.state)) return {
                ok: !1,
                error: "edit-in-progress"
            };
            if (record?.state?.items?.some(i => i.attachmentTransferPending)) return {
                ok: !1,
                error: "image-transfer-pending"
            };
            const direct = message.directClick === !0;
            const directAttemptId = direct && typeof message.attemptId === "string" && /^click-[a-z0-9-]{8,90}$/.test(message.attemptId) ? message.attemptId : "";
            if (record?.state?.userPaused) return {
                ok: !1,
                error: "queue-paused"
            };
            if (record?.state?.items?.[0]?.id !== message.itemId && (!direct || message.manual !== !0)) return {
                ok: !1,
                error: "not-head"
            };
            if (!item) return {
                ok: !1,
                error: "missing-item"
            };
            if (!validRepeatItem(item)) return {
                ok: !1,
                error: "repeat-budget-needs-reconciliation"
            };
            if (claims[message.itemId] || pendingSend(item)) return {
                ok: !1,
                error: "already-claimed-or-missing"
            };
            if (direct && (message.expectedPrompt !== item.prompt || message.expectedRemaining !== item.repeatRemaining)) return {
                ok: !1,
                error: "queue-changed",
                revision: record.revision
            };
            if (item.attachments?.length && direct) return {
                ok: !1,
                error: "image-delivery-pending"
            };
            if (typeof message.expectedPrompt === "string" && message.expectedPrompt !== item.prompt) return {
                ok: !1,
                error: "queue-changed",
                revision: record.revision
            };
            if (Number.isInteger(message.expectedRemaining) && Number(message.expectedRemaining) !== Number(item.repeatRemaining)) return {
                ok: !1,
                error: "queue-changed",
                revision: record.revision
            };
            const baseline = message.baselineSignatures;
            if (!Array.isArray(baseline) || baseline.length > 1e3 || !baseline.every(sig => typeof sig === "string" && sig.length > 0 && sig.length <= 256)) return {
                ok: !1,
                error: "invalid-pre-send-evidence"
            };
            const token = String(sender.tab.id) + ":" + String(Date.now()) + ":" + Math.random().toString(36).slice(2);
            const claimedAt = Date.now();
            claims[message.itemId] = {
                itemId: message.itemId,
                tabId: sender.tab.id,
                token: token,
                claimedAt: claimedAt,
                manual: message.manual === !0 || Boolean(item.manualSendRequestedAt),
                ...direct ? {
                    directClick: !0,
                    directAttemptId: directAttemptId
                } : {}
            };
            item.sendPendingAt = claimedAt;
            item.sendPendingRoute = route;
            item.sendBaselineSignatures = [ ...new Set(baseline) ];
            await void 0;
            record.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                token: token,
                revision: record.revision
            };
        }),
        "cgpt-bg-complete": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const record = registry.routes?.[route];
            const claim = getClaim(record, message.itemId);
            if (!claim || claim.tabId !== sender.tab.id || claim.token !== message.token) return {
                ok: !1,
                error: "claim-mismatch"
            };
            const incoming = snapshot(message.state, route);
            if (!incoming) return {
                ok: !1,
                error: "invalid-snapshot"
            };
            const oldItem = safeItem(record.state, message.itemId);
            const next = safeItem(incoming, message.itemId);
            if (!oldItem || oldItem.manualReviewRequired || (next ? next.sendPendingAt || next.prompt !== oldItem.prompt || JSON.stringify(attachmentIdentity(next.attachments)) !== JSON.stringify(attachmentIdentity(oldItem.attachments)) || JSON.stringify(null) !== JSON.stringify(null) || Number(next.repeatRemaining) !== Number(oldItem.repeatRemaining) - 1 : Number(oldItem.repeatRemaining) !== 1)) return {
                ok: !1,
                error: "still-pending-or-not-decremented"
            };
            record.state.items[0], message.itemId;
            if (next) {
                const idx = record.state.items.findIndex(item => item.id === message.itemId);
                record.state.items[idx] = {
                    ...oldItem,
                    ...next,
                    repeatRemaining: Math.min(50, oldItem.repeatRemaining - 1),
                    repeatTotal: Math.min(50, oldItem.repeatTotal)
                };
                validRepeatItem(oldItem) || (record.state.repeatLimitMigrated = !0);
            } else {
                record.state.items = record.state.items.filter(item => item.id !== message.itemId);
                noteCompletedItem(record, message.itemId);
            }
            record.state.queued = record.state.items.length > 0;
            delete getClaims(record)[message.itemId];
            record.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                revision: record.revision,
                state: record.state
            };
        }),
        "cgpt-bg-recover-ack": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const record = registry.routes?.[route];
            const claim = getClaim(record, message.itemId);
            const item = safeItem(record?.state, message.itemId);
            const signature = message.signature;
            if (!claim || !item || item.manualReviewRequired || !item.sendPendingAt || item.sendPendingRoute !== route || typeof signature !== "string" || signature.length < 3 || signature.length > 256 || !Array.isArray(item.sendBaselineSignatures) || item.sendBaselineSignatures.includes(signature)) return {
                ok: !1,
                error: "unconfirmed-or-already-baseline"
            };
            const remaining = Math.max(0, Number(item.repeatRemaining || 1) - 1);
            record.state.items[0], message.itemId;
            if (remaining === 0) {
                record.state.items = record.state.items.filter(x => x.id !== message.itemId);
                noteCompletedItem(record, message.itemId);
                record.state.queued = record.state.items.length > 0;
            } else {
                item.repeatRemaining = Math.min(50, remaining);
                if (item.repeatTotal > 50) {
                    item.repeatTotal = 50;
                    record.state.repeatLimitMigrated = !0;
                }
                item.manualSendRequestedAt = 0;
                item.sendPendingAt = 0;
                item.sendPendingRoute = "";
                item.sendBaselineSignatures = [];
                Math.min(1440, Math.max(1 / 60, Number(0) || Number(0) || 30));
                item.lastReceiptAt = Date.now();
            }
            claim.token;
            delete getClaims(record)[message.itemId];
            record.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                revision: record.revision,
                state: record.state
            };
        }),
        "cgpt-bg-review-release": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const record = registry.routes?.[route];
            const item = safeItem(record?.state, message.itemId);
            if (!item) return {
                ok: !1,
                error: "item-not-pending"
            };
            const active = getClaim(record, message.itemId);
            if (active?.directClick && Date.now() - active.claimedAt < 15e3) return {
                ok: !1,
                error: "locked"
            };
            if (message.retryConfirmed === !0) {
                const pendingAt = Math.max(Number(item.sendPendingAt) || 0, Number(0) || 0);
                if (!pendingAt || pendingAt !== message.pendingAt || Date.now() - pendingAt < 15e3 || item.attachmentTransferPending || void 0 === item.id || void 0 === item.id || record.handoffTicket || record.state.pausedForHandoff || hasNativeEditPause(record.state)) return {
                    ok: !1,
                    error: "locked-or-changed"
                };
                delete getClaims(record)[item.id];
                delete item.manualReviewRequired;
                Object.assign(item, {
                    sendPendingAt: 0,
                    sendPendingRoute: "",
                    sendBaselineSignatures: [],
                    manualSendRequestedAt: 0
                });
                record.state.userPaused = !0;
                record.state.reason = "user-reviewed-retry";
                record.revision++;
                await storeSet(registry);
                return {
                    ok: !0,
                    revision: record.revision,
                    state: record.state
                };
            }
            if (message.discard === !0) {
                if (!pendingSend(item) && !active && !item.attachmentTransferPending) return {
                    ok: !1,
                    error: "item-not-pending"
                };
                if (record.handoffTicket || record.state.pausedForHandoff || hasNativeEditPause(record.state)) return {
                    ok: !1,
                    error: "locked"
                };
                if (void 0 === item.id || void 0 === item.id) {
                    Object.assign(null, {
                        status: "paused",
                        ready: !1,
                        pendingItemId: null,
                        lastReceipt: "uncertain"
                    });
                    delete null.pendingRevision;
                }
                noteCompletedItem(record, item.id);
                delete getClaims(record)[item.id];
                record.state.items = record.state.items.filter(x => x.id !== item.id);
                record.state.queued = record.state.items.length > 0;
                record.state.userPaused = !0;
                record.state.reason = "user-reviewed-discard";
                record.revision++;
                await storeSet(registry);
                const refs = item.attachments || [];
                if (refs.length) {
                    const used = new Set(Object.values(registry.routes || {}).flatMap(x => (x.state?.items || []).flatMap(i => (i.attachments || []).map(a => a.id))));
                    await imageTransaction("readwrite", store => refs.forEach(a => {
                        used.has(a.id) || store.delete(a.id);
                    })).catch(() => {});
                }
                return {
                    ok: !0,
                    revision: record.revision,
                    state: record.state
                };
            }
            return {
                ok: !1,
                error: "discard-required"
            };
        }),
        "cgpt-bg-release": async (message, sender) => serial(async registry => {
            const route = message.route;
            if (!senderMayAccess(sender, route)) return {
                ok: !1,
                error: "invalid-route"
            };
            const record = registry.routes?.[route];
            const claim = getClaim(record, message.itemId);
            const ownCancelledAttempt = claim?.directClick && claim.directAttemptId && !message.token && message.attemptId === claim.directAttemptId;
            if (!claim || claim.tabId !== sender.tab.id || claim.token !== message.token && !ownCancelledAttempt) return {
                ok: !1,
                error: "claim-mismatch"
            };
            const item = safeItem(record.state, message.itemId);
            if (item?.manualReviewRequired) return {ok:false,error:"manual-review-required"};
            if (item) {
                item.sendPendingAt = 0;
                item.sendPendingRoute = "";
                item.sendBaselineSignatures = [];
            }
            void 0 === claim.token && null.dispatched;
            delete getClaims(record)[message.itemId];
            record.revision++;
            await storeSet(registry);
            return {
                ok: !0,
                revision: record.revision
            };
        })
    };
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message?.type === "tr-v19-embedded-tab") {
            try {
                const tab = sender.tab, url = new URL(tab?.url || "");
                sender.id === chrome.runtime.id && sender.frameId > 0 && sender.url === chrome.runtime.getURL("popup.html") && Number.isInteger(tab?.id) && url.protocol === "https:" && [ "chatgpt.com", "chat.openai.com" ].includes(url.hostname) ? sendResponse({
                    ok: !0,
                    tab: {
                        id: tab.id,
                        url: tab.url
                    }
                }) : sendResponse({
                    ok: !1
                });
            } catch {
                sendResponse({
                    ok: !1
                });
            }
            return !1;
        }
        const handler = message && handlers[message.type];
        if (!handler) return !1;
        handler(message, sender).then(sendResponse, err => sendResponse({
            ok: !1,
            error: String(err?.message || err)
        }));
        return !0;
    });
})();

(() => {
    if (!chrome.alarms?.onAlarm || !chrome.tabs?.query || !chrome.storage?.local) return;
    const STORE = "cgptLongChatLoader.backgroundQueues.v1";
    const REPAIR = "cgptLongChatLoader.queuePageRepair.v1";
    const SWEEP = "cgptLongChatLoader.queueRecoverySweep.v2";
    const DUE = "cgptLongChatLoader.conversationQueueWake.v2";
    let arming = !1;
    const read = key => new Promise(resolve => {
        try {
            chrome.storage.local.get(key, data => resolve(data?.[key] || {}));
        } catch {
            resolve({});
        }
    });
    const write = (key, value) => new Promise(resolve => {
        try {
            chrome.storage.local.set({
                [key]: value
            }, () => resolve(!chrome.runtime.lastError));
        } catch {
            resolve(!1);
        }
    });
    function routeOf(tab) {
        try {
            const url = new URL(tab.url);
            const path = url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : url.pathname;
            const route = url.origin + path;
            const id = path.startsWith("/c/") ? path.slice(3) : "";
            return url.protocol === "https:" && (url.hostname === "chatgpt.com" || url.hostname === "chat.openai.com") && id && [ ...id ].every(char => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-".includes(char)) ? route : "";
        } catch {
            return "";
        }
    }
    function activeRecords(registry) {
        return Object.entries(registry.routes || {}).filter(([route, entry]) => route && entry?.state?.items?.length && !entry.state.pausedForHandoff && !entry.state.userPaused);
    }
    function shouldWake(entry, now) {
        const first = entry.state.items[0];
        return Boolean(first.manualSendRequestedAt || first.sendPendingAt || Object.keys(entry.claims || {}).length || !1);
    }
    async function arm() {
        if (arming) return;
        arming = !0;
        try {
            const registry = await read(STORE);
            const records = activeRecords(registry);
            if (!records.length) {
                await chrome.alarms.clear(SWEEP);
                await chrome.alarms.clear(DUE);
                return;
            }
            const existingSweep = chrome.alarms.get ? await chrome.alarms.get(SWEEP) : null;
            existingSweep && Number(existingSweep.periodInMinutes) === .5 || await chrome.alarms.create(SWEEP, {
                periodInMinutes: .5
            });
            await chrome.alarms.clear(DUE);
        } catch {} finally {
            arming = !1;
        }
    }
    function listTabs() {
        return new Promise(resolve => {
            try {
                chrome.tabs.query({
                    url: chrome.runtime.getManifest().host_permissions || []
                }, tabs => resolve(chrome.runtime.lastError ? [] : tabs || []));
            } catch {
                resolve([]);
            }
        });
    }
    function wake(tab, route) {
        if (tab.discarded || tab.status === "loading" || !chrome.tabs.sendMessage) return Promise.resolve({
            ok: !1
        });
        return new Promise(resolve => {
            let settled = !1;
            const finish = value => {
                if (settled) return;
                settled = !0;
                clearTimeout(timer);
                resolve(value);
            };
            const timer = setTimeout(() => finish({
                ok: !1,
                uncertain: !0
            }), 2500);
            try {
                chrome.tabs.sendMessage(tab.id, {
                    type: "cgpt-bg-wake",
                    route: route
                }, response => {
                    const ok = !chrome.runtime.lastError && response?.ok === !0 && response.route === route && response.ready !== !1;
                    finish({
                        ok: ok,
                        pendingUnconfirmed: ok && response.pendingUnconfirmed === !0,
                        safeReceiptRefresh: ok && response.safeReceiptRefresh === !0
                    });
                });
            } catch {
                finish({
                    ok: !1
                });
            }
        });
    }
    async function currentRepairTab(tab, route, allowActive = !1) {
        if (!chrome.tabs.get) return null;
        const fresh = await new Promise(resolve => {
            let done = !1;
            const finish = value => {
                if (done) return;
                done = !0;
                clearTimeout(timer);
                resolve(value);
            };
            const timer = setTimeout(() => finish(null), 2e3);
            try {
                chrome.tabs.get(tab.id, t => finish(chrome.runtime.lastError ? null : t));
            } catch {
                finish(null);
            }
        });
        return !fresh || routeOf(fresh) !== route || !allowActive && fresh.active ? null : fresh;
    }
    async function scan() {
        const registry = await read(STORE);
        await arm();
        const due = activeRecords(registry).filter(([, entry]) => shouldWake(entry, Date.now()));
        if (!due.length) return;
        const tabs = await listTabs();
        const repair = await read(REPAIR);
        let changed = !1;
        for (const [route, entry] of due) {
            const matches = tabs.filter(tab => routeOf(tab) === route).sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)));
            if (!matches.length) continue;
            const replies = await Promise.all(matches.map(tab => wake(tab, route)));
            const ok = replies.some(reply => reply.ok);
            if (ok) {
                const checkpoint = repair[route] || {};
                if (checkpoint.since) {
                    delete checkpoint.since;
                    changed = !0;
                }
                const pending = entry.state.items.find(row => row.sendPendingAt && Date.now() - Number(row.sendPendingAt) >= 45e3);
                const safeIndex = replies.findIndex(reply => reply.ok && reply.pendingUnconfirmed && reply.safeReceiptRefresh);
                if (pending && safeIndex >= 0 && (Number(checkpoint.receiptClaimAt) !== Number(pending.sendPendingAt) || checkpoint.receiptProofRevision !== "passive-bypass-v1818")) {
                    checkpoint.receiptClaimAt = Number(pending.sendPendingAt);
                    checkpoint.receiptProofRevision = "passive-bypass-v1818";
                    checkpoint.lastReloadAt = Date.now();
                    repair[route] = checkpoint;
                    const stored = await write(REPAIR, repair);
                    changed = !1;
                    const fresh = stored && await currentRepairTab(matches[safeIndex], route, !0);
                    if (fresh && chrome.tabs.reload) try {
                        chrome.tabs.reload(fresh.id, {
                            bypassCache: !0
                        }, () => {
                            chrome.runtime.lastError;
                        });
                    } catch {}
                } else changed && (repair[route] = checkpoint);
                continue;
            }
            const now = Date.now();
            const current = repair[route] || {
                since: now,
                lastReloadAt: 0
            };
            if (!repair[route]) {
                repair[route] = current;
                changed = !0;
            }
            if (now - current.since >= 2e4 && now - current.lastReloadAt >= 6e4) {
                current.lastReloadAt = now;
                current.since = now;
                changed = !0;
                const stored = await write(REPAIR, repair);
                if (!stored) continue;
                changed = !1;
                const tab = await currentRepairTab(matches.find(t => !t.active) || matches[0], route);
                if (tab && chrome.tabs.reload) try {
                    chrome.tabs.reload(tab.id, {
                        bypassCache: !0
                    }, () => {
                        chrome.runtime.lastError;
                    });
                } catch {}
            }
        }
        changed && await write(REPAIR, repair);
    }
    chrome.runtime?.onMessage && chrome.runtime.onMessage.addListener(message => {
        typeof message?.type === "string" && message.type.startsWith("cgpt-bg-") && setTimeout(() => void arm(), 150);
        return !1;
    });
    let scanFlight = null;
    let scanRequested = !1;
    function requestScan() {
        if (scanFlight) {
            scanRequested = !0;
            return;
        }
        scanFlight = (async () => {
            do {
                scanRequested = !1;
                await scan();
            } while (scanRequested);
        })().catch(() => {}).finally(() => {
            scanFlight = null;
            scanRequested && requestScan();
        });
    }
    chrome.alarms.onAlarm.addListener(event => {
        event.name === SWEEP && requestScan();
    });
    chrome.runtime?.onStartup && chrome.runtime.onStartup.addListener(() => {
        arm();
        requestScan();
    });
    chrome.runtime?.onInstalled && chrome.runtime.onInstalled.addListener(() => {
        arm();
        requestScan();
    });
    arm();
})();
