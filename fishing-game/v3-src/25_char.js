/* ============================================================
   25_char — v5 REAL 도트 의상 · 헤어 · 악세사리 풀 스왑 렌더러
   · 의상: AI가 그린 5포즈 도트 시트를 통째로 갈아입힘 (코드 덧칠 0%)
       base   = 기본 속옷 (art/v4-stardew-base)
       hoodie = 후드티 + 긴바지 + 부츠
       sailor = 세일러 니트 + 치마(w) / 반바지(m) + 스니커즈
       overalls = 멜빵 + 긴바지 + 부츠
       tee    = 반팔 티 + 반바지 + 스니커즈
   · 헤어: AI가 그린 헤어 변형 시트에서 머리 영역만 패치 스왑 (그리기+지우기)
       f: 0 단발 보브(base) · 1 긴 생머리(long) · 2 포니테일(pony)
       m: 0 기본 곱슬 컷(base) · 1 단정 가르마(neat) · 2 삐죽 스포티(spiky)
   · 악세사리: 3톤 셰이딩 + #3A2218 외곽선 픽셀아트 목걸이(가슴)·팔찌(손목)
   · 캔버스 240x440, 발바닥 중앙 앵커 (120, 434) · 걷기 = 다리 픽셀 시프트
   ============================================================ */
const CH = { w: 240, h: 440, ax: 120, ay: 434, scale: 0.19 };
const PF = { fw: CH.w, fh: CH.h, ax: CH.ax, ay: CH.ay, scale: CH.scale };
const SHOW = { w: CH.w, h: CH.h, ax: CH.ax, ay: CH.ay, handY: 58, fishY: 60 };

const CH_DIRS = ['down', 'right', 'up', 'left'];
const DIR_IDX = { down: 0, up: 1, right: 2, left: 3 };
const CH_POSE_OF_DIR = { down: 0, right: 1, up: 2, left: 3 };
const CH_DIR_LABEL = { down: '정면', right: '오른쪽', up: '뒤', left: '왼쪽' };

const CH_GENDERS = [{ id: 'm', name: '남자' }, { id: 'f', name: '여자' }];

/* 의상 세트 5종 (실제 도트 시트 1장 = 한 벌) — 슬롯 표시용 부위 이름 포함 */
const CH_OUTFITS = [
  { id: 'base', name: '기본 속옷', icon: '🩱', desc: '탱크톱 · 반바지 · 맨발', top: '기본 탱크톱', bottom: '기본 반바지', shoes: '맨발' },
  { id: 'hoodie', name: '후드티 세트', icon: '🧥', desc: '후드티 · 긴바지 · 부츠', top: '후드티', bottom: '긴바지', shoes: '부츠' },
  { id: 'sailor', name: '세일러 세트', icon: '⚓', desc: '세일러 니트 · 치마 · 스니커즈', descM: '세일러 니트 · 반바지 · 스니커즈', top: '세일러 니트', bottom: '주름 치마', bottomM: '반바지', shoes: '스니커즈' },
  { id: 'overalls', name: '멜빵 세트', icon: '👖', desc: '멜빵바지 · 긴바지 · 부츠', top: '멜빵 셔츠', bottom: '긴바지', shoes: '부츠' },
  { id: 'tee', name: '반팔 티 세트', icon: '👕', desc: '반팔 티 · 반바지 · 스니커즈', top: '반팔 티', bottom: '데님 반바지', shoes: '스니커즈' },
];
function chOutfitDesc(o, gender) { return (gender === 'm' && o.descM) ? o.descM : o.desc; }
function chOutfitOf(L) { return CH_OUTFITS.find((x) => x.id === L.outfit) || CH_OUTFITS[0]; }
function chOutfitPart(L, key) {
  const o = chOutfitOf(L);
  if (key === 'top') return o.top;
  if (key === 'bottom') return (L.gender === 'm' && o.bottomM) ? o.bottomM : o.bottom;
  if (key === 'shoes') return o.shoes;
  return '';
}

/* 모자 3종 (null = 안 씀, 1·2 = AI 모자 시트에서 머리 부분만 패치 스왑) */
const CH_HATS = [{ id: null, name: '안 쓰기', short: '모자', icon: '🚫' }, { id: 'straw', name: '밀짚모자', short: '밀짚모자', icon: '👒' }, { id: 'bucket', name: '바가지 모자', short: '바가지', icon: '🧢' }];
function chHatOf(id) { return CH_HATS.find((h) => h.id === (id || null)) || CH_HATS[0]; }

/* 헤어스타일 3종 (0 = 베이스 시트 헤어, 1·2 = AI 헤어 변형 시트 패치) */
const CH_HAIR = {
  m: [{ id: 0, name: '기본 곱슬 컷' }, { id: 1, name: '단정 가르마' }, { id: 2, name: '삐죽 스포티' }],
  f: [{ id: 0, name: '단발 보브' }, { id: 1, name: '긴 생머리' }, { id: 2, name: '포니테일' }],
};
const CH_HAIR_ID = { m: [null, 'neat', 'spiky'], f: [null, 'long', 'pony'] };
function chHairId(g, hair) { return CH_HAIR_ID[g === 'f' ? 'f' : 'm'][clamp(hair | 0, 0, 2)]; }

/* ---------------- 파트/존 상수 (prep_v4_char.py 와 동일) ---------------- */
const CZ = { ARM: 1, LEG: 2, HAND: 4, FOOT: 8, NECK: 16, TORSO: 32 };
const CH_OL = [58, 34, 24];

/* ---------------- look 정규화 (v2 이하 세이브 호환) ---------------- */
function normalizeLook(raw) {
  const out = { v: 3, gender: 'm', hair: 0, outfit: 'base', hat: null };
  if (!raw) return out;
  out.gender = raw.gender === 'f' ? 'f' : 'm';
  out.hair = clamp(raw.hair | 0, 0, 2);
  out.hat = CH_HATS.some((h) => h.id === (raw.hat || null)) ? (raw.hat || null) : null;
  if (raw.v === 3) {
    out.outfit = CH_OUTFITS.some((o) => o.id === raw.outfit) ? raw.outfit : 'base';
    return out;
  }
  // v2(Layered) · 구 저장: 상의/하의/신발 → 가장 가까운 의상 세트로 이어 입기
  let of = 'base';
  if (raw.top === 'hoodie' || typeof raw.top === 'number') of = 'hoodie';
  else if (raw.top === 'knit') of = 'sailor';
  else if (raw.top === 'overall' || raw.top === 'overalls') of = 'overalls';
  else if (raw.top === 'tee') of = 'tee';
  else if (raw.bottom === 'pants' || typeof raw.pants === 'number') of = 'hoodie';
  else if (raw.bottom === 'skirt') of = 'sailor';
  else if (raw.bottom === 'shorts') of = 'tee';
  else if (raw.shoes === 'boots' || typeof raw.shoes === 'number') of = 'overalls';
  else if (raw.shoes === 'sneakers') of = 'tee';
  out.outfit = of;
  return out;
}
function isV2Look(l) { return !!(l && l.v === 3); }

/* ============================================================
   에셋 로딩
   CHDATA[g][p] = { base: RGBA, zone: Uint8Array }   (기본 속옷 + v4 존 라벨)
   ============================================================ */
const CHDATA = { m: null, f: null };
const CH_ZONE = { m: null, f: null };
const CH_BUF = {};      // 의상 포즈 디코드 캐시: 'm|hoodie|0' → { base, zone }
const CH_PATCH = {};    // 헤어/모자 패치 캐시: 'hair|f|long|0' → { x, y, w, h, data }
const CH_GEOM = {};

function chDecodeCanvas(im) {
  const cv = mkCanvas(CH.w, CH.h), g = c2d(cv);
  g.drawImage(im, 0, 0);
  return g.getImageData(0, 0, CH.w, CH.h).data;
}

function initCharAssets() {
  if (CHDATA.m) return;
  const W = CH.w, H = CH.h, N = W * H;
  for (const g of ['m', 'f']) {
    CHDATA[g] = []; CH_ZONE[g] = [];
    for (let p = 0; p < 5; p++) {
      const base = new Uint8ClampedArray(chDecodeCanvas(IMG['ch_' + g + p]));
      const zd = chDecodeCanvas(IMG['ch_' + g + p + 'z']);
      const zone = new Uint8Array(N);
      for (let k = 0, j = 0; k < N; k++, j += 4) zone[k] = zd[j + 1] >> 2;
      CH_ZONE[g].push(zone);
      CHDATA[g].push({ base: base, zone: zone });
    }
  }
  buildCharGeom();
}

function chGetPose(g, outfit, p) {
  if (!CHDATA.m) return null;
  if (!outfit || outfit === 'base') return CHDATA[g][p];
  const key = g + '|' + outfit + '|' + p;
  if (CH_BUF[key]) return CH_BUF[key];
  const im = IMG['of_' + g + '_' + outfit + p];
  if (!im) return CHDATA[g][p];
  const buf = { base: new Uint8ClampedArray(chDecodeCanvas(im)), zone: CH_ZONE[g][p] };
  CH_BUF[key] = buf;
  const keys = Object.keys(CH_BUF);
  if (keys.length > 14) delete CH_BUF[keys[0]];
  return buf;
}

function chGetPatch(kind, g, sid, p) {
  if (!sid) return null;
  const key = kind + '|' + g + '|' + sid + '|' + p;
  if (CH_PATCH[key] !== undefined) return CH_PATCH[key];
  const im = IMG[kind + '_' + g + '_' + sid + p];
  const bb = (META[kind] && META[kind][g] && META[kind][g][sid]) ? META[kind][g][sid][p] : null;
  if (!im || !bb) { CH_PATCH[key] = null; return null; }
  const w = bb[2], h = bb[3];
  const cv = mkCanvas(w, h), gg = c2d(cv);
  gg.drawImage(im, 0, 0);
  const data = new Uint8ClampedArray(gg.getImageData(0, 0, w, h).data);
  const obj = { x: bb[0], y: bb[1], w: w, h: h, data: data };
  CH_PATCH[key] = obj;
  return obj;
}

/* 헤어/모자 패치 적용: a=255 → 그리기, a=1 → 지우기 */
function chApplyPatch(out, kind, g, sid, p) {
  const hp = chGetPatch(kind, g, sid, p); if (!hp) return;
  const W = CH.w, H = CH.h, w = hp.w, h = hp.h, d = hp.data;
  for (let yy = 0; yy < h; yy++) {
    const cy = hp.y + yy; if (cy < 0 || cy >= H) continue;
    for (let xx = 0; xx < w; xx++) {
      const cx = hp.x + xx; if (cx < 0 || cx >= W) continue;
      const si = (yy * w + xx) * 4, a = d[si + 3];
      if (!a) continue;
      const k = (cy * W + cx) * 4;
      if (a >= 128) { out[k] = d[si]; out[k + 1] = d[si + 1]; out[k + 2] = d[si + 2]; out[k + 3] = 255; }
      else out[k + 3] = 0;
    }
  }
}

/* 손/랜드마크에서 기하값 계산 */
function buildCharGeom() {
  const META_CH = (typeof META !== 'undefined' && META.char) ? META.char : null;
  if (!META_CH) return;
  for (const g of ['m', 'f']) {
    CH_GEOM[g] = [];
    for (let p = 0; p < 5; p++) {
      const lm = META_CH[g][String(p)];
      const zone = CH_ZONE[g][p];
      const W = CH.w, H = CH.h;
      let hx = 0, hy = 0, hn = 0, hx2 = 0, hy2 = 0, hn2 = 0, hy0 = H, hy1 = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const k = y * W + x;
        if (zone[k] & CZ.HAND) {
          hx += x; hy += y; hn++;
          if (x > CH.ax) { hx2 += x; hy2 += y; hn2++; }
          if (y < hy0) hy0 = y; if (y > hy1) hy1 = y;
        }
      }
      const arm = lm.arms || lm.tank, leg = lm.legs || lm.shorts, feet = lm.feet || lm.legs;
      const geo = {
        lm: lm,
        side: p === 1 || p === 3, show: p === 4,
        face: p === 1 ? 1 : p === 3 ? -1 : 0,
        armLen: arm ? arm[3] - arm[1] : 1, armTop: arm ? arm[1] : 0, armBot: arm ? arm[3] : 0,
        armX0: arm ? arm[0] : 0, armX1: arm ? arm[2] : 0,
        legTop: leg ? leg[1] : 0, legBot: leg ? leg[3] : 0,
        footTop: feet ? feet[1] : 0,
        handY0: hy0, handY1: hy1,
        hand: hn ? { x: hx / hn, y: hy / hn } : { x: CH.ax, y: 300 },
        handR: hn2 ? { x: hx2 / hn2, y: hy2 / hn2 } : (hn ? { x: hx / hn, y: hy / hn } : { x: CH.ax + 30, y: 300 }),
      };
      CH_GEOM[g].push(geo);
    }
  }
}

/* ============================================================
   픽셀 도우미
   ============================================================ */
function chSet(out, x, y, c) {
  if (x < 0 || y < 0 || x >= CH.w || y >= CH.h) return;
  const i = (y * CH.w + x) * 4;
  out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
}
function chAlphaAt(out, x, y) {
  if (x < 0 || y < 0 || x >= CH.w || y >= CH.h) return 0;
  return out[(y * CH.w + x) * 4 + 3];
}
function chTone(c, k) {
  // 3톤 파생: k=-1 어둡게, 0 기본, 1 밝게
  if (k === 0) return c;
  if (k < 0) return [clamp(Math.round(c[0] * 0.68 + 4), 0, 255), clamp(Math.round(c[1] * 0.64 - 2), 0, 255), clamp(Math.round(c[2] * 0.60 - 6), 0, 255)];
  return [clamp(Math.round(lerp(c[0], 255, 0.45)), 0, 255), clamp(Math.round(lerp(c[1], 250, 0.45)), 0, 255), clamp(Math.round(lerp(c[2], 236, 0.45)), 0, 255)];
}

/* ============================================================
   악세사리 픽셀아트 스프라이트 (O = #3A2218 외곽선)
   ============================================================ */
const JA = {
  ol: CH_OL,
  chainHi: [255, 240, 172], chain: [240, 198, 96], chainD: [176, 124, 52],
};
/* 목걸이 펜던트: rows + 팔레트(문자 → RGB) */
const CH_PENDANTS = {
  necklace_coral: {
    pal: { W: [255, 188, 168], R: [232, 104, 96], D: [164, 62, 66] },
    rows: ['..OO...OO..', '.OWRO.ORRO.', 'OWRRROORRRO', 'ORRRRRRRRDO', 'ORRRRRRRRDO', '.ORRRRRRDO.', '..ORRRRDO..', '...ORRDO...', '....ODO....', '.....O.....'],
  },
  necklace_pearl: {
    pal: { g: [176, 124, 52], G: [240, 198, 96], W: [255, 252, 244], P: [247, 242, 232], p: [196, 186, 190] },
    rows: ['...OOO...', '..OgGO...', '.OPWPPpO.', 'OPWPPPppO', 'OPPPPPppO', 'OPPPPpppO', '.OPPpppO.', '..OpppO..', '...OOO...'],
  },
  necklace_whale: {
    pal: { W: [255, 250, 232], T: [240, 226, 190], t: [196, 168, 126], g: [240, 198, 96] },
    rows: ['...OOO...', '..OWTTO..', '..OTTTTO.', '..OTTTTO.', '..OTTTtO.', '...OTTtO.', '...OTTtO.', '....OTtO.', '....OOO..'],
  },
  necklace_shell: {
    pal: { W: [255, 244, 228], S: [246, 214, 186], s: [196, 148, 116] },
    rows: ['..O.O.O.O..', '.OSSSSSSSO.', 'OSWSSSSSSsO', 'OSWSSSSSSsO', 'OSSSSSSSSsO', '.OSSSSSSsO.', '..OSSSSsO..', '...OSssO...', '....OOO....'],
  },
  necklace_reef: {
    pal: { W: [220, 250, 228], E: [134, 196, 160], e: [86, 146, 116] },
    rows: ['...OOO...', '..OWEEO..', '.OWEEEEO.', '.OEEEEeeO', '.OEEEeeeO', '..OEeeeO.', '...OeeO..', '....OO...'],
  },
  necklace_tide: {
    pal: { W: [236, 250, 255], T: [150, 220, 240], t: [86, 158, 200] },
    rows: ['...OO....', '..OTTO...', '.OTWWTO..', 'OTWTTTTO.', 'OTTTTTTO.', '.OTTTtO..', '..OTtO...', '...OO....'],
  },
  necklace_lagoon: {
    pal: { W: [255, 226, 186], C: [255, 150, 110], c: [198, 88, 74], G: [255, 240, 176] },
    rows: ['....OOO....', '...OWCGO...', '.OOCWCWCOO.', 'OCWCGRRWCCO', 'OCCWRRRRCCO', '.OCWRRRRCO.', '..OCcRRcO..', '...OCcCO...', '....OOO....'],
  },
  necklace_lotus: {
    pal: { W: [255, 238, 244], P: [255, 160, 196], p: [200, 96, 140], G: [170, 240, 190] },
    rows: ['...OO.OO...', '..OWPOPpO..', '.OWPPPPPpO.', 'OWPPWKPPpO.', '.OPPPPPpO..', '..OPPppO...', '...OPpO....', '....OO.....'],
  },
};
/* 팔찌: 밴드 3색 + 비즈 스프라이트 */
const CH_BRACELETS = {
  bracelet_shell: { band: [[252, 240, 214], [238, 214, 176], [186, 150, 110]], bead: { pal: { W: [255, 250, 236], S: [246, 214, 186], s: [186, 140, 108] }, rows: ['.OOO.', 'OSWSO', 'OSSSO', '.OsO.', '..O..'] } },
  bracelet_coral: { band: [[255, 170, 152], [232, 104, 96], [160, 58, 62]], bead: { pal: { W: [255, 190, 172], R: [232, 104, 96], D: [164, 62, 66] }, rows: ['.OOO.', 'ORWRO', 'ORRRO', '.ODO.', '..O..'] } },
  bracelet_star: { band: [[255, 240, 164], [244, 200, 84], [172, 126, 44]], bead: { pal: { W: [255, 252, 220], Y: [250, 212, 96], y: [196, 146, 48] }, rows: ['..O..', '.OYO.', 'OYWYO', '.OyO.', '..O..'] } },
  bracelet_rope: { band: [[232, 194, 140], [198, 152, 94], [130, 90, 52]], bead: null },
  bracelet_light: { band: [[255, 246, 190], [250, 220, 120], [190, 146, 48]], bead: { pal: { L: [255, 255, 240], Y: [255, 232, 140], y: [206, 162, 62] }, rows: ['..O..', '.OYO.', 'OYLYO', '.OyO.', '..O..'] } },
  bracelet_mist: { band: [[226, 240, 252], [156, 194, 226], [82, 124, 168]], bead: { pal: { L: [244, 255, 255], Y: [172, 232, 255], y: [88, 150, 212] }, rows: ['..O..', '.OYO.', 'OYLYO', '.OyO.', '..O..'] } },
};

function chDrawSprite(out, x0, y0, rows, pal) {
  for (let ry = 0; ry < rows.length; ry++) {
    const row = rows[ry];
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx]; if (ch === '.' || ch === ' ') continue;
      const c = ch === 'O' ? JA.ol : pal[ch];
      if (!c) continue;
      const px = x0 - (row.length >> 1) + rx, py = y0 + ry;
      if (ch !== 'O' && chAlphaAt(out, px, py) === 0) continue;
      chSet(out, px, py, c);
    }
  }
}

/* 목걸이 체인: 꺾인 점(폴리라인) → 2px 두께 금 목걸이 + 아래 그림자 */
function chChainStroke(out, pts, mark) {
  const W = CH.w;
  const cells = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= n; s++) {
      const x = Math.round(lerp(x0, x1, s / n)), y = Math.round(lerp(y0, y1, s / n));
      cells.push([x, y]);
    }
  }
  const mask = new Uint8Array(W * CH.h);
  for (const [x, y] of cells) {
    if (x < 0 || y < 0 || x >= W || y >= CH.h) continue;
    if (chAlphaAt(out, x, y) === 0) continue;
    mask[y * W + x] = 1;
    if (chAlphaAt(out, x, y + 1) > 0 && y + 1 < CH.h) mask[(y + 1) * W + x] = 1;
  }
  // 외곽선(아래·옆 1px) — 몸통 위에만
  for (let y = 1; y < CH.h - 1; y++) for (let x = 1; x < W - 1; x++) {
    const k = y * W + x;
    if (mask[k]) continue;
    if (chAlphaAt(out, x, y) === 0) continue;
    if (mask[k - W] || mask[(y + 1) * W + x]) chSet(out, x, y, JA.ol);
  }
  // 금빛 채움: 위 칸은 밝게/교대로 반짝, 아래 칸은 어둡게
  for (let y = 0; y < CH.h - 1; y++) for (let x = 1; x < W - 1; x++) {
    const k = y * W + x;
    if (!mask[k]) continue;
    if (mask[k - W]) { chSet(out, x, y, ((x + y) % 6 === 0) ? JA.chainHi : JA.chainD); }
    else chSet(out, x, y, ((x + y * 2) % 6 === 0) ? JA.chainHi : JA.chain);
  }
  if (mark) for (const [x, y] of cells) mark.push([x, y]);
}

/* ============================================================
   악세사리 그리기 (목걸이 = 쇄골 아래 가슴 · 팔찌 = 손목)
   ============================================================ */
function chDrawAcc(out, zone, p, geo, acc) {
  const W = CH.w, H = CH.h;
  const lm = geo.lm, cx = CH.ax;
  const sy = lm.shoulderY;
  const tx0 = lm.tank[0], tx1 = lm.tank[2];

  /* ---- 팔찌: 손목 밴드 ---- */
  if (acc.bracelet && ACCS[acc.bracelet] && CH_BRACELETS[acc.bracelet]) {
    const B = CH_BRACELETS[acc.bracelet];
    const bandH = 7;
    const by0 = geo.show ? (geo.handY1 - bandH - 1) : (geo.handY0 + 1);
    // 손목(폭 8px 이상의 HAND 런만) — 존에 붙은 1~3px 짜리 잔여 픽셀은 무시
    const handRuns = (y) => {
      const xs = [];
      for (let x = 0; x < W; x++) if ((zone[y * W + x] & CZ.HAND) && chAlphaAt(out, x, y) > 0) xs.push(x);
      const runs = []; let s = null;
      for (let i = 0; i < xs.length; i++) {
        if (s === null) s = xs[i];
        if (i === xs.length - 1 || xs[i + 1] !== xs[i] + 1) { if (xs[i] - s + 1 >= 8) runs.push([s, xs[i]]); s = null; }
      }
      return runs;
    };
    for (let r = 0; r < bandH; r++) {
      const y = by0 + r;
      for (const [a, b] of handRuns(y)) {
        for (let x = a; x <= b; x++) {
          let c;
          if (r === 0) c = JA.ol;
          else if (r === 1) c = B.band[0];
          else if (r === bandH - 1) c = JA.ol;
          else if (r === bandH - 2) c = B.band[2];
          else c = ((x + r) % 5 === 0) ? B.band[2] : B.band[1];
          chSet(out, x, y, c);
        }
        if (r === 1) for (let x = a; x <= b; x++) if (chAlphaAt(out, x, y - 1) > 0) chSet(out, x, y - 1, JA.ol);
        if (r === bandH - 2) for (let x = a; x <= b; x++) if (chAlphaAt(out, x, y + 1) > 0) chSet(out, x, y + 1, JA.ol);
      }
    }
    if (B.bead) {
      for (const [a, b] of handRuns(by0 + Math.floor(bandH / 2))) {
        chDrawSprite(out, Math.round((a + b) / 2), by0 + 1, B.bead.rows, B.bead.pal);
      }
    }
  }

  /* ---- 목걸이: 체인 + 펜던트 ---- */
  if (acc.necklace && ACCS[acc.necklace] && CH_PENDANTS[acc.necklace]) {
    const P = CH_PENDANTS[acc.necklace];
    const ph = P.rows.length, pw = P.rows[0].length;
    if (p === 0 || p === 4) {
      const vx = cx, vy = sy + 13;
      chChainStroke(out, [[cx - 23, sy + 3], [cx - 12, vy - 2], [vx, vy]]);
      chChainStroke(out, [[cx + 23, sy + 3], [cx + 12, vy - 2], [vx, vy]]);
      // 펜던트: 체인 꼭지점 아래로 매달기
      const py = vy + 2;
      chDrawSprite(out, vx, py - 1, P.rows, P.pal);
      // 고리(작은 금 구슬)
      chSet(out, vx, vy + 1, JA.chain);
    } else if (p === 2) {
      chChainStroke(out, [[cx - 17, sy + 1], [cx - 8, sy + 6], [cx, sy + 7], [cx + 8, sy + 6], [cx + 17, sy + 1]]);
      chSet(out, cx - 1, sy + 7, JA.chainHi); chSet(out, cx, sy + 7, JA.chain); chSet(out, cx + 1, sy + 7, JA.chainD);
      chSet(out, cx - 1, sy + 8, JA.ol); chSet(out, cx, sy + 8, JA.ol); chSet(out, cx + 1, sy + 8, JA.ol);
    } else {
      const f = geo.face;            // 1 = 오른쪽 보기
      const ex = f > 0 ? tx1 : tx0;
      const vx = ex - f * 12, vy = sy + 14;
      chChainStroke(out, [[ex - f * 30, sy + 2], [ex - f * 20, sy + 8], [vx, vy]]);
      chDrawSprite(out, vx, vy + 1, P.rows, P.pal);
    }
  }
}

/* ============================================================
   한 포즈 합성 (의상 시트 그대로 + 헤어 패치 + 악세사리)
   ============================================================ */
function chComposePose(g, p, L, acc) {
  const pose = chGetPose(g, L.outfit, p);
  const out = new Uint8ClampedArray(pose.base);
  const zone = pose.zone;
  const geo = CH_GEOM[g][p];
  chApplyPatch(out, 'hair', g, chHairId(g, L.hair), p);
  chApplyPatch(out, 'hat', g, L.hat || null, p);
  if (acc) chDrawAcc(out, zone, p, geo, acc);
  return { out: out, zone: zone, geo: geo };
}

/* ============================================================
   걷기 프레임 (다리 픽셀 시프트 — 발끝은 항상 진행 방향)
   ============================================================ */
function chBuildWalkFrame(idle, zone, geo, frame, dir) {
  if (!frame) return idle;
  const W = CH.w, H = CH.h;
  const out = new Uint8ClampedArray(idle);
  const side = geo.side;
  const legY0 = geo.legTop, legY1 = geo.legBot;
  const isLegPx = (k) => (zone[k] & CZ.LEG) > 0 || ((zone[k] & CZ.FOOT) > 0);
  const ext = 16;
  const mkLeg = (x, y) => {
    const k = y * W + x;
    if (y >= legY0 - ext && y < legY0 && isLegPx(legY0 * W + x)) {
      return { src: (legY0 * W + x) * 4, hidden: true };
    }
    if (!isLegPx(k)) return null;
    return { src: k * 4, hidden: false };
  };
  let splitX = CH.ax;
  if (side) {
    const lx0 = geo.lm.legs ? geo.lm.legs[0] : CH.ax - 20, lx1 = geo.lm.legs ? geo.lm.legs[2] : CH.ax + 20;
    splitX = Math.round((lx0 + lx1) / 2);
  }
  const groupOf = (x) => (x < splitX ? 0 : 1);
  let dA, dB;
  const lift = side ? 7 : 6;
  if (!side) {
    if (frame === 1) { dA = [0, -lift]; dB = [0, 0]; }
    else { dA = [0, 0]; dB = [0, -lift]; }
  } else {
    const fwdSign = geo.face;
    if (frame === 1) { dA = [-3 * fwdSign, 0]; dB = [4 * fwdSign, -lift]; }
    else { dA = [3 * fwdSign, -lift]; dB = [-4 * fwdSign, 0]; }
  }
  // 1) 원본 다리 지우기
  for (let y = legY0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (isLegPx(k) && out[k * 4 + 3] > 0) out[k * 4 + 3] = 0;
  }
  // 2) 이동해서 그리기
  const destOk = (k) => (out[k * 4 + 3] === 0) || (zone[k] & CZ.LEG) || isLegPx(k);
  for (let y = legY0 - ext; y < H; y++) for (let x = 0; x < W; x++) {
    const g = groupOf(x);
    const d = g === 0 ? dA : dB;
    const px0 = x - d[0], py0 = y - d[1];
    if (py0 < legY0 - ext || py0 >= H || px0 < 0 || px0 >= W) continue;
    const src = mkLeg(px0, py0);
    if (!src) continue;
    if (src.hidden && d[0] === 0 && d[1] === 0) continue;
    const j = (y * W + x) * 4;
    const sk = py0 * W + px0;
    if (src.hidden) { if (out[j + 3] !== 0) continue; }
    else if (!destOk(sk)) continue;
    const sj = src.src;
    if (idle[sj + 3] === 0) continue;
    out[j] = idle[sj]; out[j + 1] = idle[sj + 1]; out[j + 2] = idle[sj + 2]; out[j + 3] = 255;
  }
  // 3) 다리 옆선 보강
  for (let y = legY0 - 2; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (out[k * 4 + 3] !== 0) continue;
    const nb = (x > 0 && out[(k - 1) * 4 + 3] && (zone[k - 1] & CZ.LEG)) || (x < W - 1 && out[(k + 1) * 4 + 3] && (zone[k + 1] & CZ.LEG))
      || (y > 0 && out[(k - W) * 4 + 3] && (zone[k - W] & CZ.LEG)) || (y < H - 1 && out[(k + W) * 4 + 3] && (zone[k + W] & CZ.LEG));
    if (nb) chSet(out, x, y, CH_OL);
  }
  return out;
}

/* ============================================================
   스프라이트 세트 구축
   ============================================================ */
const CH_CACHE = {};
function chAccOf() {
  if (typeof S === 'undefined' || !S || !S.equip) return null;
  const b = S.equip.bracelet || null, n = S.equip.necklace || null;
  if (!b && !n) return null;
  return { bracelet: b, necklace: n };
}
function chArrToCanvas(arr) {
  const cv = mkCanvas(CH.w, CH.h);
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const id = g.createImageData(CH.w, CH.h); id.data.set(arr); g.putImageData(id, 0, 0);
  return cv;
}
/* v7: 어떤 look(+악세사리)이든 스프라이트 세트를 만들어 주는 공용 빌더 —
   내 캐릭터(buildPlayerSprites)와 멀티 친구 렌더링(drawOtherPlayer)이 같은 캐시를 공유한다 */
function chBuildSpriteSet(look, acc) {
  if (!CHDATA.m) return null;
  const L = normalizeLook(look);
  const accKey = (acc ? (acc.bracelet || '') + '|' + (acc.necklace || '') : '');
  const key = JSON.stringify(L) + accKey;
  if (CH_CACHE[key]) return CH_CACHE[key];
  const g = L.gender === 'f' ? 'f' : 'm';
  const out = [[], [], [], []];
  for (const dir of CH_DIRS) {
    const p = CH_POSE_OF_DIR[dir];
    const comp = chComposePose(g, p, L, acc);
    const idle = comp.out;
    out[DIR_IDX[dir]].push(chArrToCanvas(idle));
    for (let f = 1; f <= 2; f++) {
      const arr = chBuildWalkFrame(idle, comp.zone, comp.geo, f, dir);
      out[DIR_IDX[dir]].push(chArrToCanvas(arr));
    }
  }
  const showComp = chComposePose(g, 4, L, acc);
  const showoff = chArrToCanvas(showComp.out);
  CH_CACHE[key] = { player: out, showoff: showoff };
  if (Object.keys(CH_CACHE).length > 48) { for (const k of Object.keys(CH_CACHE).slice(0, 24)) delete CH_CACHE[k]; }
  return CH_CACHE[key];
}
function buildPlayerSprites(look) {
  if (!CHDATA.m) return;
  const L = normalizeLook(look);
  const acc = chAccOf();
  const set = chBuildSpriteSet(L, acc);
  if (!set) return;
  SPR.player = set.player; SPR.showoff = set.showoff; SPR.look = L;
}

/* ---------------- UI 미리보기 (항상 대기 자세) ---------------- */
function chPreview(g, cv, dir, opts) {
  opts = opts || {};
  const spr = SPR.player && SPR.player[DIR_IDX[dir || 'down']];
  if (!spr) return;
  const im = spr[0];
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const topY = 40;
  const sc = opts.scale || Math.min((W - 16) / (CH.w - 30), (H - 18) / (CH.ay - topY));
  const dw = Math.round(CH.w * sc), dh = Math.round(CH.h * sc);
  const dx = Math.round(W / 2 - CH.ax * sc), dy = Math.round(H - 6 - CH.ay * sc);
  if (!opts.noShadow) {
    g.fillStyle = 'rgba(20,50,40,0.22)';
    g.beginPath(); g.ellipse(W / 2, dy + CH.ay * sc - 1, CH.w * sc * 0.17, CH.w * sc * 0.055, 0, 0, TAU); g.fill();
  }
  g.imageSmoothingEnabled = false;
  g.drawImage(im, dx, dy, dw, dh);
  return { dx: dx, dy: dy, dw: dw, dh: dh, sc: sc };
}

/* ---------------- 월드 그리기 ---------------- */
function chDrawWorldChar(g, R, t) {
  const p = R.player;
  const dirIdx = DIR_IDX[p.dir] || 0;
  let frame = 0;
  if (p.moving) {
    const cyc = Math.floor(p.walkPhase) % 4;
    frame = [1, 0, 2, 0][cyc];
  }
  const cv = SPR.player[dirIdx][frame];
  const s = PF.scale;
  const bob = p.moving ? -Math.abs(Math.sin(p.walkPhase * Math.PI / 2)) * 1.6 : 0;
  const feetX = Math.round(p.x), feetY = Math.round(p.y + bob);
  g.drawImage(cv, Math.round(feetX - PF.ax * s), Math.round(feetY - PF.ay * s), Math.round(PF.fw * s), Math.round(PF.fh * s));
  return { feetX: feetX, feetY: feetY, frame: frame };
}

/* 손 위치(캐노니컬 좌표) — 낚싯대 손잡이 고정용 */
function chHandPos(dir) {
  const L = SPR.look || DEFAULT_LOOK;
  const g = L.gender === 'f' ? 'f' : 'm';
  const geo = CH_GEOM[g] && CH_GEOM[g][CH_POSE_OF_DIR[dir || 'down']];
  if (!geo) return { x: CH.ax + 30, y: 300 };
  const h = (dir === 'down' || dir === 'up') ? geo.handR : geo.hand;
  return { x: h.x, y: h.y };
}
