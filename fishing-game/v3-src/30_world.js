/* ============================================================
   30_world — 4개 섬 월드 데이터 · 존 판정 · 렌더링(맵·물빛·날씨·밤·개체)
   ============================================================ */
const SHADOWS_0 = [
  [640, 220], [700, 300], [580, 180], [720, 520], [660, 620], [900, 620], [300, 680], [120, 620], [980, 300], [520, 600],
];

/* 공통 고정 NPC 위치 (섬마다 같은 배치 — 민아 · 꼬까 · 갈치 선장) */
function fixedNpcDefs() {
  return [
    { id: 'mina', name: '민아', spr: 1, por: 1, x: 322, y: 302, dir: 'down', h: 66, r: 12 },
    { id: 'captain', name: '갈치 선장', spr: 2, por: 2, x: 822, y: 414, dir: 'down', h: 74, r: 13 },
    { id: 'chicken', name: '꼬까', spr: 3, por: 3, x: 598, y: 264, dir: 'down', h: 44, r: 11 },
  ];
}
const COMMON_OBJECTS = [
  { id: 'shop', name: '상점', x: 322, y: 274, r: 54 },
  { id: 'wardrobe', name: '꼬까의 옷장', x: 537, y: 268, r: 40 },
  { id: 'recycle', name: '재활용 기계', x: 432, y: 402, r: 42 },
  { id: 'ferry', name: '나룻배', x: 840, y: 470, r: 60 },
];
const COMMON_LIGHTS = [
  { x: 480, y: 346, r: 130, col: [255, 214, 130], a: 0.55 },
  { x: 892, y: 344, r: 120, col: [255, 214, 130], a: 0.5 },
  { x: 392, y: 232, r: 110, col: [255, 224, 150], a: 0.38 },
  { x: 537, y: 222, r: 80, col: [255, 190, 140], a: 0.3 },
];
const STONES_0 = [[872, 530], [902, 534], [932, 528], [962, 534], [992, 528], [1022, 532], [1052, 522], [1060, 496], [1060, 470], [1057, 444]];

const ISLAND_WORLDS = [
  { // 0 · 산호초 섬 (기존 그대로)
    id: 0, w: 1344, h: 756, spawn: { x: 424, y: 312, dir: 'down' },
    theme: 'calm', lamp: true, nightCol: [12, 24, 64], ambience: null,
    npcDefs: [
      { id: 'grandpa', name: '박씨 할아버지', spr: 0, por: 0, x: 520, y: 322, dir: 'down', h: 74, r: 13 },
      ...fixedNpcDefs(),
      { id: 'cat', name: '고등어', spr: 4, por: 4, x: 390, y: 404, dir: 'down', h: 44, r: 11 },
      { id: 'child', name: '초롱이', spr: 5, por: 5, x: 176, y: 356, dir: 'down', h: 62, r: 12 },
      { id: 'spirit', name: '등불 지기', spr: 6, por: 6, x: 1306, y: 486, dir: 'left', h: 50, r: 11, hidden: true, quest: 'spirit' },
    ],
    objects: COMMON_OBJECTS,
    lights: COMMON_LIGHTS,
    stones: STONES_0,
    tideRect: { x0: 1108, y0: 410, x1: 1334, y1: 452 },
    zoneNames: ['모래 해변', '부두', '산호초', '조수웅덩이'],
    secretBanner: '산호초 조수웅덩이 — 특별한 물고기가 모여드는 곳',
    secretToast: '도감 노트: 산호초 조수웅덩이 발견! (업적: 산호초 탐험가)',
    shadows: SHADOWS_0,
  },
  { // 1 · 열대 바다 섬
    id: 1, w: 1344, h: 756, spawn: { x: 424, y: 312, dir: 'down' },
    theme: 'calm1', lamp: true, nightCol: [10, 28, 58], ambience: { col: [255, 240, 190], a: 0.045, motes: 'sun' },
    npcDefs: [
      { id: 'i2_surfer', name: '하늘이', spr: 7, por: 7, x: 176, y: 356, dir: 'right', h: 64, r: 12, quest: 'surf' },
      ...fixedNpcDefs(),
      { id: 'i2_shell', name: '소라', spr: 8, por: 8, x: 520, y: 322, dir: 'down', h: 60, r: 12, quest: 'shell' },
      { id: 'i2_crab', name: '뚱게', spr: 9, por: 9, x: 390, y: 404, dir: 'down', h: 42, r: 11, quest: 'crab' },
      { id: 'i2_hidden', name: '???', spr: 10, por: 10, x: 1234, y: 154, dir: 'down', h: 60, r: 11, hidden: true, quest: 'lagoon' },
    ],
    objects: COMMON_OBJECTS,
    lights: COMMON_LIGHTS,
    stones: STONES_0,
    tideRect: { x0: 1206, y0: 132, x1: 1262, y1: 176 },
    zoneNames: ['열대 해변', '야자 부두', '산호 산책로', '에메랄드 여울'],
    secretBanner: '산호 산책로 너머 비밀 산호 여울',
    secretToast: '도감 노트: 열대 바다 섬의 비밀 장소 발견!',
    shadows: SHADOWS_0,
  },
  { // 2 · 안개 낀 바위섬
    id: 2, w: 1344, h: 756, spawn: { x: 424, y: 312, dir: 'down' },
    theme: 'calm2', lamp: true, nightCol: [10, 22, 46], ambience: { col: [150, 182, 206], a: 0.12, motes: 'mist' },
    npcDefs: [
      { id: 'i3_guide', name: '한결', spr: 11, por: 11, x: 176, y: 356, dir: 'right', h: 64, r: 12, quest: 'mist' },
      ...fixedNpcDefs(),
      { id: 'i3_cook', name: '다온', spr: 12, por: 12, x: 520, y: 322, dir: 'down', h: 60, r: 12, quest: 'teapot' },
      { id: 'i3_seal', name: '흰곰', spr: 13, por: 13, x: 390, y: 404, dir: 'down', h: 44, r: 11, quest: 'seal' },
      { id: 'i3_hidden', name: '???', spr: 14, por: 14, x: 1318, y: 520, dir: 'left', h: 56, r: 11, hidden: true, quest: 'fogbell' },
    ],
    objects: COMMON_OBJECTS,
    lights: COMMON_LIGHTS.concat([
      { x: 1044, y: 110, r: 220, col: [255, 228, 150], a: 0.62 },   // 등대 불빛
      { x: 1290, y: 300, r: 110, col: [255, 210, 140], a: 0.30 },   // 바위굴 등불
    ]),
    stones: STONES_0,
    tideRect: { x0: 1292, y0: 494, x1: 1340, y1: 546 },
    zoneNames: ['안개 자갈밭', '낡은 부두', '바위 절벽', '등대 바위굴'],
    secretBanner: '등대 아래 비밀 바위굴',
    secretToast: '도감 노트: 안개 낀 바위섬의 비밀 장소 발견!',
    shadows: SHADOWS_0,
  },
  { // 3 · 신비로운 호수 섬
    id: 3, w: 1344, h: 756, spawn: { x: 424, y: 312, dir: 'down' },
    theme: 'calm3', lamp: true, nightCol: [6, 24, 48], ambience: { col: [16, 66, 74], a: 0.20, motes: 'firefly' },
    npcDefs: [
      { id: 'i4_lotus', name: '연화', spr: 15, por: 15, x: 176, y: 356, dir: 'right', h: 60, r: 12, quest: 'lotus' },
      ...fixedNpcDefs(),
      { id: 'i4_ferry', name: '도담', spr: 16, por: 16, x: 520, y: 322, dir: 'down', h: 64, r: 12, quest: 'oar' },
      { id: 'i4_otter', name: '반디', spr: 17, por: 17, x: 390, y: 404, dir: 'down', h: 42, r: 11, quest: 'otter' },
      { id: 'i4_hidden', name: '???', spr: 18, por: 18, x: 1300, y: 500, dir: 'left', h: 58, r: 11, hidden: true, quest: 'deep' },
    ],
    objects: COMMON_OBJECTS,
    lights: COMMON_LIGHTS.concat([
      { x: 250, y: 480, r: 120, col: [180, 255, 200], a: 0.30 },   // 석문 등불
      { x: 1180, y: 370, r: 120, col: [140, 255, 210], a: 0.32 },  // 연꽃 여울
    ]),
    stones: STONES_0,
    tideRect: { x0: 1274, y0: 474, x1: 1326, y1: 526 },
    zoneNames: ['호숫가', '연꽃 부두', '버들 습지', '석문 여울'],
    secretBanner: '석문 너머 비밀 연꽃 여울',
    secretToast: '도감 노트: 신비로운 호수 섬의 비밀 장소 발견!',
    shadows: SHADOWS_0,
  },
];
let WORLD = ISLAND_WORLDS[0];
const TILE = 4;

function inRect(x, y, x0, y0, x1, y1) { return x >= x0 && x <= x1 && y >= y0 && y <= y1; }
function zoneAt(x, y) {
  if (inRect(x, y, 1130, 300, 1300, 410) || inRect(x, y, 1085, 440, 1250, 535) || inRect(x, y, 1170, 400, 1255, 456)) return 3; // 여울/웅덩이
  if ((x < 380 && y > 585) || (x > 830 && y > 555)) return 2; // 산호초/절벽/습지
  if (x > 380 && x < 960 && y > 330 && y < 730) return 1; // 부두
  return 0; // 해변
}
function zoneNameAt(zone) { return (WORLD.zoneNames && WORLD.zoneNames[zone]) || ''; }

/* ---------------- 물빛 반짝임 좌표 (섬마다 물 타일 중 무작위 고정) ---------------- */
let WATER_SPOTS = [];
function seedWaterSpots(isl) {
  WATER_SPOTS = [];
  let s = 1234567 + (isl || 0) * 7919;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  let tries = 0;
  while (WATER_SPOTS.length < 170 && tries++ < 40000) {
    const x = Math.floor(rnd() * WORLD.w / 8) * 8, y = Math.floor(rnd() * WORLD.h / 8) * 8;
    if (!waterAt(x, y)) continue;
    WATER_SPOTS.push({ x: x, y: y, ph: rnd() * TAU, sp: 0.6 + rnd() * 1.4, k: rnd() });
  }
}
/* 지느러미(물고기 그림자) 10개 */
let SHADOWS = SHADOWS_0;

/* ---------------- 런타임 이펙트 ---------------- */
function spawnParticles(list, x, y, n, cols, spd, grav, up) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU; const v = rand(14, 42) * (spd || 1);
    list.push({
      x: x + rand(-3, 3), y: y + rand(-3, 3), vx: Math.cos(a) * v * rand(0.6, 1.5), vy: -rand(30, 70) * (spd || 1) * (up == null ? 1 : up),
      grav: grav == null ? 190 : grav, life: rand(0.35, 0.8), max: 0.8, col: pick(cols), size: Math.random() < 0.3 ? 2.2 : 1.4,
    });
  }
  if (list.length > 220) list.splice(0, list.length - 220);
}
function updateParticles(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]; p.life -= dt; if (p.life <= 0) { list.splice(i, 1); continue; }
    p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt;
  }
}

/* ============================================================
   월드 렌더링 (ctx는 이미 월드 좌표계로 scale 되어 있음)
   ============================================================ */
function drawWorldMap(g, R, t) {
  const cam = R.cam, vw = R.vw, vh = R.vh;
  // 맵 밖 상·하단은 가장자리 픽셀 늘림
  if (cam.y > 0) g.drawImage(SPR.map, 0, 0, WORLD.w, 1, 0, cam.y, WORLD.w, Math.ceil(cam.y));
  if (cam.y + vh < WORLD.h) {
    g.drawImage(SPR.map, 0, WORLD.h - 1, WORLD.w, 1, 0, WORLD.h, WORLD.w, cam.y + vh - WORLD.h + 2);
  }
  g.drawImage(SPR.map, 0, 0);
  // 징검다리
  for (const [sx, sy] of WORLD.stones) drawStone(g, sx, sy);
  // 물결 반짝임
  for (const s of WATER_SPOTS) {
    if (s.x < cam.x - 10 || s.x > cam.x + vw + 10 || s.y < cam.y - 10 || s.y > cam.y + vh + 10) continue;
    const tw = Math.sin(t * s.sp + s.ph);
    if (tw > 0.35) {
      g.fillStyle = 'rgba(235,250,255,' + (0.25 + tw * 0.35).toFixed(2) + ')';
      const w = 2 + tw * 3.5;
      g.fillRect(Math.round(s.x - w / 2), Math.round(s.y), Math.round(w), 1);
    }
  }
  // 물속 그림자
  for (let i = 0; i < SHADOWS.length; i++) {
    const [bx, by] = SHADOWS[i];
    const px = bx + Math.sin(t * 0.3 + i * 1.7) * 22, py = by + Math.cos(t * 0.23 + i) * 8;
    g.fillStyle = 'rgba(16,72,104,0.28)';
    g.beginPath(); g.ellipse(px, py, 9, 3, 0, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(px - 8, py); g.lineTo(px - 15, py - 4 + Math.sin(t * 4 + i) * 2); g.lineTo(px - 15, py + 4 + Math.sin(t * 4 + i) * 2); g.closePath(); g.fill();
  }
}

function drawStone(g, x, y) {
  g.fillStyle = 'rgba(20,60,80,0.35)'; g.beginPath(); g.ellipse(x, y + 3, 11, 5, 0, 0, TAU); g.fill();
  g.fillStyle = '#3a2a22'; g.beginPath(); g.ellipse(x, y, 10, 6, 0, 0, TAU); g.fill();
  g.fillStyle = '#a89478'; g.beginPath(); g.ellipse(x, y - 1, 8, 4.2, 0, 0, TAU); g.fill();
  g.fillStyle = '#c8b596'; g.beginPath(); g.ellipse(x - 2, y - 2, 4, 2, 0, 0, TAU); g.fill();
}

/* 물결(찌 주변 링) */
function drawRipples(g, R) {
  for (const r of R.ripples) {
    const a = clamp(r.life / r.max, 0, 1);
    g.strokeStyle = 'rgba(240,252,255,' + (a * 0.85).toFixed(2) + ')';
    g.lineWidth = 1.4;
    g.beginPath(); g.ellipse(r.x, r.y, r.r, r.r * 0.5, 0, 0, TAU); g.stroke();
  }
}

/* ---------------- 섬 분위기 (환경 색조 + 반딧불/안개/물빛 가루) ---------------- */
function drawAmbient(g, R, t) {
  const amb = WORLD.ambience; const cam = R.cam, vw = R.vw, vh = R.vh;
  if (!amb) return;
  if (amb.a > 0) { g.fillStyle = 'rgba(' + amb.col[0] + ',' + amb.col[1] + ',' + amb.col[2] + ',' + amb.a + ')'; g.fillRect(cam.x, cam.y, vw, vh); }
  const isl = WORLD.id;
  if (amb.motes === 'firefly') {
    // 반딧불이: 호수 위를 천천히 떠다니는 노란빛 입자
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 34; i++) {
      const sx = ((i * 397.3 + Math.sin(t * 0.25 + i) * 60 + t * (8 + (i % 5))) % (vw + 120)) + cam.x - 60;
      const sy = ((i * 211.7 + Math.cos(t * 0.31 + i * 1.7) * 40) % (vh + 100)) + cam.y - 50;
      const fl = 0.35 + 0.65 * Math.abs(Math.sin(t * (1.2 + (i % 4) * 0.35) + i));
      g.fillStyle = 'rgba(210,255,150,' + (0.55 * fl).toFixed(2) + ')';
      g.fillRect(Math.round(sx), Math.round(sy), 2, 2);
      g.fillStyle = 'rgba(170,255,120,' + (0.18 * fl).toFixed(2) + ')';
      g.fillRect(Math.round(sx) - 2, Math.round(sy) - 2, 6, 6);
    }
    g.restore();
  } else if (amb.motes === 'mist') {
    g.fillStyle = 'rgba(225,236,240,0.10)'; g.fillRect(cam.x, cam.y, vw, vh);
    for (let i = 0; i < 5; i++) {
      const fx = cam.x + (((i * 300 + t * (8 + i * 2)) % (vw + 360)) - 180);
      const fy = cam.y + vh * (0.18 + 0.17 * i);
      const gr = g.createRadialGradient(fx, fy, 10, fx, fy, 190);
      gr.addColorStop(0, 'rgba(236,242,246,0.15)'); gr.addColorStop(1, 'rgba(236,242,246,0)');
      g.fillStyle = gr; g.fillRect(fx - 190, fy - 190, 380, 380);
    }
  } else if (amb.motes === 'sun') {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 18; i++) {
      const sx = ((i * 523.1 + t * (10 + (i % 3) * 4)) % (vw + 80)) + cam.x - 40;
      const sy = ((i * 173.9 + Math.sin(t * 0.5 + i) * 20) % (vh + 80)) + cam.y - 40;
      const tw = Math.sin(t * (0.9 + (i % 4) * 0.3) + i * 2);
      if (tw > 0.3) { g.fillStyle = 'rgba(255,250,220,' + (0.40 * tw).toFixed(2) + ')'; g.fillRect(Math.round(sx), Math.round(sy), 2, 2); }
    }
    g.restore();
  }
}

/* ---------------- 밤 조명 ---------------- */
function drawNight(g, R, t) {
  const mins = S.time % 1440;
  let dark = 0;
  if (mins >= 1140 || mins < 300) dark = 0.46; // 20:00 ~ 05:00
  else if (mins >= 1020) dark = lerp(0.05, 0.46, (mins - 1020) / 120); // 17:00~20:00 (저녁 → 밤)
  else if (mins < 360) dark = lerp(0.46, 0.0, (mins - 300) / 60); // 05:00~06:00
  else if (mins >= 600 && mins < 1020) dark = 0;
  if (mins >= 300 && mins < 1020) dark = 0;
  R.nightAlpha = dark;
  const cam = R.cam, vw = R.vw, vh = R.vh;
  // 노을/새벽 색조
  if (mins >= 1020 && mins < 1260) {
    g.fillStyle = 'rgba(255,120,60,' + (0.10 * (1 - Math.abs(mins - 1140) / 120)).toFixed(3) + ')';
    g.fillRect(cam.x, cam.y, vw, vh);
  }
  if (dark > 0.01) {
    const nc = WORLD.nightCol || [12, 24, 64];
    g.fillStyle = 'rgba(' + nc[0] + ',' + nc[1] + ',' + nc[2] + ',' + dark.toFixed(3) + ')';
    g.fillRect(cam.x, cam.y, vw, vh);
    // 조명 (스크린 합성)
    g.save(); g.globalCompositeOperation = 'lighter';
    const lights = (WORLD.lights || []).slice();
    lights.push({ x: R.player.x, y: R.player.y - 20, r: 95, col: [255, 226, 160], a: 0.5 });
    for (const n of R.npcs) {
      if (n.id === 'child') lights.push({ x: n.x + 8, y: n.y - 22, r: 90, col: [255, 200, 120], a: 0.6 + Math.sin(t * 5) * 0.06 });
      if (n.hidden && hiddenVisible(n)) lights.push({ x: n.x + 8, y: n.y - 20, r: 85, col: [150, 230, 255], a: 0.5 });
    }
    for (const L of lights) {
      const gr = g.createRadialGradient(L.x, L.y, 2, L.x, L.y, L.r);
      const al = L.a * (dark / 0.46);
      gr.addColorStop(0, 'rgba(' + L.col[0] + ',' + L.col[1] + ',' + L.col[2] + ',' + (0.75 * al).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(' + L.col[0] + ',' + L.col[1] + ',' + L.col[2] + ',0)');
      g.fillStyle = gr; g.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
    }
    g.restore();
  }
  // 아침/낮 햇살
  if (mins >= 360 && mins < 1020) {
    const dayT = (mins - 360) / 660;
    g.fillStyle = 'rgba(255,240,190,' + (0.05 * Math.sin(dayT * Math.PI)).toFixed(3) + ')';
    g.fillRect(cam.x, cam.y, vw, vh);
  }
}

/* ---------------- 날씨 ---------------- */
const RAIN = [];
(function seedRain() {
  let s = 987654321;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < 140; i++) RAIN.push({ x: rnd(), y: rnd(), sp: 0.75 + rnd() * 0.6, l: 10 + rnd() * 10 });
})();
function drawWeather(g, R, t) {
  const w = S.weather; const cam = R.cam, vw = R.vw, vh = R.vh;
  const q = R.quality === 'low' ? 0.5 : 1;
  if (w === 'fog') {
    g.fillStyle = 'rgba(225,236,240,0.20)'; g.fillRect(cam.x, cam.y, vw, vh);
    for (let i = 0; i < 6; i++) {
      const fx = cam.x + (((i * 260 + t * (6 + i * 2)) % (vw + 300)) - 150);
      const fy = cam.y + vh * (0.15 + 0.15 * i);
      const gr = g.createRadialGradient(fx, fy, 10, fx, fy, 150);
      gr.addColorStop(0, 'rgba(238,244,246,0.20)'); gr.addColorStop(1, 'rgba(238,244,246,0)');
      g.fillStyle = gr; g.fillRect(fx - 150, fy - 150, 300, 300);
    }
  } else if (w === 'rain' || w === 'storm') {
    const n = Math.floor(RAIN.length * (w === 'storm' ? 1 : 0.6) * q);
    g.strokeStyle = w === 'storm' ? 'rgba(200,225,255,0.55)' : 'rgba(210,235,255,0.45)';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const r = RAIN[i];
      const rx = (r.x * (vw + 80) + t * 30 * r.sp) % (vw + 80) - 40 + cam.x;
      const ry = (r.y * (vh + 60) + t * 380 * r.sp) % (vh + 60) - 30 + cam.y;
      g.moveTo(rx, ry); g.lineTo(rx - 3, ry + r.l);
    }
    g.stroke();
    g.fillStyle = w === 'storm' ? 'rgba(20,30,60,0.18)' : 'rgba(40,60,90,0.08)';
    g.fillRect(cam.x, cam.y, vw, vh);
    if (w === 'storm') {
      // 번개 섬광
      const fl = Math.sin(t * 1.3) * Math.sin(t * 3.7) * Math.sin(t * 0.61);
      if (fl > 0.93) { g.fillStyle = 'rgba(255,255,240,' + (0.35 * (fl - 0.93) / 0.07).toFixed(2) + ')'; g.fillRect(cam.x, cam.y, vw, vh); }
    }
  } else if (w === 'clear' && R.nightAlpha < 0.05) {
    // 반짝이는 바다 빛무리 (낮)
    g.fillStyle = 'rgba(255,255,220,0.05)'; g.fillRect(cam.x, cam.y, vw, vh);
  }
}

/* ---------------- 개체 그리기 ---------------- */
function drawShadow(g, x, y, rw, rh) {
  g.fillStyle = 'rgba(20,40,50,0.30)';
  g.beginPath(); g.ellipse(x, y, rw, rh, 0, 0, TAU); g.fill();
}

function drawPlayerSprite(g, R, t) {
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
  drawShadow(g, p.x, p.y + 1, 10, 3.8);
  // 머리 위 자랑 자세 (정확히 2팔) + 머리 위 물고기
  if (R.held >= 0) {
    const so = SPR.showoff;
    g.drawImage(so, Math.round(feetX - SHOW.ax * s), Math.round(feetY - SHOW.ay * s), Math.round(SHOW.w * s), Math.round(SHOW.h * s));
    const it = S.bag[R.held];
    if (it && it.k === 'fish') {
      const f = FISH[it.sp]; const im = SPR.fish[it.sp];
      const fw = clamp(14 + Math.max(1, it.cm) * 0.48, 16, 92);
      const fh = fw * im.height / im.width;
      const handY = feetY - (SHOW.ay - SHOW.handY) * s;
      const cy = Math.round(handY - fh / 2 - 2);
      if (it.grade === 'legend') {
        g.save(); g.globalCompositeOperation = 'lighter';
        const gr = g.createRadialGradient(p.x, cy, 2, p.x, cy, fw * 0.8);
        gr.addColorStop(0, 'rgba(255,215,90,0.35)'); gr.addColorStop(1, 'rgba(255,215,90,0)');
        g.fillStyle = gr; g.fillRect(p.x - fw, cy - fw, fw * 2, fw * 2); g.restore();
      }
      g.drawImage(im, Math.round(p.x - fw / 2), Math.round(cy - fh / 2), Math.round(fw), Math.round(fh));
      const lbl = f.n + ' ' + it.cm + 'cm';
      g.font = 'bold 9px NeoDunggeunmo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const tw = g.measureText(lbl).width;
      g.fillStyle = 'rgba(24,32,44,0.78)'; g.fillRect(Math.round(p.x - tw / 2 - 4), Math.round(cy - fh / 2 - 15), Math.round(tw + 8), 12);
      g.fillStyle = it.grade === 'legend' ? '#ffd452' : '#fff8e6'; g.fillText(lbl, Math.round(p.x), Math.round(cy - fh / 2 - 9));
    }
    return;
  }
  g.drawImage(cv, Math.round(feetX - PF.ax * s), Math.round(feetY - PF.ay * s), Math.round(PF.fw * s), Math.round(PF.fh * s));
  // 손에 작게 쥔 낚싯대 (손 위치에 정확히 고정 · 몸을 가리지 않음)
  if (S.rodInHand && S.equip.rod) {
    const rodIdx = ROD_SPR[S.equip.rod] || 0;
    const hp = chHandPos(p.dir);
    const rodSize = 23;
    const ang = { down: 0.12, up: 0.12, right: -0.42, left: 0.42 }[p.dir] || 0.12;
    let hx = feetX + (hp.x - PF.ax) * s;
    let hy = feetY + (hp.y - PF.ay) * s;
    if (p.dir === 'down' || p.dir === 'up') {
      const sw = p.moving ? [0, 1, -1, 0][Math.floor(p.walkPhase) % 4] : 0;
      hy += sw * s;
    }
    const tip = drawHeldRod(g, rodIdx, hx, hy, rodSize, ang, p.dir);
    if (R.fish.state === 'cast' || R.fish.state === 'wait' || R.fish.state === 'bite') {
      g.strokeStyle = 'rgba(240,246,250,0.75)'; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(tip.x, tip.y); g.lineTo(R.fish.bob.x, R.fish.bob.y); g.stroke();
    }
  }
}

/* 손에 든 작은 낚싯대 — 손잡이가 손 위치에 오게 회전해서 그림. 낚싯대 끝 좌표(월드) 반환 */
function drawHeldRod(g, rodIdx, hx, hy, size, angle, dir) {
  const im = SPR.rod[rodIdx] || SPR.rod[0];
  const mirror = dir === 'left';
  const th = mirror ? -angle : angle;
  g.save();
  g.translate(Math.round(hx), Math.round(hy));
  if (mirror) g.scale(-1, 1);
  g.rotate(th);
  if (im) g.drawImage(im, -0.10 * size, -0.90 * size, size, size);
  g.restore();
  const vx = 0.80 * size, vy = -0.82 * size;
  const ca = Math.cos(th), sa = Math.sin(th);
  let tx = hx + (vx * ca - vy * sa), ty = hy + (vx * sa + vy * ca);
  if (mirror) tx = hx - (vx * ca - vy * sa);
  return { x: tx, y: ty };
}

/* 가로등 전경(기둥·랜턴·밑동) — 플레이어가 밑동보다 위(뒤)에 있을 때만 덮어 그려 Y-sort */
function drawLampFg(g) {
  const L = SPR.lamp; if (!SPR.lampFg || !L) return;
  g.drawImage(SPR.lampFg, L.x, L.y, L.w, L.h);
}

function drawNpcSprite(g, n, t, R) {
  const im = SPR.npc[n.spr]; if (!im) return;
  const sc = n.h / im.height;
  const w = im.width * sc, h = n.h;
  const hopId = n.id === 'chicken' || n.id === 'i2_crab' || n.id === 'i3_seal' || n.id === 'i4_otter' || n.id === 'cat';
  const bob = Math.sin(t * 2.1 + n.x * 0.05) * (hopId ? 1.6 : 0.9);
  const hop = hopId ? Math.abs(Math.sin(t * 3.2)) * 2.4 : 0;
  drawShadow(g, n.x, n.y + 1, Math.max(8, w * 0.32), Math.max(3, w * 0.13));
  g.drawImage(im, Math.round(n.x - w / 2), Math.round(n.y - h + bob - hop), Math.round(w), Math.round(h));
  // v1.2.0: NPC 머리 위 투명 외곽선 이름표 (히든 NPC는 스포 방지를 위해 ??? 유지)
  if (n.name) {
    const label = (n.hidden && (!S.quests || !S.quests[n.quest] || S.quests[n.quest].state === 'none')) ? '???' : n.name;
    const ny = Math.round(n.y - h + bob - hop - 8);
    g.save();
    g.font = 'bold 12px NeoDunggeunmo, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.lineWidth = 3.5;
    g.strokeStyle = 'rgba(20, 28, 36, 0.9)';
    g.strokeText(label, Math.round(n.x), ny);
    g.fillStyle = n.hidden ? '#ffe48a' : '#fff8e8';
    g.fillText(label, Math.round(n.x), ny);
    g.restore();
  }
}

function drawFlopping(g, R, t) {
  for (const fl of R.flopping) {
    const life = fl.t / fl.tMax;
    const wob = Math.sin(t * 16 + fl.seed) * 0.35;
    const hop = Math.abs(Math.sin(t * 9 + fl.seed)) * 6;
    drawShadow(g, fl.x, fl.y + 2, fl.chest ? 14 : 13, 4.5);
    if (fl.chest) {
      drawChest(g, fl.x, fl.y - 12 - hop, t, true);
    } else {
      const w = clamp(24 + fl.cm * 0.28, 26, 54);
      drawFishSprite(g, fl.speciesId, fl.x, fl.y - 10 - hop, w, fl.x > R.player.x, wob);
    }
    // 카운트다운 링 + 숫자
    const cx = fl.x, cy = fl.y - (fl.chest ? 34 : 30);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(20,30,40,0.55)';
    g.beginPath(); g.arc(cx, cy, 11, 0, TAU); g.stroke();
    g.strokeStyle = fl.t < 3.5 ? '#ff6a5a' : '#ffe07a';
    g.beginPath(); g.arc(cx, cy, 11, -Math.PI / 2, -Math.PI / 2 + TAU * life); g.stroke();
    g.fillStyle = '#fff8e8'; g.font = 'bold 11px NeoDunggeunmo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(Math.ceil(fl.t) + '', cx, cy + 0.5);
    if (fl.t < 3.5) {
      // 갈매기 접근
      const k = 1 - fl.t / 3.5;
      const gx = fl.x + 90 * (1 - k) * Math.sign(R.player.x - fl.x || 1);
      const gy = fl.y - 80 * (1 - k) - 6 + Math.sin(t * 10) * 3;
      drawGull(g, gx, gy, 26, Math.floor(t * 9) % 2);
    }
  }
}

function drawGull(g, x, y, size, frame) {
  const wing = frame ? -6 : 4;
  g.save(); g.translate(Math.round(x), Math.round(y));
  g.fillStyle = '#3a3238';
  g.beginPath(); g.ellipse(0, 0, size * 0.42, size * 0.24, 0, 0, TAU); g.fill();
  g.fillStyle = '#f8f6f0';
  g.beginPath(); g.ellipse(0, -1, size * 0.36, size * 0.19, 0, 0, TAU); g.fill();
  // 날개
  g.fillStyle = '#e8e6e0';
  g.beginPath(); g.moveTo(-2, 0); g.lineTo(-size * 0.5, wing - 4); g.lineTo(-size * 0.1, wing * 0.4); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(2, 0); g.lineTo(size * 0.5, wing - 4); g.lineTo(size * 0.1, wing * 0.4); g.closePath(); g.fill();
  // 부리
  g.fillStyle = '#f2a23a'; g.beginPath(); g.moveTo(size * 0.36, -2); g.lineTo(size * 0.56, 1); g.lineTo(size * 0.36, 3); g.closePath(); g.fill();
  g.fillStyle = '#222'; g.fillRect(size * 0.2, -3, 2, 2);
  g.restore();
}

function drawChest(g, x, y, t, glow) {
  // 픽셀 보물 상자 (나무 + 금색 테두리)
  const w = 30, h = 24;
  const x0 = Math.round(x - w / 2), y0 = Math.round(y - h / 2);
  if (glow) {
    g.save(); g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(x, y, 2, x, y, 32);
    gr.addColorStop(0, 'rgba(255,220,110,' + (0.30 + Math.sin(t * 6) * 0.12).toFixed(2) + ')'); gr.addColorStop(1, 'rgba(255,220,110,0)');
    g.fillStyle = gr; g.fillRect(x - 32, y - 32, 64, 64); g.restore();
  }
  g.fillStyle = '#3a2418'; g.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
  g.fillStyle = '#9a5c2e'; g.fillRect(x0, y0, w, h * 0.52);
  g.fillStyle = '#7a4622'; g.fillRect(x0, y0 + h * 0.52, w, h * 0.48);
  g.fillStyle = '#ffd24a'; g.fillRect(x0, y0 + h * 0.46, w, 3);
  g.fillRect(x0 + w / 2 - 3, y0 + h * 0.36, 6, 8);
  g.fillStyle = '#3a2418'; g.fillRect(x0 + w / 2 - 1, y0 + h * 0.48, 2, 3);
  g.fillStyle = '#ffe89a'; g.fillRect(x0 + 2, y0 + 2, 4, 2);
}

/* ---------------- 이름표 & 말풍선 (캔버스 · v1.1: 배경 박스 없이 외곽선 글자만) ---------------- */
function drawNameTag(g, x, y, text, opt) {
  opt = opt || {};
  const fs = opt.fs || 11;
  g.save();
  g.font = 'bold ' + fs + 'px NeoDunggeunmo, monospace';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const tx = Math.round(x), ty = Math.round(y - (fs + 5) / 2 + 0.5);
  // 배경 박스/알약 없이 — 어두운 외곽선(strokeText) + 밝은 글자로 모래·물 위 어디서도 또렷하게
  g.lineJoin = 'round'; g.miterLimit = 2;
  g.lineWidth = 3;
  g.strokeStyle = opt.stroke || '#1b2430';
  g.strokeText(text, tx, ty);
  g.fillStyle = opt.col || '#fff8e6';
  g.fillText(text, tx, ty);
  g.restore();
}

function drawBubble(g, x, y, text, opt) {
  opt = opt || {};
  const fs = 12;
  g.save();
  g.font = 'bold ' + fs + 'px NeoDunggeunmo, monospace';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // 줄바꿈
  const maxW = 150;
  const lines = [];
  let cur = '';
  for (const ch of String(text)) {
    if (g.measureText(cur + ch).width > maxW) { lines.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) lines.push(cur);
  // 배경 박스·꼬리 없이 — 글자만 외곽선과 함께 떠 있게 (y 는 기존 말풍선 아랫변 기준)
  const lh = fs + 4;
  const y0 = Math.round(y - lines.length * lh + lh / 2);
  g.lineJoin = 'round'; g.miterLimit = 2;
  g.lineWidth = 3.4;
  g.strokeStyle = opt.stroke || '#1b2430';
  g.fillStyle = opt.col || '#ffffff';
  for (let i = 0; i < lines.length; i++) {
    const ly = y0 + i * lh;
    g.strokeText(lines[i], x, ly);
    g.fillText(lines[i], x, ly);
  }
  g.restore();
}

/* ---------------- 상호작용 프롬프트 ---------------- */
function drawPrompt(g, x, y, label, t) {
  const bob = Math.sin(t * 5) * 1.5;
  g.font = 'bold 10px NeoDunggeunmo, monospace';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const tw = g.measureText(label).width;
  const w = Math.max(20, tw + 14), h = 17;
  const bx = Math.round(x - w / 2), by = Math.round(y - h + bob);
  g.fillStyle = 'rgba(22,30,42,0.85)'; g.fillRect(bx, by, w, h);
  g.strokeStyle = '#ffe07a'; g.lineWidth = 1.5; g.strokeRect(bx + 0.5, by + 0.5, w - 1, h - 1);
  g.fillStyle = '#ffe07a'; g.fillText(label, Math.round(x), Math.round(by + h / 2 + 0.5));
}
