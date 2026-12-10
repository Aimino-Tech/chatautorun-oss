"""Fail-closed deterministic queue-only extension package builder."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = frozenset(("manifest.json", "background.js", "content.js", "content.css", "feature-help.js",
    "mainWorld.js", "composerQueueGuard.js", "security-guard.js",
    "popup.html", "popup.js", *(f"icons/icon{n}.png" for n in (16, 32, 48, 128))))
LEGAL = frozenset(("LICENSE", "THIRD_PARTY_NOTICES.md", "PRIVACY.md", "SECURITY.md"))
FILES = RUNTIME | LEGAL
FORBIDDEN = re.compile(r"planB(?:Enabled|Minutes|NextAt|DefaultMinutes|TestMode|ActivatedAt|PendingAt|LastSentAt)|plan[-_ ]?b|anti[-_ ]?freeze|math[-_ ]?copy|office[-_ ]?math|copy-selection-math|\bonRecover\b|\brecoverMinutes\b|Recover if stuck|Recover after|Send every|\bhardTimed\b|clipboardWrite|navigator\.clipboard\.(?:write|writeText)|ClipboardItem|cgpt-bg-(?:goal|workflow|root-mode|impact|edit-boost)|v19(?:Goal|Boost|AntiFreeze)|tr-mode-(?:goal|boost)|dotsRoute|dotsNative|automaticRollover|startNewChatHandoff|processNewChatHandoff|transferHandoffQueue|captureHandoffContext|cgpt-bg-handoff-(?:prepare|commit)|cgpt-bg-check-orphan-handoff|pr-more|requestMetricsOnce|refreshMetrics|applyFastPreset|reinjectCurrentTabPatch|nativeSubmitBody|observeNativeConversationSubmit|userReceiptFromNativeFrame|rootProviderRouteReady", re.I)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def read_payload(root):
    data = {}
    for name in sorted(FILES):
        path = root / name
        if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root.resolve()):
            raise ValueError(f"missing or unsafe input: {name}")
        data[name] = path.read_bytes()
    manifest = json.loads(data["manifest.json"])
    refs = {"manifest.json", manifest["background"]["service_worker"], manifest["action"]["default_popup"]}
    refs.update(manifest.get("icons", {}).values())
    icon = manifest["action"].get("default_icon", {})
    refs.update([icon] if isinstance(icon, str) else icon.values())
    for script in manifest.get("content_scripts", []):
        refs.update(script.get("js", []))
        refs.update(script.get("css", []))
    for resource in manifest.get("web_accessible_resources", []):
        refs.update(resource.get("resources", []))
    refs.update(re.findall(r'\b(?:src|href)="([^"#]+)"', data["popup.html"].decode("utf-8")))
    if refs != RUNTIME:
        raise ValueError(f"invalid manifest references: {sorted(refs-RUNTIME)}; manifest/runtime set mismatch")
    if manifest.get("manifest_version") != 3 or set(manifest.get("permissions", [])) != {"storage", "activeTab", "scripting", "alarms"}:
        raise ValueError("unexpected permissions or manifest version")
    if set(manifest.get("host_permissions", [])) != {"https://chatgpt.com/*", "https://chat.openai.com/*"}:
        raise ValueError("unexpected host permissions")
    if manifest.get("optional_permissions") or manifest.get("optional_host_permissions") or manifest.get("update_url"):
        raise ValueError("unexpected optional permissions or update endpoint")
    csp = manifest.get("content_security_policy", {}).get("extension_pages", "")
    if not all(x in csp for x in ("script-src 'self'", "object-src 'none'", "connect-src 'none'")):
        raise ValueError("invalid extension CSP")
    violations = []
    for name in sorted(RUNTIME):
        if not name.endswith((".js", ".css", ".html", ".json")):
            continue
        # Framework bundle may contain generic clipboard event properties;
        # only explicit clipboard writes and feature-specific symbols match.
        runtime = data[name].decode("utf-8")
        if name in ("background.js", "content.js"):
            legacy = re.search(r"(?ms)^    function migrateQueueFields\(state, route\) \{.*?^    \}\n", runtime)
            approved = {'background.js': 'e08940162a30c6d1225e5af5d55df90a2a4aacc8c6e764e39ba8daf5168d798b', 'content.js': 'e08940162a30c6d1225e5af5d55df90a2a4aacc8c6e764e39ba8daf5168d798b'}
            if not legacy or digest(legacy.group(0).encode()) != approved[name]:
                raise ValueError(f"{name}: migration changed; review required")
            runtime = runtime[:legacy.start()] + runtime[legacy.end():]
        found = sorted({m.group(0) for m in FORBIDDEN.finditer(runtime)})
        if found:
            violations.append(f"{name}: {', '.join(found[:15])}")
    main_world = data["mainWorld.js"].decode("utf-8")
    if "window.fetch = async function patchedFetch" not in main_world or "function isConversationGet(" not in main_world:
        raise ValueError("required local GET-only long-chat optimizer missing")
    if any(symbol in main_world for symbol in ("nativeSubmitBody", "observeNativeConversationSubmit", "userReceiptFromNativeFrame")):
        raise ValueError("POST request/response observation is not allowed")
    mutation_start = main_world.index("if (isConversationMutation(requestUrl, requestMethod))")
    mutation_end = main_world.index("if (!isConversationGet(requestUrl, requestMethod))", mutation_start)
    mutation_handler = main_world[mutation_start:mutation_end]
    if ".clone(" in mutation_handler or "response.body" in mutation_handler or "request.body" in mutation_handler:
        raise ValueError("native POST must pass through untouched")
    if violations:
        raise ValueError("excluded runtime symbols remain:\n" + "\n".join(violations))
    return data, manifest

def build(root, output):
    data, manifest = read_payload(root)
    output = output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, suffix=".tmp", delete=False) as tmp:
        temp = Path(tmp.name)
    try:
        with zipfile.ZipFile(temp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for name in sorted(data):
                info = zipfile.ZipInfo(name, (2026, 11, 26, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                info.compress_type = zipfile.ZIP_DEFLATED
                archive.writestr(info, data[name], compresslevel=9)
        with zipfile.ZipFile(temp) as archive:
            if archive.testzip() is not None or archive.namelist() != sorted(data):
                raise ValueError("ZIP integrity or exact file set failed")
            if any(archive.read(n) != data[n] for n in data):
                raise ValueError("ZIP content mismatch")
        report = {"version": manifest["version"], "files_sha256": {n:digest(data[n]) for n in sorted(data)},
                  "package_sha256": digest(temp.read_bytes())}
        os.replace(temp, output)
        return report
    finally:
        temp.unlink(missing_ok=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    version = json.loads((ROOT / "manifest.json").read_text())["version"]
    try:
        print(json.dumps(build(ROOT, args.output or ROOT / "dist" / f"sb11-oss-v{version}.zip"), indent=2))
    except (ValueError, OSError, KeyError) as exc:
        parser.exit(1, f"OSS build rejected: {exc}\n")

if __name__ == "__main__":
    main()
