(() => {
    const CONTENT_BOOT_FLAG = "__CGPT_LONG_CHAT_LOADER_CONTENT_ACTIVE_V171__";
    const previousControllerVersion = window[CONTENT_BOOT_FLAG];
    if (previousControllerVersion === "1.9.1.6") {
        try {
            window.__trV19ConfigureComposerGuard?.();
            window.dispatchEvent(new CustomEvent("cgpt-lb-force-scan", {
                detail: "1.9.1.6"
            }));
        } catch {}
        return;
    }
    if (previousControllerVersion) try {
        window.dispatchEvent(new CustomEvent("cgpt-lb-controller-replaced", {
            detail: "1.9.1.6"
        }));
    } catch {}
    window[CONTENT_BOOT_FLAG] = "1.9.1.6";
    const controllerToken = "1.9.1.6:" + Math.random().toString(36).slice(2);
    let controllerRetired = !1, automationWatchdogStopped = !1;
    document.documentElement && document.documentElement.setAttribute("data-cgpt-lb-current-controller", controllerToken);
    function controllerIsOwner() {
        return !controllerRetired && window[CONTENT_BOOT_FLAG] === "1.9.1.6" && (!document.documentElement || document.documentElement.getAttribute("data-cgpt-lb-current-controller") === controllerToken);
    }
    const HIDDEN_CLASS = "cgpt-lb-hidden";
    const NEXT_PROMPT_TOAST_ID = "cgpt-lb-next-prompt-toast-v152";
    const NEXT_PROMPT_PANEL_ID = "cgpt-lb-next-prompt-panel-v152";
    const DEBUG_LOG_KEY = "cgptLongChatLoader.debugLog.v1";
    const NEXT_PROMPT_QUEUES_KEY = "cgptLongChatLoader.nextPromptQueues.v2";
    const BACKGROUND_ROUTE_RE = /^https:\/\/(?:chatgpt\.com|chat\.openai\.com)(?::\d{1,5})?\/c\/[a-zA-Z0-9_-]+$/;
    function planAConfiguredWaitMs(state = getActiveNextPromptQueueState()) {
        return clampPlanAWaitSeconds(state?.planAWaitSeconds) * 1e3;
    }
    function clampPlanAWaitSeconds(value) {
        const n = Number.parseInt(String(value), 10);
        return Number.isFinite(n) ? Math.max(3, Math.min(86400, n)) : 3;
    }
    const PLAN_A_REPLY_REVIEW_MS = 9e5;
    const PLAN_A_REPLY_BARRIER_PREFIX = "cgptLongChatLoader.planAReplyBarrier.v1.";
    const SAFETY_LOCK_MS = 18e5;
    const TURN_SELECTOR = [ '[data-testid^="conversation-turn-"]', '[data-testid*="conversation-turn"]', '[class*="group/conversation-turn"]', "[data-turn-id]", "[data-message-id]", "[data-chatgpt-search-unit-key]" ].join(", ");
    const ROLE_SELECTOR = [ "[data-message-author-role]", "[data-message-author]", "[data-author-role]" ].join(", ");
    const TURN_CLOSEST_SELECTOR = [ '[data-testid^="conversation-turn-"]', '[data-testid*="conversation-turn"]', '[class*="group/conversation-turn"]', "[data-turn-id]", "[data-chatgpt-search-unit-key]", "article", '[role="article"]' ].join(", ");
    const DEFAULT_SETTINGS = Object.freeze({
        languageMode: "en",
        enabled: !0,
        apiTrimEnabled: !0,
        safeNetworkMode: !0,
        visibleTurns: 2,
        loadMoreBatch: 2,
        prefetchBatches: 0,
        apiCacheEntries: 1,
        apiCacheMaxKb: 256,
        maintenanceEnabled: !0,
        maintenanceIntervalSec: 60,
        autoCollapseLoadedMessages: !0,
        cssContainmentEnabled: !0,
        nextPromptQueueEnabled: !0,
        queueDeliveryPolicy: "click-first",
        nextPromptQueueShortcut: "Tab",
        queueBusyEnter: !1,
        showStatus: !1,
        debug: false
    });
    let settings = {
        ...DEFAULT_SETTINGS
    };
    let extraVisibleMessages = 0;
    let apiTrimmedCurrentConversation = !1;
    let lastApiStats = null;
    let trimmedRouteKey = null;
    let lastUrl = location.href;
    let pendingChatSwitch = null;
    let lastDomMetrics = {
        total: 0,
        hidden: 0,
        visible: 0
    };
    let scanScheduled = !1;
    let scanTimer = 0;
    let scanGeneration = 0, scanIdle = 0;
    let lastScanAt = 0;
    let loadMoreButton = null;
    let statusBadge = null;
    let observer = null;
    let observerTarget = null;
    let composerObserver = null;
    let composerObserverTarget = null;
    let composerObserverScope = null;
    let navigationTimer = 0;
    let maintenanceTimer = 0;
    let maintenanceGeneration = 0, maintenanceIdle = 0, maintenanceTimeout = 0;
    let maintenanceScheduled = !1;
    let lastMaintenanceAt = 0;
    let pendingRelevantMutations = 0;
    let lastObservedTurnTotal = 0;
    let lastLoadMoreState = {
        visible: !1,
        mode: "none",
        hiddenCount: 0,
        reason: "init",
        placement: "none"
    };
    let lastLoadMoreAt = 0;
    let liveReplyState = {
        active: !1,
        reason: "init",
        lastSeenAt: 0,
        protectedCount: 0
    };
    let lastActiveSignalAt = 0;
    let lastActiveSignalValue = !1;
    let activeReplyWatchdogTimer = 0;
    let autoCollapseTimer = 0;
    let streamRecoverySince = 0;
    let debugLogWriteQueue = Promise.resolve();
    let lastQueueDiagnostic = {
        signature: "",
        at: 0
    };
    let mainWorldFallbackInjected = !1;
    let nextPromptToast = null;
    let nextPromptPanel = null;
    let nextPromptToggleButton = null;
    (function readNextPromptPanelCollapsed() {
        try {
            if (sessionStorage.getItem("cgptLongChatLoader.nextPromptPanelDismissed.v1") === "true") {
                sessionStorage.setItem("cgptLongChatLoader.nextPromptPanelCollapsed.v3", "true");
                sessionStorage.removeItem("cgptLongChatLoader.nextPromptPanelDismissed.v1");
                return !0;
            }
            const stored = sessionStorage.getItem("cgptLongChatLoader.nextPromptPanelCollapsed.v3");
            return stored !== null && stored === "true";
        } catch {
            return !1;
        }
    })();
    let nextPromptQueueTimer = 0;
    let queueUiDirty = !0, lastQueueUiMountAt = 0, lastQueuePollAt = 0, lastQueueWorkerRoute = "";
    let nextPromptDeadlineTimer = 0;
    let nextPromptDeadlineAt = 0;
    let nextPromptCountdownTimer = 0;
    let nextPromptQueueState = readNextPromptQueueState();
    let nextPromptLastSentAt = readQueuedSendTimestamp();
    let loopDraftText = "";
    let loopDraftCount = 1;
    let loopComposeOpen = !1;
    let loopComposeRoute = currentRouteKey();
    const loopComposeDrafts = new Map;
    function syncLoopComposeRoute() {
        const route = currentRouteKey();
        if (loopComposeRoute === route) return;
        loopComposeDrafts.set(loopComposeRoute, {
            text: loopDraftText,
            count: loopDraftCount,
            open: loopComposeOpen
        });
        const draft = loopComposeDrafts.get(route);
        loopDraftText = draft ? draft.text : "";
        loopDraftCount = draft ? draft.count : 1;
        loopComposeOpen = !!draft && draft.open;
        loopComposeRoute = route;
    }
    let lastQueuePanelRenderSignature = null;
    let lastNativeComposerActivityAt = 0;
    let isExtensionFillingComposer = !1;
    let replyGate = {
        route: "",
        idleSince: 0,
        assistantSnapshot: "",
        lastUserSignature: ""
    };
    let planAReplyBarrierMemory = null;
    let planAVisualIdleEvidence = null;
    let planAAutoSendReady = null;
    let lastNextPromptQueueStatus = "";
    let lastQueueWorkerScanAt = 0;
    let lastQueueWorkerReason = "";
    let CLICK_FIRST_QUEUE_MODE = !0;
    let nextPromptSendFlight = null;
    const transportAcceptedTokens = new Map;
    let nativeSendNonce = 0;
    window.addEventListener("cgpt-lb-conversation-send-accepted", event => {
        const token = String(event?.detail?.token || "");
        if (!/^qsend-[a-z0-9-]{8,90}$/.test(token)) return;
        if (nextPromptSendFlight?.transportToken !== token && document.documentElement?.getAttribute("data-cgpt-lb-native-send-token") !== token) return;
        const now = Date.now();
        transportAcceptedTokens.set(token, now);
        nextPromptSendFlight?.transportToken === token && (nextPromptSendFlight.transportAcceptedAt = now);
        for (const [key, at] of transportAcceptedTokens) now - at > 6e4 && nextPromptSendFlight?.transportToken !== key && transportAcceptedTokens.delete(key);
        while (transportAcceptedTokens.size > 16) {
            const key = [ ...transportAcceptedTokens.keys() ].find(k => k !== nextPromptSendFlight?.transportToken && k !== token);
            if (!key) break;
            transportAcceptedTokens.delete(key);
        }
        scheduleScan(!0);
    });
    function clearNativeSendToken(token) {
        document.documentElement?.getAttribute("data-cgpt-lb-native-send-token") === token && document.documentElement.removeAttribute("data-cgpt-lb-native-send-token");
        token && transportAcceptedTokens.delete(token);
    }
    let missingSendControl = null;
    let nextPromptInputReady = null;
    let queuedComposerOwnership = null;
    let nextPromptInputRetryTimer = 0;
    let nextPromptQueueWorkerRunning = !1;
    let nextPromptQueueRetryPending = !1;
    let crossTabRemovalSync = Promise.resolve();
    let crossTabRemovalSyncPending = !1;
    let crossTabRemovalSyncGeneration = 0;
    let lastVerifiedSharedQueueMarkers = {};
    let deliveryReceiptFailed = !1;
    let backgroundHydratedRoute = "";
    let backgroundHydrateFlight = null;
    let backgroundQueueSync = Promise.resolve();
    let backgroundQueueSyncFailed = !1;
    let backgroundQueueApplying = !1;
    const backgroundQueueRevisions = new Map;
    const backgroundQueueKnownStates = new Map;
    function rememberBackgroundQueueState(route, state, revision) {
        if (Number.isFinite(revision) && revision < (backgroundQueueRevisions.get(route) ?? -1)) return;
        backgroundQueueRevisions.delete(route);
        backgroundQueueKnownStates.delete(route);
        backgroundQueueRevisions.set(route, revision);
        state && backgroundQueueKnownStates.set(route, state);
        for (const key of backgroundQueueRevisions.keys()) {
            if (backgroundQueueRevisions.size <= 32) break;
            if (key === currentRouteKey() || key === backgroundClaim?.route || editSyncRevisions.has(key) || pendingQueueAdds.some(row => row.route === key)) continue;
            backgroundQueueRevisions.delete(key);
            backgroundQueueKnownStates.delete(key);
        }
    }
    const editSyncRevisions = new Map;
    let peerQueueRefresh = null, peerQueueRefreshFlight = null;
    function staleQueueReceipt(route, revision) {
        const known = backgroundQueueRevisions.get(route) ?? -1;
        const announced = peerQueueRefresh?.route === route ? peerQueueRefresh.revision : -1;
        return !Number.isFinite(revision) || revision < Math.max(known, announced);
    }
    function reconcileStaleQueueReceipt(route) {
        if (route !== currentRouteKey()) return;
        notePeerQueueRefresh(route, backgroundQueueRevisions.get(route) ?? 0);
        backgroundHydratedRoute = "";
        queueUiDirty = !0;
    }
    function notePeerQueueRefresh(route, revision) {
        if (route !== currentRouteKey() || !Number.isFinite(revision)) return;
        (peerQueueRefresh?.route !== route || revision > peerQueueRefresh.revision) && (peerQueueRefresh = {
            route: route,
            revision: revision
        });
    }
    function peerMirrorBusy(route) {
        return imageCaptureFlight || Boolean(imageReplay && !imageReplay.clicked) || backgroundHydrateFlight || backgroundClaim || backgroundClaimFlight || backgroundCompletingRoute || nextPromptSendFlight || providerReceiptFlight || backgroundRecoveryFlight || clickFirstDirectFlight || clickFirstCommitFlight || plainCaptureFlight || nativeEditAcquiring || inlineEdit || sendNowRequestFlight || pendingQueueAdds.some(x => x.route === route) || pendingNativeClicks.some(x => x.route === route) || pendingSendNow.some(x => x.route === route) || peerEditLocked() || legacyRouteProtected() || queuedComposerOwnership;
    }
    function reconcilePeerQueueMirror() {
        const route = currentRouteKey(), hint = peerQueueRefresh;
        if (!hint || hint.route !== route || !backgroundQueueEnabledFor(route)) return !1;
        if (peerQueueRefreshFlight) return !0;
        if (backgroundHydratedRoute !== route || backgroundQueueSyncFailed || peerMirrorBusy(route)) return !1;
        const epoch = captureRouteEpoch, barrier = backgroundQueueSync;
        const eligible = () => controllerIsOwner() && currentRouteKey() === route && epoch === captureRouteEpoch && backgroundHydratedRoute === route && !backgroundQueueSyncFailed && !peerMirrorBusy(route) && barrier === backgroundQueueSync;
        peerQueueRefreshFlight = (async () => {
            await barrier;
            if (!eligible()) return;
            const local = readNextPromptQueueState(), serialized = JSON.stringify(local);
            const response = await backgroundRequest({
                type: "cgpt-bg-hydrate",
                route: route,
                state: local
            });
            if (!eligible() || !response.ok || !response.state || response.revision < hint.revision || response.revision < (backgroundQueueRevisions.get(route) || 0) || response.revision < (peerQueueRefresh?.route === route ? peerQueueRefresh.revision : 0) || JSON.stringify(readNextPromptQueueState()) !== serialized) return;
            const queues = readNextPromptQueues();
            queues[route] = response.state;
            backgroundQueueApplying = !0;
            try {
                persistNextPromptQueues(queues);
            } finally {
                backgroundQueueApplying = !1;
            }
            rememberBackgroundQueueState(route, response.state, response.revision);
            nextPromptQueueState = readNextPromptQueueState();
            peerQueueRefresh?.route === route && peerQueueRefresh.revision <= response.revision && (peerQueueRefresh = null);
            renderNextPromptPanel();
        })().catch(() => {}).finally(() => {
            peerQueueRefreshFlight = null;
        });
        return !0;
    }
    function editPauseToken(state) {
        return state?.userPaused && String(state.reason || "").startsWith("user-edit:") ? state.reason : "";
    }
    function peerEditLocked() {
        const route = currentRouteKey();
        const token = editPauseToken(readNextPromptQueueState());
        return editSyncRevisions.has(route) || Boolean(token && editJournal()?.token !== token);
    }
    function listenForPeerEditChanges() {
        if (!hasChromeStorage() || !chrome.storage.onChanged) return;
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== "local" || !controllerIsOwner()) return;
            const change = changes?.["cgptLongChatLoader.backgroundQueues.v1"], route = currentRouteKey();
            const before = change?.oldValue?.routes?.[route], after = change?.newValue?.routes?.[route];
            if (!after || before?.revision === after.revision) return;
            if (JSON.stringify(before?.state) !== JSON.stringify(after.state)) {
                notePeerQueueRefresh(route, after.revision);
                queueUiDirty = !0;
                scheduleScan();
            }
            const oldToken = editPauseToken(before?.state), newToken = editPauseToken(after.state);
            if (!oldToken && !newToken) return;
            const own = editJournal()?.token;
            if (own && (own === oldToken || own === newToken)) return;
            if ((backgroundQueueRevisions.get(route) || 0) >= after.revision) return;
            editSyncRevisions.set(route, after.revision);
            backgroundHydratedRoute = "";
            renderNextPromptPanel();
            hydrateBackgroundQueue();
        });
    }
    const PENDING_QUEUE_ADDS_KEY = "cgptLongChatLoader.pendingQueueAdds.v1";
    let pendingQueueAdds = function readPendingQueueAdds() {
        try {
            const saved = JSON.parse(sessionStorage.getItem(PENDING_QUEUE_ADDS_KEY) || "[]");
            return Array.isArray(saved) ? saved.filter(row => row && typeof row.route === "string" && row.item && typeof row.item.id === "string").slice(-100) : [];
        } catch {
            return [];
        }
    }();
    const PENDING_SEND_NOW_KEY = "cgptLongChatLoader.pendingSendNow.v1";
    let pendingSendNow = function readPendingSendNow() {
        try {
            const rows = JSON.parse(sessionStorage.getItem(PENDING_SEND_NOW_KEY) || "[]");
            return Array.isArray(rows) ? rows.filter(row => row && typeof row.route === "string" && typeof row.itemId === "string" && typeof row.requestId === "string").slice(-100) : [];
        } catch {
            return [];
        }
    }();
    let sendNowRequestFlight = null;
    function savePendingSendNow() {
        try {
            pendingSendNow.length ? sessionStorage.setItem(PENDING_SEND_NOW_KEY, JSON.stringify(pendingSendNow)) : sessionStorage.removeItem(PENDING_SEND_NOW_KEY);
            return !0;
        } catch {
            return !1;
        }
    }
    function processPendingSendNow() {
        const route = currentRouteKey();
        if (!backgroundQueueEnabledFor(route) || sendNowRequestFlight) return;
        const request = pendingSendNow.find(row => row.route === route);
        if (!request) return;
        const action = backgroundQueueSync.then(async () => {
            if (!await flushPendingQueueAdds(route)) return;
            const result = await backgroundRequest({
                type: "cgpt-bg-request-send-now",
                route: route,
                itemId: request.itemId,
                requestId: request.requestId
            });
            if (!result.ok) {
                if (result.error === "edit-in-progress") {
                    pendingSendNow = pendingSendNow.filter(row => row.requestId !== request.requestId);
                    savePendingSendNow();
                    backgroundHydratedRoute === route && (backgroundHydratedRoute = "");
                    showNextPromptQueueStatus(uiText("Bearbeitung läuft · erneut prüfen", "Editing in progress · review queue"));
                } else if (result.error === "missing-item") {
                    pendingSendNow = pendingSendNow.filter(row => row.requestId !== request.requestId);
                    savePendingSendNow();
                    backgroundHydratedRoute === route && (backgroundHydratedRoute = "");
                } else if (result.error === "unconfirmed-send") if (Number(result.retryAfterMs) > 0) showNextPromptQueueStatus(uiText("Vorherigen Versandabschluss abwarten", "Waiting for previous native send to settle")); else {
                    pendingSendNow = pendingSendNow.filter(row => row.requestId !== request.requestId);
                    savePendingSendNow();
                    backgroundHydratedRoute = "";
                    showNextPromptQueueStatus(uiText("Unbestätigten Versand prüfen · kein automatischer Neuversand", "Review unconfirmed send · no automatic retry"));
                } else showNextPromptQueueStatus(uiText("Jetzt senden vorgemerkt · Verbindung wird erneut geprüft", "Send now queued · retrying connection"));
                return;
            }
            rememberBackgroundQueueState(route, result.state, result.revision);
            pendingSendNow = pendingSendNow.filter(row => row.requestId !== request.requestId);
            savePendingSendNow();
            if (currentRouteKey() !== route) return;
            const queues = readNextPromptQueues();
            queues[route] = result.state;
            backgroundQueueApplying = !0;
            try {
                persistNextPromptQueues(queues);
            } finally {
                backgroundQueueApplying = !1;
            }
            nextPromptQueueState = readNextPromptQueueState();
            backgroundHydratedRoute = route;
            backgroundQueueSyncFailed = !1;
            renderNextPromptPanel();
            processNextPromptQueue("manual-send-confirmed");
        });
        backgroundQueueSync = action.catch(() => {});
        sendNowRequestFlight = action.catch(() => {
            showNextPromptQueueStatus(uiText("Jetzt senden vorgemerkt · erneuter Versuch", "Send now queued · retrying"));
        }).finally(() => {
            sendNowRequestFlight = null;
        });
    }
    function savePendingQueueAdds() {
        try {
            pendingQueueAdds.length ? sessionStorage.setItem(PENDING_QUEUE_ADDS_KEY, JSON.stringify(pendingQueueAdds)) : sessionStorage.removeItem(PENDING_QUEUE_ADDS_KEY);
            return !0;
        } catch {
            return !1;
        }
    }
    async function flushPendingQueueAdds(route) {
        if (!backgroundQueueEnabledFor(route)) return !0;
        for (const row of [ ...pendingQueueAdds.filter(row => row.route === route) ]) {
            const fallback = readNextPromptQueueState();
            const response = await backgroundRequest({
                type: "cgpt-bg-enqueue",
                route: route,
                item: row.item,
                fallbackState: fallback.routeKey === route ? fallback : {
                    routeKey: route,
                    items: [ row.item ],
                    modeConfigured: !0
                }
            });
            if (!response.ok) {
                backgroundHydratedRoute === route && (backgroundHydratedRoute = "");
                showNextPromptQueueStatus(uiText("Queue lokal gespeichert · Synchronisierung wird wiederholt", "Queue saved locally · retrying synchronization"));
                return !1;
            }
            const local = currentRouteKey() === route ? readNextPromptQueueState() : null;
            const remote = normalizeNextPromptQueueState(response.state, route);
            const known = backgroundQueueKnownStates.get(route);
            const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
            const remotePrefix = local && remote.items.length <= local.items.length && remote.items.every((item, i) => same(item, local.items[i]));
            const compatibleSettings = known && [ "planAWaitSeconds", "userPaused", "reason" ].every(key => same(remote[key], local?.[key]) || same(remote[key], known[key]));
            remotePrefix && compatibleSettings ? rememberBackgroundQueueState(route, response.state, response.revision) : notePeerQueueRefresh(route, response.revision);
            pendingQueueAdds = pendingQueueAdds.filter(item => !(item.route === route && item.item.id === row.item.id));
            savePendingQueueAdds();
        }
        return !0;
    }
    let backgroundClaimFlight = null;
    let backgroundClaim = null;
    let backgroundCompletingRoute = "";
    let backgroundRecoveryFlight = null;
    Date.now().toString(36), Math.random().toString(36).slice(2);
    location.origin, location.pathname;
    function queueComposerScope(editor) {
        return editor?.closest?.("form");
    }
    function backgroundQueueEnabledFor(route = currentRouteKey()) {
        return !!BACKGROUND_ROUTE_RE.test(route) && typeof chrome !== "undefined" && Boolean(chrome.runtime && typeof chrome.runtime.sendMessage === "function");
    }
    function boundedLocalRead(promise, label, ms = 5e3) {
        return new Promise((resolve, reject) => {
            const timer = window.setTimeout(() => reject(new Error(label + "-timeout")), ms);
            Promise.resolve(promise).then(value => {
                window.clearTimeout(timer);
                resolve(value);
            }, error => {
                window.clearTimeout(timer);
                reject(error);
            });
        });
    }
    function backgroundRequest(message) {
        if (automationWatchdogStopped) return Promise.resolve({
            ok: !1,
            error: "automation-timeout"
        });
        return new Promise(resolve => {
            let settled = !1;
            const finish = response => {
                if (!settled) {
                    settled = !0;
                    resolve(response || {
                        ok: !1
                    });
                }
            };
            const timeout = window.setTimeout(() => finish({
                ok: !1,
                error: "background-timeout"
            }), 6e3);
            try {
                chrome.runtime.sendMessage(message, response => {
                    window.clearTimeout(timeout);
                    finish(automationWatchdogStopped ? {
                        ok: !1,
                        error: "automation-timeout"
                    } : chrome.runtime.lastError ? {
                        ok: !1,
                        error: chrome.runtime.lastError.message
                    } : response);
                });
            } catch (error) {
                window.clearTimeout(timeout);
                finish({
                    ok: !1,
                    error: String(error)
                });
            }
        });
    }
    function backgroundQueueSnapshot(route, state) {
        if (!backgroundQueueEnabledFor(route) || backgroundQueueApplying || CLICK_FIRST_QUEUE_MODE && pendingNativeClicks.some(row => row.route === route) || backgroundHydratedRoute !== route) return;
        const data = JSON.parse(JSON.stringify(normalizeNextPromptQueueState(state, route)));
        backgroundQueueSync = backgroundQueueSync.then(async () => {
            if (backgroundQueueSyncFailed) return;
            const baseState = backgroundQueueKnownStates.get(route);
            const response = await backgroundRequest({
                type: "cgpt-bg-update",
                route: route,
                state: data,
                baseState: baseState,
                revision: backgroundQueueRevisions.get(route)
            });
            if (response.ok) {
                rememberBackgroundQueueState(route, response.state || data, response.revision);
                if (response.state && currentRouteKey() === route && JSON.stringify(readNextPromptQueueState()) === JSON.stringify(data)) {
                    const queues = readNextPromptQueues();
                    queues[route] = response.state;
                    backgroundQueueApplying = !0;
                    try {
                        persistNextPromptQueues(queues);
                    } finally {
                        backgroundQueueApplying = !1;
                    }
                    nextPromptQueueState = readNextPromptQueueState();
                }
            } else if (response.error !== "locked" || backgroundClaim?.route !== route && backgroundCompletingRoute !== route) if (response.error === "revision-conflict" || response.error === "locked") backgroundHydratedRoute === route && (backgroundHydratedRoute = ""); else {
                backgroundQueueSyncFailed = !0;
                showNextPromptQueueStatus(uiText("Queue-Speicher nicht erreichbar · erneut synchronisieren", "Queue storage unavailable · resynchronizing"));
            }
        }).catch(() => {
            backgroundQueueSyncFailed = !0;
        });
    }
    function mergeIndependentQueuePreferences(base, local, remote) {
        if (!base?.items || !local?.items || !remote?.items) return remote;
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const next = JSON.parse(JSON.stringify(remote));
        for (const field of [ "modeConfigured" ]) !same(local[field], base[field]) && same(remote[field], base[field]) && (next[field] = local[field]);
        const previous = new Map(base.items.map(x => [ x.id, x ]));
        const current = new Map(next.items.map(x => [ x.id, x ]));
        for (const item of local.items) {
            const old = previous.get(item.id), target = current.get(item.id);
            if (!old || !target || target.sendPendingAt) continue;
            for (const field of [ "prompt", "repeatRemaining", "repeatTotal" ]) !same(item[field], old[field]) && same(target[field], old[field]) && (target[field] = item[field]);
        }
        return next;
    }
    async function hydrateBackgroundQueue() {
        const route = currentRouteKey();
        if (!backgroundQueueEnabledFor(route)) {
            backgroundHydratedRoute = route;
            return;
        }

        if (CLICK_FIRST_QUEUE_MODE && pendingNativeClicks.some(row => row.route === route)) {
            flushPendingNativeClicks();
            return;
        }
        if (backgroundHydrateFlight) return backgroundHydrateFlight;
        backgroundHydratedRoute = "";
        backgroundHydrateFlight = (async () => {
            await backgroundQueueSync;
            if (currentRouteKey() !== route) return;
            if (!await flushPendingQueueAdds(route) || currentRouteKey() !== route) return;
            const local = readNextPromptQueueState();
            let editBase = backgroundQueueKnownStates.get(route) || local;
            let response = await backgroundRequest({
                type: "cgpt-bg-hydrate",
                route: route,
                state: local
            });
            if (!response.ok) {
                backgroundQueueSyncFailed = !0;
                return;
            }
            response.impactWatch;
            for (let attempt = 0; attempt < 4; attempt++) {
                if (currentRouteKey() !== route) return;
                const newest = readNextPromptQueueState();
                if (JSON.stringify(newest) === JSON.stringify(editBase)) break;
                const rebased = await backgroundRequest({
                    type: "cgpt-bg-update",
                    route: route,
                    state: newest,
                    baseState: editBase,
                    revision: -1
                });
                if (!rebased.ok) {
                    if (![ "revision-conflict", "locked" ].includes(rebased.error)) {
                        backgroundQueueSyncFailed = !0;
                        return;
                    }
                    const baseIds = new Set((editBase.items || []).map(item => item.id));
                    for (const item of newest.items) {
                        if (baseIds.has(item.id)) continue;
                        const added = await backgroundRequest({
                            type: "cgpt-bg-enqueue",
                            route: route,
                            item: item,
                            fallbackState: newest
                        });
                        if (!added.ok) {
                            backgroundQueueSyncFailed = !0;
                            return;
                        }
                    }
                    let resolved = null;
                    for (let retry = 0; retry < 3; retry++) {
                        const remote = await backgroundRequest({
                            type: "cgpt-bg-hydrate",
                            route: route,
                            state: newest
                        });
                        if (!remote.ok) break;
                        const merged = mergeIndependentQueuePreferences(editBase, newest, remote.state);
                        if (JSON.stringify(merged) === JSON.stringify(remote.state)) {
                            resolved = remote;
                            break;
                        }
                        const updated = await backgroundRequest({
                            type: "cgpt-bg-update",
                            route: route,
                            state: merged,
                            baseState: remote.state,
                            revision: remote.revision
                        });
                        if (updated.ok) {
                            resolved = updated;
                            break;
                        }
                        if (![ "revision-conflict", "locked" ].includes(updated.error)) break;
                    }
                    response = resolved || await backgroundRequest({
                        type: "cgpt-bg-hydrate",
                        route: route,
                        state: newest
                    });
                    if (!response.ok) {
                        backgroundQueueSyncFailed = !0;
                        return;
                    }
                    editBase = newest;
                    break;
                }
                response = rebased;
                editBase = newest;
            }
            if (CLICK_FIRST_QUEUE_MODE && pendingNativeClicks.some(row => row.route === route) || JSON.stringify(readNextPromptQueueState()) !== JSON.stringify(editBase)) return;
            rememberBackgroundQueueState(route, response.state, response.revision);
            if (currentRouteKey() !== route) return;
            backgroundClaim = null;
            const queues = readNextPromptQueues();
            if (response.state && Array.isArray(response.state.items)) {
                queues[route] = response.state;
                for (const pending of pendingQueueAdds.filter(row => row.route === route)) queues[route].items.some(item => item.id === pending.item.id) || queues[route].items.push(pending.item);
            }
            backgroundQueueApplying = !0;
            try {
                persistNextPromptQueues(queues);
            } finally {
                backgroundQueueApplying = !1;
            }
            nextPromptQueueState = readNextPromptQueueState();
            backgroundHydratedRoute = route;
            peerQueueRefresh?.route === route && peerQueueRefresh.revision <= response.revision && (peerQueueRefresh = null);
            response.revision >= (editSyncRevisions.get(route) || 0) ? editSyncRevisions.delete(route) : backgroundHydratedRoute = "";
            backgroundQueueSyncFailed = !1;
            renderNextPromptPanel();
        })().finally(() => {
            backgroundHydrateFlight = null;
        });
        return backgroundHydrateFlight;
    }
    function preSendBaselineSignatures(itemId) {
        const state = getActiveNextPromptQueueState();
        const item = state.items.find(entry => entry.id === itemId);
        if (imageItem(item)) {
            const ids = [ ...new Set(queryMessageTurns().filter(isLikelyUserTurn).map(durableUserTurnSignature).filter(Boolean)) ];
            return ids.length <= 1e3 ? ids : null;
        }
        const prompt = compactQueueText(item?.prompt);
        if (!prompt) return [];
        const signatures = [ ...new Set(queryMessageTurns().filter(isLikelyUserTurn).filter(turn => {
            const text = compactQueueText(turn.textContent);
            return text === prompt || text.includes(prompt);
        }).map(durableUserTurnSignature).filter(Boolean)) ];
        return signatures.length <= 1e3 ? signatures : null;
    }
    function backgroundClaimReady(itemId) {
        const route = currentRouteKey();
        if (!backgroundQueueEnabledFor(route)) return !0;
        if (backgroundQueueSyncFailed || backgroundHydratedRoute !== route || pendingQueueAdds.some(row => row.route === route)) return !1;
        if (backgroundClaim?.route === route && backgroundClaim.itemId === itemId) return !0;
        if (backgroundClaim || backgroundClaimFlight) return !1;
        backgroundClaimFlight = (async () => {
            await backgroundQueueSync;
            if (backgroundQueueSyncFailed || currentRouteKey() !== route) return;
            const baselineSignatures = preSendBaselineSignatures(itemId);
            if (!baselineSignatures) {
                showNextPromptQueueStatus(uiText("Zu viele ältere gleiche Nachrichten · Prüfung erforderlich", "Too many historical matching turns · review required"));
                return;
            }
            const expected = getActiveNextPromptQueueState().items.find(x => x.id === itemId);
            if (!expected) return;
            const response = await backgroundRequest({
                type: "cgpt-bg-claim",
                route: route,
                itemId: itemId,
                expectedPrompt: expected.prompt,
                expectedRemaining: expected.repeatRemaining,
                baselineSignatures: baselineSignatures,
                revision: backgroundQueueRevisions.get(route)
            });
            if (response.ok && currentRouteKey() === route && getActiveNextPromptQueueState().items.some(item => item.id === itemId)) {
                backgroundClaim = {
                    route: route,
                    itemId: itemId,
                    token: response.token,
                    claimedAt: Date.now(),
                    dispatched: !1
                };
                backgroundQueueRevisions.set(route, response.revision);
            } else if (response.ok) await backgroundRequest({
                type: "cgpt-bg-release",
                route: route,
                itemId: itemId,
                token: response.token
            }); else if ([ "revision-conflict", "queue-changed", "not-head", "missing-item", "edit-in-progress" ].includes(response.error)) backgroundHydratedRoute = ""; else if (response.error === "already-claimed-or-missing") {
                backgroundHydratedRoute = "";
                showNextPromptQueueStatus(uiText("Versandstatus abgleichen · prüfe vorherige Nachricht", "Reconciling send status · checking prior message"));
            } else backgroundHydratedRoute = "";
        })().finally(() => {
            backgroundClaimFlight = null;
        });
        return !1;
    }
    function backgroundFinishClaim(itemId, confirmed) {
        const claim = backgroundClaim;
        if (!claim || claim.itemId !== itemId) return;
        backgroundClaim = null;
        backgroundCompletingRoute = claim.route;
        const state = readNextPromptQueueState();
        backgroundQueueSync = backgroundQueueSync.then(async () => {
            const response = await backgroundRequest({
                type: confirmed ? "cgpt-bg-complete" : "cgpt-bg-release",
                route: claim.route,
                token: claim.token,
                itemId: itemId,
                state: state
            });
            if (response.ok) {
                if (staleQueueReceipt(claim.route, response.revision)) reconcileStaleQueueReceipt(claim.route); else {
                    rememberBackgroundQueueState(claim.route, response.state, response.revision);
                    response.state && notePeerQueueRefresh(claim.route, response.revision);
                }
                backgroundQueueSyncFailed = !1;
            } else backgroundQueueSyncFailed = !0;
        }).catch(() => {
            backgroundQueueSyncFailed = !0;
        }).finally(() => {
            backgroundCompletingRoute === claim.route && (backgroundCompletingRoute = "");
        });
    }
    (async function boot() {
        settings = await loadSettings();
        CLICK_FIRST_QUEUE_MODE = settings.queueDeliveryPolicy !== "verified";
        hydrateTrimStateFromStorage();
        writeSettingsBridge();
        ensureMainWorldPatchFallback();
        listenForSettingsChanges();
        listenForPopupMetrics();
        listenForTrimStats();
        listenForDebugLogEvents();
        listenForComposerActivity();
        listenForCrossTabQueueRemovals();
        listenForPeerEditChanges();
        typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined" && await scheduleCrossTabQueueRemovalSync();
        await hydrateBackgroundQueue();
        startNextPromptQueueLoop();
        startNavigationWatcher();
        startMaintenanceLoop();
        window.addEventListener("cgpt-lb-force-scan", () => scheduleScan(!0));
        document.readyState === "loading" && document.addEventListener("DOMContentLoaded", () => {
            ensureObserverTarget();
            scheduleScan(!0);
        }, {
            once: !0
        });
        ensureObserverTarget();
        scheduleScan(!0);
        document.addEventListener("visibilitychange", () => {
            resumeNextPromptQueueLoop();
            if (!document.hidden) {
                typeof crypto !== "undefined" && crypto.subtle && scheduleCrossTabQueueRemovalSync();
                scheduleMaintenance("visibility");
            }
        }, {
            passive: !0
        });
        window.addEventListener("pageshow", event => {
            if (event.persisted) {
                typeof crypto !== "undefined" && crypto.subtle && scheduleCrossTabQueueRemovalSync();
                resumeNextPromptQueueLoop();
            }
        }, {
            passive: !0
        });
        window.addEventListener("focus", () => {
            typeof crypto !== "undefined" && crypto.subtle && scheduleCrossTabQueueRemovalSync();
            scheduleScan();
            scheduleMaintenance("focus");
        }, {
            passive: !0
        });
    })();
    function loadSettings() {
        return new Promise(resolve => {
            if (!hasChromeStorage()) {
                resolve({
                    ...DEFAULT_SETTINGS
                });
                return;
            }
            let settled = !1;
            let timeout = 0;
            const finish = value => {
                if (settled) return;
                settled = !0;
                timeout && window.clearTimeout(timeout);
                resolve(normalizeSettings(value || {}));
            };
            try {
                chrome.storage.local.get(null, value => {
                    chrome.runtime && chrome.runtime.lastError ? finish(DEFAULT_SETTINGS) : finish(value || {});
                });
            } catch {
                finish(DEFAULT_SETTINGS);
            }
            settled || (timeout = window.setTimeout(() => finish(DEFAULT_SETTINGS), 1500));
        });
    }
    function hasChromeStorage() {
        return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
    }
    function normalizeSettings(value) {
        const merged = {
            ...DEFAULT_SETTINGS,
            ...value && typeof value === "object" ? value : {}
        };
        const cacheValue = Object.prototype.hasOwnProperty.call(merged, "apiCacheEntries") ? merged.apiCacheEntries : merged.responseCacheMax;
        return {
            languageMode: String(merged.languageMode || "").toLowerCase() === "de" ? "de" : "en",
            enabled: Boolean(merged.enabled),
            apiTrimEnabled: Boolean(merged.apiTrimEnabled),
            safeNetworkMode: merged.safeNetworkMode !== !1,
            visibleTurns: clampInt(merged.visibleTurns, 1, 20, DEFAULT_SETTINGS.visibleTurns),
            loadMoreBatch: clampInt(merged.loadMoreBatch, 1, 20, DEFAULT_SETTINGS.loadMoreBatch),
            prefetchBatches: clampInt(merged.prefetchBatches, 0, 30, DEFAULT_SETTINGS.prefetchBatches),
            apiCacheEntries: clampInt(cacheValue, 1, 2, DEFAULT_SETTINGS.apiCacheEntries),
            apiCacheMaxKb: clampInt(merged.apiCacheMaxKb, 128, 4096, DEFAULT_SETTINGS.apiCacheMaxKb),
            maintenanceEnabled: Boolean(merged.maintenanceEnabled),
            maintenanceIntervalSec: clampInt(merged.maintenanceIntervalSec, 10, 300, DEFAULT_SETTINGS.maintenanceIntervalSec),
            autoCollapseLoadedMessages: merged.autoCollapseLoadedMessages !== !1,
            cssContainmentEnabled: Boolean(merged.cssContainmentEnabled ?? merged.contentVisibilityEnabled),
            nextPromptQueueEnabled: merged.nextPromptQueueEnabled !== !1,
            queueDeliveryPolicy: merged.queueDeliveryPolicy === "verified" ? "verified" : "click-first",
            nextPromptQueueShortcut: normalizeShortcut(merged.nextPromptQueueShortcut, DEFAULT_SETTINGS.nextPromptQueueShortcut),
            queueBusyEnter: merged.queueBusyEnter === !0,
            showStatus: Boolean(merged.showStatus),
            debug: Boolean(merged.debug)
        };
    }
    function clampInt(value, min, max, fallback) {
        const n = Number.parseInt(String(value), 10);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }
    function writeSettingsBridge() {
        const raw = JSON.stringify(settings);
        try {
            localStorage.setItem("cgptLongChatLoader.settings", raw);
        } catch {}
        document.documentElement && document.documentElement.setAttribute("data-cgpt-lb-settings", raw);
        try {
            window.dispatchEvent(new CustomEvent("cgpt-lb-settings", {
                detail: raw
            }));
        } catch {}
    }
    function ensureMainWorldPatchFallback() {
        const tryInject = () => {
            const root = document.documentElement;
            const detected = root && root.getAttribute("data-cgpt-lb-main-version");
            if (detected || mainWorldFallbackInjected || !settings.enabled || !settings.apiTrimEnabled) return;
            const runtime = typeof chrome !== "undefined" && chrome.runtime;
            if (!runtime || !runtime.getURL) return;
            try {
                const script = document.createElement("script");
                script.src = runtime.getURL("mainWorld.js");
                script.async = !1;
                script.dataset.cgptLbFallbackMainWorld = "1.9.1.6";
                const target = document.documentElement || document.head || document.body;
                if (!target) return;
                target.appendChild(script);
                script.remove();
                mainWorldFallbackInjected = !0;
                debugLog("content", "mainWorld fallback script injected");
            } catch (error) {
                debugLog("content", "mainWorld fallback injection failed", String(error && error.message ? error.message : error));
            }
        };
        setTimeout(tryInject, 80);
        setTimeout(tryInject, 800);
        setTimeout(tryInject, 2500);
    }
    function listenForSettingsChanges() {
        if (!hasChromeStorage() || !chrome.storage.onChanged) return;
        chrome.storage.onChanged.addListener((changes, areaName) => {
            if (areaName !== "local") return;
            const next = {
                ...settings
            };
            let changed = !1;
            for (const key of Object.keys(DEFAULT_SETTINGS)) if (Object.prototype.hasOwnProperty.call(changes, key)) {
                next[key] = changes[key].newValue;
                changed = !0;
            }
            if (Object.prototype.hasOwnProperty.call(changes, "responseCacheMax")) {
                next.apiCacheEntries = changes.responseCacheMax.newValue;
                changed = !0;
            }
            if (!changed) return;
            settings = normalizeSettings(next);
            settings.apiTrimEnabled ? hydrateTrimStateFromStorage() : clearTrimMarkerForCurrentRoute();
            writeSettingsBridge();
            ensureObserverTarget();
            restartMaintenanceLoop();
            if (Object.prototype.hasOwnProperty.call(changes, "nextPromptQueueEnabled")) {
                queueUiDirty = !0;
                renderNextPromptPanel();
            }
            scanAndApply();
        });
    }
    function listenForPopupMetrics() {
        if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.onMessage) return;
        chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
            if (!message || typeof message.type !== "string") return !1;
            if (message.type === "tr-v19-timing-get" || message.type === "tr-v19-timing-set") {
                const route = currentRouteKey(), editor = findComposer();
                if (!controllerIsOwner() || !editor || !v19UiRoute(route)) {
                    sendResponse({
                        ok: !1,
                        error: "unsupported-chat"
                    });
                    return !1;
                }
                let state = getActiveNextPromptQueueState();
                if (message.type === "tr-v19-timing-set") {
                    const seconds = message.seconds;
                    if (message.route !== route || message.mode !== "reply" || !Number.isInteger(seconds) || seconds < 3 || seconds > 86400 || editJournal()?.route === route || peerEditLocked() || state.pausedForHandoff || state.items.some(inlineBlocked)) {
                        sendResponse({
                            ok: !1,
                            error: "route, duration or queue state changed"
                        });
                        return !1;
                    }
                    setPlanAWaitSeconds(seconds);
                    state = readNextPromptQueueState();
                }
                sendResponse({
                    ok: !0,
                    route: route,
                    mode: "reply",
                    seconds: state.planAWaitSeconds,
                    items: state.items.length
                });
                return !1;
            }
            if (message.type === "cgpt-bg-ui-ping") {
                sendResponse({
                    ok: controllerIsOwner(),
                    version: "1.9.1.6",
                    composerGuard: window.__turnrelayQueueGuardV1?.configured?.() ? window.__turnrelayQueueGuardV1.version : 0
                });
                return !1;
            }
            if (message.type === "cgpt-bg-wake") {
                if (message.route !== currentRouteKey()) {
                    sendResponse({
                        ok: !1,
                        error: "route-mismatch"
                    });
                    return !1;
                }
                backgroundHydratedRoute !== currentRouteKey() ? hydrateBackgroundQueue().then(() => processNextPromptQueue("background-alarm")) : processNextPromptQueue("background-alarm");
                const currentQueue = getActiveNextPromptQueueState();
                const pending = currentQueue.items.filter(row => row.sendPendingAt);
                const editor = findComposer();
                const draft = editor ? compactQueueText(readComposerText(editor)) : "";
                const onlyQueuedDraft = !draft || pending.some(row => compactQueueText(row.prompt) === draft);
                sendResponse({
                    ok: !0,
                    route: currentRouteKey(),
                    hidden: Boolean(document.hidden),
                    ready: isLikelyChatSurface() && isDestinationConversationReady() && Boolean(editor),
                    pendingUnconfirmed: pending.length > 0,
                    safeReceiptRefresh: pending.length > 0 && !nextPromptSendFlight && !isReplyActiveInDom() && onlyQueuedDraft && Date.now() - lastNativeComposerActivityAt > 3e4
                });
                return !1;
            }
            if (message.type === "cgpt-lb-get-metrics") {
                try {
                    scanAndApply();
                    sendResponse(collectMetricsForPopup());
                } catch (error) {
                    sendResponse({
                        ok: !1,
                        error: String(error && error.message ? error.message : error)
                    });
                }
                return !0;
            }
            return !1;
        });
    }
    function listenForTrimStats() {
        window.addEventListener("cgpt-lb-trim-stats", event => {
            const raw = event && typeof event.detail === "string" ? event.detail : "";
            const parsed = parseStats(raw);
            if (!statsApplyToThisPage(parsed)) return;
            lastApiStats = parsed;
            apiTrimmedCurrentConversation = Boolean(parsed && parsed.trimmed);
            scheduleScan();
        });
    }
    function listenForDebugLogEvents() {
        window.addEventListener("cgpt-lb-debug-log", event => {
            if (!settings.debug) return;
            const detail = event && event.detail && typeof event.detail === "object" ? event.detail : {};
            const source = typeof detail.source === "string" && detail.source ? detail.source : "mainWorld";
            const args = Array.isArray(detail.args) ? detail.args : [ detail.message || detail ];
            persistDebugLog(source, args);
        });
    }
    const INLINE_QUEUE_ID = "tr-inline-composer-queue";
    let inlineRoot = null, inlineRoute = "", inlineSignature = "", inlineOpen = null, inlineDrag = null;
    function revealScheduledCapture(route, itemId) {
        if (route !== currentRouteKey()) return;
        inlineOpen = !0;
        mountInlineQueue();
        const row = [ ...inlineRoot?.querySelectorAll(".tr-v19-row") || [] ].find(n => n.dataset.queueId === itemId);
        row && row.classList.add("tr-v19-just-queued");
        inlineNotice(uiText("Nachricht eingereiht", "Message queued"));
    }
    function inlineNotice(message) {
        const el = inlineRoot?.querySelector(".tr-inline-notice");
        if (el) {
            el.textContent = message;
            el.hidden = !message;
        } else showNextPromptQueueStatus(message);
    }
    function askQueueConfirmation(anchor, message, action, mount) {
        const route = currentRouteKey();
        globalThis.__trInlineConfirmV1?.request(anchor, message, uiText("Entfernen", "Remove"), uiText("Abbrechen", "Cancel"), () => {
            controllerIsOwner() && route === currentRouteKey() && action();
        }, mount);
    }
    const inlineReceiptPending = i => Boolean(i.sendPendingAt || backgroundClaim?.itemId === i.id);
    function inlineDispatchBlocked(item) {
        return Boolean(item.attachmentTransferPending || imageReplay?.itemId === item.id || item.sendPendingAt || backgroundClaim?.itemId === item.id || nextPromptSendFlight?.itemId === item.id || clickFirstDirectFlight?.itemId === item.id);
    }
    function inlineBlocked(item) {
        return inlineDispatchBlocked(item);
    }
    function inlineReviewBusy(id, pendingAt = 0) {
        const receiptWindow = Number(pendingAt) > 0 && Date.now() - Number(pendingAt) < 15e3;
        return receiptWindow || nextPromptSendFlight?.itemId === id || clickFirstDirectFlight?.itemId === id || imageReplay?.itemId === id || Boolean(reviewResolutionFlight?.id === id && reviewResolutionFlight.route === currentRouteKey());
    }
    let reviewResolutionFlight = null;
    function inlineItemSafe(item, index, ownAcquisition = !1) {
        const state = readNextPromptQueueState(), now = state.items[index];
        if (nativeEditAcquiring && !ownAcquisition || peerEditLocked() || !controllerIsOwner() || item.routeKey !== currentRouteKey() || inlineRoute !== currentRouteKey() || !now || now.id !== item.id || now.prompt !== item.prompt || now.repeatRemaining !== item.repeatRemaining || inlineBlocked(now) || state.pausedForHandoff) {
            inlineNotice(uiText("Queue geändert · erneut prüfen", "Queue changed · review again"));
            return !1;
        }
        return !0;
    }
    function nativeQueueIcon(name) {
        const paths = {
            grip: [ [ "circle", {
                cx: 9,
                cy: 5,
                r: 1
            } ], [ "circle", {
                cx: 9,
                cy: 12,
                r: 1
            } ], [ "circle", {
                cx: 9,
                cy: 19,
                r: 1
            } ], [ "circle", {
                cx: 15,
                cy: 5,
                r: 1
            } ], [ "circle", {
                cx: 15,
                cy: 12,
                r: 1
            } ], [ "circle", {
                cx: 15,
                cy: 19,
                r: 1
            } ] ],
            steer: [ [ "path", {
                d: "m15 14 5-5-5-5"
            } ], [ "path", {
                d: "M4 20v-7a4 4 0 0 1 4-4h12"
            } ] ],
            trash: [ [ "path", {
                d: "M3 6h18M19 6v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6m3 0V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M10 11v6m4-6v6"
            } ] ],
            more: [ [ "circle", {
                cx: 5,
                cy: 12,
                r: 1
            } ], [ "circle", {
                cx: 12,
                cy: 12,
                r: 1
            } ], [ "circle", {
                cx: 19,
                cy: 12,
                r: 1
            } ] ]
        };
        Object.assign(paths, {
            repeat: [ [ "path", {
                d: "m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"
            } ] ],
            edit: [ [ "path", {
                d: "m13 6 5 5M4 20l4-1L20 7a2 2 0 0 0-4-4L4 15z"
            } ] ],
            copy: [ [ "rect", {
                x: 8,
                y: 8,
                width: 12,
                height: 12,
                rx: 2
            } ], [ "path", {
                d: "M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"
            } ] ],
            up: [ [ "path", {
                d: "M12 19V5m-6 6 6-6 6 6"
            } ] ],
            down: [ [ "path", {
                d: "M12 5v14m-6-6 6 6 6-6"
            } ] ],
            play: [ [ "path", {
                d: "m8 5 12 7-12 7z"
            } ] ],
            pause: [ [ "path", {
                d: "M9 5v14M15 5v14"
            } ] ]
        });
        Object.assign(paths, {
            stop: [ [ "rect", {
                x: 7,
                y: 7,
                width: 10,
                height: 10,
                rx: 1.5
            } ] ],
            chevronUp: [ [ "path", {
                d: "m5 15 7-7 7 7"
            } ] ],
            chevronDown: [ [ "path", {
                d: "m5 9 7 7 7-7"
            } ] ]
        });
        Object.assign(paths, {
            queue: [ [ "path", {
                d: "M3 5h14M3 10h14M3 15h9m4-2 4 4 4-4m-4-5v9"
            } ] ],
            pauseCircle: [ [ "circle", {
                cx: 12,
                cy: 12,
                r: 10
            } ], [ "path", {
                d: "M10 8v8m4-8v8"
            } ] ],
            playCircle: [ [ "circle", {
                cx: 12,
                cy: 12,
                r: 10
            } ], [ "path", {
                d: "m10 8 6 4-6 4z"
            } ] ]
        });
        const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
        for (const [k, v] of Object.entries({
            width: "16",
            height: "16",
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            "stroke-width": "1.8",
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
            "aria-hidden": "true"
        })) svg.setAttribute(k, v);
        for (const [tag, attrs] of paths[name]) {
            const node = document.createElementNS(ns, tag);
            for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
            svg.append(node);
        }
        return svg;
    }
    function inlineButton(label, caption, action, disabled = !1, cls = "") {
        const b = document.createElement("button");
        b.type = "button";
        b.className = cls;
        b.title = label;
        b.setAttribute("aria-label", label);
        b.textContent = caption;
        b.disabled = disabled;
        const icon = {
            "tr-v19-grip": "grip",
            "tr-v19-edit": "edit",
            "tr-v19-remove": "trash",
            "tr-v19-up": "chevronUp",
            "tr-v19-down": "chevronDown"
        }[cls];
        icon && b.replaceChildren(nativeQueueIcon(icon));
        const descriptions = {
            "tr-v19-grip": [ "Ziehen, um die Ausführungsreihenfolge zu ändern.", "Drag to change the execution order." ],
            "tr-v19-preview": [ "Geplanten Prompt ansehen oder bearbeiten.", "View or edit this scheduled prompt." ],
            "tr-v19-edit": [ "Diesen Prompt bearbeiten, ohne ihn zu senden.", "Edit this prompt without sending it." ],
            "tr-v19-remove": [ "Diesen Prompt und verbleibende Wiederholungen entfernen.", "Remove this prompt and its remaining repeats." ],
            "tr-v19-clear": [ "Alle ausstehenden Prompts entfernen. Chat bleibt erhalten.", "Remove all pending prompts. Keep your chat." ],
            "tr-v19-edit-cancel": [ "Änderungen verwerfen und ursprünglichen Entwurf wiederherstellen.", "Discard your changes and restore the original draft." ],
            "tr-v19-save": [ "Änderungen speichern, ohne den Prompt zu senden.", "Save your changes without sending the prompt." ]
        }[cls];
        descriptions && queueFeatureHelp(b, ...descriptions);
        b.addEventListener("click", e => {
            e.stopPropagation();
            if (!b.isConnected || b.disabled || !controllerIsOwner()) return;
            action(e);
        });
        return b;
    }
    function inlineSetPause(paused, reason) {
        const state = readNextPromptQueueState();
        state.userPaused = paused;
        state.modeConfigured = !0;
        state.reason = reason;
        nextPromptQueueState = state;
        writeNextPromptQueueState(state);
        return readNextPromptQueueState().userPaused === paused;
    }
    const INLINE_EDIT_KEY = "cgptLongChatLoader.v19NativeEdit.v1";
    let inlineEdit = null;
    function editJournal() {
        try {
            return JSON.parse(sessionStorage.getItem(INLINE_EDIT_KEY) || "null");
        } catch {
            return null;
        }
    }
    function saveEditJournal(j) {
        try {
            j ? sessionStorage.setItem(INLINE_EDIT_KEY, JSON.stringify(j)) : sessionStorage.removeItem(INLINE_EDIT_KEY);
            return j ? editJournal()?.token === j.token : !editJournal();
        } catch {
            return !1;
        }
    }
    function ownsNativeEdit(editor) {
        return Boolean(inlineEdit && inlineEdit.editor === editor && inlineEdit.route === currentRouteKey());
    }
    function nativeEditMode(editor) {
        return Boolean(editor && editor === findComposer() && ownsNativeEdit(editor));
    }
    async function verifyEditPause(j, expectedPrompt = j.item.prompt) {
        if (j.route !== currentRouteKey()) return !1;
        const local = readNextPromptQueueState(), item = local.items.find(i => i.id === j.item.id);
        if (!backgroundQueueEnabledFor(j.route)) return Boolean(local.userPaused && local.reason === j.token && item?.prompt === expectedPrompt && item.repeatRemaining === j.item.repeatRemaining && !local.items.some(inlineReceiptPending));
        await backgroundQueueSync;
        if (j.route !== currentRouteKey()) return !1;
        const r = await backgroundRequest({
            type: "cgpt-bg-hydrate",
            route: j.route,
            state: local
        }), i = r.state?.items?.find(i => i.id === j.item.id);
        return Boolean(r.ok && (!r.pending || Array.isArray(r.pendingItemIds) && !r.pendingItemIds.includes(j.item.id)) && r.state.userPaused && r.state.reason === j.token && i?.id === j.item.id && !inlineReceiptPending(i) && i.prompt === expectedPrompt && i.repeatRemaining === j.item.repeatRemaining);
    }
    async function releaseEditPause(j, paused) {
        const route = j.route;
        if (route !== currentRouteKey()) return !1;
        if (!backgroundQueueEnabledFor(route)) {
            const state = readNextPromptQueueState();
            if (state.reason !== j.token) return !editPauseToken(state);
            return inlineSetPause(paused, "user-edit-restored");
        }
        await backgroundQueueSync;
        if (route !== currentRouteKey()) return !1;
        for (let attempt = 0; attempt < 2; attempt++) {
            if (route !== currentRouteKey() || editJournal()?.token !== j.token) return !1;
            const result = await backgroundRequest({
                type: "cgpt-bg-edit-release",
                route: route,
                editToken: j.token,
                paused: paused
            });
            if (!result.ok) {
                if (result.error === "background-timeout") continue;
                return !1;
            }
            if (route !== currentRouteKey() || !result.state) return !1;
            if (result.revision < (backgroundQueueRevisions.get(route) || 0)) {
                backgroundHydratedRoute = "";
                await hydrateBackgroundQueue();
                return !editPauseToken(readNextPromptQueueState());
            }
            rememberBackgroundQueueState(route, result.state, result.revision);
            const queues = readNextPromptQueues();
            queues[route] = result.state;
            backgroundQueueApplying = !0;
            try {
                persistNextPromptQueues(queues);
            } catch {
                return !1;
            } finally {
                backgroundQueueApplying = !1;
            }
            nextPromptQueueState = readNextPromptQueueState();
            backgroundHydratedRoute = route;
            backgroundQueueSyncFailed = !1;
            return !editPauseToken(nextPromptQueueState);
        }
        return !1;
    }
    function setExactNativeDraft(editor, text) {
        if (!controllerIsOwner()) return !1;
        if (text !== "" || typeof editor?.value === "string") {
            writeComposerText(editor, text);
            return nativeCaptureRaw(editor) === text;
        }
        isExtensionFillingComposer = !0;
        try {
            editor.focus();
            if (typeof editor.value === "string") editor.select(); else {
                const selection = window.getSelection();
                if (!selection) return !1;
                const range = document.createRange();
                range.selectNodeContents(editor);
                selection.removeAllRanges();
                selection.addRange(range);
            }
            document.execCommand("delete", !1, null);
        } catch {
            return !1;
        } finally {
            isExtensionFillingComposer = !1;
        }
        return nativeCaptureRaw(editor) === "";
    }
    async function restoreNativeEditDraft(j, expected) {
        for (let attempt = 0; attempt < 3; attempt++) {
            if (j.route !== currentRouteKey() || editJournal()?.token !== j.token) return !1;
            const editor = findComposer();
            if (!nativeDraftRestoreEligible(editor)) return !1;
            const raw = nativeCaptureRaw(editor);
            if (raw === j.draft) return !0;
            if (raw !== expected) return !1;
            setExactNativeDraft(editor, j.draft);
            if (editor === findComposer() && nativeCaptureRaw(editor) === j.draft) return !0;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        return !1;
    }
    let nativeEditAcquiring = !1;
    async function acquireNativeEditPause(j) {
        const route = j.route;
        if (!backgroundQueueEnabledFor(route)) return inlineSetPause(!0, j.token);
        let result = null;
        for (let attempt = 0; attempt < 5; attempt++) {
            const sync = backgroundQueueSync;
            await sync;
            backgroundHydrateFlight && await backgroundHydrateFlight;
            if (route !== currentRouteKey() || editJournal()?.token !== j.token) return !1;
            const local = readNextPromptQueueState(), localItem = local.items[j.index];
            if (localItem?.id !== j.item.id || localItem.prompt !== j.item.prompt || localItem.repeatRemaining !== j.item.repeatRemaining || Boolean(local.userPaused) !== Boolean(j.priorPaused)) return !1;
            const r = await backgroundRequest({
                type: "cgpt-bg-hydrate",
                route: route,
                state: local
            });
            if (!r.ok || r.pending || route !== currentRouteKey()) return !1;
            if (editPauseToken(r.state) || r.state?.pausedForHandoff || r.state?.items?.some(inlineReceiptPending)) return !1;
            const item = r.state?.items?.[j.index];
            if (sync !== backgroundQueueSync || item?.id !== j.item.id || item.prompt !== j.item.prompt || item.repeatRemaining !== j.item.repeatRemaining || Boolean(r.state.userPaused) !== Boolean(j.priorPaused)) {
                backgroundHydratedRoute === route || backgroundHydrateFlight || await hydrateBackgroundQueue();
                await new Promise(resolve => setTimeout(resolve, 100));
                continue;
            }
            result = await backgroundRequest({
                type: "cgpt-bg-update",
                route: route,
                state: {
                    ...r.state,
                    userPaused: !0,
                    modeConfigured: !0,
                    reason: j.token
                },
                revision: r.revision
            });
            if (result.ok) break;
            if (result.error !== "revision-conflict") return !1;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (!result?.ok || route !== currentRouteKey()) return !1;
        rememberBackgroundQueueState(route, result.state, result.revision);
        const queues = readNextPromptQueues();
        queues[route] = result.state;
        backgroundQueueApplying = !0;
        try {
            persistNextPromptQueues(queues);
        } catch {
            return !1;
        } finally {
            backgroundQueueApplying = !1;
        }
        nextPromptQueueState = readNextPromptQueueState();
        backgroundHydratedRoute = route;
        backgroundQueueSyncFailed = !1;
        return editPauseToken(nextPromptQueueState) === j.token;
    }
    async function beginNativeEdit(item, index) {
        if (nativeEditAcquiring || editRecoveryFlight || inlineEdit || editJournal() || !inlineItemSafe(item, index)) return;
        if (requestedCapture || plainCaptureFlight || imageCaptureFlight) {
            inlineNotice(uiText("Nachricht wird eingeplant · erneut bearbeiten", "Scheduling message · retry edit"));
            return;
        }
        const editor = findComposer(), route = currentRouteKey(), state = readNextPromptQueueState();
        if (!nativeDraftRestoreEligible(editor) || state.items.some(inlineReceiptPending) || clickFirstDirectFlight || backgroundClaimFlight) {
            inlineNotice(uiText("Bearbeitung derzeit nicht sicher", "Editing not safe right now"));
            return;
        }
        if (editor.querySelector?.("a,code,pre,blockquote,table,ul,ol,strong,b,em,i")) {
            inlineNotice("Send or schedule your formatted native draft before editing the queue");
            return;
        }
        const j = {
            route: route,
            index: index,
            item: {
                ...item
            },
            draft: nativeCaptureRaw(editor),
            edited: item.prompt,
            priorPaused: state.userPaused,
            token: "user-edit:" + item.id + ":" + controllerToken + ":" + Date.now() + ":" + Math.random().toString(36).slice(2)
        };
        if (!saveEditJournal(j)) {
            inlineNotice(uiText("Entwurf nicht gesichert", "Draft backup unavailable"));
            return;
        }
        nativeEditAcquiring = !0;
        let failureNotice = "";
        try {
            const acquired = await acquireNativeEditPause(j);
            if (!acquired) {
                if (route === currentRouteKey() && backgroundQueueEnabledFor(route)) {
                    const r = await backgroundRequest({
                        type: "cgpt-bg-hydrate",
                        route: route,
                        state: readNextPromptQueueState()
                    });
                    if (r.ok && !r.pending && route === currentRouteKey() && editPauseToken(r.state) !== j.token) {
                        editJournal()?.token === j.token && saveEditJournal(null);
                        backgroundHydratedRoute = "";
                        hydrateBackgroundQueue();
                    }
                }
                failureNotice = uiText("Bearbeitung nicht übernommen · Queue prüfen", "Edit not acquired · review queue");
                return;
            }
            const live = findComposer();
            if (!await verifyEditPause(j) || editJournal()?.token !== j.token || route !== currentRouteKey() || live !== findComposer() || !nativeDraftRestoreEligible(live) || nativeCaptureRaw(live) !== j.draft || !inlineItemSafe(item, index, !0)) {
                route === currentRouteKey() && await releaseEditPause(j, !settings.nextPromptQueueEnabled || j.priorPaused) && saveEditJournal(null);
                failureNotice = uiText("Bearbeitung nicht gestartet · Entwurf erhalten", "Edit not started · draft preserved");
                return;
            }
            inlineEdit = {
                ...j,
                editor: live
            };
            let wrote = setExactNativeDraft(live, j.edited);
            if (!wrote) {
                const current = findComposer();
                route === currentRouteKey() && current === live && nativeCaptureRaw(live) === j.draft && nativeDraftRestoreEligible(live) && (wrote = setExactNativeDraft(live, j.edited));
            }
            if (!wrote) {
                inlineEdit = null;
                route === currentRouteKey() && live === findComposer() && nativeCaptureRaw(live) === j.draft && await releaseEditPause(j, !settings.nextPromptQueueEnabled || j.priorPaused) && saveEditJournal(null);
                failureNotice = uiText("Bearbeitung nicht geöffnet", "Edit unavailable");
                return;
            }
        } finally {
            nativeEditAcquiring = !1;
            mountInlineQueue();
            failureNotice && inlineNotice(failureNotice);
        }
    }
    function persistNativeEdit() {
        if (!ownsNativeEdit(inlineEdit?.editor) || inlineEdit?.finishing) return;
        const j = editJournal();
        if (j?.token === inlineEdit.token) {
            j.edited = nativeCaptureRaw(inlineEdit.editor);
            saveEditJournal(j);
        }
    }
    function remainingEditAttachments(e) {
        const removed = new Set(editJournal()?.token === e.token && editJournal()?.removedAttachmentIds || []);
        return (e.item.attachments || []).filter(a => !removed.has(a.id));
    }
    function stageRemoveEditAttachment(e, id) {
        const j = editJournal();
        if (!ownsNativeEdit(e.editor) || e.finishing || j?.token !== e.token || !remainingEditAttachments(e).some(a => a.id === id)) return;
        if (saveEditJournal({
            ...j,
            removedAttachmentIds: [ ...new Set([ ...j.removedAttachmentIds || [], id ]) ]
        })) {
            inlineSignature = "";
            mountInlineQueue();
        }
    }
    async function finishNativeEdit(save) {
        const e = inlineEdit;
        if (!e || e.finishing || !ownsNativeEdit(e.editor) || e.editor !== findComposer()) return;
        persistNativeEdit();
        e.finishing = !0;
        try {
            const raw = nativeCaptureRaw(e.editor), text = raw.trim();
            if (imagePresent(e.editor) || imageUploading(e.editor.closest("form"))) {
                await finishNativeEditWithAttachments(e, raw, text, save);
                return;
            }
            if (save && !text.trim() && !remainingEditAttachments(e).length) {
                inlineNotice(uiText("Text oder Datei hinzufügen", "Add text or a file"));
                return;
            }
            if (save && (!nativeDraftRestoreEligible(e.editor) || !await verifyEditPause(e))) {
                if (ownsNativeEdit(e.editor)) {
                    inlineEdit = null;
                    inlineSignature = "";
                    mountInlineQueue();
                }
                inlineNotice(uiText("Nicht gespeichert", "Not saved"));
                return;
            }
            if (!ownsNativeEdit(e.editor) || e.editor !== findComposer() || nativeCaptureRaw(e.editor) !== raw) return;
            if (save) {
                const pending = editJournal();
                if (pending?.token !== e.token || !saveEditJournal({
                    ...pending,
                    phase: "saving",
                    edited: raw,
                    saveText: text
                })) return;
                let savedPrompt = text;
                if (backgroundQueueEnabledFor(e.route)) {
                    const r = await backgroundRequest({
                        type: "cgpt-bg-edit-item",
                        route: e.route,
                        itemId: e.item.id,
                        editToken: e.token,
                        expectedPrompt: e.item.prompt,
                        expectedRemaining: e.item.repeatRemaining,
                        text: text,
                        removedAttachmentIds: pending.removedAttachmentIds
                    });
                    if (!r.ok || !r.state || currentRouteKey() !== e.route) {
                        [ "edit-conflict", "invalid-text", "invalid-images", "queue-full" ].includes(r.error) && saveEditJournal({
                            ...pending,
                            edited: raw
                        });
                        if (ownsNativeEdit(e.editor)) {
                            inlineEdit = null;
                            inlineSignature = "";
                            mountInlineQueue();
                        }
                        inlineNotice(uiText("Speicherung unbestätigt · Entwurf erhalten", "Save unconfirmed · draft preserved"));
                        return;
                    }
                    savedPrompt = r.state.items.find(i => i.id === e.item.id)?.prompt;
                    applyImageResponse(e.route, r);
                } else updateQueuedPrompt(e.item.id, text);
                if (typeof savedPrompt !== "string" || !backgroundQueueEnabledFor(e.route) && !await verifyEditPause(e, savedPrompt)) {
                    inlineNotice(uiText("Speicherung unbestätigt · Queue bleibt pausiert", "Save unconfirmed · queue stays paused"));
                    return;
                }
            }
            const journal = editJournal();
            if (journal?.token !== e.token || !saveEditJournal({
                ...journal,
                phase: save ? "committed" : "cancelled",
                edited: raw
            })) return;
            if (!await restoreNativeEditDraft(journal, raw)) {
                inlineEdit = null;
                mountInlineQueue();
                inlineNotice(uiText("Entwurf prüfen", "Review draft"));
                return;
            }
            if (!await releaseEditPause(e, !settings.nextPromptQueueEnabled || e.priorPaused)) {
                inlineEdit = null;
                mountInlineQueue();
                inlineNotice(uiText("Queue pausiert · Entwurf prüfen", "Queue paused · review draft"));
                return;
            }
            if (!saveEditJournal(null)) {
                inlineEdit = null;
                mountInlineQueue();
                inlineNotice(uiText("Entwurf prüfen", "Review draft"));
                return;
            }
            inlineEdit = null;
            mountInlineQueue();
        } finally {
            e.finishing = !1;
        }
    }
    async function finishNativeEditWithAttachments(e, raw, text, save) {
        const editor = e.editor, route = e.route, d = imageDraft;
        const active = () => settings.nextPromptQueueEnabled && controllerIsOwner() && route === currentRouteKey() && editor === findComposer() && ownsNativeEdit(editor) && editJournal()?.token === e.token;
        const same = () => active() && nativeCaptureRaw(editor) === raw && imageDraft === d && !d?.invalid && imageReady(editor);
        if (!same() || unsupportedDraftNode(editor) || nativeDictationRow(editor) || !backgroundQueueEnabledFor(route) || imageCaptureFlight || imageReplay) {
            inlineNotice(uiText("Datei-Upload abwarten oder entfernen", "Wait for upload or remove file"));
            return;
        }
        const files = d.files.slice(), old = remainingEditAttachments(e);
        if (save && (old.length + files.length > 10 || old.reduce((n, f) => n + f.size, 0) + files.reduce((n, f) => n + f.size, 0) > 20971520)) {
            inlineNotice(uiText("Maximal 10 Dateien / 20 MB", "Up to 10 files / 20 MB"));
            return;
        }
        imageCaptureFlight = !0;
        let refs = [], commitAttempted = !1, resolved = !1;
        try {
            if (!await verifyEditPause(e) || !same()) throw Error("Edit changed");
            if (save) {
                const data = await Promise.all(files.map(imageData));
                refs = data.map(({data: data, ...ref}) => ref);
                if (!same()) throw Error("Attachment changed");
                const stored = await backgroundRequest({
                    type: "cgpt-bg-image-save",
                    route: route,
                    files: data
                });
                if (!stored.ok || !same()) throw Error("Attachment storage not confirmed");
                const j = editJournal();
                if (j?.token !== e.token || !saveEditJournal({
                    ...j,
                    phase: "saving",
                    edited: raw,
                    saveText: text,
                    addedAttachments: refs
                })) throw Error("Draft backup unavailable");
                commitAttempted = !0;
                const r = await backgroundRequest({
                    type: "cgpt-bg-edit-item",
                    route: route,
                    itemId: e.item.id,
                    editToken: e.token,
                    expectedPrompt: e.item.prompt,
                    expectedRemaining: e.item.repeatRemaining,
                    text: text,
                    addedAttachments: refs,
                    removedAttachmentIds: j.removedAttachmentIds
                });
                if (!r.ok || !r.state) {
                    if ([ "edit-conflict", "invalid-images", "missing-images", "invalid-text", "queue-full" ].includes(r.error)) {
                        commitAttempted = !1;
                        saveEditJournal({
                            ...j,
                            edited: raw
                        });
                    }
                    throw Error("Save not confirmed");
                }
                applyImageResponse(route, r);
            }
            const j = editJournal();
            if (j?.token !== e.token || !saveEditJournal({
                ...j,
                phase: save ? "committed" : "cancelled",
                edited: raw
            })) throw Error("Draft backup unavailable");
            resolved = !0;
            if (!same() || !await drainImageComposer(editor, raw, d, files.length, active)) throw Error("Native attachments remain");
            if (save) {
                try {
                    sessionStorage.setItem("tr-image-cleared:" + e.item.id, route);
                } catch {}
                const complete = await backgroundRequest({
                    type: "cgpt-bg-image-transfer-complete",
                    route: route,
                    itemId: e.item.id
                });
                if (!complete.ok) throw Error("File transfer not confirmed");
                applyImageResponse(route, complete);
                try {
                    sessionStorage.removeItem("tr-image-cleared:" + e.item.id);
                } catch {}
            }
            if (!active() || !await restoreNativeEditDraft(j, "")) throw Error("Restore draft not confirmed");
            if (!await releaseEditPause(e, !settings.nextPromptQueueEnabled || e.priorPaused) || !saveEditJournal(null)) throw Error("Edit completion not confirmed");
            inlineEdit = null;
            inlineSignature = "";
        } catch (error) {
            if (commitAttempted || resolved) {
                inlineEdit = null;
                inlineSignature = "";
            }
            inlineNotice(uiText("Bearbeitung nicht abgeschlossen · Entwurf erhalten", "Edit incomplete · draft preserved"));
        } finally {
            !commitAttempted && refs.length && backgroundRequest({
                type: "cgpt-bg-image-delete",
                route: route,
                attachments: refs
            });
            imageCaptureFlight = !1;
            mountInlineQueue();
        }
    }
    let editRecoveryFlight = !1, editRecoveryNextAt = 0;
    async function resumeInterruptedNativeEdit(useCurrent = !1) {
        const j = editJournal(), editor = findComposer();
        if (!j || inlineEdit || nativeEditAcquiring || editRecoveryFlight || j.route !== currentRouteKey() || [ "saving", "committed", "cancelled" ].includes(j.phase) || !nativeDraftRestoreEligible(editor)) return !1;
        const raw = nativeCaptureRaw(editor);
        if (!useCurrent && raw !== j.edited && raw !== j.draft && raw !== "") {
            inlineNotice(uiText("Aktuellen Entwurf zuerst sichern", "Save current draft first"));
            return !1;
        }
        nativeEditAcquiring = !0;
        try {
            backgroundHydrateFlight && await backgroundHydrateFlight;
            backgroundQueueEnabledFor(j.route) && backgroundHydratedRoute !== j.route && await hydrateBackgroundQueue();
            if (!await verifyEditPause(j) || j.route !== currentRouteKey() || editor !== findComposer() || !nativeDraftRestoreEligible(editor) || nativeCaptureRaw(editor) !== raw || editJournal()?.token !== j.token) return !1;
            if (useCurrent) {
                if (!raw.trim() || !saveEditJournal({
                    ...j,
                    edited: raw
                })) return !1;
                j.edited = raw;
            }
            inlineEdit = {
                ...j,
                editor: editor
            };
            if (raw !== j.edited && !setExactNativeDraft(editor, j.edited)) {
                inlineEdit = null;
                return !1;
            }
            inlineSignature = "";
            return !0;
        } finally {
            nativeEditAcquiring = !1;
            mountInlineQueue();
        }
    }
    function savedEditMatches(j, item) {
        if (!item || item.id !== j.item.id || item.repeatRemaining !== j.item.repeatRemaining) return !1;
        if (j.addedAttachments?.length && !j.addedAttachments.every(a => item.attachments?.some(b => a.id === b.id && a.name === b.name && a.size === b.size && a.type === b.type))) return !1;
        if (j.removedAttachmentIds?.some(id => item.attachments?.some(a => a.id === id))) return !1;
        return item.prompt === String(j.saveText ?? j.edited ?? "").trim();
    }
    async function recoverNativeDraft(automatic = !1, keepCurrent = !1) {
        automatic = automatic === !0;
        const j = editJournal(), editor = findComposer();
        if (editRecoveryFlight || nativeEditAcquiring || inlineEdit?.finishing || !j || j.route !== currentRouteKey() || !editor || !keepCurrent && !nativeDraftRestoreEligible(editor)) return;
        const raw = nativeCaptureRaw(editor), state = readNextPromptQueueState();
        const item = state.items.find(i => i.id === j.item?.id);
        const saved = savedEditMatches(j, item) && (item.prompt !== j.item.prompt || j.addedAttachments?.length || j.removedAttachmentIds?.length);
        const committed = j.phase === "committed" || j.phase === "cancelled" || saved;
        const unmodified = !j.phase && raw === j.draft && j.edited === j.item.prompt;
        if (automatic && (!committed && !unmodified || inlineEdit || raw !== j.draft && raw !== "" && raw !== j.edited)) return;
        if (!keepCurrent && raw && raw !== j.edited && raw !== j.draft) {
            inlineNotice(uiText("Eigenen Entwurf behalten oder zuerst sichern", "Keep current draft or save it first"));
            return;
        }
        editRecoveryFlight = !0;
        editRecoveryNextAt = Date.now() + 1e3;
        try {
            if (automatic && !unmodified && ![ "committed", "cancelled" ].includes(j.phase) && backgroundQueueEnabledFor(j.route)) {
                await backgroundQueueSync;
                const r = await backgroundRequest({
                    type: "cgpt-bg-hydrate",
                    route: j.route,
                    state: state
                });
                if (!r.ok || r.pending || !savedEditMatches(j, r.state?.items?.find(i => i.id === j.item.id))) return;
            }
            if (j.route !== currentRouteKey() || editor !== findComposer() || nativeCaptureRaw(editor) !== raw) return;
            if (!keepCurrent && !await restoreNativeEditDraft(j, raw)) {
                if (automatic) {
                    inlineNotice(uiText("Entwurf prüfen · erneut versuchen", "Review draft · try again"));
                    return;
                }
                try {
                    sessionStorage.setItem(INLINE_EDIT_KEY + ".cancelled:" + j.token, JSON.stringify({
                        route: j.route,
                        draft: j.draft,
                        edited: j.edited
                    }));
                } catch {
                    return;
                }
            }
            const paused = !settings.nextPromptQueueEnabled || j.priorPaused;
            if (!await releaseEditPause(j, paused)) {
                inlineNotice(uiText("Bearbeitung nicht beendet · erneut versuchen", "Could not finish edit · try again"));
                return;
            }
            if (!saveEditJournal(null)) return;
            inlineEdit = null;
            inlineSignature = "";
            mountInlineQueue();
            inlineNotice(paused ? uiText("Entwurf wiederhergestellt · Queue pausiert", "Draft restored · queue paused") : uiText("Bearbeitung beendet", "Edit finished"));
        } finally {
            editRecoveryFlight = !1;
        }
    }
    function maybeRecoverNativeEdit() {
        if (!editRecoveryFlight && Date.now() >= editRecoveryNextAt && editJournal()?.route === currentRouteKey() && !inlineEdit && !nativeEditAcquiring) {
            editRecoveryNextAt = Date.now() + 1e3;
            recoverNativeDraft(!0).catch(() => {});
        }
    }
    let nativeEditLeaseWatch = null, nativeEditLeaseFlight = !1;
    function watchNativeEditLease(state) {
        if (!controllerIsOwner()) return;
        const route = currentRouteKey(), j = editJournal(), journal = j?.route === route ? j : null;
        const token = editPauseToken(state) || journal?.token;
        if (!token) {
            nativeEditLeaseWatch = null;
            return;
        }
        const now = Date.now(), editor = findComposer();
        nativeEditLeaseWatch?.route === route && nativeEditLeaseWatch?.token === token || (nativeEditLeaseWatch = {
            route: route,
            token: token,
            since: now,
            lastCheck: 0
        });
        const watch = nativeEditLeaseWatch;
        // A durable same-route edit journal still owns its lease during native remount
        // or reload. Keep the existing Save/Cancel recovery available, never auto-resume.
        const active = Boolean(journal?.token === token && settings.nextPromptQueueEnabled &&
            (!inlineEdit || ownsNativeEdit(editor) || inlineEdit.route === route));
        active && (watch.since = now);
        const abandon = () => {
            if (route !== currentRouteKey() || nativeEditLeaseWatch !== watch) return;
            const current = editJournal();
            if (current?.route === route && current.token === token) {
                const e = findComposer(), raw = nativeCaptureRaw(e);
                try {
                    sessionStorage.setItem(INLINE_EDIT_KEY + ".expired:" + token, JSON.stringify({
                        ...current,
                        current: raw
                    }));
                } catch {
                    return;
                }
                !e || !nativeDraftRestoreEligible(e) || raw && raw !== current.edited || typeof current.draft !== "string" || setExactNativeDraft(e, current.draft);
                if (!saveEditJournal(null)) return;
                inlineEdit?.token === token && (inlineEdit = null);
                nativeEditAcquiring = !1;
                inlineSignature = "";
                queueUiDirty = !0;
            }
        };
        !active && journal?.token === token && now - watch.since >= 6500 && abandon();
        if (!backgroundQueueEnabledFor(route)) {
            if (!active && now - watch.since >= 5e3 && editPauseToken(readNextPromptQueueState()) === token) {
                inlineSetPause(!0, "user-edit-timeout");
                abandon();
                queueUiDirty = !0;
            }
            return;
        }
        if (nativeEditLeaseFlight || now - watch.lastCheck < 900 || nativeEditAcquiring && now - watch.since < 5e3) return;
        watch.lastCheck = now;
        nativeEditLeaseFlight = !0;
        backgroundRequest({
            type: "cgpt-bg-edit-lease",
            route: route,
            editToken: token,
            renew: active
        }).then(r => {
            if (!r.ok || !r.state || route !== currentRouteKey() || nativeEditLeaseWatch !== watch) return;
            if (editPauseToken(r.state) !== token) {
                if (r.revision < (backgroundQueueRevisions.get(route) || 0)) return;
                // If the same durable edit is still present after a reload, preserve it
                // for explicit cancellation rather than discarding the user's draft.
                if (!(r.state.reason === "user-edit-timeout" && journal?.token === token)) abandon();
                applyImageResponse(route, r);
            }
        }).catch(() => {}).finally(() => {
            nativeEditLeaseFlight = !1;
        });
    }
    function inlineCountEditing() {
        const field = document.activeElement;
        return Boolean(inlineRoute === currentRouteKey() && inlineRoot?.contains(field) && field?.classList?.contains("tr-v19-count") && !field.disabled);
    }
    function inlineReorder(item, index, target) {
        if (!inlineItemSafe(item, index)) return;
        const state = readNextPromptQueueState();
        if (target < 0 || target >= state.items.length || target === index || state.items.slice(Math.min(index, target), Math.max(index, target) + 1).some(inlineBlocked)) return;
        state.items.splice(target, 0, state.items.splice(index, 1)[0]);
        state.updatedAt = Date.now();
        state.reason = "reordered";
        nextPromptQueueState = state;
        writeNextPromptQueueState(state);
        mountInlineQueue();
    }
    function inlineStatus(state, editorHint, busyHint, cooldownHint, probeHint) {
        const status = (kind, label, progress = 0) => ({
            kind: kind,
            label: label,
            progress: progress
        });
        const warning = label => status("warning", label);
        if (imageTransferPending(state)) return warning(uiText("Anhang · Eingabe prüfen", "Attachment · check composer"));
        if (!deliveryReceiptFailed && (nextPromptSendFlight || clickFirstDirectFlight || imageReplay?.clicked)) return status("sending", uiText("Wird gesendet", "Sending"));
        if (state.items.some(inlineReceiptPending) || deliveryReceiptFailed) return warning(settings.nextPromptQueueEnabled ? uiText("Versand unbestätigt", "Send unconfirmed") : uiText("Deaktiviert · Versand prüfen", "Disabled · check last send"));
        if (!settings.nextPromptQueueEnabled) return status("disabled", uiText("Deaktiviert", "Disabled"));
        if (state.pausedForHandoff) return warning(uiText("Chatwechsel geschützt", "Chat handoff protected"));
        if (ownsNativeEdit(inlineEdit?.editor) || editJournal()?.route === currentRouteKey()) return status("editing", uiText("Bearbeiten", "Editing"));
        if (state.userPaused) return status("paused", uiText("Pausiert", "Paused"));
        if (!state.items.length) return status("empty", "");
        if (recoveryNotice()?.type==="max-length") return warning(uiText("Chatlimit · Queue erhalten","Chat limit · queue preserved"));
        if (state.repeatLimitMigrated && state.items.some(i => i.repeatRemaining === 50)) return warning(uiText("Wiederholungen auf 50 begrenzt", "Repeats limited to 50"));
        const editor = editorHint === void 0 ? findComposer() : editorHint;
        const draft = editor ? nativeCaptureRaw(editor) : "";
        if (draft.trim() && !rebindPlanAOwnedComposer(state.items[0], editor, String(state.items[0]?.prompt || "").trim())) return warning(uiText("Entwurf im Eingabefeld", "Draft in composer"));
        const now = Date.now(), cooldown = cooldownHint ?? queuedSendCooldownRemaining();
        state.items[0];
        const probe = probeHint || createReplyProbe(editor);
        if (busyHint === void 0 ? nativeQueueBusy(probe) : busyHint) return status("waiting", uiText("Antwort abwarten", "Waiting for reply"));
        const timing = {};
        const label = planAVisibleCountdown(state, now, cooldown, probe, timing).replace(/^Plan A · /, "");
        if (timing.review) return warning(uiText("Antwort nicht bestätigt · prüfen", "Reply unconfirmed · review"));
        if (timing.waitingForReply) return status("waiting", uiText("Antwort abwarten", "Waiting for reply"));
        if (timing.remaining > 0) return ((label, left, total) => status("countdown", label, Math.max(0, Math.min(1, left / Math.max(1, total)))))(label, timing.remaining, timing.total);
        return status("waiting", label);
    }
    function createInlineStatus() {
        const node = document.createElement("span");
        node.className = "tr-inline-summary";
        node.setAttribute("role", "img");
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        for (const [k, v] of Object.entries({
            viewBox: "0 0 24 24",
            width: "18",
            height: "18",
            fill: "none",
            stroke: "currentColor",
            "stroke-width": "1.8",
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
            "aria-hidden": "true"
        })) svg.setAttribute(k, v);
        for (const [cls, attrs] of [ [ "tr-status-track", {
            cx: 12,
            cy: 12,
            r: 9,
            opacity: .18
        } ], [ "tr-status-progress", {
            cx: 12,
            cy: 12,
            r: 9,
            pathLength: 100,
            transform: "rotate(-90 12 12)",
            "stroke-dasharray": "100 100"
        } ] ]) {
            const c = document.createElementNS(ns, "circle");
            c.setAttribute("class", cls);
            for (const [k, v] of Object.entries(attrs)) c.setAttribute(k, v);
            svg.append(c);
        }
        const glyph = document.createElementNS(ns, "path");
        glyph.setAttribute("class", "tr-status-glyph");
        svg.append(glyph);
        const text = document.createElement("span");
        text.className = "tr-status-warning";
        node.append(svg, text);
        return node;
    }
    function renderInlineStatus(node, status) {
        if (!node) return;
        const {kind: kind, label: label, progress: progress} = status;
        const warning = kind === "warning";
        if (node.dataset.state !== kind) {
            node.dataset.state = kind;
            const path = {
                waiting: "M12 3a9 9 0 1 1-9 9",
                sending: "M4 12h15m-6-6 6 6-6 6",
                paused: "M9 5v14m6-14v14",
                ready: "M5 12l4 4 10-10",
                disabled: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M6 6l12 12",
                editing: "m13 6 5 5M4 20l4-1L20 7a2 2 0 0 0-4-4L4 15z"
            }[kind] || "";
            node.querySelector(".tr-status-glyph").setAttribute("d", path);
        }
        const flag = String(warning);
        node.dataset.warning !== flag && (node.dataset.warning = flag);
        node.getAttribute("aria-label") !== label && node.setAttribute("aria-label", label);
        node.title !== label && (node.title = label);
        const text = node.querySelector(".tr-status-warning"), visible = warning ? label : "";
        text.textContent !== visible && (text.textContent = visible);
        if (kind === "countdown") {
            const ring = node.querySelector(".tr-status-progress");
            const dash = (progress * 100).toFixed(2) + " 100";
            ring.getAttribute("stroke-dasharray") !== dash && ring.setAttribute("stroke-dasharray", dash);
        }
    }
    let inlineForm = null, inlineFormObserver = null;
    function releaseInlineGeometry() {
        inlineFormObserver?.disconnect();
        inlineFormObserver = null;
        inlineForm = null;
    }
    function alignInlineGeometry() {
        const root = inlineRoot, form = inlineForm;
        if (!root?.isConnected || !form?.isConnected || root.nextElementSibling !== form) return;
        const target = form.getBoundingClientRect();
        if (!(target.width > 0)) return;
        const width = target.width + "px";
        root.style.width !== width && (root.style.width = width);
        const current = root.getBoundingClientRect();
        const gap = target.top - current.bottom;
        if (Number.isFinite(gap) && Math.abs(gap) > .75 && Math.abs(gap) <= 40) {
            const margin = parseFloat(root.style.marginBottom) || 0;
            const adjusted = margin - gap;
            Math.abs(adjusted) <= 40 && (root.style.marginBottom = adjusted + "px");
        }
        const delta = target.left - current.left;
        if (Math.abs(delta) > .5) {
            const offset = parseFloat(root.style.left) || 0;
            root.style.left = offset + delta + "px";
        }
    }
    function bindInlineGeometry(form) {
        if (inlineForm !== form) {
            releaseInlineGeometry();
            inlineForm = form;
            inlineRoot.style.left = "0px";
            inlineRoot.style.marginBottom = "0px";
            if (typeof ResizeObserver === "function") {
                inlineFormObserver = new ResizeObserver(alignInlineGeometry);
                inlineFormObserver.observe(form);
                inlineFormObserver.observe(inlineRoot);
                form.parentElement && inlineFormObserver.observe(form.parentElement);
            }
        }
        alignInlineGeometry();
        alignSettingsLauncher(form);
    }
    let inPageLauncher = null, inPagePanel = null, inPageRoute = "", inPagePopupPosition = null;
    let inPagePopupListener = null, inPagePopupResize = null;
    const POPUP_POSITION_KEY = "cgptLongChatLoader.pr01PopupPosition.v1";
    function closeInPageSettings(restoreFocus = !1) {
        inPagePopupListener && window.removeEventListener("message", inPagePopupListener);
        inPagePopupResize && window.removeEventListener("resize", inPagePopupResize);
        inPagePopupListener = null;
        inPagePopupResize = null;
        inPagePanel?.remove();
        inPagePanel = null;
        if (inPageLauncher) {
            inPageLauncher.hidden = nativeChatGPTConsentVisible();
            inPageLauncher.setAttribute("aria-expanded", "false");
            restoreFocus && inPageLauncher.isConnected && inPageLauncher.focus();
        }
    }
    function placeInPageSettings(form) {
        const panel = inPagePanel;
        if (!panel?.isConnected) return;
        const dock = [ form, inlineRoot, null ].filter(n => n?.isConnected).map(n => n.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
        const safe = Math.min(window.innerHeight - 8, ...dock.map(r => r.top - 10));
        const below = Math.max(8, ...dock.map(r => r.bottom + 10));
        const area = safe >= 158 ? {
            top: 8,
            bottom: safe
        } : {
            top: below,
            bottom: window.innerHeight - 8
        };
        if (area.bottom - area.top < 150) {
            closeInPageSettings();
            return;
        }
        const height = Math.min(340, area.bottom - area.top);
        panel.style.height = height + "px";
        const width = panel.getBoundingClientRect().width;
        const x = Math.max(8, Math.min(window.innerWidth - width - 8, inPagePopupPosition?.x ?? window.innerWidth - width - 12));
        const y = Math.max(area.top, Math.min(area.bottom - height, inPagePopupPosition?.y ?? 12));
        panel.style.left = x + "px";
        panel.style.top = y + "px";
        panel.style.right = "auto";
    }
    function openInPageSettings() {
        if (!controllerIsOwner() || !inPageLauncher?.isConnected || inPagePanel?.isConnected || nativeChatGPTConsentVisible()) return;
        const panel = document.createElement("section");
        panel.id = "tr-v19-settings-panel";
        panel.dataset.cgptLbUi = "true";
        panel.setAttribute("aria-label", "ChatAutoRun");
        const frame = document.createElement("iframe");
        frame.title = "ChatAutoRun";
        frame.src = chrome.runtime.getURL("popup.html");
        panel.append(frame);
        document.body.append(panel);
        inPagePanel = panel;
        inPageLauncher.hidden = !0;
        inPageLauncher.setAttribute("aria-expanded", "true");
        try {
            const pos = JSON.parse(localStorage.getItem(POPUP_POSITION_KEY) || "null");
            inPagePopupPosition = pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) ? pos : null;
        } catch {
            inPagePopupPosition = null;
        }
        inPagePopupResize = () => placeInPageSettings(findComposer()?.closest("form"));
        const origin = new URL(frame.src).origin;
        inPagePopupListener = ev => {
            if (inPagePanel !== panel || ev.source !== frame.contentWindow || ev.origin !== origin || ev.data?.type !== "tr-pr01-popup") return;
            const m = ev.data;
            if (m.action === "close") {
                closeInPageSettings(!0);
                return;
            }
            if (m.action === "move" && Number.isFinite(m.dx) && Number.isFinite(m.dy)) {
                const r = panel.getBoundingClientRect();
                inPagePopupPosition = {
                    x: r.left + m.dx,
                    y: r.top + m.dy
                };
                inPagePopupResize();
            } else if (m.action === "save-position") {
                const r = panel.getBoundingClientRect();
                inPagePopupPosition = {
                    x: r.left,
                    y: r.top
                };
                try {
                    localStorage.setItem(POPUP_POSITION_KEY, JSON.stringify(inPagePopupPosition));
                } catch {}
            }
        };
        window.addEventListener("message", inPagePopupListener);
        window.addEventListener("resize", inPagePopupResize);
        inPagePopupResize();
        panel.addEventListener("keydown", e => {
            if (e.key === "Escape") {
                e.preventDefault();
                closeInPageSettings(!0);
            }
        });
    }
    function alignSettingsLauncher(form) {
        placeInPageSettings(form);
        if (!inPageLauncher?.isConnected || inPageLauncher.hidden || !form?.getBoundingClientRect) return;
        const launcher = inPageLauncher.getBoundingClientRect();
        if (!launcher.width || !launcher.height) return;
        const obstacles = [ form, inlineRoot, null ].filter(n => n?.isConnected).map(n => n.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0 && r.right > launcher.left && r.left < launcher.right);
        const normal = window.innerHeight <= 400 ? 8 : 76;
        const candidates = [ normal, 8, ...obstacles.map(r => Math.ceil(r.bottom) + 8), window.innerHeight - launcher.height - 8 ];
        const top = candidates.find(top => top >= 8 && top + launcher.height <= window.innerHeight - 8 && obstacles.every(r => top + launcher.height + 4 <= r.top || top >= r.bottom + 4));
        const value = top === void 0 || top === normal ? "" : top + "px";
        inPageLauncher.style.top !== value && (inPageLauncher.style.top = value);
    }
    function mountInPageSettings() {
        if (!controllerIsOwner() || !document.body || typeof document.createElement !== "function" || typeof chrome === "undefined" || !chrome.runtime?.getURL) return;
        const route = currentRouteKey();
        if (inPageRoute !== route) {
            closeInPageSettings();
            inPageRoute = route;
        }
        if (!inPageLauncher?.isConnected) {
            for (const node of document.querySelectorAll("#tr-v19-settings-launcher,#tr-v19-settings-panel")) node.remove();
            closeInPageSettings();
            const button = document.createElement("button");
            button.id = "tr-v19-settings-launcher";
            button.type = "button";
            button.dataset.cgptLbUi = "true";
            button.setAttribute("aria-controls", "tr-v19-settings-panel");
            button.setAttribute("aria-expanded", "false");
            button.append(splitIcon(!1));
            button.addEventListener("click", event => {
                if (!event.isTrusted || !controllerIsOwner()) return;
                if (inPagePanel?.isConnected) {
                    closeInPageSettings(!0);
                    return;
                }
                openInPageSettings();
            });
            document.body.append(button);
            inPageLauncher = button;
        }
        const label = uiText("ChatAutoRun Einstellungen", "ChatAutoRun settings");
        inPageLauncher.getAttribute("aria-label") !== label && inPageLauncher.setAttribute("aria-label", label);
        coreFeatureHelp(inPageLauncher, "ChatAutoRun-Einstellungen öffnen.", "Open ChatAutoRun settings.");
        const consent = nativeChatGPTConsentVisible();
        inPageLauncher.hidden = consent || Boolean(inPagePanel?.isConnected);
        consent && closeInPageSettings();
    }
    let dictationLaterButton = null, dictationIntent = null;
    function nativeDictationRow(editor = findComposer()) {
        const candidate = queueComposerScope(editor) || inlineForm;
        const forms = candidate?.isConnected ? [ candidate ] : [ ...document.querySelectorAll("form") ];
        for (const form of forms) {
            const buttons = [ ...form.querySelectorAll("button") ].filter(b => !isExtensionUi(b) && !b.disabled);
            const hint = b => [ b.getAttribute("data-testid"), b.getAttribute("aria-label"), b.getAttribute("title") ].filter(Boolean).join(" ").toLowerCase();
            const dotRecording = !1;
            const action = b => b.getAttribute("data-action");
            const cancel = buttons.filter(b => (dotRecording && action(b) === "cancel-dictation" || /cancel[- ](?:dictation|recording)|(?:dictation|recording)[- ]cancel|aufnahme abbrechen|diktat abbrechen/.test(hint(b))) && isRenderedInteractive(b));
            const finish = buttons.filter(b => (dotRecording && action(b) === "finish-dictation" || /finish[- ](?:dictation|recording)|stop[- ](?:dictation|recording)|(?:dictation|recording)[- ](?:stop|finish)|aufnahme beenden|diktat beenden/.test(hint(b))) && !/send|submit|senden/.test(hint(b)) && getButtonType(b) !== "submit" && isRenderedInteractive(b));
            if (cancel.length === 1 && finish.length === 1 && cancel[0] !== finish[0] && finish[0].parentElement) return {
                form: form,
                finish: finish[0]
            };
        }
        return null;
    }
    function dictationTranscriptionBusy(form, editor) {
        const scope = form?.closest?.('[data-testid="composer-container"],#thread-bottom') || form;
        if (!scope) return !1;
        return editor?.getAttribute("aria-busy") === "true" || form?.getAttribute("aria-busy") === "true" || Array.from(scope.querySelectorAll('[data-testid*="transcrib" i],[data-testid*="transcription" i],[aria-label*="transcribing" i],[aria-label*="transkribier" i]')).some(n => !isExtensionUi(n) && isVisibleDomElement(n) && !/complete|finished|result|retry|error/i.test(n.getAttribute("data-testid") || ""));
    }
    async function captureNativeDictation(row) {
        if (dictationIntent || !settings.nextPromptQueueEnabled || !controllerIsOwner() || !v19FeatureRoute(currentRouteKey()) || nativeEditAcquiring || inlineEdit || editJournal() || imageTransferPending(getActiveNextPromptQueueState())) return;
        const live = nativeDictationRow();
        if (!live || live.finish !== row.finish) return;
        const route = currentRouteKey(), before = nativeCaptureRaw(findComposer() || row.form.querySelector('#prompt-textarea,[data-composer-markdown][contenteditable="true"]')), intent = {
            route: route
        };
        dictationIntent = intent;
        const owns = () => dictationIntent === intent && route === currentRouteKey() && controllerIsOwner() && settings.nextPromptQueueEnabled && !intent.cancelled;
        const manualEdit = e => {
            if (!e.isTrusted || !findComposerFromTarget(e.target)) return;
            e.type === "keydown" && (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 && ![ "Backspace", "Delete", "Enter", "Escape" ].includes(e.key)) || (intent.cancelled = !0);
        };
        for (const type of [ "keydown", "paste", "drop" ]) window.addEventListener(type, manualEdit, !0);
        try {
            row.finish.click();
            mountInlineQueue();
            const deadline = Date.now() + 12e4;
            let stable = "", stableAt = 0, stableEditor = null;
            while (Date.now() < deadline && owns()) {
                await new Promise(resolve => setTimeout(resolve, 200));
                if (!owns()) break;
                const editor = findComposer(), raw = nativeCaptureRaw(editor), form = editor?.closest("form") || row.form;
                if (!editor || nativeDictationRow(editor) || dictationTranscriptionBusy(form, editor) || !raw.trim() || raw === before) {
                    stable = "";
                    stableAt = 0;
                    stableEditor = null;
                    continue;
                }
                if (raw !== stable || editor !== stableEditor) {
                    stable = raw;
                    stableAt = Date.now();
                    stableEditor = editor;
                    continue;
                }
                if (Date.now() - stableAt < 1800) continue;
                if (plainCaptureFlight || imageCaptureFlight || !nativeCaptureEligible(editor)) {
                    if (Date.now() - stableAt >= 15e3) {
                        inlineNotice(uiText("Diktat fertig · Einplanung nicht möglich · Entwurf erhalten", "Dictation ready · scheduling unavailable · draft preserved"));
                        return;
                    }
                    continue;
                }
                const attempt = {
                    dictation: intent,
                    dispatched: !1
                };
                await scheduleNativeCapture(editor, "send-later", attempt);
                if (owns() && !attempt.dispatched && (editor !== findComposer() || nativeCaptureRaw(editor) !== raw)) {
                    stable = "";
                    stableAt = 0;
                    stableEditor = null;
                    continue;
                }
                return;
            }
            route === currentRouteKey() && inlineNotice(intent.cancelled ? uiText("Diktat-Automatik beendet · Entwurf bleibt erhalten", "Dictation auto-capture cancelled · draft preserved") : uiText("Diktat nicht bestätigt · Entwurf bleibt erhalten", "Dictation not confirmed · draft preserved"));
        } finally {
            for (const type of [ "keydown", "paste", "drop" ]) window.removeEventListener(type, manualEdit, !0);
            dictationIntent === intent && (dictationIntent = null);
            mountInlineQueue();
        }
    }
    function setDictationCaptureVisibility(node, hidden) {
        if (!node || node.hidden === hidden) return;
        hidden && globalThis.__trFeatureHelpV1?.dismiss?.();
        node.hidden = hidden;
    }
    function mountNativeDictationControl(row) {
        if (!row || !settings.nextPromptQueueEnabled || !v19FeatureRoute(currentRouteKey())) {
            dictationLaterButton?.remove();
            dictationLaterButton = null;
            setDictationCaptureVisibility(splitRoot, !1);
            const wasHidden = nativeCaptureButton?.hidden;
            setDictationCaptureVisibility(nativeCaptureButton, !1);
            wasHidden && syncSplitReadiness(findComposer());
            return;
        }
        setDictationCaptureVisibility(splitRoot, !0);
        setDictationCaptureVisibility(nativeCaptureButton, !0);
        nativeCaptureButton?.hasAttribute("aria-keyshortcuts") && nativeCaptureButton.removeAttribute("aria-keyshortcuts");
        nativeCaptureButton && nativeCaptureButton.dataset.ready !== "false" && (nativeCaptureButton.dataset.ready = "false");
        if (!dictationLaterButton?.isConnected || dictationLaterButton.previousElementSibling !== row.finish) {
            dictationLaterButton?.remove();
            const b = document.createElement("button");
            b.type = "button";
            b.id = "tr-dictation-later";
            b.dataset.cgptLbUi = "true";
            b.setAttribute("aria-label", uiText("Diktat später senden", "Transcribe and Send later"));
            b.title = b.getAttribute("aria-label");
            b.append(splitIcon(!1));
            b.addEventListener("click", e => {
                e.isTrusted && !b.disabled && b === dictationLaterButton && captureNativeDictation(row);
            });
            row.finish.parentElement.insertBefore(b, row.finish.nextSibling);
            dictationLaterButton = b;
        }
        const disabled = Boolean(dictationIntent || inlineEdit || nativeEditAcquiring || editJournal() || peerEditLocked());
        dictationLaterButton.disabled !== disabled && (dictationLaterButton.disabled = disabled);
        syncNativeActionColor(dictationLaterButton, row.finish);
        dictationLaterButton.disabled ? coreFeatureHelp(dictationLaterButton, "Warte auf die laufende Aktion.", "Wait for the current action to finish.") : coreFeatureHelp(dictationLaterButton, "Diktat beenden und einplanen.", "Finish dictation and queue the transcript.");
    }
    function queuedAttachmentChips(files, remove) {
        const attachments = document.createElement("div");
        attachments.className = "tr-v19-attachments";
        for (const file of files) {
            const chip = document.createElement("div");
            chip.className = "tr-v19-attachment";
            coreFeatureHelp(chip, "Gespeicherter Anhang.", "Saved attachment.");
            const tile = document.createElement("span");
            tile.className = "tr-v19-image-icon";
            tile.setAttribute("aria-hidden", "true");
            const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            icon.setAttribute("viewBox", "0 0 24 24");
            icon.setAttribute("width", "18");
            icon.setAttribute("height", "18");
            icon.setAttribute("fill", "none");
            icon.setAttribute("stroke", "currentColor");
            icon.setAttribute("stroke-width", "1.7");
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("d", "M4 4h16v16H4z M4 17l5-5 3 3 3-4 5 6 M15 8h.01");
            icon.append(path);
            tile.append(icon);
            const name = document.createElement("span");
            name.className = "tr-v19-attachment-name";
            name.textContent = file.name;
            chip.append(tile, name);
            if (remove) {
                const b = document.createElement("button");
                b.type = "button";
                b.className = "tr-v19-remove-attachment";
                b.textContent = "×";
                b.setAttribute("aria-label", uiText("Anhang entfernen: ", "Remove saved file: ") + file.name);
                b.addEventListener("pointerdown", e => e.preventDefault());
                b.addEventListener("click", event => {
                    event.isTrusted && b.isConnected && remove(file.id);
                });
                chip.append(b);
            }
            attachments.append(chip);
        }
        return attachments;
    }
    function mountInlineQueue(state = getActiveNextPromptQueueState()) {
        if (typeof document.createElement !== "function" || typeof document.createElement("div").replaceChildren !== "function") return;
        if (!controllerIsOwner()) return;
        if (!v19UiRoute(currentRouteKey())) {
            removeComposerModeSurfaces();
            inlineRoot?.remove();
            inlineRoot = null;
            return;
        }
        queueUiDirty = !1;
        lastQueueUiMountAt = Date.now();
        mountInPageSettings();
        const editor = findComposer(), recording = nativeDictationRow(editor), form = queueComposerScope(editor) || recording?.form, route = currentRouteKey();
        if (inlineRoute !== route) {
            releaseInlineGeometry();
            inlineRoot?.remove();
            inlineRoot = null;
            inlineSignature = "";
            inlineOpen = null;
            inlineDrag = null;
            inlineRoute = route;
            inlineEdit?.route !== route && (inlineEdit = null);
        }
        if (inlineEdit && !ownsNativeEdit(editor) && inlineEdit.route === route && !inlineEdit.finishing) {
            const e = inlineEdit, j = editJournal(), raw = nativeCaptureRaw(editor);
            if (editor && nativeDraftRestoreEligible(editor)) if (j?.token !== e.token || editPauseToken(state) !== e.token || [ "saving", "committed", "cancelled" ].includes(j.phase) || raw !== j.edited && (raw || e.editor?.isConnected || !setExactNativeDraft(editor, j.edited))) {
                inlineEdit = null;
                inlineSignature = "";
            } else {
                e.editor = editor;
                inlineSignature = "";
            }
        }
        if (!settings.nextPromptQueueEnabled && inlineEdit) {
            inlineEdit = null;
            inlineSignature = "";
        }
        const editing = ownsNativeEdit(editor), recovery = editJournal()?.route === route;
        settings.nextPromptQueueEnabled && recovery && !editing && maybeRecoverNativeEdit();
        if (form && !editing) {
            for (const n of form.querySelectorAll(".tr-v19-edit-actions,.tr-v19-edit-header")) n.remove();
            form.removeAttribute("data-tr-v19-editing");
        }
        mountComposerModes(form, editor, state);
        mountNativeDictationControl(recording);
        mountRootSchedule(form);
        const items = state.items;
        if (!form?.parentElement || !items.length && !recovery) {
            const returnFocus = inlineRoot?.contains(document.activeElement) && !items.length && !recovery;
            releaseInlineGeometry();
            inlineRoot?.remove();
            inlineRoot = null;
            inlineSignature = "";
            inlineOpen = null;
            returnFocus && editor?.focus();
            alignSettingsLauncher(form);
            return;
        }
        if (!inlineRoot) {
            for (const node of document.querySelectorAll("#" + INLINE_QUEUE_ID + "[data-cgpt-lb-ui]")) node.remove();
            inlineRoot = document.createElement("section");
            inlineRoot.id = INLINE_QUEUE_ID;
            inlineRoot.dataset.cgptLbUi = "true";
            inlineRoot.setAttribute("aria-label", uiText("Warteschlange", "Queued messages"));
        }
        inlineRoot.nextElementSibling !== form && form.parentElement.insertBefore(inlineRoot, form);
        bindInlineGeometry(form);
        const probe = items.length ? createReplyProbe(editor) : null;
        const busy = Boolean(probe && nativeQueueBusy(probe)), blocked = items.some(inlineBlocked);
        const limitReached = items.length > 0 && recoveryNotice()?.type === "max-length";
        const dispatchBlocked = items.some(inlineDispatchBlocked) || limitReached;
        items.length || (inlineOpen = null);
        const expanded = inlineOpen ?? blocked;
        const compact = String(!blocked && !recovery && !deliveryReceiptFailed && !state.pausedForHandoff && items.length > 0);
        inlineRoot.dataset.compact !== compact && (inlineRoot.dataset.compact = compact);
        const peerEditing = peerEditLocked();
        const recoveryJournal = recovery && !editing ? editJournal() : null;
        const recoveryRaw = recoveryJournal ? nativeCaptureRaw(editor) : "";
        const recoveryConflict = Boolean(recoveryJournal && recoveryRaw && recoveryRaw !== recoveryJournal.draft && recoveryRaw !== recoveryJournal.edited);
        const sig = JSON.stringify([ null, Boolean(!1), Boolean(!1), recoveryJournal?.phase, recoveryConflict, Boolean(null), peerEditing, expanded, state.userPaused, state.pausedForHandoff, settings.nextPromptQueueEnabled, busy, settings.languageMode, blocked, dispatchBlocked, void 0, Boolean(deliveryReceiptFailed), editing, recovery, nativeEditAcquiring, ...items.map(x => [ x.id, x.prompt, x.repeatRemaining, inlineBlocked(x), inlineReviewBusy(x.id, Math.max(x.sendPendingAt || 0, 0)), x.sendPendingAt, 0, x.attachments?.map(a => [ a.id, a.name ]), x.attachmentTransferPending, null, !1, 0, !1 ]) ]);
        if (inlineDrag?.route === route && inlineSignature !== sig) return;
        const status = inlineStatus(state, editor, busy, void 0, probe);
        const editControlsPresent = !editing || form.querySelector(".tr-v19-save") && form.querySelector(".tr-v19-edit-cancel") && form.querySelector(".tr-v19-edit-header");
        if (inlineSignature === sig && editControlsPresent) {
            renderInlineStatus(inlineRoot.querySelector(".tr-inline-summary"), status);
            return;
        }
        const nextPreview = displayMentionPrompt(items[0]?.prompt).split(/\r?\n/, 1)[0] || (items[0]?.attachments?.length ? uiText("Nachricht mit Anhang", "Message with attachment") : "");
        const focused = document.activeElement, focusId = focused?.closest?.("[data-queue-id]")?.dataset.queueId, focusClass = focused?.className;
        const focusInside = inlineRoot.contains(focused);
        const focusIndex = [ ...inlineRoot.querySelectorAll(".tr-v19-row") ].findIndex(row => row.dataset.queueId === focusId);
        const invalidCounts = new Map;
        for (const row of inlineRoot.querySelectorAll(".tr-v19-row")) {
            const field = row.querySelector(".tr-v19-count[aria-invalid=true],.tr-v19-count:focus");
            field && invalidCounts.set(row.dataset.queueId, {
                value: field.value,
                count: field.dataset.committedCount,
                prompt: row.querySelector(".tr-v19-preview")?.textContent,
                invalid: field.getAttribute("aria-invalid") === "true"
            });
        }
        inlineSignature = sig;
        inlineRoot.replaceChildren();
        const headline = document.createElement("div");
        headline.className = "tr-v19-headline";
        const count = inlineButton(uiText("Warteschlange erweitern", "Expand queue"), items.length + uiText(" geplant", " queued"), () => {
            inlineOpen = !expanded;
            mountInlineQueue();
        }, !items.length, "tr-v19-expand");
        items.length && count.replaceChildren(nativeQueueIcon(expanded ? "chevronDown" : "chevronUp"));
        items.length && count.setAttribute("aria-expanded", String(expanded));
        const remaining = items.reduce((n, x) => n + x.repeatRemaining, 0) + uiText(" verbleibende Sendungen", " remaining sends");
        coreFeatureHelp(count, expanded ? "Liste ausblenden. Die Automatisierung läuft weiter." : "Alle geplanten Prompts anzeigen.", expanded ? "Hide the prompt list. Automation continues." : "View all scheduled prompts.");
        count.setAttribute("aria-label", items.length + uiText(" geplant", " queued") + " · " + remaining + (items.length ? " · " + (expanded ? uiText("Warteschlange einklappen", "Collapse queue") : uiText("Warteschlange erweitern", "Expand queue")) : ""));
        const summary = createInlineStatus();
        renderInlineStatus(summary, status);
        const pause = inlineButton(state.userPaused ? uiText("Fortsetzen", "Resume queue") : uiText("Pausieren", "Pause queue"), state.userPaused ? "▶" : "Ⅱ", () => {
            if (route !== currentRouteKey() || recovery || editing || nativeEditAcquiring || peerEditLocked()) return;
            inlineSetPause(!readNextPromptQueueState().userPaused, state.userPaused ? "user-resumed" : "user-paused");
            mountInlineQueue();
        }, !settings.nextPromptQueueEnabled || recovery || editing || peerEditing, "tr-v19-pause");
        pause.replaceChildren(nativeQueueIcon(state.userPaused ? "playCircle" : "pauseCircle"));
        pause.setAttribute("aria-pressed", String(state.userPaused));
        queueFeatureHelp(pause, state.userPaused ? "Automatischen Versand in diesem Chat fortsetzen." : "Automatischen Versand pausieren, ohne Prompts zu verlieren.", state.userPaused ? "Resume automatic sends in this conversation." : "Pause automatic sends without losing your prompts.");
        const label = document.createElement("span");
        label.className = "tr-v19-head-preview";
        const queueIcon = document.createElement("span");
        queueIcon.className = "tr-v19-head-icon";
        queueIcon.append(nativeQueueIcon("queue"));
        queueIcon.setAttribute("aria-hidden", "true");
        const boldCount = inlineButton(uiText("Warteschlange umschalten", "Toggle queue"), items.length + uiText(" geplant", " queued"), () => {
            inlineOpen = !expanded;
            mountInlineQueue();
        }, !items.length, "tr-v19-head-count");
        boldCount.setAttribute("aria-expanded", String(expanded));
        coreFeatureHelp(boldCount, "Geplante Prompts und Ausführungsreihenfolge ansehen.", "View and manage your scheduled prompts.");
        const headText = document.createElement("span");
        headText.className = "tr-v19-head-text";
        headText.textContent = nextPreview;
        label.append(boldCount, headText);
        coreFeatureHelp(headText, "Vorschau des nächsten geplanten Prompts.", "Preview of the next scheduled prompt.");
        const clear = inlineButton(uiText("Warteschlange leeren", "Clear queue"), "", () => {
            if (route !== currentRouteKey()) return;
            const snapshot = JSON.stringify(items);
            askQueueConfirmation(clear, uiText("Alle geplanten Nachrichten löschen?", "Clear all queued messages?"), async () => {
                await backgroundQueueSync;
                if (route !== currentRouteKey() || !controllerIsOwner()) return;
                if (JSON.stringify(getActiveNextPromptQueueState().items) !== snapshot) {
                    inlineNotice(uiText("Queue geändert · erneut prüfen", "Queue changed · review again"));
                    return;
                }
                const revision = backgroundQueueRevisions.get(route);
                const response = await backgroundRequest({
                    type: "cgpt-bg-clear-queue",
                    route: route,
                    revision: revision,
                    ids: items.map(i => i.id)
                });
                if (response.ok) {
                    applyImageResponse(route, response);
                    inlineOpen = !1;
                    mountInlineQueue();
                } else {
                    backgroundHydratedRoute = "";
                    hydrateBackgroundQueue();
                    inlineNotice(uiText("Queue geändert · erneut prüfen", "Queue changed · review again"));
                }
            }, inlineRoot);
        }, !items.length || blocked || recovery || editing || peerEditing || state.pausedForHandoff, "tr-v19-clear");
        clear.replaceChildren(nativeQueueIcon("trash"));
        headline.append(queueIcon, label, summary, clear, pause, count);
        headline.hidden = !items.length;
        inlineRoot.append(headline);
        const list = document.createElement("div");
        list.className = "tr-v19-list";
        for (const [index, item] of items.entries()) {
            if (!expanded) continue;
            const row = document.createElement("div");
            row.className = "tr-v19-row";
            row.dataset.queueId = item.id;
            const locked = inlineBlocked(item) || state.pausedForHandoff || editing || recovery || peerEditing;
            const safe = fn => () => {
                inlineItemSafe(item, index) && fn();
            };
            const grip = inlineButton(uiText("Ziehen zum Sortieren", "Drag to reorder"), "⠿", () => {}, locked, "tr-v19-grip");
            grip.draggable = !locked;
            grip.addEventListener("keydown", e => {
                if (e.altKey && [ "ArrowUp", "ArrowDown" ].includes(e.key)) {
                    e.preventDefault();
                    inlineReorder(item, index, index + (e.key === "ArrowUp" ? -1 : 1));
                }
            });
            grip.addEventListener("dragstart", e => {
                if (!inlineItemSafe(item, index)) {
                    e.preventDefault();
                    return;
                }
                inlineDrag = {
                    route: route,
                    item: item,
                    index: index
                };
                e.dataTransfer.setData("text/plain", item.id);
                e.dataTransfer.effectAllowed = "move";
            });
            const clearGap = () => inlineRoot?.querySelectorAll("[data-tr-drop]").forEach(n => n.removeAttribute("data-tr-drop"));
            grip.addEventListener("dragend", () => {
                inlineDrag = null;
                clearGap();
                mountInlineQueue();
            });
            const dropAfter = e => e.clientY >= row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2;
            row.addEventListener("dragover", e => {
                if (inlineDrag?.route === route && !locked) {
                    e.preventDefault();
                    clearGap();
                    row.dataset.trDrop = dropAfter(e) ? "after" : "before";
                }
            });
            row.addEventListener("dragleave", e => {
                row.contains(e.relatedTarget) || row.removeAttribute("data-tr-drop");
            });
            row.addEventListener("drop", e => {
                e.preventDefault();
                const d = inlineDrag, after = dropAfter(e);
                inlineDrag = null;
                clearGap();
                if (d?.route === currentRouteKey() && !locked && inlineItemSafe(item, index)) {
                    const gap = index + (after ? 1 : 0), target = gap - (d.index < gap ? 1 : 0);
                    inlineReorder(d.item, d.index, target);
                }
            });
            const display = displayMentionPrompt(item.prompt) || uiText("Nachricht mit Anhang", "Message with attachment");
            const preview = inlineButton(display, display, () => void beginNativeEdit(item, index), locked, "tr-v19-preview");
            let message = preview;
            if (imageItem(item)) {
                row.classList.add("tr-v19-image-row");
                message = document.createElement("div");
                message.className = "tr-v19-message";
                message.append(preview);
                const attachments = queuedAttachmentChips(item.attachments);
                message.append(attachments);
            }
            const actions = document.createElement("div");
            actions.className = "tr-v19-actions";
            const stepper = document.createElement("div");
            stepper.className = "tr-v19-stepper";
            const arrows = document.createElement("div");
            arrows.className = "tr-v19-arrows";
            const repeat = n => {
                if (Number.isInteger(n) && n >= 1 && n <= 50 && inlineItemSafe(item, index)) {
                    updateRepeatCount(item.id, n);
                    mountInlineQueue();
                }
            };
            arrows.append(inlineButton(uiText("Wiederholung erhöhen", "Increase repeats"), "⌃", () => repeat(item.repeatRemaining + 1), locked || item.repeatRemaining >= 50, "tr-v19-up"), inlineButton(uiText("Wiederholung verringern", "Decrease repeats"), "⌄", () => repeat(item.repeatRemaining - 1), locked || item.repeatRemaining <= 1, "tr-v19-down"));
            const number = document.createElement("input");
            number.type = "text";
            number.inputMode = "numeric";
            number.className = "tr-v19-count";
            number.value = String(item.repeatRemaining);
            number.setAttribute("aria-label", uiText("Verbleibende Wiederholungen 1 bis 50", "Remaining repeats 1 to 50"));
            number.disabled = locked;
            number.dataset.committedCount = String(item.repeatRemaining);
            queueFeatureHelp(number, "Noch " + item.repeatRemaining + " Ausführungen. Anzahl zwischen 1 und 50 einstellen.", item.repeatRemaining + " remaining executions. Set a count from 1 to 50.");
            const up = arrows.children[0], down = arrows.children[1];
            if (locked) {
                queueFeatureHelp(up, "", "");
                queueFeatureHelp(down, "", "");
            } else {
                coreFeatureHelp(up, item.repeatRemaining >= 50 ? "Maximal 50 Ausführungen pro geplantem Prompt." : "Eine weitere Ausführung hinzufügen.", item.repeatRemaining >= 50 ? "Maximum of 50 executions per scheduled prompt." : "Add one more execution.");
                coreFeatureHelp(down, item.repeatRemaining <= 1 ? "Mindestens eine verbleibende Ausführung." : "Eine verbleibende Ausführung entfernen.", item.repeatRemaining <= 1 ? "At least one remaining execution." : "Remove one remaining execution.");
            }
            number.setAttribute("role", "spinbutton");
            number.setAttribute("aria-valuemin", "1");
            number.setAttribute("aria-valuemax", String(50));
            number.setAttribute("aria-valuenow", String(item.repeatRemaining));
            number.addEventListener("focus", () => number.select());
            const invalid = invalidCounts.get(item.id);
            if (invalid && invalid.count === number.dataset.committedCount && invalid.prompt === display) {
                number.value = invalid.value;
                number.setAttribute("aria-invalid", String(invalid.invalid));
            }
            const valid = () => /^\d+$/.test(number.value) && Number(number.value) >= 1 && Number(number.value) <= 50;
            const commit = () => {
                if (!valid()) {
                    number.setAttribute("aria-invalid", "true");
                    return;
                }
                number.removeAttribute("aria-invalid");
                Number(number.value) !== item.repeatRemaining && repeat(Number(number.value));
            };
            number.addEventListener("input", () => number.setAttribute("aria-invalid", String(!valid())));
            number.addEventListener("blur", commit);
            number.addEventListener("keydown", e => {
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                    e.preventDefault();
                    repeat(item.repeatRemaining + (e.key === "ArrowUp" ? 1 : -1));
                } else if (e.key === "Enter") {
                    e.preventDefault();
                    const accepted = valid();
                    commit();
                    accepted && editor?.focus();
                } else if (e.key === "Escape") {
                    number.value = String(item.repeatRemaining);
                    number.removeAttribute("aria-invalid");
                    number.blur();
                }
            });
            const countWrap = document.createElement("div");
            countWrap.className = "tr-v19-count-wrap";
            const countLabel = document.createElement("span");
            countLabel.className = "tr-v19-count-label";
            countLabel.textContent = "×";
            countLabel.setAttribute("aria-hidden", "true");
            countWrap.append(number, countLabel);
            stepper.append(countWrap, arrows);
            const sendLocked = dispatchBlocked || state.pausedForHandoff || editing || recovery || peerEditing || state.userPaused || !settings.nextPromptQueueEnabled;
            const send = inlineButton(busy ? uiText("Aktuelle Antwort stoppen und senden", "Stop current reply and send") : uiText("Jetzt senden", "Send now"), busy ? uiText("Steuern", "Steer") : uiText("Jetzt senden", "Send now"), () => {
                const live = readNextPromptQueueState();
                if (live.items[index]?.id !== item.id || live.items[index]?.prompt !== item.prompt || live.items[index]?.repeatRemaining !== item.repeatRemaining || live.items.some(inlineDispatchBlocked) || peerEditLocked() || editJournal()) return;
                const e = findComposer();
                if (nativeCaptureRaw(e).trim() && !manualQueueDraftMatches(item, e)) {
                    inlineNotice(uiText("Zuerst Entwurf senden oder einplanen", "Send or schedule your draft first"));
                    return;
                }
                if (!nativeCaptureEligible(e) || readNextPromptQueueState().userPaused || readNextPromptQueueState().items.some(inlineDispatchBlocked)) {
                    inlineNotice(uiText("Queue pausiert oder Versand läuft", "Queue paused or send in progress"));
                    return;
                }
                sendQueuedPromptNow(item.id);
            }, sendLocked, "tr-v19-send");
            const uncertain = Boolean(item.sendPendingAt || item.attachmentTransferPending);
            const discardUncertain = () => askQueueConfirmation(remove, uiText("Diesen Eintrag entfernen? Er wird nicht erneut gesendet.", "Remove this item? It will not be sent again."), () => {
                const live = getActiveNextPromptQueueState().items.find(i => i.id === item.id);
                live && live.sendPendingAt === item.sendPendingAt && Boolean(live.attachmentTransferPending) === Boolean(item.attachmentTransferPending) && reviewUnconfirmedSend(item.id, !0);
            }, inlineRoot);
            const remove = inlineButton(uiText("Entfernen", "Delete queued message"), "⌫", uncertain ? discardUncertain : safe(() => {
                removeQueuedPrompt(item.id, item.routeKey);
                mountInlineQueue();
            }), uncertain ? imageCaptureFlight || inlineReviewBusy(item.id, Math.max(item.sendPendingAt || 0, 0)) || !backgroundQueueEnabledFor(route) || editing || recovery || peerEditing || state.pausedForHandoff : locked, "tr-v19-remove");
            uncertain && coreFeatureHelp(remove, "Eintrag entfernen, ohne erneut zu senden.", "Remove this item without resending.");
            const edit = inlineButton(imageItem(item) ? uiText("Text und Anhänge bearbeiten", "Edit message and attachments") : uiText("Bearbeiten", "Edit queued message"), "✎", () => void beginNativeEdit(item, index), locked, "tr-v19-edit");
            queueFeatureHelp(send, busy ? "Aktuelle Antwort stoppen und diesen Prompt senden." : "Diesen geplanten Prompt jetzt senden, sobald es sicher ist.", busy ? "Stop the current reply and send this prompt." : "Send this scheduled prompt now, when safe.");
            actions.append(stepper, edit, send, remove);
            const meta = document.createElement("span");
            meta.className = "tr-v19-meta";
            const schedule = document.createElement("span");
            schedule.className = "tr-v19-schedule";
            schedule.textContent = uiText("Nach Antwort", "After reply");
            coreFeatureHelp(schedule, "Senden, nachdem ChatGPT seine aktuelle Antwort beendet hat.", "Send after ChatGPT finishes its current reply.");
            meta.append(schedule);
            row.append(grip, message, meta, actions);
            list.append(row);
            if (item.attachmentTransferPending) {
                const pending = inlineButton(uiText("Übertragung prüfen", "Review transfer"), uiText("Nur bestätigen, wenn der Anhang nicht bereits gesendet wurde", "Confirm only if the attachment was not already sent"), () => askQueueConfirmation(pending, uiText("Nur fortsetzen, wenn die ursprüngliche Nachricht NICHT gesendet wurde und keine Anhänge mehr im Composer liegen.", "Continue only if the original message was NOT sent and no attachments remain in the composer."), () => void finishImageTransfer(item, !0), inlineRoot), !1, "tr-v19-review");
                list.append(pending);
            }
        }
        inlineRoot.append(list);
        const unresolved = items.find(i => i.sendPendingAt || 0);
        if (unresolved) {
            const pendingAt = Math.max(unresolved.sendPendingAt || 0, 0);
            const review = document.createElement("div");
            review.className = "tr-v19-edit-recovery";
            const label = document.createElement("span");
            label.textContent = uiText("Versand prüfen", "Review send");
            review.append(label);
            const locked = inlineReviewBusy(unresolved.id, pendingAt) || editing || recovery || peerEditing || state.pausedForHandoff || !backgroundQueueEnabledFor(route);
            const retry = inlineButton(uiText("Versand zurücksetzen", "Reset send"), uiText("Zurücksetzen", "Reset"), () => askQueueConfirmation(retry, uiText("Nur zurücksetzen, wenn die Nachricht nicht gesendet wurde. Sonst kann sie doppelt gesendet werden. Die Queue bleibt pausiert.", "Reset only if the message was NOT sent. Otherwise it may be sent twice. The queue stays paused."), () => reviewUnconfirmedSend(unresolved.id, !1, pendingAt), inlineRoot), locked || Boolean(void 0) || unresolved.attachmentTransferPending, "tr-v19-review-reset");
            const skip = inlineButton(uiText("Unbestätigten Eintrag überspringen", "Skip unconfirmed item"), uiText("Überspringen", "Skip"), () => askQueueConfirmation(skip, uiText("Diesen Eintrag inklusive Wiederholungen entfernen? Die übrige Queue bleibt erhalten.", "Remove this item including its repeats? The remaining queue is preserved."), () => reviewUnconfirmedSend(unresolved.id, !0, pendingAt), inlineRoot), locked, "tr-v19-review-skip");
            review.append(retry, skip);
            inlineRoot.append(review);
        }
        const notice = document.createElement("div");
        notice.className = "tr-inline-notice";
        notice.hidden = !0;
        notice.setAttribute("role", "status");
        inlineRoot.append(notice);
        if (recovery && !editing && !nativeEditAcquiring) {
            const j = recoveryJournal;
            const bar = document.createElement("div");
            bar.className = "tr-v19-edit-recovery tr-v19-edit-actions";
            const label = document.createElement("span");
            label.textContent = uiText("Geplante Nachricht bearbeiten", "Editing queued message");
            bar.append(label);
            const cancel = inlineButton(uiText("Abbrechen", "Cancel edit"), uiText("Abbrechen", "Cancel"), () => {
                const liveJournal=editJournal(),liveEditor=findComposer(),liveRaw=nativeCaptureRaw(liveEditor);
                const conflict=Boolean(liveJournal && liveRaw && liveRaw!==liveJournal.edited && liveRaw!==liveJournal.draft);
                void recoverNativeDraft(!1, conflict || !nativeDraftRestoreEligible(liveEditor));
            }, !1, "tr-v19-edit-cancel");
            coreFeatureHelp(cancel, recoveryConflict ? "Bearbeitung beenden und aktuellen Entwurf behalten." : "Bearbeitung beenden und ursprünglichen Entwurf wiederherstellen.", recoveryConflict ? "End edit and keep the current draft." : "End edit and restore the original draft.");
            const save = inlineButton(uiText("Speichern", "Save edit"), uiText("Speichern", "Save"), async () => {
                const liveJournal=editJournal(),liveRaw=nativeCaptureRaw(findComposer());
                const conflict=Boolean(liveJournal && liveRaw && liveRaw!==liveJournal.edited && liveRaw!==liveJournal.draft);
                await resumeInterruptedNativeEdit(conflict) && await finishNativeEdit(!0);
            }, [ "saving", "committed", "cancelled" ].includes(j?.phase), "tr-v19-save");
            bar.append(cancel, save);
            inlineRoot.append(bar);
        }
        for (const n of form.querySelectorAll(".tr-v19-edit-actions,.tr-v19-edit-header")) n.remove();
        if (editing) {
            form.setAttribute("data-tr-v19-editing", "true");
            const header = document.createElement("div");
            header.className = "tr-v19-edit-header";
            header.dataset.cgptLbUi = "true";
            const label = document.createElement("span");
            label.textContent = uiText("Geplante Nachricht bearbeiten", "Editing queued message");
            header.append(label);
            const retained = remainingEditAttachments(inlineEdit);
            if (retained.length) {
                const editingSession = inlineEdit;
                const files = queuedAttachmentChips(retained, id => stageRemoveEditAttachment(editingSession, id));
                files.classList.add("tr-v19-edit-attachments");
                files.setAttribute("aria-label", uiText("Gespeicherte Anhänge", "Saved attachments"));
                header.append(files);
            }
            editor.parentElement.insertBefore(header, editor);
            const bar = document.createElement("div");
            bar.className = "tr-v19-edit-actions";
            bar.dataset.cgptLbUi = "true";
            bar.append(inlineButton(uiText("Abbrechen", "Cancel edit"), uiText("Abbrechen", "Cancel"), () => void finishNativeEdit(!1), !1, "tr-v19-edit-cancel"), inlineButton(uiText("Speichern", "Save edit"), uiText("Speichern", "Save"), () => void finishNativeEdit(!0), !1, "tr-v19-save"));
            form.append(bar);
            editor.focus();
        }
        if (focusInside && !editing && typeof focusClass === "string" && /^tr-v19-[a-z]+$/.test(focusClass)) {
            const rows = [ ...list.querySelectorAll(".tr-v19-row") ];
            const target = focusId ? rows.find(x => x.dataset.queueId === focusId) || rows[Math.min(Math.max(0, focusIndex), rows.length - 1)] : headline;
            let control = target?.querySelector("." + focusClass);
            control?.disabled && (control = target?.querySelector(".tr-v19-count:not(:disabled),.tr-v19-pause:not(:disabled)"));
            control && !control.disabled ? control.focus() : !editing && focusId && editor?.focus();
        }
        alignSettingsLauncher(form);
    }
    Object.freeze({
        adaptive: !0,
        engineering: !0,
        research: !0,
        product: !0,
        writing: !0,
        business: !0,
        custom: !0
    });
    Object.freeze({
        kickoff: !0,
        steer: !0,
        continue: !0
    });
    function v19FeatureRoute(route) {
        return BACKGROUND_ROUTE_RE.test(route) && route === currentRouteKey() && new URLSearchParams(location.search).get("temporary-chat") !== "true";
    }
    function v19RootRoute(route) {
        return route === currentRouteKey() && route === location.origin + "/" && new URLSearchParams(location.search).get("temporary-chat") !== "true";
    }
    function v19UiRoute(route) {
        return v19FeatureRoute(route) || v19RootRoute(route);
    }
    const ROOT_SCHEDULE_KEY = "trV19.rootSchedule.v1";
    let rootScheduleOwner = null, rootScheduleTimer = 0, rootScheduleFlight = !1, rootSchedulePanel = null;
    let rootAttachmentSchedule = null;
    function readRootSchedule() {
        try {
            const r = JSON.parse(sessionStorage.getItem(ROOT_SCHEDULE_KEY) || "null");
            if (r?.origin === location.origin && typeof r.id === "string" && typeof r.text === "string" && (r.attachments === void 0 || Array.isArray(r.attachments) && r.attachments.length > 0 && r.attachments.length <= 10 && r.attachments.every(f => f && typeof f.name === "string" && f.name.length <= 255 && typeof f.type === "string" && Number.isFinite(f.size) && f.size >= 0)) && (r.text.trim() || r.attachments?.length) && r.text.length <= 48e3 && [ "queued", "attempted" ].includes(r.phase)) return r;
        } catch {}
        return null;
    }
    function writeRootSchedule(r) {
        try {
            sessionStorage.setItem(ROOT_SCHEDULE_KEY, JSON.stringify(r));
            const saved = readRootSchedule();
            return saved?.id === r.id && saved.phase === r.phase;
        } catch {
            return !1;
        }
    }
    function stopRootSchedule() {
        rootScheduleTimer && window.clearTimeout(rootScheduleTimer);
        rootScheduleTimer = 0;
        rootScheduleOwner = null;
        rootAttachmentSchedule = null;
    }
    function clearRootSchedule(id) {
        if (readRootSchedule()?.id !== id) return;
        stopRootSchedule();
        try {
            sessionStorage.removeItem(ROOT_SCHEDULE_KEY);
        } catch {}
        rootSchedulePanel?.remove();
        rootSchedulePanel = null;
    }
    function mountRootSchedule(form) {
        const r = v19RootRoute(currentRouteKey()) ? readRootSchedule() : null;
        if (!r || !form?.parentElement) {
            rootSchedulePanel?.remove();
            rootSchedulePanel = null;
            return;
        }
        if (!rootSchedulePanel?.isConnected) {
            rootSchedulePanel = document.createElement("section");
            rootSchedulePanel.id = "tr-root-scheduled";
            rootSchedulePanel.dataset.cgptLbUi = "true";
            const status = document.createElement("span");
            status.setAttribute("role", "status");
            const button = document.createElement("button");
            button.type = "button";
            button.addEventListener("click", event => {
                if (!event.isTrusted || !controllerIsOwner() || rootScheduleFlight) return;
                const pending = readRootSchedule(), editor = findComposer();
                if (!pending || !v19RootRoute(currentRouteKey())) return;
                if (pending.phase === "attempted" || pending.attachments) {
                    clearRootSchedule(pending.id);
                    return;
                }
                if (!nativeDraftRestoreEligible(editor) || nativeCaptureRaw(editor).trim() && nativeCaptureRaw(editor) !== pending.text) {
                    inlineNotice("Clear the current draft to restore the scheduled first message");
                    return;
                }
                (nativeCaptureRaw(editor) === pending.text || setExactNativeDraft(editor, pending.text)) && clearRootSchedule(pending.id);
            });
            rootSchedulePanel.append(status, button);
        }
        rootSchedulePanel.parentElement === form.parentElement && rootSchedulePanel.nextSibling === form || form.parentElement.insertBefore(rootSchedulePanel, form);
        const status = r.phase === "attempted" ? uiText("Erste Sendung unbestätigt", "First send awaiting confirmation") : rootScheduleOwner === r.id ? uiText("Erste Nachricht eingeplant", "First message scheduled") : uiText("Erste Nachricht pausiert", "First message paused");
        const text = status + " · " + (r.attachments ? r.attachments.map(f => f.name).join(", ").slice(0, 80) + " · " + (rootAttachmentSchedule?.id === r.id ? uiText("Anhänge bleiben im Eingabefeld", "Attachments stay in composer") : uiText("Anhänge prüfen · keine automatische Wiederholung", "Review attachments · no automatic retry")) : displayMentionPrompt(r.text).slice(0, 80));
        rootSchedulePanel.firstChild.textContent !== text && (rootSchedulePanel.firstChild.textContent = text);
        const label = r.phase === "attempted" ? uiText("Ausblenden", "Dismiss") : r.attachments ? uiText("Planung abbrechen", "Cancel schedule") : uiText("Entwurf wiederherstellen", "Restore draft");
        rootSchedulePanel.lastChild.textContent !== label && (rootSchedulePanel.lastChild.textContent = label);
        rootSchedulePanel.lastChild.disabled = rootScheduleFlight;
    }
    function armRootSchedule(delay) {
        rootScheduleTimer && window.clearTimeout(rootScheduleTimer);
        rootScheduleTimer = window.setTimeout(() => {
            rootScheduleTimer = 0;
            dispatchRootSchedule();
        }, delay);
    }
    function captureRootSchedule(editor, expected, route, text) {
        if (readRootSchedule()) {
            inlineNotice("First message already scheduled · restore or review it first");
            return;
        }
        if (!v19RootRoute(route) || !nativeCaptureEligible(editor) || queryMessageTurns().length || !text.trim() || text.length > 48e3) {
            inlineNotice("First message not ready · draft preserved");
            return;
        }
        const r = {
            id: queueActionId(),
            origin: location.origin,
            text: text,
            config: null,
            phase: "queued",
            at: Date.now()
        };
        if (!writeRootSchedule(r)) {
            inlineNotice("First message could not be saved · draft preserved");
            return;
        }
        if (!setExactNativeDraft(editor, "")) {
            stopRootSchedule();
            mountRootSchedule(editor.closest("form"));
            return;
        }
        rootScheduleOwner = r.id;
        mountRootSchedule(editor.closest("form"));
        const state = getActiveNextPromptQueueState();
        const delay = (state.modeConfigured, Math.max(1e3, clampPlanAWaitSeconds(state.planAWaitSeconds) * 1e3));
        armRootSchedule(delay);
    }
    function rootAttachmentAllowed(route) {
        return v19RootRoute(route) && !0;
    }
    function captureRootAttachmentSchedule(editor, expected, route, prompt) {
        if (readRootSchedule()) {
            inlineNotice("First message already scheduled · cancel or review it first");
            return;
        }
        if (!rootAttachmentAllowed(route) || !imageEligible(editor) || nativeCaptureRaw(editor) !== expected || queryMessageTurns().length || prompt.length > 48e3) {
            inlineNotice("First attachment not ready · draft preserved");
            return;
        }
        const d = imageDraft, files = d.files.slice(), buttons = imageButtons(editor.closest("form"));
        const r = {
            id: queueActionId(),
            origin: location.origin,
            text: prompt,
            attachments: files.map(f => ({
                name: f.name,
                type: f.type,
                size: f.size
            })),
            config: null,
            phase: "queued",
            at: Date.now()
        };
        if (!writeRootSchedule(r)) {
            inlineNotice("First message could not be saved · draft preserved");
            return;
        }
        rootAttachmentSchedule = {
            id: r.id,
            editor: editor,
            draft: d,
            files: files,
            buttons: buttons,
            expected: expected,
            prompt: prompt,
            at: r.at,
            metadata: JSON.stringify(r.attachments)
        };
        rootScheduleOwner = r.id;
        mountRootSchedule(editor.closest("form"));
        const state = getActiveNextPromptQueueState();
        armRootSchedule((state.modeConfigured, Math.max(1e3, clampPlanAWaitSeconds(state.planAWaitSeconds) * 1e3)));
    }
    function safeRootAttachmentDispatch(r, w, expected) {
        const editor = w?.editor, form = editor?.closest("form");
        return Boolean(r && w && rootAttachmentSchedule === w && rootScheduleOwner === r.id && w.id === r.id && r.text === w.prompt && r.at === w.at && JSON.stringify(r.attachments) === w.metadata && JSON.stringify(null) === JSON.stringify(r.config) && settings.nextPromptQueueEnabled && controllerIsOwner() && rootAttachmentAllowed(currentRouteKey()) && isDestinationConversationReady() && editor === findComposer() && imageDraft === w.draft && imageReady(editor) && !imageCaptureFlight && !imageReplay && !unsupportedDraftNode(editor) && nativeCaptureRaw(editor) === expected && !queryMessageTurns().length && !findHourlyStopButton() && !hasRateLimitNotice() && !nativeDictationRow(editor) && !plainCaptureFlight && !requestedCapture && !imageTransferPending(getActiveNextPromptQueueState()) && w.files.length === w.draft.files.length && w.files.every((f, i) => f === w.draft.files[i]) && imageButtons(form).every((b, i) => b === w.buttons[i]) && imageButtons(form).length === w.buttons.length);
    }
    async function dispatchRootAttachmentSchedule(r) {
        const w = rootAttachmentSchedule, editor = w?.editor;
        const pause = () => {
            stopRootSchedule();
            mountRootSchedule(findComposer()?.closest("form"));
            inlineNotice("First attachment changed or not ready · schedule paused, review draft");
        };
        if (!safeRootAttachmentDispatch(r, w, w?.expected)) {
            pause();
            return;
        }
        rootScheduleFlight = !0;
        try {
            if (w.expected !== r.text && !setExactNativeDraft(editor, r.text)) {
                pause();
                return;
            }
            if (!safeRootAttachmentDispatch(r, w, r.text)) {
                pause();
                return;
            }
            let button = null;
            for (let i = 0; i < 12 && safeRootAttachmentDispatch(r, w, r.text); i++) {
                button = findSendButton(editor);
                if (button) break;
                await new Promise(resolve => window.setTimeout(resolve, 50));
            }
            if (!button || !safeRootAttachmentDispatch(r, w, r.text)) {
                pause();
                return;
            }
            if (!writeRootSchedule({
                ...r,
                phase: "attempted"
            })) {
                pause();
                return;
            }
            newChatSubmitWitness = {
                text: r.text,
                at: Date.now(),
                origin: location.origin,
                config: null,
                rootScheduledId: r.id,
                baselineUserIdentities: [],
                rootAttachments: r.attachments
            };
            if (!clickSendButton(button, null, r.id)) {
                stopRootSchedule();
                inlineNotice("First attachment send unconfirmed · review before retry");
            }
        } finally {
            rootScheduleFlight = !1;
            v19RootRoute(currentRouteKey()) && mountRootSchedule(findComposer()?.closest("form"));
        }
    }
    async function dispatchRootSchedule() {
        const r = readRootSchedule(), route = currentRouteKey();
        if (!r || r.phase !== "queued" || r.id !== rootScheduleOwner || !v19RootRoute(route) || !controllerIsOwner() || rootScheduleFlight) return;
        const editor = findComposer();
        if (r.attachments) {
            await dispatchRootAttachmentSchedule(r);
            return;
        }
        if (!settings.nextPromptQueueEnabled || JSON.stringify(null) !== JSON.stringify(r.config)) {
            stopRootSchedule();
            mountRootSchedule(editor?.closest("form"));
            return;
        }
        if (!editor || !nativeDraftRestoreEligible(editor) || nativeCaptureRaw(editor).trim() || queryMessageTurns().length || findHourlyStopButton() || hasRateLimitNotice() || plainCaptureFlight || requestedCapture) {
            if (Date.now() - r.at < 12e4) armRootSchedule(500); else {
                stopRootSchedule();
                mountRootSchedule(editor?.closest("form"));
            }
            return;
        }
        rootScheduleFlight = !0;
        try {
            if (!setExactNativeDraft(editor, r.text)) {
                stopRootSchedule();
                return;
            }
            if (!writeRootSchedule({
                ...r,
                phase: "attempted"
            })) {
                stopRootSchedule();
                return;
            }
            let button = null;
            const safe = () => v19RootRoute(route) && controllerIsOwner() && editor === findComposer() && nativeDraftRestoreEligible(editor) && nativeCaptureRaw(editor) === r.text && !queryMessageTurns().length && !findHourlyStopButton() && !hasRateLimitNotice();
            for (let i = 0; i < 12 && safe(); i++) {
                button = findSendButton(editor);
                if (button) break;
                await new Promise(resolve => window.setTimeout(resolve, 50));
            }
            if (!button || !safe()) {
                writeRootSchedule(r);
                stopRootSchedule();
                return;
            }
            newChatSubmitWitness = {
                text: compactQueueText(r.text),
                at: Date.now(),
                origin: location.origin,
                config: null,
                rootScheduledId: r.id,
                baselineUserIdentities: []
            };
            clickSendButton(button);
        } finally {
            rootScheduleFlight = !1;
            v19RootRoute(route) && mountRootSchedule(findComposer()?.closest("form"));
        }
    }
    function rootSubmitMatches(turn, w) {
        return w.rootAttachments ? imageTurnMatches({
            attachments: w.rootAttachments,
            prompt: w.text
        }, turn) : replyUserMatches(turn, w.text);
    }
    let plainCaptureFlight = !1;
    const queueActionId = () => "queue-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 14);
    let composerModesAt = 0, composerModesSignature = "", captureRouteEpoch = 0;
    let splitRoot = null;
    function removeComposerModeSurfaces() {
        splitRoot?.remove();
        nativeCaptureButton?.remove();
        splitRoot = null;
        nativeCaptureButton = null;
        for (const n of document.querySelectorAll("#tr-native-split,#tr-native-capture,#tr-v19-capture-hint")) n.remove();
        composerModesSignature = "";
    }
    function mountComposerModes(form, editor = findComposer(), queueState) {
        if (!form?.parentElement || !settings.nextPromptQueueEnabled || !controllerIsOwner() || !v19UiRoute(currentRouteKey()) || nativeChatGPTConsentVisible() || ownsNativeEdit(editor) || form.getAttribute("data-tr-v19-editing") === "true") {
            removeComposerModeSurfaces();
            return;
        }
        mountNativeCaptureButton(editor, form, queueState);
    }
    const nativeCapturedDrafts = new WeakMap;
    function imageItem(i) {
        return Array.isArray(i?.attachments) && i.attachments.length > 0;
    }
    let imageDraft = null, imageCaptureFlight = !1, imageReplay = null, imageReceiptWitness = null;
    function imageScope(editor) {
        const form = editor?.closest?.("form");
        const bottom = form?.closest?.("#thread-bottom");
        if (bottom) {
            const editors = [ ...bottom.querySelectorAll('#prompt-textarea,[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]') ].filter(n => !isExtensionUi(n) && !isFallbackComposer(n) && isRenderedInteractive(n));
            if (editors.length === 1 && editors[0] === editor) return bottom;
        }
        return form?.closest?.('[data-testid="composer-container"],[data-testid="composer"]') || form;
    }
    const attachmentSelector = '[data-composer-attachments] .composer-attachment-surface[aria-haspopup="dialog"],[data-testid*="attachment" i],[data-testid*="file-preview" i],[data-testid*="file-chip" i],[data-testid*="image-preview" i],[data-testid*="uploading" i],[data-testid*="upload-error" i]';
    function isWritingAssistantUi(node) {
        return Boolean(node?.closest?.("grammarly-extension,grammarly-desktop-integration,grammarly-editor-plugin,[data-grammarly-part],[data-grammarly-shadow-root]"));
    }
    function isNativeEditorDecoration(node, editor) {
        if (!node || !editor?.contains(node)) return !1;
        const assistant = node.closest?.("grammarly-extension,grammarly-desktop-integration,grammarly-editor-plugin,[data-grammarly-part],[data-grammarly-shadow-root]");
        if (assistant && editor.contains(assistant) && !String(assistant.innerText ?? assistant.textContent ?? "").trim()) return !0;
        if (!editor.matches?.(".ProseMirror,[data-composer-markdown]")) return !1;
        if (node.matches?.('img.ProseMirror-separator[alt=""]') && !node.getAttribute("src") && !node.hasAttribute("data-mention")) return !0;
        return Boolean(node.matches?.('span.ProseMirror-widget[contenteditable="false"][aria-hidden="true"]') && !node.childNodes.length && !node.hasAttribute("data-mention") && !node.hasAttribute("data-testid") && !node.hasAttribute("title") && !node.hasAttribute("aria-label"));
    }
    function nonComposerAttachmentSurface(node) {
        return Boolean(node?.closest?.('[data-cgpt-lb-ui],#tr-inline-composer-queue,[data-message-author-role],[data-testid^="conversation-turn"],[role="dialog"],dialog,[role="menu"]') || isWritingAssistantUi(node));
    }
    function imageNativeNodes(editor) {
        const scope = imageScope(editor);
        return Array.from(scope?.querySelectorAll?.(attachmentSelector + ",img") || []).filter(n => {
            if (nonComposerAttachmentSurface(n) || isNativeEditorDecoration(n, editor) || n.closest(APP_MENTION_SELECTOR) || !isRenderedInteractive(n)) return !1;
            if (n.tagName === "IMG" || n.matches('[data-composer-attachments] .composer-attachment-surface[aria-haspopup="dialog"]')) return !0;
            const id = n.getAttribute("data-testid") || "";
            return /(?:preview|chip|uploading|upload-error)/i.test(id) || /attachment/i.test(id) && !/(?:button|menu|container|list|remove|delete|add|attach-file)/i.test(id) && !!n.childElementCount;
        });
    }
    function attachmentScopeForForm(form) {
        const editors = Array.from(form?.querySelectorAll?.('#prompt-textarea,[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]') || []).filter(e => !isExtensionUi(e) && !isFallbackComposer(e) && isRenderedInteractive(e)).sort((a, b) => composerPriority(b) - composerPriority(a));
        return imageScope(editors[0]) || form;
    }
    function imageButtons(form) {
        const scope = attachmentScopeForForm(form);
        return Array.from(scope?.querySelectorAll?.('button,[role="button"]') || []).filter(b => {
            if (nonComposerAttachmentSurface(b) || !isRenderedInteractive(b)) return !1;
            const card = b.closest('[data-composer-attachments] .composer-attachment-surface[aria-haspopup="dialog"]');
            if (card) {
                if (b === card || b.tagName !== "BUTTON" || b.disabled) return !1;
                const glyph = 'svg use[href$="#codex-icon-xmark-md-light-12"],svg use[href$="#codex-icon-x-light-20"],svg use[href$="#codex-icon-xmark-light-20"],svg use[href$="#codex-icon-close-light-20"]';
                const actions = [ ...card.querySelectorAll("button") ].filter(n => n.querySelector(glyph));
                return actions.length === 1 && actions[0] === b;
            }
            const action = b.getAttribute("data-action"), test = b.getAttribute("data-testid");
            if ([ "remove-attachment", "remove-file", "delete-attachment" ].includes(action) || [ "remove-attachment", "remove-file", "attachment-remove-button", "file-remove-button" ].includes(test)) return !0;
            const closeGlyph = b.querySelector('svg use[href$="#codex-icon-x-light-20"],svg use[href$="#codex-icon-xmark-light-20"],svg use[href$="#codex-icon-close-light-20"]');
            if (closeGlyph) for (let card = b.parentElement, depth = 0; card && card !== scope && card !== form && depth < 3; card = card.parentElement, 
            depth++) {
                if (card.contains(form) || card.querySelector('[contenteditable="true"],textarea,input[type="file"]')) break;
                if (card.matches(attachmentSelector) || card.querySelector('img[src^="blob:"],img[src^="data:image/"]')) {
                    if (card.querySelectorAll('button,[role="button"]').length === 1) return !0;
                    break;
                }
            }
            const label = [ b.getAttribute("aria-label"), b.getAttribute("title"), b.getAttribute("data-tooltip"), b.getAttribute("data-testid") ].filter(Boolean).join(" ");
            if (/(?:remove|delete|clear)[\s_-]+(?:file|attachment|image|upload|photo)|(?:file|attachment|image|upload|photo)[\s_-]+(?:remove|delete|clear)|(?:datei|anhang|bild) entfernen|entfernen (?:datei|anhang|bild)/i.test(label)) return !0;
            const names = (imageDraft?.files || []).map(f => f.name).concat(imageReplay?.names || []);
            const controls = [ b.getAttribute("aria-label"), b.getAttribute("title"), b.getAttribute("data-tooltip"), b.getAttribute("data-testid") ].filter(Boolean);
            if (controls.some(value => names.some(name => name && [ "Remove " + name, "Delete " + name, "Remove file " + name, "Remove attachment " + name, name + " entfernen", "Datei " + name + " entfernen" ].includes(value)))) return !0;
            if (!controls.some(value => /^(?:remove|delete|close|clear|dismiss|entfernen|schließen)(?:[\s_-]|$)/i.test(value))) return !1;
            if (b.closest?.(attachmentSelector) || b.parentElement?.querySelector?.("img") || b.parentElement?.parentElement?.querySelector?.("img")) return !0;
            for (let n = b.parentElement, depth = 0; n && n !== scope && n !== form && depth < 4; n = n.parentElement, 
            depth++) if (names.some(name => name && Array.from(n.querySelectorAll('[title],[aria-label],.truncate,[class*="truncate"]')).some(x => {
                if (x === b || b.contains(x)) return !1;
                if (x.getAttribute("title") === name || x.getAttribute("aria-label") === name) return !0;
                const text = (x.textContent || "").trim(), prefix = text.replace(/(?:…|\.\.\.)$/, "").trimEnd();
                return text === name || prefix !== text && prefix.length >= 8 && name.startsWith(prefix);
            }))) return !0;
            return !1;
        });
    }
    function imageNativePresent(editor) {
        return !(!imageNativeNodes(editor).length && !imageButtons(editor?.closest?.("form")).length);
    }
    function imagePresent(editor) {
        if (!editor) return !1;
        const d = imageDraft, route = currentRouteKey();
        const native = imageNativePresent(editor);
        if (d?.route === route) {
            if (native) {
                d.seen = !0;
                d.emptySince = 0;
            } else if (!imageCaptureFlight && !imageReplay) {
                d.emptySince || (d.emptySince = Date.now());
                !imageUploading(editor.closest("form")) && Date.now() - d.emptySince > (d.invalid || d.failed ? 650 : d.seen ? 4e3 : 15e3) && (imageDraft = null);
            }
            if (imageDraft === d) return !0;
        }
        return native;
    }
    function imageUploading(form) {
        const scope = attachmentScopeForForm(form);
        return Array.from(scope?.querySelectorAll?.('[data-testid*="uploading" i],[role="progressbar"],[data-testid*="upload-error" i],[data-testid*="attachment" i][aria-busy="true"]') || []).some(n => !nonComposerAttachmentSurface(n) && isVisibleDomElement(n));
    }
    function attachmentLimitHelp(d) {
        if (!d || d.route !== currentRouteKey()) return null;
        if (d.files.length > 10) return [ "Maximal 10 Anhänge pro geplantem Prompt. Originale bleiben erhalten.", "Maximum 10 attachments per scheduled prompt. Original files are preserved." ];
        if (d.files.reduce((n, f) => n + f.size, 0) > 20971520) return [ "Maximal 20 MiB Anhänge insgesamt pro geplantem Prompt. Originale bleiben erhalten.", "Maximum 20 MiB of attachments per scheduled prompt. Original files are preserved." ];
        return null;
    }
    function imageReady(editor) {
        const form = editor?.closest?.("form"), d = imageDraft;
        return !(!d || d.route !== currentRouteKey() || d.invalid || !d.files.length || imageButtons(form).length !== d.files.length || imageUploading(form));
    }
    function imageEligible(editor) {
        return !(!(editor && editor === findComposer() && controllerIsOwner() && isDestinationConversationReady() && (backgroundQueueEnabledFor(currentRouteKey()) || rootAttachmentAllowed(currentRouteKey()) && !readRootSchedule()) && imageReady(editor)) || imageCaptureFlight || imageReplay || unsupportedDraftNode(editor));
    }
    function imageInput(form, files = []) {
        const editor = findComposer(), scope = imageScope(editor) || form;
        const local = Array.from(scope?.querySelectorAll?.('input[type="file"]') || []);
        const portal = Array.from(document.querySelectorAll?.('input[type="file"]') || []).filter(i => !nonComposerAttachmentSurface(i) && /upload|attach|file/i.test([ i.id, i.getAttribute("data-testid") ].filter(Boolean).join(" ")));
        const candidates = [ ...new Set([ ...local, ...portal ]) ].filter(i => !i.disabled && !i.hasAttribute("capture") && !nonComposerAttachmentSurface(i));
        const accepts = (input, file) => {
            const rules = String(input.accept || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean);
            return !rules.length || rules.some(rule => rule === "*/*" || rule.startsWith(".") && file.name.toLowerCase().endsWith(rule) || rule.endsWith("/*") && file.type.startsWith(rule.slice(0, -1)) || rule === file.type);
        };
        return candidates.find(i => files.every(f => accepts(i, f)));
    }
    const witnessedAttachmentEvents = new WeakSet;
    function eventAttachmentFiles(e) {
        const transfer = e.clipboardData || e.dataTransfer;
        const direct = Array.from(transfer?.files || e.target?.files || []);
        if (direct.length) return direct;
        return Array.from(transfer?.items || []).filter(i => i.kind === "file").map(i => i.getAsFile()).filter(Boolean);
    }
    function nativeAttachmentDropTarget(e, editor) {
        if (e.type !== "drop" || !editor || !controllerIsOwner()) return !1;
        const target = e.target;
        if (!(target instanceof Element) || isExtensionUi(target) || target.closest('[role="dialog"],dialog,[data-message-author-role],[data-testid^="conversation-turn"],input,textarea,[contenteditable="true"]')) return !1;
        const mains = [ ...document.querySelectorAll('main,[role="main"]') ].filter(isRenderedInteractive);
        const main = editor.closest('main,[role="main"]') || (mains.length === 1 ? mains[0] : null);
        const scope = main;
        const candidates = [ ...document.querySelectorAll('#prompt-textarea,[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]') ].filter(n => !isExtensionUi(n) && !isFallbackComposer(n) && isRenderedInteractive(n));
        return candidates.length === 1 && candidates[0] === editor && !!scope && (scope.contains(target) || target === document.body);
    }
    function attachmentDraftUserReceipt() {
        const turn = queryMessageTurns().filter(isLikelyUserTurn).at(-1);
        return durableUserTurnSignature(turn);
    }
    function attachmentDraftWasCleared(d) {
        if (d?.removed) return !0;
        const receipt = attachmentDraftUserReceipt();
        return !!receipt && receipt !== d?.userReceipt;
    }
    function adoptEarlyAttachmentFiles(editor, files) {
        if (imageDraft || imageReplay || imageCaptureFlight || !controllerIsOwner() || editor !== findComposer() || !settings.nextPromptQueueEnabled || !files.length || files.length > 10) return;
        const count = imageButtons(editor.closest("form")).length;
        if (count > files.length) return;
        imageDraft = {
            route: currentRouteKey(),
            files: files.slice(),
            invalid: !1,
            seen: count > 0,
            emptySince: 0,
            userReceipt: attachmentDraftUserReceipt()
        };
        scheduleScan(!0);
    }
    function captureImageFiles(e) {
        if (!e.isTrusted || !controllerIsOwner() || !settings.nextPromptQueueEnabled || witnessedAttachmentEvents.has(e)) return;
        witnessedAttachmentEvents.add(e);
        const files = eventAttachmentFiles(e);
        if (!files.length) return;
        const editor = findComposer(), form = queueComposerScope(editor), scope = imageScope(editor);
        if (!form) return;
        const target = e.target;
        if (e.type === "change" && target?.matches?.('input[type="file"]') && (target.disabled || target.hasAttribute("capture") || nonComposerAttachmentSurface(target))) return;
        const portal = e.type === "change" && target?.matches?.('input[type="file"]') && (target === imageInput(form) || /upload|attach|file/i.test(target.id || "") || /upload|attach|file/i.test(target.getAttribute("data-testid") || ""));
        const activePortal = e.type === "change" && target?.matches?.('input[type="file"]') && !target.disabled && Boolean(target.accept) && document.activeElement === editor;
        const focusedPaste = e.type === "paste" && (target === document.body || target === document.documentElement || target === document || target === window) && !!editor && (document.activeElement === editor || editor.contains(document.activeElement));
        if (!scope?.contains?.(target) && !portal && !activePortal && !focusedPaste && !nativeAttachmentDropTarget(e, editor)) return;
        imageReplay && !imageReplay.clicked && (imageReplay = null);
        if (imageCaptureFlight) {
            imageDraft && (imageDraft.invalid = !0);
            return;
        }
        const count = imageButtons(form).length, route = currentRouteKey();
        const old = imageDraft?.route === route ? imageDraft : null;
        old && (count || imageNativePresent(editor) || !attachmentDraftWasCleared(old)) || (imageDraft = {
            route: route,
            files: [],
            invalid: !1,
            seen: !1,
            emptySince: 0,
            userReceipt: attachmentDraftUserReceipt()
        });
        const d = imageDraft;
        if (d.invalid || count > d.files.length) {
            d.invalid = !0;
            return;
        }
        d.emptySince = 0;
        d.files.push(...files);
        (d.files.length > 10 || d.files.some(f => f.name.length > 255) || d.files.reduce((n, f) => n + f.size, 0) > 20971520) && (d.invalid = !0);
        scheduleScan(!0);
    }
    function validQueuedFileType(type) {
        return typeof type === "string" && type.length <= 127 && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(type);
    }
    async function imageData(file) {
        const bytes = new Uint8Array(await new Promise((resolve, reject) => {
            const reader = new FileReader;
            let settled = !1;
            const done = (ok, value) => {
                if (settled) return;
                settled = !0;
                clearTimeout(timer);
                ok ? resolve(value) : reject(value);
            };
            const timer = setTimeout(() => {
                done(!1, Error("Attachment read timeout"));
                try {
                    reader.abort();
                } catch {}
            }, 8e3);
            reader.onload = () => done(!0, reader.result);
            reader.onerror = () => done(!1, reader.error || Error("Attachment read failed"));
            reader.onabort = () => done(!1, Error("Attachment read cancelled"));
            try {
                reader.readAsArrayBuffer(file);
            } catch (error) {
                done(!1, error);
            }
        }));
        let raw = "";
        for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
        return {
            id: crypto.randomUUID(),
            name: file.name || "attachment",
            type: validQueuedFileType(file.type) ? file.type : "application/octet-stream",
            size: file.size,
            data: btoa(raw)
        };
    }
    function applyImageResponse(route, r) {
        if (r.revision < (backgroundQueueRevisions.get(route) ?? -1)) {
            backgroundHydratedRoute = "";
            return;
        }
        rememberBackgroundQueueState(route, r.state, r.revision);
        if (route !== currentRouteKey()) return;
        const queues = readNextPromptQueues();
        queues[route] = r.state;
        backgroundQueueApplying = !0;
        try {
            persistNextPromptQueues(queues);
        } finally {
            backgroundQueueApplying = !1;
        }
        nextPromptQueueState = readNextPromptQueueState();
        renderNextPromptPanel();
        mountInlineQueue();
    }
    async function queueImageDraft(editor, kind, expected, route) {
        if (v19RootRoute(route) && readRootSchedule()) {
            inlineNotice("First message already scheduled · cancel or review it first");
            return;
        }
        if (ownsNativeEdit(editor) || imageTransferPending(getActiveNextPromptQueueState())) {
            inlineNotice("Finish the existing edit or attachment transfer · draft preserved");
            return;
        }
        if (!imageEligible(editor) || nativeCaptureRaw(editor) !== expected) {
            const limit = attachmentLimitHelp(imageDraft);
            if (limit) {
                inlineNotice(uiText(...limit));
                return;
            }
            if (imageDraft?.route === route && !imageDraft.invalid && !imageTransferPending(getActiveNextPromptQueueState()) && !imageCaptureFlight) {
                const d = imageDraft;
                if (d.waiting) {
                    inlineNotice("Waiting for attachment upload · draft preserved");
                    return;
                }
                d.waiting = !0;
                try {
                    for (let i = 0; i < 100; i++) {
                        if (route !== currentRouteKey() || editor !== findComposer() || imageDraft !== d || nativeCaptureRaw(editor) !== expected || d.invalid) {
                            inlineNotice("Attachment changed · draft preserved");
                            return;
                        }
                        if (imageEligible(editor)) {
                            await queueImageDraft(editor, kind, expected, route);
                            return;
                        }
                        await new Promise(r => window.setTimeout(r, 150));
                    }
                } finally {
                    d.waiting = !1;
                }
            }
            imageDraft?.route === route && (imageDraft.failed = !0);
            const d = imageDraft?.route === route ? imageDraft : null;
            const reason = d?.files?.length ? d.invalid ? "Attachment identity uncertain · remove and reattach" : imageUploading(editor.closest("form")) ? "Native upload still pending" : imageReady(editor) ? "Attachment capture unavailable" : "Native attachment preview not matched" : "Original file not captured · reattach the file";
            const detail = !d?.files?.length || d.invalid || imageReady(editor) || imageUploading(editor.closest("form")) ? "" : " (" + d.files.length + " captured / " + imageButtons(editor.closest("form")).length + " recognized previews)";
            inlineNotice(reason + detail + " · draft preserved");
            return;
        }
        const d = imageDraft, files = (queueComposerScope(editor), d.files.slice()), prompt = kind === "slash" || kind === "send-later" && /^\/queue(?=\s|$)/.test(expected) ? expected.replace(/^\/queue(?:[ \t]|\r?\n)?/, "") : expected;
        if (v19RootRoute(route)) {
            captureRootAttachmentSchedule(editor, expected, route, prompt);
            return;
        }
        imageCaptureFlight = !0;
        let refs = [], committed = !1;
        const same = () => settings.nextPromptQueueEnabled && controllerIsOwner() && route === currentRouteKey() && editor === findComposer() && nativeCaptureRaw(editor) === expected && imageDraft === d && !d.invalid && imageReady(editor) && d.files.length === files.length;
        try {
            const data = await Promise.all(files.map(imageData));
            refs = data.map(({data: data, ...ref}) => ref);
            if (!same()) throw Error("Attachment preview changed");
            const saved = await backgroundRequest({
                type: "cgpt-bg-image-save",
                route: route,
                files: data
            });
            if (!saved.ok || !same()) throw Error("Image storage or draft changed");
            await backgroundQueueSync;
            if (!same()) throw Error("Draft changed");
            const state = getActiveNextPromptQueueState(), now = Date.now();
            if (state.pausedForHandoff || state.items.length >= 100) throw Error("Queue unavailable");
            const item = {
                id: "image-" + crypto.randomUUID(),
                prompt: prompt,
                attachments: refs,
                attachmentTransferPending: !0,
                routeKey: route,
                source: "image-queue",
                queuedAt: now,
                eligibleAt: now,
                repeatRemaining: 1,
                repeatTotal: 1
            };
            const r = await backgroundRequest({
                type: "cgpt-bg-enqueue",
                route: route,
                item: item,
                fallbackState: state
            });
            if (!r.ok) throw Error(r.error || "Queue unavailable");
            committed = !0;
            inlineOpen = !0;
            applyImageResponse(route, r);
            if (!same()) {
                inlineNotice("Image transfer paused · original draft changed");
                return;
            }
            const cleared = await drainImageComposer(editor, expected, d, files.length);
            if (!cleared) {
                inlineNotice("Image transfer paused · remove remaining native previews, then click Finish transfer");
                return;
            }
            try {
                sessionStorage.setItem("tr-image-cleared:" + item.id, route);
            } catch {}
            const ready = await backgroundRequest({
                type: "cgpt-bg-image-transfer-complete",
                route: route,
                itemId: item.id
            });
            if (!ready.ok) {
                inlineNotice("Image transfer saved · finish transfer after retry (" + String(ready.error || "unknown") + ")");
                return;
            }
            applyImageResponse(route, ready);
            try {
                sessionStorage.removeItem("tr-image-cleared:" + item.id);
            } catch {}
            window.__turnrelayQueueGuardV1?.clear?.(editor);
        } catch (e) {
            inlineNotice("Attachment queue not confirmed: " + String(e?.message || "capture failed") + " · draft preserved");
        } finally {
            !committed && refs.length && backgroundRequest({
                type: "cgpt-bg-image-delete",
                route: route,
                attachments: refs
            });
            imageCaptureFlight = !1;
            mountInlineQueue();
        }
    }
    async function drainImageComposer(editor, expected, d, count, owned = () => settings.nextPromptQueueEnabled && controllerIsOwner()) {
        const route = currentRouteKey(), same = () => owned() && route === currentRouteKey() && editor === findComposer() && nativeCaptureRaw(editor) === expected && (!d || imageDraft === d && !d.invalid);
        isExtensionFillingComposer = !0;
        try {
            for (let n = count; n > 0; n--) {
                if (!same()) return !1;
                d?.files?.slice(0, n);
                const buttons = imageButtons(editor.closest("form"));
                if (buttons.length !== n) return !1;
                const removed = buttons[n - 1];
                removed.click();
                for (let k = 0; k < 60 && same() && imageButtons(editor.closest("form")).length >= n; k++) await new Promise(r => window.setTimeout(r, 50));
            }
            for (let k = 0; k < 60 && same() && imageNativePresent(editor); k++) await new Promise(r => window.setTimeout(r, 50));
            if (!same() || imageNativePresent(editor)) return !1;
            for (let k = 0; k < 6; k++) {
                await new Promise(r => window.setTimeout(r, 100));
                if (!same() || imageNativePresent(editor)) return !1;
            }
            if (expected) {
                setExactNativeDraft(editor, "");
                if (nativeCaptureRaw(editor).trim()) return !1;
            }
            imageDraft = null;
            return !nativeCaptureRaw(editor).trim() && !imageNativePresent(editor);
        } finally {
            isExtensionFillingComposer = !1;
        }
    }
    let emptyTransferObservation = null;
    function cleanTransferReady(item, editor) {
        if (!editor || imageNativePresent(editor) || imageUploading(editor.closest("form"))) {
            emptyTransferObservation = null;
            return !1;
        }
        const key = currentRouteKey() + "|" + item.id;
        if (emptyTransferObservation?.key !== key || emptyTransferObservation.editor !== editor) {
            emptyTransferObservation = {
                key: key,
                editor: editor,
                at: Date.now()
            };
            return !1;
        }
        return Date.now() - emptyTransferObservation.at >= 650;
    }
    function hasClearedImageTransfer(item) {
        try {
            return sessionStorage.getItem("tr-image-cleared:" + item.id) === item.routeKey;
        } catch {
            return !1;
        }
    }
    async function finishImageTransfer(item, explicit = !1) {
        if (!explicit && !hasClearedImageTransfer(item)) return;
        const editor = findComposer(), route = currentRouteKey();
        if (imageCaptureFlight || !editor || item.routeKey !== route || !controllerIsOwner() || imageNativePresent(editor) || imageUploading(editor.closest("form"))) return;
        imageCaptureFlight = !0;
        try {
            const r = await backgroundRequest({
                type: "cgpt-bg-image-transfer-complete",
                route: route,
                itemId: item.id
            });
            if (r.ok) {
                imageDraft = null;
                applyImageResponse(route, r);
                try {
                    sessionStorage.removeItem("tr-image-cleared:" + item.id);
                } catch {}
            }
        } finally {
            imageCaptureFlight = !1;
            mountInlineQueue();
        }
    }
    function imageTransferPending(state) {
        return Boolean(state?.items?.some(i => i.attachmentTransferPending));
    }
    function documentReceiptNameMatches(actual, expected, allowRename = !1) {
        if (typeof actual !== "string") return !1;
        if (actual === expected || actual === "Download " + expected) return !0;
        if (!allowRename) return !1;
        const dot = expected.lastIndexOf(".");
        if (dot <= 0) return !1;
        const stem = expected.slice(0, dot), ext = expected.slice(dot);
        if (!actual.startsWith(stem) || !actual.endsWith(ext)) return !1;
        return /^ ?\([1-9]\d{0,5}\)$/.test(actual.slice(stem.length, -ext.length));
    }
    function attachmentPromptMatches(node, prompt) {
        if (!prompt.includes(APP_MENTION_PREFIX)) return compactQueueText(node.innerText ?? node.textContent) === compactQueueText(prompt);
        const copy = node.cloneNode(!0);
        for (const img of copy.querySelectorAll("img")) img.closest(APP_MENTION_SELECTOR) || img.remove();
        const semantic = nativeMentionDraft(copy);
        return semantic !== null && compactQueueText(mentionIdentityPrompt(semantic)) === compactQueueText(mentionIdentityPrompt(prompt));
    }
    function imageTurnMatches(item, turn, allowRename = !1) {
        const scope = turn.querySelector?.('[data-message-author-role="user"]') || turn;
        const images = item.attachments.filter(a => a.type.startsWith("image/")), files = item.attachments.filter(a => !a.type.startsWith("image/"));
        const imgs = Array.from(scope.querySelectorAll?.("img") || []).filter(i => !i.closest('button[aria-label*="avatar" i]') && !i.closest(APP_MENTION_SELECTOR));
        if (!files.length) return imgs.length === images.length && (item.prompt.includes(APP_MENTION_PREFIX) ? attachmentPromptMatches(scope, item.prompt) : compactQueueText(turn.textContent) === compactQueueText(item.prompt));
        const selector = '[data-testid*="file" i],[data-testid*="attachment" i],[data-file-id],a[download]';
        const body = scope.querySelector?.(".whitespace-pre-wrap,[data-message-content],.markdown,.prose");
        const eligible = n => !isExtensionUi(n) && !n.closest('[data-message-author-role="assistant"]') && !(body && body.contains(n));
        const nodes = Array.from(turn.querySelectorAll(selector + ',button,[role="button"],[title],[aria-label],.truncate,[class*="truncate"],span,div')).filter(eligible);
        const cardFor = (n, name) => {
            const values = [ n.getAttribute("download"), n.getAttribute("title"), n.getAttribute("aria-label"), n.textContent?.trim() ];
            if (!values.some(value => documentReceiptNameMatches(value, name, allowRename))) return null;
            const explicit = n.closest(selector);
            if (explicit && explicit !== turn && turn.contains(explicit) && eligible(explicit) && !explicit.contains(scope)) return explicit;
            const button = n.closest('button,[role="button"],a[download]');
            if (button && turn.contains(button) && eligible(button) && !button.contains(scope)) return button;
            const namedLeaf = n.children.length === 0 && documentReceiptNameMatches(n.textContent?.trim(), name, allowRename);
            if (!namedLeaf && !documentReceiptNameMatches(n.getAttribute("title"), name, allowRename) && !documentReceiptNameMatches(n.getAttribute("aria-label"), name, allowRename)) return null;
            const ext = name.split(".").at(-1)?.toUpperCase();
            if (!ext || ext === name.toUpperCase()) return null;
            for (let parent = n.parentElement, depth = 0; parent && parent !== turn && parent !== scope && depth < 3; parent = parent.parentElement, 
            depth++) {
                if (!eligible(parent) || parent.contains(scope)) break;
                const types = ext === "DOCX" || ext === "DOC" ? [ ext, "WORD", "DOCUMENT" ] : [ ext ];
                if (Array.from(parent.children).some(c => c !== n && !c.contains(n) && types.includes(c.textContent?.trim().toUpperCase()))) return parent;
            }
            return null;
        };
        const used = new Set;
        for (const file of files) {
            const cards = [ ...new Set(nodes.map(n => cardFor(n, file.name)).filter(Boolean)) ].filter(n => !used.has(n));
            const outer = cards.filter(n => !cards.some(m => m !== n && m.contains(n)));
            if (outer.length !== 1 || [ ...used ].some(n => n.contains(outer[0]) || outer[0].contains(n))) return !1;
            used.add(outer[0]);
        }
        if (imgs.filter(i => ![ ...used ].some(card => card.contains(i))).length !== images.length) return !1;
        if (body && ![ ...used ].some(card => card.contains(body) || body.contains(card))) return attachmentPromptMatches(body, item.prompt);
        const copy = turn.cloneNode(!0);
        const path = n => {
            const indexes = [];
            while (n !== turn) {
                const parent = n.parentNode;
                if (!parent) return null;
                indexes.unshift(Array.prototype.indexOf.call(parent.childNodes, n));
                n = parent;
            }
            return indexes;
        };
        const clones = [ ...used ].map(n => path(n)?.reduce((node, i) => node?.childNodes[i], copy));
        if (clones.some(n => !n)) return !1;
        clones.forEach(n => n.remove());
        return item.prompt.includes(APP_MENTION_PREFIX) ? attachmentPromptMatches(copy, item.prompt) : compactQueueText(copy.textContent) === compactQueueText(item.prompt);
    }
    function witnessedDocumentTurnMatches(item, turn, editor) {
        if (!editor || nativeCaptureRaw(editor).trim() || imageNativePresent(editor) || imageUploading(editor.closest("form"))) return !1;
        const files = item.attachments.filter(a => !a.type.startsWith("image/"));
        if (!files.length) return !1;
        const role = turn.querySelector('[data-message-author-role="user"],[data-message-author="user"],[data-author-role="user"]') || turn;
        const body = role.querySelector(".whitespace-pre-wrap,[data-message-content],.markdown,.prose") || role;
        if (!attachmentPromptMatches(body, item.prompt)) return !1;
        const typesFor = file => {
            const ext = file.name.split(".").at(-1).toUpperCase();
            return ext === "DOC" || ext === "DOCX" ? [ ext, "WORD", "DOCUMENT" ] : [ ext ];
        };
        const labels = Array.from(turn.querySelectorAll("div,span,p")).filter(n => !n.childElementCount && !body.contains(n) && !isExtensionUi(n) && !n.closest('[data-message-author-role="assistant"]'));
        const cards = new Map;
        for (const label of labels) {
            const type = compactQueueText(label.textContent).toUpperCase();
            if (!files.some(file => typesFor(file).includes(type))) continue;
            for (let parent = label.parentElement, depth = 0; parent && parent !== turn && depth < 4; parent = parent.parentElement, 
            depth++) {
                if (parent.contains(body) || isExtensionUi(parent)) break;
                const names = Array.from(parent.querySelectorAll('[title],[aria-label],.truncate,[class*="truncate"],[data-testid*="file" i],span,div')).filter(n => n !== label && !n.contains(label) && !n.childElementCount).map(n => ({
                    full: n.getAttribute("title") || n.getAttribute("aria-label") || "",
                    text: compactQueueText(n.textContent)
                })).filter(n => n.text && n.text !== type);
                if (!names.length) continue;
                if (names.length !== 1) break;
                cards.set(parent, {
                    type: type,
                    ...names[0]
                });
                break;
            }
        }
        if (cards.size !== files.length) return !1;
        const remaining = [ ...cards.values() ];
        for (const file of files) {
            const matches = remaining.map((card, i) => {
                if (!typesFor(file).includes(card.type)) return -1;
                if (card.full) return documentReceiptNameMatches(card.full, file.name, !0) ? i : -1;
                if (documentReceiptNameMatches(card.text, file.name, !0)) return i;
                const prefix = card.text.replace(/(?:…|\.\.\.)$/, "").trimEnd();
                return prefix !== card.text && prefix.length >= 8 && file.name.startsWith(prefix) ? i : -1;
            }).filter(i => i >= 0);
            if (matches.length !== 1) return !1;
            remaining.splice(matches[0], 1);
        }
        const images = Array.from(role.querySelectorAll("img")).filter(n => !isExtensionUi(n) && !n.closest('button[aria-label*="avatar" i]'));
        return images.length === item.attachments.length - files.length;
    }
    function runImageQueue(state) {
        const head = state.items[0], route = currentRouteKey(), editor = findComposer();
        imageReplay?.route !== route && (imageReplay = null);
        imageReceiptWitness && (imageReceiptWitness.route !== route || imageReceiptWitness.itemId !== head?.id || imageReceiptWitness.remaining !== head?.repeatRemaining || Date.now() - imageReceiptWitness.at > 3e4) && (imageReceiptWitness = null);
        if (!imageItem(head)) {
            imageReplay = null;
            imageReceiptWitness = null;
            return !1;
        }
        if (state.userPaused || state.pausedForHandoff || !controllerIsOwner() || !isDestinationConversationReady()) return !0;
        if (head.sendPendingAt) {
            const baseline = new Set(head.sendBaselineSignatures || []);
            const fresh = head.sendPendingRoute === route ? queryMessageTurns().filter(isLikelyUserTurn).filter(t => {
                const sig = durableUserTurnSignature(t);
                return sig && !baseline.has(sig);
            }) : [];
            const witnessed = fresh.length === 1 && Boolean(imageReceiptWitness && imageReceiptWitness.route === route && imageReceiptWitness.itemId === head.id);
            const matches = fresh.filter(t => imageTurnMatches(head, t, witnessed) || witnessed && witnessedDocumentTurnMatches(head, t, editor));
            const turn = matches.length === 1 ? matches[0] : null;
            if (!turn || imageReplay && !imageReplay.clicked) {
                if (!imageReplay || imageReplay.clicked) {
                    probePendingProviderReceipt(state);
                    imageReplay?.clicked && editor && !imageNativePresent(editor) && !imageUploading(editor.closest("form")) && (imageReplay = null);
                    showNextPromptQueueStatus("Attachment delivery unconfirmed · review before retry");
                }
            } else {
                imageReplay = null;
                recoverVerifiedPendingItem(head, durableUserTurnSignature(turn));
            }
            return !0;
        }
        if (recoveryNotice()?.type==="max-length") return true;
        if (imageCaptureFlight || !editor || hasRateLimitNotice() || findNativeStreamError() || nextPromptSendFlight || clickFirstDirectFlight) return !0;
        const manual = !!head.manualSendRequestedAt;
        if (!imageReplay) {
            if (imagePresent(editor) || nativeCaptureRaw(editor).trim()) return !0;
            if (isPlanAReplyActive() || findHourlyStopButton()) {
                manual && waitForHourlyStop(head.id, m => showNextPromptQueueStatus(m));
                return !0;
            }
            if (!manual && (!replyGate.idleSince || Date.now() - replyGate.idleSince < planAConfiguredWaitMs(state))) return !0;
            if (!manual && queuedSendCooldownRemaining() > 0) return !0;
            const baseline = preSendBaselineSignatures(head.id);
            if (!baseline) return !0;
            const f = {
                route: route,
                itemId: head.id,
                editor: editor,
                prompt: head.prompt,
                names: head.attachments.map(a => a.name),
                started: Date.now(),
                loading: !0,
                baseline: baseline
            };
            imageReplay = f;
            (async () => {
                const r = await backgroundRequest({
                    type: "cgpt-bg-image-load",
                    route: route,
                    itemId: head.id
                });
                const current = getActiveNextPromptQueueState();
                if (!r.ok || imageReplay !== f || route !== currentRouteKey() || editor !== findComposer() || nativeCaptureRaw(editor).trim() || imagePresent(editor) || current.userPaused || current.pausedForHandoff || current.items[0]?.id !== head.id) {
                    imageReplay === f && (imageReplay = null);
                    return;
                }
                const transfer = new DataTransfer;
                for (const file of r.files) {
                    const bytes = Uint8Array.from(atob(file.data), c => c.charCodeAt(0));
                    if (bytes.length !== file.size) throw Error("Image size mismatch");
                    transfer.items.add(new File([ bytes ], file.name, {
                        type: file.type
                    }));
                }
                if (transfer.files.length !== head.attachments.length) throw Error("Image count mismatch");
                const files = Array.from(transfer.files), form = editor.closest("form");
                const groups = [];
                const input = imageInput(form, files);
                if (input && (input.multiple || files.length === 1)) groups.push(files); else if (files.every(file => imageInput(form, [ file ]))) for (const file of files) groups.push([ file ]);
                const mutate = fn => {
                    isExtensionFillingComposer = !0;
                    try {
                        fn();
                    } finally {
                        isExtensionFillingComposer = !1;
                    }
                };
                const currentReplay = () => imageReplay === f && route === currentRouteKey() && editor === findComposer() && nativeCaptureRaw(editor) === head.prompt;
                mutate(() => {
                    head.prompt && writeComposerText(editor, head.prompt);
                });
                if (!currentReplay()) throw Error("Prompt restore interrupted");
                if (groups.length) {
                    let staged = 0;
                    for (const group of groups) {
                        if (!currentReplay()) throw Error("Attachment restore interrupted");
                        const target = imageInput(editor.closest("form"), group);
                        if (!target) throw Error("Attachment picker disappeared");
                        const batch = new DataTransfer;
                        group.forEach(file => batch.items.add(file));
                        mutate(() => {
                            target.files = batch.files;
                            target.dispatchEvent(new Event("change", {
                                bubbles: !0
                            }));
                        });
                        staged += group.length;
                        if (staged < files.length) {
                            const deadline = Date.now() + 5e3;
                            while (currentReplay() && imageButtons(editor.closest("form")).length < staged && Date.now() < deadline) await new Promise(resolve => window.setTimeout(resolve, 100));
                            if (!currentReplay() || imageButtons(editor.closest("form")).length !== staged) throw Error("Attachment preview incomplete");
                        }
                    }
                } else mutate(() => editor.dispatchEvent(new ClipboardEvent("paste", {
                    clipboardData: transfer,
                    bubbles: !0,
                    cancelable: !0
                })));
                if (!currentReplay()) throw Error("Attachment restore interrupted");
                f.loading = !1;
                f.stagedAt = Date.now();
            })().catch(() => {
                imageReplay === f && (imageReplay = null);
                showNextPromptQueueStatus("Image restore failed · queue retained");
            });
            return !0;
        }
        const f = imageReplay;
        if (f.clicked) return !0;
        if (!f.claiming && Date.now() - f.started > 3e4) {
            imageReplay = null;
            showNextPromptQueueStatus("Attachment restore timed out · queue retained");
            return !0;
        }
        if (f.loading || f.claiming) return !0;
        const form = editor.closest("form");
        if (f.itemId !== head.id || f.editor !== editor || nativeCaptureRaw(editor) !== f.prompt || Date.now() - f.started > 12e4) {
            imageReplay = null;
            showNextPromptQueueStatus("Image draft changed or timed out · queue retained");
            return !0;
        }
        if (imageButtons(form).length !== head.attachments.length || imageUploading(form) || !findSendButton(editor) || isPlanAReplyActive() || Date.now() - f.stagedAt < 1e3) return !0;
        f.claiming = !0;
        (async () => {
            const r = await backgroundRequest({
                type: "cgpt-bg-claim",
                route: route,
                itemId: head.id,
                expectedPrompt: head.prompt,
                expectedRemaining: head.repeatRemaining,
                baselineSignatures: f.baseline
            });
            if (!r.ok) {
                imageReplay = null;
                backgroundHydratedRoute = "";
                return;
            }
            const current = getActiveNextPromptQueueState(), button = findSendButton(editor);
            if (imageReplay !== f || route !== currentRouteKey() || !controllerIsOwner() || editor !== findComposer() || current.userPaused || current.pausedForHandoff || current.items[0]?.id !== head.id || nativeCaptureRaw(editor) !== f.prompt || imageButtons(form).length !== head.attachments.length || imageUploading(form) || !button || isPlanAReplyActive()) {
                await backgroundRequest({
                    type: "cgpt-bg-release",
                    route: route,
                    itemId: head.id,
                    token: r.token
                });
                imageReplay = null;
                backgroundHydratedRoute = "";
                return;
            }
            const local = current.items[0];
            local.sendPendingAt = Date.now();
            local.sendPendingRoute = route;
            local.sendBaselineSignatures = f.baseline;
            backgroundQueueApplying = !0;
            try {
                writeNextPromptQueueState(current);
            } finally {
                backgroundQueueApplying = !1;
            }
            readPlanAReplyEvidence();
            syncPendingReceiptIntent(current);
            recordQueuedSendAttempt();
            f.clicked = clickSendButton(button, head.id);
            if (f.clicked) imageReceiptWitness = {
                route: route,
                itemId: head.id,
                remaining: head.repeatRemaining,
                at: Date.now()
            }; else {
                imageReplay = null;
                imageReceiptWitness = null;
            }
            backgroundHydratedRoute = "";
            hydrateBackgroundQueue();
            showNextPromptQueueStatus("Image message dispatched · awaiting delivery evidence");
        })().catch(() => {
            imageReplay = null;
            backgroundHydratedRoute = "";
        });
        return !0;
    }
    const APP_MENTION_SELECTOR = [ "app", "plugin" ].map(kind => "span[" + kind + "-mention-name][" + kind + '-mention-path][data-prompt-link-href][data-prompt-link-label][contenteditable="false"][data-appearance="inline-mention"]').join(",");
    function mentionKind(path) {
        return path.startsWith("plugin://") ? "plugin" : "app";
    }
    const APP_MENTION_PREFIX = "TRM1:";
    const APP_MENTION_END = "";
    const mentionPattern = () => /\uE000TRM1:([^\uE000\uE001\r\n]{1,4096})\uE001/g;
    function validAppMention(a) {
        return Array.isArray(a) && a.length === 6 && a.every(x => typeof x === "string") && /^[\w.-]{1,160}$/.test(a[0]) && a[1].length > 0 && a[1].length <= 256 && !/[\x00-\x1f\uE000\uE001]/.test(a[1]) && (/^app:\/\/[\w-]{1,200}$/.test(a[2]) && /^\$[\w.-]{1,160}$/.test(a[3]) || /^plugin:\/\/[\w.-]{1,160}@openai-curated-remote\?remotePluginId=plugins_[a-f0-9]{32}$/.test(a[2]) && a[2].startsWith("plugin://" + a[0] + "@") && a[3] === "@" + a[0]) && (a[4] === "" || /^\/(?!\/)[\w./%-]{1,500}$/.test(a[4]) || /^https:\/\/chatgpt\.com\/[\w./%-]{1,500}$/.test(a[4])) && (a[5] === "" || /^#[a-f0-9]{3,8}$/i.test(a[5]));
    }
    function appMentionAttributes(node) {
        if (!node?.matches?.(APP_MENTION_SELECTOR)) return null;
        const path = node.getAttribute("data-prompt-link-href") || "", kind = mentionKind(path);
        if (node.getAttribute(kind + "-mention-path") !== path) return null;
        const a = [ kind + "-mention-name", kind + "-mention-display-name", kind + "-mention-path", "data-prompt-link-label" ].map(k => node.getAttribute(k) || "");
        a.push("", "");
        return validAppMention(a) ? a : null;
    }
    function mentionToken(a) {
        return APP_MENTION_PREFIX + encodeURIComponent(JSON.stringify(a)) + APP_MENTION_END;
    }
    function decodeMentionToken(raw) {
        try {
            const a = JSON.parse(decodeURIComponent(raw));
            return validAppMention(a) ? a : null;
        } catch {
            return null;
        }
    }
    function displayMentionPrompt(text) {
        return String(text || "").replace(mentionPattern(), (m, raw) => decodeMentionToken(raw)?.[1] || m);
    }
    function mentionIdentityPrompt(text) {
        return String(text || "").replace(mentionPattern(), (m, raw) => {
            const a = decodeMentionToken(raw);
            return a ? JSON.stringify([ a[2], a[3] ]) : m;
        });
    }
    function nativeMentionDraft(editor) {
        if (!editor?.querySelector?.(APP_MENTION_SELECTOR) || editor.textContent?.includes(APP_MENTION_PREFIX)) return null;
        let count = 0, invalid = !1;
        const walk = node => {
            if (node.nodeType === 3) return node.nodeValue || "";
            if (node.nodeType !== 1) return "";
            if (node.matches(APP_MENTION_SELECTOR)) {
                const a = appMentionAttributes(node);
                if (!a || ++count > 20) {
                    invalid = !0;
                    return "";
                }
                return mentionToken(a);
            }
            if (isNativeEditorDecoration(node, editor)) return "";
            if (node.tagName === "BR") return node.classList.contains("ProseMirror-trailingBreak") || node.parentNode.childNodes.length === 1 ? "" : "\n";
            if (!node.matches("p,div,span,b,strong,i,em,u,s,code,a") || node.matches('[contenteditable="false"],[data-mention],a[href]')) {
                invalid = !0;
                return "";
            }
            return [ ...node.childNodes ].map(walk).join("");
        };
        const children = [ ...editor.childNodes ], parts = [];
        let inline = "";
        for (const n of children) if (n.nodeType === 1 && n.matches("p,div") && !n.matches(APP_MENTION_SELECTOR)) {
            if (inline) {
                parts.push(inline);
                inline = "";
            }
            parts.push(walk(n));
        } else inline += walk(n);
        inline && parts.push(inline);
        const raw = parts.join("\n");
        return !invalid && count > 0 && raw.length <= 48e3 ? raw.trim() : null;
    }
    function pasteMentionDraft(editor, value) {
        if (!editor?.matches?.('.ProseMirror[contenteditable="true"],[data-composer-markdown][contenteditable="true"]')) return !1;
        const holder = document.createElement("div");
        let plain = [], count = 0;
        for (const line of value.split("\n")) {
            const p = document.createElement("p");
            let last = 0, plainLine = "";
            for (const m of line.matchAll(mentionPattern())) {
                const a = decodeMentionToken(m[1]);
                if (!a || ++count > 20) return !1;
                const before = line.slice(last, m.index);
                if (before.includes(APP_MENTION_PREFIX) || before.includes(APP_MENTION_END)) return !1;
                p.append(document.createTextNode(before));
                plainLine += before;
                const chip = document.createElement("span");
                const prefix = mentionKind(a[2]) + "-mention-";
                for (const [k, v] of Object.entries({
                    [prefix + "name"]: a[0],
                    [prefix + "display-name"]: a[1],
                    [prefix + "path"]: a[2],
                    [prefix + "icon"]: a[4],
                    [prefix + "brand-color"]: a[5],
                    "data-prompt-link-href": a[2],
                    "data-prompt-link-label": a[3],
                    "data-appearance": "inline-mention",
                    contenteditable: "false"
                })) chip.setAttribute(k, v);
                chip.textContent = a[1];
                p.append(chip);
                plainLine += "[" + a[3] + "](" + a[2] + ")";
                last = m.index + m[0].length;
            }
            const rest = line.slice(last);
            if (rest.includes(APP_MENTION_PREFIX) || rest.includes(APP_MENTION_END)) return !1;
            p.append(document.createTextNode(rest));
            p.textContent || p.append(document.createElement("br"));
            holder.append(p);
            plain.push(plainLine + rest);
        }
        if (!count) return !1;
        const selection = window.getSelection();
        if (!selection || !editor.isConnected) return !1;
        const range = document.createRange();
        range.selectNodeContents(editor);
        selection.removeAllRanges();
        selection.addRange(range);
        const transfer = new DataTransfer;
        transfer.setData("text/html", holder.innerHTML);
        transfer.setData("text/plain", plain.join("\n"));
        editor.dispatchEvent(new ClipboardEvent("paste", {
            clipboardData: transfer,
            bubbles: !0,
            cancelable: !0
        }));
        return nativeMentionDraft(editor) === value;
    }
    function nativeCaptureRaw(editor) {
        const structured = nativeMentionDraft(editor);
        if (structured !== null) return structured;
        if (typeof editor?.value === "string") return editor.value;
        if (editor?.childNodes?.length === 1 && editor.firstChild?.nodeName === "BR") return "";
        if (editor?.childNodes?.length === 1 && editor.firstChild?.nodeName === "P" && editor.firstChild.childNodes?.length === 1 && editor.firstChild.firstChild?.nodeName === "BR") return "";
        return String(editor?.innerText ?? editor?.textContent ?? "");
    }
    function nativeDraftBlocker(editor, allowEmbedded = !1) {
        if (!editor || editor !== findComposer() || !controllerIsOwner()) return "Composer changed";
        if (!isDestinationConversationReady()) return "Conversation is loading";
        if (!v19UiRoute(currentRouteKey())) return "Conversation not supported";
        v19RootRoute(currentRouteKey()) && nativeMentionDraft(editor);
        const form = editor.closest("form");
        if (!form) return "Native composer unavailable";
        if (imagePresent(editor) || imageUploading(form)) return "Attachment still present or uploading";
        if (nativeDictationRow(editor)) return "Finish or cancel dictation";
        if ((!allowEmbedded || editor?.textContent?.includes(APP_MENTION_PREFIX)) && unsupportedDraftNode(editor)) return "Embedded content cannot be restored exactly";
        return "";
    }
    function unsupportedDraftNode(editor) {
        if (editor?.textContent?.includes(APP_MENTION_PREFIX)) return editor;
        const structured = nativeMentionDraft(editor) !== null;
        return Array.from(editor?.querySelectorAll?.('img,video,audio,iframe,canvas,svg,object,embed,input,button,[data-mention],[contenteditable="false" i]') || []).find(n => !isNativeEditorDecoration(n, editor) && !(structured && appMentionAttributes(n.closest(APP_MENTION_SELECTOR))));
    }
    function nativeDraftRestoreEligible(editor) {
        return !nativeDraftBlocker(editor);
    }
    function nativeCaptureEligible(editor) {
        return settings.nextPromptQueueEnabled && (!nativeDraftBlocker(editor, !0) || imageEligible(editor));
    }
    async function activateTypedInlineQueue(editor, kind, expected, route, attempt = null) {
        if (ownsNativeEdit(editor) || route !== currentRouteKey()) {
            inlineNotice("Finish or cancel the current edit first · draft preserved");
            return;
        }
        const pending = getActiveNextPromptQueueState().items.find(i => i.attachmentTransferPending);
        if (pending && !imageNativePresent(editor) && !imageUploading(editor.closest("form"))) {
            cleanTransferReady(pending, editor) || await new Promise(r => window.setTimeout(r, 700));
            if (route !== currentRouteKey() || editor !== findComposer() || nativeCaptureRaw(editor) !== expected) return;
            hasClearedImageTransfer(pending) && cleanTransferReady(pending, editor) && await finishImageTransfer(pending);
            const raw = expected.replace(/^\/queue(?:[ \t]|\r?\n)?/, "");
            if (raw === pending.prompt) {
                inlineNotice("Attachment message already queued · change or clear this draft");
                return;
            }
        }
        const stale = imageDraft;
        if (stale?.route === route && (stale.invalid || stale.failed || stale.seen) && !imageCaptureFlight && !imageReplay && !imageNativePresent(editor) && !imageUploading(editor.closest("form"))) {
            let absent = !0;
            for (let n = 0; n < 5; n++) {
                await new Promise(r => window.setTimeout(r, 150));
                if (!settings.nextPromptQueueEnabled || !controllerIsOwner() || route !== currentRouteKey() || editor !== findComposer() || nativeCaptureRaw(editor) !== expected) return;
                if (imageDraft !== stale || imageCaptureFlight || imageReplay || imageNativePresent(editor) || imageUploading(editor.closest("form"))) {
                    absent = !1;
                    break;
                }
            }
            absent && imageDraft === stale && (stale.invalid || stale.failed || attachmentDraftWasCleared(stale) || stale.emptySince && Date.now() - stale.emptySince > 4e3) && (imageDraft = null);
        }
        if (imagePresent(editor)) {
            attempt && (attempt.dispatched = !0);
            await queueImageDraft(editor, kind, expected, route);
            return;
        }
        if (!expected.trim()) {
            inlineNotice("Write a message or attach a file to schedule it");
            return;
        }
        if (ownsNativeEdit(editor) || route !== currentRouteKey() || !nativeCaptureEligible(editor) || nativeCaptureRaw(editor) !== expected || isExtensionFillingComposer) {
            inlineNotice((settings.nextPromptQueueEnabled ? nativeDraftBlocker(editor) || "Composer changed during capture" : "Automation disabled") + " · draft preserved");
            return;
        }
        const text = kind === "slash" || kind === "send-later" && /^\/queue(?=\s|$)/.test(expected) ? expected.replace(/^\/queue(?:[ \t]|\r?\n)?/, "") : expected;
        if (!text.trim()) {
            showNextPromptQueueStatus(uiText("Text nach /queue eingeben", "Type a message after /queue"));
            return;
        }
        if (v19RootRoute(route) && [ "send-later", "explicit", "slash", "auto" ].includes(kind)) {
            attempt && (attempt.dispatched = !0);
            captureRootSchedule(editor, 0, route, text);
            return;
        }
        if (backgroundQueueEnabledFor(route)) {
            await commitPlainCapture(editor, expected, route, text, null, attempt);
            return;
        }
        const previous = nativeCapturedDrafts.get(editor);
        if (!previous || previous.route !== route || previous.raw !== expected) {
            const state = getActiveNextPromptQueueState();
            state.modeConfigured;
            if (!queueRepeatedMessage(text, 1, !0)) return;
            nativeCapturedDrafts.set(editor, {
                route: route,
                raw: expected
            });
        }
        if (route !== currentRouteKey() || editor !== findComposer() || nativeCaptureRaw(editor) !== expected) return;
        isExtensionFillingComposer = !0;
        try {
            editor.focus();
            if (typeof editor.value === "string") editor.select(); else {
                const selection = window.getSelection();
                if (!selection) return;
                const range = document.createRange();
                range.selectNodeContents(editor);
                selection.removeAllRanges();
                selection.addRange(range);
            }
            document.execCommand("delete", !1, null);
        } catch {} finally {
            isExtensionFillingComposer = !1;
        }
        if (nativeCaptureRaw(editor).trim()) {
            showNextPromptQueueStatus(uiText("Gespeichert · Entwurf manuell löschen", "Queued · clear remaining draft manually"));
            return;
        }
        nativeCapturedDrafts.delete(editor);
        lastNativeComposerActivityAt = 0;
        window.__turnrelayQueueGuardV1?.clear?.(editor);
        mountInlineQueue();
    }
    const PLAIN_CAPTURE_KEY = "trV19.plainCapture.v1";
    function plainCaptures() {
        try {
            const rows = JSON.parse(sessionStorage.getItem(PLAIN_CAPTURE_KEY) || "[]");
            return Array.isArray(rows) ? rows.filter(x => x && (BACKGROUND_ROUTE_RE.test(x.route) || !1) && typeof x.raw === "string" && typeof x.item?.id === "string" && x.item.id.startsWith("plain-") && x.item.routeKey === x.route && Number.isInteger(x.version) && x.version >= 0 && x.item.repeatTotal === 1 && x.item.repeatRemaining === 1 && (x.item.prompt === x.raw || x.item.prompt === x.raw.replace(/^\/queue(?:[ \t]|\r?\n)?/, ""))).slice(0, 32) : [];
        } catch {
            return [];
        }
    }
    function findPlainCapture(route, raw) {
        return plainCaptures().find(row => row.route === route && row.raw === raw);
    }
    function savePlainCaptures(rows) {
        try {
            if (rows.length > 32 || JSON.stringify(rows).length > 25e4) return !1;
            rows.length ? sessionStorage.setItem(PLAIN_CAPTURE_KEY, JSON.stringify(rows)) : sessionStorage.removeItem(PLAIN_CAPTURE_KEY);
            return !0;
        } catch {
            return !1;
        }
    }
    async function commitPlainCapture(editor, expected, route, text, modeHint = null, attempt = null, independent = !1) {
        if (plainCaptureFlight || !v19FeatureRoute(route)) {
            inlineNotice("Capture in progress or conversation unavailable · draft preserved");
            return;
        }
        plainCaptureFlight = !0;
        const epoch = captureRouteEpoch;
        const current = () => epoch === captureRouteEpoch && route === currentRouteKey() && editor === findComposer() && nativeCaptureEligible(editor) && !ownsNativeEdit(editor) && nativeCaptureRaw(editor) === expected;
        let row = findPlainCapture(route, expected), scheduledItemId = null;
        try {
            if (!current()) return;
            if (!row) {
                backgroundHydratedRoute !== route && await hydrateBackgroundQueue();
                await backgroundQueueSync;
                if (!current() || backgroundHydratedRoute !== route) return;
                const state = getActiveNextPromptQueueState();
                if (state.pausedForHandoff || legacyRouteProtected() || state.items.length >= 100 || pendingQueueAdds.some(x => x.route === route)) {
                    inlineNotice("Queue unavailable or full · draft preserved");
                    return;
                }
                const now = Date.now();
                const item = normalizeNextPromptQueueState({
                    ...state,
                    items: [ {
                        id: "plain-" + queueActionId(),
                        routeKey: route,
                        prompt: text,
                        source: "native-capture",
                        queuedAt: now,
                        repeatRemaining: 1,
                        repeatTotal: 1
                    } ]
                }).items[0];
                row = {
                    route: route,
                    raw: expected,
                    item: item,
                    version: 0
                };
                if (!savePlainCaptures([ ...plainCaptures(), row ])) {
                    inlineNotice("Queue capture journal unavailable · draft preserved");
                    return;
                }
            }
            if (!current()) return;
            if (attempt?.dictation?.cancelled) return;
            attempt && (attempt.dispatched = !0);
            const response = await backgroundRequest({
                type: "cgpt-bg-enqueue",
                route: route,
                item: row.item,
                fallbackState: readNextPromptQueueState()
            });
            if (!response.ok) {
                [ "workflow-conflict", "queue-full", "handoff-source-frozen", "edit-in-progress", "invalid-item", "duplicate-id-conflict", "invalid-initial-state", "invalid-route" ].includes(response.error) && savePlainCaptures(plainCaptures().filter(x => x.item.id !== row.item.id));
                response.error === "workflow-conflict" && (composerModesAt = 0);
                inlineNotice("Queue: " + (response.error || "not confirmed") + " · draft preserved");
                return;
            }
            if (current()) {
                const partialEmbedded = Boolean(unsupportedDraftNode(editor));
                if (response.state && response.revision >= (backgroundQueueRevisions.get(route) || 0) && !pendingQueueAdds.some(x => x.route === route) && !peerEditLocked()) {
                    const queues = readNextPromptQueues();
                    queues[route] = response.state;
                    backgroundQueueApplying = !0;
                    try {
                        persistNextPromptQueues(queues);
                    } finally {
                        backgroundQueueApplying = !1;
                    }
                    rememberBackgroundQueueState(route, response.state, response.revision);
                    nextPromptQueueState = readNextPromptQueueState();
                } else backgroundHydratedRoute = "";
                scheduledItemId = row.item.id;
                setExactNativeDraft(editor, "");
                syncSplitReadiness(editor);
                if (nativeCaptureRaw(editor).trim()) inlineNotice("Queued · clear remaining draft manually"); else {
                    savePlainCaptures(plainCaptures().filter(x => x.item.id !== row.item.id));
                    lastNativeComposerActivityAt = 0;
                    window.__turnrelayQueueGuardV1?.clear?.(editor);
                }
                partialEmbedded && inlineNotice(uiText("Text eingeplant · nicht unterstützte Einbettungen ausgelassen", "Text queued · unsupported embeds omitted"));
            }
        } catch {
            inlineNotice("Queue unavailable · draft preserved");
        } finally {
            plainCaptureFlight = !1;
            scheduledItemId && route === currentRouteKey() ? revealScheduledCapture(route, scheduledItemId) : mountInlineQueue();
        }
    }
    let nativeCaptureButton = null;
    function splitIcon(lightning) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("width", lightning ? "18" : "20");
        svg.setAttribute("height", lightning ? "18" : "20");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        if (lightning) {
            svg.setAttribute("viewBox", "0 0 24 24");
            svg.setAttribute("fill", "none");
            svg.setAttribute("stroke", "currentColor");
            svg.setAttribute("stroke-width", "1.75");
            svg.setAttribute("stroke-linejoin", "round");
            path.setAttribute("d", "M13 2 4 14h7l-1 8 10-12h-7l1-8Z");
        } else {
            svg.setAttribute("viewBox", "0 0 50 50");
            svg.setAttribute("fill", "currentColor");
            path.setAttribute("fill-rule", "evenodd");
            path.setAttribute("transform", "translate(.5 .5)");
            path.setAttribute("d", "M38.78,48.00L42.00,47.10L46.06,44.00L48.10,41.00L49.25,36.00L48.34,31.00L46.00,27.39L43.00,24.94L37.45,23.00L39.66,15.00L43.32,5.00L43.54,3.00L43.00,2.18L41.00,1.46L26.00,9.12L18.00,12.46L2.00,20.34L0.68,22.00L1.18,23.00L4.00,24.32L18.00,26.66L24.02,35.00L25.43,41.00L28.00,44.63L32.00,47.34L36.00,48.23L38.78,48.00ZM19.00,23.46L12.00,22.34L7.82,21.00L14.00,18.54L31.00,9.88L32.68,10.00L19.00,23.46ZM25.00,30.62L21.88,26.00L22.32,25.00L37.00,10.32L37.68,11.00L36.68,13.00L34.00,22.68L28.00,26.91L25.00,30.62ZM40.00,45.13L37.00,45.58L34.00,45.32L30.04,43.00L27.76,40.00L26.79,36.00L27.57,32.00L29.53,29.00L33.00,26.57L37.00,25.79L41.00,26.76L44.00,29.04L46.32,33.00L46.43,38.00L45.17,41.00L43.00,43.41L40.00,45.13ZM42.00,39.00L42.33,38.00L38.33,35.00L37.67,29.00L37.00,28.00L36.00,28.00L35.50,29.00L35.50,36.00L36.00,37.00L41.00,39.50L42.00,39.00Z");
        }
        svg.append(path);
        return svg;
    }
    function queueFeatureHelp(node, de, en) {
        node.disabled ? coreFeatureHelp(node, "Derzeit gesperrt. Laufende Aktion oder Queue prüfen.", "Currently locked. Review the ongoing action or queue.") : coreFeatureHelp(node, de, en);
    }
    function coreFeatureHelp(node, de, en) {
        const description = uiText(de, en);
        globalThis.__trFeatureHelpV1 ? globalThis.__trFeatureHelpV1.register(node, description) : node.title !== description && (node.title = description);
        node.getAttribute("aria-description") !== description && node.setAttribute("aria-description", description);
    }
    let draftReadinessTimer = 0, draftReadinessEditor = null, draftReadinessNonempty = null;
    function cancelDraftReadiness() {
        draftReadinessTimer && window.clearTimeout(draftReadinessTimer);
        draftReadinessTimer = 0;
        draftReadinessEditor = null;
        draftReadinessNonempty = null;
    }
    function scheduleDraftReadiness(editor, inputType) {
        const text = typeof editor.value === "string" ? editor.value : editor.textContent || "";
        const nonempty = Boolean(text.trim());
        if (draftReadinessEditor !== editor || draftReadinessNonempty !== nonempty || inputType !== "insertText") {
            cancelDraftReadiness();
            draftReadinessEditor = editor;
            draftReadinessNonempty = nonempty;
            syncSplitReadiness(editor);
            return;
        }
        draftReadinessTimer && window.clearTimeout(draftReadinessTimer);
        let armed = !1;
        const timer = window.setTimeout(() => {
            if (!armed || draftReadinessTimer !== timer) return;
            draftReadinessTimer = 0;
            controllerIsOwner() && editor.isConnected && editor === findComposer() && nativeCaptureButton?.isConnected && nativeCaptureButton.closest("form") === editor.closest("form") && syncSplitReadiness(editor);
        }, 180);
        draftReadinessTimer = timer;
        armed = !0;
    }
    function observePlainDraftReadiness(mutations, scope) {
        if (!scope || !nativeCaptureButton?.isConnected || isExtensionFillingComposer) return;
        for (const mutation of mutations) {
            if (mutation.type !== "characterData" && mutation.type !== "childList") continue;
            const target = mutation.target instanceof Element ? mutation.target : mutation.target?.parentElement;
            if (!target || !scope.contains(target) || isExtensionUi(target)) continue;
            const editor = target.closest('#prompt-textarea,textarea,[contenteditable="true"][role="textbox"],.ProseMirror[contenteditable="true"]');
            if (!editor || editor.closest("form") !== nativeCaptureButton.closest("form") || !isPlainDraftMutation(mutation)) continue;
            const nonempty = Boolean((typeof editor.value === "string" ? editor.value : editor.textContent || "").trim());
            if (draftReadinessEditor === editor && draftReadinessNonempty === nonempty) continue;
            if (!controllerIsOwner() || editor !== findComposer() || ownsNativeEdit(editor)) continue;
            scheduleDraftReadiness(editor, "provider-draft");
            return;
        }
    }
    function paintCaptureProgress() {
        if (!nativeCaptureButton) return;
        const busy = Boolean(requestedCapture && requestedCapture.route === currentRouteKey());
        nativeCaptureButton.getAttribute("aria-busy") !== String(busy) && nativeCaptureButton.setAttribute("aria-busy", String(busy));
        busy && nativeCaptureButton.dataset.ready !== "false" && (nativeCaptureButton.dataset.ready = "false");
    }
    function syncNativeActionColor(target, source) {
        if (typeof window.getComputedStyle !== "function" || !target || !source || !source.isConnected || source.disabled || source.getAttribute("aria-disabled") === "true" || source.matches(":hover") || !isRenderedInteractive(source)) return;
        const style = window.getComputedStyle(source), bg = style.backgroundColor, fg = style.color;
        if (!bg || bg === "transparent" || /^rgba\(.*[, ]0(?:\.0+)?\)$/.test(bg) || style.backgroundImage !== "none") return;
        for (const [name, value] of [ [ "--tr-native-action-bg", bg ], [ "--tr-native-action-fg", fg ] ]) target.style.getPropertyValue(name) !== value && target.style.setProperty(name, value);
    }
    function syncSplitReadiness(editor, queueState) {
        if (!nativeCaptureButton) return;
        paintCaptureProgress();
        const transcribing = Boolean(dictationIntent && dictationIntent.route === currentRouteKey());
        nativeCaptureButton.disabled !== transcribing && (nativeCaptureButton.disabled = transcribing);
        const raw = editor ? nativeCaptureRaw(editor) : "";
        const text = raw.replace(/^\/queue(?=\s|$)[ \t\r\n]*/, "");
        const hasFile = Boolean(editor && imageDraft?.route === currentRouteKey() && imageDraft.files?.length);
        const ready = String(Boolean(!transcribing && !nativeCaptureButton.hidden && !requestedCapture && !imageCaptureFlight && !imageReplay && !nativeEditAcquiring && editor && (text.trim() || hasFile) && !ownsNativeEdit(editor) && editJournal()?.route !== currentRouteKey() && !peerEditLocked() && nativeCaptureEligible(editor) && (!hasFile || !imageTransferPending(queueState || getActiveNextPromptQueueState()))));
        nativeCaptureButton.dataset.ready !== ready && (nativeCaptureButton.dataset.ready = ready);
        if (ready === "true") {
            const form = queueComposerScope(editor);
            const source = form?.querySelector('button[data-testid="send-button"],button[data-testid="composer-send-button"],button[data-testid="composer-submit-button"],button[data-testid="submit-button"],button#composer-submit-button,button#send-button');
            source && isExplicitSendButton(source) && syncNativeActionColor(nativeCaptureButton, source);
        }
        const label = transcribing ? uiText("Diktat wird transkribiert", "Transcribing dictation") : uiText("Später senden", "Send later");
        nativeCaptureButton.getAttribute("aria-label") !== label && nativeCaptureButton.setAttribute("aria-label", label);
        if (transcribing) coreFeatureHelp(nativeCaptureButton, "Diktat wird automatisch eingeplant, sobald der Text fertig ist.", "Dictation will be scheduled automatically when the transcript is ready."); else {
            const limit = ready === "false" && hasFile ? attachmentLimitHelp(imageDraft) : null;
            if (limit) coreFeatureHelp(nativeCaptureButton, ...limit); else if (ready === "false" && hasFile && imageDraft.invalid) coreFeatureHelp(nativeCaptureButton, "Anhänge nicht eindeutig erfasst. Entfernen und erneut anhängen.", "Attachments could not be matched reliably. Remove and attach again."); else if (ready === "false" && hasFile && imageUploading(queueComposerScope(editor))) coreFeatureHelp(nativeCaptureButton, "Warte auf den Abschluss des Uploads.", "Waiting for the attachment upload to finish."); else if (ready === "false" && editor && imageNativePresent(editor) && !hasFile) coreFeatureHelp(nativeCaptureButton, "Originaldatei nicht erfasst · erneut anhängen", "Original file not captured · attach again"); else if (ready === "false" && hasFile && editor && !imageReady(editor)) coreFeatureHelp(nativeCaptureButton, "Dateivorschau noch nicht eindeutig zugeordnet", "Waiting for an identifiable attachment preview"); else {
                ready === "false" && editor && v19RootRoute(currentRouteKey()) && nativeMentionDraft(editor);
                editor && unsupportedDraftNode(editor) ? coreFeatureHelp(nativeCaptureButton, "Verfügbaren Text einplanen; unbekannte Einbettungen können fehlen", "Queue available text; unknown embeds may be omitted") : coreFeatureHelp(nativeCaptureButton, "Später senden (Alt+Q)", "Send later (Alt+Q)");
            }
        }
        transcribing || nativeCaptureButton.hidden || !settings.nextPromptQueueEnabled ? nativeCaptureButton.removeAttribute("aria-keyshortcuts") : nativeCaptureButton.getAttribute("aria-keyshortcuts") !== "Alt+Q" && nativeCaptureButton.setAttribute("aria-keyshortcuts", "Alt+Q");
    }
    function nativeScheduleAnchor(form) {
        const controls = [ ...form.querySelectorAll('button,[role="button"]') ].filter(b => !isExtensionUi(b));
        const native = controls.find(b => isNativeGenerationStop(b, form) && isRenderedInteractive(b)) || controls.find(b => /^(send-button|composer-send-button|composer-submit-button|submit-button)$/.test(b.getAttribute("data-testid") || "") && isRenderedInteractive(b)) || controls.find(b => isVoiceReadyControl(b) && isRenderedInteractive(b)) || controls.find(b => getButtonType(b) === "submit" && isRenderedInteractive(b));
        if (!native) return null;
        let anchor = native;
        const group = native.closest(".justify-self-end .flex.items-center");
        while (anchor.parentElement && anchor.parentElement !== form && anchor.parentElement !== group && anchor.parentElement.children.length === 1) {
            const wrapper = anchor.parentElement;
            const outer = wrapper.parentElement;
            const outerDisplay = outer ? window.getComputedStyle(outer).display : "";
            if (outerDisplay === "grid" || outerDisplay === "inline-grid") break;
            anchor = wrapper;
        }
        const parent = anchor.parentElement;
        if (parent) {
            const display = window.getComputedStyle(parent).display;
            if (display === "grid" || display === "inline-grid") return null;
        }
        return anchor;
    }
    function mountNativeCaptureButton(editor, form, queueState) {
        if (!form || !editor) return;
        const anchor = nativeScheduleAnchor(form);
        if (!nativeCaptureButton) {
            for (const n of document.querySelectorAll("#tr-native-capture[data-cgpt-lb-ui]")) n.remove();
            const button = document.createElement("button");
            button.id = "tr-native-capture";
            button.type = "button";
            button.setAttribute("data-cgpt-lb-ui", "true");
            button.append(splitIcon(!1));
            button.addEventListener("pointerdown", e => e.preventDefault());
            button.addEventListener("click", e => {
                const current = findComposer();
                if (!e.isTrusted || button !== nativeCaptureButton || !controllerIsOwner()) return;
                if (!current || current.closest("form") !== button.closest("form")) {
                    inlineNotice("Composer is remounting · retry Send later");
                    return;
                }
                scheduleNativeCapture(current, "send-later");
            });
            nativeCaptureButton = button;
        }
        if (anchor?.parentElement) {
            if (nativeCaptureButton.nextElementSibling !== anchor || nativeCaptureButton.parentElement !== anchor.parentElement) {
                if (!nativeCaptureButton.isConnected || nativeCaptureButton.parentElement !== anchor.parentElement) for (const clone of form.querySelectorAll("#tr-native-capture[data-cgpt-lb-ui]")) clone !== nativeCaptureButton && clone.remove();
                anchor.parentElement.insertBefore(nativeCaptureButton, anchor);
            }
        } else {
            const row = form.querySelector('[class*="ComposerLayoutFooter-"] .justify-self-end .flex.items-center');
            const fallback = row || form;
            const grid = node => [ "grid", "inline-grid" ].includes(window.getComputedStyle(node).display);
            const unsafe = grid(fallback) || !row && [ ...form.querySelectorAll("button") ].some(b => !isExtensionUi(b) && isRenderedInteractive(b) && (isExplicitSendButton(b) || isNativeGenerationStop(b, form) || isVoiceReadyControl(b)) && grid(b.parentElement));
            unsafe ? nativeCaptureButton.remove() : nativeCaptureButton.isConnected && form.contains(nativeCaptureButton) || fallback.append(nativeCaptureButton);
        }
        syncSplitReadiness(editor, queueState);
    }
    let requestedCapture = null;
    function scheduleNativeCapture(editor, kind, attempt = null) {
        const expected = nativeCaptureRaw(editor), route = currentRouteKey();
        if (nativeEditAcquiring || ownsNativeEdit(editor)) return Promise.resolve();
        if (editJournal()?.route === route) {
            inlineSignature = "";
            mountInlineQueue();
            inlineNotice(uiText("Bearbeitung fortsetzen oder abbrechen · Entwurf erhalten", "Resume or cancel the previous edit · draft preserved"));
            return Promise.resolve();
        }
        if (dictationIntent && dictationIntent.route === route && attempt?.dictation !== dictationIntent) {
            inlineNotice(uiText("Diktat wird transkribiert und eingeplant", "Transcribing and scheduling dictation"));
            return Promise.resolve();
        }
        const allowed = () => !attempt?.dictation || dictationIntent === attempt.dictation && !attempt.dictation.cancelled;
        if (requestedCapture?.editor === editor && requestedCapture.route === route && requestedCapture.expected === expected) return requestedCapture.done;
        const intent = {
            editor: editor,
            kind: kind,
            expected: expected,
            route: route,
            at: Date.now(),
            done: null
        };
        requestedCapture = intent;
        paintCaptureProgress();
        intent.done = Promise.resolve().then(async () => {
            try {
                while (requestedCapture === intent && (plainCaptureFlight || imageCaptureFlight)) {
                    if (Date.now() - intent.at >= 15e3) {
                        inlineNotice("Capture still busy · draft preserved · retry Send later");
                        return;
                    }
                    if (route !== currentRouteKey() || editor !== findComposer() || nativeCaptureRaw(editor) !== expected) return;
                    await new Promise(resolve => window.setTimeout(resolve, 200));
                }
                if (kind === "send-later" && !isDestinationConversationReady() && pendingChatSwitch?.route === route) {
                    const transition = pendingChatSwitch;
                    while (pendingChatSwitch === transition && !isDestinationConversationReady()) {
                        if (!allowed() || requestedCapture !== intent || route !== currentRouteKey() || editor !== findComposer() || nativeCaptureRaw(editor) !== expected) return;
                        if (Date.now() - intent.at >= 15e3) {
                            inlineNotice("Conversation is loading · draft preserved · retry Send later");
                            return;
                        }
                        await new Promise(resolve => window.setTimeout(resolve, 150));
                    }
                }
                allowed() && requestedCapture === intent && route === currentRouteKey() && editor === findComposer() && nativeCaptureRaw(editor) === expected && await activateTypedInlineQueue(editor, kind, expected, route, attempt);
            } catch {
                inlineNotice("Capture unavailable · draft preserved · retry Send later");
            } finally {
                if (requestedCapture === intent) {
                    requestedCapture = null;
                    syncSplitReadiness(findComposer());
                }
            }
        });
        return intent.done;
    }
    function configureComposerGuard() {
        window.__turnrelayQueueGuardV1?.configure?.({
            enabled: () => settings.nextPromptQueueEnabled && controllerIsOwner(),
            primary: editor => editor === findComposer(),
            scope: queueComposerScope,
            queueShortcut: editor => Boolean(!!v19UiRoute(currentRouteKey()) && editor === findComposer() && nativeCaptureButton?.isConnected && !nativeCaptureButton.hidden && !nativeCaptureButton.disabled && nativeCaptureButton.closest("form") === editor.closest("form")),
            eligible: nativeCaptureEligible,
            imageReady: imageReady,
            imagePresent: imagePresent,
            captureFiles: captureImageFiles,
            adoptEarlyFiles: adoptEarlyAttachmentFiles,
            transferLocked: editor => Boolean(editor && editor === findComposer() && (imageCaptureFlight && imageDraft?.route === currentRouteKey() || imageReplay?.route === currentRouteKey() && !imageReplay.clicked)),
            automated: () => isExtensionFillingComposer || Boolean(providerReceiptFlight || clickFirstDirectFlight || imageCaptureFlight || imageReplay),
            busy: () => Boolean(findHourlyStopButton()),
            busyEnter: () => settings.queueBusyEnter === !0 && editJournal()?.route !== currentRouteKey() && void 0 !== currentRouteKey() && !imageTransferPending(getActiveNextPromptQueueState()),
            editing: editor => nativeEditMode(editor) || !1,
            editAction: (editor, key) => {
                if (!ownsNativeEdit(editor)) {
                    !nativeEditMode(editor) || nativeEditAcquiring || inlineEdit || (key === "Escape" ? recoverNativeDraft(!1, !1) : resumeInterruptedNativeEdit());
                    return !0;
                }
                if (key === "Escape" || key === "Enter") {
                    finishNativeEdit(key === "Enter");
                    return !0;
                }
                return !1;
            },
            capture: scheduleNativeCapture
        });
    }
    function listenForComposerActivity() {
        for (const type of [ "paste", "drop", "change" ]) window.addEventListener(type, captureImageFiles, !0);
        document.addEventListener("click", event => {
            if (!event.isTrusted) return;
            const button = event.target?.closest?.("button");
            if (!button || isExtensionUi(button) || !imageDraft && !imageReplay) return;
            const form = findComposer()?.closest?.("form");
            if (imageButtons(form).includes(button)) {
                const d = imageDraft;
                if (d) {
                    d.invalid = !0;
                    d.removed = !0;
                    d.emptySince = 0;
                }
                imageReplay && !imageReplay.clicked && (imageReplay = null);
                for (const delay of [ 800, 1800 ]) window.setTimeout(() => {
                    if (imageDraft === d && d && !imageNativePresent(findComposer()) && !imageUploading(form)) {
                        imageDraft = null;
                        queueUiDirty = !0;
                        scheduleScan();
                    }
                }, delay);
            }
        }, !0);
        window.__trV19ConfigureComposerGuard = () => {
            controllerIsOwner() && configureComposerGuard();
        };
        configureComposerGuard();
        document.addEventListener("input", event => {
            if (isExtensionFillingComposer || !controllerIsOwner() || isExtensionUi(event.target) || !findComposerFromTarget(event.target)) return;
            const inputEditor = findComposerFromTarget(event.target);
            if (ownsNativeEdit(inputEditor)) {
                persistNativeEdit();
                return;
            }
            const editor = event.target;
        }, !0);
        document.addEventListener("click", event => {
            const target = event.target instanceof Element ? event.target : null;
            event.isTrusted && target?.closest('a[href*="/c/"],a[href="/"],[data-testid*="new-chat"]') && (newChatSubmitWitness = null);
            if (event.isTrusted && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
                rememberConversationLinkNavigation(target);
            }
            const button = target && target.closest ? target.closest("button") : null;
            if (!button || isExtensionUi(button)) return;
            const testId = String(button.getAttribute("data-testid") || "").toLowerCase();
            const label = String(button.getAttribute("aria-label") || button.textContent || "").toLowerCase();
            if (isExplicitSendButton(button) || testId.includes("send") || label.includes("send") || label.includes("senden") || label.includes("abschicken")) {
                const editor = findComposer();
                event.isTrusted && !isExtensionFillingComposer && isExplicitSendButton(button) && editor && button.closest("form") === editor.closest("form") && observeNewChatNativeSubmit(editor);
                markActiveReply("send-click", 48e4);
                scheduleScan(!0);
            }
            if (isNativeGenerationStop(button)) {
                markActiveReply("stop-control-visible", 48e4);
                scheduleScan(!0);
            }
        }, {
            passive: !0,
            capture: !0
        });
        document.addEventListener("submit", event => {
            if (!event.isTrusted || isExtensionFillingComposer || !controllerIsOwner()) return;
            const editor = findComposer();
            editor && editor.closest("form") === event.target && !ownsNativeEdit(editor) && observeNewChatNativeSubmit(editor);
        }, !0);
        const trackNativeComposerActivity = event => {
            if (event.isTrusted === !1 || isExtensionFillingComposer) return;
            const target = event.target instanceof Element ? event.target : null;
            if (!target || isExtensionUi(target) || !target.closest) return;
            const nativeEditor = findComposerFromTarget(target);
            if (!nativeEditor || ownsNativeEdit(nativeEditor)) return;
            lastNativeComposerActivityAt = Date.now();
            queuedComposerOwnership = null;
            if (event.type === "beforeinput") return;
            const captured = nativeCapturedDrafts.get(nativeEditor);
            captured && nativeCaptureRaw(nativeEditor) !== captured.raw && nativeCapturedDrafts.delete(nativeEditor);
            nativeCaptureButton?.isConnected && nativeCaptureButton.closest("form") === nativeEditor.closest("form") && scheduleDraftReadiness(nativeEditor, event.inputType);
        };
        document.addEventListener("input", trackNativeComposerActivity, {
            capture: !0
        });
        document.addEventListener("beforeinput", trackNativeComposerActivity, {
            capture: !0
        });
        document.addEventListener("keydown", event => {
            const target = event.target instanceof Element ? event.target : null;
            if (!target || isExtensionUi(target) || !target.closest) return;
            const composer = findComposerFromTarget(target);
            if (!composer || ownsNativeEdit(composer)) return;
            if (event.isTrusted !== !1 && !isExtensionFillingComposer && event.key !== "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey) {
                lastNativeComposerActivityAt = Date.now();
                isExtensionFillingComposer || (queuedComposerOwnership = null);
            }
            if (event.key === "Enter" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
                !event.isTrusted || event.isComposing || event.repeat || isExtensionFillingComposer || observeNewChatNativeSubmit(composer);
                markActiveReply("composer-enter", 48e4);
            }
        }, {
            capture: !0
        });
    }
    const transientLockAges = new Map;
    let transientLockRoute = "", transientLockTick = 0, transientQueueProgress = "";
    function expiredTransientLock(entries, ages, now) {
        for (const [name, value, limit] of entries) {
            if (!value) {
                ages.delete(name);
                continue;
            }
            const old = ages.get(name);
            if (!old || old.value !== value) {
                ages.set(name, {
                    value: value,
                    at: now
                });
                continue;
            }
            if (now - old.at >= limit) return name;
        }
        return "";
    }
    function stopStalledAutomation(name) {
        if (automationWatchdogStopped || !controllerIsOwner()) return;
        const editor = findComposer(), form = queueComposerScope(editor);
        automationWatchdogStopped = !0;
        controllerRetired = !0;
        window.__turnrelayQueueGuardV1?.configure?.({
            enabled: () => !1
        });
        cleanup();
        releaseInlineGeometry();
        inlineRoot?.remove();
        splitRoot?.remove();
        nativeCaptureButton?.remove();
        dictationLaterButton?.remove();
        for (const el of document.querySelectorAll("[data-tr-v19-editing]")) {
            el.removeAttribute("data-tr-v19-editing");
        }
        for (const el of document.querySelectorAll(".tr-v19-edit-actions,.tr-v19-edit-header")) el.remove();
        const bar = document.createElement("div");
        bar.id = "tr-automation-timeout";
        bar.dataset.cgptLbUi = "true";
        bar.className = "tr-v19-edit-actions";
        bar.setAttribute("role", "status");
        const label = document.createElement("span");
        label.textContent = uiText("Automatik-Timeout · ChatGPT frei", "Automation timeout · ChatGPT available");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = uiText("Automatik neu starten", "Restart automation");
        button.addEventListener("click", () => {
            const current = findComposer() || document.querySelector("#prompt-textarea");
            if (nativeCaptureRaw(current).trim() || current?.closest("form")?.querySelector('[data-testid*="attachment"],[data-testid*="file-preview"]')) {
                label.textContent = uiText("Entwurf zuerst senden oder sichern, dann neu starten", "Send or save your draft before restarting");
                return;
            }
            location.reload();
        });
        bar.append(label, button);
        form?.parentElement ? form.parentElement.insertBefore(bar, form) : document.body?.append(bar);
        debug("automation lock timeout", name);
    }
    function watchTransientLocks(now = Date.now()) {
        const route = currentRouteKey(), state = getActiveNextPromptQueueState();
        const progress = JSON.stringify(state.items.map(i => [ i.id, i.repeatRemaining ]));
        if (progress !== transientQueueProgress) {
            transientLockAges.clear();
            transientQueueProgress = progress;
        }
        if (route !== transientLockRoute || now - transientLockTick > 1e4) {
            transientLockAges.clear();
            transientLockRoute = route;
        }
        transientLockTick = now;
        const name = expiredTransientLock([ [ "hydrate", backgroundHydrateFlight, 45e3 ], [ "peer-refresh", peerQueueRefreshFlight, 45e3 ], [ "claim", backgroundClaimFlight, 3e4 ], [ "receipt-recovery", backgroundRecoveryFlight, 3e4 ], [ "send-now", sendNowRequestFlight, 3e4 ], [ "review", reviewResolutionFlight, 3e4 ], [ "edit-acquire", nativeEditAcquiring, 3e4 ], [ "edit-recovery", editRecoveryFlight, 3e4 ], [ "edit-finish", inlineEdit?.finishing, 45e3 ], [ "capture", requestedCapture, 45e3 ], [ "image-capture", imageCaptureFlight, 9e4 ], [ "capture-action", plainCaptureFlight, 9e4 ], [ "root-schedule", rootScheduleFlight, 45e3 ], [ "click-first", clickFirstDirectFlight, 6e4 ], [ "click-commit", clickFirstCommitFlight, 3e4 ], [ "dictation", dictationIntent, 12e4 ] ], transientLockAges, now);
        name && stopStalledAutomation(name);
    }
    function refreshQueueUi() {
        const mounted = document.body && typeof document.querySelectorAll === "function" && (queueUiDirty || Date.now() - lastQueueUiMountAt >= 4e3);
        if (!mounted && !inlineRoot?.isConnected && !nextPromptPanel && !nextPromptToggleButton) return;
        const state = getActiveNextPromptQueueState();
        watchTransientLocks();
        if (automationWatchdogStopped) return;
        watchNativeEditLease(state);
        mounted && mountInlineQueue(state);
        updateQueueCountdowns(Boolean(mounted && !inlineDrag), state);
    }
    function queuePollInterval() {
        const state = getActiveNextPromptQueueState(), route = currentRouteKey();
        if (state.items.length || state.pausedForHandoff || nextPromptSendFlight || nextPromptInputReady || pendingNativeClicks.length || pendingQueueAdds.length || pendingSendNow.length || backgroundClaim || backgroundHydrateFlight || backgroundQueueSyncFailed || peerQueueRefresh || editSyncRevisions.has(route) || "" === route || imageReplay || imageCaptureFlight || dictationIntent || plainCaptureFlight || readPlanAReplyBarrier() || getRecoveryState() || backgroundQueueEnabledFor(route) && backgroundHydratedRoute !== route) return 1500;
        return 4e3;
    }
    function armQueuePoll() {
        if (nextPromptQueueTimer) return;
        nextPromptQueueTimer = window.setInterval(() => {
            const now = Date.now();
            const interval = queuePollInterval();
            if (interval !== 1500 && now - lastQueuePollAt < interval) return;
            lastQueuePollAt = now;
            processNextPromptQueue("interval");
        }, 1500);
    }
    function startNextPromptQueueLoop() {
        if (nextPromptQueueTimer) return;
        lastQueuePollAt = 0;
        typeof document.getElementById === "function" ? renderNextPromptPanel() : document.body && typeof document.querySelectorAll === "function" && mountInlineQueue();
        armQueuePoll();
        nextPromptCountdownTimer || (nextPromptCountdownTimer = window.setInterval(refreshQueueUi, 1e3));
    }
    function stopNextPromptQueueLoop() {
        nextPromptDeadlineTimer && window.clearTimeout(nextPromptDeadlineTimer);
        nextPromptDeadlineTimer = 0;
        nextPromptDeadlineAt = 0;
        nextPromptQueueTimer && clearInterval(nextPromptQueueTimer);
        nextPromptQueueTimer = 0;
        nextPromptCountdownTimer && window.clearInterval(nextPromptCountdownTimer);
        nextPromptCountdownTimer = 0;
    }
    function resumeNextPromptQueueLoop() {
        stopNextPromptQueueLoop();
        lastQueuePollAt = 0;
        document.body && typeof document.querySelectorAll === "function" && mountInlineQueue();
        armQueuePoll();
        nextPromptCountdownTimer || (nextPromptCountdownTimer = window.setInterval(refreshQueueUi, 1e3));
        updateQueueCountdowns();
        checkNavigation();
        scheduleScan(!0);
    }
    function startNavigationWatcher() {
        window.addEventListener("cgpt-lb-locationchange", checkNavigation, {
            passive: !0
        });
        window.addEventListener("popstate", checkNavigation, {
            passive: !0
        });
        window.addEventListener("hashchange", checkNavigation, {
            passive: !0
        });
        navigationTimer = window.setInterval(checkNavigation, 3e3);
    }
    function startMaintenanceLoop() {
        stopMaintenanceLoop();
        if (!settings.enabled || !settings.maintenanceEnabled) return;
        const intervalMs = settings.maintenanceIntervalSec * 1e3;
        maintenanceTimer = window.setInterval(() => scheduleMaintenance("interval"), intervalMs);
    }
    function restartMaintenanceLoop() {
        startMaintenanceLoop();
        scheduleMaintenance("settings");
    }
    function stopMaintenanceLoop() {
        maintenanceTimer && clearInterval(maintenanceTimer);
        maintenanceTimer = 0;
        maintenanceGeneration++;
        maintenanceIdle && typeof cancelIdleCallback === "function" && cancelIdleCallback(maintenanceIdle);
        maintenanceTimeout && clearTimeout(maintenanceTimeout);
        maintenanceIdle = 0;
        maintenanceTimeout = 0;
        maintenanceScheduled = !1;
    }
    function scheduleMaintenance(reason) {
        if (!settings.enabled || !settings.maintenanceEnabled || !isLikelyChatSurface() || document.hidden) return;
        if (maintenanceScheduled) return;
        maintenanceScheduled = !0;
        const generation = maintenanceGeneration;
        const run = () => {
            if (generation !== maintenanceGeneration) return;
            maintenanceIdle = 0;
            maintenanceTimeout = 0;
            maintenanceScheduled = !1;
            if (document.hidden || !settings.enabled || !settings.maintenanceEnabled || !isLikelyChatSurface()) return;
            runMaintenance(reason);
        };
        typeof requestIdleCallback === "function" && typeof cancelIdleCallback === "function" ? maintenanceIdle = requestIdleCallback(run, {
            timeout: 1500
        }) : maintenanceTimeout = window.setTimeout(run, 750);
    }
    function runMaintenance(reason) {
        if (!settings.enabled || !settings.maintenanceEnabled || !isLikelyChatSurface()) return;
        lastMaintenanceAt = Date.now();
        if (isActiveReplyProtected()) {
            dispatchActiveStateToMain(!0, liveReplyState.reason || "active reply", 48e4);
            compactVolatileState(reason);
            ensureObserverTarget();
            scanAndApply();
            return;
        }
        dispatchMaintenanceToMain(reason);
        compactVolatileState(reason);
        ensureObserverTarget();
        scanAndApply();
    }
    function dispatchMaintenanceToMain(reason) {
        try {
            window.dispatchEvent(new CustomEvent("cgpt-lb-maintenance", {
                detail: JSON.stringify({
                    reason: String(reason || "interval"),
                    timestamp: Date.now()
                })
            }));
        } catch {}
    }
    function compactVolatileState(reason) {
        if (settings.apiTrimEnabled) if (lastApiStats && !statsApplyToThisPage(lastApiStats)) {
            lastApiStats = null;
            apiTrimmedCurrentConversation = !1;
            trimmedRouteKey = null;
        } else if (lastApiStats && isStaleTimestamp(lastApiStats.timestamp, 18e4)) {
            lastApiStats = null;
            hydrateTrimStateFromStorage();
        } else apiTrimmedCurrentConversation || hydrateTrimStateFromStorage(); else clearTrimMarkerForCurrentRoute();
        const currentTotal = lastDomMetrics.total || queryMessageTurns().length || 0;
        currentTotal < lastObservedTurnTotal && (extraVisibleMessages = Math.min(extraVisibleMessages, Math.max(0, currentTotal - settings.visibleTurns * 2)));
        if (settings.autoCollapseLoadedMessages && extraVisibleMessages > 0 && !isActiveReplyProtected()) {
            const collapseGraceMs = Math.max(3e4, settings.maintenanceIntervalSec * 1e3);
            const canCollapse = !lastLoadMoreAt || Date.now() - lastLoadMoreAt >= collapseGraceMs;
            if (canCollapse) {
                debug("auto-collapsing previously loaded older messages", {
                    reason: reason,
                    extraVisibleMessages: extraVisibleMessages,
                    currentTotal: currentTotal
                });
                extraVisibleMessages = 0;
            }
        }
        lastObservedTurnTotal = currentTotal;
        pendingRelevantMutations = 0;
    }
    function scheduleAutoCollapseLoadedMessages(reason) {
        autoCollapseTimer && clearTimeout(autoCollapseTimer);
        if (!settings.enabled || !settings.maintenanceEnabled || !settings.autoCollapseLoadedMessages) return;
        const collapseGraceMs = Math.max(3e4, settings.maintenanceIntervalSec * 1e3);
        autoCollapseTimer = window.setTimeout(() => {
            autoCollapseTimer = 0;
            scheduleMaintenance(reason || "load-more-auto-collapse");
        }, collapseGraceMs + 250);
    }
    function isStaleTimestamp(timestamp, ttlMs) {
        const value = Number(timestamp);
        return !value || Date.now() - value > ttlMs;
    }
    let newChatSubmitWitness = null;
    let conversationLinkNavigation = null;
    function rememberConversationLinkNavigation(target) {
        const link = target?.closest?.("a[href]");
        if (!link || isExtensionUi(link) || !controllerIsOwner() || link.hasAttribute("download") || link.target && link.target !== "_self") return;
        let destination;
        try {
            destination = normalizeRouteKey(new URL(link.href, location.href).href);
        } catch {
            return;
        }
        const source = currentRouteKey();
        if (source === destination || !BACKGROUND_ROUTE_RE.test(destination) || source !== normalizeRouteKey(lastUrl) || !isDestinationConversationReady()) return;
        const turns = queryMessageTurns();
        const first = turns[0], last = turns[turns.length - 1];
        const ids = [ first, last ].filter(Boolean).map(navigationMessageId);
        if (!ids.length || ids.some(id => !id)) return;
        conversationLinkNavigation = {
            source: source,
            destination: destination,
            at: Date.now(),
            oldAnchors: [ ...new Set(ids.map(id => "id:" + id)) ],
            previousTranscript: conversationTranscriptFingerprint(turns)
        };
    }
    function observeNewChatNativeSubmit(editor) {
        if (currentRouteKey() !== location.origin + "/" || new URLSearchParams(location.search).get("temporary-chat") === "true" || !editor || editor !== findComposer() || !controllerIsOwner()) return;
        checkNavigation();
        const staleSourceTranscript = pendingChatSwitch?.route === currentRouteKey() &&
            pendingChatSwitch.fromRoot === false && queryMessageTurns().length > 0;
        if (queryMessageTurns().length && !staleSourceTranscript) return;
        if (rootAttachmentSchedule && !rootScheduleFlight) {
            const r = readRootSchedule();
            r?.phase === "queued" && clearRootSchedule(r.id);
        }
        if (rootScheduleFlight && newChatSubmitWitness?.rootAttachments) return;
        const text = compactQueueText(nativeCaptureRaw(editor));
        if (!text || text.length > 25e4 || /^\/queue(?:\s|$)/.test(text)) return;
        // Native click and form-submit can be two events for the same action.
        // Keep the earlier baseline, before any optimistic user turn appears.
        if (newChatSubmitWitness?.text === text && Date.now() - newChatSubmitWitness.at < 1000) return;
        const before = queryMessageTurns().filter(isLikelyUserTurn).map(navigationTurnIdentity).filter(Boolean);
        newChatSubmitWitness = {
            text,
            at: Date.now(),
            origin: location.origin,
            config: null,
            baselineUserIdentities: before
        };
    }
    function checkNavigation() {
        if (location.href === lastUrl) return;
        const previousRoute = normalizeRouteKey(lastUrl);
        const nextRoute = currentRouteKey();
        if (nextRoute !== previousRoute) {
            document.documentElement?.removeAttribute("data-cgpt-lb-root-route-receipt");
            cancelDraftReadiness();
            stopRootSchedule();
            rootSchedulePanel?.remove();
            rootSchedulePanel = null;
            const oldTurns = queryMessageTurns();
            const linkNavigation = conversationLinkNavigation;
            conversationLinkNavigation = null;
            const linkMatches = linkNavigation && linkNavigation.source === previousRoute && linkNavigation.destination === nextRoute && Date.now() - linkNavigation.at < 1e4;
            const rootSubmit = previousRoute === location.origin + "/" && BACKGROUND_ROUTE_RE.test(nextRoute) && newChatSubmitWitness?.origin === location.origin && Date.now() - newChatSubmitWitness.at < 12e4 ? newChatSubmitWitness : null;
            // A source chat may still be mounted underneath the blank-chat
            // composer. Carry its original anchors across / -> /c; never add
            // the just-submitted first user turn to the stale-source baseline.
            const priorRootSwitch = rootSubmit && pendingChatSwitch?.route === previousRoute && pendingChatSwitch.fromRoot === false ? pendingChatSwitch : null;
            const oldAnchors = priorRootSwitch ? priorRootSwitch.oldAnchors : linkMatches ? linkNavigation.oldAnchors : [ oldTurns[0], oldTurns[oldTurns.length - 1] ].filter(Boolean).map(navigationTurnIdentity).filter(Boolean);
            clearNativeSendToken(nextPromptSendFlight?.transportToken);
            transportAcceptedTokens.clear();
            lastProviderReceiptProbe.clear();
            peerQueueRefresh = null;
            captureRouteEpoch++;
            resetPlanAAutoSendReady();
            planAVisualIdleEvidence = null;
            const witness = rootSubmit;
            newChatSubmitWitness = null;
            pendingChatSwitch = {
                rootSubmit: witness,
                fromRoot: previousRoute === location.origin + "/",
                route: nextRoute,
                observedAt: Date.now(),
                previousTranscript: priorRootSwitch ? priorRootSwitch.previousTranscript : linkMatches ? linkNavigation.previousTranscript : conversationTranscriptFingerprint(oldTurns),
                oldAnchors: oldAnchors
            };
        }
        lastUrl = location.href;
        extraVisibleMessages = 0;
        apiTrimmedCurrentConversation = !1;
        trimmedRouteKey = null;
        lastApiStats = null;
        lastDomMetrics = {
            total: 0,
            hidden: 0,
            visible: 0
        };
        hideLoadMore();
        hydrateTrimStateFromStorage();
        nextPromptQueueState = readNextPromptQueueState();
        lastNextPromptQueueStatus = "";
        nextPromptSendFlight = null;
        nextPromptInputReady = null;
        missingSendControl = null;
        queuedComposerOwnership = null;
        backgroundClaim = null;
        renderNextPromptPanel();
        ensureObserverTarget();
        scheduleScan(!0);
        scheduleMaintenance("navigation");
    }
    function navigationMessageId(turn) {
        return turn?.getAttribute("data-message-id") || turn?.querySelector?.("[data-message-id]")?.getAttribute("data-message-id") || turn?.getAttribute("data-turn-id") || "";
    }
    function navigationTurnIdentity(turn) {
        const id = navigationMessageId(turn);
        return id ? "id:" + id : "view:" + planATurnFingerprint(turn);
    }
    function conversationTranscriptFingerprint(turns = queryMessageTurns()) {
        if (!turns.length) return "";
        const first = turns[0];
        const last = turns[turns.length - 1];
        return turns.length + ":" + navigationTurnIdentity(first) + ":" + navigationTurnIdentity(last);
    }
    function isDestinationConversationReady() {
        if (currentRouteKey() !== normalizeRouteKey(lastUrl)) {
            checkNavigation();
            return !1;
        }
        const switchState = pendingChatSwitch;
        if (!switchState || switchState.route !== currentRouteKey()) return !0;
        if (Date.now() - switchState.observedAt < 1800) return !1;
        if (switchState.rootSubmit) {
            // The first native submit on the blank-chat route is our correlation
            // witness. Confirm it from the newly rendered user turn only; never
            // inspect provider fetch/XHR responses or accept the stale source transcript.
            const users = queryMessageTurns().filter(isLikelyUserTurn);
            const old = new Set(switchState.rootSubmit.baselineUserIdentities || switchState.oldAnchors || []);
            const matches = users.filter(turn =>
                navigationMessageId(turn) &&
                !old.has(navigationTurnIdentity(turn)) &&
                rootSubmitMatches(turn, switchState.rootSubmit)
            );
            const latest = users[users.length - 1];
            if (matches.length !== 1 || matches[0] !== latest) return !1;
            const receipt = {
                route: switchState.route,
                userId: navigationMessageId(latest),
                startedAt: Number(switchState.rootSubmit.at),
                at: Date.now(),
                source: "visible-dom"
            };
            try {
                document.documentElement?.setAttribute("data-cgpt-lb-root-route-receipt", JSON.stringify(receipt));
            } catch {}
            pendingChatSwitch = null;
            return !0;
        }
        if (switchState.previousTranscript && conversationTranscriptFingerprint() === switchState.previousTranscript) return !1;
        if (switchState.oldAnchors && switchState.oldAnchors.length) {
            const currentTurnIds = new Set(queryMessageTurns().map(navigationTurnIdentity).filter(Boolean));
            if (switchState.oldAnchors.some(id => currentTurnIds.has(id))) return !1;
        }
        pendingChatSwitch = null;
        return !0;
    }
    function isLikelyChatSurface() {
        const path = location.pathname || "/";
        return path === "/" || path.startsWith("/c/") || path.includes("/c/") || path.startsWith("/share/") || path.startsWith("/g/");
    }
    function ensureObserverTarget() {
        if (!isLikelyChatSurface()) {
            showAllKnownTurns();
            stopObserver();
            stopComposerObserver();
            removeStatusBadge();
            return;
        }
        const target = getMessageScope() || document.body || document.documentElement;
        if (target && observerTarget !== target) {
            stopObserver();
            observerTarget = target;
            observer = new MutationObserver(mutations => {
                observePlainDraftReadiness(mutations, sharedComposerObserverScope);
                const result = classifyObserverBatch(mutations, sharedComposerObserverTarget, sharedComposerObserverScope);
                result.relevant && (pendingRelevantMutations += 1);
                result.composer && (queueUiDirty = !0);
                (result.relevant || result.composer) && scheduleScan();
            });
            observer.observe(target, {
                childList: !0,
                subtree: !0,
                characterData: !0,
                attributes: !0,
                attributeFilter: [ "aria-busy", "aria-label", "data-testid", "data-message-id", "data-turn-id", "data-message-author-role", "data-chatgpt-search-unit-key", "data-talvt-turn-state", "data-streaming", "data-state", "class", "disabled", "aria-disabled", "data-visible", "data-active" ]
            });
            debug("observer target", target.tagName || target.nodeName);
        }
        ensureComposerObserverTarget();
    }
    var sharedComposerObserverTarget = null, sharedComposerObserverScope = null;
    function classifyObserverBatch(mutations, composerTarget, composerScope = composerTarget) {
        let relevant = !1, composer = !1;
        for (const mutation of mutations) {
            relevant || (relevant = isRelevantMutation(mutation));
            !composer && composerTarget && composerTarget.contains(mutation.target) && isComposerScopeMutation(mutation, composerScope) && (composer = isComposerMutation(mutation));
            if (relevant && (!composerTarget || composer)) break;
        }
        return {
            relevant: relevant,
            composer: composer
        };
    }
    function stopObserver() {
        sharedComposerObserverTarget = null;
        sharedComposerObserverScope = null;
        observer && observer.disconnect();
        observer = null;
        observerTarget = null;
    }
    function stopComposerObserver() {
        composerObserver && composerObserver.disconnect();
        composerObserver = null;
        composerObserverTarget = null;
        composerObserverScope = null;
    }
    function ensureComposerObserverTarget() {
        const composer = findComposer();
        const composerScope = composer && composer.closest ? composer.closest("form, [data-testid*='composer'], .composer-parent") || composer.parentElement : null;
        const target = composerScope && composerScope.parentElement ? composerScope.parentElement : composerScope;
        if (!target) {
            sharedComposerObserverTarget = null;
            sharedComposerObserverScope = null;
            stopComposerObserver();
            return;
        }
        if (observerTarget?.contains?.(target)) {
            stopComposerObserver();
            sharedComposerObserverTarget = target;
            sharedComposerObserverScope = composerScope;
            return;
        }
        sharedComposerObserverTarget = null;
        sharedComposerObserverScope = null;
        if (composerObserverTarget === target && composerObserverScope === composerScope && isAttached(target)) return;
        stopComposerObserver();
        composerObserverTarget = target;
        composerObserverScope = composerScope;
        composerObserver = new MutationObserver(mutations => {
            observePlainDraftReadiness(mutations, composerScope);
            for (const mutation of mutations) if (isComposerScopeMutation(mutation, composerScope) && isComposerMutation(mutation)) {
                queueUiDirty = !0;
                scheduleScan();
                return;
            }
        });
        composerObserver.observe(target, {
            childList: !0,
            subtree: !0,
            characterData: !0,
            attributes: !0,
            attributeFilter: [ "aria-label", "data-testid", "data-streaming", "data-state", "class", "disabled", "aria-disabled", "hidden", "aria-hidden", "aria-busy" ]
        });
        debug("composer observer target", target.tagName || target.nodeName);
    }
    function isPlainDraftMutation(mutation) {
        if (mutation.type !== "characterData" && mutation.type !== "childList") return !1;
        const target = mutation.target instanceof Element ? mutation.target : mutation.target?.parentElement;
        if (!target || !target.closest?.("#prompt-textarea, textarea, [contenteditable='true'][role='textbox']")) return !1;
        if (mutation.type === "characterData") return !0;
        return [ ...mutation.addedNodes, ...mutation.removedNodes ].every(node => node.nodeType === 3 || node instanceof Element && node.matches("p, br, span, div, b, strong, i, em, u, s, code, a") && !node.matches("[role], [data-testid], [contenteditable='false']") && !node.querySelector("button, [role], [data-testid], [contenteditable='false'], img, input"));
    }
    function isComposerScopeMutation(mutation, scope) {
        if (!mutation || !scope) return !1;
        const target = mutation.target instanceof Element ? mutation.target : mutation.target?.parentElement;
        if (!target || isExtensionUi(target)) return !1;
        if (target === scope || scope.contains(target)) return !0;
        if (target.closest?.(TURN_CLOSEST_SELECTOR)) return !1;
        if (mutation.type === "attributes") return target.contains(scope);
        if (mutation.type !== "childList") return !1;
        const selector = '#prompt-textarea, [data-composer-markdown][contenteditable="true"], .ProseMirror[contenteditable="true"], textarea, [role="textbox"]';
        for (const node of [ ...mutation.addedNodes || [], ...mutation.removedNodes || [] ]) {
            if (!(node instanceof Element) || isExtensionUi(node)) continue;
            if (node === scope || node.contains(scope)) return !0;
            if (node.closest?.(TURN_CLOSEST_SELECTOR)) continue;
            const editor = node.matches(selector) ? node : node.querySelector(selector);
            if (editor && !isExtensionUi(editor) && !editor.closest?.(TURN_CLOSEST_SELECTOR)) return !0;
        }
        return !1;
    }
    function isComposerMutation(mutation) {
        if (!mutation || isPlainDraftMutation(mutation)) return !1;
        const target = mutation.target instanceof Element ? mutation.target : mutation.target?.parentElement;
        if (target && isExtensionUi(target)) return !1;
        if (mutation.type === "childList") {
            const changed = [ ...mutation.addedNodes || [], ...mutation.removedNodes || [] ];
            if (changed.length && changed.every(node => node instanceof Element && isExtensionUi(node))) return !1;
        }
        if (target && isInsideMessageOrComposer(target)) return !0;
        const nodes = [];
        mutation.addedNodes && nodes.push(...Array.from(mutation.addedNodes));
        mutation.removedNodes && nodes.push(...Array.from(mutation.removedNodes));
        return nodes.some(node => node instanceof Element && !isExtensionUi(node) && (node.matches("#prompt-textarea, textarea, [contenteditable='true'], [role='textbox'], button, [role='button']") || Boolean(node.querySelector && Array.from(node.querySelectorAll("#prompt-textarea, textarea, [contenteditable='true'], [role='textbox'], button, [role='button']")).some(candidate => !isExtensionUi(candidate)))));
    }
    function isRelevantMutation(mutation) {
        if (isPlainDraftMutation(mutation)) return !1;
        const mutationElement = mutation.target instanceof Element ? mutation.target : mutation.target?.parentElement;
        if (mutationElement && isExtensionUi(mutationElement)) return !1;
        if (mutation.type === "characterData") {
            const parent = mutation.target && mutation.target.parentElement;
            if (parent && isInsideMessageOrComposer(parent)) {
                markActiveReply("stream-character-data", 6e4);
                return !0;
            }
            return !1;
        }
        if (mutation.type === "attributes") {
            const target = mutation.target instanceof Element ? mutation.target : null;
            if (!target || isExtensionUi(target)) return !1;
            const streaming = isStreamingIndicatorElement(target), thinking = hasThinkingMarker(target);
            if (streaming || thinking || isInsideMessageOrComposer(target)) {
                if (mutation.attributeName === "class" && !streaming && !thinking && target.childElementCount > 0 && !target.matches('[role="alert"],[role="status"],[aria-live],[data-testid*="error"],[data-testid*="toast"]')) return !0;
                const label = target.getAttribute("aria-label"), content = target.textContent;
                if (!matchesUnusualActivityText(content) && !matchesUnusualActivityText(label) || isInsideUserTurnOrComposer(target)) thinking || matchesThinkingText(content) || matchesThinkingText(label) ? markActiveReply("thinking-attribute", 9e5, 12) : streaming && markActiveReply("stream-attribute", 48e4, 8); else {
                    setSafetyLock("unusual-activity-notice", SAFETY_LOCK_MS);
                    markActiveReply("unusual-activity-notice", SAFETY_LOCK_MS, 12);
                }
                return !0;
            }
            return !1;
        }
        if (mutation.type !== "childList") return !1;
        const changed = [ ...mutation.addedNodes || [], ...mutation.removedNodes || [] ];
        if (changed.length && changed.every(node => node instanceof Element && isExtensionUi(node))) return !1;
        for (const node of mutation.addedNodes) if (isRelevantNode(node)) return !0;
        for (const node of mutation.removedNodes) if (isRelevantNode(node)) return !0;
        return !1;
    }
    function isRelevantNode(node) {
        if (!(node instanceof Element)) return !1;
        if (isExtensionUi(node)) return !1;
        if (node.matches && (node.matches(TURN_SELECTOR) || node.matches(ROLE_SELECTOR))) {
            const notice = node.querySelector && node.querySelector('[role="alert"], [role="status"], [data-testid*="error"], [data-testid*="toast"]');
            if (notice && matchesUnusualActivityText(notice.textContent) && !isInsideUserTurnOrComposer(notice)) {
                setSafetyLock("unusual-activity-notice", SAFETY_LOCK_MS);
                markActiveReply("unusual-activity-notice", SAFETY_LOCK_MS, 12);
            }
            hasThinkingMarker(node) && markActiveReply("thinking-node", 9e5, 12);
            return !0;
        }
        if (matchesUnusualActivityText(node.textContent) && !isInsideUserTurnOrComposer(node)) {
            setSafetyLock("unusual-activity-notice", SAFETY_LOCK_MS);
            markActiveReply("unusual-activity-notice", SAFETY_LOCK_MS, 12);
            return !0;
        }
        if (hasThinkingMarker(node) || matchesThinkingText(node.textContent) || matchesThinkingText(node.getAttribute && node.getAttribute("aria-label"))) {
            markActiveReply("thinking-node", 9e5, 12);
            return !0;
        }
        return Boolean(node.querySelector && node.querySelector(`${TURN_SELECTOR}, ${ROLE_SELECTOR}, [data-testid*="think"], [data-testid*="reason"], [aria-label*="think"], [aria-label*="reason"]`));
    }
    function isInsideMessageOrComposer(el) {
        if (!(el instanceof Element)) return !1;
        if (isExtensionUi(el)) return !1;
        return Boolean(el.closest(`${TURN_CLOSEST_SELECTOR}, [data-testid*="composer"], form, textarea, [contenteditable='true'], [role='textbox']`));
    }
    function isInsideUserTurnOrComposer(el) {
        if (!(el instanceof Element)) return !1;
        const turn = el.closest && el.closest(TURN_CLOSEST_SELECTOR);
        if (turn && isLikelyUserTurn(turn)) return !0;
        return Boolean(el.closest && el.closest('[data-testid*="composer"], form, textarea, [contenteditable="true"], [role="textbox"]'));
    }
    function isStreamingIndicatorElement(el) {
        if (!(el instanceof Element)) return !1;
        if (isExtensionUi(el)) return !1;
        const testId = String(el.getAttribute("data-testid") || "").toLowerCase();
        const aria = String(el.getAttribute("aria-label") || "").toLowerCase();
        const state = String(el.getAttribute("data-state") || "").toLowerCase();
        if (el.getAttribute("aria-busy") === "true") return isVisibleDomElement(el);
        if (el.getAttribute("data-streaming") === "true") return isVisibleDomElement(el);
        if (testId.includes("stop") || testId.includes("stream")) return isVisibleDomElement(el);
        if (aria.includes("stop") || aria.includes("Stop") || aria.includes("generating") || aria.includes("erzeugen")) return isVisibleDomElement(el);
        if (state.includes("stream") || state.includes("generat")) return isVisibleDomElement(el);
        return !1;
    }
    function cancelScheduledScan() {
        scanGeneration += 1;
        scanTimer && clearTimeout(scanTimer);
        scanIdle && typeof cancelIdleCallback === "function" && cancelIdleCallback(scanIdle);
        scanTimer = 0;
        scanIdle = 0;
        scanScheduled = !1;
    }
    function scheduleScan(immediate) {
        if (!isLikelyChatSurface()) {
            cancelScheduledScan();
            showAllKnownTurns();
            stopObserver();
            stopComposerObserver();
            return;
        }
        if (scanScheduled && !immediate) return;
        cancelScheduledScan();
        const generation = scanGeneration;
        scanScheduled = !0;
        const delay = immediate ? 0 : Math.max(0, 550 - (Date.now() - lastScanAt));
        scanTimer = window.setTimeout(() => {
            if (generation !== scanGeneration) return;
            scanTimer = 0;
            const run = () => {
                if (generation !== scanGeneration) return;
                scanIdle = 0;
                scanScheduled = !1;
                if (!isLikelyChatSurface()) {
                    stopObserver();
                    stopComposerObserver();
                    return;
                }
                lastScanAt = Date.now();
                scanAndApply(!immediate);
                ensureObserverTarget();
            };
            immediate || typeof requestIdleCallback !== "function" ? run() : scanIdle = requestIdleCallback(run, {
                timeout: 800
            });
        }, delay);
    }
    function shouldWakeQueueFromScan(observerScan, now = Date.now()) {
        if (!observerScan) return !0;
        if (lastQueueWorkerRoute !== currentRouteKey() || !lastQueueWorkerScanAt || now - lastQueueWorkerScanAt >= 1500) return !0;
        return Boolean(queueUiDirty || peerQueueRefresh || pendingChatSwitch || nextPromptInputReady?.ready || pendingNativeClicks.length || pendingSendNow.length || nextPromptSendFlight);
    }
    function scanAndApply(observerScan = !1) {
        consumeApiTrimSignal();
        const turns = queryMessageTurns();
        applyVisibility(turns);
        observeUserTurnSubmissions(turns);
        shouldWakeQueueFromScan(observerScan) && processNextPromptQueue("scan");
    }
    function processNextPromptQueue(reason) {
        if (!controllerIsOwner()) return;
        if (nextPromptQueueWorkerRunning) {
            nextPromptQueueRetryPending = !0;
            return;
        }
        nextPromptQueueWorkerRunning = !0;
        try {
            let cycles = 0;
            do {
                nextPromptQueueRetryPending = !1;
                try {
                    processNextPromptQueueOnce(reason);
                } catch (error) {
                    debug("queue worker error", String(error && error.stack || error));
                    showNextPromptQueueStatus(uiText("Warteschlange · vorübergehender Fehler, erneuter Versuch", "Queued · temporary error, retrying"));
                    break;
                }
                cycles += 1;
            } while (nextPromptQueueRetryPending && !nextPromptSendFlight && nextPromptInputReady && nextPromptInputReady.ready && cycles < 4);
        } finally {
            nextPromptQueueWorkerRunning = !1;
        }
    }
    function planAReplyBarrierKey(route = currentRouteKey()) {
        return PLAN_A_REPLY_BARRIER_PREFIX + encodeURIComponent(route);
    }
    const replyFingerprintCache = new Map;
    function planATurnFingerprint(turn) {
        if (!turn) return "";
        const raw = turn.textContent || "";
        const id = durableUserTurnSignature(turn) || "unkeyed";
        const cached = replyFingerprintCache.get(turn);
        if (cached && cached.raw === raw && cached.id === id) return cached.value;
        const text = compactQueueText(raw);
        let hash = 2166136261;
        for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0;
        const value = id + ":" + text.length + ":" + hash.toString(36);
        replyFingerprintCache.delete(turn);
        if (raw.length <= 15e5) {
            replyFingerprintCache.set(turn, {
                raw: raw,
                id: id,
                value: value
            });
            while (replyFingerprintCache.size > 2) replyFingerprintCache.delete(replyFingerprintCache.keys().next().value);
        }
        return value;
    }
    function readPlanAReplyEvidence(turns = queryMessageTurns(), fingerprint = planATurnFingerprint) {
        const user = turns.findLast(isLikelyUserTurn);
        const assistant = turns.findLast(isLikelyAssistantTurn);
        const last = turns[turns.length - 1];
        return {
            user: user ? fingerprint(user) : "",
            assistant: assistant ? fingerprint(assistant) : "",
            assistantId: assistant ? durableUserTurnSignature(assistant) : "",
            assistantAfterUser: Boolean(assistant && last && last === assistant && (!user || turns.lastIndexOf(assistant) > turns.lastIndexOf(user)))
        };
    }
    function observePlanAVisualIdle(evidence = readPlanAReplyEvidence(), composer = findComposer()) {
        const route = currentRouteKey();
        const pending = getActiveNextPromptQueueState().items[0];
        Boolean(pending && backgroundClaim?.route === route && backgroundClaim.itemId === pending.id && !nextPromptSendFlight);
        const eligible = evidence.assistantAfterUser || !evidence.user && !evidence.assistant;
        if (!composer || !eligible || hasRateLimitNotice()) {
            planAVisualIdleEvidence = null;
            return !1;
        }
        const now = Date.now();
        const current = planAVisualIdleEvidence;
        current && current.route === route && current.user === evidence.user && current.assistant === evidence.assistant || (planAVisualIdleEvidence = {
            route: route,
            user: evidence.user,
            assistant: evidence.assistant,
            seenAt: 0,
            confirmedAt: 0
        });
        const state = planAVisualIdleEvidence;
        const scope = getComposerScope(composer);
        const liveStop = scope && findStopControl(scope);
        if (liveStop || nativeDictationRow(composer)) {
            planAVisualIdleEvidence = null;
            return !1;
        }
        const voice = Boolean(findVoiceReadyControl(composer));
        if (voice) {
            if (!state.seenAt) {
                state.seenAt = now;
                queueDiagnostic("observing", "plan_a_voice_idle", composer, null);
            }
            if (!state.confirmedAt && now - state.seenAt >= 5e3) {
                state.confirmedAt = now;
                queueDiagnostic("ready", "plan_a_idle_proven", composer, null);
            }
        } else state.confirmedAt || (state.seenAt = 0);
        if (state.confirmedAt && now - state.confirmedAt <= 9e4) return !0;
        state.confirmedAt && now - state.confirmedAt > 9e4 && (planAVisualIdleEvidence = null);
        return !1;
    }
    function createReplyProbe(editor = findComposer()) {
        const composerScope = getComposerScope(editor), messageScope = getMessageScope();
        const stops = new Map;
        let hourly, turns;
        return {
            editor: editor,
            composerScope: composerScope,
            messageScope: messageScope,
            turns() {
                return turns ?? (turns = queryMessageTurns());
            },
            stop(scope) {
                stops.has(scope) || stops.set(scope, findStopControl(scope, composerScope));
                return stops.get(scope);
            },
            hourly() {
                hourly === void 0 && (hourly = findHourlyStopButton(composerScope));
                return hourly;
            }
        };
    }
    function nativeQueueBusy(probe = createReplyProbe()) {
        if (probe.composerScope && probe.stop(probe.composerScope)) return !0;
        if (findVoiceReadyControl(probe.editor) || findSendButton(probe.editor)) return !1;
        return Boolean(probe.hourly());
    }
    function isPlanAReplyActive(turnsHint, evidenceHint, probe = createReplyProbe(), fingerprint = planATurnFingerprint) {
        const composerStop = probe.composerScope && probe.stop(probe.composerScope);
        if (composerStop) {
            planAVisualIdleEvidence = null;
            replyGate.idleSince = 0;
            planAAutoSendReady = null;
            return !0;
        }
        const turns = turnsHint || probe.turns();
        const provenIdle = observePlanAVisualIdle(evidenceHint || readPlanAReplyEvidence(turns, fingerprint), probe.editor);
        const latest = turns[turns.length - 1];
        const currentTurnBusy = Boolean(latest && (hasStreamingMarker(latest) || probe.stop(latest)));
        const stop = Boolean(probe.hourly() || probe.stop(probe.messageScope));
        if ((currentTurnBusy || stop) && !provenIdle) {
            replyGate.idleSince = 0;
            planAAutoSendReady = null;
            return !0;
        }
        return isReplyActiveInDom(turns, probe) && !provenIdle;
    }
    function readPlanAReplyBarrier() {
        const route = currentRouteKey();
        try {
            const json = localStorage.getItem(planAReplyBarrierKey(route));
            if (json) {
                const barrier = JSON.parse(json);
                if (barrier && barrier.route === route && Number(barrier.sentAt) > 0) return barrier;
            }
            planAReplyBarrierMemory = null;
            return null;
        } catch {
            return planAReplyBarrierMemory?.route === route ? planAReplyBarrierMemory : null;
        }
    }
    function savePlanAReplyBarrier(barrier) {
        planAReplyBarrierMemory = barrier;
        try {
            const key = planAReplyBarrierKey(barrier?.route || currentRouteKey());
            barrier ? localStorage.setItem(key, JSON.stringify(barrier)) : localStorage.removeItem(key);
        } catch {}
    }
    function armPlanAReplyBarrier(beforeClick, itemId, expectedPrompt, attachments) {
        if (!CLICK_FIRST_QUEUE_MODE) return;
        planAVisualIdleEvidence = null;
        const route = currentRouteKey();
        const baseline = beforeClick || readPlanAReplyEvidence();
        savePlanAReplyBarrier({
            route: route,
            itemId: itemId,
            expectedPrompt: expectedPrompt,
            ...attachments?.length ? {
                attachments: attachments
            } : {},
            sentAt: Date.now(),
            baselineUser: baseline.user,
            baselineAssistant: baseline.assistant,
            baselineAssistantId: baseline.assistantId,
            sawNewUser: !1,
            sawNewAssistant: !1,
            assistantFingerprint: "",
            assistantStableAt: 0,
            idleAt: 0
        });
    }
    function visibleUserContent(turn) {
        if (!turn) return "";
        const role = turn.matches?.('[data-message-author-role="user"]') ? turn : turn.querySelector?.('[data-message-author-role="user"],[data-message-author="user"],[data-author-role="user"]');
        const body = role?.querySelector?.(".whitespace-pre-wrap,[data-message-content],.markdown,.prose");
        return (body || role || turn).innerText ?? (body || role || turn).textContent ?? "";
    }
    function replyUserMatches(turn, expected) {
        if (!turn || typeof expected !== "string" || !expected.trim()) return !1;
        const target = compactQueueText(expected);
        if (expected.includes(APP_MENTION_PREFIX)) {
            const role = turn.matches?.('[data-message-author-role="user"],[data-message-author="user"],[data-author-role="user"]') ? turn : turn.querySelector?.('[data-message-author-role="user"],[data-message-author="user"],[data-author-role="user"]');
            const body = role?.querySelector?.(".whitespace-pre-wrap,[data-message-content],.markdown,.prose");
            const semantic = nativeMentionDraft(body || role || turn);
            return semantic !== null && compactQueueText(mentionIdentityPrompt(semantic)) === compactQueueText(mentionIdentityPrompt(expected));
        }
        if (compactQueueText(visibleUserContent(turn)) === target) return !0;
        const role = turn.matches?.('[data-message-author-role="user"],[data-message-author="user"],[data-author-role="user"]') ? turn : turn.querySelector?.('[data-message-author-role="user"],[data-message-author="user"],[data-author-role="user"]');
        return Boolean(role && compactQueueText(role.innerText ?? role.textContent) === target);
    }
    function observePlanAReplyBarrier(barrier = readPlanAReplyBarrier(), editorHint) {
        if (!barrier) return !0;
        const before = JSON.stringify(barrier);
        const persistChanged = () => {
            JSON.stringify(barrier) !== before && savePlanAReplyBarrier(barrier);
        };
        const now = Date.now();
        const probe = createReplyProbe(editorHint);
        if (probe.composerScope && probe.stop(probe.composerScope)) {
            planAVisualIdleEvidence = null;
            replyGate.idleSince = 0;
            planAAutoSendReady = null;
            barrier.idleAt = 0;
            barrier.assistantStableAt = 0;
            barrier.assistantFingerprint = "";
            persistChanged();
            return !1;
        }
        const turns = probe.turns();
        const evidence = readPlanAReplyEvidence(turns);
        const active = isPlanAReplyActive(turns, evidence, probe);
        if (!evidence.user && !evidence.assistant) {
            persistChanged();
            showNextPromptQueueStatus(uiText("Plan A · Antwortnachweis fehlt: keine Chat-Turns erkannt", "Plan A · missing reply evidence: no chat turns detected"));
            return !1;
        }
        evidence.user && evidence.user !== barrier.baselineUser && (barrier.sawNewUser = !0);
        const freshAssistantId = Boolean(evidence.assistantId && evidence.assistantId !== barrier.baselineAssistantId && evidence.assistantId !== "unkeyed");
        const hasNewAssistant = Boolean((barrier.sawNewUser || freshAssistantId) && evidence.assistantAfterUser && evidence.assistant && evidence.assistant !== barrier.baselineAssistant);
        if (hasNewAssistant) {
            barrier.sawNewAssistant = !0;
            if (barrier.assistantFingerprint !== evidence.assistant) {
                barrier.assistantFingerprint = evidence.assistant;
                barrier.assistantStableAt = now;
                barrier.idleAt = 0;
            }
        }
        active || !barrier.sawNewAssistant ? barrier.idleAt = 0 : barrier.idleAt || (barrier.idleAt = now);
        const requiredStable = barrier.sawNewUser ? 5e3 : 1e4;
        if (!active && barrier.sawNewAssistant && now - barrier.assistantStableAt >= requiredStable && barrier.idleAt && now - barrier.idleAt >= requiredStable) {
            savePlanAReplyBarrier(null);
            planAVisualIdleEvidence = null;
            replyGate.idleSince = now;
            queueDiagnostic("ready", "plan_a_reply_barrier_released", findComposer(), null);
            return !0;
        }
        persistChanged();
        now - barrier.sentAt >= PLAN_A_REPLY_REVIEW_MS ? showNextPromptQueueStatus(uiText("Plan A · Antwort nicht bestätigt · manuell prüfen (kein automatischer Folgeversand)", "Plan A · reply unconfirmed · review manually (no automatic follow-up)")) : showNextPromptQueueStatus(uiText("Plan A · wartet auf die Antwort der zuletzt gesendeten Nachricht", "Plan A · waiting for the previous send's answer"));
        return !1;
    }
    function resetPlanAAutoSendReady() {
        planAAutoSendReady = null;
    }
    function queueDomShape(composer, button) {
        const node = (el, kind) => {
            if (!el || typeof el.getAttribute !== "function") return "<" + kind + ' present="false"/>';
            let visible = !1;
            try {
                visible = isRenderedInteractive(el);
            } catch {}
            return "<" + kind + ' visible="' + visible + '" enabled="' + !(el.disabled || el.getAttribute("aria-disabled") === "true") + '"/>';
        };
        try {
            const voice = findVoiceReadyControl(composer);
            return "<queue-controls>" + node(composer?.closest?.("form"), "form") + node(composer, "composer") + node(button, "send") + node(voice, "voice") + node(findHourlyStopButton(), "stop") + "</queue-controls>";
        } catch {
            return '<queue-controls unavailable="true"/>';
        }
    }
    function queueDiagnostic(event, reason, composer = null, button = null) {
        if (!hasChromeStorage() || !controllerIsOwner()) return;
        if (!/^[a-z0-9_.-]{1,50}$/.test(String(event)) || !/^[a-z0-9_.-]{1,50}$/.test(String(reason))) return;
        const now = Date.now();
        const partialHtml = queueDomShape(composer, button);
        const signature = event + "|" + reason + "|" + partialHtml;
        if (lastQueueDiagnostic.signature === signature && now - lastQueueDiagnostic.at < 15e3) return;
        lastQueueDiagnostic = {
            signature: signature,
            at: now
        };
        const state = nextPromptQueueState || {};
        const entry = {
            timestamp: new Date(now).toISOString(),
            source: "queue",
            version: "1.9.1.6",
            event: event,
            reason: reason,
            plan: "A",
            queuedCount: Array.isArray(state.items) ? state.items.length : 0,
            partialHtml: partialHtml
        };
        debugLogWriteQueue = debugLogWriteQueue.then(() => appendDebugLogEntry(entry)).catch(() => {});
    }
    function rebindPlanAOwnedComposer(item, composer, prompt) {
        const owned = queuedComposerOwnership;
        if (!item || !composer || !owned || owned.route !== currentRouteKey() || String(owned.itemId) !== String(item.id) || owned.prompt !== prompt || compactQueueText(readComposerText(composer)) !== compactQueueText(prompt)) return !1;
        if (owned.composer === composer) return !0;
        if (owned.composer?.isConnected && isRenderedInteractive(owned.composer) && findComposer() === owned.composer) return !1;
        if (findComposer() !== composer || !isRenderedInteractive(composer)) return !1;
        owned.composer = composer;
        planAAutoSendReady && planAAutoSendReady.route === currentRouteKey() && planAAutoSendReady.itemId === String(item.id) && planAAutoSendReady.prompt === prompt && (planAAutoSendReady.composer = composer);
        queueDiagnostic("ready", "plan_a_composer_remounted", composer, findSendButton(composer));
        return !0;
    }
    function planAReadyBeforeFill(item, composer, prompt) {
        const route = currentRouteKey();
        const evidence = readPlanAReplyEvidence();
        const snapshot = replyGate.assistantSnapshot;
        const now = Date.now();
        const ready = Boolean(item && composer && controllerIsOwner() && findComposer() === composer && isRenderedInteractive(composer) && replyGate.route === route && replyGate.idleSince && now - replyGate.idleSince >= planAConfiguredWaitMs() && !isPlanAReplyActive() && !readPlanAReplyBarrier() && !hasRateLimitNotice());
        rebindPlanAOwnedComposer(item, composer, prompt);
        const guard = planAAutoSendReady;
        const matching = Boolean(guard && guard.route === route && guard.itemId === String(item.id) && guard.prompt === prompt && guard.composer === composer && guard.user === evidence.user && guard.assistant === evidence.assistant && guard.snapshot === snapshot);
        if (!ready) {
            resetPlanAAutoSendReady();
            return !1;
        }
        if (matching) {
            const current = compactQueueText(readComposerText(composer));
            return !current || current === compactQueueText(prompt) && rebindPlanAOwnedComposer(item, composer, prompt);
        }
        resetPlanAAutoSendReady();
        if (compactQueueText(readComposerText(composer)) && !rebindPlanAOwnedComposer(item, composer, prompt)) return !1;
        planAAutoSendReady = {
            route: route,
            itemId: String(item.id),
            prompt: prompt,
            composer: composer,
            user: evidence.user,
            assistant: evidence.assistant,
            snapshot: snapshot,
            armedAt: now
        };
        queueDiagnostic("ready", "plan_a_idle_before_fill", composer, null);
        return !0;
    }
    function planAImmediateSendReady(item, composer, button, prompt) {
        rebindPlanAOwnedComposer(item, composer, prompt);
        const guard = planAAutoSendReady;
        const evidence = readPlanAReplyEvidence();
        return Boolean(guard && item && composer && button && guard.route === currentRouteKey() && guard.itemId === String(item.id) && guard.prompt === prompt && guard.composer === composer && guard.user === evidence.user && guard.assistant === evidence.assistant && guard.snapshot === replyGate.assistantSnapshot && findComposer() === composer && findSendButton(composer) === button && isUsableSendButton(button) && isRenderedInteractive(composer) && compactQueueText(readComposerText(composer)) === compactQueueText(prompt) && !isPlanAReplyActive() && !readPlanAReplyBarrier() && !hasRateLimitNotice());
    }
    function observeQueuedReplyStability(queue = getActiveNextPromptQueueState(), probe) {
        if (probe?.composerScope && probe.stop(probe.composerScope)) {
            planAVisualIdleEvidence = null;
            planAAutoSendReady = null;
            replyGate.idleSince = 0;
            replyGate.assistantSnapshot = "";
            return {
                activeReply: !0
            };
        }
        const messageTurns = probe ? probe.turns() : queryMessageTurns();
        const latestUserTurns = messageTurns.filter(isLikelyUserTurn);
        const latestUser = latestUserTurns[latestUserTurns.length - 1];
        const userSignature = latestUser ? userTurnSignature(latestUser, latestUserTurns.length - 1) : "";
        replyGate.route === currentRouteKey() && replyGate.lastUserSignature === userSignature || (replyGate = {
            route: currentRouteKey(),
            idleSince: 0,
            assistantSnapshot: "",
            lastUserSignature: userSignature
        });
        const fingerprints = new Map;
        const fingerprint = turn => {
            fingerprints.has(turn) || fingerprints.set(turn, planATurnFingerprint(turn));
            return fingerprints.get(turn);
        };
        const activeReply = isPlanAReplyActive(messageTurns, void 0, probe, fingerprint);
        const lastTurn = messageTurns[messageTurns.length - 1];
        const lastTurnIsAssistant = Boolean(lastTurn && isLikelyAssistantTurn(lastTurn));
        const assistantSnapshot = lastTurnIsAssistant ? fingerprint(lastTurn) : "";
        if (replyGate.assistantSnapshot !== assistantSnapshot) {
            replyGate.assistantSnapshot = assistantSnapshot;
            replyGate.idleSince = 0;
        }
        const strictPlanA = CLICK_FIRST_QUEUE_MODE && !0;
        const kickoff = queue.items[0];
        const idleEligible = !strictPlanA || lastTurnIsAssistant || messageTurns.length === 0 || Boolean(kickoff && !1);
        !activeReply && idleEligible ? replyGate.idleSince || (replyGate.idleSince = Date.now()) : replyGate.idleSince = 0;
        return {
            activeReply: activeReply
        };
    }
    function processNextPromptQueueOnce(reason) {
        lastQueueWorkerScanAt = Date.now();
        lastQueueWorkerRoute = currentRouteKey();
        lastQueueWorkerReason = "";
        if (legacyRouteProtected()) {
            lastQueueWorkerReason=uiText("Alte Queue-Übergabe geschützt", "Legacy queue transfer protected");
            return;
        }
        if (v19RootRoute(currentRouteKey())) return;
        const streamError = settings.nextPromptQueueEnabled && isLikelyChatSurface() ? findNativeStreamError() : null;
        if (streamError && recoveryNotice()?.type !== "max-length") {
            recoverNativeStreamError(streamError);
            lastQueueWorkerReason = uiText("Nachrichtenstream-Wiederherstellung", "Message stream recovery");
            return;
        }
        CLICK_FIRST_QUEUE_MODE && pendingNativeClicks.length && flushPendingNativeClicks();
        if (imageCaptureFlight || dictationIntent) return;
        const gateEditor = findComposer();
        if (nativeDictationRow(gateEditor)) return;
        const initialQueue = getActiveNextPromptQueueState();
        const reserved = backgroundClaim;
        if (reserved?.route === currentRouteKey() && reserved.dispatched === !1 && !nextPromptSendFlight && Date.now() - reserved.claimedAt > 12e3) {
            clearQueuedSubmissionPending(reserved.itemId);
            backgroundFinishClaim(reserved.itemId, !1);
            nextPromptInputReady = null;
            resetPlanAAutoSendReady();
            backgroundHydratedRoute = "";
            return;
        }
        const pendingTransfer = initialQueue.items.find(i => i.attachmentTransferPending);
        if (pendingTransfer) {
            hasClearedImageTransfer(pendingTransfer) && cleanTransferReady(pendingTransfer, gateEditor) && finishImageTransfer(pendingTransfer);
            return;
        }
        let initialBarrier = readPlanAReplyBarrier();
        const initialBarrierObserved = Boolean(initialBarrier && isLikelyChatSurface() && isDestinationConversationReady());
        const initialBarrierReady = initialBarrierObserved && observePlanAReplyBarrier(initialBarrier, gateEditor);
        const checkWorkerBarrier = barrier => !barrier || (initialBarrierObserved && barrier.route === initialBarrier.route && barrier.itemId === initialBarrier.itemId && barrier.sentAt === initialBarrier.sentAt ? initialBarrierReady : observePlanAReplyBarrier(barrier, gateEditor));
        if (inlineDrag?.route === currentRouteKey() || inlineCountEditing()) return;
        if (nativeEditAcquiring || editJournal()?.route === currentRouteKey() || peerEditLocked()) {
            editSyncRevisions.has(currentRouteKey()) && !backgroundHydrateFlight && hydrateBackgroundQueue();
            lastQueueWorkerReason = uiText("Bearbeitung in anderem Tab", "Editing in another tab");
            return;
        }
        if (reconcilePeerQueueMirror()) {
            lastQueueWorkerReason = uiText("Warteschlange abgleichen", "Synchronizing queue display");
            return;
        }
        if (backgroundQueueEnabledFor() && pendingSendNow.some(row => row.route === currentRouteKey())) {
            processPendingSendNow();
            lastQueueWorkerReason = uiText("Jetzt senden: atomaren Queue-Auftrag bestätigen", "Send now: committing queue request");
            return;
        }
        if (backgroundQueueEnabledFor() && (backgroundHydratedRoute !== currentRouteKey() || backgroundQueueSyncFailed)) {
            backgroundHydrateFlight || hydrateBackgroundQueue();
            lastQueueWorkerReason = uiText("Hintergrund-Queue synchronisiert", "Background queue synchronizing");
            return;
        }
        if (!settings.nextPromptQueueEnabled || !isLikelyChatSurface()) {
            lastQueueWorkerReason = uiText("Queue deaktiviert oder keine Chat-Seite", "Queue disabled or not a chat page");
            return;
        }
        if (nextPromptInputReady && !nextPromptInputReady.ready && nextPromptInputReady.retryAt && Date.now() >= nextPromptInputReady.retryAt) {
            nextPromptInputReady.ready = !0;
            if (nextPromptInputRetryTimer) {
                window.clearTimeout(nextPromptInputRetryTimer);
                nextPromptInputRetryTimer = 0;
            }
        }
        if (!CLICK_FIRST_QUEUE_MODE && (crossTabRemovalSyncPending || deliveryReceiptFailed)) {
            lastQueueWorkerReason = deliveryReceiptFailed ? uiText("Versandquittung fehlt · manuelle Prüfung", "Delivery receipt unavailable · review") : uiText("Synchronisierung läuft", "Synchronization pending");
            return;
        }
        if (!isDestinationConversationReady()) {
            lastQueueWorkerReason = uiText("Chatwechsel noch nicht bereit", "Chat navigation not ready");
            return;
        }
        if (imageCaptureFlight) return;
        const imageState = getActiveNextPromptQueueState();
        if (imageItem(imageState.items[0]) || imageReplay) {
            observeQueuedReplyStability(imageState, createReplyProbe(gateEditor));
            if (!imageState.items[0]?.sendPendingAt && !checkWorkerBarrier(readPlanAReplyBarrier())) return;
            if (runImageQueue(imageState)) return;
        }
        if (imageCaptureFlight || imagePresent(findComposer())) return;
        if (nextPromptQueueState?.items?.length) {
            const probe = createReplyProbe();
            isReplyActiveInDom(void 0, probe) && observeActiveReplyAnchor(probe.turns());
        }
        if (processRecoveryEscalation()) {
            lastQueueWorkerReason = lastNextPromptQueueStatus || uiText("Wiederherstellung läuft", "Recovery in progress");
            return;
        }
        let state = getActiveNextPromptQueueState();
        if (state.userPaused) {
            reconcileQueuedSubmissionPending(state) || probePendingProviderReceipt(state);
            lastQueueWorkerReason = uiText("Queue durch Benutzer pausiert", "Queue paused by user");
            return;
        }
        if (state.pausedForHandoff) {
            lastQueueWorkerReason = uiText("Queue pausiert: Chatwechsel", "Queue paused: chat handoff");
            return;
        }
        const replyState = state.items.length ? observeQueuedReplyStability(state, createReplyProbe(gateEditor)) : null;
        if (reconcileQueuedSubmissionPending(state)) {
            if (backgroundRecoveryFlight) return;
            state = getActiveNextPromptQueueState();
        }
        probePendingProviderReceipt(state);
        if (nextPromptSendFlight) {
            state.items.some(item => item.manualSendRequestedAt) && nextPromptSendFlight.phase === "awaiting-complete" && (nextPromptSendFlight = null);
            const flightResult = nextPromptSendFlight ? advanceNextPromptSendFlight(state) : "released";
            if (flightResult === "waiting") return;
            state = getActiveNextPromptQueueState();
        }
        if (!CLICK_FIRST_QUEUE_MODE && state.items[0] && backgroundClaim?.itemId !== state.items[0].id && state.items[0].sendPendingAt) {
            showNextPromptQueueStatus(uiText("Unbestätigten Versand zuerst prüfen", "Review the unconfirmed send first"));
            return;
        }
        const manualSendRequested = Boolean(state.items[0] && state.items[0].manualSendRequestedAt);
        const manualStrict = manualSendRequested && !1;
        const recovery = getRecoveryState();
        const fastRecovery = Boolean(recovery?.type === "connection" && recovery.phase === "connection-ready" && recovery.oldRoute === currentRouteKey());
        
        const hardDispatch = manualSendRequested;
        if (!hardDispatch && CLICK_FIRST_QUEUE_MODE) {
            const currentBarrier = readPlanAReplyBarrier();
            if (!checkWorkerBarrier(currentBarrier)) return;
        }
        const permittedFastSend = fastRecovery || hardDispatch || manualStrict;
        const initialQueueLength = state.items.length;
        while (state.items.length && !imageItem(state.items[0]) && !String(state.items[0].prompt || "").trim()) state.items.shift();
        if (!state.items.length) {
            nextPromptQueueState = readNextPromptQueueState();
            nextPromptQueueState.items.length && renderNextPromptPanel();
            return;
        }
        state.queued = !0;
        nextPromptQueueState = state;
        state.items.length !== initialQueueLength && writeNextPromptQueueState(state);
        renderNextPromptPanel(state);
        const currentItem = state.items[0];
        if (currentItem.sendPendingAt && (backgroundClaim?.route !== currentRouteKey() || backgroundClaim.itemId !== currentItem.id || nextPromptSendFlight)) {
            showNextPromptQueueStatus(uiText("Versand unbestätigt · bitte prüfen", "Unconfirmed send · please review"));
            return;
        }
        if (!manualSendRequested && lastNativeComposerActivityAt && Date.now() - lastNativeComposerActivityAt < 8e3) {
            showNextPromptQueueStatus(uiText("Vorgemerkt · du schreibst gerade", "Queued · you are typing"));
            return;
        }
        if (currentItem.source === "shortcut" && currentItem.baselineUserTurn && Date.now() - Number(currentItem.queuedAt) < 6e4) {
            const userTurns = queryMessageTurns().filter(isLikelyUserTurn);
            const lastTurn = userTurns[userTurns.length - 1];
            if (lastTurn && userTurnSignature(lastTurn, userTurns.length - 1) !== currentItem.baselineUserTurn && compactQueueText(lastTurn.textContent).includes(compactQueueText(currentItem.prompt))) {
                dequeueNextPromptItem("native-already-sent", currentItem.id);
                return;
            }
        }
        if (!manualSendRequested && currentItem.source === "shortcut" && Date.now() < Number(currentItem.eligibleAt || 0)) {
            showNextPromptQueueStatus(uiText("Vorgemerkt · 10 Sekunden Schutzfrist nach Tab", "Queued · 10-second Tab gap"));
            return;
        }
        const desiredPrompt = String(currentItem.prompt || "").trim();
        const composer = findComposer();
        if (!composer) {
            showNextPromptQueueStatus(queueComposerMissingStatus());
            nextPromptInputReady = {
                itemId: currentItem.id,
                prompt: desiredPrompt,
                ready: !1
            };
            scheduleNextPromptQueueRetry("composer");
            return;
        }
        const activeReply = replyState ? replyState.activeReply : isReplyActiveInDom();
        if (!manualSendRequested && queuedSendCooldownRemaining() > 0) {
            showNextPromptQueueStatus(uiText("Vorgemerkt · 10 Sekunden Abstand", "Queued · 10-second gap"));
            return;
        }
        if (hardDispatch && !fastRecovery && !hasRateLimitNotice()) {
            const existingDraft = readComposerText(composer);
            if (existingDraft && compactQueueText(existingDraft) !== compactQueueText(desiredPrompt)) {
                showNextPromptQueueStatus(uiText("Entwurf bleibt unberührt", "Draft preserved"));
                return;
            }
            if (hardDispatch && !existingDraft && desiredPrompt) {
                writeComposerText(composer, desiredPrompt);
                if (compactQueueText(readComposerText(composer)) !== compactQueueText(desiredPrompt)) {
                    showNextPromptQueueStatus(uiText("Eingabe vorbereiten", "Preparing input"));
                    scheduleNextPromptQueueRetry("composer-input");
                    return;
                }
                queuedComposerOwnership = {
                    itemId: currentItem.id,
                    route: currentRouteKey(),
                    composer: composer,
                    prompt: desiredPrompt
                };
            }
            const waitingForStop = waitForHourlyStop(currentItem.id, message => showNextPromptQueueStatus(hardDispatch ? String(message).replace(/60 Minuten|60 minutes/g, manualSendRequested ? uiText("Jetzt senden", "Send now") : "Send now") : message));
            if (waitingForStop) {
                const stopAttempt = readHourlyStopState();
                const nativeSend = findSendButton(composer);
                const nativeFormReady = hardDispatch && !nativeSend && canSubmitQueuedPromptForm(composer, desiredPrompt) && stableMissingSendControl(currentItem.id, composer);
                const attemptedStop = stopAttempt && stopAttempt.route === currentRouteKey() && stopAttempt.itemId === String(currentItem.id) && stopAttempt.attempts > 0;
                if (!hardDispatch || !nativeSend && !nativeFormReady || manualSendRequested && !attemptedStop) return;
                if (!attemptedStop && findHourlyStopButton()) return;
                showNextPromptQueueStatus(uiText("Versand wird ausgelöst", "Dispatching native send"));
            }
        }
        const automaticPlanA = !manualSendRequested && !fastRecovery && CLICK_FIRST_QUEUE_MODE;
        const requiredIdleMs = automaticPlanA ? planAConfiguredWaitMs(state) : 6e3;
        if (!permittedFastSend && (activeReply || !manualSendRequested && (!replyGate.idleSince || Date.now() - replyGate.idleSince < requiredIdleMs))) {
            if (nextPromptInputReady && compactQueueText(readComposerText(composer)) === compactQueueText(nextPromptInputReady.prompt)) {
                writeComposerText(composer, "");
                queuedComposerOwnership = null;
                resetPlanAAutoSendReady();
                nextPromptInputReady = null;
            }
            showNextPromptQueueStatus(uiText("Vorgemerkt · Antwort läuft", "Queued · response running"));
            return;
        }
        if (hasRateLimitNotice()) {
            showNextPromptQueueStatus(uiText("Vorgemerkt · Anfragelimit abwarten", "Queued · rate limit"));
            return;
        }
        const existingPrompt = readComposerText(composer);
        if (existingPrompt && compactQueueText(existingPrompt) !== compactQueueText(desiredPrompt)) {
            showNextPromptQueueStatus(uiText("Vorgemerkt · dein Entwurf bleibt unberührt", "Queued · draft is preserved"));
            return;
        }
        if (automaticPlanA && !planAReadyBeforeFill(currentItem, composer, desiredPrompt)) {
            if (rebindPlanAOwnedComposer(currentItem, composer, desiredPrompt)) {
                writeComposerText(composer, "");
                queuedComposerOwnership = null;
                nextPromptInputReady = null;
            }
            showNextPromptQueueStatus(uiText("Plan A · Antwortende stabil prüfen (Eingabe bleibt leer)", "Plan A · verifying post-reply idle (composer stays empty)"));
            return;
        }
        const inputPendingForItem = nextPromptInputReady && nextPromptInputReady.itemId === currentItem.id && compactQueueText(nextPromptInputReady.prompt) === compactQueueText(desiredPrompt);
        if (!inputPendingForItem || compactQueueText(existingPrompt) !== compactQueueText(desiredPrompt)) {
            if (compactQueueText(existingPrompt) !== compactQueueText(desiredPrompt) && desiredPrompt) {
                writeComposerText(composer, desiredPrompt);
                compactQueueText(readComposerText(composer)) === compactQueueText(desiredPrompt) && (queuedComposerOwnership = {
                    itemId: currentItem.id,
                    route: currentRouteKey(),
                    composer: composer,
                    prompt: desiredPrompt
                });
            }
            nextPromptInputReady = {
                itemId: currentItem.id,
                prompt: desiredPrompt,
                ready: !1
            };
            showNextPromptQueueStatus("Vorgemerkt · Eingabe vorbereiten");
            scheduleNextPromptQueueRetry("composer-input");
            return;
        }
        if (nextPromptInputReady && nextPromptInputReady.itemId === currentItem.id) {
            if (!nextPromptInputReady.ready) {
                showNextPromptQueueStatus("Vorgemerkt · Eingabe vorbereiten");
                scheduleNextPromptQueueRetry("composer-input");
                return;
            }
            nextPromptInputReady = null;
        }
        const prompt = readComposerText(composer);
        if (!prompt) {
            showNextPromptQueueStatus(uiText("Vorgemerkt · Texteingabe abwarten", "Queued · preparing composer"));
            nextPromptInputReady = {
                itemId: currentItem.id,
                prompt: desiredPrompt,
                ready: !1
            };
            scheduleNextPromptQueueRetry("composer-input");
            return;
        }
        const wasActiveBeforeClick = isReplyActiveInDom();
        const initialUserTurnSignatures = new Set(queryMessageTurns().filter(isLikelyUserTurn).map((turn, index) => userTurnSignature(turn, index)));
        const planAReplyBaseline = readPlanAReplyEvidence();
        const sendButton = findSendButton(composer);
        sendButton && (missingSendControl = null);
        if (automaticPlanA && sendButton && !planAImmediateSendReady(currentItem, composer, sendButton, desiredPrompt)) {
            queueDiagnostic("reset", "plan_a_preflight_changed", composer, sendButton);
            resetPlanAAutoSendReady();
            showNextPromptQueueStatus(uiText("Plan A · Antwort/Send-Steuerung geändert, erneut prüfen", "Plan A · reply/Send changed, checking again"));
            return;
        }
        automaticPlanA || resetPlanAAutoSendReady();
        const canSubmitForm = !sendButton && hardDispatch && canSubmitQueuedPromptForm(composer, desiredPrompt) && stableMissingSendControl(currentItem.id, composer);
        if (!sendButton && !canSubmitForm) {
            showNextPromptQueueStatus(automaticPlanA ? uiText("Plan A · Send-Button wird aktiviert", "Plan A · activating native Send") : uiText("Send-Steuerung lädt · erneuter Versuch", "Send now · send control loading · retrying"));
            nextPromptInputReady = {
                itemId: currentItem.id,
                prompt: desiredPrompt,
                ready: !1
            };
            scheduleNextPromptQueueRetry("send-button");
            return;
        }
        debug("queued prompt send", {
            reason: reason,
            promptLength: prompt.length
        });
        if (!backgroundClaimReady(currentItem.id)) {
            showNextPromptQueueStatus(uiText("Wartet auf exklusiven Queue-Sendezugriff", "Waiting for exclusive queue send claim"));
            return;
        }
        if (!markQueuedSubmissionPending(currentItem.id)) {
            backgroundFinishClaim(currentItem.id, !1);
            showNextPromptQueueStatus(uiText("Versand nicht gestartet · Queue-Speicher fehlt", "Send not started · queue storage unavailable"));
            return;
        }
        lastQueuePanelRenderSignature = null;
        renderNextPromptPanel();
        const reviewDuringNativeSend = nextPromptPanel?.querySelector(".cgpt-lb-review-pending");
        reviewDuringNativeSend && (reviewDuringNativeSend.disabled = !0);
        recordQueuedSendAttempt();
        const transportToken = "qsend-" + Date.now().toString(36) + "-" + (++nativeSendNonce).toString(36) + "-" + Math.random().toString(36).slice(2, 8);
        document.documentElement?.setAttribute("data-cgpt-lb-native-send-token", transportToken);
        const sendRoute = currentRouteKey();
        if (automaticPlanA && !planAImmediateSendReady(currentItem, composer, sendButton, desiredPrompt) || manualStrict && (!sendButton || findComposer() !== composer || findSendButton(composer) !== sendButton || nativeQueueBusy(createReplyProbe(composer)) || readPlanAReplyBarrier() || hasRateLimitNotice() || !manualQueueDraftMatches(currentItem, composer))) {
            clearNativeSendToken(transportToken);
            clearQueuedSubmissionPending(currentItem.id);
            backgroundFinishClaim(currentItem.id, !1);
            resetPlanAAutoSendReady();
            if (rebindPlanAOwnedComposer(currentItem, composer, desiredPrompt)) {
                writeComposerText(composer, "");
                queuedComposerOwnership = null;
                nextPromptInputReady = null;
            }
            showNextPromptQueueStatus(uiText("Plan A · vor dem Sendeklick geändert · erneute Antwortprüfung", "Plan A · changed before Send click · rechecking reply"));
            return;
        }
        queueDiagnostic("attempt", "plan_a_send", composer, sendButton);
        resetPlanAAutoSendReady();
        backgroundClaim?.itemId === currentItem.id && (backgroundClaim.dispatched = !0);
        const didDispatch = sendButton ? clickSendButton(sendButton) : submitQueuedPromptForm(composer, desiredPrompt);
        if (currentRouteKey() !== sendRoute) {
            clearNativeSendToken(transportToken);
            checkNavigation();
            return;
        }
        if (!didDispatch) {
            clearNativeSendToken(transportToken);
            clearQueuedSubmissionPending(currentItem.id);
            backgroundFinishClaim(currentItem.id, !1);
            lastQueuePanelRenderSignature = null;
            renderNextPromptPanel();
            showNextPromptQueueStatus(uiText("Vorgemerkt · Senden noch nicht möglich", "Queued · Send unavailable"));
            nextPromptInputReady = {
                itemId: currentItem.id,
                prompt: desiredPrompt,
                ready: !1
            };
            scheduleNextPromptQueueRetry("send-button");
            return;
        }
        if (CLICK_FIRST_QUEUE_MODE) {
            clearNativeSendToken(transportToken);
            armPlanAReplyBarrier(planAReplyBaseline);
            nextPromptSendFlight = null;
            finishOneRepeat(currentItem.id);
            backgroundFinishClaim(currentItem.id, !0);
            queuedComposerOwnership?.itemId === currentItem.id && queuedComposerOwnership.composer === composer && compactQueueText(readComposerText(composer)) === compactQueueText(desiredPrompt) && writeComposerText(composer, "");
            queuedComposerOwnership = null;
            lastNextPromptQueueStatus = "";
            showNextPromptToast(uiText("Sendeklick ausgelöst · Annahme nicht verifiziert", "Native send clicked · acceptance unverified"));
            processNextPromptQueue("click-first-next");
            return;
        }
        if (manualSendRequested) {
            const current = getActiveNextPromptQueueState();
            const item = current.items.find(entry => entry.id === currentItem.id);
            if (item) {
                item.manualSendRequestedAt = 0;
                nextPromptQueueState = current;
                writeNextPromptQueueState(current);
            }
        }
        nextPromptSendFlight = {
            itemId: currentItem.id,
            prompt: prompt,
            button: sendButton,
            submissionMode: sendButton ? "native-button" : "native-form",
            phase: "awaiting-start",
            sawActive: !1,
            idleScans: 0,
            lastIdleAt: 0,
            startedAt: Date.now(),
            wasActiveBeforeClick: wasActiveBeforeClick,
            initialUserTurnSignatures: initialUserTurnSignatures,
            transportToken: transportToken,
            transportAcceptedAt: transportAcceptedTokens.get(transportToken) || 0
        };
        showNextPromptQueueStatus(uiText("Vorgemerkt · Versandbestätigung abwarten", "Queued · awaiting send confirmation"));
    }
    function scheduleNextPromptQueueRetry(reason) {
        if (nextPromptInputRetryTimer) return;
        let firedSynchronously = !1;
        let timerReturned = !1;
        const deferSynchronousRetry = reason === "composer" || reason === "send-button";
        const retryDelay = reason === "send-button" ? 240 : 80;
        const pendingItem = nextPromptInputReady;
        pendingItem && (pendingItem.retryAt = Date.now() + retryDelay);
        const timerId = window.setTimeout(() => {
            firedSynchronously = !0;
            nextPromptInputRetryTimer = 0;
            nextPromptInputReady === pendingItem && pendingItem && (pendingItem.ready = !0);
            deferSynchronousRetry && !timerReturned || processNextPromptQueue(reason || "retry");
        }, retryDelay);
        timerReturned = !0;
        firedSynchronously || (nextPromptInputRetryTimer = timerId);
    }
    function clearConfirmedQueuedComposerDraft(flight) {
        const owned = queuedComposerOwnership;
        if (!owned || owned.itemId !== flight.itemId) return;
        queuedComposerOwnership = null;
        if (owned.route !== currentRouteKey()) return;
        const composer = findComposer();
        if (composer !== owned.composer) return;
        if (compactQueueText(readComposerText(composer)) !== compactQueueText(owned.prompt)) return;
        writeComposerText(composer, "");
    }
    function advanceNextPromptSendFlight(state) {
        const flight = nextPromptSendFlight;
        if (!flight) return "released";
        const itemStillQueued = state.items.some(item => item.id === flight.itemId);
        if (!itemStillQueued && !flight.itemDequeued) {
            nextPromptSendFlight = null;
            return "released";
        }
        const elapsed = Date.now() - Number(flight.startedAt || Date.now());
        if (flight.phase === "awaiting-start") {
            if (hasQueuedPromptSubmissionStarted(flight)) {
                clearNativeSendToken(flight.transportToken);
                flight.phase = "awaiting-complete";
                flight.sawActive = isReplyActiveInDom();
                flight.idleScans = flight.sawActive ? 0 : 1;
                flight.lastIdleAt = flight.sawActive ? 0 : Date.now();
                flight.itemDequeued = !0;
                clearConfirmedQueuedComposerDraft(flight);
                finishOneRepeat(flight.itemId);
                backgroundFinishClaim(flight.itemId, !0);
                const left = getActiveNextPromptQueueState().items.find(item => item.id === flight.itemId);
                const receiptText = left ? uiText("Gesendet · Wiederholungen übrig: ", "Sent · repeats remaining: ") + clampLoopCount(left.repeatRemaining) : uiText("Gesendet · aus Warteschlange entfernt", "Sent · removed from queue");
                const recovering = getRecoveryState();
                if (recovering && recovering.type === "connection" && recovering.phase === "connection-ready") {
                    recovering.phase = "completed";
                    recovering.completedAt = Date.now();
                    setRecoveryState(recovering);
                }
                lastNextPromptQueueStatus = "";
                showNextPromptToast(receiptText);
                return "waiting";
            }
            if (elapsed >= 12e3) {
                clearNativeSendToken(flight.transportToken);
                nextPromptSendFlight = null;
                backgroundClaim?.itemId === flight.itemId && (backgroundClaim = null);
                lastQueuePanelRenderSignature = null;
                renderNextPromptPanel();
                showNextPromptQueueStatus(uiText("Versand unbestätigt · Nachricht gesperrt", "Send unconfirmed · this message locked"));
                return "released";
            }
            showNextPromptQueueStatus(uiText("Vorgemerkt · Versandbestätigung abwarten", "Queued · awaiting send confirmation"));
            return "waiting";
        }
        const active = isReplyActiveInDom();
        if (active) {
            flight.sawActive = !0;
            flight.idleScans = 0;
            flight.lastIdleAt = 0;
            showNextPromptQueueStatus(uiText("Vorgemerkt · Antwort läuft", "Queued · response running"));
            return "waiting";
        }
        if (!flight.sawActive) {
            const turns = queryMessageTurns();
            const latest = turns[turns.length - 1];
            const completedAssistant = latest && isLikelyAssistantTurn(latest) && compactQueueText(latest.textContent);
            const stableIdle = replyGate.route === currentRouteKey() && replyGate.idleSince && Date.now() - replyGate.idleSince >= 6e3;
            if (!completedAssistant && !stableIdle) {
                if (elapsed < 12e3) {
                    showNextPromptQueueStatus(uiText("Vorgemerkt · Antwort läuft", "Queued · response running"));
                    return "waiting";
                }
                nextPromptSendFlight = null;
                backgroundClaim?.itemId === flight.itemId && (backgroundClaim = null);
                return "released";
            }
            flight.sawActive = !0;
        }
        const now = Date.now();
        if (flight.lastIdleAt && now - flight.lastIdleAt < 900) return "waiting";
        flight.lastIdleAt = now;
        flight.idleScans += 1;
        if (flight.idleScans < 2) {
            showNextPromptQueueStatus(uiText("Vorgemerkt · Antwort läuft", "Queued · response running"));
            return "waiting";
        }
        nextPromptSendFlight = null;
        return "released";
    }
    function markQueuedSubmissionPending(itemId) {
        const state = getActiveNextPromptQueueState();
        const item = state.items.find(x => x.id === itemId);
        if (!item) return !1;
        const prompt = compactQueueText(item.prompt);
        const turns = queryMessageTurns().filter(isLikelyUserTurn);
        item.sendPendingAt = Date.now();
        item.sendPendingRoute = currentRouteKey();
        item.sendBaselineSignatures = turns.flatMap((turn, index) => {
            const text = compactQueueText(turn.textContent);
            return text === prompt || text.includes(prompt) ? [ durableUserTurnSignature(turn) ].filter(Boolean) : [];
        });
        nextPromptQueueState = state;
        writeNextPromptQueueState(state);
        try {
            const saved = readNextPromptQueueState().items.find(x => x.id === itemId);
            return Boolean(saved && saved.sendPendingAt === item.sendPendingAt && saved.sendPendingRoute === item.sendPendingRoute);
        } catch {
            return !1;
        }
    }
    function clearQueuedSubmissionPending(itemId) {
        const state = getActiveNextPromptQueueState();
        const item = state.items.find(x => x.id === itemId);
        if (!item) return;
        item.sendPendingAt = 0;
        item.sendPendingRoute = "";
        item.sendBaselineSignatures = [];
        nextPromptQueueState = state;
        writeNextPromptQueueState(state);
    }
    const lastProviderReceiptProbe = new Map;
    let providerReceiptFlight = null;
    async function verifyProviderConversationReceipt(item, route) {
        if (item.manualReviewRequired) return "";
        let receipts;
        try {
            receipts = JSON.parse(document.documentElement?.getAttribute("data-cgpt-lb-native-user-receipts") || "null");
        } catch {
            return "";
        }
        if (!receipts || receipts.route !== route || !Array.isArray(receipts.messages)) return "";
        if (!globalThis.crypto?.subtle) return "";
        const prompt = compactQueueText(item.prompt);
        const pendingAt = Number(item.sendPendingAt) || 0;
        if (!prompt || !pendingAt) return "";
        const bytes = (new TextEncoder).encode(prompt);
        const hashed = new Uint8Array(await boundedLocalRead(crypto.subtle.digest("SHA-256", bytes), "receipt-digest"));
        const digest = Array.from(hashed, b => b.toString(16).padStart(2, "0")).join("");
        const baseline = new Set(item.sendBaselineSignatures || []);
        let attachmentDigest = "";
        if (imageItem(item)) {
            const files = item.attachments.map(a => [ a.name, a.size ]).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0);
            attachmentDigest = Array.from(new Uint8Array(await boundedLocalRead(crypto.subtle.digest("SHA-256", (new TextEncoder).encode(JSON.stringify(files))), "attachment-digest")), b => b.toString(16).padStart(2, "0")).join("");
        }
        const matches = [];
        for (const message of receipts.messages) {
            const at = Number(message.at) || 0;
            const signature = "api-user:" + String(message.id || "");
            at >= pendingAt - 3e3 && at <= Date.now() + 6e4 && message.digest === digest && message.length === prompt.length && signature.length >= 12 && signature.length <= 230 && !baseline.has(signature) && !baseline.has(String(message.id || "")) && (!attachmentDigest || message.attachmentDigest === attachmentDigest && message.attachmentCount === item.attachments.length) && matches.push(signature);
        }
        return matches.length === 1 ? matches[0] : "";
    }
    function recoverVerifiedPendingItem(item, signature) {
        if (backgroundRecoveryFlight) return !0;
        const route = currentRouteKey();
        backgroundRecoveryFlight = backgroundRequest({
            type: "cgpt-bg-recover-ack",
            route: route,
            itemId: item.id,
            signature: signature
        }).then(response => {
            if (!response.ok) {
                showNextPromptQueueStatus(uiText("Versand wartet auf bestätigten Nachrichtenbeleg", "Waiting for verified delivery receipt"));
                return;
            }
            if (staleQueueReceipt(route, response.revision)) {
                reconcileStaleQueueReceipt(route);
                return;
            }
            rememberBackgroundQueueState(route, response.state, response.revision);
            if (currentRouteKey() !== route) return;
            const queues = readNextPromptQueues();
            queues[route] = response.state;
            for (const row of pendingQueueAdds.filter(row => row.route === route)) queues[route].items.some(entry => entry.id === row.item.id) || queues[route].items.push(row.item);
            const consumed = response.state.items.some(entry => entry.id === item.id) ? "" : removedQueueItemKey(item);
            consumed && imageItem(item) && backgroundRequest({
                type: "cgpt-bg-image-delete",
                route: route,
                attachments: item.attachments
            });
            backgroundQueueApplying = !0;
            try {
                persistNextPromptQueues(queues, consumed);
            } finally {
                backgroundQueueApplying = !1;
            }
            nextPromptQueueState = readNextPromptQueueState();
            lastQueuePanelRenderSignature = null;
            renderNextPromptPanel();
        }).catch(() => {
            showNextPromptQueueStatus(uiText("Nachrichtenbeleg konnte nicht abgeglichen werden", "Unable to reconcile verified delivery"));
        }).finally(() => {
            backgroundRecoveryFlight = null;
        });
        return !0;
    }
    window.addEventListener("cgpt-lb-native-user-receipts-updated", () => {
        lastProviderReceiptProbe.clear();
        scheduleScan(!0);
    });
    function probePendingProviderReceipt(state) {
        if (providerReceiptFlight || backgroundRecoveryFlight || nextPromptSendFlight) return;
        const route = currentRouteKey();
        const target = state.items.find(item => item.sendPendingAt && item.sendPendingRoute === route);
        if (!target || target.manualReviewRequired || !backgroundQueueEnabledFor(route)) return;
        const key = route + "#" + target.id;
        const now = Date.now();
        if (now - (lastProviderReceiptProbe.get(key) || 0) < 3e4) return;
        lastProviderReceiptProbe.set(key, now);
        while (lastProviderReceiptProbe.size > 128) lastProviderReceiptProbe.delete(lastProviderReceiptProbe.keys().next().value);
        const checkpoint = Number(target.sendPendingAt);
        providerReceiptFlight = verifyProviderConversationReceipt(target, route).then(signature => {
            if (!signature || route !== currentRouteKey()) return;
            const current = getActiveNextPromptQueueState().items.find(x => x.id === target.id);
            if (!current || Number(current.sendPendingAt) !== checkpoint) return;
            recoverVerifiedPendingItem(current, signature);
        }).catch(() => {}).finally(() => {
            providerReceiptFlight = null;
        });
    }
    function reconcileQueuedSubmissionPending(state) {
        const route = currentRouteKey();
        const pending = state.items.filter(item => !imageItem(item) && item.sendPendingAt && item.sendPendingRoute === route && nextPromptSendFlight?.itemId !== item.id);
        if (!pending.length) return !1;
        const turns = queryMessageTurns().filter(isLikelyUserTurn);
        for (const item of pending) {
            if (item.manualReviewRequired || imageItem(item) || !item.sendPendingAt || item.sendPendingRoute !== currentRouteKey() || nextPromptSendFlight && nextPromptSendFlight.itemId === item.id) continue;
            const prompt = compactQueueText(item.prompt);
            const baseline = new Set(item.sendBaselineSignatures || []);
            if (CLICK_FIRST_QUEUE_MODE && !baseline.size) continue;
            const acknowledgedTurn = Boolean(prompt) && turns.find(turn => {
                const text = compactQueueText(turn.textContent);
                const signature = durableUserTurnSignature(turn);
                return Boolean(signature) && !baseline.has(signature) && (item.prompt.includes(APP_MENTION_PREFIX) ? replyUserMatches(turn, item.prompt) : text === prompt || !CLICK_FIRST_QUEUE_MODE && text.includes(prompt));
            });
            if (!acknowledgedTurn) continue;
            const route = currentRouteKey();
            if (backgroundQueueEnabledFor(route) && !backgroundClaim) return recoverVerifiedPendingItem(item, durableUserTurnSignature(acknowledgedTurn));
            finishOneRepeat(item.id);
            backgroundFinishClaim(item.id, !0);
            return !0;
        }
        return !1;
    }
    function hasQueuedPromptSubmissionStarted(flight) {
        if (!flight) return !1;
        const prompt = compactQueueText(flight.prompt);
        if (!prompt) return !1;
        const visibleTurn = queryMessageTurns().filter(isLikelyUserTurn).some((turn, index) => {
            const signature = userTurnSignature(turn, index);
            if (flight.initialUserTurnSignatures && flight.initialUserTurnSignatures.has(signature)) return !1;
            const text = compactQueueText(turn && turn.textContent);
            if (flight.prompt.includes(APP_MENTION_PREFIX)) return Boolean(durableUserTurnSignature(turn)) && replyUserMatches(turn, flight.prompt);
            return text === prompt || text.includes(prompt) || prompt.length >= 100 && text.length >= 90 && text.includes(prompt.slice(0, 90));
        });
        if (visibleTurn) return !0;
        if (flight.prompt.includes(APP_MENTION_PREFIX)) return !1;
        const accepted = Number(flight.transportAcceptedAt || transportAcceptedTokens.get(flight.transportToken) || 0);
        const liveComposer = findComposer();
        const ownedEditor = queuedComposerOwnership;
        if (accepted >= flight.startedAt && ownedEditor?.itemId === flight.itemId && ownedEditor.route === currentRouteKey() && liveComposer && !compactQueueText(readComposerText(liveComposer))) {
            flight.transportEmptySince || (flight.transportEmptySince = Date.now());
            flight.transportEmptyScans = (flight.transportEmptyScans || 0) + 1;
            if (flight.transportEmptyScans >= 2 && Date.now() - flight.transportEmptySince >= 600) return !0;
        } else {
            flight.transportEmptySince = 0;
            flight.transportEmptyScans = 0;
        }
        const owned = queuedComposerOwnership;
        const composer = findComposer();
        if (!owned || owned.itemId !== flight.itemId || owned.route !== currentRouteKey() || !composer || composer !== owned.composer || !flight.startedAt) return !1;
        if (compactQueueText(readComposerText(composer))) {
            flight.composerClearSince = 0;
            flight.composerClearScans = 0;
            return !1;
        }
        flight.composerClearSince || (flight.composerClearSince = Date.now());
        flight.composerClearScans = (flight.composerClearScans || 0) + 1;
        return flight.composerClearScans >= 2 && Date.now() - flight.composerClearSince >= 600;
    }
    function compactQueueText(value) {
        return String(value || "").replace(/\s+/g, " ").trim();
    }
    function durableUserTurnSignature(turn) {
        return turn && typeof turn.getAttribute === "function" ? String(turn.getAttribute("data-message-id") || turn.getAttribute("data-turn-id") || String(turn.getAttribute("data-chatgpt-search-message-ids") || "").split(" ")[0] || turn.getAttribute("data-chatgpt-search-unit-key") || turn.getAttribute("data-testid") || "") : "";
    }
    function userTurnSignature(turn, index) {
        if (!(turn instanceof HTMLElement)) return `user-${index}`;
        return String(turn.getAttribute("data-message-id") || turn.getAttribute("data-turn-id") || String(turn.getAttribute("data-chatgpt-search-message-ids") || "").split(" ")[0] || turn.getAttribute("data-chatgpt-search-unit-key") || turn.getAttribute("data-testid") || `user-${index}-${compactQueueText(turn.textContent).slice(0, 160)}`);
    }
    function clickSendButton(button, imageId = null, rootAttachmentId = null) {
        if (legacyRouteProtected() || recoveryNotice()?.type==="max-length") return false;
        const editor = findComposer();
        if (imageCaptureFlight || imageTransferPending(getActiveNextPromptQueueState())) return !1;
        if (imageId) {
            const f = imageReplay, head = getActiveNextPromptQueueState().items[0];
            if (!f || f.itemId !== imageId || head?.id !== imageId || f.editor !== editor || imageButtons(editor?.closest?.("form")).length !== head.attachments?.length || imageUploading(editor?.closest?.("form"))) return !1;
        } else if (rootAttachmentId) {
            const r = readRootSchedule();
            if (!rootScheduleFlight || r?.id !== rootAttachmentId || r.phase !== "attempted" || !r.attachments || !safeRootAttachmentDispatch(r, rootAttachmentSchedule, r.text) || button !== findSendButton(editor)) return !1;
        } else if (imageReplay || imagePresent(editor)) return !1;
        if (!isUsableSendButton(button)) return !1;
        let clickObserved = !1;
        const onClick = () => {
            clickObserved = !0;
        };
        const wasFilling = isExtensionFillingComposer;
        isExtensionFillingComposer = !0;
        try {
            button.addEventListener("click", onClick, {
                capture: !0,
                once: !0
            });
            button.click();
        } catch {
            return !1;
        } finally {
            isExtensionFillingComposer = wasFilling;
            if (typeof button.removeEventListener === "function") try {
                button.removeEventListener("click", onClick, {
                    capture: !0
                });
            } catch {}
        }
        return clickObserved;
    }
    function dequeueNextPromptItem(reason, itemId) {
        const state = getActiveNextPromptQueueState();
        const index = itemId ? state.items.findIndex(item => item.id === itemId) : 0;
        if (index >= 0 && (reason === "sent" || reason === "native-already-sent")) {
            completeDeliveredQueueItem(state.items[index]);
            return;
        }
        index >= 0 && state.items.splice(index, 1);
        state.queued = state.items.length > 0;
        state.updatedAt = Date.now();
        state.reason = String(reason || "dequeue");
        nextPromptQueueState = state;
        state.items.length ? writeNextPromptQueueState(state) : clearNextPromptQueue(reason || "empty");
        renderNextPromptPanel();
    }
    function isReplyActiveInDom(turnsHint, probe = createReplyProbe()) {
        if (probe.hourly()) return !0;
        const scopes = new Set([ probe.messageScope, probe.composerScope ].filter(Boolean));
        for (const scope of scopes) if (probe.stop(scope)) return !0;
        return Boolean(detectActiveReplyNow(turnsHint || probe.turns(), probe.messageScope, probe.stop(probe.messageScope)).active);
    }
    function getComposerScope(composer = findComposer()) {
        if (!(composer instanceof HTMLElement) || !composer.closest) return null;
        return composer.closest("form") || composer.closest("[data-testid*='composer'], .composer-parent") || composer.parentElement;
    }
    function findComposerFromTarget(target) {
        if (!(target instanceof Element) || !target.closest) return null;
        const composer = target.closest("textarea, [contenteditable='true'], [role='textbox']");
        return composer instanceof HTMLElement ? composer : null;
    }
    function queueComposerMissingStatus() {
        const possiblePreview = safeQueryAll('[role="dialog"], dialog[open], [data-testid*="file-viewer"], [data-testid*="document-preview"], [data-testid*="artifact-preview"]', document.body || document.documentElement).some(node => isVisibleDomElement(node) && !isExtensionUi(node));
        return possiblePreview ? uiText("Plan A · Dokumentvorschau/Dialog verdeckt Eingabe · über X schließen; Queue bleibt", "Plan A · document preview/dialog hides input · close with X; queue saved") : uiText("Wartet auf sichtbares ChatGPT-Eingabefeld · ggf. Vorschau schließen", "Waiting for visible ChatGPT composer · close any open preview");
    }
    function findComposer() {
        const surface = foregroundChatSurface();
        const candidates = safeQueryAll("textarea, [contenteditable='true'], [role='textbox']", surface || document.body || document.documentElement).filter(el => !isExtensionUi(el)).filter(el => !el.disabled && el.getAttribute("aria-disabled") !== "true").filter(el => !isFallbackComposer(el));
        return candidates.sort((a, b) => composerPriority(b) - composerPriority(a)).find(isVisibleComposer) || null;
    }
    function isFallbackComposer(composer) {
        if (!(composer instanceof HTMLElement)) return !0;
        if (composer.tagName === "TEXTAREA") {
            const className = String(composer.getAttribute("class") || "").toLowerCase();
            const testId = String(composer.getAttribute("data-testid") || "").toLowerCase();
            if (className.includes("fallbacktextarea") || testId.includes("fallback")) return !0;
            if (composer.getAttribute("name") !== "prompt-textarea" && composer.id !== "prompt-textarea") return !0;
        }
        return !1;
    }
    function isVisibleComposer(composer) {
        return isRenderedInteractive(composer);
    }
    function composerPriority(composer) {
        if (!(composer instanceof HTMLElement)) return 0;
        const id = String(composer.getAttribute("id") || "").toLowerCase();
        const name = String(composer.getAttribute("name") || "").toLowerCase();
        const contentEditable = String(composer.getAttribute("contenteditable") || "").toLowerCase() === "true";
        if (composer.matches?.('[data-composer-markdown][contenteditable="true"]')) return 50;
        if (composer.matches?.('.ProseMirror[contenteditable="true"]')) return 45;
        if (id === "prompt-textarea") return 30;
        if (contentEditable) return 20;
        if (name === "prompt-textarea") return 10;
        return 1;
    }
    function readComposerText(composer) {
        if (!(composer instanceof HTMLElement)) return "";
        const structured = nativeMentionDraft(composer);
        if (structured !== null) return structured.trim();
        if ("value" in composer && typeof composer.value === "string") return composer.value.trim();
        if (composer.getAttribute("contenteditable") === "true" && typeof composer.innerText === "string") return composer.innerText.trim().replaceAll(APP_MENTION_PREFIX, "[literal TRM1:]");
        return String(composer.textContent || "").trim();
    }
    function writeComposerText(composer, text) {
        if (automationWatchdogStopped || !(composer instanceof HTMLElement)) return;
        const value = String(text || "");
        isExtensionFillingComposer = !0;
        try {
            composer.focus();
            if (value.includes(APP_MENTION_PREFIX)) {
                pasteMentionDraft(composer, value) || inlineNotice(uiText("Skill-Tag konnte nicht nativ wiederhergestellt werden · Queue erhalten", "Skill tag could not be restored natively · queue preserved"));
                return;
            }
            const isTextControl = "value" in composer && typeof composer.value === "string";
            if (isTextControl) try {
                const proto = Object.getPrototypeOf(composer);
                const descriptor = proto && Object.getOwnPropertyDescriptor(proto, "value");
                descriptor && typeof descriptor.set === "function" ? descriptor.set.call(composer, value) : composer.value = value;
            } catch {
                composer.value = value;
            } else {
                const contentEditable = String(composer.getAttribute("contenteditable") || "").toLowerCase() === "true";
                if (contentEditable && document.execCommand) try {
                    const selection = window.getSelection();
                    if (!selection || !composer.isConnected || !composer.contains(document.activeElement) && document.activeElement !== composer) return;
                    const range = document.createRange();
                    range.selectNodeContents(composer);
                    selection.removeAllRanges();
                    selection.addRange(range);
                    document.execCommand("insertText", !1, value);
                } catch {}
                const nativeRichEditor = composer.matches?.('.ProseMirror[contenteditable="true"], [data-composer-markdown][contenteditable="true"]');
                nativeRichEditor || nativeCaptureRaw(composer) === value || (composer.textContent = value);
                if (nativeRichEditor) return;
            }
            dispatchComposerInputEvents(composer, value);
        } finally {
            isExtensionFillingComposer = !1;
        }
    }
    function findSendButton(composer = findComposer()) {
        if (!(composer instanceof HTMLElement)) return null;
        const composerForm = composer && composer.closest ? composer.closest("form") : null;
        const scope = composerForm || composer.parentElement;
        const scopedButtons = scope ? safeQueryAll('button, [role="button"]', scope) : [];
        const explicit = scopedButtons.find(isExplicitSendButton);
        if (explicit) return explicit;
        let ancestor = scope && scope.parentElement;
        for (let depth = 0; ancestor && ancestor !== document.body && depth < 3; depth += 1, 
        ancestor = ancestor.parentElement) {
            const matches = safeQueryAll('button, [role="button"]', ancestor).filter(isExplicitSendButton);
            if (matches.length === 1) return matches[0];
        }
        const submitButtons = scopedButtons.filter(isUsableSendButton).filter(button => getButtonType(button) === "submit").sort((a, b) => compareComposerButtonPosition(a, b, composer));
        if (submitButtons[0]) return submitButtons[0];
        const allButtons = safeQueryAll('button, [role="button"]', document.body || document.documentElement);
        if (!composerForm && !scope) return allButtons.find(isExplicitSendButton) || null;
        const globalSend = allButtons.filter(isUnambiguousGlobalSendButton);
        return globalSend.length === 1 ? globalSend[0] : null;
    }
    function isUnambiguousGlobalSendButton(button) {
        const testId = String(button.getAttribute("data-testid") || "").toLowerCase();
        const label = String(button.getAttribute("aria-label") || "").toLowerCase().trim();
        const id = String(button.getAttribute("id") || "").toLowerCase();
        return (/^(?:send-button|composer-send-button|composer-submit-button|submit-button)$/.test(testId) || id === "composer-submit-button" || /^(?:send|send prompt|send message|submit|senden|nachricht senden|abschicken)$/.test(label)) && isUsableSendButton(button);
    }
    function stableMissingSendControl(itemId, composer) {
        const route = currentRouteKey();
        const previous = missingSendControl;
        if (!previous || previous.route !== route || previous.itemId !== itemId || previous.composer !== composer) {
            missingSendControl = {
                route: route,
                itemId: itemId,
                composer: composer,
                firstMissingAt: Date.now()
            };
            return !1;
        }
        return Date.now() - previous.firstMissingAt >= 1800;
    }
    function canSubmitQueuedPromptForm(composer, expectedPrompt) {
        if (!(composer instanceof HTMLElement) || !isRenderedInteractive(composer) || compactQueueText(readComposerText(composer)) !== compactQueueText(expectedPrompt)) return !1;
        if (composer.matches?.('.ProseMirror[contenteditable="true"], [data-composer-markdown][contenteditable="true"]')) return !1;
        const form = composer.closest && composer.closest("form");
        return Boolean(form && form instanceof HTMLElement && isVisibleDomElement(form) && typeof form.requestSubmit === "function");
    }
    function submitQueuedPromptForm(composer, expectedPrompt) {
        if (legacyRouteProtected() || recoveryNotice()?.type==="max-length") return false;
        if (imageCaptureFlight || imageReplay || imagePresent(composer) || imageTransferPending(getActiveNextPromptQueueState())) return !1;
        if (!canSubmitQueuedPromptForm(composer, expectedPrompt)) return !1;
        const form = composer.closest("form");
        let observedSubmit = !1;
        const onSubmit = () => {
            observedSubmit = !0;
        };
        const wasFilling = isExtensionFillingComposer;
        isExtensionFillingComposer = !0;
        try {
            form.addEventListener("submit", onSubmit, {
                capture: !0
            });
            form.requestSubmit();
        } catch {
            return !1;
        } finally {
            isExtensionFillingComposer = wasFilling;
            try {
                form.removeEventListener("submit", onSubmit, {
                    capture: !0
                });
            } catch {}
        }
        return observedSubmit;
    }
    function isExplicitSendButton(button) {
        if (!(button instanceof HTMLElement)) return !1;
        const testId = String(button.getAttribute("data-testid") || "").toLowerCase();
        const label = String(button.getAttribute("aria-label") || button.textContent || "").toLowerCase();
        const id = String(button.getAttribute("id") || "").toLowerCase();
        const className = String(button.getAttribute("class") || "").toLowerCase();
        return (testId.includes("send") || testId.includes("submit") || label.includes("send") || label.includes("submit") || label.includes("senden") || label.includes("abschicken") || id === "composer-submit-button" || className.split(/\s+/).includes("composer-submit-btn")) && isUsableSendButton(button);
    }
    function isUsableSendButton(button) {
        if (!(button instanceof HTMLElement) || isExtensionUi(button) || !isRenderedInteractive(button)) return !1;
        if (button.disabled || button.getAttribute("aria-disabled") === "true") return !1;
        const testId = String(button.getAttribute("data-testid") || "").toLowerCase();
        const label = String(button.getAttribute("aria-label") || button.textContent || "").toLowerCase();
        return !(testId.includes("stop") || label.includes("stop") || label.includes("Stop") || label.includes("Stopp") || isVoiceControl(button));
    }
    function isComposerAdjacentVoiceButton(button, composer = findComposer()) {
        if (!(button instanceof HTMLElement) || !(composer instanceof HTMLElement)) return !1;
        const composerForm = composer.closest("form");
        if (!composerForm) return !1;
        if (composerForm.contains(button)) return !0;
        const wrapper = composerForm.parentElement;
        return Boolean(wrapper && wrapper !== document.body && wrapper !== document.documentElement && wrapper.contains(button) && !button.closest("form"));
    }
    function hasComposerVoiceWaveformGlyph(button) {
        if (!(button instanceof HTMLElement) || getButtonType(button) === "submit" || isExtensionUi(button)) return !1;
        const composer = findComposer();
        if (!isComposerAdjacentVoiceButton(button, composer)) return !1;
        const svg = button.querySelector("svg");
        const box = svg?.viewBox?.baseVal;
        if (!box || !box.width || !box.height || box.width < 8 || box.height < 8 || box.width > 64 || box.height > 64) return !1;
        const geometries = Array.from(svg.querySelectorAll("path,rect,line,ellipse,circle,polygon,polyline")).filter(el => el instanceof SVGGeometryElement && typeof el.isPointInFill === "function" && typeof el.isPointInStroke === "function");
        if (!geometries.length || geometries.length > 12 || typeof DOMPoint !== "function") return !1;
        const localSvgMatrix = svg.getCTM();
        const shapes = geometries.map(el => {
            let transform = null;
            try {
                const matrix = el.getCTM();
                matrix && localSvgMatrix && (transform = matrix.inverse().multiply(localSvgMatrix));
            } catch {}
            return {
                el: el,
                transform: transform
            };
        });
        let equalizerRows = 0;
        for (const yRatio of [ .38, .45, .5, .55, .62 ]) {
            const y = box.y + box.height * yRatio;
            let runs = 0, previous = !1;
            for (let i = 0; i <= 80; i++) {
                const x = box.x + box.width * (.04 + .92 * i / 80);
                const point = new DOMPoint(x, y);
                const ink = shapes.some(({el: el, transform: transform}) => {
                    try {
                        const local = transform ? point.matrixTransform(transform) : point;
                        return el.isPointInFill(local) || el.isPointInStroke(local);
                    } catch {
                        return !1;
                    }
                });
                ink && !previous && runs++;
                previous = ink;
            }
            runs >= 3 && equalizerRows++;
        }
        return equalizerRows >= 3;
    }
    function isVoiceControl(button) {
        if (!(button instanceof HTMLElement)) return !1;
        if (button.getAttribute("data-composer-voice-start") === "true") return !0;
        const text = [ button.getAttribute("data-testid"), button.getAttribute("aria-label"), button.textContent ].map(value => String(value || "").toLowerCase()).join(" ");
        if (/voice|microphone|\bmic\b|dictat|speech|mikrofon|dictation|diktat|sprachchat|sprachmodus|spracheingabe|sprechen|waveform/.test(text)) return !0;
        return hasComposerVoiceWaveformGlyph(button);
    }
    function isVoiceReadyControl(button) {
        if (!(button instanceof HTMLElement) || getButtonType(button) === "submit") return !1;
        if (button.getAttribute("data-composer-voice-start") === "true") return !0;
        if (hasComposerVoiceWaveformGlyph(button)) return !0;
        const hint = [ button.getAttribute("data-testid"), button.getAttribute("aria-label") ].map(value => String(value || "").toLowerCase()).join(" ");
        return /voice[\s-]*(?:chat|mode)|voice-mode|sprachchat|sprachmodus/.test(hint);
    }
    function findVoiceReadyControl(composer = findComposer()) {
        if (!(composer instanceof HTMLElement)) return null;
        const form = composer.closest?.("form") || composer.parentElement;
        if (!form) return null;
        const ready = button => button instanceof HTMLElement && isVoiceReadyControl(button) && isRenderedInteractive(button) && !isExtensionUi(button) && !button.disabled && button.getAttribute("aria-disabled") !== "true";
        const inside = safeQueryAll('button, [role="button"]', form).find(ready);
        if (inside) return inside;
        const wrapper = form.closest?.("form") ? form.parentElement : null;
        if (!wrapper || wrapper === document.body || wrapper === document.documentElement) return null;
        const adjacent = safeQueryAll('button, [role="button"]', wrapper).filter(button => !form.contains(button) && isComposerAdjacentVoiceButton(button, composer) && ready(button));
        return adjacent.length === 1 ? adjacent[0] : null;
    }
    function getButtonType(button) {
        return String(button.getAttribute("type") || "").toLowerCase();
    }
    function compareComposerButtonPosition(a, b, composer) {
        if (!composer || typeof composer.compareDocumentPosition !== "function") return 0;
        const aAfter = documentPositionIncludes(composer, a, "FOLLOWING");
        const bAfter = documentPositionIncludes(composer, b, "FOLLOWING");
        if (aAfter !== bAfter) return aAfter ? -1 : 1;
        return 0;
    }
    function documentPositionIncludes(source, target, positionName) {
        if (typeof Node === "undefined" || !Node[`DOCUMENT_POSITION_${positionName}`]) return !1;
        try {
            return Boolean(source.compareDocumentPosition(target) & Node[`DOCUMENT_POSITION_${positionName}`]);
        } catch {
            return !1;
        }
    }
    function dispatchComposerInputEvents(composer, value) {
        const events = [ () => typeof InputEvent === "function" ? new InputEvent("beforeinput", {
            bubbles: !0,
            cancelable: !0,
            inputType: "insertText",
            data: value
        }) : new Event("beforeinput", {
            bubbles: !0,
            cancelable: !0
        }), () => typeof InputEvent === "function" ? new InputEvent("input", {
            bubbles: !0,
            inputType: "insertText",
            data: value
        }) : new Event("input", {
            bubbles: !0
        }), () => new Event("change", {
            bubbles: !0
        }) ];
        for (const createEvent of events) try {
            composer.dispatchEvent(createEvent());
        } catch {}
    }
    function hasRateLimitNotice() {
        const text = collectRateLimitNoticeText(document.body || document.documentElement).toLowerCase();
        return /too many requests|rate limit|request limit|try again later|temporarily unavailable|try again later|too many requests|rate limit|rate limit/.test(text);
    }
    function collectRateLimitNoticeText(root) {
        if (!(root instanceof Element)) return "";
        const parts = [];
        const visit = node => {
            if (!(node instanceof Element) || isExtensionUi(node)) return;
            if (node !== root && node.matches(`${TURN_CLOSEST_SELECTOR}, form, textarea, [contenteditable='true'], [role='textbox'], aside, nav, [role='navigation'], [data-testid*='sidebar'], [data-testid*='history']`)) return;
            const tagName = String(node.tagName || node.nodeName || "").toLowerCase();
            if (tagName === "script" || tagName === "style" || tagName === "noscript" || tagName === "template") return;
            if (node !== root && !isVisibleDomElement(node)) return;
            const own = Array.from(node.childNodes || []).filter(child => !(child instanceof Element)).map(child => child.textContent || "").join(" ");
            own && parts.push(own);
            for (const child of Array.from(node.children || [])) visit(child);
        };
        visit(root);
        return parts.join(" ");
    }
    function showNextPromptToast(message) {
        if (!controllerIsOwner() || isRoutineQueueStatus(message)) return;
        removeOrphanedQueueUi();
        ensureRuntimeStyle();
        if (!document.body) return;
        if (!nextPromptToast || !document.documentElement.contains(nextPromptToast)) {
            nextPromptToast = document.createElement("div");
            nextPromptToast.id = NEXT_PROMPT_TOAST_ID;
            nextPromptToast.dataset.cgptLbUi = "true";
            nextPromptToast.setAttribute("role", "status");
            nextPromptToast.setAttribute("aria-live", "polite");
            document.body.appendChild(nextPromptToast);
        }
        nextPromptToast.textContent = String(message || "");
        nextPromptToast.hidden = !1;
        nextPromptToast.removeAttribute("hidden");
        clearTimeout(showNextPromptToast.timer);
        showNextPromptToast.timer = setTimeout(hideNextPromptToast, 2500);
    }
    function isRoutineQueueStatus(message) {
        const raw = String(message || "").trim();
        if (/^(?:Vorgemerkt · (?:Antwort läuft|10 Sekunden Abstand|du schreibst gerade)|Queued · (?:response running|10-second gap|you are typing))$/i.test(raw)) return !0;
        return /^(?:Plan [AB]\s*[:·]|Vorgemerkt$|Queued$)/i.test(raw) && !/fehler|fehlgeschlagen|nicht |unbestätigt|error|failed|blocked|paused|pending|Entwurf|draft/i.test(raw);
    }
    function presentNextPromptQueueStatus(el, message) {
        if (!el) return;
        const raw = String(message || "").trim();
        const debugOnly = isRoutineQueueStatus(raw);
        el.hidden = !raw || debugOnly;
        el.textContent = debugOnly ? "" : raw;
    }
    function showNextPromptQueueStatus(message) {
        const text = String(message || "");
        if (!text) return;
        lastQueueWorkerReason = text;
        if (text === lastNextPromptQueueStatus) return;
        updateQueueCountdowns();
        lastNextPromptQueueStatus = text;
        const panelStatus = nextPromptPanel && nextPromptPanel.querySelector(".cgpt-lb-next-queue-status");
        presentNextPromptQueueStatus(panelStatus, text);
        const summary = nextPromptPanel && nextPromptPanel.querySelector(".cgpt-lb-diagnostic-disclosure summary");
        if (summary) {
            const critical = /fehlgeschlagen|nicht erreichbar|Speicherfehler|konflikt|error|failed|unavailable|stuck/i.test(text);
            summary.textContent = critical ? uiText("⚠ Diagnose · Fehler anzeigen", "⚠ Diagnostics · view error") : uiText("Diagnose & Testoptionen", "Diagnostics & test options");
            summary.title = critical ? text : "";
        }
        isRoutineQueueStatus(text) || showNextPromptToast(text);
    }
    function hideNextPromptToast() {
        if (nextPromptToast) {
            nextPromptToast.hidden = !0;
            nextPromptToast.setAttribute("hidden", "");
        }
    }
    function readNextPromptQueueState() {
        const routeKey = currentRouteKey();
        const queues = readNextPromptQueues();
        const state = queues[routeKey];
        return state ? {
            ...state,
            queued: state.items.length > 0
        } : normalizeNextPromptQueueState(null, routeKey);
    }
    function writeNextPromptQueueState(state) {
        const normalized = normalizeNextPromptQueueState(state);
        const queues = readNextPromptQueues();
        normalized.items.length || normalized.modeConfigured === !0 ? queues[normalized.routeKey] = normalized : delete queues[normalized.routeKey];
        writeNextPromptQueues(queues);
    }
    function getActiveNextPromptQueueState() {
        const routeKey = currentRouteKey();
        const current = normalizeNextPromptQueueState(nextPromptQueueState, routeKey);
        if (current.routeKey !== routeKey || !current.items.length) return readNextPromptQueueState();
        return current;
    }
    function readQueuedSendTimestamp() {
        try {
            const value = Number(sessionStorage.getItem("cgptLongChatLoader.lastQueuedSendAttemptAt.v1"));
            return Number.isFinite(value) && value > 0 && value <= Date.now() ? value : 0;
        } catch {
            return 0;
        }
    }
    function queuedSendCooldownRemaining() {
        const persisted = readQueuedSendTimestamp();
        persisted > nextPromptLastSentAt && (nextPromptLastSentAt = persisted);
        const diff = Date.now() - nextPromptLastSentAt;
        if (!nextPromptLastSentAt || diff < 0) return 0;
        return Math.max(0, 1e4 - diff);
    }
    function recordQueuedSendAttempt() {
        const timestamp = Date.now();
        nextPromptLastSentAt = timestamp;
        try {
            sessionStorage.setItem("cgptLongChatLoader.lastQueuedSendAttemptAt.v1", String(timestamp));
        } catch {}
    }
    let observedUserRoute = null;
    let observedUserTurnSignatures = new Set;
    function observeUserTurnSubmissions(turns) {
        const route = currentRouteKey();
        const signatures = new Set;
        if (newChatSubmitWitness && route === location.origin + "/") if (Date.now() - newChatSubmitWitness.at >= 12e4) newChatSubmitWitness = null; else {
            const users = (turns || []).filter(isLikelyUserTurn);
            if (users.length === 1 && rootSubmitMatches(users[0], newChatSubmitWitness)) {
                newChatSubmitWitness.turnId = navigationMessageId(users[0]) || null;
                newChatSubmitWitness.turnNode = users[0];
                const assistant = (turns || []).find(isLikelyAssistantTurn);
                const assistantId = navigationMessageId(assistant);
                assistantId && (newChatSubmitWitness.assistantId = assistantId);
            }
        }
        (turns || []).forEach((turn, index) => {
            if (!isLikelyUserTurn(turn)) return;
            const id = turn.getAttribute && (turn.getAttribute("data-message-id") || turn.getAttribute("data-turn-id") || turn.getAttribute("data-testid"));
            signatures.add(String(id || "user-" + index + "-" + planATurnFingerprint(turn)));
        });
        while (signatures.size > 4096) signatures.delete(signatures.values().next().value);
        if (observedUserRoute === route) for (const id of signatures) if (!observedUserTurnSignatures.has(id)) {
            recordQueuedSendAttempt();
            break;
        }
        if (observedUserRoute === route) {
            for (const id of signatures) observedUserTurnSignatures.add(id);
            while (observedUserTurnSignatures.size > 4096) observedUserTurnSignatures.delete(observedUserTurnSignatures.values().next().value);
        } else observedUserTurnSignatures = signatures;
        observedUserRoute = route;
        if (pendingChatSwitch?.rootSubmit && pendingChatSwitch.route === route) isDestinationConversationReady();
    }
    function removedQueueItemKey(item) {
        return String(item && item.id || "") + "" + compactQueueText(item && item.prompt);
    }
    async function sharedQueueItemDigest(item) {
        if (typeof crypto === "undefined" || !crypto.subtle || typeof TextEncoder === "undefined") return null;
        const encoded = (new TextEncoder).encode(removedQueueItemKey(item));
        const data = new Uint8Array(await boundedLocalRead(crypto.subtle.digest("SHA-256", encoded), "removal-digest"));
        return Array.from(data, byte => byte.toString(16).padStart(2, "0")).join("");
    }
    function readSharedQueueRemovalMarkers() {
        return new Promise(resolve => {
            if (!hasChromeStorage()) {
                resolve(lastVerifiedSharedQueueMarkers);
                return;
            }
            let settled = !1;
            let timeout = 0;
            const complete = (value, verified) => {
                if (settled) return;
                settled = !0;
                timeout && window.clearTimeout(timeout);
                verified && (lastVerifiedSharedQueueMarkers = value || {});
                resolve(verified ? value || {} : lastVerifiedSharedQueueMarkers);
            };
            timeout = window.setTimeout(() => complete(null, !1), 1500);
            try {
                chrome.storage.local.get(null, value => {
                    chrome.runtime && chrome.runtime.lastError ? complete(null, !1) : complete(value || {}, !0);
                });
            } catch {
                complete(null, !1);
            }
        });
    }
    async function reconcileCrossTabQueueRemovals() {
        if (!hasChromeStorage() || typeof crypto === "undefined" || !crypto.subtle) return;
        const shared = await readSharedQueueRemovalMarkers();
        const active = new Set(Object.keys(shared).filter(k => k.startsWith("cgptLongChatLoader.deletedQueueItem.v1.")).map(k => k.slice(39)));
        if (!active.size) return;
        const queues = readNextPromptQueues();
        const removed = [];
        for (const state of Object.values(queues)) {
            const kept = [];
            for (const item of state.items) {
                const digest = await sharedQueueItemDigest(item);
                digest && active.has(digest) ? removed.push(item) : kept.push(item);
            }
            state.items = kept;
            state.queued = kept.length > 0;
        }
        if (!removed.length) return;
        for (const [route, state] of Object.entries(queues)) state.items.length || state.modeConfigured === !0 || delete queues[route];
        for (const item of removed) persistNextPromptQueues(queues, removedQueueItemKey(item));
        nextPromptQueueState = readNextPromptQueueState();
        const queued = new Set(removed.map(item => item.id));
        if (nextPromptInputReady && queued.has(nextPromptInputReady.itemId)) {
            const composer = findComposer();
            composer && compactQueueText(readComposerText(composer)) === compactQueueText(nextPromptInputReady.prompt) && writeComposerText(composer, "");
            nextPromptInputReady = null;
        }
        nextPromptSendFlight && queued.has(nextPromptSendFlight.itemId) && (nextPromptSendFlight = null);
        renderNextPromptPanel();
    }
    function scheduleCrossTabQueueRemovalSync() {
        const generation = ++crossTabRemovalSyncGeneration;
        crossTabRemovalSyncPending = !0;
        crossTabRemovalSync = crossTabRemovalSync.catch(() => {}).then(reconcileCrossTabQueueRemovals).catch(error => debug("cross-tab removal sync", String(error))).finally(() => {
            generation === crossTabRemovalSyncGeneration && (crossTabRemovalSyncPending = !1);
        });
        return crossTabRemovalSync;
    }
    function listenForCrossTabQueueRemovals() {
        if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.onChanged) return;
        chrome.storage.onChanged.addListener((changes, areaName) => {
            if (areaName !== "local" || !changes) return;
            Object.keys(changes).some(key => key.startsWith("cgptLongChatLoader.deletedQueueItem.v1.")) && scheduleCrossTabQueueRemovalSync();
        });
    }
    async function publishCrossTabQueueRemoval(item) {
        const digest = await sharedQueueItemDigest(item);
        if (!digest || !hasChromeStorage()) return;
        const key = "cgptLongChatLoader.deletedQueueItem.v1." + digest;
        await new Promise((resolve, reject) => {
            try {
                chrome.storage.local.set({
                    [key]: Date.now()
                }, () => {
                    chrome.runtime && chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message || "storage unavailable")) : resolve();
                });
            } catch (error) {
                reject(error);
            }
        });
    }
    function readRemovedQueueItemKeys(parsedSnapshot) {
        try {
            const parsed = parsedSnapshot === void 0 ? JSON.parse(sessionStorage.getItem(NEXT_PROMPT_QUEUES_KEY) || "null") : parsedSnapshot;
            return new Set(Array.isArray(parsed && parsed.removedItems) ? parsed.removedItems.filter(value => typeof value === "string") : []);
        } catch {
            return new Set;
        }
    }
    function readNextPromptQueues() {
        let queues = {};
        let v2Valid = !0;
        let needsDefaultMigration = !1;
        let removed = new Set;
        try {
            const raw = sessionStorage.getItem(NEXT_PROMPT_QUEUES_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                removed = readRemovedQueueItemKeys(parsed);
                const source = parsed && parsed.queues && typeof parsed.queues === "object" ? parsed.queues : {};
                queues = Object.fromEntries(Object.entries(source).map(([key, state]) => {
                    const normalized = normalizeNextPromptQueueState(state, normalizeRouteKey(key));
                    removed.size && (normalized.items = normalized.items.filter(item => !removed.has(removedQueueItemKey(item))));
                    if (state.modeConfigured !== !0 && normalized.items.length) {
                        for (const item of normalized.items) item.sendPendingAt;
                        normalized.modeConfigured = !0;
                        needsDefaultMigration = !0;
                    }
                    return [ normalizeRouteKey(key), normalized ];
                }).filter(([, state]) => state.items.length || state.modeConfigured === !0));
            }
        } catch {
            v2Valid = !1;
        }
        if (v2Valid && needsDefaultMigration) try {
            persistNextPromptQueues(queues);
        } catch {}
        try {
            const legacyRaw = sessionStorage.getItem("cgptLongChatLoader.nextPromptQueue.v1");
            if (!legacyRaw || !v2Valid) return queues;
            if (sessionStorage.getItem("cgptLongChatLoader.migratedLegacyQueue.v3") === legacyRaw) return queues;
            const legacy = normalizeNextPromptQueueState(JSON.parse(legacyRaw));
            if (!legacy.items.length) return queues;
            const route = normalizeRouteKey(legacy.routeKey);
            const current = queues[route] || normalizeNextPromptQueueState(null, route);
            const seen = new Set(current.items.map(item => compactQueueText(item.prompt) + "|" + item.queuedAt));
            let changed = !1;
            for (const item of legacy.items) {
                if (removed.has(removedQueueItemKey(item))) continue;
                const signature = compactQueueText(item.prompt) + "|" + item.queuedAt;
                if (seen.has(signature)) continue;
                current.items.push({
                    ...item,
                    routeKey: route
                });
                seen.add(signature);
                changed = !0;
            }
            current.items.length && (queues[route] = current);
            changed && persistNextPromptQueues(queues);
            const saved = sessionStorage.getItem(NEXT_PROMPT_QUEUES_KEY);
            const verified = saved && JSON.parse(saved).queues && JSON.parse(saved).queues[route];
            verified && sessionStorage.setItem("cgptLongChatLoader.migratedLegacyQueue.v3", legacyRaw);
        } catch {}
        return queues;
    }
    function persistNextPromptQueues(queues, removedItemKey = "") {
        const previous = sessionStorage.getItem(NEXT_PROMPT_QUEUES_KEY);
        let parsed = null;
        try {
            parsed = JSON.parse(previous || "null");
        } catch {}
        const removedItems = [ ...readRemovedQueueItemKeys(parsed) ];
        removedItemKey && !removedItems.includes(removedItemKey) && removedItems.push(removedItemKey);
        const removedSet = new Set(removedItems);
        const entries = Object.entries(queues || {}).filter(([, state]) => state && Array.isArray(state.items)).map(([route, state]) => {
            const items = removedSet.size ? state.items.filter(item => !removedSet.has(removedQueueItemKey(item))) : state.items;
            return [ route, items.length === state.items.length ? state : {
                ...state,
                items: items,
                queued: items.length > 0
            } ];
        }).filter(([, state]) => state.items.length || state.modeConfigured === !0);
        const safeQueues = Object.fromEntries(entries);
        const raw = entries.length || removedItems.length ? JSON.stringify({
            schemaVersion: 2,
            queues: safeQueues,
            removedItems: removedItems.slice(-1024)
        }) : null;
        if (raw !== previous) {
            raw === null ? sessionStorage.removeItem(NEXT_PROMPT_QUEUES_KEY) : sessionStorage.setItem(NEXT_PROMPT_QUEUES_KEY, raw);
            queueUiDirty = !0;
            lastQueuePollAt = 0;
        }
        if (!backgroundQueueApplying) {
            const route = currentRouteKey();
            backgroundQueueSnapshot(route, safeQueues[route] || {
                routeKey: route,
                items: [],
                modeConfigured: !0
            });
        }
    }
    function writeNextPromptQueues(queues) {
        try {
            persistNextPromptQueues(queues);
        } catch {}
    }
    function clearNextPromptQueue(reason) {
        const shouldRefreshPanel = Boolean(nextPromptPanel && document.documentElement && document.documentElement.contains(nextPromptPanel));
        if (nextPromptInputRetryTimer) {
            window.clearTimeout(nextPromptInputRetryTimer);
            nextPromptInputRetryTimer = 0;
        }
        String(reason || "clear") !== "sent" && (nextPromptSendFlight = null);
        String(reason || "clear") !== "sent" && (nextPromptInputReady = null);
        nextPromptQueueState = normalizeNextPromptQueueState({
            routeKey: currentRouteKey(),
            queued: !1,
            items: [],
            clearedAt: Date.now(),
            reason: String(reason || "clear")
        });
        lastNextPromptQueueStatus = "";
        writeNextPromptQueueState(nextPromptQueueState);
        shouldRefreshPanel && renderNextPromptPanel();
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
    function normalizeNextPromptQueueState(value, fallbackRouteKey = currentRouteKey()) {
        const source = value && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : {};
        migrateQueueFields(source, String(source.routeKey || fallbackRouteKey));
        let items = Array.isArray(source.items) ? source.items : [];
        !items.length && source.queued && source.prompt && (items = [ {
            id: `legacy-${Number(source.queuedAt) || Date.now()}`,
            prompt: source.prompt,
            routeKey: source.routeKey || currentRouteKey(),
            source: source.source || "legacy",
            queuedAt: source.queuedAt || Date.now()
        } ]);
        const routeKey = String(source.routeKey || items[0] && items[0].routeKey || fallbackRouteKey);
        const normalized = items.map((item, index) => ({
            id: String(item && item.id || `q-${index}`),
            prompt: String(item && item.prompt || ""),
            ...imageItem(item) ? {
                attachments: item.attachments.map(a => ({
                    id: a.id,
                    name: a.name,
                    type: a.type,
                    size: a.size
                })),
                ...item.attachmentTransferPending ? {
                    attachmentTransferPending: !0
                } : {}
            } : {},
            routeKey: routeKey,
            source: String(item && item.source || "shortcut"),
            ...item.manualReviewRequired ? {manualReviewRequired: true} : {},
            ...item.legacyAutomationReviewed ? {
                legacyAutomationReviewed: !0
            } : {},
            queuedAt: Number(item && item.queuedAt) || Date.now(),
            eligibleAt: Number(item && item.eligibleAt) || 0,
            manualSendRequestedAt: Number(item && item.manualSendRequestedAt) || 0,
            baselineUserTurn: String(item && item.baselineUserTurn || ""),
            repeatRemaining: item?.sendPendingAt && Number.isInteger(item.repeatRemaining) && item.repeatRemaining > 50 ? item.repeatRemaining : clampLoopCount(item && item.repeatRemaining),
            repeatTotal: item?.sendPendingAt && Number.isInteger(item.repeatTotal) && item.repeatTotal > 50 ? item.repeatTotal : clampLoopCount(item && (item.repeatTotal || item.repeatRemaining)),
            lastReceiptAt: Number(item && item.lastReceiptAt) || 0,
            sendPendingAt: Number(item && item.sendPendingAt) || 0,
            sendPendingRoute: String(item && item.sendPendingRoute || ""),
            sendBaselineSignatures: Array.isArray(item && item.sendBaselineSignatures) ? item.sendBaselineSignatures.filter(x => typeof x === "string") : []
        }));
        return {
            ...source,
            routeKey: routeKey,
            queued: normalized.length > 0,
            planAWaitSeconds: clampPlanAWaitSeconds(source.planAWaitSeconds),
            userPaused: source.userPaused === !0,
            items: normalized
        };
    }
    function getQueuePanelSignature(state) {
        return JSON.stringify({
            route: currentRouteKey(),
            lang: uiLang(),
            planAWaitSeconds: state.planAWaitSeconds,
            userPaused: Boolean(state.userPaused),
            items: state.items.map(item => [ item.id, item.prompt, item.repeatRemaining, item.repeatTotal, item.eligibleAt || 0, !1, 0, 0, 0, 0, 0, item.sendPendingAt || 0 ])
        });
    }
    function formatQueueTimeLeft(ms) {
        const seconds = Math.max(0, Math.ceil(ms / 1e3));
        const hh = Math.floor(seconds / 3600);
        const mm = String(Math.floor(seconds % 3600 / 60)).padStart(2, "0");
        const ss = String(seconds % 60).padStart(2, "0");
        return hh ? String(hh) + ":" + mm + ":" + ss : mm + ":" + ss;
    }
    function planAVisibleCountdown(state, now, cooldown, probeHint, timing) {
        if (!state.items.length) return uiText("Keine Nachricht geplant", "No queued messages");
        if (state.userPaused) return uiText("Queue pausiert", "Queue paused");
        if (state.pausedForHandoff || legacyRouteProtected()) return uiText("Chatwechsel · Queue geschützt", "Chat handoff · queue protected");
        if (state.items[0].sendPendingAt) return uiText("Versand unbestätigt · prüfen", "Unconfirmed send · review");
        const probe = probeHint || createReplyProbe();
        if ((probe.stop(probe.composerScope) || probe.hourly() || probe.stop(probe.messageScope)) && isPlanAReplyActive(void 0, void 0, probe)) {
            replyGate.idleSince = 0;
            planAAutoSendReady = null;
            timing && (timing.waitingForReply = !0);
            return uiText("Plan A · Stop sichtbar, Antwort läuft · --:--", "Plan A · Stop visible, reply running · --:--");
        }
        const barrier = readPlanAReplyBarrier();
        if (barrier) {
            timing && now - barrier.sentAt >= PLAN_A_REPLY_REVIEW_MS && (timing.review = !0);
            const required = barrier.sawNewUser ? 5e3 : 1e4;
            if (barrier.sawNewAssistant && barrier.idleAt && barrier.assistantStableAt) {
                const wait = Math.max(required - (now - barrier.idleAt), required - (now - barrier.assistantStableAt), 0);
                return wait > 0 ? uiText("Plan A · Antwort bestätigen ", "Plan A · confirm reply ") + formatQueueTimeLeft(wait) : uiText("Plan A · Antwort wird abgeglichen", "Plan A · checking reply");
            }
            return uiText("Plan A · Antwort läuft / wird erkannt · --:--", "Plan A · reply running / detecting · --:--");
        }
        const elapsed = replyGate.route === currentRouteKey() && replyGate.idleSince ? Math.max(0, now - replyGate.idleSince) : 0;
        if (!replyGate.idleSince || replyGate.route !== currentRouteKey()) return uiText("Plan A · Antwortende erkennen · --:--", "Plan A · detecting reply end · --:--");
        const idleLeft = Math.max(0, planAConfiguredWaitMs(state) - elapsed);
        if (idleLeft > 0) {
            timing && Object.assign(timing, {
                remaining: idleLeft,
                total: planAConfiguredWaitMs(state)
            });
            return uiText("Plan A · nach Antwortende warten ", "Plan A · post-reply hold ") + formatQueueTimeLeft(idleLeft);
        }
        if (cooldown > 0) {
            timing && Object.assign(timing, {
                remaining: cooldown,
                total: 1e4
            });
            return uiText("Plan A · Sicherheitsabstand ", "Plan A · safety interval ") + formatQueueTimeLeft(cooldown);
        }
        return uiText("Plan A · Antwort bestätigt · Versand prüfen", "Plan A · reply confirmed · preparing send");
    }
    function updateQueueCountdowns(skipInlineStatus = !1, active = getActiveNextPromptQueueState()) {
        if (!controllerIsOwner()) return;
        const currentTime = Date.now();
        if (!nextPromptToggleButton && !inlineRoot?.isConnected && !nextPromptPanel) return;
        const cooldownNow = active.items.length ? queuedSendCooldownRemaining() : 0;
        if (nextPromptToggleButton && document.documentElement.contains(nextPromptToggleButton)) {
            const count = active.items.length;
            const label = "↗ ChatAutoRun · ";
            const next = null;
            const pending = active.items.some(item => item.sendPendingAt);
            let suffix = "";
            count && pending ? suffix = uiText(" · Versand prüfen", " · review send") : count ? suffix = uiText(" · nach Antwort", " · after reply") : count && next && next.nextAt && (suffix = " · " + (next.nextAt <= currentTime ? cooldownNow > 0 ? formatQueueTimeLeft(cooldownNow) : uiText("Fällig", "Due") : formatQueueTimeLeft(next.nextAt - currentTime)));
            const text = label + count + suffix;
            nextPromptToggleButton.textContent !== text && (nextPromptToggleButton.textContent = text);
        }
        let uiProbe;
        if (!skipInlineStatus && inlineRoot?.isConnected && inlineRoute === currentRouteKey()) {
            const headline = inlineRoot.querySelector(".tr-inline-summary");
            active.items.length && (uiProbe = createReplyProbe());
            renderInlineStatus(headline, inlineStatus(active, uiProbe?.editor, void 0, cooldownNow, uiProbe));
        }
        if (!nextPromptPanel || !document.documentElement.contains(nextPromptPanel)) return;
        const overview = nextPromptPanel.querySelector(".cgpt-lb-next-send-countdown");
        if (!overview) return;
        const state = active;
        const now = currentTime;
        const cooldown = cooldownNow;
        const rows = nextPromptPanel.querySelectorAll(".cgpt-lb-next-prompt-row");
        const itemsById = new Map(state.items.map(item => [ item.id, item ]));
        let planALabel;
        const readPlanALabel = () => planALabel ?? (planALabel = planAVisibleCountdown(state, now, cooldown, uiProbe));
        let hasPending = !1;
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const item = itemsById.get(row.dataset.queueId);
            if (!item) continue;
            const badge = row.querySelector(".cgpt-lb-item-countdown");
            if (badge) {
                badge.textContent = item.sendPendingAt ? uiText("Versand unbestätigt · prüfen", "Unconfirmed send · review") : state.items[0]?.id === item.id ? readPlanALabel() : uiText("Danach · nach Antwortende", "Then · after reply");
                badge.title = "";
            }
            item.sendPendingAt && (hasPending = !0);
        }
        state.items.length ? overview.textContent = readPlanALabel() : overview.textContent = uiText("Keine Nachricht geplant", "No queued messages");
        overview.title = "";
        const pulse = nextPromptPanel.querySelector(".cgpt-lb-queue-live-check");
        if (pulse) {
            const age = lastQueueWorkerScanAt ? formatQueueTimeLeft(Math.max(0, now - lastQueueWorkerScanAt)) : "--:--";
            pulse.textContent = uiText("Letzte Prüfung vor ", "Last check ") + age + uiText(" · ", " ago · ") + (uiText("Plan A: Antwort + ", "Plan A: reply + ") + clampPlanAWaitSeconds(state.planAWaitSeconds) + "s");
        }
        const diagnostic = nextPromptPanel.querySelector(".cgpt-lb-queue-debug-status");
        if (diagnostic) {
            const scanAge = lastQueueWorkerScanAt ? Math.max(0, Math.floor((now - lastQueueWorkerScanAt) / 1e3)) : null;
            const scanLabel = scanAge === null ? uiText("noch keine Prüfung", "not yet checked") : uiText("geprüft vor ", "checked ") + scanAge + "s";
            const status = lastQueueWorkerReason || uiText("Prüfung läuft", "Checking send conditions");
            diagnostic.textContent = "Plan A · " + scanLabel + " · " + status;
        }
    }
    const PENDING_RECEIPT_INTENT_KEY = "cgptLongChatLoader.pendingReceiptMode.v1";
    function syncPendingReceiptIntent(state) {
        const route = currentRouteKey();
        const pendingAt = (state?.items || []).filter(item => Number(item.sendPendingAt) > 0 && item.sendPendingRoute === route).map(item => Number(item.sendPendingAt)).sort((a, b) => a - b).slice(0, 32);
        try {
            const raw = sessionStorage.getItem(PENDING_RECEIPT_INTENT_KEY);
            if (pendingAt.length) {
                let old = null;
                try {
                    old = JSON.parse(raw || "null");
                } catch {}
                (old?.route !== route || Date.now() - Number(old.at || 0) > 3e5 || JSON.stringify(old.pendingAt || []) !== JSON.stringify(pendingAt)) && sessionStorage.setItem(PENDING_RECEIPT_INTENT_KEY, JSON.stringify({
                    route: route,
                    at: Date.now(),
                    pendingAt: pendingAt
                }));
            } else if (raw) {
                let old = null;
                try {
                    old = JSON.parse(raw);
                } catch {}
                old?.route === route && sessionStorage.removeItem(PENDING_RECEIPT_INTENT_KEY);
            }
        } catch {}
    }
    function removeOrphanedQueueUi() {
        if (!controllerIsOwner() || !document.querySelectorAll) return;
        for (const [id, owned] of [ [ NEXT_PROMPT_PANEL_ID, nextPromptPanel ], [ "cgpt-lb-next-prompt-toggle-v152", nextPromptToggleButton ], [ NEXT_PROMPT_TOAST_ID, nextPromptToast ] ]) for (const node of document.querySelectorAll(`[id="${id}"]`)) node !== owned && node.remove();
    }
    function nativeChatGPTConsentVisible() {
        if (location.pathname !== "/" || !document.body) return !1;
        let reject = !1, accept = !1;
        for (const button of document.querySelectorAll("button")) {
            if (isExtensionUi(button) || !isVisibleDomElement(button)) continue;
            const label = String(button.textContent || button.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").toLowerCase();
            /^(reject non-essential|reject optional|reject all|only necessary|nur notwendige|alle ablehnen|tout refuser|refuser tout|rechazar todo)$/.test(label) && (reject = !0);
            /^(accept all|allow all|alle akzeptieren|tout accepter|aceptar todo)$/.test(label) && (accept = !0);
            if (reject && accept) return !0;
        }
        return !1;
    }
    function renderNextPromptPanel(workerState) {
        if (!controllerIsOwner()) return;
        syncLoopComposeRoute();
        nextPromptQueueState && nextPromptQueueState.routeKey !== currentRouteKey() && (nextPromptQueueState = readNextPromptQueueState());
        const fromWorker = Boolean(workerState && workerState.routeKey === currentRouteKey());
        const state = fromWorker ? workerState : getActiveNextPromptQueueState();
        syncPendingReceiptIntent(state);
        const mounted = document.body && (!fromWorker || queueUiDirty || !inlineRoot?.isConnected || Date.now() - lastQueueUiMountAt >= 4e3);
        if (mounted) {
            removeOrphanedQueueUi();
            hideNextPromptPanelIfEmpty();
            ensureRuntimeStyle();
            mountInlineQueue(state);
        }
        updateQueueCountdowns(Boolean(mounted && !inlineDrag), state);
    }
    const HOURLY_STOP_KEY = "cgptLongChatLoader.hourlyStop.v1";
    const HOURLY_STOP_STABILITY_MS = 1500;
    const HOURLY_ACTIVE_REPLY_KEY = "cgptLongChatLoader.activeReplySince.v1";
    let hourlyActiveReply = null;
    function readActiveReplyAnchor() {
        if (hourlyActiveReply && hourlyActiveReply.route === currentRouteKey()) return hourlyActiveReply;
        try {
            const raw = sessionStorage.getItem(HOURLY_ACTIVE_REPLY_KEY);
            const value = raw ? JSON.parse(raw) : null;
            if (value && value.route === currentRouteKey() && Number(value.startedAt) > 0 && Number(value.startedAt) <= Date.now()) {
                hourlyActiveReply = value;
                return value;
            }
        } catch {}
        return null;
    }
    function observeActiveReplyAnchor(messageTurns = queryMessageTurns()) {
        const route = currentRouteKey();
        const turns = messageTurns.filter(isLikelyUserTurn);
        const last = turns[turns.length - 1];
        const signature = last ? userTurnSignature(last, turns.length - 1) : "unknown";
        const anchor = readActiveReplyAnchor();
        if (anchor && anchor.route === route && anchor.signature === signature) return anchor;
        const value = {
            route: route,
            signature: signature,
            startedAt: Date.now()
        };
        hourlyActiveReply = value;
        try {
            sessionStorage.setItem(HOURLY_ACTIVE_REPLY_KEY, JSON.stringify(value));
        } catch {}
        return value;
    }
    let hourlyStopMemoryState = null;
    function readHourlyStopState() {
        try {
            const value = JSON.parse(sessionStorage.getItem(HOURLY_STOP_KEY) || "null");
            if (value && typeof value === "object") {
                hourlyStopMemoryState = value;
                return value;
            }
        } catch {}
        return hourlyStopMemoryState;
    }
    function writeHourlyStopState(value) {
        hourlyStopMemoryState = value;
        try {
            value ? sessionStorage.setItem(HOURLY_STOP_KEY, JSON.stringify(value)) : sessionStorage.removeItem(HOURLY_STOP_KEY);
        } catch {}
    }
    function hasComposerStopSquare(button, scope = getComposerScope()) {
        if (!(button instanceof HTMLElement)) return !1;
        if (!scope || scope.tagName === "BODY" || scope.tagName === "HTML" || !scope.contains(button)) return !1;
        for (const svg of safeQueryAll("svg", button)) {
            for (const rect of safeQueryAll("rect", svg)) {
                const width = Number(rect.getAttribute("width"));
                const height = Number(rect.getAttribute("height"));
                if (Number.isFinite(width) && Number.isFinite(height) && width >= 5 && width <= 16 && height >= 5 && height <= 16 && Math.abs(width - height) <= 1.5) return !0;
            }
            for (const path of safeQueryAll("path", svg)) {
                const d = String(path.getAttribute("d") || "").trim();
                if (/^m\s*([4-8])(?:[,\s]+)([4-8])\s*h\s*(?:[6-9]|1[0-2])\s*v\s*(?:[6-9]|1[0-2])\s*h\s*-?(?:[6-9]|1[0-2])\s*z$/i.test(d)) return !0;
            }
        }
        return !1;
    }
    function isNativeGenerationStop(button, composerScope) {
        if (!(button instanceof HTMLElement) || isExtensionUi(button)) return !1;
        const testId = String(button.getAttribute("data-testid") || "").trim().toLowerCase();
        const recordingHint = [ testId, button.getAttribute("aria-label"), button.getAttribute("title") ].join(" ").toLowerCase();
        if (/dictat|recording|aufnahme|diktat|microphone|mikrofon/.test(recordingHint)) return !1;
        if (testId === "stop-button" || testId === "composer-stop-button" || testId.includes("stop-generat") || testId.includes("stop-respond")) return !0;
        if (hasComposerStopSquare(button, composerScope)) return !0;
        const label = String(button.getAttribute("aria-label") || button.textContent || "").trim().replace(/\s+/g, " ").toLowerCase();
        return /^(stop|stopp|stoppen|stop generating|stop generation|stop response|stop responding|cancel generation|antwort stoppen|antwort abbrechen|generierung stoppen|generierung abbrechen)$/.test(label);
    }
    function findHourlyStopButton(composerScope = getComposerScope()) {
        const foreground = foregroundChatSurface();
        const scope = foreground || getMessageScope();
        const seen = new Set;
        const matches = button => {
            if (seen.has(button)) return !1;
            seen.add(button);
            if (!button || isExtensionUi(button) || button.disabled || button.getAttribute("aria-disabled") === "true") return !1;
            const owner = button.closest("main, [role='main']");
            if (foreground && owner && !foreground.contains(button)) return !1;
            if (!isNativeGenerationStop(button, composerScope)) return !1;
            return typeof isVisibleDomElement === "function" ? isVisibleDomElement(button) : button instanceof HTMLElement && isAttached(button) && !button.hidden && button.getAttribute("aria-hidden") !== "true";
        };
        const local = safeQueryAll('button, [role="button"]', scope || document).find(matches);
        if (local) return local;
        const global = document.body || document.documentElement;
        return global === scope ? null : safeQueryAll('button, [role="button"]', global).find(matches) || null;
    }
    const STOP_BUTTON_HYDRATION_MS = 1500;
    const STOP_NOOP_RETRY_MS = 15e3;
    const STOP_MAX_ATTEMPTS = 2;
    const STOP_RETRY_CYCLE_MS = 6e4;
    function waitForHourlyStop(itemId, status) {
        const route = currentRouteKey();
        const now = Date.now();
        const key = String(itemId || "unknown");
        let state = readHourlyStopState();
        if (state && (state.route !== route || state.itemId !== key)) {
            writeHourlyStopState(null);
            state = null;
        }
        const stopButton = findHourlyStopButton();
        if (!state) {
            if (!isReplyActiveInDom() && !stopButton) return !1;
            if (!stopButton) {
                status(uiText("60 Minuten · Stop-Schaltfläche abwarten", "60 minutes · waiting for Stop"));
                return !0;
            }
            state = {
                route: route,
                itemId: key,
                phase: "observing",
                firstSeenAt: now,
                clickedAt: 0,
                idleSince: 0,
                attempts: 0
            };
            writeHourlyStopState(state);
            status(uiText("60 Minuten · Stop stabilisieren", "60 minutes · waiting for Stop to stabilize"));
            return !0;
        }
        if (!stopButton) {
            if (state.phase === "observing") {
                writeHourlyStopState(null);
                return !1;
            }
            if (!state.idleSince) {
                state.idleSince = now;
                writeHourlyStopState(state);
                status(uiText("60 Minuten · Stop abgeschlossen", "60 minutes · preparing after Stop"));
                return !0;
            }
            if (now - state.idleSince < HOURLY_STOP_STABILITY_MS) return !0;
            writeHourlyStopState(null);
            return !1;
        }
        if (state.idleSince) {
            state.idleSince = 0;
            writeHourlyStopState(state);
        }
        if (state.phase === "observing" && now - Number(state.firstSeenAt || now) < STOP_BUTTON_HYDRATION_MS) return !0;
        if (state.phase === "clicked") {
            if (now - Number(state.clickedAt || now) < STOP_NOOP_RETRY_MS) {
                status(uiText("60 Minuten · Stop abwarten", "60 minutes · waiting for Stop"));
                return !0;
            }
            if (state.attempts >= STOP_MAX_ATTEMPTS) {
                const nextCycleAt = Number(state.retryCycleAt) || now + STOP_RETRY_CYCLE_MS;
                if (!state.retryCycleAt) {
                    state.retryCycleAt = nextCycleAt;
                    writeHourlyStopState(state);
                }
                if (now < nextCycleAt) {
                    status(uiText("Stop nicht bestätigt · neuer Versuch in ", "Stop unconfirmed · retry in ") + formatQueueTimeLeft(nextCycleAt - now));
                    return !0;
                }
                state.attempts = 0;
                state.retryCycleAt = 0;
                state.phase = "observing";
                state.firstSeenAt = now;
                writeHourlyStopState(state);
                status(uiText("Stop erneut stabilisieren", "Stabilizing Stop for retry"));
                return !0;
            }
        }
        state.phase = "clicked";
        state.clickedAt = now;
        state.attempts = Number(state.attempts || 0) + 1;
        writeHourlyStopState(state);
        try {
            stopButton.click();
            status(uiText("60 Minuten · Stop gedrückt", "60 minutes · Stop clicked"));
        } catch {
            status(uiText("60 Minuten · Stop unbestätigt, Chat prüfen", "60 minutes · Stop unconfirmed, check chat"));
        }
        return !0;
    }
    const RECOVERY_STATE_KEY = "cgptLongChatLoader.recovery.v1";
    const CONNECTION_RECOVERY_GRACE_MS = 2e4;
    let recoveryMemoryState = null, legacyTransferCheckpoint;
    function legacyRouteProtected(route = currentRouteKey()) {
        if (legacyTransferCheckpoint === undefined) {
            legacyTransferCheckpoint = null;
            try {
                const old=JSON.parse(sessionStorage.getItem(RECOVERY_STATE_KEY)||"null");
                if(old?.type==="max-length"||String(old?.phase||"").startsWith("handoff-")) legacyTransferCheckpoint=old;
            } catch {}
        }
        const old=legacyTransferCheckpoint;
        return Boolean(old&&String(old.phase||"").startsWith("handoff-")&&(route===old.oldRoute||route===old.targetRoute));
    }
    function connectionRecoveryKey() {
        legacyRouteProtected();
        return legacyTransferCheckpoint?"cgptLongChatLoader.connectionRecovery.v1":RECOVERY_STATE_KEY;
    }
    function getRecoveryState() {
        if (recoveryMemoryState) return recoveryMemoryState;
        try {
            const raw = sessionStorage.getItem(connectionRecoveryKey());
            const value = raw ? JSON.parse(raw) : null;
            value && typeof value === "object" && (recoveryMemoryState = value);
        } catch {}
        return recoveryMemoryState;
    }
    function setRecoveryState(value) {
        recoveryMemoryState = value;
        try {
            value ? sessionStorage.setItem(connectionRecoveryKey(), JSON.stringify(value)) : sessionStorage.removeItem(connectionRecoveryKey());
            return !0;
        } catch {
            return !1;
        }
    }
    function recoveryStatus(de, en) {
        showNextPromptQueueStatus(uiText(de, en));
    }
    function recoveryNotice() {
        const root = foregroundChatSurface() || document.body || document.documentElement;
        const normalize = value => String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
        const matchNotice = raw => {
            const text = normalize(raw);
            if (!text || text.length > 700) return null;
            if (text.includes("verbindung unterbrochen") && text.includes("vollständige antwort") || text.includes("connection interrupted") && (text.includes("complete response") || text.includes("full response")) || text.includes("connection lost") && text.includes("response")) return {
                type: "connection",
                signature: text.slice(0, 190)
            };
            if (text.includes("maximale länge des chats erreicht") || text.includes("maximale länge für dieses gespräch erreicht") || text.includes("maximum length") && (text.includes("chat") || text.includes("conversation")) || text.includes("conversation is too long") && text.includes("new chat")) return {
                type: "max-length",
                signature: text.slice(0, 190)
            };
            return null;
        };
        const candidates = safeQueryAll("span.text-chatgpt-recovery, [role='status'], [role='alert'], [aria-live], [data-testid*='error'], [data-testid*='limit']", root);
        for (const node of candidates) {
            if (isExtensionUi(node) || isInsideUserTurnOrComposer(node)) continue;
            const found = matchNotice(node.textContent);
            if (found && isVisibleDomElement(node)) return found;
        }
        const actions = safeQueryAll("button", root).filter(button => {
            const label = normalize(button.getAttribute("aria-label") || button.textContent);
            return label === "neuen chat starten" || label === "start new chat";
        });
        for (const button of actions) {
            if (isExtensionUi(button) || !isVisibleDomElement(button)) continue;
            let node = button.parentElement;
            for (let depth = 0; node && node !== root && depth < 6; depth++, node = node.parentElement) {
                if (isInsideUserTurnOrComposer(node)) break;
                const found = matchNotice(node.textContent);
                if (found && found.type === "max-length") return found;
            }
        }
        return null;
    }
    function recoveryAssistantSnapshot() {
        const turns = queryMessageTurns().filter(isLikelyAssistantTurn);
        const last = turns[turns.length - 1];
        return last ? userTurnSignature(last, turns.length - 1) + ":" + String(last.textContent || "").slice(-1e3) : "";
    }
    function findNativeStreamError() {
        const alerts = safeQueryAll("[role='alert']", getMessageScope());
        if (!alerts.length) return null;
        const latestUser = queryMessageTurns().filter(isLikelyUserTurn).at(-1);
        if (!latestUser) return null;
        for (const alert of alerts) {
            if (!latestUser.contains(alert) && !(latestUser.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
            if (isExtensionUi(alert) || !isVisibleDomElement(alert) || isInsideUserTurnOrComposer(alert)) continue;
            const text = String(alert.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
            if (text.length > 300 || !/^(fehler im nachrichtenstream|error in message stream|error in the message stream)(?:[.!\s]|erneut versuchen|try again|retry|$)/i.test(text)) continue;
            const retry = safeQueryAll("button", alert).find(button => !button.disabled && button.getAttribute("aria-disabled") !== "true" && isVisibleDomElement(button) && /^(erneut versuchen|try again|retry)$/i.test(String(button.getAttribute("aria-label") || button.textContent || "").trim()));
            return {
                alert: alert,
                retry: retry
            };
        }
        return null;
    }
    function recoverNativeStreamError(error, route = currentRouteKey()) {
        const state = getActiveNextPromptQueueState();
        if (!state.items.length || state.userPaused || state.pausedForHandoff) return !0;
        const composer = findComposer();
        if (!error.retry || !composer || compactQueueText(readComposerText(composer)) || findStopControl(getComposerScope()) || !isDestinationConversationReady()) {
            recoveryStatus("Nachrichtenstream: warte auf sichere Wiederherstellung", "Message stream error · waiting for safe recovery");
            return !0;
        }
        const user = queryMessageTurns().filter(isLikelyUserTurn).at(-1);
        const signature = user && planATurnFingerprint(user);
        if (!signature) return !0;
        const key = "cgptLongChatLoader.streamRetry.v1:" + route;
        try {
            const prior = JSON.parse(localStorage.getItem(key) || "null");
            if (prior?.signature === signature) {
                recoveryStatus("Nachrichtenstream: einmaliger Retry versucht · bitte prüfen", "Message stream error · one Retry attempted · review");
                return !0;
            }
            const checkpoint = JSON.stringify({
                signature: signature,
                clickedAt: Date.now()
            });
            localStorage.setItem(key, checkpoint);
            if (localStorage.getItem(key) !== checkpoint) return !0;
        } catch {
            return !0;
        }
        recoveryStatus("Nachrichtenstream: vorherige Antwort einmal erneut versuchen", "Message stream error · retrying previous answer once");
        try {
            error.retry.click();
        } catch {}
        return !0;
    }
    function processRecoveryEscalation() {
        const queue = getActiveNextPromptQueueState();
        const notice = recoveryNotice(), now=Date.now(), route=currentRouteKey();
        if (queue.pausedForHandoff || legacyRouteProtected(route)) {
            recoveryStatus("Alte Queue-Übergabe geschützt · keine automatische Übertragung", "Legacy queue transfer protected · no automatic transfer");
            return true;
        }
        if (notice?.type==="max-length") {
            if (nextPromptSendFlight) advanceNextPromptSendFlight(queue);
            reconcileQueuedSubmissionPending(queue) || probePendingProviderReceipt(queue);
            recoveryStatus("Chatlimit erreicht · Queue bleibt in diesem Chat", "Chat limit reached · queue stays in this chat");
            return true;
        }
        const recovery=getRecoveryState();
        if (!notice || notice.type !== "connection") {
            recovery && recovery.type === "connection" && setRecoveryState(null);
            return !1;
        }
        if (!queue.items.length) return !1;
        if (!recovery || recovery.type !== "connection" || recovery.oldRoute !== route || recovery.noticeSignature !== notice.signature) {
            setRecoveryState({
                type: "connection",
                noticeSignature: notice.signature,
                oldRoute: route,
                phase: "observing",
                firstSeenAt: now,
                lastAssistant: recoveryAssistantSnapshot(),
                lastProgressAt: now
            });
            return !0;
        }
        if (recovery.phase === "connection-ready" || recovery.phase === "completed") return !1;
        if (recovery.phase === "observing") {
            const snapshot = recoveryAssistantSnapshot();
            if (snapshot !== recovery.lastAssistant) {
                recovery.lastAssistant = snapshot;
                recovery.lastProgressAt = now;
                setRecoveryState(recovery);
            }
            if (now - recovery.lastProgressAt < CONNECTION_RECOVERY_GRACE_MS) {
                recoveryStatus("Verbindung unterbrochen · prüfe Antwortfortschritt", "Connection interrupted · checking progress");
                return !0;
            }
            recovery.phase = "connection-stopping";
            recovery.stoppingAt = now;
            setRecoveryState(recovery);
        }
        if (waitForHourlyStop(queue.items[0].id, showNextPromptQueueStatus)) return !0;
        recovery.phase = "connection-ready";
        recovery.readyAt = now;
        setRecoveryState(recovery);
        return !1;
    }
    function clampLoopCount(value) {
        const n = Number.parseInt(String(value), 10);
        return Number.isFinite(n) ? Math.min(50, Math.max(1, n)) : 1;
    }
    function setPlanAWaitSeconds(value) {
        const seconds = clampPlanAWaitSeconds(value);
        const state = getActiveNextPromptQueueState();
        if (clampPlanAWaitSeconds(state.planAWaitSeconds) === seconds) return;
        state.planAWaitSeconds = seconds;
        state.modeConfigured = !0;
        nextPromptQueueState = state;
        writeNextPromptQueueState(state);
        replyGate.idleSince = 0;
        planAVisualIdleEvidence = null;
        planAAutoSendReady = null;
        renderNextPromptPanel();
        updateQueueCountdowns();
    }
    function saveQueueCounterWhileTyping(state) {
        nextPromptQueueState = state;
        writeNextPromptQueueState(state);
        lastQueuePanelRenderSignature = getQueuePanelSignature(state);
        updateQueueCountdowns();
    }
    function reviewUnconfirmedSend(id, discard = !0, expectedPendingAt = null) {
        const route = currentRouteKey();
        const state = getActiveNextPromptQueueState();
        const item = state.items.find(x => x.id === id);
        if (!item || !item.sendPendingAt && !item.attachmentTransferPending || imageCaptureFlight) return;
        if (inlineReviewBusy(id, Math.max(item.sendPendingAt || 0, 0))) {
            showNextPromptQueueStatus(uiText("Versandbestätigung läuft noch · bitte erst abwarten", "Send confirmation still pending · wait for verification"));
            return;
        }
        if (!backgroundQueueEnabledFor(route) || expectedPendingAt !== null && expectedPendingAt !== Math.max(item.sendPendingAt || 0, 0)) return;
        const review = {
            route: route,
            id: id
        };
        reviewResolutionFlight = review;
        queueUiDirty = !0;
        mountInlineQueue();
        backgroundQueueSync = backgroundQueueSync.catch(() => {}).then(async () => {
            const result = await backgroundRequest({
                type: "cgpt-bg-review-release",
                route: route,
                itemId: id,
                ...discard ? {
                    discard: !0
                } : {
                    retryConfirmed: !0,
                    pendingAt: expectedPendingAt
                }
            });
            if (!result.ok || currentRouteKey() !== route || !result.state) {
                inlineNotice(uiText("Prüfung fehlgeschlagen · Nachricht bleibt geschützt", "Review failed · item remains protected") + " (" + (result.error || "unconfirmed") + ")");
                return;
            }
            backgroundClaim?.itemId === id && (backgroundClaim = null);
            pendingNativeClicks = pendingNativeClicks.filter(row => row.route !== route || row.itemId !== id);
            savePendingNativeClicks();
            if (staleQueueReceipt(route, result.revision) || pendingQueueAdds.some(x => x.route === route)) {
                reconcileStaleQueueReceipt(route);
                hydrateBackgroundQueue();
                return;
            }
            rememberBackgroundQueueState(route, result.state, result.revision);
            backgroundQueueSyncFailed = !1;
            const queues = readNextPromptQueues();
            queues[route] = result.state;
            backgroundQueueApplying = !0;
            try {
                persistNextPromptQueues(queues);
            } finally {
                backgroundQueueApplying = !1;
            }
            nextPromptQueueState = readNextPromptQueueState();
            backgroundHydratedRoute = route;
            lastQueuePanelRenderSignature = null;
            renderNextPromptPanel();
            composerModesAt = 0;
            showNextPromptQueueStatus(discard ? uiText("Eintrag entfernt · Queue pausiert", "Item removed · queue paused") : uiText("Versand zurückgesetzt · Queue fortsetzen", "Send reset · resume queue"));
        }).catch(() => {
            showNextPromptQueueStatus(uiText("Freigabe konnte nicht gespeichert werden · erneuter Versuch möglich", "Review could not be saved · retry available"));
        }).finally(() => {
            reviewResolutionFlight === review && (reviewResolutionFlight = null);
            if (route === currentRouteKey()) {
                queueUiDirty = !0;
                mountInlineQueue();
            }
        });
    }
    function queueRepeatedMessage(prompt, count, preserveExact = !1) {
        if (v19RootRoute(currentRouteKey())) {
            showNextPromptQueueStatus(uiText("Zuerst Chat starten · Entwurf bleibt erhalten", "Start a chat first · draft preserved"));
            return !1;
        }
        if (!isDestinationConversationReady()) {
            showNextPromptQueueStatus(uiText("Chatwechsel läuft · Entwurf bleibt erhalten", "Switching chats · draft preserved"));
            return !1;
        }
        const text = preserveExact ? String(prompt || "") : String(prompt || "").trim();
        if (!text.trim()) return !1;
        const times = Number(count);
        if (!/^\d+$/.test(String(count)) || !Number.isInteger(times) || times < 1 || times > 50) return !1;
        const state = getActiveNextPromptQueueState();
        if (state.pausedForHandoff || legacyRouteProtected()) {
            showNextPromptQueueStatus(uiText("Chatübergabe · Entwurf bleibt erhalten", "Chat handoff · draft preserved"));
            return !1;
        }
        if (state.items.length >= 100) {
            showNextPromptQueueStatus(uiText("Warteschlange voll · Entwurf bleibt erhalten", "Queue full · draft preserved"));
            return !1;
        }
        state.modeConfigured = !0;
        const entry = {
            id: "loop-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
            prompt: text,
            source: "repeat-ui",
            routeKey: currentRouteKey(),
            queuedAt: Date.now(),
            repeatRemaining: times,
            repeatTotal: times
        };
        if (JSON.stringify(normalizeNextPromptQueueState({
            ...state,
            items: [ ...state.items, entry ]
        })).length > 25e4) {
            showNextPromptQueueStatus(uiText("Warteschlange zu groß · Entwurf bleibt erhalten", "Queue size limit · draft preserved"));
            return !1;
        }
        const useBackground = backgroundQueueEnabledFor();
        if (useBackground) {
            const durableEntry = normalizeNextPromptQueueState({
                ...state,
                items: [ entry ]
            }).items[0];
            pendingQueueAdds.push({
                route: state.routeKey,
                item: durableEntry
            });
            if (!savePendingQueueAdds()) {
                pendingQueueAdds.pop();
                showNextPromptQueueStatus(uiText("Queue konnte nicht gesichert werden · Entwurf erhalten", "Could not save queue · draft preserved"));
                return !1;
            }
        }
        state.items.push(entry);
        nextPromptQueueState = state;
        useBackground && (backgroundQueueApplying = !0);
        try {
            writeNextPromptQueueState(state);
        } finally {
            useBackground && (backgroundQueueApplying = !1);
        }
        let persisted = !1;
        try {
            const saved = JSON.parse(sessionStorage.getItem(NEXT_PROMPT_QUEUES_KEY) || "null");
            const items = saved && saved.queues && saved.queues[state.routeKey] && saved.queues[state.routeKey].items;
            persisted = Array.isArray(items) && items.some(item => item.id === entry.id && item.prompt === text);
        } catch {}
        if (!persisted) {
            if (useBackground) {
                pendingQueueAdds = pendingQueueAdds.filter(row => row.item.id !== entry.id);
                savePendingQueueAdds();
            }
            state.items = state.items.filter(item => item.id !== entry.id);
            state.queued = state.items.length > 0;
            nextPromptQueueState = state;
            showNextPromptQueueStatus(uiText("Nicht gespeichert · Text bleibt erhalten", "Not saved · text preserved"));
            return !1;
        }
        renderNextPromptPanel();
        useBackground && (backgroundQueueSync = backgroundQueueSync.then(async () => {
            await flushPendingQueueAdds(state.routeKey);
        }));
        return !0;
    }
    function updateRepeatCount(id, count, whileTyping = !1) {
        const state = getActiveNextPromptQueueState();
        const item = state.items.find(entry => entry.id === id);
        if (!item || !/^\d+$/.test(String(count)) || !Number.isInteger(Number(count)) || Number(count) < 1 || Number(count) > 50) return;
        item.repeatRemaining = Number(count);
        item.repeatTotal = Math.max(clampLoopCount(item.repeatTotal), item.repeatRemaining);
        if (whileTyping) saveQueueCounterWhileTyping(state); else {
            nextPromptQueueState = state;
            writeNextPromptQueueState(state);
            renderNextPromptPanel();
        }
    }
    function completeDeliveredQueueItem(item) {
        const removedKey = removedQueueItemKey(item);
        const queues = readNextPromptQueues();
        for (const [route, state] of Object.entries(queues)) {
            const wasHead = state.items[0] && removedQueueItemKey(state.items[0]) === removedKey;
            state.items = state.items.filter(entry => removedQueueItemKey(entry) !== removedKey);
            wasHead && state.items.length;
            state.queued = state.items.length > 0;
            state.items.length || state.modeConfigured === !0 || delete queues[route];
        }
        try {
            persistNextPromptQueues(queues, removedKey);
            if (!readRemovedQueueItemKeys().has(removedKey)) throw new Error("delivered item not persisted as consumed");
        } catch {
            deliveryReceiptFailed = !0;
            nextPromptQueueState = normalizeNextPromptQueueState({
                routeKey: currentRouteKey(),
                items: [],
                pausedForHandoff: !0,
                reason: "delivery-receipt-failed"
            });
            showNextPromptQueueStatus(uiText("Gesendet · Quittung konnte nicht gespeichert werden; Queue angehalten", "Sent · receipt unavailable; queue paused"));
            return;
        }
        nextPromptQueueState = readNextPromptQueueState();
        renderNextPromptPanel();
        publishCrossTabQueueRemoval(item).catch(() => showNextPromptQueueStatus(uiText("Gesendet · andere Tabs konnten nicht synchronisiert werden", "Sent · other tabs could not be synchronized")));
    }
    function finishOneRepeat(id) {
        const state = getActiveNextPromptQueueState();
        const item = state.items.find(entry => entry.id === id);
        if (!item) return;
        if (clampLoopCount(item.repeatRemaining) > 1) {
            item.repeatRemaining -= 1;
            item.sendPendingAt = 0;
            item.sendPendingRoute = "";
            item.sendBaselineSignatures = [];
            state.reason = "repeat-sent";
            nextPromptQueueState = state;
            writeNextPromptQueueState(state);
            renderNextPromptPanel();
            return;
        }
        completeDeliveredQueueItem(item);
    }
    function updateQueuedPrompt(id, prompt) {
        const state = normalizeNextPromptQueueState(nextPromptQueueState);
        const item = state.items.find(candidate => candidate.id === id);
        if (!item || item.sendPendingAt) return;
        item.prompt = String(prompt || "");
        state.queued = state.items.length > 0;
        nextPromptQueueState = state;
        state.items.length ? writeNextPromptQueueState(state) : clearNextPromptQueue("edited-empty");
        nextPromptPanel && (lastQueuePanelRenderSignature = getQueuePanelSignature(state));
    }
    const CLICK_FIRST_COMMIT_KEY = "cgptLongChatLoader.pendingNativeClicks.v1";
    let clickFirstDirectFlight = null;
    let clickFirstCommitFlight = null;
    let pendingNativeClicks = function readPendingNativeClicks() {
        try {
            const x = JSON.parse(sessionStorage.getItem(CLICK_FIRST_COMMIT_KEY) || "[]");
            return Array.isArray(x) ? x.filter(t => t && typeof t.route === "string" && typeof t.itemId === "string" && typeof t.attemptId === "string").slice(-40) : [];
        } catch {
            return [];
        }
    }();
    function savePendingNativeClicks() {
        try {
            pendingNativeClicks.length ? sessionStorage.setItem(CLICK_FIRST_COMMIT_KEY, JSON.stringify(pendingNativeClicks)) : sessionStorage.removeItem(CLICK_FIRST_COMMIT_KEY);
        } catch {}
    }
    function reconcileNativeClickResponse(route, result, record) {
        if (!result?.ok || !result.state) return !1;
        pendingNativeClicks = pendingNativeClicks.filter(row => row.attemptId !== record.attemptId);
        savePendingNativeClicks();
        if (staleQueueReceipt(route, result.revision)) {
            reconcileStaleQueueReceipt(route);
            return !0;
        }
        rememberBackgroundQueueState(route, result.state, result.revision);
        if (route !== currentRouteKey()) return !0;
        const queues = readNextPromptQueues();
        queues[route] = result.state;
        for (const row of pendingQueueAdds.filter(row => row.route === route)) queues[route].items.some(item => item.id === row.item.id) || queues[route].items.push(row.item);
        backgroundQueueApplying = !0;
        try {
            persistNextPromptQueues(queues);
        } finally {
            backgroundQueueApplying = !1;
        }
        nextPromptQueueState = readNextPromptQueueState();
        backgroundHydratedRoute = route;
        backgroundQueueSyncFailed = !1;
        lastQueuePanelRenderSignature = null;
        renderNextPromptPanel();
        return !0;
    }
    function flushPendingNativeClicks() {
        if (clickFirstCommitFlight || !pendingNativeClicks.length) return;
        const record = pendingNativeClicks[0];
        if (!backgroundQueueEnabledFor(record.route)) return;
        clickFirstCommitFlight = backgroundRequest({
            type: "cgpt-bg-click-first-commit",
            route: record.route,
            itemId: record.itemId,
            attemptId: record.attemptId,
            expectedPrompt: record.prompt,
            fallbackState: record.beforeClick,
            claimToken: record.claimToken
        }).then(result => {
            if (result.ok) reconcileNativeClickResponse(record.route, result, record); else if (result.error === "missing-item" || result.error === "queue-changed") {
                pendingNativeClicks = pendingNativeClicks.filter(row => row.attemptId !== record.attemptId);
                savePendingNativeClicks();
                backgroundHydratedRoute = "";
            } else showNextPromptQueueStatus(uiText("Sendeklick erfolgt · Queue-Zähler wird synchronisiert", "Native Send clicked · synchronizing queue counter"));
        }).catch(() => {}).finally(() => {
            clickFirstCommitFlight = null;
        });
    }
    function clickFirstNativeDispatch(itemId, source, permitAt = 0) {
        if (source !== "manual" || legacyRouteProtected() || recoveryNotice()?.type==="max-length") return !1;
        readPlanAReplyBarrier();
        if (clickFirstDirectFlight || imageCaptureFlight || imageTransferPending(getActiveNextPromptQueueState()) || !settings.nextPromptQueueEnabled || nativeEditAcquiring || peerEditLocked()) return !1;
        const route = currentRouteKey();
        if (backgroundQueueEnabledFor(route) && pendingNativeClicks.some(row => row.route === route)) {
            flushPendingNativeClicks();
            return !1;
        }
        const current = getActiveNextPromptQueueState();
        const item = current.items.find(entry => entry.id === itemId);
        if (!item || imageItem(item) || imageReplay || imagePresent(findComposer()) || current.userPaused || !String(item.prompt || "").trim()) return !1;
        if (item.sendPendingAt) return !1;
        if (!isLikelyChatSurface() || !isDestinationConversationReady()) {
            showNextPromptQueueStatus(uiText("Senden: Zielchat noch nicht bereit", "Send: target conversation not ready"));
            return !1;
        }
        const started = Date.now();
        const attemptId = "click-" + started.toString(36) + "-" + Math.random().toString(36).slice(2, 10);
        const flight = {
            route: route,
            itemId: itemId,
            source: source,
            prompt: String(item.prompt).trim(),
            started: started,
            attemptId: attemptId,
            remaining: item.repeatRemaining,
            stopClicked: !1,
            replyBaseline: readPlanAReplyEvidence(),
            voiceReadyAtStart: !1
        };
        clickFirstDirectFlight = flight;
        const cancelFlight = reason => {
            const owned = queuedComposerOwnership, live = findComposer();
            if (owned?.route === route && owned.itemId === itemId) {
                currentRouteKey() === route && owned.composer === live && nativeDraftRestoreEligible(live) && nativeCaptureRaw(live) === owned.prompt && setExactNativeDraft(live, "");
                queuedComposerOwnership = null;
            }
            !flight.clicked && flight.claiming && backgroundRequest({
                type: "cgpt-bg-release",
                route: route,
                itemId: itemId,
                token: flight.claimToken,
                attemptId: flight.attemptId
            });
            clickFirstDirectFlight === flight && (clickFirstDirectFlight = null);
            backgroundQueueEnabledFor(route) && (backgroundHydratedRoute = "");
            reason && showNextPromptQueueStatus(reason);
        };
        const dispatchNative = (composer, button) => {
            if (!backgroundQueueEnabledFor(route)) {
                const sent = button ? clickSendButton(button) : submitQueuedPromptForm(composer, flight.prompt);
                if (sent) {
                    flight.clicked = !0;
                    onNativeClick();
                } else cancelFlight(uiText("Versand nicht gestartet", "Send not started"));
                return;
            }
            if (flight.claiming) return;
            const baseline = preSendBaselineSignatures(itemId);
            if (!baseline) {
                cancelFlight(uiText("Versand prüfen", "Check send"));
                return;
            }
            flight.claiming = !0;
            (async () => {
                const r = await backgroundRequest({
                    type: "cgpt-bg-claim",
                    route: route,
                    itemId: itemId,
                    expectedPrompt: flight.prompt,
                    expectedRemaining: flight.remaining,
                    baselineSignatures: baseline,
                    directClick: !0,
                    attemptId: flight.attemptId,
                    manual: source === "manual",
                    legacyPermitAt: 0
                });
                r.ok && (flight.claimToken = r.token);
                const live = findComposer(), latest = readNextPromptQueueState(), row = latest.items.find(x => x.id === itemId);
                if (!r.ok || !r.token || clickFirstDirectFlight !== flight || !controllerIsOwner() || imageCaptureFlight || imagePresent(live) || imageTransferPending(latest) || currentRouteKey() !== route || !settings.nextPromptQueueEnabled || latest.userPaused || latest.pausedForHandoff || peerEditLocked() || nativeEditAcquiring || !isDestinationConversationReady() || !row || row.prompt !== flight.prompt || row.repeatRemaining !== flight.remaining || Date.now() - started > 1e4 || live !== composer || compactQueueText(readComposerText(live)) !== compactQueueText(flight.prompt)) {
                    cancelFlight(uiText("Versand nicht gestartet · Queue prüfen", "Send not started · review queue"));
                    return;
                }
                const actual = findSendButton(live);
                const sent = actual ? clickSendButton(actual) : !button && submitQueuedPromptForm(live, flight.prompt);
                if (sent) {
                    flight.clicked = !0;
                    onNativeClick();
                } else cancelFlight(uiText("Versand nicht gestartet", "Send not started"));
            })().catch(() => {
                flight.clicked ? showNextPromptQueueStatus(uiText("Sendeklick erfolgt · Versandstatus prüfen", "Native Send clicked · check send status")) : cancelFlight(uiText("Versandstatus prüfen", "Check send status"));
            });
        };
        const tryNative = () => {
            if (clickFirstDirectFlight !== flight || !controllerIsOwner()) return;
            if (route !== currentRouteKey()) {
                clickFirstDirectFlight = null;
                return;
            }
            const latest = getActiveNextPromptQueueState();
            if (!settings.nextPromptQueueEnabled || latest.userPaused || peerEditLocked()) {
                const owned = queuedComposerOwnership, live = findComposer();
                if (owned?.route === route && owned.itemId === itemId) {
                    owned.composer === live && nativeDraftRestoreEligible(live) && nativeCaptureRaw(live) === owned.prompt && setExactNativeDraft(live, "");
                    queuedComposerOwnership = null;
                }
                clickFirstDirectFlight = null;
                showNextPromptQueueStatus(uiText("Versand vor Klick abgebrochen · Queue erhalten", "Send cancelled before native click · queue preserved"));
                return;
            }
            if (latest.pausedForHandoff || legacyRouteProtected()) {
                clickFirstDirectFlight = null;
                return;
            }
            if (recoveryNotice()?.type === "max-length" || source !== "manual" && findNativeStreamError()) {
                clickFirstDirectFlight = null;
                return;
            }
            const previous = latest.items.find(x => x.id === itemId);
            if (!previous || previous.prompt !== flight.prompt) {
                clickFirstDirectFlight = null;
                return;
            }
            const fail = reason => {
                showNextPromptQueueStatus(reason);
                clickFirstDirectFlight = null;
            };
            const retry = reason => {
                showNextPromptQueueStatus(reason);
                if (Date.now() - started > 1e4) {
                    const owned = queuedComposerOwnership, live = findComposer();
                    owned?.itemId === itemId && owned.route === route && live === owned.composer && compactQueueText(readComposerText(live)) === compactQueueText(owned.prompt) && writeComposerText(live, "");
                    owned?.itemId === itemId && (queuedComposerOwnership = null);
                    clickFirstDirectFlight = null;
                    return;
                }
                window.setTimeout(tryNative, 180);
            };
            const composer = findComposer();
            if (!composer) {
                retry(queueComposerMissingStatus());
                return;
            }
            if (imageCaptureFlight || imageReplay || imagePresent(composer) || imageTransferPending(latest)) {
                cancelFlight("Native attachment draft preserved");
                return;
            }
            const existing = readComposerText(composer);
            if (existing && compactQueueText(existing) !== compactQueueText(flight.prompt)) {
                fail(uiText("Senden: eigener ChatGPT-Entwurf im Eingabefeld · nicht überschrieben", "Send: a personal draft is present · left untouched"));
                return;
            }
            if (!existing) {
                writeComposerText(composer, flight.prompt);
                if (compactQueueText(readComposerText(composer)) !== compactQueueText(flight.prompt)) {
                    if (flight.prompt.includes(APP_MENTION_PREFIX)) {
                        cancelFlight(uiText("Skill-Tag nicht wiederhergestellt · Queue erhalten", "Skill tag not restored · queue preserved"));
                        return;
                    }
                    retry(uiText("Senden: ProseMirror-Eingabe wird vorbereitet", "Send: waiting for ProseMirror input"));
                    return;
                }
                queuedComposerOwnership = {
                    route: route,
                    itemId: itemId,
                    composer: composer,
                    prompt: flight.prompt
                };
            }
            const nativeProbe = createReplyProbe(composer);
            const stop = source === "manual" ? nativeQueueBusy(nativeProbe) ? nativeProbe.stop(nativeProbe.composerScope) || nativeProbe.hourly() : null : findHourlyStopButton();
            if (stop && !flight.stopClicked && isRenderedInteractive(stop)) {
                flight.stopClicked = !0;
                try {
                    stop.click();
                } catch {}
                retry(uiText("Senden: laufende Antwort angehalten · Send-Button abwarten", "Send: interrupted active reply · waiting for Send"));
                return;
            }
            let button = findSendButton(composer);
            if (!button) {
                if (Date.now() - started > 750 && canSubmitQueuedPromptForm(composer, flight.prompt) && stableMissingSendControl(itemId, composer)) {
                    queueDiagnostic("attempt", "manual_form_fallback", composer, null);
                    dispatchNative(composer, null);
                    return;
                }
                retry(uiText("Senden: nativen Send-Button abwarten", "Send: waiting for native Send control"));
                return;
            }
            queueDiagnostic("attempt", "manual_native_click", composer, button);
            dispatchNative(composer, button);
        };
        const onNativeClick = () => {
            if (clickFirstDirectFlight !== flight) return;
            queueDiagnostic("clicked", "native_unverified", findComposer(), findSendButton());
            clickFirstDirectFlight = null;
            pendingNativeClicks.push({
                route: route,
                itemId: itemId,
                prompt: flight.prompt,
                attemptId: attemptId,
                beforeClick: getActiveNextPromptQueueState(),
                claimToken: flight.claimToken,
                clickedAt: Date.now()
            });
            savePendingNativeClicks();
            recordQueuedSendAttempt();
            armPlanAReplyBarrier(flight.replyBaseline);
            nextPromptSendFlight = null;
            if (queuedComposerOwnership?.itemId === itemId) {
                const owned = queuedComposerOwnership;
                owned.composer === findComposer() && compactQueueText(readComposerText(owned.composer)) === compactQueueText(flight.prompt) && writeComposerText(owned.composer, "");
                queuedComposerOwnership = null;
            }
            finishOneRepeat(itemId);
            showNextPromptToast(uiText("Nativer Sendeklick ausgelöst · Empfang nicht verifiziert", "Native Send clicked · provider acceptance unverified"));
            flushPendingNativeClicks();
        };
        tryNative();
        return !0;
    }
    function manualQueueDraftMatches(item, editor) {
        return Boolean(item && editor && !imageItem(item) && nativeDraftRestoreEligible(editor) && compactQueueText(nativeCaptureRaw(editor)) === compactQueueText(item.prompt));
    }
    function sendQueuedPromptNow(id) {
        if (legacyRouteProtected() || recoveryNotice()?.type === "max-length") return false;
        const state = getActiveNextPromptQueueState();
        const index = state.items.findIndex(item => item.id === id);
        if (index < 0) return;
        const route = currentRouteKey();
        if (imageItem(state.items[index])) {
            if (state.userPaused || state.items.some(inlineBlocked) || imageReplay || imagePresent(findComposer())) return;
            index > 0 && state.items.unshift(state.items.splice(index, 1)[0]);
            state.items[0].manualSendRequestedAt = Date.now();
            writeNextPromptQueueState(state);
            renderNextPromptPanel();
            processNextPromptQueue("image-manual");
            return;
        }
        if (CLICK_FIRST_QUEUE_MODE) {
            clickFirstNativeDispatch(String(id), "manual");
            return;
        }
        if (backgroundQueueEnabledFor(route)) {
            if (pendingSendNow.some(row => row.route === route)) {
                showNextPromptQueueStatus(uiText("Jetzt senden bereits angefordert", "Send now already requested"));
                processPendingSendNow();
                return;
            }
            if (!CLICK_FIRST_QUEUE_MODE && (state.items[index].sendPendingAt || state.items.some(item => item.sendPendingAt || 0))) {
                showNextPromptQueueStatus(uiText("Unbestätigten Versand zuerst prüfen", "Review unconfirmed send first"));
                return;
            }
            const request = {
                route: route,
                itemId: String(id),
                requestId: "send-now-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9)
            };
            pendingSendNow.push(request);
            if (!savePendingSendNow()) {
                pendingSendNow = pendingSendNow.filter(row => row.requestId !== request.requestId);
                showNextPromptQueueStatus(uiText("Jetzt senden: Auftrag nicht speicherbar", "Send now: unable to save request"));
                return;
            }
            showNextPromptQueueStatus(uiText("Jetzt senden · Versand wird vorbereitet", "Send now · preparing send"));
            processPendingSendNow();
            return;
        }
        if (!CLICK_FIRST_QUEUE_MODE && (state.items[index].sendPendingAt || index > 0 && state.items.slice(0, index).some(item => item.sendPendingAt || 0))) {
            showNextPromptQueueStatus(uiText("Zuerst vorherigen Versand prüfen", "Review the previous send first"));
            return;
        }
        index > 0 && state.items.unshift(state.items.splice(index, 1)[0]);
        state.updatedAt = Date.now();
        state.reason = "manual-send";
        state.items[0].manualSendRequestedAt = Date.now();
        nextPromptQueueState = state;
        writeNextPromptQueueState(state);
        renderNextPromptPanel();
        processNextPromptQueue("manual-send");
    }
    function removeQueuedPrompt(id, ownerRoute) {
        const route = normalizeRouteKey(ownerRoute || currentRouteKey());
        const queues = readNextPromptQueues();
        const owner = queues[route];
        const target = owner && owner.items.find(item => item.id === String(id));
        if (!target) {
            nextPromptQueueState = readNextPromptQueueState();
            renderNextPromptPanel();
            return !1;
        }
        const removedKey = removedQueueItemKey(target);
        for (const [key, state] of Object.entries(queues)) {
            const wasHead = state.items[0] && removedQueueItemKey(state.items[0]) === removedKey;
            state.items = state.items.filter(item => removedQueueItemKey(item) !== removedKey);
            wasHead && state.items.length;
            state.queued = state.items.length > 0;
            state.items.length || state.modeConfigured === !0 || delete queues[key];
        }
        try {
            persistNextPromptQueues(queues, removedKey);
            if (!readRemovedQueueItemKeys().has(removedKey)) throw new Error("queue deletion was not persisted");
        } catch {
            showNextPromptQueueStatus(uiText("Entfernen fehlgeschlagen · Eintrag bleibt erhalten", "Remove failed · message preserved"));
            return !1;
        }
        const pending = readHourlyStopState();
        pending && pending.itemId === String(id) && route === currentRouteKey() && writeHourlyStopState(null);
        if (route === currentRouteKey()) {
            nextPromptSendFlight && nextPromptSendFlight.itemId === id && (nextPromptSendFlight = null);
            nextPromptInputReady && nextPromptInputReady.itemId === id && (nextPromptInputReady = null);
        }
        nextPromptQueueState = readNextPromptQueueState();
        lastNextPromptQueueStatus = "";
        renderNextPromptPanel();
        publishCrossTabQueueRemoval(target).catch(error => showNextPromptQueueStatus(uiText("Lokal entfernt · andere Tabs konnten nicht synchronisiert werden", "Removed locally · other tabs could not be synchronized")));
        return !0;
    }
    function hideNextPromptPanelIfEmpty() {
        nextPromptPanel && nextPromptPanel.parentElement && nextPromptPanel.remove();
        nextPromptToggleButton && nextPromptToggleButton.parentElement && nextPromptToggleButton.remove();
        nextPromptPanel = null;
        nextPromptToggleButton = null;
        lastQueuePanelRenderSignature = null;
    }
    function normalizeShortcut(value, fallback = DEFAULT_SETTINGS.nextPromptQueueShortcut) {
        const parsed = parseShortcut(value);
        if (!parsed || parsed.key === "enter") return fallback;
        const parts = [];
        parsed.ctrl && parts.push("Ctrl");
        parsed.alt && parts.push("Alt");
        parsed.shift && parts.push("Shift");
        parsed.meta && parts.push("Meta");
        parts.push(formatShortcutKey(parsed.key));
        return parts.join("+");
    }
    function parseShortcut(value) {
        const parts = String(value || "").split("+").map(part => part.trim()).filter(Boolean);
        if (!parts.length) return null;
        const parsed = {
            ctrl: !1,
            alt: !1,
            shift: !1,
            meta: !1,
            key: ""
        };
        for (const part of parts) {
            const token = part.toLowerCase();
            if (token === "ctrl" || token === "control") parsed.ctrl = !0; else if (token === "alt" || token === "option") parsed.alt = !0; else if (token === "shift") parsed.shift = !0; else if (token === "meta" || token === "cmd" || token === "command") parsed.meta = !0; else {
                if (parsed.key) return null;
                parsed.key = normalizeKeyName(part);
            }
        }
        if (!parsed.key) return null;
        return parsed;
    }
    function normalizeKeyName(key) {
        const value = String(key || "").trim();
        if (!value) return "";
        const lower = value.toLowerCase();
        if (lower === "escape" || lower === "esc") return "escape";
        if (lower === "return") return "enter";
        if (lower === " ") return "space";
        if (lower.length === 1) return lower;
        return lower;
    }
    function formatShortcutKey(key) {
        if (key === "escape") return "Escape";
        if (key === "enter") return "Enter";
        if (key === "space") return "Space";
        if (key === "tab") return "Tab";
        return key.length === 1 ? key.toUpperCase() : key;
    }
    function consumeApiTrimSignal() {
        const root = document.documentElement;
        if (!root) return;
        const stats = readApiStatsFromRoot();
        if (statsApplyToThisPage(stats)) if (stats && stats.trimmed) rememberTrimState(stats); else if (stats && stats.trimmed === !1) {
            clearTrimMarkerForCurrentRoute();
            lastApiStats = stats;
        }
        if (root.hasAttribute("data-cgpt-lb-api-trimmed")) {
            rememberTrimState(stats && stats.trimmed ? stats : {
                trimmed: !0,
                timestamp: Date.now(),
                pageUrl: location.href
            });
            root.removeAttribute("data-cgpt-lb-api-trimmed");
        } else !apiTrimmedCurrentConversation && settings.apiTrimEnabled && hydrateTrimStateFromStorage();
    }
    function readApiStatsFromRoot() {
        const root = document.documentElement;
        if (!root) return null;
        return parseStats(root.getAttribute("data-cgpt-lb-api-stats"));
    }
    function readApiStats() {
        const fromRoot = readApiStatsFromRoot();
        if (statsApplyToThisPage(fromRoot)) if (fromRoot && fromRoot.trimmed) rememberTrimState(fromRoot); else if (fromRoot && fromRoot.trimmed === !1) {
            clearTrimMarkerForCurrentRoute();
            lastApiStats = fromRoot;
        }
        if (lastApiStats && statsApplyToThisPage(lastApiStats) && !isStaleTimestamp(lastApiStats.timestamp, 18e4)) return {
            ...lastApiStats
        };
        const marker = getTrimMarkerForCurrentRoute();
        return marker && marker.stats ? {
            ...marker.stats,
            markerOnly: !0,
            timestamp: marker.timestamp
        } : null;
    }
    function parseStats(raw) {
        if (!raw || typeof raw !== "string") return null;
        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === "object" ? parsed : null;
        } catch {
            return null;
        }
    }
    function statsApplyToThisPage(stats) {
        if (!stats) return !0;
        if (!stats.pageUrl) return !0;
        return normalizeRouteKey(stats.pageUrl) === currentRouteKey();
    }
    function currentRouteKey() {
        return normalizeRouteKey(location.href);
    }
    function normalizeRouteKey(url) {
        try {
            const parsed = new URL(url, location.href);
            return `${parsed.origin}${parsed.pathname}`;
        } catch {
            return String(url || "").split(/[?#]/)[0];
        }
    }
    function rememberTrimState(stats) {
        if (!settings.apiTrimEnabled) return;
        const routeKey = currentRouteKey();
        const compact = compactTrimStats(stats);
        compact.pageUrl = location.href;
        compact.timestamp = Date.now();
        lastApiStats = {
            ...compact
        };
        apiTrimmedCurrentConversation = !0;
        trimmedRouteKey = routeKey;
        putTrimMarker(routeKey, {
            routeKey: routeKey,
            pageUrl: location.href,
            timestamp: compact.timestamp,
            stats: compact
        });
        debug("trim marker remembered", routeKey);
    }
    function compactTrimStats(stats) {
        const source = stats && typeof stats === "object" ? stats : {};
        return {
            trimmed: Boolean(source.trimmed),
            totalRenderableMessages: numberOrNull(source.totalRenderableMessages),
            keptRenderableMessages: numberOrNull(source.keptRenderableMessages),
            totalVisibleMessages: numberOrNull(source.totalVisibleMessages),
            keptVisibleMessages: numberOrNull(source.keptVisibleMessages),
            totalMappingNodes: numberOrNull(source.totalMappingNodes),
            keptMappingNodes: numberOrNull(source.keptMappingNodes),
            originalChars: numberOrNull(source.originalChars || source.originalBytes),
            trimmedChars: numberOrNull(source.trimmedChars || source.trimmedBytes),
            originalBytes: numberOrNull(source.originalBytes || source.originalChars),
            trimmedBytes: numberOrNull(source.trimmedBytes || source.trimmedChars),
            keepRenderableMessages: numberOrNull(source.keepRenderableMessages || source.keepVisibleMessages),
            keepVisibleMessages: numberOrNull(source.keepVisibleMessages || source.keepRenderableMessages),
            cacheHit: Boolean(source.cacheHit),
            cacheEligible: source.cacheEligible !== !1 && Boolean(source.cacheEligible),
            cacheStored: Boolean(source.cacheStored),
            cacheMaxKb: numberOrNull(source.cacheMaxKb),
            markerOnly: Boolean(source.markerOnly)
        };
    }
    function hydrateTrimStateFromStorage() {
        if (!settings.apiTrimEnabled) return !1;
        const marker = getTrimMarkerForCurrentRoute();
        if (!marker) return !1;
        apiTrimmedCurrentConversation = !0;
        trimmedRouteKey = marker.routeKey || currentRouteKey();
        !lastApiStats && marker.stats && (lastApiStats = {
            ...marker.stats,
            markerOnly: !0,
            timestamp: marker.timestamp
        });
        return !0;
    }
    function getTrimMarkerForCurrentRoute() {
        const routeKey = currentRouteKey();
        const markers = readTrimMarkers();
        const marker = markers[routeKey];
        if (!marker || isStaleTimestamp(marker.timestamp, 216e5)) {
            if (marker) {
                delete markers[routeKey];
                writeTrimMarkers(markers);
            }
            if (trimmedRouteKey === routeKey) {
                apiTrimmedCurrentConversation = !1;
                trimmedRouteKey = null;
            }
            return null;
        }
        return marker;
    }
    function putTrimMarker(routeKey, marker) {
        const markers = readTrimMarkers();
        markers[routeKey] = marker;
        const entries = Object.entries(markers).filter(([, value]) => value && !isStaleTimestamp(value.timestamp, 216e5)).sort((a, b) => Number(b[1].timestamp || 0) - Number(a[1].timestamp || 0)).slice(0, 20);
        writeTrimMarkers(Object.fromEntries(entries));
    }
    function clearTrimMarkerForCurrentRoute() {
        const routeKey = currentRouteKey();
        const markers = readTrimMarkers();
        if (markers[routeKey]) {
            delete markers[routeKey];
            writeTrimMarkers(markers);
        }
        if (!trimmedRouteKey || trimmedRouteKey === routeKey) {
            apiTrimmedCurrentConversation = !1;
            trimmedRouteKey = null;
            lastApiStats = null;
        }
    }
    function readTrimMarkers() {
        try {
            const raw = sessionStorage.getItem("cgptLongChatLoader.trimMarkers.v1");
            const parsed = raw ? JSON.parse(raw) : {};
            return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
        } catch {
            return {};
        }
    }
    function writeTrimMarkers(markers) {
        try {
            sessionStorage.setItem("cgptLongChatLoader.trimMarkers.v1", JSON.stringify(markers || {}));
        } catch {}
    }
    function foregroundChatSurface() {
        const mains = safeQueryAll("main, [role='main']", document);
        if (mains.length < 2 || typeof document.elementsFromPoint !== "function") return null;
        const editors = safeQueryAll('[data-composer-markdown][contenteditable="true"], .ProseMirror[contenteditable="true"], #prompt-textarea', document).filter(el => !isExtensionUi(el) && !isFallbackComposer(el) && !el.disabled && el.getAttribute("aria-disabled") !== "true" && isRenderedInteractive(el));
        const surfaces = new Set;
        for (const editor of editors) {
            const main = editor.closest("main, [role='main']");
            if (!main) continue;
            const r = editor.getBoundingClientRect();
            const w = window.innerWidth || document.documentElement.clientWidth;
            const h = window.innerHeight || document.documentElement.clientHeight;
            if (!w || !h) continue;
            const left = Math.max(0, r.left), right = Math.min(w, r.right);
            const top = Math.max(0, r.top), bottom = Math.min(h, r.bottom);
            if (right <= left || bottom <= top) continue;
            const y = (top + bottom) / 2;
            for (const x of [ (left + right) / 2, left + .2 * (right - left), left + .8 * (right - left) ]) {
                const stack = document.elementsFromPoint(x, y);
                const first = stack.find(node => !isExtensionUi(node));
                if (first && (editor === first || editor.contains(first))) {
                    surfaces.add(main);
                    break;
                }
            }
        }
        return surfaces.size === 1 ? [ ...surfaces ][0] : null;
    }
    function getMessageScope() {
        return foregroundChatSurface() || document.querySelector("main") || document.querySelector("[data-scroll-root]") || document.querySelector('[role="main"]') || document.body || document.documentElement;
    }
    function queryMessageTurns() {
        const previous = multiTurnScanCache;
        multiTurnScanCache = new WeakMap;
        try {
            return queryMessageTurnsUncached();
        } finally {
            multiTurnScanCache = previous;
        }
    }
    function queryMessageTurnsUncached() {
        const scope = getMessageScope();
        const strategies = [ () => safeQueryAll('[data-testid^="conversation-turn-"], [data-testid*="conversation-turn"], [class*="group/conversation-turn"], [data-turn-id], [data-chatgpt-search-unit-key]', scope).map(el => normalizeTurnElement(el, scope)), () => safeQueryAll(ROLE_SELECTOR, scope).map(el => resolveTurnFromRoleNode(el, scope)), () => safeQueryAll("[data-message-id]", scope).map(el => resolveTurnFromMessageIdNode(el, scope)), () => safeQueryAll("article, [role='article']", scope).map(el => normalizeTurnElement(el, scope)), () => safeQueryAll(".markdown, .prose", scope).map(el => normalizeTurnElement(el, scope)) ];
        let best = [];
        for (const build of strategies) {
            const turns = finalizeTurnCandidates(build(), scope);
            turns.length > best.length && (best = turns);
            if (turns.length >= 2) return turns;
        }
        return best;
    }
    function normalizeTurnElement(el, scope) {
        if (!(el instanceof HTMLElement)) return null;
        if (isExtensionUi(el)) return null;
        const exactSelector = '[data-testid^="conversation-turn-"], [data-testid*="conversation-turn"], [class*="group/conversation-turn"], [data-turn-id], [data-chatgpt-search-unit-key]';
        if (el.matches(exactSelector) && containsWithinScope(scope, el) && !isMultiTurnWrapper(el)) return el;
        if (el.matches(ROLE_SELECTOR)) return resolveTurnFromRoleNode(el, scope);
        if (el.matches("[data-message-id]")) return resolveTurnFromMessageIdNode(el, scope);
        const direct = el.closest(exactSelector);
        if (direct instanceof HTMLElement && containsWithinScope(scope, direct) && !isMultiTurnWrapper(direct)) return direct;
        const article = el.closest("article, [role='article']");
        if (article instanceof HTMLElement && containsWithinScope(scope, article) && !isMultiTurnWrapper(article)) return article;
        return climbToStandaloneMessageContainer(el, scope);
    }
    function resolveTurnFromRoleNode(roleNode, scope) {
        if (!(roleNode instanceof HTMLElement)) return null;
        const direct = roleNode.closest('[data-testid^="conversation-turn-"], [data-testid*="conversation-turn"], [class*="group/conversation-turn"], [data-turn-id], [data-chatgpt-search-unit-key]');
        if (direct instanceof HTMLElement && containsWithinScope(scope, direct) && !isMultiTurnWrapper(direct)) return direct;
        const article = roleNode.closest("article, [role='article']");
        if (article instanceof HTMLElement && containsWithinScope(scope, article) && !isMultiTurnWrapper(article)) return article;
        return climbToStandaloneMessageContainer(roleNode, scope);
    }
    function resolveTurnFromMessageIdNode(messageNode, scope) {
        if (!(messageNode instanceof HTMLElement)) return null;
        const roleWithin = messageNode.matches(ROLE_SELECTOR) || Boolean(messageNode.querySelector && messageNode.querySelector(ROLE_SELECTOR));
        if (roleWithin && !isMultiTurnWrapper(messageNode) && isLikelyMessageTurn(messageNode, scope)) return messageNode;
        return normalizeTurnElement(messageNode.parentElement || messageNode, scope);
    }
    function climbToStandaloneMessageContainer(el, scope) {
        let node = el instanceof HTMLElement ? el : null;
        let best = null;
        let depth = 0;
        while (node && node !== scope && node !== document.body && node !== document.documentElement && depth < 12) {
            if (!(node instanceof HTMLElement)) break;
            if (isExtensionUi(node) || isForbiddenMessageAncestor(node)) break;
            const roleCount = countMatchesIncludingSelf(node, ROLE_SELECTOR, 3);
            const turnMarkerCount = countMatchesIncludingSelf(node, '[data-testid^="conversation-turn-"], [data-testid*="conversation-turn"], [class*="group/conversation-turn"], [data-turn-id], [data-chatgpt-search-unit-key]', 3);
            const textLength = (node.textContent || "").trim().length;
            const hasTurnClass = String(node.getAttribute("class") || "").includes("group/conversation-turn");
            const hasMessageSignal = roleCount === 1 || turnMarkerCount === 1 || hasTurnClass || node.hasAttribute("data-message-id") || Boolean(node.querySelector && node.querySelector(".markdown, .prose"));
            if (roleCount > 1 || turnMarkerCount > 1) break;
            hasMessageSignal && textLength > 0 && (best = node);
            const parent = node.parentElement;
            if (!parent || parent === scope || parent === document.body || parent === document.documentElement) break;
            const parentRoleCount = countMatchesIncludingSelf(parent, ROLE_SELECTOR, 3);
            const parentTurnMarkerCount = countMatchesIncludingSelf(parent, '[data-testid^="conversation-turn-"], [data-testid*="conversation-turn"], [class*="group/conversation-turn"], [data-turn-id], [data-chatgpt-search-unit-key]', 3);
            if (parentRoleCount > 1 || parentTurnMarkerCount > 1) break;
            node = parent;
            depth += 1;
        }
        return best;
    }
    function finalizeTurnCandidates(candidates, scope) {
        const filtered = uniqueElements(candidates).filter(el => el instanceof HTMLElement).filter(el => isAttached(el) && !isExtensionUi(el)).filter(el => !isMultiTurnWrapper(el)).filter(el => isLikelyMessageTurn(el, scope));
        const ordered = sortDocumentOrder(filtered);
        const candidateSet = new Set(ordered);
        return ordered.filter(el => {
            for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) if (candidateSet.has(ancestor)) return !1;
            return !0;
        });
    }
    var multiTurnScanCache;
    function isMultiTurnWrapper(el) {
        if (!(el instanceof HTMLElement)) return !1;
        if (multiTurnScanCache?.has(el)) return multiTurnScanCache.get(el);
        const result = isMultiTurnWrapperUncached(el);
        multiTurnScanCache?.set(el, result);
        return result;
    }
    function isMultiTurnWrapperUncached(el) {
        if (!(el instanceof HTMLElement)) return !1;
        if (isForbiddenMessageAncestor(el)) return !0;
        const turnMarkerCount = countMatchesIncludingSelf(el, '[data-testid^="conversation-turn-"], [data-testid*="conversation-turn"], [class*="group/conversation-turn"], [data-turn-id], [data-chatgpt-search-unit-key]', 3);
        if (turnMarkerCount > 1) return !0;
        const roleCount = countMatchesIncludingSelf(el, ROLE_SELECTOR, 3);
        if (roleCount > 1) {
            if (turnMarkerCount === 1) return !1;
            return !0;
        }
        return !1;
    }
    function countMatchesIncludingSelf(el, selector, limit) {
        if (!(el instanceof HTMLElement)) return 0;
        const max = Math.max(1, Number(limit) || 3);
        let count = 0;
        try {
            el.matches(selector) && !isExtensionUi(el) && (count += 1);
            if (count >= max) return count;
            if (el.querySelectorAll) for (const child of el.querySelectorAll(selector)) {
                child instanceof HTMLElement && !isExtensionUi(child) && (count += 1);
                if (count >= max) return count;
            }
        } catch {
            return count;
        }
        return count;
    }
    function isForbiddenMessageAncestor(el) {
        if (!(el instanceof HTMLElement)) return !0;
        if (el.matches("html, body, main, nav, aside, header, footer, form, textarea")) return !0;
        if (el.closest("nav, aside, header, footer, [data-testid='conversation-sidebar'], [data-testid*='sidebar']")) return !0;
        if (el.matches("[data-scroll-root], [role='main']")) return !0;
        return !1;
    }
    function containsWithinScope(scope, el) {
        const root = scope && typeof scope.contains === "function" ? scope : document;
        return Boolean(root === el || root.contains(el));
    }
    function isLikelyMessageTurn(el, scope) {
        if (!(el instanceof HTMLElement)) return !1;
        if (!containsWithinScope(scope, el)) return !1;
        if (el.closest("nav, aside, header, footer, [data-testid='conversation-sidebar']")) return !1;
        if (el.matches("nav, aside, header, footer")) return !1;
        if (el.id === "cgpt-lb-load-more-v152" || el.id === "cgpt-lb-load-more" || el.id === "cgpt-lb-status" || el.id === NEXT_PROMPT_TOAST_ID || el.id === NEXT_PROMPT_PANEL_ID || el.id === "cgpt-lb-next-prompt-toggle-v152") return !1;
        const testId = String(el.getAttribute("data-testid") || "");
        if (testId.includes("conversation-turn")) return !0;
        if (el.hasAttribute("data-turn-id") || el.hasAttribute("data-chatgpt-search-unit-key")) return !0;
        if (el.hasAttribute("data-message-id")) return !0;
        if (el.querySelector && el.querySelector(ROLE_SELECTOR)) return !0;
        if (el.querySelector && el.querySelector("[data-message-id]")) return !0;
        const textLength = (el.textContent || "").trim().length;
        return textLength > 0 && Boolean(el.querySelector && el.querySelector(".markdown, .prose"));
    }
    function safeQueryAll(selector, scope) {
        try {
            const root = scope && typeof scope.querySelectorAll === "function" ? scope : document;
            return Array.from(root.querySelectorAll(selector)).filter(el => el instanceof HTMLElement);
        } catch {
            return [];
        }
    }
    function uniqueElements(elements) {
        return Array.from(new Set(elements.filter(el => el instanceof HTMLElement)));
    }
    function sortDocumentOrder(elements) {
        const ordered = elements.slice();
        ordered.sort((a, b) => {
            if (a === b) return 0;
            const pos = a.compareDocumentPosition(b);
            return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
        });
        return ordered;
    }
    function isAttached(el) {
        return Boolean(document.documentElement && document.documentElement.contains(el));
    }
    function isVisibleDomElement(el) {
        if (!(el instanceof HTMLElement) || !isAttached(el)) return !1;
        let node = el;
        while (node instanceof HTMLElement) {
            if (node.hidden || node.hasAttribute("hidden") || node.hasAttribute("inert") || node.getAttribute("aria-hidden") === "true") return !1;
            const inlineStyle = node.style || {};
            if (String(inlineStyle.display || "").toLowerCase() === "none" || String(inlineStyle.visibility || "").toLowerCase() === "hidden") return !1;
            const getStyle = typeof window !== "undefined" && typeof window.getComputedStyle === "function" ? window.getComputedStyle.bind(window) : typeof getComputedStyle === "function" ? getComputedStyle : null;
            if (getStyle) try {
                const style = getStyle(node);
                if (style && (String(style.display || "").toLowerCase() === "none" || String(style.visibility || "").toLowerCase() === "hidden")) return !1;
            } catch {}
            node = node.parentElement;
        }
        return !0;
    }
    function isRenderedInteractive(el) {
        if (!isVisibleDomElement(el)) return !1;
        if (typeof el.getClientRects === "function") try {
            if (!el.getClientRects().length) return !1;
        } catch {}
        if (typeof el.getBoundingClientRect === "function") try {
            const rect = el.getBoundingClientRect();
            if (rect && Number(rect.width) === 0 && Number(rect.height) === 0) return !1;
        } catch {}
        return !0;
    }
    function isExtensionUi(el) {
        return Boolean(el && el.closest && el.closest(`#cgpt-lb-load-more-v152, #cgpt-lb-load-more, #cgpt-lb-status, #${NEXT_PROMPT_TOAST_ID}, #${NEXT_PROMPT_PANEL_ID}, #cgpt-lb-next-prompt-toggle-v152, #tr-native-split, #tr-native-capture, [data-cgpt-lb-ui="true"]`));
    }
    function detectActiveReply(turns) {
        Date.now();
        const detected = detectActiveReplyNow(turns);
        if (detected.active) {
            markActiveReply(detected.reason, 48e4, detected.protectedCount);
            return {
                ...liveReplyState
            };
        }
        if (isActiveReplyProtected()) {
            if (liveReplyState.lastSeenAt && Date.now() - liveReplyState.lastSeenAt > 18e4 && !findStopControl(getMessageScope())) {
                clearActiveReplyProtection("silent-expired");
                return {
                    ...liveReplyState
                };
            }
            return {
                ...liveReplyState,
                active: !0
            };
        }
        liveReplyState.active && clearActiveReplyProtection("idle");
        return {
            ...liveReplyState
        };
    }
    function detectActiveReplyNow(turns, scope = getMessageScope(), stopControl = findStopControl(scope)) {
        if (stopControl) return {
            active: !0,
            reason: "stop-control",
            protectedCount: 6
        };
        const latest = Array.isArray(turns) && turns.length ? turns[turns.length - 1] : null;
        const busy = scope && safeQueryAll('[aria-busy="true"], [data-streaming="true"], [data-state*="stream"], [data-state*="generat"]', scope).find(el => isVisibleDomElement(el) && !isExtensionUi(el) && isCurrentReplyIndicator(el, latest));
        if (busy) return {
            active: !0,
            reason: "busy-or-streaming-marker",
            protectedCount: 6
        };
        if (latest && isLikelyAssistantTurn(latest) && hasStreamingMarker(latest)) return {
            active: !0,
            reason: "latest-assistant-streaming",
            protectedCount: 8
        };
        const thinkingNotice = findThinkingOrReasoningElement(turns, scope);
        if (thinkingNotice) return {
            active: !0,
            reason: "thinking-or-reasoning-visible",
            protectedCount: 12
        };
        const safetyNotice = findUnusualActivityNotice(turns, scope);
        if (safetyNotice) {
            setSafetyLock("unusual-activity-notice", SAFETY_LOCK_MS);
            return {
                active: !0,
                reason: "unusual-activity-notice",
                protectedCount: 12
            };
        }
        const recoveryNotice = findStreamRecoveryNotice(turns, scope);
        if (recoveryNotice) {
            streamRecoverySince || (streamRecoverySince = Date.now());
            return {
                active: !0,
                reason: "stream-recovery-waiting",
                protectedCount: 8
            };
        }
        streamRecoverySince = 0;
        return {
            active: !1,
            reason: "none",
            protectedCount: 0
        };
    }
    function findStreamRecoveryNotice(turns, scope) {
        const recentTurns = Array.isArray(turns) ? turns.slice(-8) : [];
        for (const turn of recentTurns) {
            if (!isLikelyAssistantTurn(turn) || !isRenderedInteractive(turn)) continue;
            if (matchesStreamRecoveryText(turn && turn.textContent)) return turn;
        }
        const statusCandidates = safeQueryAll('span.text-chatgpt-recovery, [role="status"], [role="alert"], [aria-live], [data-testid*="stream"], [data-testid*="status"], [data-testid*="toast"]', scope);
        for (const el of statusCandidates) {
            if (isExtensionUi(el) || !isRenderedInteractive(el)) continue;
            const enclosingTurn = el.closest && el.closest(TURN_CLOSEST_SELECTOR);
            if (enclosingTurn && isLikelyUserTurn(enclosingTurn)) continue;
            if (matchesStreamRecoveryText(el.textContent)) return el;
        }
        return null;
    }
    function matchesStreamRecoveryText(value) {
        const text = String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
        if (!text) return !1;
        if (text.includes("verbindung unterbrochen") && text.includes("vollständige antwort")) return !0;
        if (text.includes("connection interrupted") && (text.includes("full response") || text.includes("complete response"))) return !0;
        if (text.includes(" Stop") && (text.includes("message complete") || text.includes("waiting for completion"))) return !0;
        if (text.includes("streaming") && (text.includes("stopped") || text.includes("interrupted")) && (text.includes("waiting") || text.includes("complete") || text.includes("completion"))) return !0;
        if (text.includes("stream") && text.includes("message") && text.includes("completion")) return !0;
        return !1;
    }
    function isCurrentReplyIndicator(el, latest) {
        const enclosingTurn = el.closest && el.closest(TURN_CLOSEST_SELECTOR);
        return !enclosingTurn || enclosingTurn === latest;
    }
    function isLiveThinkingIndicator(el) {
        const state = String(el.getAttribute("data-state") || "").toLowerCase();
        if (/complete|closed|done|finished|idle/.test(state)) return !1;
        if (/think|reason|analyz|generat|stream/.test(state)) return !0;
        const role = String(el.getAttribute("role") || "").toLowerCase();
        const testId = String(el.getAttribute("data-testid") || "").toLowerCase();
        const statusLike = role === "status" || role === "alert" || el.hasAttribute("aria-live") || /thinking-indicator|reasoning-indicator|generating-status/.test(testId);
        if (!statusLike) return !1;
        const copy = compactQueueText(el.textContent || el.getAttribute("aria-label")).toLowerCase();
        return /^(thinking|reasoning|analyzing|working|denkt nach|überlegt)(?:\.{1,3}|…)?$/.test(copy);
    }
    function findThinkingOrReasoningElement(turns, scope) {
        const latest = Array.isArray(turns) && turns.length ? turns[turns.length - 1] : null;
        const root = scope && typeof scope.querySelectorAll === "function" ? scope : document;
        const candidates = safeQueryAll('[data-testid*="think"], [data-testid*="reason"], [data-testid*="thought"], [aria-label*="think"], [aria-label*="reason"], [aria-label*="thought"], [data-state*="think"], [data-state*="reason"], [role="status"], [aria-live]', root);
        for (const el of candidates) {
            if (isExtensionUi(el) || !isRenderedInteractive(el)) continue;
            if (!isCurrentReplyIndicator(el, latest)) continue;
            if (isLiveThinkingIndicator(el)) return el;
        }
        return null;
    }
    function findUnusualActivityNotice(turns, scope) {
        const recentTurns = Array.isArray(turns) ? turns.slice(-12) : [];
        for (const turn of recentTurns) {
            if (!isRenderedInteractive(turn) || turn && isLikelyUserTurn(turn)) continue;
            if (matchesUnusualActivityText(turn && turn.textContent)) return turn;
        }
        const root = scope && typeof scope.querySelectorAll === "function" ? scope : document;
        const candidates = safeQueryAll('[role="status"], [role="alert"], [aria-live], [data-testid*="toast"], [data-testid*="error"]', root);
        for (const el of candidates) {
            if (isExtensionUi(el) || !isRenderedInteractive(el) || isInsideUserTurnOrComposer(el)) continue;
            if (matchesUnusualActivityText(el.textContent) || matchesUnusualActivityText(el.getAttribute("aria-label"))) return el;
        }
        return null;
    }
    function hasThinkingMarker(el) {
        if (!(el instanceof HTMLElement)) return !1;
        const haystack = [ el.getAttribute("data-testid"), el.getAttribute("aria-label"), el.getAttribute("data-state"), el.getAttribute("class") ].map(value => String(value || "").toLowerCase()).join(" ");
        return /think|reason|reasoning|analysis|analyz/.test(haystack) && isRenderedInteractive(el);
    }
    function matchesThinkingText(value) {
        const text = String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
        if (!text) return !1;
        if (/\b(thinking|reasoning|analyzing|working)\b/.test(text)) return !0;
        if (text.includes("thinking") || text.includes("thinking") || text.includes("reasoning") || text.includes("reasoning")) return !0;
        if (text.includes("thinking") || text.includes("analysis") || text.includes("analysis")) return !0;
        return !1;
    }
    function matchesUnusualActivityText(value) {
        const text = String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
        if (!text) return !1;
        if (text.includes("unusual-activity") || text.includes("suspicious-activity")) return !0;
        if (text.includes("unusual activity has been detected") && text.includes("try again later")) return !0;
        if (text.includes("we detect suspicious activity") || text.includes("unusual activity detected")) return !0;
        if (text.includes("unusual") && text.includes("activity")) return !0;
        if (text.includes("suspicious") && text.includes("activity")) return !0;
        return !1;
    }
    function isThinkingReason(value) {
        const text = String(value || "").toLowerCase();
        return /think|reason|analysis|analyz|reasoning|thinking|analysis/.test(text);
    }
    function setSafetyLock(reason, ttlMs) {
        const until = Date.now() + Math.max(6e4, Number(ttlMs) || SAFETY_LOCK_MS);
        try {
            localStorage.setItem("cgptLongChatLoader.safetyLockUntil", String(until));
        } catch {}
        if (document.documentElement) {
            document.documentElement.setAttribute("data-cgpt-lb-safety-lock-until", String(until));
            document.documentElement.setAttribute("data-cgpt-lb-safe-bypass-reason", String(reason || "safety lock"));
            document.documentElement.setAttribute("data-cgpt-lb-safe-bypass-at", String(Date.now()));
        }
        dispatchActiveStateToMain(!0, reason || "safety lock", Math.max(6e4, Number(ttlMs) || SAFETY_LOCK_MS));
    }
    function findStopControl(scope, composerScope = getComposerScope()) {
        const root = scope && typeof scope.querySelectorAll === "function" ? scope : document;
        const buttons = safeQueryAll("button, [role='button']", root);
        return buttons.find(button => {
            if (isExtensionUi(button) || !isNativeGenerationStop(button, composerScope)) return !1;
            return isVisibleDomElement(button);
        }) || null;
    }
    function hasStreamingMarker(el) {
        if (!(el instanceof HTMLElement)) return !1;
        if (isStreamingIndicatorElement(el)) return !0;
        const candidates = el.querySelector && safeQueryAll('[aria-busy="true"], [data-streaming="true"], [data-state*="stream"], [data-state*="generat"], .result-streaming', el);
        return Boolean(candidates?.length && isVisibleDomElement(el) && candidates.some(isVisibleDomElement));
    }
    function isLikelyAssistantTurn(el) {
        if (!(el instanceof HTMLElement)) return !1;
        const role = getTurnRole(el);
        if (role.includes("assistant")) return !0;
        const testId = String(el.getAttribute("data-testid") || "").toLowerCase();
        return testId.includes("assistant");
    }
    function isLikelyUserTurn(el) {
        if (!(el instanceof HTMLElement)) return !1;
        const role = getTurnRole(el);
        if (role.includes("user")) return !0;
        const testId = String(el.getAttribute("data-testid") || "").toLowerCase();
        return testId.includes("user");
    }
    function getTurnRole(el) {
        if (!(el instanceof HTMLElement)) return "";
        const unitKey = el.getAttribute("data-chatgpt-search-unit-key");
        if (unitKey) {
            const role = String(unitKey).split(":").at(-1);
            return role === "user" || role === "assistant" ? role : "";
        }
        const roleEl = el.matches(ROLE_SELECTOR) ? el : el.querySelector(ROLE_SELECTOR);
        return roleEl ? String(roleEl.getAttribute("data-message-author-role") || roleEl.getAttribute("data-message-author") || roleEl.getAttribute("data-author-role") || "").toLowerCase() : "";
    }
    function markActiveReply(reason, ttlMs, protectedCount) {
        const now = Date.now();
        const reasonText = String(reason || "active reply");
        const thinking = isThinkingReason(reasonText);
        const effectiveTtl = Math.max(5e3, Number(ttlMs) || (thinking ? 9e5 : 6e4));
        const count = Math.max(Number(protectedCount) || 0, liveReplyState.protectedCount || 0, thinking ? 12 : 6);
        liveReplyState = {
            active: !0,
            reason: reasonText,
            lastSeenAt: now,
            protectedCount: count,
            protectUntil: now + effectiveTtl
        };
        setActiveReplyAttribute(!0);
        dispatchActiveStateToMain(!0, liveReplyState.reason, Math.max(3e4, effectiveTtl));
        startActiveReplyWatchdog();
    }
    function clearActiveReplyProtection(reason) {
        liveReplyState = {
            active: !1,
            reason: String(reason || "idle"),
            lastSeenAt: Date.now(),
            protectedCount: 0,
            protectUntil: 0
        };
        streamRecoverySince = 0;
        setActiveReplyAttribute(!1);
        dispatchActiveStateToMain(!1, reason || "idle", 0);
        stopActiveReplyWatchdog();
    }
    function startActiveReplyWatchdog() {
        if (activeReplyWatchdogTimer) return;
        activeReplyWatchdogTimer = window.setInterval(() => {
            if (!liveReplyState.active) {
                stopActiveReplyWatchdog();
                return;
            }
            if (!isLikelyChatSurface() || document.hidden) return;
            const hardExpired = Number(liveReplyState.protectUntil || 0) <= Date.now();
            if (hardExpired) {
                scheduleScan(!0);
                return;
            }
            const ttl = isThinkingReason(liveReplyState.reason) ? 9e5 : 7e4;
            dispatchActiveStateToMain(!0, liveReplyState.reason || "active reply", ttl);
            scheduleScan(isThinkingReason(liveReplyState.reason));
        }, 2500);
    }
    function stopActiveReplyWatchdog() {
        activeReplyWatchdogTimer && clearInterval(activeReplyWatchdogTimer);
        activeReplyWatchdogTimer = 0;
    }
    function isActiveReplyProtected() {
        return Boolean(liveReplyState.active && Number(liveReplyState.protectUntil || 0) > Date.now());
    }
    function setActiveReplyAttribute(active) {
        const root = document.documentElement;
        if (!root) return;
        if (active) {
            if (root.getAttribute("data-cgpt-lb-active-reply") !== "true") {
                root.setAttribute("data-cgpt-lb-active-reply", "true");
                queueUiDirty = !0;
            }
        } else if (root.hasAttribute("data-cgpt-lb-active-reply")) {
            root.removeAttribute("data-cgpt-lb-active-reply");
            queueUiDirty = !0;
        }
    }
    function dispatchActiveStateToMain(active, reason, ttlMs) {
        const now = Date.now();
        if (active === lastActiveSignalValue && now - lastActiveSignalAt < 1200) return;
        lastActiveSignalValue = active;
        lastActiveSignalAt = now;
        try {
            window.dispatchEvent(new CustomEvent("cgpt-lb-active-state", {
                detail: JSON.stringify({
                    active: Boolean(active),
                    reason: String(reason || "active reply"),
                    ttlMs: Math.max(0, Number(ttlMs) || 0),
                    timestamp: now,
                    pageUrl: location.href
                })
            }));
        } catch {}
    }
    function applyVisibility(turns) {
        ensureUi();
        const total = turns.length;
        const liveState = detectActiveReply(turns);
        if (!settings.enabled) {
            for (const el of turns) {
                removeContainment(el);
                removeLiveProtection(el);
                showElement(el);
            }
            hideLoadMore();
            updateStatus(0, total);
            lastDomMetrics = {
                total: total,
                hidden: 0,
                visible: total
            };
            return;
        }
        if (total === 0) {
            settings.apiTrimEnabled && (apiTrimmedCurrentConversation || hydrateTrimStateFromStorage() || liveState.active) ? updateLoadMore(0, []) : hideLoadMore();
            updateStatus(0, total);
            lastDomMetrics = {
                total: total,
                hidden: 0,
                visible: total
            };
            return;
        }
        const baseVisibleMessages = Math.max(1, settings.visibleTurns) * 2;
        const requestedVisible = Math.max(2, baseVisibleMessages + Math.max(0, extraVisibleMessages));
        const protectedIndexes = computeProtectedIndexes(turns, liveState, requestedVisible);
        const visibleIndexes = computeVisibleWindowIndexes(total, requestedVisible, protectedIndexes);
        let actuallyHidden = 0;
        for (let i = 0; i < total; i += 1) {
            const el = turns[i];
            const liveProtected = protectedIndexes.has(i);
            if (liveProtected) {
                applyLiveProtection(el);
                removeContainment(el);
            } else {
                removeLiveProtection(el);
                settings.cssContainmentEnabled ? applyContainment(el) : removeContainment(el);
            }
            if (visibleIndexes.has(i)) showElement(el); else {
                hideElement(el);
                actuallyHidden += 1;
            }
        }
        updateLoadMore(actuallyHidden, turns);
        updateStatus(actuallyHidden, total);
        lastDomMetrics = {
            total: total,
            hidden: actuallyHidden,
            visible: Math.max(0, total - actuallyHidden)
        };
        writeWindowingState(total, actuallyHidden, visibleIndexes.size, liveState);
    }
    function computeProtectedIndexes(turns, liveState, requestedVisible) {
        const protectedIndexes = new Set;
        const total = turns.length;
        if (!total) return protectedIndexes;
        const minimumTail = Math.max(2, Math.min(total, requestedVisible));
        const activeTail = liveState && liveState.active ? Math.max(minimumTail, Math.min(total, Number(liveState.protectedCount) || 6)) : minimumTail;
        const tailStart = Math.max(0, total - activeTail);
        for (let i = tailStart; i < total; i += 1) protectedIndexes.add(i);
        addHistoricalStreamingIndexes(turns, tailStart, protectedIndexes);
        addViewportProtectedIndexes(turns, protectedIndexes);
        return protectedIndexes;
    }
    function addHistoricalStreamingIndexes(turns, tailStart, protectedIndexes) {
        if (!tailStart) return;
        const scope = getMessageScope();
        const historical = new Map;
        for (let i = 0; i < tailStart; i++) {
            const turn = turns[i];
            if (!(turn instanceof HTMLElement)) continue;
            scope?.contains?.(turn) && turn !== scope ? historical.set(turn, i) : hasStreamingMarker(turn) && protectedIndexes.add(i);
        }
        if (!historical.size) return;
        const descendants = '[aria-busy="true"], [data-streaming="true"], [data-state*="stream"], [data-state*="generat"], .result-streaming';
        for (const node of safeQueryAll(descendants + ', [data-testid*="stop" i], [data-testid*="stream" i], [aria-label*="stop" i], [aria-label*="generating" i], [aria-label*="erzeugen" i], [data-state*="stream" i], [data-state*="generat" i]', scope)) {
            historical.has(node) && isStreamingIndicatorElement(node) && protectedIndexes.add(historical.get(node));
            if (!node.matches(descendants)) continue;
            for (let parent = node.parentElement; parent && parent !== scope; parent = parent.parentElement) {
                if (!historical.has(parent)) continue;
                const index = historical.get(parent);
                !protectedIndexes.has(index) && isVisibleDomElement(parent) && isVisibleDomElement(node) && protectedIndexes.add(index);
            }
        }
    }
    function addViewportProtectedIndexes(turns, protectedIndexes) {
        const viewportHeight = Number(window.innerHeight) || Number(document.documentElement && document.documentElement.clientHeight) || 0;
        if (!viewportHeight) return;
        const margin = Math.min(220, Math.max(80, Math.round(viewportHeight * .18)));
        turns.forEach((turn, index) => {
            if (turn.getAttribute("data-cgpt-lb-hidden") === "true" && turn.style.display === "none") return;
            if (!isTurnInViewport(turn, viewportHeight, margin)) return;
            protectedIndexes.add(index);
            index > 0 && protectedIndexes.add(index - 1);
            index + 1 < turns.length && protectedIndexes.add(index + 1);
        });
    }
    function isTurnInViewport(turn, viewportHeight, margin) {
        if (!(turn instanceof HTMLElement) || typeof turn.getBoundingClientRect !== "function") return !1;
        try {
            const rect = turn.getBoundingClientRect();
            if (!rect || rect.width === 0 && rect.height === 0) return !1;
            return rect.bottom >= -margin && rect.top <= viewportHeight + margin;
        } catch {
            return !1;
        }
    }
    function computeVisibleWindowIndexes(total, requestedVisible, protectedIndexes) {
        const visible = new Set;
        const target = Math.min(total, Math.max(1, Number(requestedVisible) || 1));
        for (const index of protectedIndexes) Number.isInteger(index) && index >= 0 && index < total && visible.add(index);
        for (let i = total - 1; i >= 0 && visible.size < target; i -= 1) visible.add(i);
        return visible;
    }
    function writeWindowingState(total, hidden, visible, liveState) {
        const root = document.documentElement;
        if (!root) return;
        root.setAttribute("data-cgpt-lb-window-total", String(total));
        root.setAttribute("data-cgpt-lb-window-hidden", String(hidden));
        root.setAttribute("data-cgpt-lb-window-visible", String(visible));
        root.setAttribute("data-cgpt-lb-window-active", liveState && liveState.active ? "true" : "false");
        root.setAttribute("data-cgpt-lb-window-at", String(Date.now()));
    }
    function showAllKnownTurns() {
        const turns = queryMessageTurns();
        for (const el of turns) {
            removeContainment(el);
            removeLiveProtection(el);
            showElement(el);
        }
        hideLoadMore();
        lastDomMetrics = {
            total: turns.length,
            hidden: 0,
            visible: turns.length
        };
    }
    function applyContainment(el) {
        el.classList.contains("cgpt-lb-contained") || el.classList.add("cgpt-lb-contained");
    }
    function removeContainment(el) {
        el.classList.contains("cgpt-lb-contained") && el.classList.remove("cgpt-lb-contained");
    }
    function applyLiveProtection(el) {
        el.classList.contains("cgpt-lb-live-protected") || el.classList.add("cgpt-lb-live-protected");
    }
    function removeLiveProtection(el) {
        el.classList.contains("cgpt-lb-live-protected") && el.classList.remove("cgpt-lb-live-protected");
    }
    function hideElement(el) {
        if (!(el instanceof HTMLElement)) return;
        if (el.classList.contains("cgpt-lb-live-protected")) {
            showElement(el);
            return;
        }
        if (el.classList.contains(HIDDEN_CLASS) && el.getAttribute("data-cgpt-lb-hidden") === "true" && el.style.display === "none" && el.style.contentVisibility === "hidden") return;
        el.hasAttribute("data-cgpt-lb-prev-display") || el.setAttribute("data-cgpt-lb-prev-display", el.style.display || "");
        el.hasAttribute("data-cgpt-lb-prev-content-visibility") || el.setAttribute("data-cgpt-lb-prev-content-visibility", el.style.contentVisibility || "");
        el.classList.add(HIDDEN_CLASS);
        el.setAttribute("data-cgpt-lb-hidden", "true");
        el.setAttribute("aria-hidden", "true");
        try {
            el.style.setProperty("display", "none", "important");
            el.style.setProperty("content-visibility", "hidden", "important");
        } catch {}
    }
    function showElement(el) {
        if (!(el instanceof HTMLElement)) return;
        if (!el.classList.contains(HIDDEN_CLASS) && !el.hasAttribute("data-cgpt-lb-hidden") && !el.hasAttribute("data-cgpt-lb-prev-display") && !el.hasAttribute("data-cgpt-lb-prev-content-visibility")) return;
        el.classList.remove(HIDDEN_CLASS);
        el.removeAttribute("data-cgpt-lb-hidden");
        el.removeAttribute("aria-hidden");
        try {
            const prevDisplay = el.getAttribute("data-cgpt-lb-prev-display");
            const prevContentVisibility = el.getAttribute("data-cgpt-lb-prev-content-visibility");
            prevDisplay === null || prevDisplay === "" ? el.style.removeProperty("display") : el.style.setProperty("display", prevDisplay);
            prevContentVisibility === null || prevContentVisibility === "" ? el.style.removeProperty("content-visibility") : el.style.setProperty("content-visibility", prevContentVisibility);
        } catch {}
        el.removeAttribute("data-cgpt-lb-prev-display");
        el.removeAttribute("data-cgpt-lb-prev-content-visibility");
    }
    function ensureUi() {
        ensureRuntimeStyle();
        removeLegacyLoadMoreButton();
        if (!loadMoreButton || !document.documentElement.contains(loadMoreButton)) {
            loadMoreButton = document.createElement("button");
            loadMoreButton.id = "cgpt-lb-load-more-v152";
            loadMoreButton.type = "button";
            loadMoreButton.dataset.cgptLbUi = "true";
            loadMoreButton.hidden = !0;
        }
        if (!settings.showStatus) {
            removeStatusBadge();
            return;
        }
        if (!document.body) return;
        if (!statusBadge || !document.documentElement.contains(statusBadge)) {
            statusBadge = document.createElement("div");
            statusBadge.id = "cgpt-lb-status";
            statusBadge.setAttribute("role", "status");
            statusBadge.setAttribute("aria-live", "polite");
            document.body.appendChild(statusBadge);
        }
    }
    function ensureRuntimeStyle() {
        if (!document.documentElement) return;
        if (document.getElementById("cgpt-lb-runtime-style-v152")) return;
        const style = document.createElement("style");
        style.id = "cgpt-lb-runtime-style-v152";
        style.textContent = `
      .${HIDDEN_CLASS},[data-cgpt-lb-hidden="true"]{display:none!important;content-visibility:hidden!important;}
      .cgpt-lb-live-protected{content-visibility:visible!important;contain-intrinsic-size:unset!important;}
      #${NEXT_PROMPT_TOAST_ID}[hidden],#${NEXT_PROMPT_PANEL_ID}[hidden],#cgpt-lb-next-prompt-toggle-v152[hidden]{display:none!important;}



      #${NEXT_PROMPT_TOAST_ID}{position:fixed;right:14px;bottom:54px;z-index:2147483001;padding:5px 8px;border-radius:8px;background:color-mix(in srgb, CanvasText 84%, Canvas 16%);color:Canvas;font:11px/1.2 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-shadow:0 3px 16px rgba(0,0,0,.20);contain:layout paint style;pointer-events:none;max-width:220px;}
      #cgpt-lb-next-prompt-toggle-v152{position:fixed;right:14px;bottom:14px;z-index:2147483000;padding:6px 9px;border:1px solid rgba(128,128,128,.34);border-radius:999px;background:color-mix(in srgb, Canvas 92%, CanvasText 8%);color:CanvasText;font:11px/1.2 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.14);cursor:pointer;contain:layout paint style;}
      #${NEXT_PROMPT_PANEL_ID}{position:fixed;right:14px;bottom:54px;z-index:2147482999;width:300px;max-height:min(56vh,520px);overflow:auto;padding:9px;border:1px solid rgba(128,128,128,.34);border-radius:8px;background:color-mix(in srgb, Canvas 93%, CanvasText 7%);color:CanvasText;font:11px/1.25 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-shadow:0 3px 16px rgba(0,0,0,.16);contain:layout paint style;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-panel-header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-panel-title{font-weight:700;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-panel-actions{display:flex;align-items:center;gap:5px;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-details-toggle{padding:4px 7px;border:1px solid rgba(128,128,128,.34);border-radius:6px;background:Canvas;color:CanvasText;font:11px/1.2 system-ui;cursor:pointer;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-panel-close,#${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-panel-minimize{width:22px;height:22px;padding:0;border:1px solid rgba(128,128,128,.34);border-radius:999px;background:Canvas;color:CanvasText;font:14px/1 system-ui;cursor:pointer;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-empty{padding:8px 7px;border:1px dashed rgba(128,128,128,.36);border-radius:6px;color:color-mix(in srgb, CanvasText 66%, Canvas 34%);text-align:center;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-prompt-row{display:grid;gap:4px;margin:7px 0;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-prompt-meta{font-weight:600;color:color-mix(in srgb, CanvasText 72%, Canvas 28%);}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-prompt-preview{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:6px;border:1px solid rgba(128,128,128,.24);border-radius:6px;background:color-mix(in srgb, Canvas 88%, CanvasText 12%);color:color-mix(in srgb, CanvasText 82%, Canvas 18%);font:12px/1.35 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}
      #${NEXT_PROMPT_PANEL_ID} textarea{width:100%;box-sizing:border-box;resize:vertical;min-height:42px;padding:6px;border:1px solid rgba(128,128,128,.34);border-radius:6px;background:Canvas;color:CanvasText;font:12px/1.35 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-prompt-remove{justify-self:end;padding:4px 7px;border:1px solid rgba(128,128,128,.34);border-radius:6px;background:Canvas;color:CanvasText;font:11px/1.2 system-ui;cursor:pointer;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-prompt-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-prompt-actions button{padding:4px 6px;border:1px solid rgba(128,128,128,.34);border-radius:6px;background:Canvas;color:CanvasText;font:11px/1.2 system-ui;cursor:pointer;}
      #${NEXT_PROMPT_PANEL_ID} .cgpt-lb-next-prompt-actions button:disabled{cursor:default;opacity:.45;}
/* One-screen queue cockpit; scope overrides to the extension only. */
#cgpt-lb-next-prompt-panel-v152{box-sizing:border-box;width:min(334px,calc(100vw - 24px));max-height:min(72vh,590px);padding:8px;font-size:11px;line-height:1.25;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-header{margin-bottom:4px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-title{white-space:nowrap;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-version{display:inline!important;margin-left:6px;font-weight:400;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-details-toggle{padding:3px 5px;font-size:10px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-actions{gap:3px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-minimize,#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-close{width:21px;height:21px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-send-countdown{padding:4px 6px;margin:2px 0 5px;font:600 11px/1.25 system-ui;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-mode-selector{box-sizing:border-box;width:100%;padding:2px;gap:3px;flex-wrap:nowrap;border-radius:7px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-mode-option{box-sizing:border-box;justify-content:center;flex:1;gap:4px;padding:4px 5px;font:11px/1.2 system-ui;white-space:nowrap;border-radius:5px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-mode-option input{margin:0;width:12px;height:12px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-unit-minutes,#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-unit-seconds{min-height:22px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-row{box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 5px;margin:5px 0;padding:7px;border:1px solid color-mix(in srgb,CanvasText 17%,transparent);border-radius:7px;background:color-mix(in srgb,Canvas 96%,CanvasText 4%);}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-meta{grid-column:1;font-size:11px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-item-countdown{grid-column:2;text-align:right;font:500 10px/1.2 system-ui;color:color-mix(in srgb,CanvasText 72%,Canvas);}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-preview,#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-row>textarea,#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions{grid-column:1/-1;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-preview{padding:5px 6px;font-size:11px;border-radius:5px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-row>textarea{min-height:38px;padding:5px;font-size:11px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:3px;margin-top:1px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions>label{display:inline-flex;align-items:center;gap:2px;font:10px/1.2 system-ui;white-space:nowrap;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-loop-repeat-row{order:3;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-loop-remaining{width:35px!important;padding:2px;height:22px;box-sizing:border-box;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-move-up{order:4;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-move-down{order:5;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-send{order:6;font-weight:650!important;background:color-mix(in srgb,Highlight 12%,Canvas)!important;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-remove{order:7;min-width:21px;font-size:14px!important;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions button{padding:3px 5px;font-size:10px;min-height:22px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-new-message{margin:7px 0 4px;padding:7px 9px;font-size:12px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure{margin-top:5px;padding-top:4px;border-top:1px solid color-mix(in srgb,CanvasText 15%,transparent);font-size:10px;opacity:.78;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure summary{cursor:pointer;user-select:none;padding:1px 2px;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure[open]{opacity:1;}
#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-mode-help{font-size:10px;margin-top:3px;}

      @supports (content-visibility:auto){.cgpt-lb-contained:not(.${HIDDEN_CLASS}){content-visibility:auto;contain-intrinsic-size:auto 720px;}}
    `;
        style.textContent += "\n/* ChatAutoRun 1.8.33 launch UI — scoped presentation only. No queue logic. */\n#cgpt-lb-next-prompt-panel-v152 {\n  --tr-bg: #ffffff; --tr-ink: #172138; --tr-muted: #64748b;\n  --tr-line: #e3e9f2; --tr-soft: #f6f8fc; --tr-accent: #3558dc;\n  --tr-accent-hover: #2547c8; --tr-accent-soft: #edf1ff;\n  box-sizing: border-box !important; width: min(370px, calc(100vw - 24px)) !important;\n  max-height: min(92vh, 820px) !important; right: 14px !important;\n  bottom: 18px !important; overflow: auto !important;\n  padding: 16px !important; border: 1px solid var(--tr-line) !important;\n  border-radius: 18px !important; color: var(--tr-ink) !important;\n  background: var(--tr-bg) !important;\n  box-shadow: 0 20px 58px rgba(18, 31, 56, .20), 0 2px 10px rgba(18, 31, 56, .07) !important;\n  font: 12px/1.45 system-ui,-apple-system,\"Segoe UI\",sans-serif !important;\n  overscroll-behavior: contain; scrollbar-width: thin;\n}\n#cgpt-lb-next-prompt-panel-v152 *,\n#cgpt-lb-next-prompt-panel-v152 *::before,\n#cgpt-lb-next-prompt-panel-v152 *::after { box-sizing: border-box; }\n#cgpt-lb-next-prompt-panel-v152 :focus-visible,\n#cgpt-lb-next-prompt-toggle-v152:focus-visible { outline: 2px solid #5773ee !important; outline-offset: 2px !important; }\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-header {\n  display: flex !important; align-items: center !important;\n  justify-content: space-between !important; margin: 0 0 14px !important; gap: 8px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-title {\n  display: flex; flex-wrap: wrap; align-items: center; gap: 5px 8px;\n  color: var(--tr-ink); font: 750 16px/1.3 system-ui,-apple-system,\"Segoe UI\",sans-serif;\n  letter-spacing: -.35px; white-space: normal !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-title::before {\n  content: \"↗\"; display: inline-grid; place-items: center;\n  width: 28px; height: 28px; flex: none; color: #fff;\n  background: #3558dc; border-radius: 9px; font-size: 18px; font-weight: 700;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-queue-count {\n  padding: 3px 7px; border-radius: 999px; font: 650 10px/1.3 system-ui;\n  color: var(--tr-accent); background: var(--tr-accent-soft);\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-version {\n  display: inline !important; padding: 0; margin: 0 0 0 1px !important;\n  color: var(--tr-muted); font: 500 10px/1.2 system-ui !important;\n  opacity: .85 !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-actions { gap: 5px !important; }\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-minimize,\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-close {\n  display: inline-grid !important; place-items: center;\n  width: 30px !important; height: 30px !important;\n  border: 1px solid transparent !important; border-radius: 9px !important;\n  color: var(--tr-muted) !important; background: transparent !important;\n  font: 20px/1 system-ui !important; cursor: pointer;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-minimize:hover,\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-close:hover {background: var(--tr-soft) !important;color: var(--tr-ink) !important;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-details-toggle {\n  padding: 6px 9px !important; border-radius: 8px !important;\n  border: 1px solid var(--tr-line) !important;\n  font: 600 11px system-ui !important;\n  color: var(--tr-muted) !important; background: var(--tr-bg) !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-send-countdown {\n  margin: 0 0 12px !important; padding: 10px 12px !important;\n  min-height: 40px; display: flex; align-items: center;\n  border: 1px solid var(--tr-line) !important; border-left: 3px solid var(--tr-accent) !important;\n  border-radius: 11px !important; background: var(--tr-soft) !important;\n  color: var(--tr-ink) !important; font: 650 12px/1.4 system-ui !important;\n  font-variant-numeric: tabular-nums;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-mode-selector {\n  display: grid !important; grid-template-columns: 1fr 1fr; width: 100%;\n  padding: 4px !important; gap: 4px !important;\n  border: 1px solid var(--tr-line) !important; border-radius: 12px !important;\n  background: var(--tr-soft) !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-mode-option {\n  display: flex !important; justify-content: center !important; align-items: center !important;\n  text-align: center; min-width: 0; padding: 9px 7px !important;\n  border: 1px solid transparent !important; border-radius: 9px !important;\n  font: 650 12px/1.3 system-ui !important; cursor: pointer;\n  color: var(--tr-muted) !important; white-space: nowrap;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-mode-option[data-selected=\"true\"] {\n  color: var(--tr-accent) !important; background: var(--tr-bg) !important;\n  border-color: var(--tr-line) !important;\n  box-shadow: 0 1px 3px rgba(20, 35, 65, .08);\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-mode-option input[type=\"radio\"] {\n  position: static !important; width: 13px !important; height: 13px !important;\n  opacity: 1 !important; margin: 0 3px 0 0 !important;\n  accent-color: var(--tr-accent); cursor: pointer;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-mode-option:focus-within {outline: 2px solid var(--tr-accent);outline-offset: 2px;}\n#cgpt-lb-next-prompt-panel-v152 .tr-mode-hint {\n  margin: 8px 3px 10px; color: var(--tr-muted); font: 11px/1.45 system-ui;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-details {\n  margin: 0 0 9px; border-top: 1px solid var(--tr-line);\n  color: var(--tr-muted); font: 11px/1.4 system-ui;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-summary {\n  display: flex; justify-content: space-between; align-items: center; gap: 7px;\n  min-height: 32px; padding: 8px 2px; cursor: pointer; list-style: none;\n  font-weight: 600; color: var(--tr-ink);\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-summary::-webkit-details-marker {display: none;}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-summary > span:first-child::before {\n  content: \"⌄\"; color: var(--tr-muted); margin-right: 6px;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-value {\n  margin-left: auto; color: var(--tr-muted); text-align: right;\n  font-weight: 500; white-space: nowrap;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-fields {\n  padding: 8px 10px 11px; display: grid; gap: 11px;\n  border: 1px solid var(--tr-line); border-radius: 10px;\n  background: var(--tr-soft);\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-fields > label {\n  display: flex !important; align-items: center !important; flex-wrap: wrap;\n  gap: 6px !important; margin: 0; min-width: 0;\n  color: var(--tr-ink); font: 11px/1.4 system-ui !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-fields input[type=\"number\"] {\n  width: 56px !important; height: 30px !important; margin-left: auto;\n  padding: 4px 6px !important; border: 1px solid var(--tr-line);\n  border-radius: 7px; color: var(--tr-ink); background: var(--tr-bg);\n  font: 12px system-ui;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-fields input[type=\"checkbox\"] {\n  width: 15px; height: 15px; margin: 0; accent-color: var(--tr-accent);\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-fields input:disabled {opacity: .45;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-queue-status {\n  margin: 5px 1px 0 !important; padding: 2px 0 !important;\n  border: 0 !important; border-radius: 0 !important;\n  background: transparent !important; color: var(--tr-muted) !important;\n  font: 11px/1.5 system-ui !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-queue-live-check {\n  padding: 2px 0 6px !important; margin: 0 1px;\n  color: var(--tr-muted); font: 10px/1.3 system-ui !important;\n  opacity: .75 !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-empty {\n  padding: 18px 16px !important; margin: 8px 0 !important;\n  border: 1px dashed var(--tr-line) !important; border-radius: 12px !important;\n  background: var(--tr-soft); color: var(--tr-muted) !important;\n  font: 12px/1.55 system-ui; text-align: center;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-row {\n  display: grid !important; grid-template-columns: minmax(0,1fr) auto !important;\n  gap: 6px 10px !important; margin: 9px 0 !important;\n  padding: 12px !important; border: 1px solid var(--tr-line) !important;\n  border-radius: 13px !important; background: var(--tr-bg) !important;\n  box-shadow: 0 2px 6px rgba(20, 35, 65, .035);\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-meta {\n  grid-column: 1; color: var(--tr-ink) !important; font: 700 11px/1.3 system-ui !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-item-countdown {\n  grid-column: 2; text-align: right; font: 500 10px/1.35 system-ui !important;\n  color: var(--tr-muted) !important; max-width: 180px;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-preview,\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-row > textarea,\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions {grid-column: 1/-1;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-preview {\n  white-space: normal !important; display: -webkit-box !important;\n  -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2;\n  max-height: 48px; overflow: hidden; padding: 8px 10px !important;\n  background: var(--tr-soft) !important; color: var(--tr-ink) !important;\n  border: 0 !important; border-radius: 8px !important;\n  font: 12px/1.5 system-ui !important;\n}\n#cgpt-lb-next-prompt-panel-v152 textarea {\n  background: var(--tr-bg) !important; color: var(--tr-ink) !important;\n  border: 1px solid var(--tr-line) !important; border-radius: 9px !important;\n  padding: 9px 10px !important; font: 12px/1.5 system-ui !important;\n}\n#cgpt-lb-next-prompt-panel-v152 textarea:focus {outline: 2px solid var(--tr-accent-soft) !important;border-color: var(--tr-accent) !important;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions {\n  display: flex !important; align-items: center !important;\n  justify-content: flex-end !important; gap: 5px !important; flex-wrap: wrap !important;\n  margin-top: 4px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions button {\n  min-height: 28px !important; padding: 5px 7px !important;\n  font: 600 11px/1.2 system-ui !important; cursor: pointer;\n  border: 1px solid var(--tr-line) !important; border-radius: 8px !important;\n  background: var(--tr-bg) !important; color: var(--tr-muted) !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions button:hover:not(:disabled) {\n  border-color: #9eaff0 !important; color: var(--tr-ink) !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions .cgpt-lb-next-prompt-send {\n  color: var(--tr-accent) !important; background: var(--tr-accent-soft) !important;\n  border-color: #cfd8ff !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions input[type=\"number\"] {\n  border: 1px solid var(--tr-line); border-radius: 6px;\n  background: var(--tr-bg); color: var(--tr-ink); height: 27px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions > label {\n  color: var(--tr-muted); font: 11px/1.2 system-ui !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-loop-repeat-row input {accent-color: var(--tr-accent);}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-new-message {\n  width: 100% !important; margin: 12px 0 7px !important;\n  padding: 11px 13px !important; min-height: 41px !important;\n  border: 1px solid var(--tr-accent) !important;\n  border-radius: 11px !important; text-align: center !important;\n  color: #fff !important; background: var(--tr-accent) !important;\n  font: 700 12px/1.3 system-ui !important;\n  box-shadow: 0 2px 5px rgba(53, 88, 220, .16) !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-new-message:hover {background: var(--tr-accent-hover) !important;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-loop-form {\n  padding: 12px !important; margin: 3px 0 12px !important;\n  border: 1px solid var(--tr-line) !important; border-radius: 12px !important;\n  background: var(--tr-soft) !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-loop-form button {\n  border: 1px solid var(--tr-line); border-radius: 8px; padding: 7px 11px;\n  color: var(--tr-ink); background: var(--tr-bg); font: 650 11px system-ui;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-loop-form .cgpt-lb-loop-add {\n  background: var(--tr-accent); color: #fff; border-color: var(--tr-accent);\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure {\n  padding: 9px 1px 0 !important; margin-top: 8px !important;\n  border-top: 1px solid var(--tr-line) !important;\n  opacity: 1 !important; color: var(--tr-muted); font: 10px/1.4 system-ui;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure summary {\n  padding: 4px 0 !important; cursor: pointer; color: var(--tr-muted);\n  font: 500 11px system-ui;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure[open] {\n  padding-bottom: 5px !important;\n}\n#cgpt-lb-next-prompt-toggle-v152 {\n  right: 14px !important; bottom: 14px !important; padding: 9px 14px !important;\n  border: 1px solid #d6e0ff !important; border-radius: 999px !important;\n  color: #fff !important; background: #3558dc !important;\n  font: 700 12px/1.3 system-ui !important;\n  box-shadow: 0 8px 25px rgba(53, 88, 220, .24) !important;\n}\n#cgpt-lb-next-prompt-toggle-v152:hover {background: #2547c8 !important;}\n@media (prefers-color-scheme: dark) {\n  #cgpt-lb-next-prompt-panel-v152 {\n    --tr-bg: #192232; --tr-ink: #f3f6fb; --tr-muted: #a6b4c9;\n    --tr-line: #354258; --tr-soft: #202c3f; --tr-accent: #96aaff;\n    --tr-accent-hover: #4969e8; --tr-accent-soft: #2b3959;\n  }\n  #cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-title::before {background: #516ae1;}\n  #cgpt-lb-next-prompt-panel-v152 .cgpt-lb-new-message {background: #4969e8 !important;color: #fff !important;border-color: #4969e8 !important;}\n  #cgpt-lb-next-prompt-panel-v152 .cgpt-lb-loop-form .cgpt-lb-loop-add {background: #4969e8;}\n  #cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-actions .cgpt-lb-next-prompt-send {border-color: #40527a !important;}\n}\n@media (max-width: 480px) {\n  #cgpt-lb-next-prompt-panel-v152 {bottom: 8px !important; right: 8px !important; padding: 12px !important; max-height: 70vh !important;}\n}\n\n";
        style.textContent += "\n/* Two purposeful lines per queue item — controls do not compete with Send. */\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-fields > label[hidden] {display:none !important;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-controls,\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar {\n  display:flex; align-items:center; gap:7px; width:100%; min-width:0;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-controls {justify-content:space-between;flex-wrap:wrap;padding:3px 0 4px;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-controls label {display:inline-flex;align-items:center;gap:4px;color:var(--tr-muted);font:11px/1.4 system-ui;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-controls input[type=\"number\"] {width:40px!important;text-align:center;padding:4px 3px!important;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar {justify-content:flex-end;border-top:1px solid var(--tr-line);padding-top:8px;gap:6px;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-send {margin-left:auto;padding:7px 12px!important;min-height:32px!important;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-move-up,\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-move-down,\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-remove {min-width:30px;height:32px!important;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-review-pending {flex:1;min-height:32px!important;}\n\n";
        style.textContent += "\n/* ChatAutoRun v1.8.37: clean visual hierarchy, minimal everyday controls. */\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-header {\n  align-items: center !important; margin-bottom: 15px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-title {\n  display: flex !important; flex: 1 1 auto; min-width: 0;\n  align-items: center; flex-wrap: nowrap !important; gap: 7px !important;\n  font-size: 17px !important; letter-spacing: -.45px;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-queue-count {\n  display: inline-block; flex: none; padding: 4px 8px;\n  font-size: 10px; white-space: nowrap;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-actions {\n  flex: 0 0 auto; gap: 2px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-minimize,\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-close {\n  width: 29px !important; height: 29px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-queue-status[hidden],\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-loop-form[hidden] {\n  display: none !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-queue-status:not([hidden]) {\n  color: var(--tr-muted) !important;\n  font: 11px/1.5 system-ui !important;\n  padding: 5px 3px 9px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-list-header {\n  display: flex; justify-content: space-between; align-items: center;\n  gap: 8px; margin: 12px 2px 8px;\n  color: var(--tr-ink); font: 700 11px/1.5 system-ui;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-list-header .cgpt-lb-next-details-toggle {\n  background: transparent !important; border: 0 !important;\n  padding: 4px 6px !important; color: var(--tr-accent) !important;\n  font: 650 11px/1.2 system-ui !important;\n  min-height: 26px; border-radius: 8px;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-list-header .cgpt-lb-next-details-toggle:hover {\n  background: var(--tr-accent-soft) !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-row {\n  margin: 8px 0 !important;\n  padding: 11px 12px !important;\n  border-radius: 12px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar {\n  gap: 5px !important; padding-top: 9px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-move-up,\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-move-down,\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-remove {\n  display: inline-grid !important; place-items: center;\n  min-width: 32px !important; height: 32px !important;\n  padding: 5px !important; font-size: 16px !important;\n  color: var(--tr-ink) !important;\n  border-color: var(--tr-line) !important;\n  background: var(--tr-bg) !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-move-up:disabled,\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-move-down:disabled {\n  opacity: .35 !important; cursor: default !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-remove:not(:disabled) {\n  color: #9a5161 !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-send {\n  font-weight: 700 !important; min-height: 32px !important;\n  border-color: var(--tr-accent) !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-empty {\n  margin: 10px 0 6px !important; padding: 18px 16px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-new-message {\n  margin: 12px 0 8px !important; font-size: 13px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure {\n  opacity: .82 !important; margin-top: 6px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure[open] {\n  opacity: 1 !important; background: var(--tr-soft);\n  border-radius: 10px; padding: 11px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure .cgpt-lb-queue-version {\n  display: block !important; margin: 7px 2px 0 !important;\n  color: var(--tr-muted); font-size: 10px !important;\n}\n#cgpt-lb-next-prompt-panel-v152 .tr-timing-summary {\n  padding-block: 10px !important;\n}\n@media (prefers-color-scheme: dark) {\n  #cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-remove:not(:disabled) {\n    color: #f2a8b1 !important;\n  }\n}\n\n";
        style.textContent += "\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-row > .tr-inline-prompt-editor {width:100% !important;min-height:70px !important;max-height:min(34vh,260px) !important;line-height:1.5 !important;overflow-x:hidden !important;overflow-wrap:anywhere;white-space:pre-wrap;cursor:text;}\n";
        style.textContent += "\n/* Release readability: preserve the compact queue; increase essential affordances. */\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-header {margin-bottom: 10px !important;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-send-countdown {margin-bottom: 8px !important;}\n#cgpt-lb-next-prompt-panel-v152 .tr-list-header {margin-top: 8px !important; font-size: 12px !important;}\n#cgpt-lb-next-prompt-panel-v152 .tr-list-header .cgpt-lb-next-details-toggle {font-size: 12px !important; min-height: 30px !important;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-row {margin: 6px 0 !important;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-meta {font-size: 12px !important;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-item-countdown {font-size: 11px !important;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-controls label {font-size: 12px !important;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-send {min-height: 36px !important;font-size: 12px !important;}\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-move-up,\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-move-down,\n#cgpt-lb-next-prompt-panel-v152 .tr-item-toolbar .cgpt-lb-next-prompt-remove {min-width: 34px !important;height: 36px !important;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-minimize,\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-panel-close {width: 34px !important;height: 34px !important;}\n#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-diagnostic-disclosure summary {min-height: 30px;display:flex;align-items:center;}\n";
        const target = document.head || document.documentElement;
        target.appendChild(style);
    }
    function removeStatusBadge() {
        statusBadge && statusBadge.parentElement && statusBadge.remove();
        statusBadge = null;
    }
    function removeLegacyLoadMoreButton() {
        const legacy = document.getElementById("cgpt-lb-load-more");
        if (legacy && legacy !== loadMoreButton) try {
            legacy.remove();
        } catch {}
    }
    function setTextIfChanged(node, value) {
        node.textContent !== value && (node.textContent = value);
    }
    function updateLoadMore(hiddenCount, turns) {
        if (!loadMoreButton) return;
        const firstVisible = turns.find(el => !el.classList.contains(HIDDEN_CLASS));
        const container = firstVisible && firstVisible.parentElement;
        if (hiddenCount > 0) {
            const batchCount = Math.min(hiddenCount, settings.loadMoreBatch * 2);
            loadMoreButton.dataset.mode !== "more" && (loadMoreButton.dataset.mode = "more");
            setTextIfChanged(loadMoreButton, `Ältere Nachrichten ${batchCount} anzeigen · verborgen ${hiddenCount} Einträge`);
            lastLoadMoreState = {
                visible: !0,
                mode: "more",
                hiddenCount: hiddenCount,
                reason: "hidden-dom",
                placement: "pending"
            };
            loadMoreButton.onclick = () => {
                lastLoadMoreAt = Date.now();
                extraVisibleMessages += settings.loadMoreBatch * 2;
                scanAndApply();
                scheduleAutoCollapseLoadedMessages("load-more-auto-collapse");
            };
            showLoadMore(container, firstVisible);
            return;
        }
        if (settings.apiTrimEnabled && (apiTrimmedCurrentConversation || hydrateTrimStateFromStorage())) {
            loadMoreButton.dataset.mode !== "full" && (loadMoreButton.dataset.mode = "full");
            setTextIfChanged(loadMoreButton, "Gesamten Chat laden · kann langsamer werden");
            lastLoadMoreState = {
                visible: !0,
                mode: "full",
                hiddenCount: 0,
                reason: "api-trimmed",
                placement: "pending"
            };
            loadMoreButton.onclick = () => {
                clearTrimMarkerForCurrentRoute();
                lastApiStats = null;
                try {
                    localStorage.setItem("cgptLongChatLoader.bypassOnce", "true");
                } catch {}
                location.reload();
            };
            showLoadMore(container, firstVisible);
            return;
        }
        hideLoadMore();
    }
    function showLoadMore(container, beforeNode) {
        if (!loadMoreButton) return;
        if (!container || !beforeNode || beforeNode.parentElement !== container || container === document.body || container === document.documentElement) {
            hideLoadMore();
            return;
        }
        loadMoreButton.parentElement === container && loadMoreButton.nextSibling === beforeNode || container.insertBefore(loadMoreButton, beforeNode);
        loadMoreButton.dataset.floating !== "false" && (loadMoreButton.dataset.floating = "false");
        loadMoreButton.hidden && (loadMoreButton.hidden = !1);
        lastLoadMoreState.visible = !0;
        lastLoadMoreState.placement = "inline";
    }
    function hideLoadMore() {
        loadMoreButton && (loadMoreButton.hidden || (loadMoreButton.hidden = !0));
        lastLoadMoreState = {
            visible: !1,
            mode: "none",
            hiddenCount: 0,
            reason: "hidden",
            placement: "none"
        };
    }
    function updateStatus(hiddenCount, total) {
        if (!statusBadge) return;
        if (!settings.enabled || !settings.showStatus || total === 0) {
            statusBadge.hidden || (statusBadge.hidden = !0);
            return;
        }
        const visible = total - hiddenCount;
        const stats = readApiStats();
        const apiText = stats && stats.totalRenderableMessages ? ` · API ${stats.keptRenderableMessages}/${stats.totalRenderableMessages}` : apiTrimmedCurrentConversation ? " · API trim" : "";
        const kept = document.documentElement ? document.documentElement.getAttribute("data-cgpt-lb-api-kept") : null;
        setTextIfChanged(statusBadge, `Sichtbar ${visible}/${total} · verborgen ${hiddenCount}${apiText || (kept ? ` · API ${kept}` : "")}`);
        statusBadge.hidden && (statusBadge.hidden = !1);
    }
    function uiLang() {
        return settings && settings.languageMode === "en" ? "en" : "de";
    }
    function uiText(de, en) {
        return uiLang() === "en" ? en : de;
    }
    function getMemorySnapshot() {
        const memory = typeof performance !== "undefined" && performance ? performance.memory : null;
        if (!memory) return null;
        return {
            usedJSHeapSize: numberOrNull(memory.usedJSHeapSize),
            totalJSHeapSize: numberOrNull(memory.totalJSHeapSize),
            jsHeapSizeLimit: numberOrNull(memory.jsHeapSizeLimit)
        };
    }
    function numberOrNull(value) {
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    }
    function readPatchHealth() {
        const root = document.documentElement;
        const mainVersion = root ? root.getAttribute("data-cgpt-lb-main-version") : "";
        const stats = readApiStats();
        const stableAt = Number(root && root.getAttribute("data-cgpt-lb-stable-initial-trim-at"));
        return {
            mainWorldDetected: Boolean(mainVersion),
            mainWorldVersion: mainVersion || null,
            fallbackInjected: Boolean(mainWorldFallbackInjected),
            hasTrimStats: Boolean(stats && stats.trimmed),
            stableInitialTrim: Boolean(stableAt && Date.now() - stableAt < 18e5),
            stableInitialTrimAgeSec: stableAt ? Math.max(0, Math.round((Date.now() - stableAt) / 1e3)) : null
        };
    }
    function collectMetricsForPopup() {
        const turns = queryMessageTurns();
        const total = turns.length;
        const hidden = turns.filter(el => el.classList.contains(HIDDEN_CLASS)).length;
        const visible = Math.max(0, total - hidden);
        lastDomMetrics = {
            total: total,
            hidden: hidden,
            visible: visible
        };
        return {
            ok: !0,
            url: location.href,
            routeActive: isLikelyChatSurface(),
            enabled: settings.enabled,
            apiTrimmedCurrentConversation: apiTrimmedCurrentConversation,
            contentVersion: "1.9.1.6",
            mainWorldVersion: document.documentElement ? document.documentElement.getAttribute("data-cgpt-lb-main-version") : null,
            mainWorldFallbackInjected: mainWorldFallbackInjected,
            patchHealth: readPatchHealth(),
            settings: {
                ...settings
            },
            dom: {
                ...lastDomMetrics,
                nodes: countDomNodes()
            },
            api: readApiStats(),
            trimState: getTrimStateForPopup(),
            memory: getMemorySnapshot(),
            css: {
                contentVisibilitySupported: Boolean(window.CSS && CSS.supports && CSS.supports("content-visibility", "auto"))
            },
            maintenance: {
                enabled: Boolean(settings.maintenanceEnabled),
                intervalSec: settings.maintenanceIntervalSec,
                lastRunAt: lastMaintenanceAt || null,
                pendingRelevantMutations: pendingRelevantMutations,
                lastObservedTurnTotal: lastObservedTurnTotal
            },
            liveReply: getLiveReplyForPopup(),
            cache: {
                entries: settings.apiCacheEntries,
                maxKb: settings.apiCacheMaxKb,
                ...readCacheSuspensionState()
            },
            safetyLock: readSafetyLockState(),
            safeBypass: readSafeBypassState(),
            liveTrimBypass: readLiveTrimBypassState(),
            loadMore: {
                ...lastLoadMoreState,
                inDom: Boolean(loadMoreButton && document.documentElement && document.documentElement.contains(loadMoreButton)),
                text: loadMoreButton && !loadMoreButton.hidden ? loadMoreButton.textContent : ""
            },
            timestamp: Date.now()
        };
    }
    function getLiveReplyForPopup() {
        return {
            active: isActiveReplyProtected(),
            reason: liveReplyState.reason || "none",
            ageSec: liveReplyState.lastSeenAt ? Math.max(0, Math.round((Date.now() - liveReplyState.lastSeenAt) / 1e3)) : null,
            protectedCount: liveReplyState.protectedCount || 0,
            streamRecovery: Boolean(streamRecoverySince),
            streamRecoveryAgeSec: streamRecoverySince ? Math.max(0, Math.round((Date.now() - streamRecoverySince) / 1e3)) : null
        };
    }
    function readCacheSuspensionState() {
        const root = document.documentElement;
        const until = Number(root && root.getAttribute("data-cgpt-lb-cache-suspended-until"));
        const reason = root ? root.getAttribute("data-cgpt-lb-cache-suspended-reason") : "";
        const active = Number.isFinite(until) && until > Date.now();
        return {
            suspended: active,
            suspendedReason: active ? String(reason || "active reply") : "",
            suspendedForSec: active ? Math.max(0, Math.ceil((until - Date.now()) / 1e3)) : 0
        };
    }
    function readSafetyLockState() {
        let until = 0;
        try {
            until = Number(localStorage.getItem("cgptLongChatLoader.safetyLockUntil") || 0);
        } catch {
            until = 0;
        }
        const attr = Number(document.documentElement && document.documentElement.getAttribute("data-cgpt-lb-safety-lock-until") || 0);
        until = Math.max(until, attr || 0);
        if (until && Date.now() < until) return {
            active: !0,
            until: until,
            remainingSec: Math.max(0, Math.round((until - Date.now()) / 1e3)),
            reason: String(document.documentElement && document.documentElement.getAttribute("data-cgpt-lb-safe-bypass-reason") || "safety lock")
        };
        return {
            active: !1
        };
    }
    function readSafeBypassState() {
        const root = document.documentElement;
        if (!root) return {
            active: !1
        };
        const reason = root.getAttribute("data-cgpt-lb-safe-bypass-reason") || "";
        const url = root.getAttribute("data-cgpt-lb-safe-bypass-url") || "";
        const at = Number(root.getAttribute("data-cgpt-lb-safe-bypass-at") || 0);
        const ageSec = at ? Math.max(0, Math.round((Date.now() - at) / 1e3)) : null;
        return {
            active: Boolean(reason && (!at || Date.now() - at < 18e4)),
            reason: reason,
            url: url,
            ageSec: ageSec
        };
    }
    function readLiveTrimBypassState() {
        const root = document.documentElement;
        const until = Number(root && root.getAttribute("data-cgpt-lb-live-trim-bypass-until"));
        const reason = root ? root.getAttribute("data-cgpt-lb-live-trim-bypass-reason") : "";
        const active = Number.isFinite(until) && until > Date.now();
        return {
            active: active,
            reason: active ? String(reason || "active reply") : "",
            remainingSec: active ? Math.max(0, Math.ceil((until - Date.now()) / 1e3)) : 0
        };
    }
    function getTrimStateForPopup() {
        const marker = getTrimMarkerForCurrentRoute();
        return {
            active: Boolean(apiTrimmedCurrentConversation || marker),
            routeKey: currentRouteKey(),
            remembered: Boolean(marker),
            ageSec: marker && marker.timestamp ? Math.max(0, Math.round((Date.now() - Number(marker.timestamp)) / 1e3)) : null,
            statsSource: lastApiStats ? "live-or-recent" : marker ? "session-marker" : "none"
        };
    }
    function countDomNodes() {
        try {
            return document.getElementsByTagName("*").length;
        } catch {
            return null;
        }
    }
    function debug(...args) {
        if (!settings.debug) return;
        try {
            console.debug("[ChatGPT Tool Suite]", ...args);
        } catch {}
        persistDebugLog("content", args);
    }
    function persistDebugLog(source, args) {
        if (!settings.debug || !hasChromeStorage()) return;
        const entry = buildDebugLogEntry(source, args);
        debugLogWriteQueue = debugLogWriteQueue.then(() => appendDebugLogEntry(entry)).catch(() => {});
    }
    function appendDebugLogEntry(entry) {
        return new Promise(resolve => {
            chrome.storage.local.get([ DEBUG_LOG_KEY ], value => {
                const existing = value && Array.isArray(value[DEBUG_LOG_KEY]) ? value[DEBUG_LOG_KEY] : [];
                const next = existing.concat(entry).slice(-500);
                chrome.storage.local.set({
                    [DEBUG_LOG_KEY]: next
                }, resolve);
            });
        });
    }
    function buildDebugLogEntry(source, args) {
        const safeArgs = (Array.isArray(args) ? args : [ args ]).map(safeDebugValue);
        return {
            timestamp: (new Date).toISOString(),
            source: source || "content",
            version: "1.9.1.6",
            pageUrl: location.href,
            routeKey: currentRouteKey(),
            message: safeArgs.join(" "),
            args: safeArgs
        };
    }
    function safeDebugValue(value) {
        let text = "";
        if (value instanceof Error || value && typeof value === "object" && typeof value.message === "string" && typeof value.name === "string") {
            text = `${value.name}: ${value.message}`;
            value.stack && (text += `\n${value.stack}`);
        } else if (typeof value === "string") text = value; else try {
            text = JSON.stringify(value);
        } catch {
            text = String(value);
        }
        text === void 0 && (text = String(value));
        return String(text).slice(0, 2e3);
    }
    window.addEventListener("cgpt-lb-controller-replaced", () => {
        if (!controllerRetired) {
            controllerRetired = !0;
            closeInPageSettings();
            inPageLauncher?.remove();
            cleanup();
        }
    });
    window.addEventListener("pagehide", cleanup, {
        once: !0
    });
    window.addEventListener("beforeunload", cleanup, {
        once: !0
    });
    function cleanup() {
        globalThis.__trInlineConfirmV1?.dismiss();
        stopRootSchedule();
        rootSchedulePanel?.remove();
        rootSchedulePanel = null;
        cancelDraftReadiness();
        stopMaintenanceLoop();
        cancelScheduledScan();
        stopComposerObserver();
        stopObserver();
        navigationTimer && clearInterval(navigationTimer);
        maintenanceTimer && clearInterval(maintenanceTimer);
        activeReplyWatchdogTimer && clearInterval(activeReplyWatchdogTimer);
        stopNextPromptQueueLoop();
        autoCollapseTimer && clearTimeout(autoCollapseTimer);
        scanTimer && clearTimeout(scanTimer);
        hideNextPromptToast();
        hideNextPromptPanelIfEmpty();
        navigationTimer = 0;
        maintenanceTimer = 0;
        activeReplyWatchdogTimer = 0;
        nextPromptQueueTimer = 0;
        nextPromptDeadlineTimer = 0;
        nextPromptDeadlineAt = 0;
        autoCollapseTimer = 0;
        maintenanceScheduled = !1;
        scanTimer = 0;
        lastDomMetrics = {
            total: 0,
            hidden: 0,
            visible: 0
        };
    }
})();
