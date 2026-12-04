"""Generate exact brand derivatives from `branding/corcue-approved-logo.png`.

Preserves 100% of the approved C/Q cardiac monogram geometry, ECG motif,
typography, and proportions (#780C1D deep maroon + #1D1B1B carbon black).
Replaces legacy pre-approval raster/vector brand placeholders across
`branding/` and `frontend/public/`.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BRAND_DIR = ROOT / "branding"
PUBLIC_DIR = ROOT / "frontend" / "public"
APPROVED_PNG = BRAND_DIR / "corcue-approved-logo.png"

MAROON_HEX = "#780C1D"
MAROON_DARK_SURFACE_HEX = "#B8253B"  # Hue-matched high-contrast tint for #09090B dark backgrounds
BLACK_HEX = "#1D1B1B"


def _extract_clean_rgba(src_path: Path) -> Image.Image:
    """Remove near-white matte cleanly with un-premultiplied alpha to avoid halos."""
    arr = np.array(Image.open(src_path).convert("RGBA"), dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Estimate paper background (~254, 254, 254)
    bg = np.array([254.0, 254.0, 254.0], dtype=np.float32)
    dist = np.sqrt(((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2) / 3.0)

    # Smooth alpha ramp across anti-aliased fringes
    alpha = np.clip((dist - 5.5) / 32.0, 0.0, 1.0)

    # Un-premultiply color against white matte cleanly
    a_safe = np.maximum(alpha, 0.12)
    out = np.zeros_like(arr)
    for c in range(3):
        fg = (arr[:, :, c] - (1.0 - alpha) * bg[c]) / a_safe
        out[:, :, c] = np.clip(fg, 0.0, 255.0)
    out[:, :, 3] = np.round(alpha * 255.0)
    out[alpha <= 0.01, :3] = 0.0
    return Image.fromarray(out.astype(np.uint8), mode="RGBA")


def _make_dark_variant(rgba_im: Image.Image) -> Image.Image:
    """Invert carbon-black pixels (#1D1B1B) to bone #F3F0EE and lift maroon for legibility on dark bg."""
    arr = np.array(rgba_im, dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    is_maroon = (r - np.maximum(g, b)) > 30.0
    out = arr.copy()

    # Carbon-black strokes -> clean crisp alabaster (#F4F1EF)
    neutral_mask = (~is_maroon) & (a > 0)
    lum = (r + g + b) / (3.0 * 255.0)
    inv_l = np.clip(1.0 - lum, 0.0, 1.0)
    out[neutral_mask, 0] = 244.0 * (0.25 + 0.75 * inv_l[neutral_mask])
    out[neutral_mask, 1] = 241.0 * (0.25 + 0.75 * inv_l[neutral_mask])
    out[neutral_mask, 2] = 239.0 * (0.25 + 0.75 * inv_l[neutral_mask])

    # Deep maroon #780C1D -> crisp legible dark-ground maroon (#C1273E) keeping exact hue character
    m_mask = is_maroon & (a > 0)
    out[m_mask, 0] = np.clip(r[m_mask] * 1.58, 0, 220)
    out[m_mask, 1] = np.clip(g[m_mask] * 2.40 + 8.0, 0, 62)
    out[m_mask, 2] = np.clip(b[m_mask] * 2.10 + 12.0, 0, 82)
    return Image.fromarray(out.astype(np.uint8), mode="RGBA")


def _crop_tight(im: Image.Image, box: tuple[int, int, int, int], pad: int = 16) -> Image.Image:
    sub = im.crop(box)
    alpha = np.array(sub)[:, :, 3]
    ys, xs = np.where(alpha > 8)
    if len(xs) == 0:
        return sub
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(sub.width, int(xs.max()) + pad + 1)
    y1 = min(sub.height, int(ys.max()) + pad + 1)
    return sub.crop((x0, y0, x1, y1))


def _square_canvas(im: Image.Image, size: int, bg_rgba: tuple[int, int, int, int], pad_ratio: float = 0.14) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), bg_rgba)
    target = int(size * (1.0 - 2.0 * pad_ratio))
    scale = min(target / im.width, target / im.height)
    nw, nh = max(1, int(round(im.width * scale))), max(1, int(round(im.height * scale)))
    resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.paste(resized, ((size - nw) // 2, (size - nh) // 2), resized)
    return canvas


def _load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in candidates:
        p = Path(path)
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def _compose_cover(
    out_path: Path,
    width: int,
    height: int,
    monogram_dark: Image.Image,
    logo_dark: Image.Image,
    minimal_mode: bool = True,
) -> None:
    """Compose architectural competition cover using real v579l telemetry + approved CorCue lockup."""
    base = Image.new("RGBA", (width, height), (10, 10, 12, 255))
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)

    # Load genuine pre-alarm telemetry from locked holdout case v579l (never synthetic waves)
    v579 = json.loads((PUBLIC_DIR / "data" / "cases" / "v579l.json").read_text(encoding="utf-8"))
    lead_ii = [float(x) for x in v579["channels"][0]["samples"][-3750:] if x is not None]
    abp = [float(x) for x in v579["channels"][2]["samples"][-3750:] if x is not None]

    # Telemetry panel on right half ([285, 300]s, onset bay at [290, 300]s = trailing 2/3)
    gx0 = int(width * 0.45)
    gx1 = int(width * 0.945)
    gy0 = int(height * 0.13)
    gy1 = int(height * 0.87)
    gw = gx1 - gx0
    gh = gy1 - gy0
    mid_y = gy0 + gh // 2
    onset_x = gx0 + int(gw * (5.0 / 15.0))

    # Bay container fill + subtle [290, 300]s deep-maroon onset alpha wash
    odraw.rectangle([gx0, gy0, gx1, gy1], fill=(15, 16, 20, 255), outline=(44, 44, 52, 255), width=2)
    odraw.rectangle([onset_x, gy0 + 1, gx1 - 1, gy1 - 1], fill=(120, 12, 29, 34))

    for frac in (0.167, 0.333, 0.5, 0.667, 0.833):
        xv = int(gx0 + gw * frac)
        odraw.line([(xv, gy0 + 1), (xv, gy1 - 1)], fill=(30, 32, 38, 255), width=1)
    odraw.line([(gx0 + 1, mid_y), (gx1 - 1, mid_y)], fill=(46, 46, 54, 255), width=1)
    odraw.line([(onset_x, gy0), (onset_x, gy1)], fill=(193, 39, 62, 185), width=2)

    def _plot_series(vals: list[float], top_y: int, box_h: int, color: tuple[int, int, int, int]) -> None:
        arr = np.array(vals, dtype=np.float32)
        vmin, vmax = float(arr.min()), float(arr.max())
        span = max(vmax - vmin, 1e-3)
        pad_px = int(box_h * 0.16)
        pts = []
        n = len(arr)
        step = max(1, n // max(gw, 1))
        for idx in range(0, n, step):
            x = gx0 + 4 + int((idx / max(1, n - 1)) * (gw - 8))
            norm = (float(arr[idx]) - vmin) / span
            y = top_y + box_h - pad_px - int(norm * (box_h - 2 * pad_px))
            pts.append((x, y))
        if len(pts) > 1:
            odraw.line(pts, fill=color, width=max(2, width // 540))

    _plot_series(lead_ii, gy0 + 24, (gh // 2) - 30, (46, 229, 157, 235))
    _plot_series(abp, mid_y + 20, (gh // 2) - 34, (56, 189, 248, 225))

    im = Image.alpha_composite(base, overlay)
    draw = ImageDraw.Draw(im)

    # Typography
    sans_sub = _load_font(["C:/Windows/Fonts/segoeuisl.ttf", "C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"], int(height * 0.056))
    mono_sm = _load_font(["C:/Windows/Fonts/consola.ttf"], int(height * 0.0175))

    left_x = int(width * 0.06)
    max_lockup_w = int(width * 0.34)
    l_scale = max_lockup_w / logo_dark.width
    lw, lh = max_lockup_w, int(round(logo_dark.height * l_scale))
    logo_resized = logo_dark.resize((lw, lh), Image.Resampling.LANCZOS)
    logo_y = int(height * 0.34)
    im.paste(logo_resized, (left_x, logo_y), logo_resized)

    # Deep maroon rule + crisp single tagline cleanly below the approved CorCue wordmark
    rule_y = logo_y + lh + int(height * 0.048)
    draw.rectangle([left_x + 4, rule_y, left_x + int(width * 0.075), rule_y + max(4, height // 170)], fill=(193, 39, 62, 255))

    tag_y = rule_y + int(height * 0.042)
    draw.text((left_x + 4, tag_y), "Beyond the beep.", font=sans_sub, fill=(238, 235, 234, 255))

    # Subtle trace labels strictly inside telemetry frame
    draw.text((gx0 + 14, gy0 + 10), "ECG LEAD II · REAL RECORDING", font=mono_sm, fill=(145, 175, 162, 220))
    draw.text((gx0 + 14, mid_y + 10), "ABP PERFUSION · [285–300s]", font=mono_sm, fill=(145, 182, 204, 220))
    draw.text((onset_x + 12, gy1 - int(height * 0.036)), "ALARM ONSET [290–300s]", font=mono_sm, fill=(224, 152, 165, 235))

    im.convert("RGB").save(out_path, format="PNG", optimize=True)


def main() -> int:
    rgba_full = _extract_clean_rgba(APPROVED_PNG)
    dark_full = _make_dark_variant(rgba_full)

    # Tight full lockups (light transparent, dark transparent, light matte, dark matte)
    full_box = (130, 110, 2040, 625)
    lockup_trans = _crop_tight(rgba_full, full_box, pad=20)
    lockup_dark_trans = _crop_tight(dark_full, full_box, pad=20)

    lockup_trans.save(BRAND_DIR / "corcue-logo-transparent.png", optimize=True)
    lockup_dark_trans.save(BRAND_DIR / "corcue-logo-dark-transparent.png", optimize=True)

    # Appropriately sized light & dark horizontal lockups (height 160 px -> fast UI & README)
    def _resize_h(im: Image.Image, h: int) -> Image.Image:
        w = max(1, int(round(im.width * (h / im.height))))
        return im.resize((w, h), Image.Resampling.LANCZOS)

    # Light matte (#FFFFFF) + Dark matte (#090A0D)
    lt = _resize_h(lockup_trans, 160)
    lt_bg = Image.new("RGBA", (lt.width + 48, lt.height + 36), (255, 255, 255, 255))
    lt_bg.paste(lt, (24, 18), lt)
    lt_bg.save(BRAND_DIR / "corcue-logo-light.png", optimize=True)

    dk = _resize_h(lockup_dark_trans, 160)
    dk_bg = Image.new("RGBA", (dk.width + 48, dk.height + 36), (10, 10, 12, 255))
    dk_bg.paste(dk, (24, 18), dk)
    dk_bg.save(BRAND_DIR / "corcue-logo-dark.png", optimize=True)

    # Compact UI copies into frontend/public/brand/
    pub_brand = PUBLIC_DIR / "brand"
    pub_brand.mkdir(parents=True, exist_ok=True)
    _resize_h(lockup_trans, 72).save(pub_brand / "corcue-logo-light.png", optimize=True)
    _resize_h(lockup_dark_trans, 72).save(pub_brand / "corcue-logo-dark.png", optimize=True)

    # Monogram-only crops (exact C/Q cardiac monogram without CorCue wordmark)
    mono_box = (140, 115, 795, 625)
    mono_trans = _crop_tight(rgba_full, mono_box, pad=10)
    mono_dark_trans = _crop_tight(dark_full, mono_box, pad=10)

    mono_trans.save(BRAND_DIR / "corcue-monogram-transparent.png", optimize=True)
    mono_dark_trans.save(BRAND_DIR / "corcue-monogram-dark-transparent.png", optimize=True)

    # Square app icons & favicons derived directly from the approved C/Q monogram
    _square_canvas(mono_trans, 1024, (255, 255, 255, 255), pad_ratio=0.14).save(BRAND_DIR / "corcue-icon-1024.png", optimize=True)
    _square_canvas(mono_dark_trans, 512, (10, 10, 12, 255), pad_ratio=0.14).save(BRAND_DIR / "corcue-icon-dark-512.png", optimize=True)
    _square_canvas(mono_trans, 512, (255, 255, 255, 255), pad_ratio=0.14).save(PUBLIC_DIR / "icon-512.png", optimize=True)
    _square_canvas(mono_trans, 180, (255, 255, 255, 255), pad_ratio=0.12).save(PUBLIC_DIR / "apple-touch-icon.png", optimize=True)

    fav32 = _square_canvas(mono_trans, 32, (255, 255, 255, 255), pad_ratio=0.10)
    fav32.save(PUBLIC_DIR / "favicon-32.png", optimize=True)
    fav_sizes = [_square_canvas(mono_trans, s, (255, 255, 255, 255), pad_ratio=0.10) for s in (16, 32, 48)]
    fav_sizes[1].save(PUBLIC_DIR / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])

    # Save square monogram-light for loading screen / favicon
    _square_canvas(mono_trans, 128, (0, 0, 0, 0), pad_ratio=0.06).save(pub_brand / "corcue-monogram.png", optimize=True)
    _square_canvas(mono_dark_trans, 128, (0, 0, 0, 0), pad_ratio=0.06).save(pub_brand / "corcue-monogram-dark.png", optimize=True)

    # Minimal competition-grade covers: Devpost (1280x720), Social OG (1200x630), Presentation Cover (1920x1080)
    _compose_cover(BRAND_DIR / "corcue-devpost-thumbnail.png", 1280, 720, mono_dark_trans, lockup_dark_trans)
    _compose_cover(PUBLIC_DIR / "og-preview.png", 1200, 630, mono_dark_trans, lockup_dark_trans)
    _compose_cover(BRAND_DIR / "corcue-presentation-cover.png", 1920, 1080, mono_dark_trans, lockup_dark_trans)

    # Write clean BRAND_GUIDE.md documenting exact extracted colors and file usage
    guide = """# CorCue Official Brand Identity Guide (Approved C/Q Cardiac Monogram)

- **Product:** CorCue
- **Tagline:** Beyond the beep.
- **Primary Colour:** Deep Maroon (`#780C1D` on light surfaces; hue-matched `#C1273E` tint for dark surfaces)
- **Secondary Colour:** Carbon Black (`#1D1B1B` / `#0A0A0C`)
- **Approved Source Artwork:** [`corcue-approved-logo.png`](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-approved-logo.png) (geometry, C/Q cardiac pulse monogram, and wordmark preserved verbatim).
- **Functional Telemetry Rule:** ECG (`#2EE59D`), mechanical perfusion (`#38BDF8` / `#F87171`), and safety/warning indicators (`#F59E0B`, `#DC2626`) retain strict clinical semantic coding and are **never** recolored merely for decorative branding.

## Generated Asset Inventory
| Asset | Purpose |
|---|---|
| `branding/corcue-approved-logo.png` | Owner-approved source artwork (`2172x724`) |
| `branding/corcue-logo-transparent.png` | Un-premultiplied transparent full lockup (light grounds) |
| `branding/corcue-logo-dark-transparent.png` | Inverted carbon/maroon transparent full lockup (dark grounds) |
| `branding/corcue-logo-light.png` | Light-background header & Evidence Lab lockup |
| `branding/corcue-logo-dark.png` | Dark-background header & README lockup |
| `branding/corcue-monogram-transparent.png` / `-dark-transparent.png` | C/Q cardiac monogram mark |
| `branding/corcue-icon-1024.png` / `-dark-512.png` | App & organization square icons |
| `branding/corcue-devpost-thumbnail.png` | `1280x720` minimal Devpost cover (`CorCue` / `Beyond the beep.` + real `v579l` ECG & ABP) |
| `branding/corcue-presentation-cover.png` | `1920x1080` presentation & video slate |
| `frontend/public/og-preview.png` | `1200x630` OpenGraph social sharing preview |
| `frontend/public/favicon.ico`, `favicon-32.png`, `apple-touch-icon.png`, `icon-512.png` | Crisp multi-size approved browser & app icons |
| `frontend/public/brand/corcue-logo-light.png`, `corcue-logo-dark.png`, `corcue-monogram*.png` | Compact web UI lockups |
"""
    (BRAND_DIR / "BRAND_GUIDE.md").write_text(guide, encoding="utf-8")

    # Remove stale Phase 5 pre-approval SVG dual-rail files so outdated branding never leaks
    for legacy in (
        BRAND_DIR / "corcue-icon.svg",
        BRAND_DIR / "corcue-logo-dark.svg",
        BRAND_DIR / "corcue-logo-light.svg",
        BRAND_DIR / "corcue-devpost-thumbnail.svg",
        PUBLIC_DIR / "favicon.svg",
    ):
        if legacy.exists():
            legacy.unlink()

    print("Processed approved C/Q branding suite and removed outdated dual-rail SVG placeholders.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
