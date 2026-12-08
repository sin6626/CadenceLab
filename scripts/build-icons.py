#!/usr/bin/env python3
"""
Generate CadenceLab's transparent PNG icons, Apple touch icon, multi-size favicon.ico,
and manifest.webmanifest from the 1024x1024 source brand icon.
"""

from __future__ import annotations

import json
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

REPO_ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = REPO_ROOT / "public"


def extract_clean_rgba(src_path: Path) -> Image.Image:
    """
    Remove the white outer margin + soft drop-shadow around the dark squircle bezel
    into clean anti-aliased alpha with zero white fringe on dark browser tabs.
    """
    rgb = Image.open(src_path).convert("RGB")
    arr = np.asarray(rgb, dtype=np.float32)
    h, w, _ = arr.shape
    lum = arr.mean(axis=2)

    # 1. Flood-fill exterior background starting from all four corners.
    # The outer rim of the icon is dark (<115 lum); exterior white/drop-shadow is >135.
    bg = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()
    for sx, sy in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        if lum[sy, sx] > 125:
            bg[sy, sx] = True
            queue.append((sx, sy))

    while queue:
        x, y = queue.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and not bg[ny, nx]:
                if lum[ny, nx] > 118:
                    bg[ny, nx] = True
                    queue.append((nx, ny))

    # 2. Foreground mask (solid inside squircle)
    fg = (~bg).astype(np.uint8) * 255
    fg_img = Image.fromarray(fg, mode="L")

    # 3. Erode ~2px inward to strip the JPEG anti-aliased white halo pixels along the bezel,
    # then apply a crisp 0.9px Gaussian feather so the outer curve stays silky smooth.
    eroded = fg_img.filter(ImageFilter.MinFilter(size=5))
    alpha = eroded.filter(ImageFilter.GaussianBlur(radius=0.85))

    # Tighten alpha curve slightly to avoid faint semi-transparent bright rim
    alpha_arr = np.asarray(alpha, dtype=np.float32) / 255.0
    alpha_arr = np.clip((alpha_arr - 0.12) / 0.78, 0.0, 1.0)
    alpha_u8 = (alpha_arr * 255.0).round().astype(np.uint8)

    # Also darken edge-blended RGB pixels slightly where alpha < 0.98 so no light halo survives
    rgb_u8 = arr.astype(np.uint8).copy()
    edge_mask = (alpha_arr > 0.0) & (alpha_arr < 0.98)
    if np.any(edge_mask):
        # Clamp bright residual pixels right on the outer dark rim
        edge_lum = rgb_u8[edge_mask].mean(axis=1)
        too_bright = edge_lum > 75
        if np.any(too_bright):
            coords = np.argwhere(edge_mask)[too_bright]
            for py, px in coords:
                rgb_u8[py, px] = np.array([22, 26, 33], dtype=np.uint8)

    rgba = np.dstack([rgb_u8, alpha_u8])
    full = Image.fromarray(rgba, mode="RGBA")

    # Tight bounding box around non-transparent pixels
    bbox = full.getbbox()
    if bbox is None:
        raise RuntimeError("Failed to detect foreground icon silhouette")
    return full.crop(bbox)


def fit_square(icon: Image.Image, size: int, padding_ratio: float = 0.03) -> Image.Image:
    """Place cropped icon centered in a transparent square canvas."""
    pad = max(0, round(size * padding_ratio))
    inner = max(1, size - pad * 2)
    resized = icon.resize((inner, inner), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(resized, (pad, pad), resized)
    return canvas


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python3 scripts/build-icons.py <path-to-1024px-source-icon>")
    src_path = Path(sys.argv[1])
    if not src_path.exists():
        raise FileNotFoundError(f"Source icon not found: {src_path}")

    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    cropped = extract_clean_rgba(src_path)
    print(f"Extracted clean icon silhouette: {cropped.size[0]}x{cropped.size[1]}")

    # 1. Transparent PNG icons
    icon_512 = fit_square(cropped, 512, padding_ratio=0.025)
    icon_192 = fit_square(cropped, 192, padding_ratio=0.025)
    fav_32 = fit_square(cropped, 32, padding_ratio=0.0)
    fav_16 = fit_square(cropped, 16, padding_ratio=0.0)

    icon_512.save(PUBLIC_DIR / "icon-512.png", format="PNG", optimize=True)
    icon_192.save(PUBLIC_DIR / "icon-192.png", format="PNG", optimize=True)
    fav_32.save(PUBLIC_DIR / "favicon-32x32.png", format="PNG", optimize=True)
    fav_16.save(PUBLIC_DIR / "favicon-16x16.png", format="PNG", optimize=True)

    # 2. Apple Touch Icon (180x180) on obsidian #0B0E14 so iOS never adds white corners
    apple_bg = Image.new("RGBA", (180, 180), (11, 14, 20, 255))
    apple_fg = fit_square(cropped, 180, padding_ratio=0.04)
    apple_composed = Image.alpha_composite(apple_bg, apple_fg).convert("RGB")
    apple_composed.save(PUBLIC_DIR / "apple-touch-icon.png", format="PNG", optimize=True)

    # 3. Valid multi-size favicon.ico (16x16 and 32x32)
    icon_512.save(
        PUBLIC_DIR / "favicon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32)],
    )

    # 4. Web App Manifest
    manifest = {
        "name": "CadenceLab",
        "short_name": "CadenceLab",
        "description": "100% browser-local AI speech and pitch cadence diagnostic workstation.",
        "start_url": "/",
        "display": "standalone",
        "theme_color": "#080A0F",
        "background_color": "#080A0F",
        "icons": [
            {
                "src": "/icon-192.png",
                "sizes": "192x192",
                "type": "image/png",
                "purpose": "any",
            },
            {
                "src": "/icon-512.png",
                "sizes": "512x512",
                "type": "image/png",
                "purpose": "any",
            },
        ],
    }
    (PUBLIC_DIR / "manifest.webmanifest").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )

    for name in (
        "icon-512.png",
        "icon-192.png",
        "apple-touch-icon.png",
        "favicon-32x32.png",
        "favicon-16x16.png",
        "favicon.ico",
        "manifest.webmanifest",
    ):
        p = PUBLIC_DIR / name
        print(f"  wrote {p.relative_to(REPO_ROOT)} ({p.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
