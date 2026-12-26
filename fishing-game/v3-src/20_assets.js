/* ============================================================
   20_assets — 승인 아트 로딩 · 스프라이트 슬라이싱 · 4개 섬 마스크
   ============================================================ */
const SRC = window.__SRC;
const META = SRC.meta;
const IMG = {};   // name -> Image
const SPR = {};   // derived sprites / canvases

function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function c2d(c) { const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return x; }

function loadImage(src) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => { console.warn('img fail', src && src.slice(0, 40)); res(null); };
    im.src = src;
  });
}

async function loadAllAssets() {
  const names = Object.keys(SRC.img);
  await Promise.all(names.map(async (n) => { IMG[n] = await loadImage(SRC.img[n]); }));
  SPR.maps = [IMG['map_q'], IMG['map2_q'], IMG['map3_q'], IMG['map4_q']];
  SPR.map = SPR.maps[0];
  SPR.titlebg = IMG['titlebg_q'];
  SPR.logo = IMG['logo'];
  SPR.invframe = IMG['invframe'];
  SPR.fish = [];
  for (let i = 0; i < 104; i++) SPR.fish.push(IMG['fish_' + i]);
  SPR.npc = [];
  for (let i = 0; i < 19; i++) SPR.npc.push(IMG['npc_' + i]);
  SPR.portrait = [];
  for (let i = 0; i < 19; i++) SPR.portrait.push(IMG['portrait_' + i]);
  SPR.rod = [0, 1, 2, 3, 4, 5, 6].map((i) => IMG['rod_' + i]);
  SPR.bait = [0, 1, 2, 3].map((i) => IMG['bait_' + i]);
  buildMaskData();
  // v4 고퀄 캐릭터 (승인 베이스 시트 컷아웃 + 파트/존 라벨맵)
  if (typeof initCharAssets === 'function') initCharAssets();
  setActiveMask(0);
  // Y-sort 전경: 부두 입구 가로등 (산호초 섬)
  if (META.lamp) { SPR.lampFgAll = IMG['lamp_fg']; }
}

/* ---------------- 충돌/물 마스크 (섬별 · base64 → 비트 배열) ---------------- */
const MASKS = [];
let CUR_MASK = null;
function b64bits(b64, n) {
  const bin = atob(b64);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
}
function decodeMask(m) {
  const n = m.mw * m.mh;
  return { mw: m.mw, mh: m.mh, cell: m.cell, w: m.w, h: m.h, walk: b64bits(m.walk, n), water: b64bits(m.water, n) };
}
function buildMaskData() {
  MASKS.length = 0;
  MASKS.push(decodeMask(META.map));
  for (const k of ['2', '3', '4']) {
    if (META.maps && META.maps[k]) MASKS.push(decodeMask(META.maps[k]));
    else MASKS.push(MASKS[0]);
  }
  CUR_MASK = MASKS[0];
}
function setActiveMask(i) { CUR_MASK = MASKS[clamp(i | 0, 0, MASKS.length - 1)] || MASKS[0]; }
function walkAt(x, y) {
  const M = CUR_MASK; if (!M) return false;
  const cx = Math.floor(x / M.cell), cy = Math.floor(y / M.cell);
  if (cx < 0 || cy < 0 || cx >= M.mw || cy >= M.mh) return false;
  return M.walk[cy * M.mw + cx] === 1;
}
function waterAt(x, y) {
  const M = CUR_MASK; if (!M) return false;
  const cx = Math.floor(x / M.cell), cy = Math.floor(y / M.cell);
  if (cx < 0 || cy < 0 || cx >= M.mw || cy >= M.mh) return false;
  return M.water[cy * M.mw + cx] === 1;
}

/* 플레이어 스프라이트는 25_char.js(레이어드 절차적 픽셀아트 렌더러)에서 생성 */
/* ---------------- 그리기 도우미 ---------------- */
function drawFishSprite(g, fishIdx, cx, cy, w, flip, rot) {
  const im = SPR.fish[fishIdx]; if (!im) return;
  const h = w * im.height / im.width;
  g.save();
  g.translate(Math.round(cx), Math.round(cy));
  if (rot) g.rotate(rot);
  if (flip) g.scale(-1, 1);
  g.drawImage(im, -w / 2, -h / 2, w, h);
  g.restore();
}
function drawRodSprite(g, rodIdx, cx, cy, size, angle, flip) {
  const im = SPR.rod[rodIdx] || SPR.rod[0]; if (!im) return;
  g.save();
  g.translate(cx, cy); g.rotate(angle || 0);
  if (flip) g.scale(-1, 1);
  g.drawImage(im, -size / 2, -size / 2, size, size);
  g.restore();
}
function drawBaitSprite(g, baitIdx, cx, cy, size) {
  const im = SPR.bait[baitIdx] || SPR.bait[0]; if (!im) return;
  g.drawImage(im, Math.round(cx - size / 2), Math.round(cy - size / 2), size, size);
}
