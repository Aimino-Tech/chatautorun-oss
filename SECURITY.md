# Security

ChatAutoRun OSS is a local browser extension. It runs packaged scripts only on the ChatGPT hosts listed in its manifest. The extension-page CSP disallows network connections and remote executable code. It does not request cookies, webRequest, clipboard-write or permission to run on unrelated sites.

The packaged MAIN-world script wraps the page's existing fetch function only for local ChatGPT conversation GET optimization: older rendered history can be trimmed and a small in-memory cache is maintained. While a send is pending, existing GET responses may provide hash-only user-turn receipts for local delivery confirmation. No additional request is made and no raw prompt or assistant transcript is stored in those receipts. For conversation POST mutations, the script only invalidates cache and temporarily bypasses trimming; POST request bodies and responses pass through unchanged and are never read, cloned, delayed or rewritten. No authentication token or cookie is extracted.

Provider limits and warnings must be respected. A new visible native user turn or a unique hash-only GET receipt is the basis for delivery confirmation; ambiguous sends remain locked for explicit review. Do not retry unless you have checked whether a message was already sent. Recovery checks use only the existing ChatGPT page and its normal GET path. Queue and attachment data are local and are not encrypted by the extension.

Verify release checksums and install reviewed packages only. Refresh open ChatGPT tabs after updating. Report security concerns privately through the verified publisher support channel once provided. Do not post credentials, prompts or exploit details publicly. Static scans and fixture tests do not certify provider authorization or security.
