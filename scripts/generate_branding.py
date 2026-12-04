"""Generate crisp Corcue vector (SVG) and raster (PNG) brand assets.

Identity motif: Two independent physiological evidence rails (electrical green
#2EE59D / #0F766E and mechanical cyan #38BDF8 / #0369A1) converging on a
vertical alignment cursor with an amber verification node (#F59E0B).
Strictly avoids heartbeats, shields, medical crosses, sparkles, or gradients.
"""

from __future__ import annotations

from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
BRAND_DIR = ROOT / "branding"
PUBLIC_DIR = ROOT / "frontend" / "public"


ICON_DARK_SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="8" fill="#090D12"/>
  <rect x="4" y="4" width="56" height="56" rx="6" stroke="#2C3A4E" stroke-width="2"/>
  <line x1="13" y1="23" x2="38" y2="23" stroke="#2EE59D" stroke-width="5.5" stroke-linecap="square"/>
  <line x1="13" y1="41" x2="38" y2="41" stroke="#38BDF8" stroke-width="5.5" stroke-linecap="square"/>
  <line x1="45" y1="15" x2="45" y2="49" stroke="#EEF3F8" stroke-width="4.5" stroke-linecap="square"/>
  <circle cx="45" cy="32" r="5.5" fill="#F59E0B"/>
</svg>
"""

FAVICON_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="10" fill="#090D12"/>
  <rect x="3" y="3" width="58" height="58" rx="8" stroke="#2C3A4E" stroke-width="2.5"/>
  <line x1="13" y1="23" x2="38" y2="23" stroke="#2EE59D" stroke-width="6" stroke-linecap="square"/>
  <line x1="13" y1="41" x2="38" y2="41" stroke="#38BDF8" stroke-width="6" stroke-linecap="square"/>
  <line x1="45" y1="15" x2="45" y2="49" stroke="#EEF3F8" stroke-width="5" stroke-linecap="square"/>
  <circle cx="45" cy="32" r="5.8" fill="#F59E0B"/>
</svg>
"""

LOGO_DARK_SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="960" height="240" viewBox="0 0 480 120" fill="none">
  <rect width="480" height="120" fill="#090D12"/>
  <g transform="translate(24,22)">
    <rect x="2" y="2" width="72" height="72" rx="7" fill="#0F151D" stroke="#2C3A4E" stroke-width="2.4"/>
    <line x1="14" y1="27" x2="44" y2="27" stroke="#2EE59D" stroke-width="6" stroke-linecap="square"/>
    <line x1="14" y1="49" x2="44" y2="49" stroke="#38BDF8" stroke-width="6" stroke-linecap="square"/>
    <line x1="53" y1="17" x2="53" y2="59" stroke="#EEF3F8" stroke-width="5" stroke-linecap="square"/>
    <circle cx="53" cy="38" r="6" fill="#F59E0B"/>
  </g>
  <text x="116" y="67" fill="#EEF3F8" font-family="IBM Plex Sans, Segoe UI, sans-serif" font-size="44" font-weight="700" letter-spacing="-0.8">Corcue</text>
  <text x="118" y="92" fill="#98A6B8" font-family="IBM Plex Mono, Consolas, monospace" font-size="13.5" font-weight="500" letter-spacing="0.4">SECONDARY ICU ALARM EVIDENCE</text>
</svg>
"""

LOGO_LIGHT_SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="960" height="240" viewBox="0 0 480 120" fill="none">
  <rect width="480" height="120" fill="#F6F4EF"/>
  <g transform="translate(24,22)">
    <rect x="2" y="2" width="72" height="72" rx="7" fill="#FFFFFF" stroke="#C6D0DC" stroke-width="2.4"/>
    <line x1="14" y1="27" x2="44" y2="27" stroke="#0F766E" stroke-width="6" stroke-linecap="square"/>
    <line x1="14" y1="49" x2="44" y2="49" stroke="#0F4C81" stroke-width="6" stroke-linecap="square"/>
    <line x1="53" y1="17" x2="53" y2="59" stroke="#151921" stroke-width="5" stroke-linecap="square"/>
    <circle cx="53" cy="38" r="6" fill="#D97706"/>
  </g>
  <text x="116" y="67" fill="#151921" font-family="Source Serif 4, Georgia, serif" font-size="44" font-weight="600" letter-spacing="-0.6">Corcue</text>
  <text x="118" y="92" fill="#475261" font-family="IBM Plex Mono, Consolas, monospace" font-size="13.5" font-weight="500" letter-spacing="0.4">SECONDARY ICU ALARM EVIDENCE</text>
</svg>
"""

THUMBNAIL_SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" fill="none">
  <rect width="1280" height="720" fill="#090D12"/>
  <rect x="36" y="36" width="1208" height="648" rx="6" fill="#0F151D" stroke="#2C3B4F" stroke-width="2"/>

  <!-- Subtle clinical calibration grid on right signal panel -->
  <rect x="640" y="96" width="548" height="440" rx="4" fill="#080C10" stroke="#1E2836" stroke-width="1.5"/>
  <line x1="777" y1="96" x2="777" y2="536" stroke="#16202C" stroke-width="1"/>
  <line x1="914" y1="96" x2="914" y2="536" stroke="#16202C" stroke-width="1"/>
  <line x1="1051" y1="96" x2="1051" y2="536" stroke="#16202C" stroke-width="1"/>
  <line x1="640" y1="240" x2="1188" y2="240" stroke="#16202C" stroke-width="1"/>
  <line x1="640" y1="392" x2="1188" y2="392" stroke="#16202C" stroke-width="1"/>

  <!-- Top signal track: Electrical channel schematic step blocks -->
  <text x="664" y="132" fill="#2EE59D" font-family="IBM Plex Mono, monospace" font-size="15" font-weight="600">CH 01 · ELECTRICAL (ECG II / V)</text>
  <line x1="664" y1="184" x2="1040" y2="184" stroke="#2EE59D" stroke-width="4"/>
  <rect x="1040" y="148" width="120" height="72" fill="#2EE59D" fill-opacity="0.12" stroke="#2EE59D" stroke-width="2"/>

  <!-- Bottom signal track: Independent Mechanical channel schematic -->
  <text x="664" y="330" fill="#38BDF8" font-family="IBM Plex Mono, monospace" font-size="15" font-weight="600">CH 02 · INDEPENDENT MECHANICAL (ABP / PLETH)</text>
  <line x1="664" y1="382" x2="1040" y2="382" stroke="#38BDF8" stroke-width="4"/>
  <rect x="1040" y="346" width="120" height="72" fill="#38BDF8" fill-opacity="0.12" stroke="#38BDF8" stroke-width="2"/>

  <!-- Pre-alarm onset alignment marker -->
  <line x1="1040" y1="112" x2="1040" y2="518" stroke="#F59E0B" stroke-width="2.5" stroke-dasharray="6 4"/>
  <circle cx="1040" cy="184" r="6" fill="#F59E0B"/>
  <circle cx="1040" cy="382" r="6" fill="#F59E0B"/>
  <text x="1050" y="492" fill="#FBBF24" font-family="IBM Plex Mono, monospace" font-size="14" font-weight="600">ALARM ONSET [290-300s]</text>

  <!-- Bottom status pills inside right frame -->
  <rect x="664" y="458" width="166" height="44" rx="3" fill="#10B981" fill-opacity="0.14" stroke="#34D399"/>
  <text x="684" y="485" fill="#34D399" font-family="IBM Plex Sans, sans-serif" font-size="15" font-weight="600">Corroborating</text>
  <rect x="844" y="458" width="174" height="44" rx="3" fill="#F59E0B" fill-opacity="0.14" stroke="#FBBF24"/>
  <text x="862" y="485" fill="#FBBF24" font-family="IBM Plex Sans, sans-serif" font-size="15" font-weight="600">Discordant Review</text>

  <!-- Left Title Block -->
  <g transform="translate(84,104)">
    <rect x="2" y="2" width="84" height="84" rx="8" fill="#090D12" stroke="#2C3B4F" stroke-width="2.5"/>
    <line x1="17" y1="31" x2="52" y2="31" stroke="#2EE59D" stroke-width="7" stroke-linecap="square"/>
    <line x1="17" y1="57" x2="52" y2="57" stroke="#38BDF8" stroke-width="7" stroke-linecap="square"/>
    <line x1="62" y1="20" x2="62" y2="68" stroke="#EEF3F8" stroke-width="6" stroke-linecap="square"/>
    <circle cx="62" cy="44" r="7" fill="#F59E0B"/>
  </g>
  <text x="84" y="276" fill="#EEF3F8" font-family="IBM Plex Sans, Segoe UI, sans-serif" font-size="72" font-weight="700" letter-spacing="-1.5">Corcue</text>
  <text x="84" y="330" fill="#B2BFCE" font-family="IBM Plex Sans, Segoe UI, sans-serif" font-size="25" font-weight="500">Vendor-Neutral Secondary Evidence</text>
  <text x="84" y="366" fill="#B2BFCE" font-family="IBM Plex Sans, Segoe UI, sans-serif" font-size="25" font-weight="500">Verification for Critical ICU Alarms</text>

  <rect x="84" y="418" width="496" height="2" fill="#2C3B4F"/>
  <text x="84" y="462" fill="#34D399" font-family="IBM Plex Mono, monospace" font-size="18" font-weight="600">NEVER SUPPRESSES BEDSIDE ALARMS</text>
  <text x="84" y="498" fill="#98A6B8" font-family="IBM Plex Mono, monospace" font-size="14.5">PhysioNet Challenge 2015 Holdout (n=375, 250 Hz)</text>
  <text x="84" y="528" fill="#98A6B8" font-family="IBM Plex Mono, monospace" font-size="14.5">50.43% False-Alarm Spec · 97.16% Sens · AUROC 0.926</text>

  <!-- Footer Strip -->
  <rect x="84" y="576" width="1104" height="58" rx="3" fill="#151D28" stroke="#2C3B4F"/>
  <text x="108" y="611" fill="#FBBF24" font-family="IBM Plex Mono, monospace" font-size="15" font-weight="600">RESEARCH PROTOTYPE · NOT CLINICALLY VALIDATED · PRE-ALARM BOUNDARY &lt;= 300.0s</text>
</svg>
"""


def main() -> int:
    BRAND_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

    svg_outputs = {
        BRAND_DIR / "corcue-icon.svg": ICON_DARK_SVG,
        BRAND_DIR / "corcue-logo-dark.svg": LOGO_DARK_SVG,
        BRAND_DIR / "corcue-logo-light.svg": LOGO_LIGHT_SVG,
        BRAND_DIR / "corcue-devpost-thumbnail.svg": THUMBNAIL_SVG,
        PUBLIC_DIR / "favicon.svg": FAVICON_SVG,
    }
    for path, content in svg_outputs.items():
        path.write_text(content, encoding="utf-8")

    # Render crisp raster PNG assets from exact SVG sources via headless Chromium
    renders = [
        (BRAND_DIR / "corcue-icon.svg", BRAND_DIR / "corcue-icon-1024.png", 1024, 1024),
        (BRAND_DIR / "corcue-logo-dark.svg", BRAND_DIR / "corcue-logo-dark.png", 960, 240),
        (BRAND_DIR / "corcue-logo-light.svg", BRAND_DIR / "corcue-logo-light.png", 960, 240),
        (BRAND_DIR / "corcue-devpost-thumbnail.svg", BRAND_DIR / "corcue-devpost-thumbnail.png", 1280, 720),
    ]

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        for src_svg, dst_png, w, h in renders:
            page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
            page.set_content(
                f"<html><body style='margin:0;padding:0;overflow:hidden'>{src_svg.read_text(encoding='utf-8')}</body></html>"
            )
            page.locator("svg").screenshot(path=str(dst_png))
            page.close()
        browser.close()

    guide = """# Corcue Visual Identity & Brand Assets

- **Concept:** Two independent physiological evidence rails — Electrical (`ECG`, green `#2EE59D` / `#0F766E`) and Independent Mechanical Perfusion (`ABP`/`PLETH`, cyan `#38BDF8` / `#0F4C81`) — converging onto an ANSI/AAMI alignment reticle (`#F59E0B`).
- **Strict Restraint:** Zero ECG heartbeat clichés, shields, medical crosses, AI sparkles, or gradients.
- **Files:**
  - `corcue-icon.svg` & `corcue-icon-1024.png` (1024x1024 square icon)
  - `corcue-logo-dark.svg` & `corcue-logo-dark.png` (dark telemetry header lockup)
  - `corcue-logo-light.svg` & `corcue-logo-light.png` (light editorial lockup)
  - `corcue-devpost-thumbnail.svg` & `corcue-devpost-thumbnail.png` (1280x720 16:9 Devpost cover concept)
  - `../frontend/public/favicon.svg` (browser favicon)
"""
    (BRAND_DIR / "BRAND_GUIDE.md").write_text(guide, encoding="utf-8")
    print(f"Generated {len(svg_outputs)} SVG files and {len(renders)} PNG renders in {BRAND_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
