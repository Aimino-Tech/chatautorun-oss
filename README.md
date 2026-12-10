# ChatAutoRun OSS – Open Source ChatGPT Web Automation

## Stop babysitting ChatGPT.

**Get more work done with AI. Manage it less.**

Stop waiting for each reply just to send the next prompt. Queue and repeat prompts directly in ChatGPT Web, so your workflows keep moving while you focus on other work.

**Free · Open Source · MIT License · Local-first · Google Chrome**

[Download ChatAutoRun OSS 1.9.1.5 — Developer Preview (ZIP)](https://github.com/Aimino-Tech/chatautorun-oss/releases/download/v1.9.1.5-preview/ChatAutoRun-OSS-Open-Source-ChatGPT-Web-Automation.zip) · [SHA-256 checksum](https://github.com/Aimino-Tech/chatautorun-oss/releases/download/v1.9.1.5-preview/oss-SHA256SUMS.txt) · [Release notes](../../releases/tag/v1.9.1.5-preview)

**Developer preview:** reproducible build; inherited test failures and signed-in acceptance remain open. Not a stable release.

![ChatAutoRun OSS example workflow: queue a prompt with an attachment, auto-send after the current reply, and repeat instructions](assets/oss-workflow.svg)

*Example workflow in ChatGPT Web (illustration). Queue and repeat limits are source-defined; exact-release qualification is pending.*

| Queue | Auto-send | Repeat |
| --- | --- | --- |
| Prepare multiple tasks at once. | Stop manually sending follow-ups. | Automate iterative improvement. |

## See ChatAutoRun in action

<table>
<tr>
<td width="240" valign="middle"><a href="https://www.youtube.com/watch?v=uFbHvf8xSAM"><img src="assets/chatautorun-demo-preview.svg" width="220" alt="Play the ChatAutoRun Chrome extension demo on YouTube"></a></td>
<td valign="middle"><strong>See ChatAutoRun in action</strong><br>
See how queue and repeat reduce manual follow-ups in ChatGPT Web.<br><br>
<a href="https://www.youtube.com/watch?v=uFbHvf8xSAM">Watch the demo on YouTube</a></td>
</tr>
</table>

The demo showcases the extended Chrome extension, including the Queue and Repeat capabilities shared with OSS.

## What can you automate?

| Use case | What you can achieve |
| --- | --- |
| Iterative improvement | Run multiple code, document or strategy review cycles automatically. |
| Batch processing | Prepare multiple tasks without submitting each prompt individually. |
| Multi-step workflows | Research → Analyze → Write → Review. |
| Long-running tasks | Keep prepared workflows moving without constantly typing "continue." |
| Parallel workflows | Prepare independent prompt queues across multiple conversations. |

## Key features

### Prompt Queue — Automate multiple different tasks

- Up to 100 queued prompts per chat.
- Automatic sending after each reply.
- Text and supported file attachments.
- Edit, reorder, remove and pause queued prompts.

### Prompt Repeat — Automate repetitive work

- Up to 50 repeats per queued prompt.
- Continuous review and refinement.
- Fewer manual follow-up actions.
- Configurable after-reply delay.

The 100-prompt and 50-repeat limits are defined in the current source; release-package validation remains required.

## Get started

1. **Download:** Download the [developer preview ZIP](https://github.com/Aimino-Tech/chatautorun-oss/releases/download/v1.9.1.5-preview/ChatAutoRun-OSS-Open-Source-ChatGPT-Web-Automation.zip), verify its [SHA-256 checksum](https://github.com/Aimino-Tech/chatautorun-oss/releases/download/v1.9.1.5-preview/oss-SHA256SUMS.txt) and extract it.
2. **Install in Chrome:** Open `chrome://extensions`, enable Developer mode, select **Load unpacked** and choose the extracted folder containing `manifest.json`. Disable other extensions that automate the same composer.
3. **Start automating:** Open or refresh ChatGPT Web. Enter your next prompt and select **Send later**, or type `/queue` followed by your prompt and press Enter. Expand the queue to edit or repeat prompts; pause whenever needed.

Requires Chrome 120+, an active browser and computer, and your own ChatGPT access.

## Free, open source and local-first

- MIT-licensed source code.
- Automation directly inside your existing ChatGPT Web interface.
- No separate Aimino account or API key required for the core workflow.
- No separate Aimino backend for processing your prompts.

Build from source using Python 3.10+:

```bash
python3 tools/build_oss.py
```

The builder reports per-file and package SHA-256 hashes. Build twice from the same tree and environment to verify reproducibility. Only allowlisted runtime and legal files are packaged.

See [Privacy](PRIVACY.md), [Security](SECURITY.md), [License](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md) for details. Report reproducible bugs through the issue tracker using synthetic examples; do not share private conversation data.

## More advanced automation

<table>
<tr>
<td width="240" valign="middle"><a href="https://chromewebstore.google.com/detail/chatautorun-v19-dev-previ/mdfnoonpnelemjfahmdoalpikfjdlgpc"><img src="assets/chatautorun-extension-promo.png" width="220" alt="ChatAutoRun Chrome extension — Less prompting. More done."></a></td>
<td valign="middle"><strong>ChatAutoRun Chrome Extension</strong><br>
The free Chrome extension adds interval scheduling and automatic chat rollover for longer workflows, including overnight runs with your browser and computer active.<br><br>
<a href="https://chromewebstore.google.com/detail/chatautorun-v19-dev-previ/mdfnoonpnelemjfahmdoalpikfjdlgpc">Get it on the Chrome Web Store</a></td>
</tr>
</table>

---

**Less prompting. More done.**

Built by [Aimino](https://aimino.de/). Independent of OpenAI.

Normal ChatGPT usage limits apply. OSS uses after-reply automation and keeps queued prompts in their original conversation. It does not include interval scheduling, automatic rollover, Goal/Boost, Dots, MCP or transcript export. Delivery is not guaranteed if the browser closes, the page changes or ChatGPT is unavailable. If delivery is uncertain, check the conversation before retrying. Follow the applicable [OpenAI terms](https://openai.com/policies/terms-of-use/) and usage rules.
