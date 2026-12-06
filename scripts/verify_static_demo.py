"""Verify pure static Vercel-compatible build (frontend/dist) with ZERO Python backend.

Serves frontend/dist via stdlib http.server and verifies:
- All 32 exported recorded cases load & display dataset attribution.
- Waveform zoom/preset/toggle/crosshair/comparison controls operate cleanly.
- Evidence Lab loads frozen artifacts (including selected_demonstration_cases).
- 4-case demo tour and v221l failure audit link work end-to-end.
- Live API verification button is explicitly disabled (never faked).
- Zero console errors, zero page errors, and zero >=400 responses.
"""

from __future__ import annotations

import functools
import http.server
import json
from pathlib import Path
import socketserver
import threading

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "frontend" / "dist"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        pass


def main() -> int:
    if not (DIST_DIR / "index.html").exists():
        raise RuntimeError(f"Missing static build under {DIST_DIR}. Build with VITE_STATIC_DEMO=true first.")

    handler = functools.partial(QuietHandler, directory=str(DIST_DIR))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as httpd:
        port = httpd.server_address[1]
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        base_url = f"http://127.0.0.1:{port}/"

        console_errors: list[str] = []
        page_errors: list[str] = []
        http_failures: list[str] = []

        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", headless=True)
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.on(
                "response",
                lambda r: http_failures.append(f"{r.status} {r.url}") if r.status >= 400 else None,
            )

            page.goto(base_url, wait_until="networkidle")
            page.wait_for_selector(".challenge-title", timeout=10000)

            # 0. Flagship Challenge CorCue static fallback verification (no faked live inference)
            assert page.locator(".guided-60s-band").count() == 1
            assert page.locator(".prov-static").count() == 1
            ch_btn = page.locator("button", has_text="Static Fallback Active")
            assert ch_btn.count() == 1 and ch_btn.is_disabled(), "Challenge CorCue live button must be disabled in static mode!"

            # Walk 4-step 60s guided tour cleanly
            for _ in range(3):
                page.locator(".guided-60s-head button.btn-primary").click()
                page.wait_for_timeout(120)

            # Switch to Investigation Workspace
            page.locator(".mode-tab", has_text="Investigation Workspace").click()
            page.wait_for_selector(".queue-item", timeout=10000)

            # 1. Static replay / disabled Live API verification
            assert page.locator(".queue-item").count() >= 32
            api_btn = page.locator("button", has_text="Verify Full 300s (API)")
            assert api_btn.count() == 1 and api_btn.is_disabled(), "Live API button must be disabled in static mode!"
            assert page.locator("text=Cached Replay").count() >= 1
            assert page.locator(".offline-notice", has_text="Public static deployment").count() == 1
            assert page.locator("text=PhysioNet 2015").count() >= 1

            # 2. Fetch-check ALL exported cases from static host
            ok_cases = page.evaluate(
                """async () => {
                    const idx = await fetch('/data/cases_index.json').then(r => r.json());
                    let valid = 0;
                    for (const item of idx) {
                        const c = await fetch(`/data/cases/${item.record_id}.json`).then(r => r.json());
                        if (c.record_id === item.record_id && c.channels?.length > 0 && c.dataset_attribution) valid++;
                    }
                    return { total: idx.length, valid };
                }"""
            )
            assert ok_cases["total"] >= 32 and ok_cases["valid"] == ok_cases["total"], f"Case load check failed: {ok_cases}"

            # 3. Four-case demo tour & waveform interactions
            for rid in ("v179l", "a185l", "v221l", "v579l"):
                page.locator(".demo-journey-pill", has_text=rid).click()
                page.wait_for_selector(f".case-id-large:has-text('{rid}')", timeout=5000)

            page.locator("button", has_text="10s").click()
            page.locator("button", has_text="60s").click()
            page.locator("button", has_text="+ Zoom").click()
            page.locator("button", has_text="Reset").click()

            canvas_box = page.locator(".channel-canvas-box").first.bounding_box()
            assert canvas_box is not None
            page.mouse.move(canvas_box["x"] + canvas_box["width"] * 0.65, canvas_box["y"] + canvas_box["height"] * 0.5)

            page.locator("button", has_text="Evidence Comparison").click()
            page.wait_for_selector(".comparison-shell", timeout=5000)

            # 4. Evidence Lab static artifacts & failure-case inspection jump
            page.locator(".mode-tab", has_text="Evidence Lab").click()
            page.wait_for_selector("text=50.43%", timeout=5000)
            page.wait_for_selector("text=97.16%", timeout=5000)
            page.wait_for_selector("button.lab-action-btn:has-text('v221l')", timeout=5000).click()
            page.wait_for_selector(".case-id-large:has-text('v221l')", timeout=5000)

            browser.close()

        httpd.shutdown()

    summary = {
        "static_cases_verified": ok_cases,
        "live_api_disabled_in_static": True,
        "demo_journey_and_lab_verified": True,
        "console_errors": console_errors,
        "page_errors": page_errors,
        "http_failures": http_failures,
    }
    print(json.dumps(summary, indent=2))
    return 1 if (console_errors or page_errors or http_failures) else 0


if __name__ == "__main__":
    raise SystemExit(main())
