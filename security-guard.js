(() => {
  "use strict";
  // Content scripts execute in an ISOLATED world. Lock down extension-owned
  // networking without interfering with the ChatGPT page's native network API.
  // This is defense in depth; security-tests prohibit additions of other sinks.
  const fail = () => { throw new TypeError("Extension network access blocked by security policy"); };
  for (const name of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Worker", "SharedWorker"]) {
    try {
      Object.defineProperty(globalThis, name, {
        value: fail, configurable: false, writable: false
      });
    } catch (_) {
      try { globalThis[name] = fail; } catch (_) { /* browser may freeze natives */ }
    }
  }
  try {
    Object.defineProperty(navigator, "sendBeacon", {
      value: () => false, configurable: false, writable: false
    });
  } catch (_) {
    try { navigator.sendBeacon = () => false; } catch (_) { /* non-writable */ }
  }
})();
