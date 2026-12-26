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
const SHOW = { w: 320, h: 440, ax: 160, ay: 434, handY: 90, fishY: 90 };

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
    const v7ok = (typeof chV7SetList === 'function') && chV7SetList(out.gender).some((s) => s.id === raw.outfit);
    out.outfit = (v7ok || CH_OUTFITS.some((o) => o.id === raw.outfit)) ? raw.outfit : 'base';
    // v1.2.0: 독립 파츠(상의·하의·신발) 지원 — 미지정 시 outfit 기본값으로 연결
    out.top = CH_OUTFITS.some((o) => o.id === raw.top) ? raw.top : out.outfit;
    out.bottom = CH_OUTFITS.some((o) => o.id === raw.bottom) ? raw.bottom : out.outfit;
    out.shoes = CH_OUTFITS.some((o) => o.id === raw.shoes) ? raw.shoes : out.outfit;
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
   v5 무결점 종이인형 레이어 로더 (100x180 NEAREST -> 240x440)
   · diff 빼기 0% / 반투명 얼룩 0% / 1px 미세틈 0%
   · base(민머리+흰 속옷 / 의상 착용 시 clad) → shoes → bottom → top → hair → hat
   ============================================================ */
const V5_DIR_OF_POSE = ['front', 'right', 'back', 'left'];
const V5_HAIR_IDS = {
  f: ['bob', 'pony', 'long'],
  m: ['parted', 'spiky', 'curly'],
};
const V5_TOP_MAP = {
  f: { base: null, sailor: 'sailor', hoodie: 'cardigan', overalls: 'sailor', tee: 'cardigan' },
  m: { base: null, hoodie: 'hoodie', tee: 'tee', sailor: 'tee', overalls: 'hoodie' },
};
const V5_BOT_MAP = {
  f: { base: null, sailor: 'skirt', hoodie: 'denim', overalls: 'denim', tee: 'denim' },
  m: { base: null, hoodie: 'pants', tee: 'khaki', sailor: 'khaki', overalls: 'pants' },
};
const V5_SHO_MAP = {
  f: { base: null, sailor: 'brown', hoodie: 'white', overalls: 'brown', tee: 'white' },
  m: { base: null, hoodie: 'brown', tee: 'navy', sailor: 'navy', overalls: 'brown' },
};
const V5_HAT_MAP = {
  f: { straw: 'straw', bucket: 'beret', beret: 'beret' },
  m: { straw: 'bucket', bucket: 'bucket', cap: 'cap' },
};
/* 1~4섬 상점 공용 의상(32종) 매핑: id가 i{1..4}_{slot}_{theme} 형태면 그대로 공용 레이어 로드 */
function chV5Img(key) {
  if (typeof IMG === 'undefined' || !IMG) return null;
  const img = IMG[key];
  return (img && img.complete && img.naturalWidth > 0) ? img : null;
}
function chV5ComposeRaw(g, p, L) {
  const dir = V5_DIR_OF_POSE[p] || 'front';
  const topId = (L && L.top) || (L && L.outfit) || 'base';
  const botId = (L && L.bottom) || topId;
  const shoId = (L && L.shoes) || topId;
  const isClad = (topId !== 'base' || botId !== 'base');
  const baseKey = isClad ? `v5_base_${g}_clad_${dir}` : `v5_base_${g}_${dir}`;
  const baseImg = chV5Img(baseKey) || chV5Img(`v5_base_${g}_${dir}`);
  if (!baseImg) return null;

  const cv = document.createElement('canvas');
  cv.width = CH.w; cv.height = CH.h;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const drawLayer = (img) => { if (img) ctx.drawImage(img, 0, 0, CH.w, CH.h); };

  // 1) Base (bald + underwear, or clad base without brief shadow)
  drawLayer(baseImg);

  // 2) Shoes (shop unisex i*_shoes_* or starter g_id)
  if (shoId && shoId !== 'base') {
    const sk = shoId.startsWith('v5s_') ? `v5_shop_${shoId.slice(4)}_${dir}`
      : (V5_SHO_MAP[g][shoId] ? `v5_shoes_${g}_${V5_SHO_MAP[g][shoId]}_${dir}` : null);
    if (sk) drawLayer(chV5Img(sk));
  }
  // 3) Bottom
  if (botId && botId !== 'base') {
    const bk = botId.startsWith('v5s_') ? `v5_shop_${botId.slice(4)}_${dir}`
      : (V5_BOT_MAP[g][botId] ? `v5_bottom_${g}_${V5_BOT_MAP[g][botId]}_${dir}` : null);
    if (bk) drawLayer(chV5Img(bk));
  }
  // 4) Top
  if (topId && topId !== 'base') {
    const tk = topId.startsWith('v5s_') ? `v5_shop_${topId.slice(4)}_${dir}`
      : (V5_TOP_MAP[g][topId] ? `v5_top_${g}_${V5_TOP_MAP[g][topId]}_${dir}` : null);
    if (tk) drawLayer(chV5Img(tk));
  }
  // 5) Hair (strictly hair-only alpha pixels!)
  const hIdx = (L && typeof L.hair === 'number') ? L.hair : 0;
  const hairId = (V5_HAIR_IDS[g] && V5_HAIR_IDS[g][hIdx]) || V5_HAIR_IDS[g][0];
  if (hairId && (!L || L.hair !== -1)) {
    drawLayer(chV5Img(`v5_hair_${g}_${hairId}_${dir}`));
  }
  // 6) Hat
  if (L && L.hat) {
    const hk = L.hat.startsWith('v5s_') ? `v5_shop_${L.hat.slice(4)}_${dir}`
      : (V5_HAT_MAP[g][L.hat] ? `v5_hat_${g}_${V5_HAT_MAP[g][L.hat]}_${dir}` : null);
    if (hk) drawLayer(chV5Img(hk));
  }
  return cv;
}

/* ============================================================
   한 포즈 합성 (v5 무결점 종이인형 우선, 미로드 시 기존 폴백)
   ============================================================ */
/* ============================================================
   v7 고퀄 완성형 코디 세트 렌더러 (누끼 0% · HSV 0% · 곰팡이 0%)
   남자: 기본(민머리) · 데일리룩(후드티/가르마) · 마린룩(스트라이프/볼캡) · 댄디룩(니트조끼/투블럭)
   여자: 기본(민머리) · 마린룩(세일러/포니테일) · 데일리룩(가디건/베레모) · 댄디룩(네이비자켓/보브핀)
   ============================================================ */
const CH_V7_SETS = {
  m: [
    // Free (4)
    { id: 'base',      name: '기본 (민머리)',    theme: '기본',   price: 0,    source: 'free',   desc: '속옷 베이스', stats: {} },
    { id: 'daily',     name: '데일리룩',         theme: '기본',   price: 0,    source: 'free',   desc: '가르마 · 청록 후드티 · 네이비 바지', asset: 'hoodie', stats: {} },
    { id: 'marine',    name: '마린룩',           theme: '기본',   price: 0,    source: 'free',   desc: '볼캡 · 스트라이프 티 · 카키 반바지', asset: 'tee', stats: {} },
    { id: 'dandy',     name: '댄디룩',           theme: '기본',   price: 0,    source: 'free',   desc: '투블럭 · 니트 조끼 · 차콜 슬랙스', asset: 'dandy', stats: {} },
    // Shop — Islands 0..3 (9: 2+2+3+2)
    { id: 'knight',    name: '청기사 팔라딘',    theme: '판타지', price: 450,  source: 'shop',   island: 0, desc: '금발 · 은빛 갑옷 · 파란 망토', asset: 'knight', stats: { stability: 2, luck: 4, gullGrace: 1 } },
    { id: 'bard',      name: '바람의 음유시인',  theme: '판타지', price: 520,  source: 'shop',   island: 0, desc: '적갈 웨이브 · 깃털 베레모 · 에메랄드 튜닉', asset: 'bard', stats: { castSpeed: 0.08, moveSpeed: 0.08, luck: 3 } },
    { id: 'wizard',    name: '밤하늘 대마법사',  theme: '판타지', price: 850,  source: 'shop',   island: 1, desc: '남색 장발 · 금빛 눈 · 별자리 로브', asset: 'wizard', stats: { luck: 5, castSpeed: 0.10, stability: 1 } },
    { id: 'tropical',  name: '트로피컬 서퍼',    theme: '여름',   price: 820,  source: 'shop',   island: 1, desc: '선글라스 · 하와이안 셔츠 · 산호 반바지', asset: 'tropical', stats: { moveSpeed: 0.10, castSpeed: 0.06, sellBonus: 0.08 } },
    { id: 'royal',     name: '벨벳 왕실 귀족',   theme: '과거',   price: 1100, source: 'shop',   island: 2, desc: '흑갈 웨이브 · 버건디 예복 · 금견장', asset: 'royal', stats: { sellBonus: 0.15, luck: 5 } },
    { id: 'detective', name: '안개 속 명탐정',   theme: '과거',   price: 1080, source: 'shop',   island: 2, desc: '체크 사냥모자 · 트렌치 코트 · 머플러', asset: 'detective', stats: { luck: 6, stability: 2 } },
    { id: 'ninja',     name: '그림자 닌자',      theme: '동양',   price: 1180, source: 'shop',   island: 2, desc: '붉은 머리띠 · 남색 시노비 복장', asset: 'ninja', stats: { moveSpeed: 0.14, castSpeed: 0.10, gullGrace: 1 } },
    { id: 'cyber',     name: '네온 사이버 테크', theme: '미래',   price: 1400, source: 'shop',   island: 3, desc: '은백 언더컷 · 청록 헤드셋 · 네온 자켓', asset: 'cyber', stats: { moveSpeed: 0.10, sellBonus: 0.08, luck: 3 } },
    { id: 'astro',     name: '은하수 우주비행사', theme: '미래',   price: 1650, source: 'shop',   island: 3, desc: '은발 숏컷 · 오렌지 패널 우주복', asset: 'astro', stats: { moveSpeed: 0.12, castSpeed: 0.12, gullGrace: 1.5 } },
    // Treasure Chest 5% (4)
    { id: 'scholar',   name: '청포 선비',        theme: '과거',   price: 0,    source: 'chest',  desc: '흑발 상투+갓 · 청색 도포 선비', asset: 'scholar', stats: { luck: 6, sellBonus: 0.10, moveSpeed: 0.06 } },
    { id: 'mermaid',   name: '심해 바다 왕자',   theme: '판타지', price: 0,    source: 'chest',  desc: '민트 웨이브 · 산호 왕관 · 해양 튜닉', asset: 'mermaid', stats: { luck: 8, sellBonus: 0.12, gullGrace: 1.5 } },
    { id: 'angel',     name: '천상 수호 천사',   theme: '신화',   price: 0,    source: 'chest',  desc: '황금 헤일로 · 흰 날개 · 천상 갑옷', asset: 'angel', stats: { luck: 9, castSpeed: 0.12, stability: 2 } },
    { id: 'samurai',   name: '홍련 사무라이',    theme: '동양',   price: 0,    source: 'chest',  desc: '상투 · 홍련 옻칠 갑옷 · 하카마', asset: 'samurai', stats: { luck: 8, stability: 3, sellBonus: 0.10 } },
    // Achievements (2)
    { id: 'pirate',    name: '황금 닻 해적선장', theme: '업적',   price: 0,    source: 'ach',    desc: '적갈 반다나 · 네이비 선장 코트', asset: 'pirate', stats: { luck: 7, stability: 2, sellBonus: 0.08 } },
    { id: 'idol',      name: '스타라이트 센터',  theme: '업적',   price: 0,    source: 'ach',    desc: '은청 쉼표 머리 · 윙크 무대 자켓', asset: 'idol', stats: { luck: 9, moveSpeed: 0.12, sellBonus: 0.15 } },
    // Hidden NPC (1)
    { id: 'guardian',  name: '달빛 호위무사',    theme: '히든',   price: 0,    source: 'hidden', desc: '백은발 묶음머리 · 흑요석 갑주', asset: 'guardian', stats: { luck: 10, castSpeed: 0.15, sellBonus: 0.15, gullGrace: 2 } },
  ],
  f: [
    // Free (4)
    { id: 'base',      name: '기본 (민머리)',     theme: '기본',   price: 0,    source: 'free',   desc: '속옷 베이스', stats: {} },
    { id: 'marine',    name: '마린룩',            theme: '기본',   price: 0,    source: 'free',   desc: '포니테일 · 세일러 · 주름치마', asset: 'sailor', stats: {} },
    { id: 'daily',     name: '데일리룩',          theme: '기본',   price: 0,    source: 'free',   desc: '베레모 · 코랄 가디건 · 청 반바지', asset: 'cardigan', stats: {} },
    { id: 'dandy',     name: '댄디룩',            theme: '기본',   price: 0,    source: 'free',   desc: '보브 머리핀 · 네이비 자켓 · 베이지 치마', asset: 'dandy', stats: {} },
    // Shop — Islands 0..3 (9: 2+2+3+2)
    { id: 'mage',      name: '별빛 마법사',       theme: '판타지', price: 450,  source: 'shop',   island: 0, desc: '은발 · 보라 눈 · 별자리 로브', asset: 'mage', stats: { luck: 4, castSpeed: 0.08 } },
    { id: 'fairy',     name: '산호 요정 원피스',  theme: '판타지', price: 520,  source: 'shop',   island: 0, desc: '민트 웨이브 · 꽃관 · 작은 요정 날개', asset: 'fairy', stats: { luck: 4, moveSpeed: 0.08, sellBonus: 0.06 } },
    { id: 'elf',       name: '숲의 엘프 궁수',    theme: '판타지', price: 850,  source: 'shop',   island: 1, desc: '연금발 땋은 머리 · 뾰족귀 · 초록 튜닉', asset: 'elf', stats: { luck: 5, castSpeed: 0.10, stability: 1 } },
    { id: 'tropical',  name: '트로피컬 휴양지 룩',theme: '여름',   price: 820,  source: 'shop',   island: 1, desc: '올림머리 · 선글라스 · 꽃무늬 원피스', asset: 'tropical', stats: { moveSpeed: 0.10, castSpeed: 0.06, sellBonus: 0.08 } },
    { id: 'princess',  name: '장미빛 귀족 드레스',theme: '과거',   price: 1100, source: 'shop',   island: 2, desc: '딸기핑크 업스타일 · 티아라 · 벨벳 드레스', asset: 'princess', stats: { sellBonus: 0.15, luck: 5 } },
    { id: 'maid',      name: '클래식 티타임 메이드',theme: '과거', price: 1080, source: 'shop',   island: 2, desc: '양갈래 땋은 머리 · 프릴 앞치마 드레스', asset: 'maid', stats: { sellBonus: 0.12, stability: 2, luck: 4 } },
    { id: 'witch',     name: '호박달 숲의 마녀',  theme: '판타지', price: 1180, source: 'shop',   island: 2, desc: '보라 웨이브 · 마녀 모자 · 주황 리본 드레스', asset: 'witch', stats: { luck: 7, castSpeed: 0.12 } },
    { id: 'cyber',     name: '네온 사이버',       theme: '미래',   price: 1400, source: 'shop',   island: 3, desc: '민트 트윈테일 · 윙크 · 네온 자켓', asset: 'cyber', stats: { moveSpeed: 0.10, sellBonus: 0.08, luck: 3 } },
    { id: 'astro',     name: '은하수 우주비행사', theme: '미래',   price: 1650, source: 'shop',   island: 3, desc: '남색 보브컷 · 별빛 눈 · 우주복', asset: 'astro', stats: { moveSpeed: 0.12, castSpeed: 0.12, gullGrace: 1.5 } },
    // Treasure Chest 5% (4)
    { id: 'hanbok',    name: '꽃댕기 한복',       theme: '과거',   price: 0,    source: 'chest',  desc: '흑발 댕기머리 · 꽃핀 · 조선 한복', asset: 'hanbok', stats: { luck: 6, sellBonus: 0.10, moveSpeed: 0.06 } },
    { id: 'mermaid',   name: '심해 인어공주',     theme: '판타지', price: 0,    source: 'chest',  desc: '라벤더 웨이브 · 조개 티아라 · 인어 드레스', asset: 'mermaid', stats: { luck: 8, sellBonus: 0.12, gullGrace: 1.5 } },
    { id: 'angel',     name: '천상 날개 성녀',    theme: '신화',   price: 0,    source: 'chest',  desc: '황금 헤일로 · 흰 날개 · 순백 드레스', asset: 'angel', stats: { luck: 9, castSpeed: 0.12, stability: 2 } },
    { id: 'fox',       name: '백여우 신사 무녀복',theme: '동양',   price: 0,    source: 'chest',  desc: '은발 여우귀 · 붉은 하카마 · 방울 리본', asset: 'fox', stats: { luck: 8, moveSpeed: 0.12, sellBonus: 0.12 } },
    // Achievements (2)
    { id: 'pirate',    name: '붉은 산호 해적선장',theme: '업적',   price: 0,    source: 'ach',    desc: '적갈 웨이브 · 깃털 해적모 · 붉은 코트', asset: 'pirate', stats: { luck: 7, stability: 2, sellBonus: 0.08 } },
    { id: 'idol',      name: '스타라이트 아이돌', theme: '업적',   price: 0,    source: 'ach',    desc: '핑크-골드 그라데이션 · 윙크 무대복', asset: 'idol', stats: { luck: 9, moveSpeed: 0.12, sellBonus: 0.15 } },
    // Hidden NPC (1)
    { id: 'shrine',    name: '달빛 무녀',         theme: '히든',   price: 0,    source: 'hidden', desc: '백발 초승달 핀 · 붉은 리본 하카마', asset: 'shrine', stats: { luck: 10, castSpeed: 0.15, sellBonus: 0.15, gullGrace: 2 } },
  ],
};
function chV7SetList(g) { return CH_V7_SETS[g === 'f' ? 'f' : 'm']; }
function chV7GetSet(g, id) {
  const list = chV7SetList(g);
  return list.find((s) => s.id === id) || list[0];
}
function chV7IsOwned(g, id) {
  const s = chV7GetSet(g, id);
  if (!s || s.source === 'free') return true;
  if (typeof S === 'undefined' || !S) return false;
  return !!(S.unlockedSets && S.unlockedSets[g + ':' + id]);
}
function chV7Unlock(g, id) {
  if (typeof S === 'undefined' || !S) return;
  if (!S.unlockedSets) S.unlockedSets = {};
  S.unlockedSets[g + ':' + id] = true;
}
function chV7StatText(st) {
  if (!st) return '능력치 없음';
  const out = [];
  if (st.luck) out.push('행운 +' + st.luck);
  if (st.castSpeed) out.push('캐스팅 +' + Math.round(st.castSpeed * 100) + '%');
  if (st.moveSpeed) out.push('이동 +' + Math.round(st.moveSpeed * 100) + '%');
  if (st.sellBonus) out.push('판매가 +' + Math.round(st.sellBonus * 100) + '%');
  if (st.stability) out.push('안정 +' + st.stability);
  if (st.gullGrace) out.push('유예 +' + st.gullGrace + '초');
  return out.length ? out.join(' · ') : '능력치 없음';
}
function chV7Key(g, p, L) {
  if (typeof IMG === 'undefined' || !IMG) return null;
  const list = chV7SetList(g);
  const raw = (L && (L.outfit || L.top)) || 'base';
  // Match either new set id ('daily','marine','dandy','base',...) or legacy outfit id
  let asset = 'base';
  const found = list.find((s) => s.id === raw);
  if (found) asset = found.asset || 'base';
  else if (g === 'f') asset = (raw === 'base') ? 'base' : (raw === 'sailor' || raw === 'overalls') ? 'sailor' : (raw === 'dandy' ? 'dandy' : 'cardigan');
  else asset = (raw === 'base') ? 'base' : (raw === 'hoodie' || raw === 'overalls') ? 'hoodie' : (raw === 'dandy' ? 'dandy' : 'tee');
  if (p === 4) {
    // 100% outfit-matched catch pose! Never switch to a different outfit when holding a fish.
    const ck = `v7_${g}_${asset}_catch`;
    if (IMG[ck] && IMG[ck].complete && IMG[ck].naturalWidth > 0) return ck;
    const fk = `v7_${g}_${asset}_front`;
    return (IMG[fk] && IMG[fk].complete && IMG[fk].naturalWidth > 0) ? fk : null;
  }
  const dir = ['front', 'right', 'back', 'left'][p] || 'front';
  const key = `v7_${g}_${asset}_${dir}`;
  return (IMG[key] && IMG[key].complete && IMG[key].naturalWidth > 0) ? key : null;
}

function chComposePose(g, p, L, acc) {
  const v7k = chV7Key(g, p, L);
  if (v7k) {
    const img = IMG[v7k];
    const isCatch = (p === 4);
    const cw = isCatch ? SHOW.w : CH.w;
    const ch = isCatch ? SHOW.h : CH.h;
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    // Preserve exact aspect ratio & foot baseline (y = ch - 6) so height NEVER shrinks or stretches!
    const sc = Math.min(cw / img.naturalWidth, ch / img.naturalHeight);
    const dw = Math.round(img.naturalWidth * sc);
    const dh = Math.round(img.naturalHeight * sc);
    const dx = Math.round((cw - dw) / 2);
    const dy = Math.round(ch - dh);
    ctx.drawImage(img, dx, dy, dw, dh);
    const out = new Uint8ClampedArray(ctx.getImageData(0, 0, cw, ch).data);
    const ref = chGetPose(g, 'base', p);
    const geo = (ref && ref.geo) ? ref.geo : ((CH_GEOM[g] && CH_GEOM[g][p]) || { side: (p === 1 || p === 3), face: (p === 3 ? -1 : 1), lm: {} });
    const zone = (ref && ref.zone) ? ref.zone : new Uint8Array(cw * ch);
    return { out: out, zone: zone, geo: geo, w: cw, h: ch };
  }
  const topId = (L && L.top && CH_OUTFITS.some((o) => o.id === L.top)) ? L.top : ((L && L.outfit) || 'base');
  const botId = (L && L.bottom && CH_OUTFITS.some((o) => o.id === L.bottom)) ? L.bottom : topId;
  const shoId = (L && L.shoes && CH_OUTFITS.some((o) => o.id === L.shoes)) ? L.shoes : topId;
  const topPose = chGetPose(g, topId, p);
  const out = new Uint8ClampedArray(topPose.base);
  const zone = topPose.zone;
  const geo = CH_GEOM[g][p];
  const W = CH.w, H = CH.h;
  const waistY = g === 'f' ? 326 : 330;
  const ankleY = 384;
  // 하의 교체: 옷마다 실제 허리/벨트 시작선이 달라(tee=344, sailor=332, overalls=326)
  // 하의의 실제 바지 시작선부터 당겨 붙여 상의 밑단(예: tee 분홍 띠)이 허리띠로 새지 않게 함
  const BOT_START = {
    f: { base: 326, overalls: 326, sailor: 332, tee: 344, hoodie: 326, coral: 326, sunset: 326, captain: 326 },
    m: { base: 330, overalls: 326, sailor: 333, tee: 327, hoodie: 339, coral: 326, sunset: 326, captain: 326 },
  };
  if (botId !== topId) {
    const botBase = chGetPose(g, botId, p).base;
    const isSide = (p === 1 || p === 3);
    const botY0 = (BOT_START[g] && BOT_START[g][botId]) || waistY;
    const botShift = botY0 - waistY;
    for (let y = waistY; y < ankleY; y++) {
      // 바지 영역(y < waistY + 46)만 botY0부터 당겨 붙여 상의 밑단(tee 분홍 띠) 차단,
      // 그 아래 다리 영역은 원본(y) 그대로 복사해 허벅지 세로 줄무늬 복제 완전 차단!
      const isBand = (y < waistY + 46);
      const sy = isBand ? Math.min(372, y + botShift) : y;
      const row = y * W;
      const srow = sy * W;
      const keepArms = (!isSide && y < 344);
      const x0 = keepArms ? 66 : 0;
      const x1 = keepArms ? 174 : W;
      for (let x = x0; x < x1; x++) {
        const i = (row + x) * 4;
        const j = (srow + x) * 4;
        out[i] = botBase[j]; out[i + 1] = botBase[j + 1]; out[i + 2] = botBase[j + 2]; out[i + 3] = botBase[j + 3];
      }
    }
  }
  // 신발 교체 (발목 이하 전체 폭)
  if (shoId !== topId) {
    const shoBase = chGetPose(g, shoId, p).base;
    for (let y = ankleY; y < H; y++) {
      const row = y * W;
      for (let x = 0; x < W; x++) {
        const i = (row + x) * 4;
        out[i] = shoBase[i]; out[i + 1] = shoBase[i + 1]; out[i + 2] = shoBase[i + 2]; out[i + 3] = shoBase[i + 3];
      }
    }
  }
  if (L.hat) {
    // 모자 착용 시: 찌꺼기 없는 깔끔한 기본 머리(base) 위에 모자만 얹고,
    // 모자 왕관 곡선 밖/위로 삐져나오는 2~3px 머리 모서리를 정확히 잘라냄
    const hp = chGetPatch('hat', g, L.hat, p);
    if (hp) {
      const hw = hp.w, hh = hp.h, hd = hp.data;
      let minCy = H, widestCy = 0, widestW = -1;
      const lx = new Int16Array(H), rx = new Int16Array(H);
      lx.fill(-1); rx.fill(-1);
      for (let yy = 0; yy < hh; yy++) {
        const cy = hp.y + yy; if (cy < 0 || cy >= H) continue;
        let a = -1, b = -1;
        for (let xx = 0; xx < hw; xx++) {
          if (hd[(yy * hw + xx) * 4 + 3] >= 128) {
            const cx = hp.x + xx;
            if (a < 0) a = cx;
            b = cx;
          }
        }
        if (a >= 0) {
          lx[cy] = a; rx[cy] = b;
          if (cy < minCy) minCy = cy;
          if (b - a > widestW) { widestW = b - a; widestCy = cy; }
        }
      }
      for (let cy = 0; cy < minCy; cy++) {
        for (let cx = 0; cx < W; cx++) out[(cy * W + cx) * 4 + 3] = 0;
      }
      for (let cy = minCy; cy < widestCy; cy++) {
        if (lx[cy] >= 0) {
          for (let cx = 0; cx < lx[cy]; cx++) out[(cy * W + cx) * 4 + 3] = 0;
          for (let cx = rx[cy] + 1; cx < W; cx++) out[(cy * W + cx) * 4 + 3] = 0;
        }
      }
    }
    chApplyPatch(out, 'hat', g, L.hat, p);
  } else {
    const hId = chHairId(g, L.hair);
    // 여캐 포니테일 착용 시: 기본 단발머리(ch_f0)의 양옆 뭉툭한 단발 덩어리가
    // 포니테일 아래로 튀어나와 양옆머리+1px 실선을 만들므로 먼저 바깥 단발을 깔끔히 제거
    if (g === 'f' && hId === 'pony') {
      const hp = chGetPatch('hair', g, hId, p);
      if (hp) {
        for (let y = 0; y < Math.min(H, 236); y++) {
          for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            if (out[i + 3] === 0) continue;
            const pxX = x - hp.x, pxY = y - hp.y;
            const inPatch = (pxX >= 0 && pxX < hp.w && pxY >= 0 && pxY < hp.h && hp.data[(pxY * hp.w + pxX) * 4 + 3] >= 128);
            if (!inPatch && (x < 68 || x >= 172 || y < 110 || (p === 2 && y < 228))) {
              out[i + 3] = 0;
            }
          }
        }
      }
    }
    chApplyPatch(out, 'hair', g, hId, p);
    // 헤어 합성 경계(기본 머리 ↔ 새 헤어)에 남는 1px 투명 실선(흰 계단) 2회 밀봉
    for (let pass = 0; pass < 2; pass++) {
      const copy = new Uint8ClampedArray(out);
      for (let y = 2; y < Math.min(H - 2, 260); y++) {
        for (let x = 2; x < W - 2; x++) {
          const i = (y * W + x) * 4;
          if (copy[i + 3] >= 128) continue;
          const up = ((y - 1) * W + x) * 4, dn = ((y + 1) * W + x) * 4;
          const lt = (y * W + (x - 1)) * 4, rt = (y * W + (x + 1)) * 4;
          const nOpaque = (copy[up + 3] >= 128) + (copy[dn + 3] >= 128) + (copy[lt + 3] >= 128) + (copy[rt + 3] >= 128);
          if (nOpaque >= 2 && ((copy[up + 3] >= 128 && copy[dn + 3] >= 128) || (copy[lt + 3] >= 128 && copy[rt + 3] >= 128) || nOpaque >= 3)) {
            const src = copy[up + 3] >= 128 ? up : copy[lt + 3] >= 128 ? lt : copy[rt + 3] >= 128 ? rt : dn;
            out[i] = copy[src]; out[i + 1] = copy[src + 1]; out[i + 2] = copy[src + 2]; out[i + 3] = 255;
          }
        }
      }
    }
  }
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
function chArrToCanvas(arr, w, h) {
  w = w || CH.w; h = h || CH.h;
  const cv = mkCanvas(w, h);
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const id = g.createImageData(w, h); id.data.set(arr); g.putImageData(id, 0, 0);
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
  const showoff = chArrToCanvas(showComp.out, showComp.w || SHOW.w, showComp.h || SHOW.h);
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
