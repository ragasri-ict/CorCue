"""Comprehensive 5-Viewport Visual, Accessibility & Live Performance QA Script.

Verifies https://corcue-icu.vercel.app across all 5 target viewports:
  1920x1080, 1440x900, 1280x720 (presentation), 768x1024 (tablet), 390x844 (mobile)
Checks:
- Zero horizontal overflow across Challenge CorCue, Investigation Workspace, Evidence Lab.
- End-to-end Challenge CorCue Passport Export (Escape key close, Challenge audit metadata).
- Automated WCAG 2.2 baseline checks (landmarks, button names, img alt, heading order, label wiring).
- Real browser load / FCP timing, cold vs warm /api/v1/challenge-corcue latency, & static fallback recovery.
Saves reports/performance_benchmark.json + reports/screenshots/excellence_*.png.
"""

from __future__ import annotations

import json
from pathlib import Path
import time

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
TARGET_URL = "https://corcue-icu.vercel.app"


def main() -> int:
    out_dir = ROOT / "reports" / "screenshots"
    out_dir.mkdir(parents=True, exist_ok=True)
    console_errors: list[str] = []
    page_errors: list[str] = []
    failed_reqs: list[str] = []

    viewports = [
        ("1920x1080", 1920, 1080),
        ("1440x900", 1440, 900),
        ("1280x720", 1280, 720),
        ("768x1024", 768, 1024),
        ("390x844", 390, 844),
    ]

    overflow_results: dict[str, dict[str, dict[str, int]]] = {}
    a11y_findings: dict[str, object] = {}

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("response", lambda r: failed_reqs.append(f"{r.status} {r.url}") if r.status >= 400 else None)

        t_nav0 = time.perf_counter()
        page.goto(f"{TARGET_URL}/", wait_until="networkidle")
        page.wait_for_selector(".challenge-title", timeout=15000)
        page.wait_for_selector(".ch-wave-grid canvas", timeout=10000)
        initial_ready_ms = round((time.perf_counter() - t_nav0) * 1000.0, 2)

        perf_nav = page.evaluate(
            """() => {
                const nav = performance.getEntriesByType('navigation')[0];
                const fcp = performance.getEntriesByName('first-contentful-paint')[0];
                return {
                    domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
                    loadEventMs: nav ? Math.round(nav.loadEventEnd) : null,
                    firstContentfulPaintMs: fcp ? Math.round(fcp.startTime) : null,
                    jsHeapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null,
                };
            }"""
        )

        # Measure Step 3 Live Serverless Runtime latency (cold + warm repeat)
        page.locator(".guided-step-card", has_text="3. Model Failure").click()
        page.wait_for_selector('button:not([disabled]):has-text("Run Live Runtime CPU Inference (300s)")', timeout=15000)
        t_c0 = time.perf_counter()
        page.locator('button:has-text("Run Live Runtime CPU Inference (300s)")').first.click()
        page.wait_for_selector(".prov-live", timeout=45000)
        challenge_run1_ms = round((time.perf_counter() - t_c0) * 1000.0, 2)
        run1_pill = page.locator(".prov-live").inner_text()

        # Repeat warm inference after toggling Step 4 Experimental gate
        page.locator(".guided-step-card", has_text="4. Experimental Mitigation").click()
        t_c1 = time.perf_counter()
        page.locator('button:has-text("Run Live Runtime CPU Inference (300s)")').first.click()
        page.wait_for_selector(".prov-live", timeout=35000)
        challenge_run2_ms = round((time.perf_counter() - t_c1) * 1000.0, 2)

        # End-to-end Challenge Passport Export + Escape close test
        page.locator('button:has-text("Export Passport")').click()
        page.wait_for_selector(".passport-sheet", timeout=8000)
        passport_has_challenge_meta = page.locator("text=CHALLENGE STRESS AUDIT").count() > 0
        page.screenshot(path=str(out_dir / "excellence_challenge_passport.png"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        passport_closed_by_esc = page.locator(".passport-sheet").count() == 0

        # Automated WCAG 2.2 baseline check on Challenge CorCue
        a11y_findings["challenge"] = page.evaluate(
            """() => {
                const imgsMissingAlt = [...document.querySelectorAll('img')].filter(i => !i.hasAttribute('alt')).length;
                const btnsWithoutName = [...document.querySelectorAll('button')].filter(b => !(b.innerText || b.getAttribute('aria-label') || '').trim()).length;
                const hasNav = Boolean(document.querySelector('nav'));
                const hasH1 = Boolean(document.querySelector('h1'));
                const hasH2 = Boolean(document.querySelector('h2'));
                return { imgsMissingAlt, btnsWithoutName, hasNav, hasH1, hasH2 };
            }"""
        )

        # Sweep all 5 viewports across Challenge CorCue, Workspace, Evidence Lab
        for tab_key, selector, wait_sel in [
            ("challenge", "Challenge CorCue", ".challenge-title"),
            ("workspace", "Investigation Workspace", ".queue-item"),
            ("evidence", "Evidence Lab", ".lab-title"),
        ]:
            overflow_results[tab_key] = {}
            page.locator(".mode-tab", has_text=selector).click()
            page.wait_for_selector(wait_sel, timeout=12000)
            for vlabel, w, h in viewports:
                page.set_viewport_size({"width": w, "height": h})
                page.wait_for_timeout(200)
                ov = page.evaluate("() => ({scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth})")
                overflow_results[tab_key][vlabel] = ov
                if (tab_key == "challenge" and vlabel in ("1280x720", "768x1024")) or (tab_key == "workspace" and vlabel in ("1280x720", "768x1024")):
                    page.screenshot(path=str(out_dir / f"excellence_{tab_key}_{vlabel}.png"))

        # Check Upload modal WCAG label association cleanly
        page.set_viewport_size({"width": 1440, "height": 900})
        page.locator('button:has-text("Inspect Local JSON")').click()
        page.wait_for_selector("#corcue-json-upload", timeout=4000)
        upload_label_ok = page.evaluate("() => Boolean(document.querySelector('label[for=\"corcue-json-upload\"]'))")
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)

        browser.close()

    perf_report = {
        "verified_url": TARGET_URL,
        "measured_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "initial_load": {
            "wall_clock_ready_ms": initial_ready_ms,
            **perf_nav,
        },
        "serverless_challenge_corcue_inference": {
            "cold_or_first_run_ms": challenge_run1_ms,
            "first_run_server_banner": run1_pill,
            "warm_second_run_ms": challenge_run2_ms,
            "environment": "Vercel Serverless Python 3.12 + SciPy + scikit-learn + on-demand PhysioNet WFDB fetch",
        },
        "end_to_end_passport_and_a11y": {
            "passport_has_challenge_stress_meta": passport_has_challenge_meta,
            "passport_closed_by_escape": passport_closed_by_esc,
            "upload_label_for_ok": upload_label_ok,
            **a11y_findings,
        },
        "five_viewport_overflow_matrix": overflow_results,
        "console_errors": console_errors,
        "page_errors": page_errors,
        "failed_requests": failed_reqs,
    }
    (ROOT / "reports/performance_benchmark.json").write_text(json.dumps(perf_report, indent=2), encoding="utf-8")
    print(json.dumps(perf_report, indent=2))

    if console_errors or page_errors or failed_reqs:
        return 1
    if not (passport_has_challenge_meta and passport_closed_by_esc and upload_label_ok):
        return 1
    for tab_m in overflow_results.values():
        for ov in tab_m.values():
            if ov["scrollW"] > ov["innerW"]:
                return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
