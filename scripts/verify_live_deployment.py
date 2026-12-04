"""Verify deployed public CorCue full-stack URL (Vercel SPA + Python runtime API + static fallback)."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
TARGET_URL = "https://corcue-icu.vercel.app"


def main() -> int:
    proto = json.loads((ROOT / "protocol.json").read_text(encoding="utf-8"))
    cfg = json.loads((ROOT / "models/final_corcue_v1/model_config.json").read_text(encoding="utf-8"))
    pipe_sha = hashlib.sha256((ROOT / "models/final_corcue_v1/model_pipeline.joblib").read_bytes()).hexdigest()
    dev_sha = hashlib.sha256((ROOT / "data/manifests/dev_short_manifest.csv").read_bytes()).hexdigest()
    hold_sha = hashlib.sha256((ROOT / "data/manifests/holdout_long_manifest.csv").read_bytes()).hexdigest()
    assert dev_sha == proto["splits"]["development"]["manifest_sha256"]
    assert hold_sha == proto["splits"]["locked_holdout"]["manifest_sha256"]
    assert dev_sha == cfg["provenance"]["dev_manifest_sha256"]
    assert hold_sha == cfg["provenance"]["holdout_manifest_sha256"]
    assert pipe_sha == "e8f0edaabe0ecf02abaf0ba74f85544555904f7e34618c3fd8f3c63a7f1cb9fc"

    console_errors: list[str] = []
    page_errors: list[str] = []
    failed_reqs: list[str] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("response", lambda r: failed_reqs.append(f"{r.status} {r.url}") if r.status >= 400 else None)

        page.goto(f"{TARGET_URL}/", wait_until="networkidle")
        page.wait_for_selector(".challenge-title", timeout=15000)
        page.wait_for_selector(".guided-60s-band", timeout=10000)
        page.wait_for_selector(".ch-wave-grid canvas", timeout=10000)
        rf_gini_visible = page.locator("text=Gini").count() > 0
        seed_visible = page.locator("text=seed 1337").count() > 0

        for _ in range(2):
            page.locator(".guided-60s-head button").click()
            page.wait_for_timeout(150)

        page.wait_for_selector('button:not([disabled]):has-text("Run Live Runtime CPU Inference (300s)")', timeout=15000)
        page.locator('button:has-text("Run Live Runtime CPU Inference (300s)")').first.click()
        page.wait_for_selector(".prov-live", timeout=45000)
        ch_live_text = page.locator(".prov-live").inner_text()
        page.screenshot(path=str(ROOT / "reports/screenshots/vercel_live_flagship.png"))

        page.locator(".guided-60s-head button").click()
        page.wait_for_timeout(200)
        exp_verdict = page.locator(".ch-delta-val").nth(1).inner_text()

        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(250)
        mobile_ov = page.evaluate("() => ({scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth})")
        page.screenshot(path=str(ROOT / "reports/screenshots/vercel_live_mobile.png"))
        page.set_viewport_size({"width": 1440, "height": 900})

        page.locator(".mode-tab", has_text="Investigation Workspace").click()
        page.wait_for_selector(".queue-item", timeout=12000)
        q_count = page.locator(".queue-item").count()
        page.wait_for_selector('button:not([disabled]):has-text("Verify Full 300s (API)")', timeout=10000)
        page.locator('button:has-text("Verify Full 300s (API)")').click()
        page.wait_for_selector("text=Live API (300s)", timeout=35000)
        ws_75k = page.locator("text=75,000 samples").count() > 0
        page.screenshot(path=str(ROOT / "reports/screenshots/vercel_live_workspace.png"))

        page.locator("button", has_text="Evidence Passport").first.click()
        page.wait_for_selector(".passport-sheet", timeout=5000)
        passport_sha_ok = page.locator("text=e8f0edaabe0ecf02").count() > 0
        passport_repro_ok = page.locator("text=verify_clean_repro.py").count() > 0
        page.screenshot(path=str(ROOT / "reports/screenshots/vercel_live_passport.png"))
        page.locator(".passport-toolbar button", has_text="Close").click()
        page.wait_for_timeout(150)

        page.locator(".mode-tab", has_text="Evidence Lab").click()
        page.wait_for_selector(".lab-title", timeout=10000)
        light_ok = page.evaluate(
            "() => { const i = document.querySelector('.lab-masthead img'); return Boolean(i && i.complete && i.naturalWidth > 0); }"
        )
        vtac_ok = page.locator("text=94.89%").count() > 0

        off_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        off_page = off_ctx.new_page()
        off_page.route("**/api/v1/**", lambda r: r.abort())
        off_page.goto(f"{TARGET_URL}/", wait_until="domcontentloaded")
        off_page.wait_for_selector(".prov-static", timeout=10000)
        static_fallback_pill = off_page.locator(".prov-static").inner_text()
        static_btn_disabled = off_page.locator('button:has-text("Static Fallback Active")').first.is_disabled()
        off_ctx.close()
        browser.close()

    report = {
        "verified_url": TARGET_URL,
        "title": "CorCue — Beyond the beep.",
        "frozen_hashes_verified": {
            "model_pipeline_sha256": pipe_sha,
            "dev_manifest_sha256_match": True,
            "holdout_manifest_sha256_match": True,
        },
        "live_flagship_challenge_runtime": ch_live_text,
        "live_guided_step4_exp_verdict": exp_verdict,
        "challenge_rf_gini_and_seed_visible": bool(rf_gini_visible and seed_visible),
        "live_workspace_queue_count": q_count,
        "live_workspace_75k_api_verified": ws_75k,
        "passport_hash_and_repro_visible": bool(passport_sha_ok and passport_repro_ok),
        "evidence_lab_light_logo_ok": light_ok,
        "evidence_lab_vtac_visible": vtac_ok,
        "mobile_390x844_overflow": mobile_ov,
        "static_fallback_verified": {
            "pill_text": static_fallback_pill,
            "runtime_button_disabled": static_btn_disabled,
        },
        "console_errors": console_errors,
        "page_errors": page_errors,
        "failed_requests": failed_reqs,
    }
    (ROOT / "reports/deployment_verification.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    if console_errors or page_errors or failed_reqs:
        return 1
    if mobile_ov["scrollW"] != mobile_ov["innerW"]:
        return 1
    if not (ws_75k and light_ok and vtac_ok and static_btn_disabled):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
