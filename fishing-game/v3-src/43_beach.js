/* ============================================================
   43_beach — v1.1 해변에 밀려온 쓰레기 (소프트락 구제)
   · 섬마다 모래 해변(걷기 가능 · 물 아님 · 건물/오브젝트/NPC 와 떨어진 곳)에만 스폰
   · 첫 입장 시 2개, 이후 60~90초마다 1개씩 (섬 최대 4개)
   · F 키 / 클릭으로 줍기 → 기존 가방 쓰레기(addTrash) +1 → 재활용 기계 → 토큰 → 기본 미끼 흐름 그대로
   ============================================================ */
const BEACH_MAX = 3; // v1.2.0: 상점 미끼 가치 보존을 위해 최대 3개 · 3.5~5분 주기로 상향
const BEACH_BUCKET_MS = 240000; // 4분 공통 버킷 — 모든 접속자가 같은 시각·같은 위치의 쓰레기를 봄
const BEACH_TYPES = ['bottle', 'can', 'glass', 'buoy', 'weed'];
const BEACH_TRASH_NAME = { bottle: '플라스틱 병', can: '빈 캔', glass: '유리병', buoy: '낡은 부표', weed: '해초 뭉치' };
// 섬별 '검증된 모래 해변' 후보 좌표 — 마스크(걷기·물)와 맵 이미지로 직접 확인한 자리만 사용하고,
// 스폰 직전에 beachSpotValid() 로 한 번 더 검사한다.
const BEACH_SPOTS = [
  [[362, 466], [474, 50], [178, 514], [714, 266], [42, 538], [1058, 322], [1130, 434]],
  [[354, 482], [194, 530], [722, 282], [42, 538], [1058, 482], [1018, 298], [1210, 250], [1234, 530]],
  [[314, 498], [474, 42], [162, 514], [706, 258], [1066, 378], [1266, 434]],
  [[354, 466], [466, 42], [42, 530], [226, 514], [706, 258], [1066, 378]],
];
const BEACH_TRASH = [[], [], [], []];   // island → [{ id, kind:'beach', x, y, type, seed, born }]
const BEACH_NEXT = [0, 0, 0, 0];        // island → 다음 밀려옴까지 남은 시간(초)
const BEACH_EL = [0, 0, 0, 0];          // island → 경과 시간(초)
const BEACH_INITED = [false, false, false, false];
let _beachSeq = 0;

function beachHash(n) {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function beachSpotValid(x, y) {
  // 1) 걷기 가능 + 물 아님 (20_assets 의 마스크 판정 walkAt/waterAt 그대로) — 8px 반경도 막힘 없이 걷기 가능해야 함
  for (let dy = -8; dy <= 8; dy += 4) {
    for (let dx = -8; dx <= 8; dx += 4) {
      if (!walkAt(x + dx, y + dy) || waterAt(x + dx, y + dy)) return false;
    }
  }
  // 2) 상점·옷장·재활용 기계·나룻배 반경 밖
  for (const o of (WORLD.objects || [])) if (Math.hypot(x - o.x, y - o.y) < o.r + 22) return false;
  // 3) NPC 와 너무 가깝지 않게 (F 프롬프트가 대화에 뺏기지 않도록)
  for (const n of (R.npcs || [])) if (Math.hypot(x - n.x, y - n.y) < 54) return false;
  return true;
}
function beachSpotsFree(island) {
  const out = [];
  for (const [x, y] of (BEACH_SPOTS[island] || [])) {
    if (!beachSpotValid(x, y)) continue;
    if (BEACH_TRASH[island].some((t) => Math.hypot(t.x - x, t.y - y) < 44)) continue;
    out.push([x, y]);
  }
  return out;
}
function beachSpawn(island, nearSpawn, slotIdx) {
  const free = beachSpotsFree(island);
  if (!free.length) return null;
  const bucket = Math.floor(Date.now() / BEACH_BUCKET_MS);
  const h1 = beachHash(bucket * 31 + island * 977 + (slotIdx || 0) * 13);
  const h2 = beachHash(bucket * 53 + island * 613 + (slotIdx || 0) * 29);
  const pick = free[Math.floor(h1 * free.length) % free.length];
  const type = BEACH_TYPES[Math.floor(h2 * BEACH_TYPES.length) % BEACH_TYPES.length];
  const item = { id: ++_beachSeq, kind: 'beach', x: pick[0], y: pick[1], type: type, seed: h1 * 10, born: R.t || 0 };
  BEACH_TRASH[island].push(item);
  return item;
}

/** 섬 진입 시 — 공통 4분 버킷 기준 1~2개 배치, 이후 3.5~5분마다 1개씩 (최대 3개) */
function beachOnEnter(island) {
  island = clamp(island | 0, 0, 3);
  if (BEACH_INITED[island]) return;
  BEACH_INITED[island] = true;
  beachSpawn(island, true, 0); beachSpawn(island, true, 1);
  BEACH_NEXT[island] = rand(210, 300);
  BEACH_EL[island] = 0;
}

/** 매 프레임 — 현재 섬에서 3.5~5분마다 1개씩 (최대 3개) 공통 시드로 밀려온다 */
function beachTick(dt) {
  if (!S || !R.started) return;
  const island = clamp(S.island | 0, 0, 3);
  if (!BEACH_INITED[island]) beachOnEnter(island);
  BEACH_EL[island] += dt;
  if (BEACH_EL[island] >= BEACH_NEXT[island]) {
    BEACH_EL[island] = 0;
    BEACH_NEXT[island] = rand(210, 300);
    if (BEACH_TRASH[island].length < BEACH_MAX) beachSpawn(island, false, BEACH_TRASH[island].length);
  }
}

function beachList() { return S ? BEACH_TRASH[clamp(S.island | 0, 0, 3)] : []; }
function nearestBeachTrash(range) {
  const r = range || 34;
  let best = null, bd = r * r;
  for (const t of beachList()) {
    const dx = t.x - R.player.x, dy = t.y - R.player.y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
function beachTrashAtWorld(x, y) {
  for (const t of beachList()) {
    if (Math.abs(t.x - x) <= 16 && Math.abs(t.y - y) <= 16 && Math.hypot(t.x - R.player.x, t.y - R.player.y) <= 44) return t;
  }
  return null;
}
function pickBeachTrash(t) {
  if (!t) return false;
  const island = clamp(S.island | 0, 0, 3);
  const arr = BEACH_TRASH[island];
  const i = arr.indexOf(t); if (i < 0) return false;
  const added = addTrash(1);            // 기존 '쓰레기' 가방 아이템과 같은 칸에 쌓인다 (재활용 기계가 그대로 인식)
  if (!added) { toast('가방이 가득 찼어요! 재활용 기계에서 쓰레기를 토큰으로 바꿔 주세요', 'bad'); AudioSys.sfx('deny'); return false; }
  arr.splice(i, 1);
  S.counters.trashPicked = (S.counters.trashPicked | 0) + 1;
  AudioSys.sfx('trashPick');
  spawnParticles(R.particles, t.x, t.y - 4, 7, ['#ffffff', '#bff3ff', '#ffe9a8'], 0.8, 120, 0.9);
  toast('해변 쓰레기를 주웠어요! (재활용 기계에서 미끼로 교환 가능)', 'good');
  updateHotbar(); queueSave();
  return true;
}

/* ---------------- 렌더: 밀려온 쓰레기 (작은 픽셀아트 · 파도에 살짝 흔들림) ---------------- */
function drawBeachTrash(g, R, t) {
  const arr = beachList();
  for (const tr of arr) drawTrashSprite(g, tr.type, tr.x, tr.y, t, tr.seed);
}
function drawTrashSprite(g, type, x, y, t, seed) {
  const bob = Math.sin(t * 2.2 + seed) * 1.2;       // 파도에 살짝 흔들리는 보빙
  const px = Math.round(x), py = Math.round(y + bob);
  // 젖은 모래 그림자
  g.fillStyle = 'rgba(24,58,74,0.28)'; g.beginPath(); g.ellipse(px, y + 2, 9, 3.2, 0, 0, TAU); g.fill();
  if (type === 'bottle') {
    // 플라스틱 병 (누워 있음)
    g.fillStyle = '#3a4a56'; g.fillRect(px - 9, py - 8, 16, 8);
    g.fillStyle = '#cdeef8'; g.fillRect(px - 8, py - 7, 14, 6);
    g.fillStyle = '#7fd4ee'; g.fillRect(px - 3, py - 7, 5, 6);
    g.fillStyle = '#ffffff'; g.fillRect(px - 7, py - 6, 4, 1);
    g.fillStyle = '#2a6b8a'; g.fillRect(px + 5, py - 6, 2, 3);
    g.fillStyle = '#e8f8ff'; g.fillRect(px + 6, py - 5, 2, 3);
  } else if (type === 'can') {
    // 빈 캔
    g.fillStyle = '#3a2a1e'; g.fillRect(px - 6, py - 9, 12, 9);
    g.fillStyle = '#d8dde4'; g.fillRect(px - 5, py - 8, 10, 7);
    g.fillStyle = '#e0443a'; g.fillRect(px - 5, py - 6, 10, 3);
    g.fillStyle = '#ffffff'; g.fillRect(px - 4, py - 8, 2, 6);
    g.fillStyle = '#8a96a2'; g.fillRect(px - 4, py - 2, 8, 1);
  } else if (type === 'glass') {
    // 유리병
    g.fillStyle = '#1e3a2c'; g.fillRect(px - 9, py - 7, 16, 6);
    g.fillStyle = '#4fbf8a'; g.fillRect(px - 8, py - 6, 13, 4);
    g.fillStyle = '#8fe8b8'; g.fillRect(px - 6, py - 5, 3, 1);
    g.fillStyle = '#2a7a58'; g.fillRect(px + 4, py - 6, 4, 3);
    g.fillStyle = '#d9c38a'; g.fillRect(px + 8, py - 6, 2, 3);
  } else if (type === 'buoy') {
    // 낡은 부표
    g.fillStyle = '#3a2418'; g.beginPath(); g.arc(px, py - 6, 7, 0, TAU); g.fill();
    g.fillStyle = '#f0883c'; g.beginPath(); g.arc(px, py - 6, 6, 0, TAU); g.fill();
    g.fillStyle = '#fff3dc'; g.fillRect(px - 6, py - 8, 12, 2);
    g.fillStyle = '#c95a1c'; g.fillRect(px - 6, py - 4, 12, 1);
    g.fillStyle = '#ffe9c0'; g.fillRect(px - 3, py - 10, 2, 2);
    g.fillStyle = '#d9c38a'; g.fillRect(px + 6, py - 7, 3, 2);
  } else {
    // 해초 뭉치
    g.fillStyle = '#143a2a';
    g.fillRect(px - 7, py - 5, 14, 5);
    g.fillRect(px - 5, py - 8, 4, 4); g.fillRect(px, py - 10, 3, 6); g.fillRect(px + 3, py - 7, 4, 4);
    g.fillStyle = '#2f8a5a';
    g.fillRect(px - 6, py - 4, 11, 3); g.fillRect(px - 4, py - 7, 3, 3); g.fillRect(px + 1, py - 8, 2, 4); g.fillRect(px + 4, py - 6, 2, 3);
    g.fillStyle = '#63c88a'; g.fillRect(px - 5, py - 6, 2, 1); g.fillRect(px + 1, py - 8, 2, 1);
  }
  // 잔물결 반짝임 — 2.6초쯤 주기로 표면을 스르륵 지나간다
  const ph = ((t * 0.9 + seed * 0.37) % 1 + 1) % 1;
  if (ph < 0.42) {
    const a = Math.sin((ph / 0.42) * Math.PI);
    const gx = px - 10 + (ph / 0.42) * 20;
    g.fillStyle = 'rgba(255,255,255,' + (a * 0.85).toFixed(2) + ')';
    g.fillRect(Math.round(gx), py - 6, 2, 2);
    g.fillRect(Math.round(gx) + 3, py - 3, 1, 1);
  }
}
