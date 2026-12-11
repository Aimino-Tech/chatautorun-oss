# Install and build ChatAutoRun OSS

## Install

Requires Chrome 120+, an active browser and computer, and your own ChatGPT access. The current download is a release candidate.

1. Download the [ZIP](https://github.com/Aimino-Tech/chatautorun-oss/releases/download/v1.9.1.6-rc.1/ChatAutoRun-OSS-Open-Source-ChatGPT-Web-Automation.zip) and [checksum](https://github.com/Aimino-Tech/chatautorun-oss/releases/download/v1.9.1.6-rc.1/oss-SHA256SUMS.txt).
2. Verify the SHA-256 checksum, extract the ZIP, and open `chrome://extensions`.
3. Enable Developer mode, choose Load unpacked and select the folder containing manifest.json. Disable other extensions that automate the same composer.
4. Open or refresh ChatGPT Web. Select Send later or type /queue followed by your prompt and press Enter. Expand the queue to edit, reorder, pause or repeat prompts.

## Build from source

Python 3.10+:

```bash
python3 tools/build_oss.py
```

The builder reports file and package SHA-256 hashes. Build twice from the same tree and environment to verify reproducibility.

## Release and demo

[Release candidate notes](https://github.com/Aimino-Tech/chatautorun-oss/releases/tag/v1.9.1.6-rc.1) document the current verification results. [Video demo](https://www.youtube.com/watch?v=uFbHvf8xSAM) shows the extended Chrome edition, including the shared Queue and Repeat functionality.

[Security](../SECURITY.md) · [Privacy](../PRIVACY.md) · [Third-party notices](../THIRD_PARTY_NOTICES.md)
