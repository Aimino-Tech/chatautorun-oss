# ChatAutoRun OSS — privacy notice

Version 1.9.1.5. ChatAutoRun OSS manages a prompt queue in ChatGPT Web. No separate Aimino account or API key is required.

## Data and purpose

The extension handles text you choose to queue, queued attachments (file bytes and metadata), repeat counts, queue order, conversation identifiers, local settings and send-confirmation/recovery state. Queue metadata and preferences are stored in Chrome extension storage and, where needed, ChatGPT-origin session/local storage. Attachment bytes use local IndexedDB. These records are not encrypted by the extension. Other software or people with access to the browser profile may be able to access them. Avoid sensitive material on shared profiles.

A packaged MAIN-world script wraps the page's existing fetch function for ChatGPT conversation GET endpoints. It processes those existing responses locally to trim older conversation history for rendering and maintain a small, short-lived in-memory response cache. When a queued send is pending, it derives hash-only delivery metadata from user messages in those same GET responses: message ID, timestamp, normalized text length and SHA-256 digest, plus a digest/count for attachment name-and-size metadata. The receipt does not retain raw prompt text or assistant content. The existing GET response is not fetched a second time; the normal long-chat path returns its locally trimmed response to the page.

For native conversation POST mutations, the wrapper only invalidates/suspends local cache and enables a temporary live-trim bypass. It does not read, clone, delay or rewrite the POST request body or response. The extension does not capture authentication tokens or cookies, call a private conversation API, or export transcripts.

## Sharing and retention

The extension has no Aimino prompt-processing server, analytics service, advertising integration or remote code loader. It makes no companion network requests. When an instruction is sent, ChatGPT receives it through its own interface, subject to OpenAI's policies. No prompt or attachment is sent to Aimino by the extension. Hash-only receipt metadata is transient in the page and session context; the response cache is memory-only and short-lived. Queue and attachment records may persist until consumed, removed or cleared. An unconfirmed delivery remains locked for review rather than silently retried. The diagnostic settings and export interface are not exposed in this edition. The runtime retains a bounded local technical queue log (status, reason, queue count and control-presence flags); debug logging is off by default, but a retained legacy debug preference can enable additional technical logs. Data from earlier versions may remain locally.

Remove queued items using the queue controls. To remove retained extension data, remove the extension and clear its data in Chrome; ChatGPT-origin session/local storage and IndexedDB may require clearing ChatGPT site data separately. This may sign you out or remove other site preferences. Removing local data does not delete messages already sent to ChatGPT.

## Permissions

- storage: local queue state and preferences.
- activeTab: active-tab context for the extension's browser workflow.
- scripting: bootstrap packaged scripts in existing authorized ChatGPT tabs.
- alarms: periodic local queue recovery checks.
- Host access: only chatgpt.com and chat.openai.com for native composer and conversation handling.

Raise privacy questions through the public project's support channel once published. Do not attach private prompts, credentials or personal files to public issues. The publisher must establish a monitored privacy contact before publication.
