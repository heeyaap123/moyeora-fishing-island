#!/usr/bin/env python3
"""build_v3.py — bundle fishing-game/v3-src + v3-assets into ONE offline HTML.

Output: miniapps/fishing-island-v3/index.html  (no external URLs, no WebGL)
Usage:  python3 fishing-game/tools/build_v3.py
"""
import base64
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "fishing-game" / "v3-src"
ASSETS = ROOT / "fishing-game" / "v3-assets"
NET_JS = ROOT / "fishing-game" / "server" / "client-net.js"   # v7: FishingNet WebSocket 어댑터 (솔로에서는 전혀 호출되지 않음)
OUT_DIR = ROOT / "miniapps" / "fishing-island-v3"
OUT = OUT_DIR / "index.html"

ASSET_FILES = [
    "map_q.png", "map2_q.png", "map3_q.png", "map4_q.png", "titlebg_q.png", "logo.png", "invframe.png", "trash_bag.png",
    "rod_0.png", "rod_1.png", "rod_2.png", "rod_3.png", "rod_4.png", "rod_5.png", "rod_6.png",
    "bait_0.png", "bait_1.png", "bait_2.png", "bait_3.png",
    "lamp_fg.png",
] + [f"npc_{i}.png" for i in range(19)] + [f"portrait_{i}.png" for i in range(19)] \
  + [f"fish_{i}.png" for i in range(265)] + [f"ch_{g}{i}.png" for g in "mf" for i in range(5)] + [f"ch_{g}{i}z.png" for g in "mf" for i in range(5)] \
  + sorted(p.name for p in ASSETS.glob("of_*.png")) + sorted(p.name for p in ASSETS.glob("hair_*.png")) + sorted(p.name for p in ASSETS.glob("hat_*.png")) \
  + sorted(p.name for p in ASSETS.glob("part_*.png"))


def data_url(p: Path, mime="image/png"):
    return f"data:{mime};base64," + base64.b64encode(p.read_bytes()).decode("ascii")


def main() -> int:
    meta = json.loads((ASSETS / "meta.json").read_text(encoding="utf-8"))
    # drop helper fields not needed at runtime
    meta.pop("sizes", None)
    meta.pop("files", None)

    imgs = {}
    for fn in ASSET_FILES:
        p = ASSETS / fn
        if not p.exists():
            print("MISSING ASSET", fn)
            return 1
        key = fn[:-4]
        imgs[key] = data_url(p)

    # v7 clean full-outfit HQ 4-direction sets (26 PNGs: zero HSV/diff/cutout!)
    v7_dir = ASSETS / "v7_sets"
    if v7_dir.exists():
        for p in sorted(v7_dir.glob("*.png")):
            imgs["v7_" + p.stem] = data_url(p)

    # v5 paper-doll layers (234 PNGs under v3-assets/v5/) + pixel accessory icons (8 PNGs under v3-assets/v5_acc/)
    v5_dir = ASSETS / "v5"
    if v5_dir.exists():
        for p in sorted(v5_dir.rglob("*.png")):
            rel = p.relative_to(v5_dir).with_suffix("")
            key = "v5_" + "_".join(rel.parts)
            imgs[key] = data_url(p)
    v5_acc_dir = ASSETS / "v5_acc"
    if v5_acc_dir.exists():
        for p in sorted(v5_acc_dir.glob("*.png")):
            key = "v5acc_" + p.stem
            imgs[key] = data_url(p)

    font_url = data_url(ASSETS / "font.woff", "font/woff")
    logo_url = imgs["logo"]

    tpl = (SRC / "template.html").read_text(encoding="utf-8")
    css = (SRC / "style.css").read_text(encoding="utf-8").replace("{{FONT}}", font_url)
    js_files = sorted([p for p in SRC.glob("[0-9][0-9]_*.js")])
    parts = []
    if NET_JS.exists():
        parts.append("/* ===== client-net.js (FishingNet WebSocket 어댑터) ===== */\n" + NET_JS.read_text(encoding="utf-8"))
    parts += [f"/* ===== {p.name} ===== */\n" + p.read_text(encoding="utf-8") for p in js_files]
    js = "\n".join(parts)
    # v7: 인라인 <script> 안에서 ' </script' 가 나오면 브라우저가 스크립트를 거기서 끊는다
    # (client-net.js 헤더 주석의 사용 예시) → JS 문자열·주석에서 동일한 의미인 '<\/script' 로 바꿔 번들에 포함
    js = re.sub(r"</(script)", lambda m: "<\\/" + m.group(1), js, flags=re.IGNORECASE)

    assets_json = json.dumps({"meta": meta, "img": imgs}, ensure_ascii=False, separators=(",", ":"))
    html = (tpl.replace("{{CSS}}", css)
               .replace("{{LOGO}}", logo_url)
               .replace("{{ASSETS_JSON}}", assets_json)
               .replace("{{JS}}", js))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")

    # ---- checks
    ext = re.findall(r"https?://[^\s\"')]+", html)
    ext = [e for e in ext if "www.w3.org" not in e]
    proto = re.findall(r'(?:src|href)\s*=\s*["\']//[^"\']+', html)
    webgl = ("WebGLRenderingContext" in html) or ("getContext('webgl" in html) or ('getContext("webgl' in html) or ("webgl2" in html)
    print(f"built {OUT} ({len(html) / 1024:.0f} KB, js {len(js) / 1024:.0f} KB from {len(js_files)} files)")
    print("external URL refs:", ext if ext else "none")
    print("protocol-relative refs:", proto if proto else "none")
    print("webgl refs:", webgl)

    # ---- JS syntax check with esprima (node)
    esprima = ROOT / ".local" / "bin" / "esprima"
    check_file = ROOT / "fishing-game" / "tools" / "_check_v3.js"
    check_file.write_text(js, encoding="utf-8")
    if esprima.exists():
        try:
            r = subprocess.run([str(esprima), str(check_file)], capture_output=True, text=True, timeout=60)
            print("esprima rc:", r.returncode, (r.stdout + r.stderr).strip()[:400])
        except Exception as e:
            print("esprima run failed:", e)
    return 0


if __name__ == "__main__":
    sys.exit(main())
