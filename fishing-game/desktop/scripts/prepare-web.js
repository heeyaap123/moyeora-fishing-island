#!/usr/bin/env node
'use strict';
/* ============================================================
   prepare-web.js — 패키징 전 준비 스크립트
   1) miniapps/fishing-island-v3/index.html  →  desktop/web/index.html
   2) fishing-game/art/app-icon.png          →  desktop/build/icon.png
      (build/icon.ico 가 없으면 안내만 출력 — 저장소에 미리 생성돼 있음)
   실행:  cd fishing-game/desktop && npm run prepare-web
   환경변수 FISHING_INDEX 로 원본 HTML 경로를 덮어쓸 수 있음.
   ============================================================ */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..', '..');      // 저장소/워크스페이스 루트
const desktop = path.resolve(__dirname, '..');

function findIndex() {
  const cands = [];
  if (process.env.FISHING_INDEX) cands.push(path.resolve(process.env.FISHING_INDEX));
  cands.push(path.join(root, 'miniapps', 'fishing-island-v3', 'index.html'));
  cands.push(path.join(root, 'fishing-game', 'web', 'index.html'));
  for (const p of cands) if (fs.existsSync(p)) return p;
  return null;
}

function main() {
  const webDir = path.join(desktop, 'web');
  const buildDir = path.join(desktop, 'build');
  fs.mkdirSync(webDir, { recursive: true });
  fs.mkdirSync(buildDir, { recursive: true });

  const src = findIndex();
  if (!src) {
    console.error('[prepare-web] 게임 HTML 빌드를 찾지 못했어요. 먼저 `python fishing-game/tools/build_v3.py` 를 실행해 주세요.');
    process.exit(1);
  }
  const outHtml = path.join(webDir, 'index.html');
  fs.copyFileSync(src, outHtml);
  console.log(`[prepare-web] web/index.html ← ${path.relative(root, src)} (${(fs.statSync(outHtml).size / 1024 / 1024).toFixed(2)} MB)`);

  const iconSrc = path.join(root, 'fishing-game', 'art', 'app-icon.png');
  if (fs.existsSync(iconSrc)) {
    fs.copyFileSync(iconSrc, path.join(buildDir, 'icon.png'));
    console.log(`[prepare-web] build/icon.png ← fishing-game/art/app-icon.png (${(fs.statSync(iconSrc).size / 1024).toFixed(0)} KB)`);
  } else {
    console.warn('[prepare-web] 경고: fishing-game/art/app-icon.png 를 찾지 못했어요');
  }
  if (!fs.existsSync(path.join(buildDir, 'icon.ico'))) {
    console.warn('[prepare-web] 경고: build/icon.ico 가 없어요 — electron-builder 가 icon.png 로 대체 빌드를 시도합니다.');
  } else {
    console.log('[prepare-web] build/icon.ico 준비됨');
  }
}

main();
