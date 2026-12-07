"""Automated Playwright functional & visual QA script for Corcue."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


BASE_URL = "http://127.0.0.1:5173/"


def run_qa(out_dir: Path, stage: str) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    console_errors: list[str] = []
    page_errors: list[str] = []
    failed_requests: list[str] = []
    checks: dict[str, object] = {"stage": stage, "viewports": {}, "functional_tests": {}}

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        page = context.new_page()

        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "response",
            lambda res: failed_requests.append(f"{res.status} {res.url}") if res.status >= 400 else None,
        )

        # 1. Default flagship Challenge CorCue view + 60-second 4-step Guided Tour
        page.set_viewport_size({"width": 1440, "height": 900})
        page.goto(BASE_URL, wait_until="networkidle")
        page.wait_for_selector(".challenge-title", timeout=10000)
        page.wait_for_selector(".guided-60s-band", timeout=8000)
        page.wait_for_selector(".ch-wave-grid canvas", timeout=8000)
        page.wait_for_timeout(450)
        checks["functional_tests"]["dark_logo_loaded"] = page.evaluate(
            "() => { const img = document.querySelector('.brand-mark img'); return Boolean(img && img.complete && img.naturalWidth > 0); }"
        )
        # Walk steps 1 -> 2 -> 3 -> 4 via "Next" button in 4-stage tour
        page.screenshot(path=str(out_dir / f"{stage}_challenge_step1_1440x900.png"))
        for _ in range(3):
            page.locator("button.guided-next-btn").click()
            page.wait_for_timeout(150)
        checks["functional_tests"]["guided_tour_step4_verdict"] = page.locator(".ch-delta-val").nth(1).inner_text()
        page.screenshot(path=str(out_dir / f"{stage}_challenge_corcue_exp_1440x900.png"))

        # Check 1366x768 & 1280x720 laptop viewports too
        page.set_viewport_size({"width": 1366, "height": 768})
        page.wait_for_timeout(200)
        checks["viewports"]["challenge_laptop_1366x768"] = page.evaluate(
            "() => ({scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth})"
        )
        page.screenshot(path=str(out_dir / f"{stage}_challenge_1366x768.png"))
        page.set_viewport_size({"width": 1280, "height": 720})
        page.wait_for_timeout(200)
        checks["viewports"]["challenge_laptop_1280x720"] = page.evaluate(
            "() => ({scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth})"
        )
        page.screenshot(path=str(out_dir / f"{stage}_challenge_laptop_1280x720.png"))
        page.set_viewport_size({"width": 1440, "height": 900})

        # Reset to Step 3 (ECG-Noise failure on v133l) and verify Live Runtime CPU Inference button
        page.locator(".guided-step-card", has_text="3. Model Failure").click()
        page.wait_for_timeout(200)
        page.screenshot(path=str(out_dir / f"{stage}_challenge_corcue_1440x900.png"))
        live_ch_btn = page.locator("button", has_text="Run Live Runtime CPU Inference")
        if live_ch_btn.count() > 0 and not live_ch_btn.first.is_disabled():
            live_ch_btn.first.click()
            page.wait_for_selector(".prov-live", timeout=15000)
            checks["functional_tests"]["challenge_corcue_live_runtime"] = page.locator(".prov-live").inner_text()

        # Check Challenge CorCue 390x844 mobile viewport before jumping to Investigation Workspace
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(250)
        checks["viewports"]["challenge_corcue_mobile_390x844"] = page.evaluate(
            "() => ({scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth})"
        )
        page.screenshot(path=str(out_dir / f"{stage}_challenge_corcue_mobile.png"))

        # 2. Switch to Investigation Workspace & capture 1440x900, 1366x768, 1920x1080, 390x844
        page.set_viewport_size({"width": 1440, "height": 900})
        page.locator(".mode-tab", has_text="Investigation Workspace").click()
        page.wait_for_selector(".queue-item", timeout=10000)
        page.wait_for_timeout(400)
        for name, w, h in [
            ("workspace_1440x900", 1440, 900),
            ("workspace_1366x768", 1366, 768),
            ("workspace_1920x1080", 1920, 1080),
            ("workspace_mobile_390x844", 390, 844),
        ]:
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(350)

            overflow = page.evaluate(
                "() => ({scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth})"
            )
            checks["viewports"][name] = overflow
            page.screenshot(path=str(out_dir / f"{stage}_{name}.png"))

        page.set_viewport_size({"width": 1440, "height": 900})
        page.wait_for_timeout(250)

        # 2. Functional test: Hover crosshair
        canvas_box = page.locator(".channel-canvas-box").first.bounding_box()
        if canvas_box:
            page.mouse.move(canvas_box["x"] + canvas_box["width"] * 0.72, canvas_box["y"] + canvas_box["height"] * 0.5)
            page.wait_for_timeout(150)
            checks["functional_tests"]["crosshair_text"] = page.locator(".crosshair-readout").inner_text()

        # 3. Functional test: Live FastAPI verification button (full 75,000-sample parity) on default case (v579l)
        verify_btn = page.locator("button:has-text('Verify Full 300s (API)')")
        if verify_btn.count() > 0:
            page.wait_for_selector("button:not([disabled]):has-text('Verify Full 300s (API)')", timeout=8000)
            verify_btn.click()
            page.wait_for_selector("text=Live API (300s)", timeout=10000)
            checks["functional_tests"]["live_api_verified"] = True
            checks["functional_tests"]["live_api_75k_provenance"] = (
                page.locator("text=75,000 samples").count() > 0
            )
            use_cached = page.locator("button", has_text="Use Cached")
            if use_cached.count() > 0:
                use_cached.click()
                page.wait_for_selector("text=Cached Replay", timeout=5000)

        # 3b. Rapid async switching across 4-Case Holdout Demo Journey (no stale state mismatch)
        for rid in ("v179l", "a185l", "v221l"):
            page.locator(".demo-journey-pill", has_text=rid).click()
        page.wait_for_selector(".case-id-large:has-text('v221l')", timeout=8000)
        page.wait_for_timeout(300)
        checks["functional_tests"]["rapid_switch_final_record"] = page.locator(".case-id-large").inner_text()
        checks["functional_tests"]["rapid_switch_v221l_score_ok"] = page.locator("text=0.322").count() > 0

        # Return to v579l for Evidence Comparison capture
        page.locator(".demo-journey-pill", has_text="v579l").click()
        page.wait_for_selector(".case-id-large:has-text('v579l')", timeout=5000)
        page.wait_for_timeout(250)

        # 3c. Verify Printable Evidence Passport modal opens cleanly
        passport_btn = page.locator("button", has_text="Evidence Passport")
        if passport_btn.count() > 0:
            passport_btn.first.click()
            page.wait_for_selector(".passport-sheet", timeout=4000)
            checks["functional_tests"]["evidence_passport_rendered"] = True
            page.locator(".passport-toolbar button", has_text="Close").click()
            page.wait_for_timeout(150)

        # 4. Functional test: Evidence Comparison + independent ECG lead selector
        page.locator("button", has_text="Evidence Comparison").click()
        page.wait_for_selector(".comparison-shell", timeout=5000)
        lead_selects = page.locator(".comp-select")
        if lead_selects.count() >= 1:
            opts = lead_selects.first.locator("option").all_text_contents()
            if len(opts) > 1:
                lead_selects.first.select_option(index=1)
                page.wait_for_timeout(200)
            checks["functional_tests"]["comparison_ecg_leads"] = opts
        page.wait_for_timeout(300)
        page.screenshot(path=str(out_dir / f"{stage}_evidence_comparison.png"))
        checks["functional_tests"]["evidence_comparison_rendered"] = True

        # Switch back to Multisignal Strips & 10s window
        page.locator("button", has_text="Multisignal Strips").click()
        page.locator("button", has_text="10s").click()
        page.wait_for_timeout(200)

        # 5. Functional test: Keyboard navigation in queue & Uncertain Case (a185l)
        insuff_option = page.locator(".queue-item", has_text="a185l")
        if insuff_option.count() > 0:
            insuff_option.first.click()
            page.wait_for_timeout(450)
            page.screenshot(path=str(out_dir / f"{stage}_uncertain_case_a185l.png"))

        # Test empty filter state & clear
        search = page.locator(".queue-input")
        search.fill("NONEXISTENT_ID")
        page.wait_for_timeout(150)
        checks["functional_tests"]["empty_state_visible"] = (
            page.locator("text=No recorded cases match current filters.").count() > 0
        )
        search.fill("")
        page.wait_for_timeout(150)

        # Test ArrowDown keyboard navigation
        ql = page.locator(".queue-list")
        ql.focus()
        page.keyboard.press("ArrowDown")
        page.wait_for_timeout(250)
        checks["functional_tests"]["keyboard_next_record"] = page.locator(".case-id-large").inner_text()

        # 6. Evidence Lab checks across all 5 progressive tabs & navigation back to Workspace
        page.locator(".mode-tab", has_text="Evidence Lab").click()
        page.wait_for_selector(".lab-title", timeout=10000)
        page.wait_for_timeout(400)
        checks["functional_tests"]["light_logo_loaded"] = page.evaluate(
            "() => { const img = document.querySelector('.brand-mark img'); return Boolean(img && img.complete && img.naturalWidth > 0); }"
        )
        checks["functional_tests"]["stat_supp_rendered"] = (
            page.locator("#sec-stats", has_text="+24.82 pp").count() > 0
        )
        page.screenshot(path=str(out_dir / f"{stage}_evidence_lab_top.png"))

        page.locator(".lab-tab-btn", has_text="External VTaC").click()
        page.wait_for_selector("#sec-external", timeout=5000)
        page.wait_for_timeout(200)
        page.screenshot(path=str(out_dir / f"{stage}_evidence_lab_external.png"))

        page.locator(".lab-tab-btn", has_text="Calibration").click()
        page.wait_for_selector("#sec-calibration", timeout=5000)
        page.wait_for_timeout(200)
        checks["functional_tests"]["calibration_curve_rendered"] = (
            page.locator("#sec-calibration", has_text="0.1658").count() > 0
        )
        page.screenshot(path=str(out_dir / f"{stage}_evidence_lab_stats.png"))

        page.locator(".lab-tab-btn", has_text="Ablation").click()
        page.wait_for_selector("#sec-repro", timeout=5000)
        page.wait_for_timeout(200)
        checks["functional_tests"]["redteam_repro_rendered"] = (
            page.locator("#sec-repro", has_text="36 real records").count() > 0
            and page.locator("#sec-repro", has_text="375/375 identical").count() > 0
        )
        page.screenshot(path=str(out_dir / f"{stage}_evidence_lab_repro.png"))

        page.locator(".lab-tab-btn", has_text="Failure Atlas").click()
        page.wait_for_selector("#sec-atlas", timeout=5000)
        page.wait_for_timeout(250)
        page.screenshot(path=str(out_dir / f"{stage}_evidence_lab_failure.png"))

        # Mobile Evidence Lab check
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(250)
        checks["viewports"]["evidence_lab_mobile_390x844"] = page.evaluate(
            "() => ({scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth})"
        )
        page.screenshot(path=str(out_dir / f"{stage}_evidence_lab_mobile.png"))

        # Navigate from Failure Atlas card back to Workspace
        page.set_viewport_size({"width": 1440, "height": 900})
        inspect_btn = page.locator(".atlas-case-card button.lab-action-btn")
        if inspect_btn.count() > 0:
            inspect_btn.first.click()
            page.wait_for_selector(".case-id-large", timeout=5000)
            page.wait_for_timeout(350)
            checks["functional_tests"]["failure_link_navigated_to"] = page.locator(".case-id-large").inner_text()

        # Offline API notice check in isolated context (jump into Investigation Workspace)
        offline_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        offline_page = offline_ctx.new_page()
        offline_page.route("**/api/v1/**", lambda route: route.abort())
        offline_page.goto(BASE_URL, wait_until="domcontentloaded")
        offline_page.wait_for_selector(".prov-static", timeout=8000)
        offline_page.locator(".mode-tab", has_text="Investigation Workspace").click()
        offline_page.wait_for_selector(".offline-notice", timeout=8000)
        checks["functional_tests"]["offline_notice_visible"] = offline_page.locator(".offline-notice").inner_text()
        offline_ctx.close()

        browser.close()

    checks["console_errors"] = console_errors
    checks["page_errors"] = page_errors
    checks["failed_requests"] = failed_requests
    (out_dir / f"{stage}_qa_summary.json").write_text(json.dumps(checks, indent=2), encoding="utf-8")
    print(json.dumps(checks, indent=2))
    return 1 if (console_errors or page_errors or failed_requests) else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", default="reports/screenshots")
    parser.add_argument("--stage", default="pass1")
    args = parser.parse_args()
    raise SystemExit(run_qa(Path(args.out_dir), args.stage))
