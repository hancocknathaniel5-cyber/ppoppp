#!/usr/bin/env python3
"""Build a clean Chromium extension package from the canonical PicoCraft client files."""
from pathlib import Path
import json
import shutil

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist" / "PicoCraft-Companion"

FILES = (
    "index.html",
    "app.js",
    "engine.js",
    "renderer-webgpu.js",
    "companion/manifest.json",
    "companion/service-worker.js",
)
THREE_FILES = (
    "three.core.js",
    "three.webgpu.js",
    "three.tsl.js",
)

def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    for relative in FILES:
        source = ROOT / relative
        if not source.is_file():
            raise SystemExit(f"Missing required file: {source}")
        destination_name = Path(relative).name if relative.startswith("companion/") else relative
        shutil.copy2(source, OUT / destination_name)

    three_out = OUT / "three"
    three_out.mkdir()
    for name in THREE_FILES:
        source = ROOT / "three" / name
        if not source.is_file():
            raise SystemExit(f"Missing required Three.js module: {source}")
        shutil.copy2(source, three_out / name)

    assets_source = ROOT / "assets"
    if assets_source.is_dir():
        shutil.copytree(assets_source, OUT / "assets")

    mods_source = ROOT / "mods"
    if mods_source.is_dir():
        shutil.copytree(mods_source, OUT / "mods")

    packs_source = ROOT / "resource-packs"
    if packs_source.is_dir():
        shutil.copytree(packs_source, OUT / "resource-packs")

    # The old WebGL three.module.js bundle is intentionally excluded.
    manifest = json.loads((OUT / "manifest.json").read_text(encoding="utf-8"))
    print(f"Built {manifest['name']} {manifest['version']}")
    print(f"Extension folder: {OUT}")
    print("Load this folder with brave://extensions -> Developer mode -> Load unpacked.")

if __name__ == "__main__":
    main()
