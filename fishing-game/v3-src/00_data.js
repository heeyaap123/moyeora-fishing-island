'use strict';
/* ============================================================
   00_data — 도우미 · 게임 데이터(어종 26 · 미끼 · 낚싯대 · 업적 · 퀘스트)
   모여라 낚시의 섬 · 1단계 산호초 섬 Complete Edition (v3)
   ============================================================ */
const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const TAU = Math.PI * 2;
const QS = new URLSearchParams(location.search);
const DEBUG = QS.has('debug');
const FORCE_TOUCH = QS.has('touch');
const fmtN = (n) => Math.round(n).toLocaleString('ko-KR');

/* ---------------- 등급 ---------------- */
const GRADE_KEYS = ['common', 'uncommon', 'rare', 'legend', 'mythic'];
const GRADES = {
  common: { key: 'common', name: '일반', diff: '쉬움', col: '#ffffff', css: '#ffffff' },
  uncommon: { key: 'uncommon', name: '희귀', diff: '중간', col: '#5fd4ff', css: '#7ce0ff' },
  rare: { key: 'rare', name: '레어', diff: '중상', col: '#b37dff', css: '#c49bff' },
  legend: { key: 'legend', name: '전설', diff: '어려움', col: '#ffe047', css: '#ffe047' },
  mythic: { key: 'mythic', name: '신화', diff: '극악', col: '#ff4d88', css: '#ff6699' },
};

/* ---------------- 미끼 4종 (등급 확률 합 100%) ---------------- */
const BAITS = {
  basic: { id: 'basic', name: '기본 미끼', maxCm: 22, unitPrice: 3, weights: [85, 12, 2.7, 0.3], col: '#f08a9a', desc: '최대 22cm · 전설 0.002% · 보물 3%' },
  mid: { id: 'mid', name: '중급 미끼', maxCm: 50, unitPrice: 12, weights: [70, 21, 7.5, 1.5], col: '#f2c14e', desc: '최대 50cm · 전설 0.01% · 보물 3%' },
  high: { id: 'high', name: '고급 미끼', maxCm: 100, unitPrice: 40, weights: [55, 26, 15, 4], col: '#b07be0', desc: '최대 100cm · 전설 1% · 보물 3%' },
  golden: { id: 'golden', name: '황금 미끼', maxCm: 9999, unitPrice: 180, weights: [38, 29, 23, 10], col: '#ffd452', desc: '100cm+ · 전설 5% · 보물 3%' },
};
const BAIT_IDS = ['basic', 'mid', 'high', 'golden'];

/* ---------------- 낚싯대 7종 (섬 티어별로 능력치 상승 — 1섬은 소폭, 4섬은 대폭) ---------------- */
const RODS = {
  wood: { id: 'wood', name: '나무 낚싯대', style: 'timing', desc: '타이밍 바 미니게임 (기본)', stats: {}, price: 0 },
  bamboo: { id: 'bamboo', name: '대나무 낚싯대', style: 'rhythm', desc: 'A/D 리듬 미니게임 · 캐스팅 속도 +3%', stats: { castSpeed: 0.03 }, price: 1200 },
  coral: { id: 'coral', name: '산호빛 유리섬유대', style: 'rhythm', desc: 'A/D 리듬 미니게임 · 캐스팅 속도 +8% · 행운 +3', stats: { castSpeed: 0.08, luck: 3 }, price: 4200 },
  steel: { id: 'steel', name: '강철 릴 낚싯대', style: 'reel', desc: '줄당기기 미니게임 · 판정 안정성 +1 · 캐스팅 속도 +7%', stats: { stability: 1, castSpeed: 0.07 }, price: 5500 },
  frost: { id: 'frost', name: '서리 탄소 낚싯대', style: 'reel', desc: '줄당기기 미니게임 · 판정 안정성 +1 · 캐스팅 속도 +14% · 행운 +6', stats: { stability: 1, castSpeed: 0.14, luck: 6 }, price: 15000 },
  twilight: { id: 'twilight', name: '황혼 별빛 낚싯대', style: 'reel', desc: '줄당기기 미니게임 · 캐스팅 +22% · 행운 +12 · 판정 안정성 +1 · 갈매기 유예 +3.5초', stats: { stability: 1, castSpeed: 0.22, luck: 12, gullGrace: 3.5 }, price: 15000 },
  pirate: { id: 'pirate', name: '황금 해적 낚싯대', style: 'pirate', desc: '보물 상자 한정! 황금 타이밍 · 캐스팅 +10% · 행운 +5 · 판매 +8% · 안정성 +1', stats: { stability: 1, castSpeed: 0.10, luck: 5, sellBonus: 0.08 }, price: 0 },
};
const ROD_IDS = ['wood', 'bamboo', 'coral', 'steel', 'frost', 'twilight', 'pirate'];
const ROD_SPR = { wood: 0, bamboo: 1, steel: 2, pirate: 3, coral: 4, frost: 5, twilight: 6 };

/* ---------------- 악세사리 (업적 보상 · 히든 보상 — 섬·난이도 티어별 능력치)
   티어: 1섬·쉬운 업적 = 소폭 / 2섬 = 중간 / 3섬 = 상급 / 4섬·하드 업적 = 대폭 */
const ACCS = {
  // --- 1섬 · 쉬운 업적 보상 (소폭) ---
  necklace_coral: { id: 'necklace_coral', slot: 'necklace', name: '산호 목걸이', desc: '판매가 +2% · 행운 +1', stats: { sellBonus: 0.02, luck: 1 } },
  bracelet_shell: { id: 'bracelet_shell', slot: 'bracelet', name: '조개 팔찌', desc: '행운 +1 · 줍기 범위 +4', stats: { luck: 1, pickupRange: 4 } },
  bracelet_coral: { id: 'bracelet_coral', slot: 'bracelet', name: '산호 팔찌', desc: '캐스팅 속도 +3%', stats: { castSpeed: 0.03 } },
  necklace_pearl: { id: 'necklace_pearl', slot: 'necklace', name: '진주 목걸이', desc: '갈매기 유예 +1초 · 행운 +1', stats: { gullGrace: 1, luck: 1 } },
  bracelet_rope: { id: 'bracelet_rope', slot: 'bracelet', name: '로프 팔찌', desc: '줍기 범위 +8', stats: { pickupRange: 8 } },
  necklace_shell: { id: 'necklace_shell', slot: 'necklace', name: '조개껍데기 목걸이', desc: '행운 +2', stats: { luck: 2 } },
  bracelet_light: { id: 'bracelet_light', slot: 'bracelet', name: '등대 팔찌', desc: '이동 속도 +3%', stats: { moveSpeed: 0.03 } },
  necklace_reef: { id: 'necklace_reef', slot: 'necklace', name: '재활용 목걸이', desc: '판매가 +3% · 행운 +1', stats: { sellBonus: 0.03, luck: 1 } },
  necklace_tide: { id: 'necklace_tide', slot: 'necklace', name: '조수빛 목걸이', desc: '행운 +2 · 갈매기 유예 +1초 · 캐스팅 +4%', stats: { luck: 2, gullGrace: 1, castSpeed: 0.04 } },
  // --- 중간 난이도 업적 ---
  bracelet_star: { id: 'bracelet_star', slot: 'bracelet', name: '별빛 팔찌', desc: '판정 안정성 +1 · 캐스팅 속도 +4%', stats: { stability: 1, castSpeed: 0.04 } },
  // --- 하드 업적 (전설 어종 — 엔드게임 대폭 보상) ---
  necklace_whale: { id: 'necklace_whale', slot: 'necklace', name: '고래상어 이빨 목걸이', desc: '판매가 +18% · 이동 +12% · 행운 +8', stats: { sellBonus: 0.18, moveSpeed: 0.12, luck: 8 } },
  // --- 히든 퀘스트 보상 (섬 티어별 상승) ---
  necklace_lagoon: { id: 'necklace_lagoon', slot: 'necklace', name: '노을 산호 목걸이', desc: '행운 +4 · 판매가 +7% · 캐스팅 속도 +8%', stats: { luck: 4, sellBonus: 0.07, castSpeed: 0.08 } },
  bracelet_mist: { id: 'bracelet_mist', slot: 'bracelet', name: '안개 등불 팔찌', desc: '행운 +6 · 판정 안정성 +1 · 갈매기 유예 +2.5초 · 줍기 범위 +20', stats: { luck: 6, stability: 1, gullGrace: 2.5, pickupRange: 20 } },
  necklace_lotus: { id: 'necklace_lotus', slot: 'necklace', name: '연꽃 달빛 목걸이', desc: '행운 +12 · 판매가 +20% · 이동 +14% · 캐스팅 +20%', stats: { luck: 12, sellBonus: 0.20, moveSpeed: 0.14, castSpeed: 0.20 } },
};

/* ---------------- 어종 26종 (산호초 섬) ----------------
   n 이름 · g 등급 · min/max cm · p0/p1 판매가 · kg(무게계수) · w 등급내 가중치
   t=[아침,낮,저녁,밤] · wx=[맑음,비,안개,폭풍] · z=[해변,부두,산호초,조수웅덩이]  */
const FISH = [
  { n: '흰동가리', g: 'common', min: 4, max: 11, p0: 9, p1: 12, kg: 24, w: 1.0, t: [1.2, 1.0, 1.1, 0.6], wx: [1, 1, 1, 0.8], z: [1.5, 0.8, 1.2, 0.6] },
  { n: '블루탱', g: 'common', min: 8, max: 22, p0: 10, p1: 13, kg: 18, w: 1.1, t: [1.0, 1.2, 1.0, 0.6], wx: [1, 1, 1, 0.8], z: [1.2, 0.9, 1.4, 0.7] },
  { n: '쏨뱅이', g: 'common', min: 10, max: 25, p0: 10, p1: 14, kg: 16, w: 0.9, t: [0.8, 1.0, 1.2, 1.1], wx: [1, 1.1, 1, 1], z: [1.0, 1.0, 1.3, 1.0] },
  { n: '파랑돔', g: 'common', min: 6, max: 14, p0: 8, p1: 10, kg: 22, w: 1.0, t: [1.0, 1.1, 1.0, 0.8], wx: [1, 1, 1, 1], z: [1.4, 0.9, 1.1, 0.6] },
  { n: '나비고기', g: 'common', min: 6, max: 16, p0: 10, p1: 14, kg: 20, w: 1.0, t: [1.1, 1.1, 0.9, 0.6], wx: [1, 1, 1, 1], z: [1.3, 0.9, 1.2, 0.7] },
  { n: '자리돔', g: 'common', min: 5, max: 13, p0: 8, p1: 10, kg: 24, w: 1.1, t: [1.2, 1.0, 1.0, 0.7], wx: [1, 1, 1, 1], z: [1.4, 0.8, 1.1, 0.6] },
  { n: '청줄돔', g: 'common', min: 5, max: 12, p0: 9, p1: 11, kg: 24, w: 1.0, t: [1.1, 1.1, 1.0, 0.6], wx: [1, 1, 1, 1], z: [1.3, 0.9, 1.2, 0.6] },
  { n: '앵무고기', g: 'common', min: 15, max: 35, p0: 11, p1: 14, kg: 14, w: 0.8, t: [0.9, 1.2, 1.0, 0.7], wx: [1, 1, 1, 1], z: [1.0, 0.8, 1.4, 0.8] },
  { n: '쥐치', g: 'common', min: 8, max: 20, p0: 9, p1: 12, kg: 20, w: 1.0, t: [1.0, 1.0, 1.1, 0.8], wx: [1, 1, 1, 1], z: [1.2, 1.0, 1.2, 0.8] },
  { n: '복어', g: 'common', min: 8, max: 22, p0: 11, p1: 15, kg: 30, w: 0.9, t: [0.9, 1.0, 1.2, 1.0], wx: [1, 0.9, 1, 1.1], z: [1.1, 1.0, 1.2, 0.9] },
  { n: '가시복', g: 'common', min: 10, max: 24, p0: 11, p1: 16, kg: 28, w: 0.8, t: [0.8, 1.0, 1.2, 1.2], wx: [1, 0.9, 1, 1.1], z: [1.0, 1.0, 1.3, 1.0] },
  { n: '감성돔', g: 'common', min: 15, max: 32, p0: 11, p1: 16, kg: 15, w: 0.9, t: [1.2, 0.9, 1.0, 0.8], wx: [1, 1, 0.9, 1.1], z: [0.8, 1.4, 1.0, 0.6] },
  { n: '벵에돔', g: 'common', min: 14, max: 30, p0: 12, p1: 16, kg: 15, w: 0.9, t: [1.1, 1.0, 1.0, 0.8], wx: [1, 1, 1, 1], z: [0.8, 1.3, 1.1, 0.6] },
  { n: '놀래기', g: 'common', min: 12, max: 28, p0: 12, p1: 17, kg: 15, w: 0.9, t: [1.0, 1.1, 1.0, 0.8], wx: [1, 1, 1, 1], z: [1.0, 0.9, 1.4, 0.9] },
  { n: '볼락', g: 'common', min: 10, max: 24, p0: 12, p1: 18, kg: 17, w: 0.9, t: [0.8, 0.9, 1.2, 1.3], wx: [0.9, 1, 1.1, 1.2], z: [0.9, 1.0, 1.2, 1.0] },
  { n: '돌돔', g: 'common', min: 15, max: 34, p0: 13, p1: 18, kg: 16, w: 0.7, t: [1.0, 1.0, 1.1, 0.8], wx: [1, 1, 1, 1], z: [0.9, 1.3, 1.2, 0.7] },
  { n: '청소놀래기', g: 'common', min: 6, max: 14, p0: 9, p1: 12, kg: 22, w: 0.8, t: [1.1, 1.1, 1.0, 0.6], wx: [1, 1, 1, 1], z: [1.1, 0.9, 1.5, 0.9] },

  { n: '곰치', g: 'uncommon', min: 40, max: 90, p0: 35, p1: 44, kg: 7, w: 1.2, t: [0.8, 0.9, 1.2, 1.2], wx: [0.9, 1.1, 1.1, 1.0], z: [0.8, 1.0, 1.3, 1.2] },
  { n: '매가오리', g: 'uncommon', min: 40, max: 95, p0: 38, p1: 49, kg: 9, w: 1.0, t: [1.0, 1.0, 1.0, 1.0], wx: [1, 1, 1, 1], z: [0.6, 1.2, 1.1, 0.9] },
  { n: '대왕바리', g: 'uncommon', min: 45, max: 100, p0: 46, p1: 65, kg: 15, w: 0.9, t: [0.9, 1.1, 1.0, 0.9], wx: [1, 1, 1, 1], z: [0.7, 1.0, 1.3, 1.0] },
  { n: '혹돔', g: 'uncommon', min: 40, max: 90, p0: 40, p1: 54, kg: 14, w: 0.9, t: [1.0, 1.1, 1.0, 0.8], wx: [1, 1, 1, 1], z: [0.8, 0.9, 1.4, 1.0] },
  { n: '붉바리', g: 'uncommon', min: 35, max: 85, p0: 43, p1: 60, kg: 15, w: 1.0, t: [0.8, 1.0, 1.2, 1.1], wx: [0.9, 1.0, 1.1, 1.1], z: [0.8, 1.0, 1.3, 1.0] },

  { n: '자이언트그루퍼', g: 'rare', min: 80, max: 200, p0: 95, p1: 119, kg: 14, w: 1.2, t: [0.9, 1.0, 1.0, 1.0], wx: [0.9, 1.0, 1.1, 1.2], z: [0.7, 1.0, 1.3, 1.2] },
  { n: '대왕쥐가오리', g: 'rare', min: 100, max: 260, p0: 112, p1: 160, kg: 7, w: 1.0, t: [1.0, 1.0, 1.0, 1.0], wx: [1, 1, 1, 1], z: [0.5, 1.1, 1.2, 1.1] },
  { n: '황소상어', g: 'rare', min: 90, max: 240, p0: 104, p1: 139, kg: 8, w: 0.9, t: [0.8, 1.0, 1.1, 1.2], wx: [0.9, 1.0, 1.0, 1.2], z: [0.6, 1.2, 1.2, 1.0] },

  { n: '고래상어', g: 'legend', min: 250, max: 1200, p0: 380, p1: 500, kg: 3.0, w: 1.0, t: [0.8, 1.0, 1.1, 1.1], wx: [1.0, 0.9, 1.1, 1.2], z: [0.6, 1.1, 1.2, 1.3] },
];

/* ---------------- v6: 2~4섬 어종 78종 추가 (총 104종 = 섬마다 26종) ----------------
   is = 섬 index (0 산호초 · 1 열대 바다 · 2 안개 낀 바위 · 3 신비로운 호수) */
const T_PROF = {
  day: [1.1, 1.1, 1.0, 0.7], dawn: [1.2, 1.0, 1.0, 0.7], night: [0.8, 1.0, 1.2, 1.2],
  even: [0.9, 1.0, 1.2, 1.1], any: [1.0, 1.0, 1.0, 1.0],
};
const W_PROF = {
  clear: [1.1, 1.0, 1.0, 0.9], rain: [0.9, 1.1, 1.0, 1.2], fog: [1.0, 1.0, 1.15, 1.1], any: [1, 1, 1, 1],
};
const Z_PROF = {
  beach: [1.4, 0.8, 1.0, 0.6], pier: [0.8, 1.4, 1.0, 0.7], reef: [1.0, 0.9, 1.4, 0.8], pool: [0.8, 1.0, 1.0, 1.4], mid: [1.0, 1.1, 1.0, 0.9],
};
function fishDef(n, g, is, min, max, p0, p1, kg, w, t, wx, z) {
  return { n, g, is, min, max, p0, p1, kg, w, t: T_PROF[t], wx: W_PROF[wx], z: Z_PROF[z] };
}
const FISH_NEW = [
  // ===== 2섬 · 열대 바다 섬 (is 1) =====
  fishDef('정어리', 'common', 1, 10, 26, 14, 18, 20, 1.1, 'day', 'any', 'beach'),
  fishDef('멸치', 'common', 1, 5, 15, 14, 18, 22, 1.2, 'day', 'any', 'beach'),
  fishDef('고등어', 'common', 1, 18, 42, 16, 21, 20, 1.0, 'day', 'clear', 'mid'),
  fishDef('삼치', 'common', 1, 30, 85, 17, 23, 12, 0.85, 'dawn', 'any', 'mid'),
  fishDef('꽁치', 'common', 1, 22, 45, 15, 19, 14, 1.0, 'night', 'any', 'pier'),
  fishDef('갈치', 'common', 1, 45, 110, 18, 25, 8, 0.8, 'night', 'any', 'pier'),
  fishDef('방어', 'common', 1, 35, 95, 18, 25, 14, 0.85, 'day', 'rain', 'mid'),
  fishDef('날치', 'common', 1, 15, 40, 16, 21, 16, 1.0, 'day', 'clear', 'beach'),
  fishDef('가다랑어', 'common', 1, 35, 90, 17, 23, 14, 0.95, 'day', 'any', 'pier'),
  fishDef('황다랑어', 'common', 1, 45, 120, 19, 27, 13, 0.8, 'day', 'clear', 'pier'),
  fishDef('눈다랑어', 'common', 1, 50, 140, 19, 27, 12, 0.75, 'night', 'any', 'pool'),
  fishDef('청어', 'common', 1, 18, 40, 15, 19, 20, 1.1, 'dawn', 'fog', 'beach'),
  fishDef('전갱이', 'common', 1, 15, 36, 15, 20, 18, 1.1, 'day', 'any', 'pier'),
  fishDef('숭어', 'common', 1, 25, 70, 16, 22, 14, 1.0, 'dawn', 'any', 'beach'),
  fishDef('농어', 'common', 1, 30, 90, 18, 24, 13, 0.95, 'night', 'rain', 'mid'),
  fishDef('부시리', 'common', 1, 40, 120, 19, 26, 12, 0.8, 'even', 'any', 'reef'),
  fishDef('만새기', 'common', 1, 60, 130, 20, 28, 10, 0.7, 'day', 'clear', 'pool'),
  fishDef('돛새치', 'uncommon', 1, 150, 320, 61, 82, 8, 1.1, 'day', 'clear', 'pool'),
  fishDef('황새치', 'uncommon', 1, 150, 400, 66, 95, 8, 1.0, 'night', 'any', 'pool'),
  fishDef('청새치', 'uncommon', 1, 150, 380, 64, 88, 8, 1.0, 'day', 'any', 'pier'),
  fishDef('꼬치삼치', 'uncommon', 1, 60, 170, 55, 69, 10, 1.2, 'dawn', 'any', 'reef'),
  fishDef('바라쿠다', 'uncommon', 1, 60, 180, 58, 75, 9, 1.1, 'even', 'fog', 'pier'),
  fishDef('흑새치', 'rare', 1, 200, 480, 168, 240, 8, 1.1, 'night', 'storm', 'pool'),
  fishDef('대서양참다랑어', 'rare', 1, 150, 420, 159, 214, 12, 1.2, 'day', 'clear', 'pool'),
  fishDef('환도상어', 'rare', 1, 180, 460, 150, 188, 8, 1.0, 'even', 'any', 'pool'),
  fishDef('백상아리', 'legend', 1, 300, 1400, 600, 800, 3.2, 1.0, 'night', 'any', 'pool'),
  // ===== 3섬 · 안개 낀 바위섬 (is 2) =====
  fishDef('광어', 'common', 2, 25, 70, 27, 37, 15, 1.0, 'day', 'any', 'beach'),
  fishDef('도다리', 'common', 2, 18, 45, 23, 29, 17, 1.0, 'night', 'fog', 'beach'),
  fishDef('가자미', 'common', 2, 20, 55, 23, 30, 16, 1.0, 'any', 'fog', 'mid'),
  fishDef('쥐노래미', 'common', 2, 22, 55, 27, 37, 15, 0.95, 'dawn', 'any', 'reef'),
  fishDef('임연수어', 'common', 2, 24, 50, 24, 31, 18, 1.0, 'day', 'any', 'pier'),
  fishDef('대구', 'common', 2, 35, 95, 28, 40, 13, 0.9, 'night', 'any', 'pool'),
  fishDef('명태', 'common', 2, 35, 85, 28, 38, 14, 0.9, 'day', 'any', 'pier'),
  fishDef('아귀', 'common', 2, 30, 80, 29, 41, 15, 0.8, 'night', 'fog', 'pool'),
  fishDef('도루묵', 'common', 2, 15, 32, 22, 28, 20, 1.1, 'even', 'any', 'beach'),
  fishDef('양태', 'common', 2, 22, 60, 24, 32, 15, 0.95, 'day', 'any', 'beach'),
  fishDef('보리멸', 'common', 2, 18, 40, 25, 33, 17, 1.0, 'day', 'clear', 'beach'),
  fishDef('망둑어', 'common', 2, 8, 20, 22, 28, 24, 1.1, 'dawn', 'any', 'beach'),
  fishDef('조피볼락', 'common', 2, 20, 45, 28, 39, 16, 0.95, 'night', 'any', 'reef'),
  fishDef('참돔', 'common', 2, 25, 70, 29, 42, 14, 0.85, 'dawn', 'any', 'reef'),
  fishDef('황어', 'common', 2, 20, 45, 25, 34, 18, 0.95, 'day', 'fog', 'pier'),
  fishDef('전어', 'common', 2, 15, 32, 26, 35, 20, 1.0, 'even', 'any', 'beach'),
  fishDef('꼼치', 'common', 2, 20, 55, 26, 36, 14, 0.95, 'any', 'fog', 'pool'),
  fishDef('은대구', 'uncommon', 2, 60, 150, 94, 135, 10, 1.0, 'night', 'any', 'pool'),
  fishDef('붉은쏨뱅이', 'uncommon', 2, 20, 50, 80, 100, 16, 1.1, 'any', 'fog', 'reef'),
  fishDef('개복치', 'uncommon', 2, 100, 320, 91, 126, 6, 0.95, 'day', 'clear', 'pool'),
  fishDef('청대구', 'uncommon', 2, 50, 120, 87, 118, 11, 1.0, 'dawn', 'any', 'reef'),
  fishDef('줄가자미', 'uncommon', 2, 35, 75, 84, 109, 14, 1.05, 'night', 'any', 'beach'),
  fishDef('청상아리', 'rare', 2, 150, 360, 252, 360, 8, 1.1, 'day', 'any', 'pool'),
  fishDef('톱상어', 'rare', 2, 150, 450, 236, 318, 8, 1.0, 'night', 'rain', 'pier'),
  fishDef('은상어', 'rare', 2, 80, 200, 220, 275, 10, 0.95, 'night', 'fog', 'pool'),
  fishDef('산갈치', 'legend', 2, 400, 1200, 900, 1200, 3.2, 1.0, 'night', 'storm', 'pool'),
  // ===== 4섬 · 신비로운 호수 섬 (is 3) =====
  fishDef('연어', 'common', 3, 50, 120, 40, 56, 12, 0.95, 'dawn', 'any', 'pool'),
  fishDef('송어', 'common', 3, 25, 65, 36, 49, 15, 1.0, 'day', 'any', 'reef'),
  fishDef('무지개송어', 'common', 3, 25, 70, 38, 52, 15, 1.0, 'day', 'clear', 'pier'),
  fishDef('곤들매기', 'common', 3, 20, 50, 34, 45, 17, 1.0, 'night', 'any', 'pool'),
  fishDef('빙어', 'common', 3, 8, 20, 32, 40, 24, 1.2, 'dawn', 'any', 'pier'),
  fishDef('열목어', 'common', 3, 25, 60, 41, 58, 15, 0.95, 'night', 'fog', 'pool'),
  fishDef('은어', 'common', 3, 15, 32, 35, 46, 19, 1.1, 'day', 'any', 'beach'),
  fishDef('잉어', 'common', 3, 40, 90, 37, 50, 14, 1.0, 'day', 'any', 'beach'),
  fishDef('붕어', 'common', 3, 20, 50, 33, 41, 17, 1.1, 'any', 'any', 'beach'),
  fishDef('메기', 'common', 3, 30, 80, 39, 54, 14, 1.0, 'night', 'rain', 'reef'),
  fishDef('쏘가리', 'common', 3, 20, 45, 41, 59, 16, 0.9, 'dawn', 'any', 'reef'),
  fishDef('가물치', 'common', 3, 30, 70, 40, 55, 14, 0.95, 'night', 'fog', 'reef'),
  fishDef('미꾸라지', 'common', 3, 10, 22, 33, 42, 22, 1.15, 'night', 'rain', 'beach'),
  fishDef('피라미', 'common', 3, 8, 18, 34, 44, 24, 1.2, 'day', 'any', 'beach'),
  fishDef('누치', 'common', 3, 15, 35, 38, 51, 19, 1.0, 'day', 'any', 'beach'),
  fishDef('동자개', 'common', 3, 12, 28, 36, 48, 20, 1.05, 'night', 'any', 'beach'),
  fishDef('황복', 'common', 3, 15, 35, 42, 60, 18, 0.85, 'day', 'any', 'pier'),
  fishDef('철갑상어', 'uncommon', 3, 100, 250, 135, 188, 9, 1.05, 'day', 'any', 'pool'),
  fishDef('피라루쿠', 'uncommon', 3, 120, 300, 140, 200, 9, 1.0, 'night', 'any', 'pool'),
  fishDef('전기뱀장어', 'uncommon', 3, 80, 220, 125, 162, 9, 1.05, 'night', 'storm', 'pool'),
  fishDef('타이거피시', 'uncommon', 3, 60, 140, 120, 150, 11, 1.15, 'day', 'clear', 'reef'),
  fishDef('자이언트민물가오리', 'uncommon', 3, 150, 400, 130, 175, 7, 0.95, 'night', 'any', 'pool'),
  fishDef('흰철갑상어', 'rare', 3, 150, 380, 385, 550, 8, 1.05, 'day', 'any', 'pool'),
  fishDef('골리앗타이거피시', 'rare', 3, 100, 250, 340, 425, 10, 1.1, 'night', 'any', 'pool'),
  fishDef('유럽장어', 'rare', 3, 70, 180, 362, 488, 10, 1.0, 'night', 'rain', 'reef'),
  fishDef('실러캔스', 'legend', 3, 120, 420, 1400, 1900, 4.5, 1.0, 'night', 'fog', 'pool'),
  // v1.2.0 신규 161종 (2섬 +30 · 3섬 +51 · 4섬 +80, 신화 1 포함 → 총 265종)
  fishDef('열대자리돔', 'common', 1, 6, 22, 14, 24, 16.2, 0.95, 'day', 'any', 'beach'),
  fishDef('노란줄돔', 'common', 1, 6, 24, 15, 26, 18.0, 0.95, 'day', 'any', 'beach'),
  fishDef('산호나비고기', 'common', 1, 7, 26, 16, 28, 19.8, 0.95, 'day', 'any', 'beach'),
  fishDef('에메랄드탱', 'common', 1, 7, 27, 17, 30, 16.2, 0.95, 'day', 'any', 'beach'),
  fishDef('파인애플복어', 'common', 1, 8, 29, 18, 32, 18.0, 0.95, 'day', 'any', 'beach'),
  fishDef('망고놀래기', 'common', 1, 6, 22, 14, 24, 19.8, 0.95, 'day', 'any', 'beach'),
  fishDef('코코넛쥐치', 'common', 1, 6, 24, 15, 26, 16.2, 0.95, 'day', 'any', 'beach'),
  fishDef('라군망둑', 'common', 1, 7, 26, 16, 28, 18.0, 0.95, 'day', 'any', 'beach'),
  fishDef('무지개파랑돔', 'common', 1, 7, 27, 17, 30, 19.8, 0.95, 'day', 'any', 'beach'),
  fishDef('초록앵무고기', 'common', 1, 8, 29, 18, 32, 16.2, 0.95, 'day', 'any', 'beach'),
  fishDef('붉은산호돔', 'common', 1, 6, 22, 14, 24, 18.0, 0.95, 'day', 'any', 'beach'),
  fishDef('야자청어', 'common', 1, 6, 24, 15, 26, 19.8, 0.95, 'day', 'any', 'beach'),
  fishDef('연꽃베타', 'common', 1, 7, 26, 16, 28, 16.2, 0.95, 'day', 'any', 'beach'),
  fishDef('햇살송사리', 'common', 1, 7, 27, 17, 30, 18.0, 0.95, 'day', 'any', 'beach'),
  fishDef('물결베도라치', 'common', 1, 8, 29, 18, 32, 19.8, 0.95, 'day', 'any', 'beach'),
  fishDef('은빛멸치', 'common', 1, 6, 22, 14, 24, 16.2, 0.95, 'day', 'any', 'beach'),
  fishDef('모래망둑', 'common', 1, 6, 24, 15, 26, 18.0, 0.95, 'day', 'any', 'beach'),
  fishDef('줄무늬쏠배', 'common', 1, 7, 26, 16, 28, 19.8, 0.95, 'day', 'any', 'beach'),
  fishDef('작은가시복', 'common', 1, 7, 27, 17, 30, 16.2, 0.95, 'day', 'any', 'beach'),
  fishDef('옥색돔', 'common', 1, 8, 29, 18, 32, 18.0, 0.95, 'day', 'any', 'beach'),
  fishDef('호랑나비고기', 'uncommon', 1, 24, 60, 48, 72, 10.8, 0.95, 'day', 'clear', 'reef'),
  fishDef('황금나비돔', 'uncommon', 1, 26, 65, 52, 78, 12.0, 0.95, 'day', 'clear', 'reef'),
  fishDef('산호뱀장어', 'uncommon', 1, 28, 70, 56, 84, 13.2, 0.95, 'day', 'clear', 'reef'),
  fishDef('푸른바라쿠다', 'uncommon', 1, 30, 74, 60, 89, 10.8, 0.95, 'day', 'clear', 'reef'),
  fishDef('트로피컬거북복', 'uncommon', 1, 32, 79, 63, 95, 12.0, 0.95, 'day', 'clear', 'reef'),
  fishDef('은줄참치', 'uncommon', 1, 24, 60, 48, 72, 13.2, 0.95, 'day', 'clear', 'reef'),
  fishDef('열대노래미', 'uncommon', 1, 26, 65, 52, 78, 10.8, 0.95, 'day', 'clear', 'reef'),
  fishDef('에메랄드거울돔', 'rare', 1, 55, 130, 145, 210, 8.1, 0.95, 'day', 'any', 'pool'),
  fishDef('황금파라다이스', 'rare', 1, 59, 140, 157, 227, 9.0, 0.95, 'day', 'any', 'pool'),
  fishDef('불꽃만타', 'rare', 1, 64, 151, 168, 244, 9.9, 0.95, 'day', 'any', 'pool'),
  fishDef('안개망둑', 'common', 2, 10, 32, 20, 34, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('자갈송사리', 'common', 2, 11, 35, 22, 37, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('바위볼락', 'common', 2, 12, 37, 23, 39, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('이끼놀래기', 'common', 2, 12, 40, 25, 42, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('잿빛우럭', 'common', 2, 13, 42, 26, 45, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('검은가자미', 'common', 2, 10, 32, 20, 34, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('회색장어', 'common', 2, 11, 35, 22, 37, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('갯바위쏨뱅이', 'common', 2, 12, 37, 23, 39, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('새벽청어', 'common', 2, 12, 40, 25, 42, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('찬물고등어', 'common', 2, 13, 42, 26, 45, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('은비늘전어', 'common', 2, 10, 32, 20, 34, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('파도정어리', 'common', 2, 11, 35, 22, 37, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('구름망둑', 'common', 2, 12, 37, 23, 39, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('돌틈붕장어', 'common', 2, 12, 40, 25, 42, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('서늘한숭어', 'common', 2, 13, 42, 26, 45, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('안개쥐노래미', 'common', 2, 10, 32, 20, 34, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('이슬베도라치', 'common', 2, 11, 35, 22, 37, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('달빛임연수', 'common', 2, 12, 37, 23, 39, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('돌게새우어', 'common', 2, 12, 40, 25, 42, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('짙은갯장어', 'common', 2, 13, 42, 26, 45, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('잿빛빙어', 'common', 2, 10, 32, 20, 34, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('바닷가재어', 'common', 2, 11, 35, 22, 37, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('거품복어', 'common', 2, 12, 37, 23, 39, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('물안개멸치', 'common', 2, 12, 40, 25, 42, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('깊은바위돔', 'common', 2, 13, 42, 26, 45, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('등대꽁치', 'common', 2, 10, 32, 20, 34, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('파도날치', 'common', 2, 11, 35, 22, 37, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('새벽삼치', 'common', 2, 12, 37, 23, 39, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('은빛학꽁치', 'common', 2, 12, 40, 25, 42, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('너울방어', 'common', 2, 13, 42, 26, 45, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('서리도다리', 'common', 2, 10, 32, 20, 34, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('바람볼락', 'common', 2, 11, 35, 22, 37, 16.0, 0.95, 'any', 'any', 'pier'),
  fishDef('묵빛조피', 'common', 2, 12, 37, 23, 39, 17.6, 0.95, 'any', 'any', 'pier'),
  fishDef('암초감성돔', 'common', 2, 12, 40, 25, 42, 14.4, 0.95, 'any', 'any', 'pier'),
  fishDef('안개바리', 'uncommon', 2, 35, 85, 72, 108, 9.9, 0.95, 'night', 'fog', 'reef'),
  fishDef('은등철갑어', 'uncommon', 2, 38, 92, 78, 117, 11.0, 0.95, 'night', 'fog', 'reef'),
  fishDef('돌기둥참돔', 'uncommon', 2, 41, 99, 84, 125, 12.1, 0.95, 'night', 'fog', 'reef'),
  fishDef('달그림자농어', 'uncommon', 2, 43, 105, 89, 134, 9.9, 0.95, 'night', 'fog', 'reef'),
  fishDef('서리연어', 'uncommon', 2, 46, 112, 95, 143, 11.0, 0.95, 'night', 'fog', 'reef'),
  fishDef('갯바위민어', 'uncommon', 2, 35, 85, 72, 108, 12.1, 0.95, 'night', 'fog', 'reef'),
  fishDef('짙은광어', 'uncommon', 2, 38, 92, 78, 117, 9.9, 0.95, 'night', 'fog', 'reef'),
  fishDef('너울대구', 'uncommon', 2, 41, 99, 84, 125, 11.0, 0.95, 'night', 'fog', 'reef'),
  fishDef('암초다금바리', 'uncommon', 2, 43, 105, 89, 134, 12.1, 0.95, 'night', 'fog', 'reef'),
  fishDef('안개홍어', 'uncommon', 2, 46, 112, 95, 143, 9.9, 0.95, 'night', 'fog', 'reef'),
  fishDef('청회빛가오리', 'uncommon', 2, 35, 85, 72, 108, 11.0, 0.95, 'night', 'fog', 'reef'),
  fishDef('은빛해룡', 'rare', 2, 80, 180, 210, 310, 7.7, 0.95, 'night', 'storm', 'pool'),
  fishDef('유령심해돔', 'rare', 2, 86, 194, 227, 335, 8.5, 0.95, 'night', 'storm', 'pool'),
  fishDef('등대수호어', 'rare', 2, 93, 209, 244, 360, 9.4, 0.95, 'night', 'storm', 'pool'),
  fishDef('파도왕방어', 'rare', 2, 99, 223, 260, 384, 7.7, 0.95, 'night', 'storm', 'pool'),
  fishDef('흑빛상어', 'rare', 2, 106, 238, 277, 409, 8.5, 0.95, 'night', 'storm', 'pool'),
  fishDef('안개바다의 제왕', 'legend', 2, 180, 460, 1250, 1750, 4.5, 0.9, 'night', 'fog', 'pool'),
  fishDef('연꽃피라미', 'common', 3, 12, 36, 28, 48, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('버들치', 'common', 3, 13, 39, 30, 52, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('갈대붕어', 'common', 3, 14, 42, 32, 56, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('맑은송사리', 'common', 3, 15, 45, 35, 60, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('은빛빙어', 'common', 3, 16, 48, 37, 63, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('청록미꾸라지', 'common', 3, 12, 36, 28, 48, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('호수납자루', 'common', 3, 13, 39, 30, 52, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('연잎참붕어', 'common', 3, 14, 42, 32, 56, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('달빛동자개', 'common', 3, 15, 45, 35, 60, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('수초피리', 'common', 3, 16, 48, 37, 63, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('맑은각시붕어', 'common', 3, 12, 36, 28, 48, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('잔물결모래무지', 'common', 3, 13, 39, 30, 52, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('새벽몰개', 'common', 3, 14, 42, 32, 56, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('호수중고기', 'common', 3, 15, 45, 35, 60, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('작은쏘가리', 'common', 3, 16, 48, 37, 63, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('유리버들치', 'common', 3, 12, 36, 28, 48, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('은물결가물치', 'common', 3, 13, 39, 30, 52, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('옥빛메기', 'common', 3, 14, 42, 32, 56, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('이슬잉어', 'common', 3, 15, 45, 35, 60, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('초록붕어', 'common', 3, 16, 48, 37, 63, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('맑은연어치', 'common', 3, 12, 36, 28, 48, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('갈대빠가사리', 'common', 3, 13, 39, 30, 52, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('연못미꾸리', 'common', 3, 14, 42, 32, 56, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('물방울송사리', 'common', 3, 15, 45, 35, 60, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('달그림자납자루', 'common', 3, 16, 48, 37, 63, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('청수붕어', 'common', 3, 12, 36, 28, 48, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('잔빛피라미', 'common', 3, 13, 39, 30, 52, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('밤이슬동자개', 'common', 3, 14, 42, 32, 56, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('물풀모래무지', 'common', 3, 15, 45, 35, 60, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('초승달빙어', 'common', 3, 16, 48, 37, 63, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('은가시메기', 'common', 3, 12, 36, 28, 48, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('호수잉어치', 'common', 3, 13, 39, 30, 52, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('버드나무몰개', 'common', 3, 14, 42, 32, 56, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('연못은어', 'common', 3, 15, 45, 35, 60, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('옥색송어', 'common', 3, 16, 48, 37, 63, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('고요한치어', 'common', 3, 12, 36, 28, 48, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('물안개붕어', 'common', 3, 13, 39, 30, 52, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('새벽피라미', 'common', 3, 14, 42, 32, 56, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('구슬납자루', 'common', 3, 15, 45, 35, 60, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('맑은줄몰개', 'common', 3, 16, 48, 37, 63, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('연잎미꾸라지', 'common', 3, 12, 36, 28, 48, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('달빛잉어', 'common', 3, 13, 39, 30, 52, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('은빛송사리', 'common', 3, 14, 42, 32, 56, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('호수청어', 'common', 3, 15, 45, 35, 60, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('풀잎가물치', 'common', 3, 16, 48, 37, 63, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('밤물결붕어', 'common', 3, 12, 36, 28, 48, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('잔잔한피리', 'common', 3, 13, 39, 30, 52, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('초록은어', 'common', 3, 14, 42, 32, 56, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('이끼붕어', 'common', 3, 15, 45, 35, 60, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('옥빛빙어', 'common', 3, 16, 48, 37, 63, 15.0, 0.95, 'any', 'any', 'beach'),
  fishDef('은색납자루', 'common', 3, 12, 36, 28, 48, 16.5, 0.95, 'any', 'any', 'beach'),
  fishDef('수정피라미', 'common', 3, 13, 39, 30, 52, 13.5, 0.95, 'any', 'any', 'beach'),
  fishDef('황금연꽃잉어', 'uncommon', 3, 45, 115, 95, 145, 9.0, 0.95, 'night', 'any', 'reef'),
  fishDef('달빛비단잉어', 'uncommon', 3, 49, 124, 103, 157, 10.0, 0.95, 'night', 'any', 'reef'),
  fishDef('은빛쏘가리', 'uncommon', 3, 52, 133, 110, 168, 11.0, 0.95, 'night', 'any', 'reef'),
  fishDef('신비한산천어', 'uncommon', 3, 56, 143, 118, 180, 9.0, 0.95, 'night', 'any', 'reef'),
  fishDef('유리열목어', 'uncommon', 3, 59, 152, 125, 191, 10.0, 0.95, 'night', 'any', 'reef'),
  fishDef('청옥송어', 'uncommon', 3, 45, 115, 95, 145, 11.0, 0.95, 'night', 'any', 'reef'),
  fishDef('연잎가물치', 'uncommon', 3, 49, 124, 103, 157, 9.0, 0.95, 'night', 'any', 'reef'),
  fishDef('밤빛메기', 'uncommon', 3, 52, 133, 110, 168, 10.0, 0.95, 'night', 'any', 'reef'),
  fishDef('고요한장어', 'uncommon', 3, 56, 143, 118, 180, 11.0, 0.95, 'night', 'any', 'reef'),
  fishDef('수정철갑어', 'uncommon', 3, 59, 152, 125, 191, 9.0, 0.95, 'night', 'any', 'reef'),
  fishDef('별빛연어', 'uncommon', 3, 45, 115, 95, 145, 10.0, 0.95, 'night', 'any', 'reef'),
  fishDef('옥색열대어', 'uncommon', 3, 49, 124, 103, 157, 11.0, 0.95, 'night', 'any', 'reef'),
  fishDef('안개쏘가리', 'uncommon', 3, 52, 133, 110, 168, 9.0, 0.95, 'night', 'any', 'reef'),
  fishDef('버들왕잉어', 'uncommon', 3, 56, 143, 118, 180, 10.0, 0.95, 'night', 'any', 'reef'),
  fishDef('달무리가물치', 'uncommon', 3, 59, 152, 125, 191, 11.0, 0.95, 'night', 'any', 'reef'),
  fishDef('은비늘향어', 'uncommon', 3, 45, 115, 95, 145, 9.0, 0.95, 'night', 'any', 'reef'),
  fishDef('맑은칠성장어', 'uncommon', 3, 49, 124, 103, 157, 10.0, 0.95, 'night', 'any', 'reef'),
  fishDef('수초왕붕어', 'uncommon', 3, 52, 133, 110, 168, 11.0, 0.95, 'night', 'any', 'reef'),
  fishDef('천년비단잉어', 'rare', 3, 95, 240, 290, 440, 6.8, 0.95, 'night', 'rain', 'pool'),
  fishDef('월하은어', 'rare', 3, 103, 259, 313, 475, 7.5, 0.95, 'night', 'rain', 'pool'),
  fishDef('별그림자철갑상어', 'rare', 3, 110, 278, 336, 510, 8.2, 0.95, 'night', 'rain', 'pool'),
  fishDef('신수메기', 'rare', 3, 118, 298, 360, 546, 6.8, 0.95, 'night', 'rain', 'pool'),
  fishDef('연꽃수호어', 'rare', 3, 125, 317, 383, 581, 7.5, 0.95, 'night', 'rain', 'pool'),
  fishDef('청룡가물치', 'rare', 3, 95, 240, 290, 440, 8.2, 0.95, 'night', 'rain', 'pool'),
  fishDef('달빛피라루쿠', 'rare', 3, 103, 259, 313, 475, 6.8, 0.95, 'night', 'rain', 'pool'),
  fishDef('빙정송어', 'rare', 3, 110, 278, 336, 510, 7.5, 0.95, 'night', 'rain', 'pool'),
  fishDef('호수의 수호룡', 'legend', 3, 210, 520, 1650, 2300, 4.0, 0.9, 'night', 'fog', 'pool'),
  fishDef('심해의 레비아탄', 'mythic', 3, 380, 820, 4800, 6800, 2.7, 1.0, 'night', 'storm', 'pool'),
];
FISH.forEach((f) => { if (f.is == null) f.is = 0; });
FISH_NEW.forEach((f) => FISH.push(f));
const FISH_BY_NAME = {};
FISH.forEach((f, i) => { f.id = i; FISH_BY_NAME[f.n] = f; });
const TOTAL_DEX = 265; // 4개 섬 전체 목표 (섬마다 26종 × 4 = 104종)

/* ---------------- 4개 섬 (v6) ---------------- */
const ISLANDS = [
  { id: 0, name: '산호초 섬', short: '산호초', icon: '🏝️', desc: '따뜻한 부두와 산호 연안', ticket: 0, theme: 'calm', img: 'map_q' },
  { id: 1, name: '열대 바다 섬', short: '열대', icon: '🌴', desc: '에메랄드빛 라군 · 야자수 · 산호 산책로', ticket: 3500, theme: 'calm1', img: 'map2_q' },
  { id: 2, name: '안개 낀 바위섬', short: '바위', icon: '🌫️', desc: '안개와 낡은 등대가 서 있는 바위 절벽', ticket: 12000, theme: 'calm2', img: 'map3_q' },
  { id: 3, name: '신비로운 호수 섬', short: '호수', icon: '🌙', desc: '은은히 빛나는 에메랄드 호수와 버드나무', ticket: 30000, theme: 'calm3', img: 'map4_q' },
];

/* ---------------- 업적 24종 (팔찌·목걸이·코인 보상) ---------------- */
const ACHS = [
  { id: 'first', name: '첫 낚시', desc: '물고기를 처음으로 낚아 올리기', goal: 1, reward: 'necklace_coral' },
  { id: 'ten', name: '견습 낚시꾼', desc: '물고기 10마리 잡기', goal: 10, reward: 'bracelet_shell' },
  { id: 'catch30', name: '숙련 낚시꾼', desc: '물고기 30마리 잡기', goal: 30, coin: 400 },
  { id: 'catch100', name: '바다의 단골', desc: '물고기 100마리 잡기', goal: 100, coin: 1200 },
  { id: 'catch300', name: '낚시 장인', desc: '물고기 300마리 잡기', goal: 300, coin: 3500 },
  { id: 'common17', name: '산호초 수집가', desc: '일반 등급 17종 도감 등록', goal: 17, reward: 'bracelet_coral' },
  { id: 'dex30', name: '도감 입문자', desc: '물고기 30종 도감 등록', goal: 30, coin: 600 },
  { id: 'dex60', name: '도감 박사', desc: '물고기 60종 도감 등록', goal: 60, coin: 1800 },
  { id: 'dex100', name: '도감의 전설', desc: '물고기 100종 도감 등록', goal: 100, coin: 5000 },
  { id: 'uncommon5', name: '희귀 사냥꾼', desc: '희귀 등급 5종 도감 등록', goal: 5, reward: 'necklace_pearl' },
  { id: 'uncommon15', name: '희귀 수집가', desc: '희귀 등급 15종 도감 등록', goal: 15, coin: 1500 },
  { id: 'rare3', name: '레어 마스터', desc: '레어 등급 3종 도감 등록', goal: 3, reward: 'bracelet_star' },
  { id: 'rare10', name: '레어 정복자', desc: '레어 등급 10종 도감 등록', goal: 10, coin: 3000 },
  { id: 'legend1', name: '전설의 바다', desc: '전설 어종 1종 포획', goal: 1, reward: 'necklace_whale' },
  { id: 'chest1', name: '첫 보물 상자', desc: '보물 상자 1개 낚아 올리기', goal: 1, coin: 250 },
  { id: 'chest5', name: '보물 사냥꾼', desc: '보물 상자 5개 낚아 올리기', goal: 5, coin: 1500 },
  { id: 'daily5', name: '부지런한 어부', desc: '일일 퀘스트 5회 완료', goal: 5, reward: 'bracelet_rope' },
  { id: 'daily15', name: '성실한 섬 주민', desc: '일일 퀘스트 15회 완료', goal: 15, coin: 1000 },
  { id: 'npc3', name: '골목대장', desc: 'NPC 퀘스트 3개 완료', goal: 3, reward: 'necklace_shell' },
  { id: 'npc8', name: '섬의 해결사', desc: 'NPC 퀘스트 8개 완료', goal: 8, coin: 2000 },
  { id: 'secret', name: '산호초 탐험가', desc: '비밀 장소 발견하기', goal: 1, reward: 'bracelet_light' },
  { id: 'island2', name: '열대 항해자', desc: '2섬 이상 해금하기', goal: 2, coin: 500 },
  { id: 'island4', name: '사대 섬의 주인', desc: '4개 섬 모두 해금하기', goal: 4, coin: 5000 },
  { id: 'recycle10', name: '재활용왕', desc: '재활용 토큰 10개 모으기', goal: 10, reward: 'necklace_reef' },
];

/* ---------------- NPC 퀘스트 (1회성) ----------------
   hidden: true 인 퀘스트는 도감/퀘스트 목록에서 ??? 로 표시 (스포 방지)
   acc: 완료 시 함께 잠금 해제되는 악세사리 id · bait: [미끼 id, 개수] */
const NPC_QUESTS = {
  park: { id: 'park', npc: 'grandpa', title: '할아버지의 매운탕', need: 5, filter: 'common', reward: 150, desc: '일반 등급 물고기 5마리' },
  cat: { id: 'cat', npc: 'cat', title: '배고픈 고등어', need: 3, filter: 'common', reward: 50, desc: '일반 등급 물고기 3마리' },
  child: { id: 'child', npc: 'child', title: '초롱이의 밤낚시', need: 2, filter: 'uncommon', reward: 120, desc: '희귀 이상 물고기 2마리' },
  spirit: { id: 'spirit', npc: 'spirit', title: '등불 지기의 부탁', need: 3, filter: 'rare', reward: 0, desc: '레어 이상 물고기 3마리', needDex: 18, acc: 'necklace_tide', bait: ['golden', 3] },
  // --- 2섬 · 열대 바다 섬 ---
  surf: { id: 'surf', npc: 'i2_surfer', title: '파도 타는 친구', need: 4, filter: 'common', reward: 90, desc: '일반 등급 물고기 4마리' },
  shell: { id: 'shell', npc: 'i2_shell', title: '소라의 조개밭', need: 1, filter: 'uncommon', reward: 140, desc: '희귀 이상 물고기 1마리' },
  crab: { id: 'crab', npc: 'i2_crab', title: '뚱게의 간식', need: 3, filter: 'common', reward: 70, desc: '일반 등급 물고기 3마리' },
  lagoon: { id: 'lagoon', npc: 'i2_hidden', title: '???', need: 3, filter: 'rare', reward: 0, desc: '???', needDex: 40, hidden: true, acc: 'necklace_lagoon', bait: ['golden', 2] },
  // --- 3섬 · 안개 낀 바위섬 ---
  mist: { id: 'mist', npc: 'i3_guide', title: '안개 속 등대지기', need: 4, filter: 'common', reward: 130, desc: '일반 등급 물고기 4마리' },
  teapot: { id: 'teapot', npc: 'i3_cook', title: '따뜻한 생선탕', need: 1, filter: 'uncommon', reward: 220, desc: '희귀 이상 물고기 1마리' },
  seal: { id: 'seal', npc: 'i3_seal', title: '흰곰의 뀨우', need: 3, filter: 'common', reward: 100, desc: '일반 등급 물고기 3마리' },
  fogbell: { id: 'fogbell', npc: 'i3_hidden', title: '???', need: 4, filter: 'rare', reward: 0, desc: '???', needDex: 65, hidden: true, acc: 'bracelet_mist', bait: ['golden', 3] },
  // --- 4섬 · 신비로운 호수 섬 ---
  lotus: { id: 'lotus', npc: 'i4_lotus', title: '연꽃 등불', need: 1, filter: 'uncommon', reward: 340, desc: '희귀 이상 물고기 1마리' },
  oar: { id: 'oar', npc: 'i4_ferry', title: '호수 사공의 뱃삯', need: 4, filter: 'common', reward: 210, desc: '일반 등급 물고기 4마리' },
  otter: { id: 'otter', npc: 'i4_otter', title: '반디의 보물', need: 3, filter: 'common', reward: 160, desc: '일반 등급 물고기 3마리' },
  deep: { id: 'deep', npc: 'i4_hidden', title: '???', need: 5, filter: 'rare', reward: 0, desc: '???', needDex: 90, hidden: true, acc: 'necklace_lotus', bait: ['golden', 5] },
};
const QUEST_IDS = Object.keys(NPC_QUESTS);
const QUEST_HIDDEN = { spirit: true, lagoon: true, fogbell: true, deep: true };
function defaultQuestStates() {
  const q = {};
  for (const id of QUEST_IDS) {
    if (id === 'park' || id === 'spirit' || id === 'lagoon' || id === 'fogbell' || id === 'deep') q[id] = 'locked';
    else q[id] = 'available';
  }
  return q;
}
/* 퀘스트별 담당 NPC 표시 이름(목록용) — 히든은 ??? */
const QUEST_NPC_LABEL = {
  park: '박씨 할아버지', cat: '고등어', child: '초롱이', spirit: '???',
  surf: '하늘이', shell: '소라', crab: '뚱게', lagoon: '???',
  mist: '한결', teapot: '다온', seal: '흰곰', fogbell: '???',
  lotus: '연화', oar: '도담', otter: '반디', deep: '???',
};
/* 섬별 NPC 퀘스트 묶음 */
const ISLAND_QUESTS = [
  ['park', 'cat', 'child', 'spirit'],
  ['surf', 'shell', 'crab', 'lagoon'],
  ['mist', 'teapot', 'seal', 'fogbell'],
  ['lotus', 'oar', 'otter', 'deep'],
];

/* ---------------- 2~4섬 고유 NPC 대사 (3지선다 + 퀘스트 진행별 고유 대사) ---------------- */
const NPC_DIALOG = {
  // 2섬 · 열대 바다 섬
  i2_surfer: {
    quest: 'surf', hidden: false,
    askText: '안녕! 나는 파도를 타고 이 섬에 흘러든 하늘이야!\n라군 바깥에서 낚시하다 보면 배가 고파지더라고. 일반 물고기 네 마리만 잡아 줄래?',
    acceptC: '좋아, 네 몫도 잡아 줄게!', acceptText: '우와, 최고야! 일반 등급 물고기 네 마리면 돼! 파도처럼 신난다!',
    declineC: '내가 먹을 것도 없어', declineText: '하하, 그럼 어쩔 수 없지~ 다음 파도 타러 올 때 또 보자!',
    progressText: '파도가 좋은 날엔 물고기도 잘 물지!\n일반 물고기 네 마리, 아직 멀었어?', progressSub: '(일반 등급 물고기 4마리)',
    readyText: '오! 맛있는 냄새 나는데?! 일반 물고기 네 마리, 나한테 주는 거지?',
    readyC1: '여기, 네 몫 다 잡았어!', readyC2: '아직 너무 아까워', readyNoText: '하하, 알았어! 다음 파도가 올 때까지 기다릴게!',
    doneText: '고마워! 오늘은 파도타기 끝나고 생선구이 파티다!', doneSub: '(파도 타는 친구 — 완료)',
  },
  i2_shell: {
    quest: 'shell', hidden: false,
    askText: '어서 오세요! 저는 이 섬의 조개껍데기를 모으는 소라예요.\n반짝이는 희귀한 물고기라면... 혹시 바다에서 만나 보셨나요?',
    acceptC: '제가 희귀한 물고기 잡아 올게요', acceptText: '와! 정말요? 희귀 이상 물고기 한 마리면 제 조개밭이 더 반짝일 거예요!',
    declineC: '그건 좀 어려울 것 같아요', declineText: '괜찮아요~ 조개는 천천히 모으니까요!',
    progressText: '조개 껍데기처럼 반짝이는 물고기를 기다리고 있어요!', progressSub: '(희귀 이상 물고기 1마리)',
    readyText: '어머! 저 물고기... 반짝이고 있어요! 희귀한 물고기를 가져오셨네요?',
    readyC1: '여기, 받아요!', readyC2: '조금 더 보관하고 싶어요', readyNoText: '앗, 제가 성급했죠. 기다릴게요!',
    doneText: '정말 고마워요! 이 조개밭에 영원히 진열해 둘게요!', doneSub: '(소라의 조개밭 — 완료)',
  },
  i2_crab: {
    quest: 'crab', hidden: false,
    askText: '딱딱… 딱딱딱!', askSub: '(소라게 뚱게가 커다란 집게발로 배를 두드리며 일반 물고기 3마리를 찾는 것 같다)',
    acceptC: '좋아, 잡아 줄게!', acceptText: '딱! 딱딱!',
    declineC: '안 돼, 내 도시락이야', declineText: '딱… (집게발을 축 늘어뜨린다)',
    progressText: '딱… 딱딱…', progressSub: '(아직 배가 고픈지 집게발을 끊임없이 두드린다 · 일반 물고기 3마리)',
    readyText: '딱딱! 딱딱딱!', readySub: '(눈이 반짝이며 모래 위를 팔딱팔딱 뛴다)',
    readyC1: '자, 물고기 3마리 줄게!', readyC2: '아직 아쉬워서', readyNoText: '딱… (슬쩍 눈을 피한다)',
    doneText: '딱딱딱~!', doneSub: '(만족스럽게 커다란 소라 껍데기 속으로 쏙 들어간다)',
  },
  i2_hidden: {
    quest: 'lagoon', hidden: true,
    askText: '…이런 먼 곳까지 흘러 들어온 사람은 오랜만이군요.\n난파선이 부서진 자리에 남은 바다의 기억이에요. 레어한 빛을 품은 물고기 세 마리와, 도감 40종의 기록이 모이면 이 안개가 걷힐 거예요.',
    acceptC: '제가 가져다드릴게요', acceptText: '…고맙습니다. 레어 이상의 물고기 세 마리와 도감 40종의 기록… 잊지 마세요.',
    declineC: '무섭게 보여요…', declineText: '…바다는 잔잔하니 두려워할 것 없어요. 마음이 바뀌면 다시 오세요.',
    progressText: '…레어 이상의 물고기 세 마리와, 도감 40종의 기록이 필요해요. 이 여울에는 그런 빛이 자주 지나가요.', progressSub: '(??? 레어 이상 물고기 3마리 · 도감 40종)',
    readyText: '…그 물고기의 빛이 느껴져요. 이리 건네주시겠어요?',
    readyC1: '여기, 받으세요', readyC2: '아직은 안 돼요', readyNoText: '…괜찮아요. 기다리겠습니다.',
    doneText: '…고맙습니다. 오래 잊혔던 바다가 조금 환해졌어요. 작은 감사의 표시를 드릴게요.',
  },
  // 3섬 · 안개 낀 바위섬
  i3_guide: {
    quest: 'mist', hidden: false,
    askText: '안녕하세요! 안개 낀 바위섬의 등대를 살피고 있는 탐험가 한결입니다.\n등대지기 할아버지께 전할 일반 물고기 네 마리만 잡아 주실 수 있나요?',
    acceptC: '제가 잡아다 드릴게요!', acceptText: '감사합니다! 일반 등급 물고기 네 마리면 돼요. 안개가 짙으니 물가를 조심하세요!',
    declineC: '지금은 바빠서요', declineText: '괜찮습니다. 안개는 천천히 걷히니까요.',
    progressText: '안개가 자욱하네요… 일반 물고기 네 마리, 모이셨나요?', progressSub: '(일반 등급 물고기 4마리)',
    readyText: '오오, 손에 무언가 가득 들고 오셨군요! 일반 물고기 네 마리인가요?',
    readyC1: '여기, 네 마리요!', readyC2: '조금 더 잡아 올게요', readyNoText: '알겠습니다! 등대는 기다려 줄 거예요.',
    doneText: '고맙습니다! 이걸 등대지기께 드리면 오늘 밤 등불이 잘 타오를 거예요.', doneSub: '(안개 속 등대지기 — 완료)',
  },
  i3_cook: {
    quest: 'teapot', hidden: false,
    askText: '어서 와요, 젊은이. 안개에 몸이 차갑지요?\n내 끓이는 생선탕에 희귀한 물고기 한 마리만 넣어도 얼마나 시원할까요?',
    acceptC: '한 마리 잡아 드릴게요', acceptText: '고맙수다! 희귀 이상 물고기 한 마리면 국물이 제대로 우러나지!',
    declineC: '국물은 못 먹어요', declineText: '허허, 그럼 따뜻한 차라도 한 잔 하고 가게.',
    progressText: '보리차는 얼마든지 펄펄 끓어요. 희귀한 물고기만 들어오면 되지!', progressSub: '(희귀 이상 물고기 1마리)',
    readyText: '아이고, 냄새 좀 맡아 보게! 그 물고기, 정말 고운 빛이 나는구먼!',
    readyC1: '여기, 냄비에 넣으세요!', readyC2: '아직은 아까워요', readyNoText: '허허, 아낄 만도 하지! 내가 기다려 주지.',
    doneText: '음~ 향이 끝내주는구먼! 한 그릇 든든히 먹고 가게!', doneSub: '(따뜻한 생선탕 — 완료)',
  },
  i3_seal: {
    quest: 'seal', hidden: false,
    askText: '뀨우… 뀨우…', askSub: '(아기 물범 흰곰이 배를 보여 주며 일반 물고기 3마리를 원하는 것 같다)',
    acceptC: '알았어, 잡아 올게!', acceptText: '뀨우~! (신나게 꼬리를 두드린다)',
    declineC: '너무 귀여워서 못 건네겠어', declineText: '뀨… (볼록한 배를 만지며 시무룩해진다)',
    progressText: '뀨우…', progressSub: '(배가 고픈지 눈을 반짝이며 물가를 바라본다 · 일반 물고기 3마리)',
    readyText: '뀨우!! 뀨우!!', readySub: '(물고기 냄새를 맡고 눈이 초롱초롱해졌다)',
    readyC1: '자, 세 마리 줄게!', readyC2: '아직 아쉬워서', readyNoText: '뀨… (눈을 깜빡이며 기다린다)',
    doneText: '뀨우~ 뀨우~', doneSub: '(배를 두드리며 바위 위에서 신나게 뒹군다)',
  },
  i3_hidden: {
    quest: 'fogbell', hidden: true,
    askText: '…안개가 깃든 곳까지 걸어 들어온 사람이군요.\n나는 이 절벽에 스며든 서리 같은 기억이에요. 레어한 기운이 서린 물고기 네 마리와 도감 65종의 기록이 모이면, 안개의 종소리를 들려드릴게요.',
    acceptC: '모아 오겠습니다', acceptText: '…고맙습니다. 레어 이상의 물고기 네 마리와 도감 65종의 기록… 안개가 길을 가리키겠네요.',
    declineC: '추워요…', declineText: '…겁이 나면 돌아가세요. 안개는 당신을 탓하지 않아요.',
    progressText: '…레어 이상의 물고기 네 마리와, 도감 65종의 기록이 필요해요. 안개 너머 바위굴에 자주 들러요.', progressSub: '(??? 레어 이상 물고기 4마리 · 도감 65종)',
    readyText: '…서린 기운이 느껴져요. 두 마리, 모두 가져오셨군요.',
    readyC1: '여기, 두 마리 받으세요', readyC2: '아직은 안 돼요', readyNoText: '…기다리겠습니다. 안개는 언제나 여기 있을 테니.',
    doneText: '…고맙습니다. 이 종소리는 오래도록 안개를 밝혀 줄 거예요. 작은 감사의 표시를 드릴게요.',
  },
  // 4섬 · 신비로운 호수 섬
  i4_lotus: {
    quest: 'lotus', hidden: false,
    askText: '후아… 밤 호수가 참 고요하죠? 저는 연꽃 뗏목을 띄우는 연화예요.\n제 등불에 희귀한 물고기의 빛을 담고 싶은데, 한 마리만 잡아 주실래요?',
    acceptC: '등불에 빛을 담아 드릴게요', acceptText: '정말요? 희귀 이상 물고기 한 마리면 이 호수가 더 환하게 빛날 거예요!',
    declineC: '깊은 호수는 무서워요', declineText: '호수는 조용하기만 해요. 연꽃이 다 필 때까지 기다릴게요.',
    progressText: '연꽃이 피어나고 있어요. 희귀한 물고기 한 마리면 등불이 더 밝아질 텐데…', progressSub: '(희귀 이상 물고기 1마리)',
    readyText: '와아… 물결처럼 반짝이는 물고기예요! 저에게 주시는 건가요?',
    readyC1: '여기, 등불에 담아요!', readyC2: '아직은 내 보물이야', readyNoText: '앗… 괜찮아요, 다음에 또 와 주세요!',
    doneText: '고마워요! 등불이 이렇게 환해진 건 처음이에요!', doneSub: '(연꽃 등불 — 완료)',
  },
  i4_ferry: {
    quest: 'oar', hidden: false,
    askText: '허허, 이 늙은 사공에게도 부탁이 하나 있구먼.\n호수 한복판까지 노 저어 나가려면 기운이 필요한데, 일반 물고기 네 마리면 큰 힘이 될 거야.',
    acceptC: '저녁거리 잡아 드릴게요', acceptText: '고맙구먼! 일반 등급 물고기 네 마리면 이 늙은이도 배를 잘 저을 수 있지.',
    declineC: '사공 일은 힘들어 보여요', declineText: '허허, 노 저을 줄 아는 사람만 노를 잡는 법이지.',
    progressText: '호수 물안개가 깊어졌구먼. 일반 물고기 네 마리면 되네.', progressSub: '(일반 등급 물고기 4마리)',
    readyText: '오, 그물이 제법 무거워 보이는구먼! 네 마리 모두 갖고 왔나?',
    readyC1: '여기, 네 마리요!', readyC2: '아직 조금 더 잡아 올게요', readyNoText: '그려, 서두를 것 없네.',
    doneText: '고맙네! 오늘 저녁은 호수 한가운데서 따뜻한 국을 끓여 먹겠구먼.', doneSub: '(호수 사공의 뱃삯 — 완료)',
  },
  i4_otter: {
    quest: 'otter', hidden: false,
    askText: '삐악! 삐악!', askSub: '(은빛 수달 반디가 반짝이는 눈으로 일반 물고기 3마리를 청하는 것 같다)',
    acceptC: '좋아, 잡아 줄게!', acceptText: '삐악~! (신나게 물 위로 뛰어오른다)',
    declineC: '이건 내 저녁이야', declineText: '삐익… (물 위에 동그랗게 앉아 시무룩해진다)',
    progressText: '삐악…', progressSub: '(연꽃잎 사이로 얼굴을 내밀며 기다린다 · 일반 물고기 3마리)',
    readyText: '삐악! 삐악!', readySub: '(반짝반짝한 눈으로 물고기를 보고 냄새를 맡는다)',
    readyC1: '자, 세 마리 줄게!', readyC2: '조금 아까워서', readyNoText: '삐익… (꼬리로 물장구를 친다)',
    doneText: '삐악~ 삐악~!', doneSub: '(연꽃잎 위에 누워 배를 동그랗게 문지른다)',
  },
  i4_hidden: {
    quest: 'deep', hidden: true,
    askText: '…호수의 가장 깊은 곳까지 마음이 닿았군요.\n나는 수면 아래 잠든 호수의 기억이에요. 레어한 빛을 품은 물고기 다섯 마리와 도감 90종의 기록을 건네주시면, 오래 잠든 길을 열어 드릴게요.',
    acceptC: '제가 가져다드릴게요', acceptText: '…고맙습니다. 레어 이상의 물고기 다섯 마리와 도감 90종의 기록… 호수가 당신을 기억하겠네요.',
    declineC: '조금 무서워요…', declineText: '…깊은 호수는 조용하기만 해요. 마음이 내키면 다시 오세요.',
    progressText: '…레어 이상의 물고기 다섯 마리와, 도감 90종의 기록이 필요해요. 석문 너머 여울에는 그런 빛이 자주 머물러요.', progressSub: '(??? 레어 이상 물고기 5마리 · 도감 90종)',
    readyText: '…그 물고기의 빛이 호수 위로 번지네요. 이리 건네주시겠어요?',
    readyC1: '여기, 받으세요', readyC2: '아직은 안 돼요', readyNoText: '…괜찮아요. 호수는 기다릴 줄 아네요.',
    doneText: '…고맙습니다. 오래 잠겼던 호수의 길이 열렸어요. 작은 감사의 표시를 드릴게요.',
  },
};
/* 자유 대화용 섬별 고정 NPC 한마디 */
const MINA_GREET = [
  '어서 오세요~ 산호초 섬 상점 민아예요!\n오늘은 뭘 하러 오셨어요?',
  '어서 오세요~ 열대 바다 섬 상점 민아예요!\n야자수 그늘 아래서 장사하니 시원하네요.',
  '어서 오세요~ 안개 낀 바위섬 상점 민아예요!\n안개가 자욱해도 장사는 활활이죠.',
  '어서 오세요~ 신비로운 호수 섬 상점 민아예요!\n호수 물빛이 예뻐서 한참 구경했어요.',
];
const MINA_NOPE = [
  '천천히 구경하세요~ 필요하면 언제든 불러요!',
  '라군 바람 쐬다가 필요하면 다시 불러요~',
  '안개 걷힐 때까지 천천히 둘러보세요~',
  '호수 구경하다가 생각나면 언제든 오세요~',
];
const CHICKEN_SUB = [
  '(꼬까가 빨간 커튼 옷장을 가리키며 옷을 갈아입고 싶어 한다)',
  '(꼬까가 야자잎 커튼을 툭툭 치며 옷장에 들어가고 싶어 한다)',
  '(꼬까가 안개 젖은 깃털을 털며 옷장을 가리킨다)',
  '(꼬까가 반딧불이 날아드는 옷장 앞에서 신나게 꼬꼬댁거린다)',
];
const CHICKEN_NOPE = [
  '꼬… (시무룩하게 머리를 숙인다)',
  '꼬꼬… (야자잎을 톡톡 쪼며 삐진다)',
  '꼬… (안개 속으로 슬슬 돌아선다)',
  '꼬꼬… (날개를 접고 시무룩해진다)',
];

/* v5 캐릭터 look (의상 세트 · 헤어스타일 · 모자) — 처음엔 기본 속옷 · 기본 헤어 · 모자 없음 */
const DEFAULT_LOOK = { v: 3, gender: 'm', hair: 0, outfit: 'base', hat: null };

/* ---------------- 키 설정 ---------------- */
const DEFAULT_KEYS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft',
  interact: 'KeyF', cast: 'Space', bag: 'Tab', rodToggle: 'KeyR', chat: 'Enter',
};
const KEY_LABELS = {
  forward: '앞으로 (위쪽)', back: '뒤로 (아래쪽)', left: '왼쪽', right: '오른쪽', sprint: '달리기',
  interact: '상호작용 (대화·줍기·상점)', cast: '캐스팅', bag: '가방 열기', rodToggle: '낚싯대 꺼내기/넣기', chat: '채팅 입력',
};
function keyName(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[code];
  if (code === 'Space') return 'Space';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  if (code === 'Enter') return 'Enter';
  if (code === 'Tab') return 'Tab';
  if (code === 'Escape') return 'Esc';
  return code;
}

/* ---------------- 상점 품목 (v6: 섬 티어별 낚싯대 + 공통 가방/미끼) ----------------
   섬이 올라갈수록 더 비싸고 능력치가 큰 낚싯대를 판다 */
const SHOP_COMMON = [
  { id: 'bag10', kind: 'bag', cap: 15, name: '천 크로스백 (+10칸)', price: 600, desc: '기본 5칸 + 10칸 추가 → 총 15칸' },
  { id: 'bag16', kind: 'bag', cap: 21, name: '방수 낚시 배낭 (+16칸)', price: 2000, desc: '기본 5칸 + 16칸 추가 → 총 21칸' },
  { id: 'bag24', kind: 'bag', cap: 29, name: '전문가 대용량 트렁크 (+24칸)', price: 6500, desc: '기본 5칸 + 24칸 추가 → 총 29칸' },
  { id: 'bag32', kind: 'bag', cap: 37, name: '산호왕 만능 박스 (+32칸)', price: 18000, desc: '기본 5칸 + 32칸 추가 → 총 37칸' },
  { id: 'bait_basic10', kind: 'bait', bait: 'basic', qty: 10, name: '기본 미끼 ×10', price: 30, desc: '최대 22cm · 개당 3G · 일반 위주' },
  { id: 'bait_mid5', kind: 'bait', bait: 'mid', qty: 5, name: '중급 미끼 ×5', price: 60, desc: '최대 50cm · 개당 12G · 희귀 확률 ↑' },
  { id: 'bait_high3', kind: 'bait', bait: 'high', qty: 3, name: '고급 미끼 ×3', price: 120, desc: '최대 100cm · 개당 40G · 레어 확률 ↑' },
  { id: 'bait_golden1', kind: 'bait', bait: 'golden', qty: 1, name: '황금 미끼 ×1', price: 180, desc: '100cm+ · 레어 확률 대폭 ↑' },
];
const SHOP_RODS_BY_ISLAND = [
  [{ id: 'bamboo', kind: 'rod', name: '대나무 낚싯대', price: 1200, desc: '1섬 · A/D 리듬 미니게임 · 캐스팅 속도 +3%' }],
  [{ id: 'coral', kind: 'rod', name: '산호빛 유리섬유대', price: 4200, desc: '2섬 · A/D 리듬 미니게임 · 캐스팅 속도 +8% · 행운 +3' },
   { id: 'steel', kind: 'rod', name: '강철 릴 낚싯대', price: 5500, desc: '2섬 · 줄당기기 · 미니게임 안전 구간 +3.5%p · 캐스팅 속도 +7%' }],
  [{ id: 'frost', kind: 'rod', name: '서리 탄소 낚싯대', price: 15000, desc: '3섬 · 줄당기기 · 미니게임 안전 구간 +3.5%p · 캐스팅 속도 +14% · 행운 +6' }],
  [{ id: 'twilight', kind: 'rod', name: '황혼 별빛 낚싯대', price: 15000, desc: '4섬 · 줄당기기 · 캐스팅 +22% · 행운 +12 · 안전 구간 +3.5%p · 갈매기 유예 +3.5초' }],
];
function shopItemsForIsland(i) { return (SHOP_RODS_BY_ISLAND[i] || SHOP_RODS_BY_ISLAND[0]).concat(SHOP_COMMON); }
const SHOP_ITEMS = SHOP_RODS_BY_ISLAND[0].concat(SHOP_COMMON); // (호환용: 1섬 상점)
const BAG_TIERS = [5, 15, 21, 29, 37];
const RECYCLE = [
  { cost: 2, bait: 'basic', qty: 5, label: '기본 미끼 ×5' },
  { cost: 6, bait: 'mid', qty: 3, label: '중급 미끼 ×3' },
  { cost: 18, bait: 'high', qty: 2, label: '고급 미끼 ×2' },
  { cost: 55, bait: 'golden', qty: 1, label: '황금 미끼 ×1' },
];
const WEATHERS = {
  clear: { id: 'clear', name: '맑음', icon: '☀' },
  rain: { id: 'rain', name: '비', icon: '🌧' },
  fog: { id: 'fog', name: '안개', icon: '🌫' },
  storm: { id: 'storm', name: '폭풍', icon: '⛈' },
};
const WEATHER_KEYS = ['clear', 'rain', 'fog', 'storm'];
const TIME_NAMES = ['아침', '낮', '저녁', '밤'];

/* ---------------- 시간 · 날씨 도우미 ---------------- */
function timeIndex(hour) {
  if (hour >= 5 && hour < 11) return 0;
  if (hour >= 11 && hour < 17) return 1;
  if (hour >= 17 && hour < 20) return 2;
  return 3;
}
function isNightHour(hour) { return hour >= 20 || hour < 5; }
function clockText(mins) {
  const m = ((mins % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60), mm = Math.floor(m % 60);
  return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}
/* ---------------- v1.2.0 파츠별 의상 카탈로그 (개별 구매 · 개별 능력치 · 옷장 조합) ---------------- */
const PART_STATS = {
  hat: {
    straw: { name: '밀짚모자', price: 0, desc: '기본 외형 모자 (능력치 없음)', stats: {} },
    bucket: { name: '바가지 모자', price: 0, desc: '기본 외형 모자 (능력치 없음)', stats: {} },
    cap_coral: { name: '산호 캡', price: 240, shop: true, desc: '행운 +2 · 갈매기 유예 +0.5초', stats: { luck: 2, gullGrace: 0.5 } },
    beret_navy: { name: '바다 베레모', price: 460, shop: true, desc: '캐스팅 속도 +5% · 행운 +3', stats: { castSpeed: 0.05, luck: 3 } },
    crown_gold: { name: '황금 왕관', price: 1400, shop: true, desc: '행운 +8 · 판매가 +6% · 안정 +1', stats: { luck: 8, sellBonus: 0.06, stability: 1 } },
  },
  top: {
    base: { name: '기본 탱크톱', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    tee: { name: '산뜻 반팔 티', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    hoodie: { name: '포근 후드티', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    sailor: { name: '세일러 니트', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    overalls: { name: '멜빵 셔츠', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    coral: { name: '산호초 셔츠', price: 280, shop: true, desc: '행운 +2 · 판매가 +3%', stats: { luck: 2, sellBonus: 0.03 } },
    sunset: { name: '노을 바람막이', price: 520, shop: true, desc: '캐스팅 속도 +5% · 행운 +2', stats: { castSpeed: 0.05, luck: 2 } },
    captain: { name: '선장 코트', price: 980, shop: true, desc: '판매가 +8% · 행운 +5', stats: { sellBonus: 0.08, luck: 5 } },
  },
  bottom: {
    base: { name: '기본 반바지', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    tee: { name: '데님 반바지', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    hoodie: { name: '코튼 긴바지', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    sailor: { name: '주름 치마/하의', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    overalls: { name: '작업 데님 바지', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    coral: { name: '산호초 팬츠', price: 260, shop: true, desc: '이동 속도 +4% · 줍기 +6', stats: { moveSpeed: 0.04, pickupRange: 6 } },
    sunset: { name: '노을 조거팬츠', price: 480, shop: true, desc: '이동 속도 +6% · 줍기 +10', stats: { moveSpeed: 0.06, pickupRange: 10 } },
    captain: { name: '선장 슬랙스', price: 880, shop: true, desc: '판매가 +5% · 안정 +1', stats: { sellBonus: 0.05, stability: 1 } },
  },
  shoes: {
    base: { name: '맨발', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    tee: { name: '캔버스 스니커즈', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    sailor: { name: '해변 스니커즈', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    hoodie: { name: '가죽 부츠', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    overalls: { name: '튼튼 워크 부츠', price: 0, desc: '기본 의상 (능력치 없음)', stats: {} },
    coral: { name: '산호초 샌들', price: 240, shop: true, desc: '이동 속도 +5%', stats: { moveSpeed: 0.05 } },
    sunset: { name: '노을 러너', price: 420, shop: true, desc: '이동 속도 +7% · 캐스팅 +2%', stats: { moveSpeed: 0.07, castSpeed: 0.02 } },
    captain: { name: '선장 부츠', price: 760, shop: true, desc: '안정 +2 · 갈매기 유예 +1초', stats: { stability: 2, gullGrace: 1 } },
  },
};
/* 목표 스탯 계산 (단순 합산: 낚싯대 + 착용 코디 세트! 팔찌·목걸이 전면 삭제) */
function calcStats() {
  const st = { luck: 0, castSpeed: 0, moveSpeed: 0, sellBonus: 0, gullGrace: 0, stability: 0, pickupRange: 40 };
  const add = (src) => { if (!src) return; for (const k in src) st[k] = (st[k] || 0) + src[k]; };
  if (S.equip.rod && RODS[S.equip.rod]) add(RODS[S.equip.rod].stats);
  const L = S.look || {};
  if (typeof chV7GetSet === 'function') {
    const sObj = chV7GetSet(L.gender || 'm', L.outfit || L.top || 'base');
    if (sObj && sObj.stats) add(sObj.stats);
  }
  return st;
}
