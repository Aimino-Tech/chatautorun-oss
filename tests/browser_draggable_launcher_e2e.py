"""Chromium: minimized ChatAutoRun launcher drags, persists and still clicks.

Isolated ChatGPT-shaped TLS fixture; does not access the owner's live browser.
"""
from __future__ import annotations

import http.server
import pathlib
import ssl
import subprocess
import tempfile
import threading

from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, FIXTURE, launch, wait_panel, assert_equal

BUTTON = "#cgpt-lb-next-prompt-toggle-v152"
PANEL = "#cgpt-lb-next-prompt-panel-v152"
KEY = "cgptLongChatLoader.launcherPosition.v1"


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        content = FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, *_):
        pass


def rect(page):
    return page.locator(BUTTON).bounding_box()


def run():
    with tempfile.TemporaryDirectory(prefix="turnrelay-drag-launcher-") as directory:
        root = pathlib.Path(directory)
        cert, key = root / "cert.pem", root / "key.pem"
        subprocess.run(
            ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
             "-keyout", str(key), "-out", str(cert), "-days", "1",
             "-subj", "/CN=chatgpt.com"],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(cert), str(key))
        server.socket = tls.wrap_socket(server.socket, server_side=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                context = launch(playwright, str(root / "profile"))
                try:
                    page = context.pages[0] if context.pages else context.new_page()
                    page.set_viewport_size({"width": 1280, "height": 900})
                    errors = []
                    page.on("pageerror", lambda err: errors.append(str(err)))
                    page.goto(HOST, wait_until="domcontentloaded")
                    panel = wait_panel(page)
                    panel.locator(".cgpt-lb-next-panel-minimize").click()
                    button = page.locator(BUTTON)
                    assert button.is_visible()
                    before = rect(page)
                    start_x = before["x"] + before["width"] / 2
                    start_y = before["y"] + before["height"] / 2

                    # Click without moving still opens panel. Drag must NOT.
                    page.mouse.move(start_x, start_y)
                    page.mouse.down()
                    page.mouse.move(start_x - 370, start_y - 300, steps=12)
                    page.mouse.up()
                    page.wait_for_timeout(350)
                    after = rect(page)
                    assert abs((after["x"] - before["x"]) + 370) < 8, (before, after)
                    assert abs((after["y"] - before["y"]) + 300) < 8, (before, after)
                    assert_equal(page.locator(PANEL).count(), 0,
                                 "drag does not accidentally open panel")
                    assert_equal(button.is_visible(), True,
                                 "dragged launcher remains visible")
                    stored = page.evaluate("(key) => JSON.parse(localStorage.getItem(key))", KEY)
                    assert abs(stored["left"] - after["x"]) <= 1, (stored, after)
                    assert abs(stored["top"] - after["y"]) <= 1, (stored, after)
                    print("DRAG_NO_ACCIDENTAL_CLICK_PASS", flush=True)

                    button.click()
                    assert_equal(page.locator(PANEL).count(), 1,
                                 "ordinary click still expands ChatAutoRun")
                    page.locator(".cgpt-lb-next-panel-minimize").click()
                    again = rect(page)
                    assert abs(again["x"] - after["x"]) < 2, (after, again)
                    assert abs(again["y"] - after["y"]) < 2, (after, again)
                    print("CLICK_REOPEN_AND_MINIMIZE_PASS", flush=True)

                    page.reload(wait_until="domcontentloaded")
                    button.wait_for(state="visible", timeout=9000)
                    persisted = rect(page)
                    assert abs(persisted["x"] - stored["left"]) < 2, (stored, persisted)
                    assert abs(persisted["y"] - stored["top"]) < 2, (stored, persisted)
                    print("RELOAD_POSITION_PRESERVED_PASS", flush=True)

                    # A small window clamps the launcher into the viewport;
                    # expanding again restores the originally saved position.
                    page.set_viewport_size({"width": 390, "height": 640})
                    page.wait_for_timeout(300)
                    small = rect(page)
                    assert small["x"] >= 0 and small["x"] + small["width"] <= 391, small
                    assert small["y"] >= 0 and small["y"] + small["height"] <= 641, small
                    page.set_viewport_size({"width": 1280, "height": 900})
                    page.wait_for_timeout(300)
                    restored = rect(page)
                    assert abs(restored["x"] - stored["left"]) < 2, (stored, restored)
                    assert abs(restored["y"] - stored["top"]) < 2, (stored, restored)
                    print("RESPONSIVE_VIEWPORT_CLAMP_PASS", flush=True)

                    # Native keyboard activation remains functional as a button.
                    button.focus()
                    page.keyboard.press("Enter")
                    assert_equal(page.locator(PANEL).count(), 1,
                                 "keyboard Enter opens the queue")
                    assert_equal(page.evaluate("window.sentMessages.length"), 0,
                                 "no test action sent a ChatGPT message")
                    assert not errors, errors
                    print("LAUNCHER_KEYBOARD_AND_NO_SEND_PASS", flush=True)
                    print("DRAGGABLE_LAUNCHER_BROWSER_PASS", flush=True)
                finally:
                    context.close()
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    run()
