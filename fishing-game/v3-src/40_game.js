/* ============================================================
   40_game — 상태/저장 · 입력 · 이동 · 낚시 루프 FSM · 미니게임 ·
   팔딱 물고기/갈매기 · 보물상자 · 재활용 · 시간/날씨 · 퀘스트/업적
   ============================================================ */
const SAVE_KEYS = { solo: 'moyeora-v3-save-solo', multi: 'moyeora-v3-save-multi' };
const SET_KEY = 'moyeora-v3-settings';
const SAVE_INTERVAL = 30 * 60 * 1000;
let S = null;          // 게임 상태
let SET = defaultSettings();
let SAVE_META = { solo: null, multi: null };

function defaultSettings() {
  return { bgm: 60, sfx: 78, quality: 'high', resScale: 'auto', keys: Object.assign({}, DEFAULT_KEYS) };
}
function defaultState(slot) {
  return {
    v: 3, slot: slot || 'solo',
    nick: '낚시꾼', look: Object.assign({}, DEFAULT_LOOK),
    coins: 40, bagCapacity: 5, bag: new Array(5).fill(null),
    baitStock: { basic: 0, mid: 0, high: 0, golden: 0 },
    equip: { rod: null, bait: null, bracelet: null, necklace: null },
    owned: { rods: { wood: false, bamboo: false, coral: false, steel: false, frost: false, twilight: false, pirate: false }, bags: { 5: true }, accs: {}, clothes: {} },
    unlockedAcc: [],
    rodInHand: false,
    tut: { step: 0, done: false },
    quests: defaultQuestStates(),
    island: 0, unlockedIslands: [true, false, false, false], sealedIslands: [false, false, false, false],
    secretFlags: [false, false, false, false],
    dex: {}, ach: {},
    counters: { caught: 0, byGrade: { common: 0, uncommon: 0, rare: 0, legend: 0 }, sold: 0, earned: 0, trash: 0, tokens: 0, tokensEarned: 0, chests: 0, dailyDone: 0, npcDone: 0, stolen: 0, escaped: 0, secretFound: false, pirateTitle: false },
    daily: { dayKey: 0, list: [] }, weekly: { weekKey: 0, list: [] },
    time: 6 * 60, day: 1, weather: 'clear', weatherLeft: 600,
    pos: { x: WORLD.spawn.x, y: WORLD.spawn.y, dir: 'down' },
    playTime: 0, savedAt: null,
  };
}

/* ---------------- 런타임 ---------------- */
const R = {
  screen: 'title', slot: 'solo',
  started: false, transitioning: false,
  modal: null, modalAt: 0, dialogue: null, bagSel: null, listeningKey: null,
  vw: 1280, vh: 800, zoom: 1, quality: 'high', fade: 0,
  cam: { x: 0, y: 0 },
  player: { x: 0, y: 0, dir: 'down', moving: false, walkPhase: 0, sprint: false, stepT: 0 },
  held: -1,
  fish: { state: 'idle', t: 0, bob: { x: 0, y: 0, arcT: 0, phase: 0 }, from: { x: 0, y: 0 }, target: { x: 0, y: 0 }, zone: 0, bait: 'basic', wait: 0, nibTimes: [], nibIdx: 0, biteT: 0, biteMax: 2.2, catch: null, chest: false, style: 'timing', pull: false },
  flopping: [], flopSeq: 1,
  particles: [], ripples: [], stars: [],
  bubble: { text: '', t: 0, max: 0 }, emoteT: 0,
  shake: 0, legendGlow: false, legendTimer: 0, bobDip: 0,
  hintT: 0, saveT: 0, t: 0, autoSaveT: 0,
  hoverNPC: null, promptTarget: null, promptKey: '',
  keys: {}, mouse: { left: false, right: false },
  touch: { moveX: 0, moveY: 0, joyId: null, enabled: false, pull: false },
  npcs: [],
  curtain: null, // {phase:'close'|'hold'|'open', t, preX, preY, preDir}
  chat: { open: false },
  mg: null,
  debugGrade: null,
  lastSaveToastT: 0,
  titleT: 0,
  banner: { text: '', sub: '', t: 0, max: 0, kind: '' },
  secretToastShown: false,
};

/* ---------------- 저장/불러오기 ---------------- */
function hasSave(slot) { try { return !!localStorage.getItem(SAVE_KEYS[slot]); } catch (e) { return false; } }
function refreshSaveMeta() {
  for (const slot of ['solo', 'multi']) {
    SAVE_META[slot] = null;
    try {
      const raw = localStorage.getItem(SAVE_KEYS[slot]);
      if (!raw) continue;
      const o = JSON.parse(raw);
      SAVE_META[slot] = { nick: o.state && o.state.nick, day: o.state && o.state.day, coins: o.state && o.state.coins, savedAt: o.savedAt };
    } catch (e) { }
  }
}
function loadSettings() {
  try {
    const raw = localStorage.getItem(SET_KEY);
    if (!raw) return;
    const g = JSON.parse(raw);
    SET = Object.assign(defaultSettings(), g);
    SET.keys = Object.assign({}, DEFAULT_KEYS, g.keys || {});
    SET.quality = ['high', 'normal', 'low'].includes(SET.quality) ? SET.quality : 'high';
    SET.resScale = ['auto', '100', '75'].includes(SET.resScale) ? SET.resScale : 'auto';
  } catch (e) { SET = defaultSettings(); }
  AudioSys.vol.bgm = SET.bgm; AudioSys.vol.sfx = SET.sfx;
}
function saveSettings() { try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) { } }

function mergeLoaded(o, slot) {
  const d = defaultState(slot);
  const src = o.state || {};
  const s = Object.assign(d, src);
  s.look = normalizeLook(src.look);
  s.equip = Object.assign({ rod: null, bait: null, bracelet: null, necklace: null }, src.equip || {});
  s.owned = Object.assign(d.owned, src.owned || {});
  s.owned.rods = Object.assign({ wood: false, bamboo: false, coral: false, steel: false, frost: false, twilight: false, pirate: false }, (src.owned || {}).rods || {});
  s.owned.bags = Object.assign({ 5: true }, (src.owned || {}).bags || {});
  s.owned.accs = Object.assign({}, (src.owned || {}).accs || {});
  s.owned.clothes = Object.assign({}, (src.owned || {}).clothes || {});
  s.tut = Object.assign({ step: 0, done: false }, src.tut || {});
  s.quests = Object.assign(defaultQuestStates(), src.quests || {});
  for (const qid of QUEST_IDS) if (!s.quests[qid]) s.quests[qid] = defaultQuestStates()[qid];
  // v6: 섬 진행 (예전 저장은 산호초 섬 전용으로 이어하기)
  s.island = [0, 1, 2, 3].includes(parseInt(src.island, 10)) ? parseInt(src.island, 10) : 0;
  const ui = Array.isArray(src.unlockedIslands) ? src.unlockedIslands.map(Boolean) : [true, false, false, false];
  s.unlockedIslands = [true, !!ui[1], !!ui[2], !!ui[3]];
  const si = Array.isArray(src.sealedIslands) ? src.sealedIslands.map(Boolean) : [false, false, false, false];
  s.sealedIslands = [false, !!si[1], !!si[2], !!si[3]];
  const sf = Array.isArray(src.secretFlags) ? src.secretFlags.map(Boolean) : [false, false, false, false];
  s.secretFlags = [false, !!sf[1], !!sf[2], !!sf[3]];
  if (!s.unlockedIslands[s.island]) s.island = 0;
  s.counters = Object.assign(d.counters, src.counters || {});
  s.counters.byGrade = Object.assign({ common: 0, uncommon: 0, rare: 0, legend: 0 }, (src.counters || {}).byGrade || {});
  s.daily = Object.assign({ dayKey: 0, list: [] }, src.daily || {});
  s.weekly = Object.assign({ weekKey: 0, list: [] }, src.weekly || {});
  s.dex = src.dex || {}; s.ach = src.ach || {};
  s.pos = Object.assign({ x: WORLD.spawn.x, y: WORLD.spawn.y, dir: 'down' }, src.pos || {});
  s.bagCapacity = BAG_TIERS.includes(parseInt(s.bagCapacity, 10)) ? parseInt(s.bagCapacity, 10) : 5;

  // ---- 미끼 재고 분리: 예전 저장에서 가방 칸에 들어 있던 미끼는 baitStock 으로 옮김 (핫바 1번 칸에 미끼가 뜨지 않도록)
  const stock = { basic: 0, mid: 0, high: 0, golden: 0 };
  if (src.baitStock) for (const id of BAIT_IDS) stock[id] = Math.max(0, parseInt(src.baitStock[id], 10) || 0);
  const bag = Array.isArray(src.bag) ? src.bag : [];
  s.bag = new Array(s.bagCapacity).fill(null);
  for (let i = 0; i < Math.min(bag.length, s.bagCapacity); i++) {
    const it = bag[i] || null;
    if (it && it.k === 'bait' && BAITS[it.id]) { stock[it.id] = Math.min(999, stock[it.id] + (parseInt(it.qty, 10) || 0)); continue; }
    s.bag[i] = it;
  }
  s.baitStock = stock;
  if (s.equip.bait && !BAITS[s.equip.bait]) s.equip.bait = null;
  if (!s.equip.bait || stock[s.equip.bait] <= 0) { s.equip.bait = BAIT_IDS.find((id) => stock[id] > 0) || null; }

  // ---- 악세사리 잠금 해제 목록 (업적 보상·등불 지기 보상만 신뢰)
  // 예전 버그: '산호초 탐험가' 판정이 해변 가장자리에서도 발동 → 어획 0인 갓 시작 저장은 비밀 장소 발견을 되돌림
  if (!o.lookVer && s.counters.caught === 0 && s.ach.secret) {
    delete s.ach.secret;
    s.counters.secretFound = false;
    if (s.quests.spirit !== 'done') s.quests.spirit = 'locked';
  }
  if (!o.lookVer && s.counters.caught === 0 && s.counters.secretFound) s.counters.secretFound = false;
  const unlocked = [];
  for (const a of ACHS) if (s.ach[a.id]) unlocked.push(a.reward);
  for (const qid of QUEST_IDS) { const q = NPC_QUESTS[qid]; if (q && q.acc && s.quests[qid] === 'done') unlocked.push(q.acc); }
  s.unlockedAcc = Array.from(new Set(unlocked)).filter((id) => !!ACCS[id]);
  s.owned.accs = {};
  for (const id of s.unlockedAcc) s.owned.accs[id] = true;
  if (s.equip.bracelet && !s.unlockedAcc.includes(s.equip.bracelet)) s.equip.bracelet = null;
  if (s.equip.necklace && !s.unlockedAcc.includes(s.equip.necklace)) s.equip.necklace = null;

  s.slot = slot;
  return s;
}
function loadSlot(slot) {
  try {
    const raw = localStorage.getItem(SAVE_KEYS[slot]);
    if (!raw) return false;
    const o = JSON.parse(raw);
    if (!o || o.v !== 3) return false;
    S = mergeLoaded(o, slot);
    return true;
  } catch (e) { return false; }
}
function writeSave(silent) {
  if (!S) return false;
  // v7: 멀티 슬롯은 로컬 저장 없이 서버에만 저장한다 (서버 세이브가 유일한 사본 · 솔로와 완전 분리)
  if (S.slot === 'multi') return writeMultiSave(silent);
  S.savedAt = Date.now();
  let ok = true;
  try { localStorage.setItem(SAVE_KEYS[S.slot], JSON.stringify({ v: 3, lookVer: 2, savedAt: S.savedAt, state: S })); } catch (e) { ok = false; }
  if (ok) SAVE_META[S.slot] = { nick: S.nick, day: S.day, coins: S.coins, savedAt: S.savedAt };
  if (!silent) toast(ok ? '저장 완료! 진행 상황이 이 기기에 저장됐어요' : '저장 공간이 부족해 저장하지 못했어요', ok ? 'good' : 'bad');
  return ok;
}

/* ---------------- 가방/아이템 도우미 ---------------- */
function countBait(id) { return (S && S.baitStock && (S.baitStock[id] | 0)) || 0; }
function countTrash() { let n = 0; for (const it of S.bag) if (it && it.k === 'trash') n += it.qty; return n; }
function firstEmptySlot() { for (let i = 0; i < S.bag.length; i++) if (!S.bag[i]) return i; return -1; }
function addBait(id, qty) {
  if (!BAITS[id] || !S) return 0;
  if (!S.baitStock) S.baitStock = { basic: 0, mid: 0, high: 0, golden: 0 };
  const cur = S.baitStock[id] | 0;
  const add = Math.max(0, Math.min(qty, 999 - cur));
  S.baitStock[id] = cur + add;
  if (!S.equip.bait && S.baitStock[id] > 0) S.equip.bait = id;
  return add;
}
function addTrash(qty) {
  let left = qty;
  for (let i = 0; i < S.bag.length && left > 0; i++) {
    const it = S.bag[i];
    if (it && it.k === 'trash' && it.qty < 99) { const add = Math.min(99 - it.qty, left); it.qty += add; left -= add; }
  }
  while (left > 0) {
    const i = firstEmptySlot(); if (i < 0) return qty - left;
    const add = Math.min(99, left); S.bag[i] = { k: 'trash', qty: add }; left -= add;
  }
  return qty;
}
function addFish(f) {
  const i = firstEmptySlot(); if (i < 0) return -1;
  S.bag[i] = Object.assign({ k: 'fish', uid: Math.random().toString(36).slice(2, 9) }, f);
  return i;
}
function removeItemAt(i, qty) {
  const it = S.bag[i]; if (!it) return;
  if (it.qty && qty && qty < it.qty) { it.qty -= qty; return; }
  S.bag[i] = null;
  if (R.held === i) setHeld(-1, true);
}
function swapBaitIfEmpty() {
  if (S.equip.bait && countBait(S.equip.bait) > 0) return false;
  for (const id of BAIT_IDS) if (countBait(id) > 0) { S.equip.bait = id; return true; }
  S.equip.bait = null; return false;
}
function sellPriceOf(fish) {
  const st = calcStats();
  return Math.max(1, Math.round(fish.price * (1 + st.sellBonus)));
}
function gradeCountInBag(filter) {
  // filter: 'common' | 'uncommon+' | 'rare+'
  let n = 0;
  for (const it of S.bag) {
    if (!it || it.k !== 'fish') continue;
    const g = it.grade;
    if (filter === 'common' && g === 'common') n++;
    else if (filter === 'uncommon' && (g === 'uncommon' || g === 'rare' || g === 'legend')) n++;
    else if (filter === 'rare' && (g === 'rare' || g === 'legend')) n++;
  }
  return n;
}
function takeFishFromBag(filter, need) {
  let left = need;
  for (let i = 0; i < S.bag.length && left > 0; i++) {
    const it = S.bag[i];
    if (!it || it.k !== 'fish') continue;
    let okk = false;
    if (filter === 'common') okk = it.grade === 'common';
    else if (filter === 'uncommon') okk = it.grade !== 'common';
    else if (filter === 'rare') okk = it.grade === 'rare' || it.grade === 'legend';
    if (okk) { removeItemAt(i); left--; }
  }
  return need - left;
}
/* 퀘스트 완료 조건: 필요한 물고기(등급 필터) + (히든 퀘스트) 도감 등록 수 게이트 */
function questReady(id) {
  const q = NPC_QUESTS[id]; if (!q) return false;
  const have = bagCountForFilter(q.filter);
  if (have < q.need) return false;
  if (q.needDex && Object.keys(S.dex).length < q.needDex) return false;
  return true;
}

/* ---------------- 업적 / 퀘스트 ---------------- */
function dexCount(filter) {
  let n = 0;
  for (const k in S.dex) {
    const f = FISH[+k]; if (!f) continue;
    if (!filter || filter === 'common' && f.g === 'common' || filter === 'uncommon' && f.g === 'uncommon' || filter === 'rare' && f.g === 'rare' || filter === 'legend' && f.g === 'legend') n++;
  }
  return n;
}
function achProgress(id) {
  switch (id) {
    case 'first': return Math.min(1, S.counters.caught);
    case 'ten':
    case 'catch30':
    case 'catch100':
    case 'catch300': return S.counters.caught;
    case 'common17': return dexCount('common');
    case 'dex30':
    case 'dex60':
    case 'dex100': return Object.keys(S.dex || {}).length;
    case 'uncommon5':
    case 'uncommon15': return dexCount('uncommon');
    case 'rare3':
    case 'rare10': return dexCount('rare');
    case 'legend1': return dexCount('legend');
    case 'chest1':
    case 'chest5': return S.counters.chests || 0;
    case 'daily5':
    case 'daily15': return S.counters.dailyDone;
    case 'npc3':
    case 'npc8': return S.counters.npcDone;
    case 'secret': return S.counters.secretFound ? 1 : 0;
    case 'island2':
    case 'island4': return (S.unlockedIslands || []).filter(Boolean).length;
    case 'recycle10': return S.counters.tokensEarned;
  }
  return 0;
}
function checkAchievements() {
  const g = (S.look && S.look.gender === 'f') ? 'f' : 'm';
  for (const a of ACHS) {
    if (S.ach[a.id]) continue;
    if (achProgress(a.id) >= a.goal) {
      S.ach[a.id] = true;
      // Gender-locked costume set rewards for key milestones (no bracelet/necklace!)
      const achSetMap = { chest5: 'pirate', dex100: 'idol' };
      const setId = achSetMap[a.id];
      if (setId && typeof chV7Unlock === 'function' && typeof chV7GetSet === 'function') {
        chV7Unlock(g, setId);
        const sObj = chV7GetSet(g, setId);
        banner('업적 달성! ' + a.name, '보상: 코디 세트 [' + sObj.name + '] 해금! (내 옷장에서 착용)', 4.5, 'ach');
        toast('업적 달성! ' + a.name + ' → [' + sObj.name + '] 획득', 'legend');
      } else if (a.coin) {
        S.coins += a.coin; S.counters.earned += a.coin;
        banner('업적 달성! ' + a.name, '보상: +' + fmtN(a.coin) + 'G', 4.0, 'ach');
        toast('업적 달성! ' + a.name + ' → +' + fmtN(a.coin) + 'G', 'good');
      } else {
        const bonus = 150;
        S.coins += bonus; S.counters.earned += bonus;
        banner('업적 달성! ' + a.name, '보상: +' + bonus + 'G', 3.8, 'ach');
        toast('업적 달성! ' + a.name + ' → +' + bonus + 'G', 'good');
      }
      AudioSys.sfx('gift'); spawnStars(R.player.x, R.player.y - 40, 14);
    }
  }
}
function banner(text, sub, dur, kind) { R.banner = { text, sub: sub || '', t: dur || 3, max: dur || 3, kind: kind || '' }; }

/* 일일/주간 퀘스트 생성 */
function makeDaily(day) {
  let s = (day * 2654435761) >>> 0;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const list = [];
  list.push({ id: 'd_any', type: 'catch_any', need: 3 + Math.floor(rnd() * 4), prog: 0, reward: 40 + Math.floor(rnd() * 3) * 10, claimed: false, label: '물고기 잡기' });
  list.push({ id: 'd_uncommon', type: 'catch_uncommon', need: 1 + Math.floor(rnd() * 2), prog: 0, reward: 80, claimed: false, label: '희귀 이상 물고기 잡기' });
  const kinds = [
    { id: 'd_sell', type: 'sell', need: 3, reward: 50, label: '물고기 판매하기' },
    { id: 'd_reef', type: 'zone', zone: 2, need: 2, reward: 60, label: '산호초 구역에서 낚기' },
    { id: 'd_pier', type: 'zone', zone: 1, need: 3, reward: 50, label: '부두에서 낚기' },
  ];
  const k = kinds[Math.floor(rnd() * kinds.length)];
  list.push(Object.assign({ prog: 0, claimed: false }, k));
  return list;
}
function makeWeekly(week) {
  let s = ((week + 7) * 40503 + 17) >>> 0;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  return [
    { id: 'w_any', type: 'catch_any', need: 20 + Math.floor(rnd() * 3) * 5, prog: 0, reward: 300, claimed: false, label: '이번 주 물고기 잡기' },
    { id: 'w_dex', type: 'dex_new', need: 3, prog: 0, reward: 400, claimed: false, label: '새 어종 도감 등록' },
  ];
}
// v1.2.0: 실제 시간(KST) 기준 매일 오전 6시 일일 퀘스트 · 매주 월요일 오전 6시 주간 퀘스트 자동 초기화
function kstResetDayKey() {
  const kstMs = Date.now() + (9 - 6) * 3600 * 1000; // KST 06:00 → 00:00 기준 시프트
  return Math.floor(kstMs / 86400000);
}
function kstResetWeekKey() {
  const day = kstResetDayKey();
  // 1970-01-01은 목요일 → 월요일 기준(offset +3) 주 인덱스
  return Math.floor((day + 3) / 7);
}
function ensureQuests() {
  const dk = kstResetDayKey();
  if (S.daily.dayKey !== dk) { S.daily.dayKey = dk; S.daily.list = makeDaily(dk); }
  const wk = kstResetWeekKey();
  if (S.weekly.weekKey !== wk) { S.weekly.weekKey = wk; S.weekly.list = makeWeekly(wk); }
}
function questEvent(type, data) {
  const apply = (q) => {
    if (q.claimed) return;
    if (q.type === type) {
      if (type === 'zone' && q.zone !== data.zone) return;
      if (q.prog < q.need) q.prog++;
    }
  };
  ensureQuests();
  S.daily.list.forEach(apply); S.weekly.list.forEach(apply);
}
function claimQuest(q, scope) {
  if (q.claimed || q.prog < q.need) return;
  q.claimed = true;
  S.coins += q.reward; S.counters.earned += q.reward;
  if (scope === 'daily') S.counters.dailyDone++;
  AudioSys.sfx('coin'); toast('퀘스트 보상 +' + q.reward + 'G', 'good');
  checkAchievements(); updateHUD(); queueSave();
}

/* ---------------- 시각(시간·날씨) ---------------- */
function tickWorld(dt) {
  S.playTime += dt;
  S.time += dt * (10 / 60);
  if (S.time >= 1440) { S.time -= 1440; S.day++; onNewDay(); }
  S.weatherLeft -= dt;
  if (S.weatherLeft <= 0) {
    S.weather = rollWeather();
    S.weatherLeft = 600; // 현실 10분
    toast('날씨가 바뀌었어요: ' + WEATHERS[S.weather].name, 'info');
    updateHUD();
  }
  R.saveT += dt;
  if (R.saveT >= 1800) {
    R.saveT = 0;
    if (S.slot === 'multi') {
      if (isNetJoined()) { writeMultiSave(true); toast('서버에 자동 저장 완료 (30분마다)', 'good'); }
    } else if (writeSave(true)) { toast('자동 저장 완료 (30분마다)', 'good'); }
    updateHUD();
  }
  // v1.1: 해변 쓰레기 — 현재 섬에 60~90초마다 1개씩 밀려온다 (최대 4개)
  beachTick(dt);
  if (typeof tickAutoEvents === "function") tickAutoEvents(dt);
}
function ensureUnlockedParts() {
  if (!S.unlockedParts || typeof S.unlockedParts !== 'object') {
    S.unlockedParts = { hat: {}, top: { base: true }, bottom: { base: true }, shoes: { base: true } };
  }
  for (const sl of ['hat', 'top', 'bottom', 'shoes']) {
    if (!S.unlockedParts[sl] || typeof S.unlockedParts[sl] !== 'object') S.unlockedParts[sl] = {};
  }
  S.unlockedParts.top.base = true;
  S.unlockedParts.bottom.base = true;
  S.unlockedParts.shoes.base = true;
}
window.ensureUnlockedParts = ensureUnlockedParts;

function rollWeather() {
  const r = Math.random();
  if (r < 0.45) return 'clear';
  if (r < 0.70) return 'rain';
  if (r < 0.90) return 'fog';
  return 'storm';
}
function onNewDay() {
  ensureQuests();
  toast('새로운 하루! ' + S.day + '일차 — 일일 퀘스트가 새로 생겼어요', 'good');
  updateHUD(); queueSave();
}

/* ---------------- 토스트/배너/별 ---------------- */
let _toastTimer = null;
function toast(msg, kind) {
  const box = $('#toasts'); if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || '');
  el.textContent = msg;
  box.appendChild(el);
  while (box.children.length > 4) box.removeChild(box.firstChild);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, 2300);
  updateHUD && updateHUD();
}
function spawnStars(x, y, n) {
  spawnParticles(R.particles, x, y, n, ['#ffe27a', '#fff3b0', '#ffd452', '#fff'], 1.4, -30, 0.7);
}

/* ============================================================
   입력 / 이동
   ============================================================ */
function NpcList() {
  if (!R.npcs.length) {
    R.npcs = WORLD.npcDefs.map((d) => Object.assign({}, d, { bob: Math.random() * TAU }));
  }
  return R.npcs;
}
function blockedAt(x, y) {
  if (!walkAt(x - 5, y - 2) || !walkAt(x + 5, y - 2) || !walkAt(x - 5, y + 2) || !walkAt(x + 5, y + 2)) return true;
  for (const n of R.npcs) {
    if (n.hidden && !hiddenVisible(n)) continue;
    const dx = x - n.x, dy = y - (n.y - 6); const rr = n.r * 0.72;
    if (dx * dx + dy * dy < rr * rr) return true;
  }
  return false;
}
function dirVec(dir) {
  if (dir === 'left') return { x: -1, y: 0 }; if (dir === 'right') return { x: 1, y: 0 };
  if (dir === 'up') return { x: 0, y: -1 }; return { x: 0, y: 1 };
}
function updatePlayer(dt) {
  const p = R.player;
  if (R.dialogue || R.modal || R.curtain || R.chat.open || R.mg) { p.moving = false; netMoveSync(); return; }
  let mx = 0, my = 0;
  const K = SET.keys;
  if (R.keys[K.left]) mx -= 1; if (R.keys[K.right]) mx += 1;
  if (R.keys[K.forward]) my -= 1; if (R.keys[K.back]) my += 1;
  if (R.touch.moveX || R.touch.moveY) { mx = R.touch.moveX; my = R.touch.moveY; }
  const len = Math.hypot(mx, my);
  if (len > 0.12) {
    if (len > 1) { mx /= len; my /= len; }
    const st = calcStats();
    const sprint = !!(R.keys[K.sprint] || (R.touch.moveX && Math.hypot(R.touch.moveX, R.touch.moveY) > 0.92));
    p.sprint = sprint;
    const spd = (sprint ? 118 : 80) * (1 + st.moveSpeed);
    // 대각선 이동 시 벽에 막히면 축 분리
    const nx = p.x + mx * spd * dt, ny = p.y + my * spd * dt;
    let moved = false;
    if (!blockedAt(nx, p.y)) { p.x = nx; moved = true; }
    if (!blockedAt(p.x, ny)) { p.y = ny; moved = true; }
    if (Math.abs(mx) > Math.abs(my)) p.dir = mx < 0 ? 'left' : 'right';
    else if (Math.abs(my) > 0.05) p.dir = my < 0 ? 'up' : 'down';
    p.moving = moved;
    if (moved) {
      p.walkPhase += dt * (sprint ? 12.5 : 8.5);
      p.stepT -= dt;
      if (p.stepT <= 0) {
        p.stepT = sprint ? 0.24 : 0.34;
        if (Math.random() < 0.5) spawnParticles(R.particles, p.x + rand(-4, 4), p.y, 1, ['#efe2c0', '#dfe8c8', '#d8c6a0'], 0.5, 60, 0.4);
      }
    }
  } else {
    p.moving = false; p.sprint = false;
  }
  // 비밀 장소 발견 (섬마다 하나씩 — 비밀 구역에 들어서면 그 섬의 히든 NPC 가 모습을 드러냄)
  if (!isSecretFound(S.island) && inRect(p.x, p.y, WORLD.tideRect.x0, WORLD.tideRect.y0, WORLD.tideRect.x1, WORLD.tideRect.y1)) {
    discoverSecret();
  }
  // 스폰 위에서 멈춤 (맵 밖 방지)
  p.x = clamp(p.x, 8, WORLD.w - 8); p.y = clamp(p.y, 10, WORLD.h - 6);
  netMoveSync();
}
function discoverSecret() {
  const isl = S.island || 0;
  if (isSecretFound(isl)) return;
  if (isl === 0) {
    S.counters.secretFound = true;
    if (S.quests.spirit === 'locked') S.quests.spirit = 'available';
  } else {
    S.secretFlags[isl] = true;
    const hn = WORLD.npcDefs.find((n) => n.hidden);
    if (hn && hn.quest && S.quests[hn.quest] === 'locked') S.quests[hn.quest] = 'available';
  }
  banner('비밀 장소 발견!', WORLD.secretBanner, 4.5, 'secret');
  toast(WORLD.secretToast, 'good');
  AudioSys.sfx('secret'); spawnStars(R.player.x, R.player.y - 30, 22);
  checkAchievements(); queueSave();
}
/* 예전 이름 호환 */
function discoverTidepool() { discoverSecret(); }

/* ---------------- 낚싯대 / 자랑하기 ---------------- */
function toggleRodInHand() {
  if (!S.owned.rods.wood && !S.equip.rod) { toast('아직 낚싯대가 없어요. 박씨 할아버지에게 말을 걸어 보세요', 'info'); return; }
  S.rodInHand = !S.rodInHand;
  if (S.rodInHand && R.held >= 0) setHeld(-1, true);
  AudioSys.sfx(S.rodInHand ? 'draw' : 'stow');
  if (S.rodInHand && !S.equip.bait) swapBaitIfEmpty();
  updateHotbar(); queueSave();
}
function setHeld(i, silent) {
  if (i >= 0) {
    const it = S.bag[i];
    if (!it || it.k !== 'fish') { if (!silent) toast('자랑할 물고기가 없어요', 'info'); return; }
    R.held = (R.held === i) ? -1 : i;
  } else R.held = -1;
  if (!silent) AudioSys.sfx(R.held >= 0 ? 'equip' : 'stow');
  if (R.held >= 0) {
    if (R.fish.state !== 'idle') cancelCast(true);
    if (S.tut.done === false && S.tut.step === 3) completeTutorial();
  }
  // v7: 멀티 — 머리 위 자랑 물고기를 같은 섬 친구들에게도 보여 준다
  if (isNetJoined() && isMultiMode()) net.showoff(R.held >= 0 ? S.bag[R.held] : null);
  updateHotbar(); queueSave();
}

/* ---------------- 튜토리얼 ---------------- */
function tutActive() { return S && !S.tut.done; }
function grantStarterKit() {
  if (!S.owned.rods.wood) { S.owned.rods.wood = true; S.equip.rod = S.equip.rod || 'wood'; }
  addBait('basic', 10);
  S.rodInHand = true;
  if (!S.equip.bait) S.equip.bait = 'basic';
  if (S.tut.step === 0) S.tut.step = 1;
  updateHotbar(); updateTutUI(); queueSave();
}
function completeTutorial() {
  S.tut.done = true; S.tut.step = 4;
  if (S.quests.park === 'locked') S.quests.park = 'available';
  banner('튜토리얼 완료!', '이제 산호초 섬에서 자유롭게 낚시해요 — 박씨 할아버지에게 새 부탁이 있어요', 4.2, 'good');
  AudioSys.sfx('tutDone'); updateTutUI(); queueSave();
}
function skipTutorial() {
  if (!S || S.tut.done) return;
  grantStarterKit(); completeTutorial();
  toast('튜토리얼을 건너뛰고 기본 낚싯대·미끼 10개를 받았어요', 'info');
}

/* ============================================================
   낚시 루프
   ============================================================ */
function castRange() { const st = calcStats(); return 96 + st.castSpeed * 50; }

function tryCastTo(tx, ty) {
  if (R.fish.state !== 'idle') return false;
  if (!S.rodInHand) { toast('먼저 낚싯대를 꺼내세요 (R 키 · 낚싯대 칸 클릭)', 'info'); return false; }
  // 미끼 장착 엄격 검사: [B] 미끼 칸에 미끼가 없거나 수량이 0이면 절대 캐스팅 불가 (자동 장착 없음)
  if (!S.equip.bait || countBait(S.equip.bait) <= 0) {
    toast('미끼가 없어요! 상점에서 미끼를 사거나 장착해 주세요.', 'bad');
    AudioSys.sfx('deny');
    return false;
  }
  const p = R.player;
  let dx = tx - p.x, dy = (ty + 12) - p.y; // 찌는 물표면(살짝 위) 기준
  let d = Math.hypot(dx, dy);
  if (d < 1) { const v = dirVec(p.dir); dx = v.x; dy = v.y; d = 1; }
  const range = castRange();
  const k = Math.min(1, range / d);
  const bx = p.x + dx * k, by = (p.y - 12) + dy * k;
  // 방향 갱신
  if (Math.abs(dx) > Math.abs(dy)) p.dir = dx < 0 ? 'left' : 'right'; else p.dir = dy < 0 ? 'up' : 'down';
  if (!waterAt(bx, by)) {
    toast('낚시가 불가능합니다', 'bad'); AudioSys.sfx('deny');
    spawnRipplesSmall(p.x + dx / d * 24, p.y + dy / d * 24);
    return false;
  }
  // 미끼 1개 소모 (캐스팅에 쓴 미끼 종류를 기억 — 마지막 미끼여도 이번 입질 확률은 그 미끼 기준)
  const F = R.fish;
  F.bait = S.equip.bait;
  const consumed = consumeBait(F.bait);
  if (!consumed) return false;
  F.state = 'cast'; F.t = 0; F.style = RODS[S.equip.rod || 'wood'].style;
  F.from.x = p.x + (dx / d) * 16; F.from.y = p.y - 22;
  F.target.x = bx; F.target.y = by; F.zone = zoneAt(bx, by);
  F.catch = null; F.chest = false;
  F.bob.x = F.from.x; F.bob.y = F.from.y; F.bob.arcT = 0;
  AudioSys.sfx('cast');
  if (S.tut.step === 1) { S.tut.step = 2; updateTutUI(); }
  updateHotbar(); queueSave();
  return true;
}
function spawnRipplesSmall(x, y) { R.ripples.push({ x, y, r: 2, rMax: 12, life: 0.35, max: 0.35 }); }
function consumeBait(id) {
  if (!S.baitStock || (S.baitStock[id] | 0) <= 0) return false;
  S.baitStock[id]--;
  // 마지막 미끼를 썼으면: 다른 미끼가 있으면 자동 교체, 없으면 장착 해제([B] 칸 빈 실루엣 → 다음 캐스팅 불가)
  if ((S.baitStock[id] | 0) <= 0) {
    swapBaitIfEmpty();
    if (!S.equip.bait) toast('마지막 미끼를 썼어요! 상점에서 미끼를 사거나 [B] 미끼 칸에서 장착해 주세요.', 'info');
  }
  return true;
}
function autoCastTarget() {
  const p = R.player; const v = dirVec(p.dir);
  const range = castRange() * 0.82;
  // 정면으로 최대 3단계 시도 (물 나오는 지점)
  for (const f of [1, 0.7, 0.45]) {
    const x = p.x + v.x * range * f, y = (p.y - 12) + v.y * range * f;
    if (waterAt(x, y)) return { x, y };
  }
  return { x: p.x + v.x * range, y: (p.y - 12) + v.y * range };
}
function cancelCast(silent) {
  const F = R.fish; if (F.state === 'idle') return;
  F.state = 'idle'; F.t = 0; F.catch = null;
  AudioSys.setTrack(islandTheme());
  if (R.mg) endMinigame(false, true);
  if (!silent) updateHotbar();
}
function rollCatch(zone, baitId) {
  const b = BAITS[baitId] || BAITS.basic; const st = calcStats();
  // v1.2.1: 보물 상자 3% · 신화 0.0001%(4섬 한정) 고정, 전설은 미끼별 상승 (기본 0.002% / 중급 0.01% / 고급 1% / 황금 5%)
  const LEGEND_BY_BAIT = { basic: 0.00002, mid: 0.0001, high: 0.01, golden: 0.05 };
  const LEGEND_P = LEGEND_BY_BAIT[baitId] !== undefined ? LEGEND_BY_BAIT[baitId] : 0.00002;
  const MYTHIC_P = 0.000001;
  const hasMythic = FISH.some((f) => f.g === 'mythic' && (f.is || 0) === (S.island || 0));
  let gk = null;
  if (R.debugGrade) {
    gk = R.debugGrade;
  } else {
    const roll = Math.random();
    if (hasMythic && roll < MYTHIC_P) {
      gk = 'mythic';
    } else if (roll < (hasMythic ? MYTHIC_P : 0) + LEGEND_P) {
      gk = 'legend';
    } else {
      // 나머지 확률을 일반/희귀/레어에 섬·미끼·행운 기준으로 분배
      const isl = S.island || 0;
      const baseW = (b.weights || [75, 20, 5, 0]).slice(0, 3);
      baseW[1] *= 1 + isl * 0.08 + Math.max(0, st.luck || 0) * 0.02;
      baseW[2] *= 1 + isl * 0.14 + Math.max(0, st.luck || 0) * 0.04;
      const total = baseW[0] + baseW[1] + baseW[2];
      let r = Math.random() * total;
      gk = r < baseW[0] ? 'common' : r < baseW[0] + baseW[1] ? 'uncommon' : 'rare';
    }
  }
  const hour = Math.floor((S.time % 1440) / 60); const ti = timeIndex(hour); const wi = Math.max(0, WEATHER_KEYS.indexOf(S.weather));
  let cand = FISH.filter((f) => f.g === gk && (f.is || 0) === (S.island || 0));
  if (!cand.length) cand = FISH.filter((f) => (f.is || 0) === (S.island || 0));
  const ws = cand.map((f) => f.w * f.t[ti] * f.wx[wi] * f.z[zone]);
  let tw = 0; for (const v of ws) tw += v;
  let rr = Math.random() * tw; let pi = 0;
  for (let i = 0; i < cand.length; i++) { if (rr < ws[i]) { pi = i; break; } rr -= ws[i]; }
  const f = cand[pi] || FISH[0]; const fid = FISH.indexOf(f);
  const hi = Math.min(f.max, Math.max(b.maxCm, f.min));
  // 행운(luck) → 더 큰 개체가 걸릴 확률 ↑ (같은 난수라도 luck 이 높으면 cm 이 커짐)
  const u = Math.pow(Math.random(), 1.3 / (1 + Math.max(0, st.luck || 0) * 0.03));
  const cm = Math.max(f.min, Math.round(lerp(f.min, hi, u)));
  const norm = clamp((cm - f.min) / Math.max(1, f.max - f.min), 0, 1);
  const price = Math.max(1, Math.round(lerp(f.p0, f.p1, norm) * rand(0.95, 1.05)));
  const kg = Math.max(0.02, Math.round(Math.pow(cm / 100, 3) * f.kg * rand(0.9, 1.1) * 100) / 100);
  return { sp: fid, cm, kg, price, grade: gk };
}
function kgText(kg) { return kg >= 10 ? kg.toFixed(1) : kg.toFixed(2); }

function startBite() {
  const F = R.fish;
  F.chest = Math.random() < 0.03; // v1.2.0: 보물 상자 3% 고정
  F.catch = F.chest ? null : rollCatch(F.zone, F.bait || S.equip.bait || 'basic');
  const isLegend = !F.chest && F.catch.grade === 'legend';
  const isMythic = !F.chest && F.catch.grade === 'mythic';
  F.biteT = (isMythic ? 3.2 : isLegend ? 2.8 : 2.2); F.biteMax = F.biteT;
  F.state = 'bite'; F.t = 0;
  AudioSys.sfx('bite');
  spawnParticles(R.particles, F.bob.x, F.bob.y, isMythic ? 48 : isLegend ? 36 : 16,
    isMythic ? ['#ff70ff', '#70f3ff', '#ffe047', '#ffffff'] : isLegend ? ['#ffe047', '#fff5b8', '#ff9e3d', '#ffffff'] : ['#ffffff', '#bff3ff', '#8fe0ff'],
    isMythic ? 2.4 : isLegend ? 2.0 : 1.5, isMythic ? 220 : isLegend ? 185 : 150, 1);
  R.ripples.push({ x: F.bob.x, y: F.bob.y, r: 4, rMax: isMythic ? 56 : isLegend ? 46 : 34, life: 0.75, max: 0.75 });
  R.ripples.push({ x: F.bob.x, y: F.bob.y, r: 2, rMax: isMythic ? 42 : isLegend ? 32 : 22, life: 0.55, max: 0.55 });
  if (isLegend || isMythic) R.ripples.push({ x: F.bob.x, y: F.bob.y, r: 6, rMax: isMythic ? 72 : 58, life: 0.9, max: 0.9 });
  R.shake = isMythic ? 0.9 : isLegend ? 0.65 : 0.2;
  if (isMythic) {
    AudioSys.sfx('mythicSting'); AudioSys.setTrack('mythic');
    banner('신화의 입질!!', FISH[F.catch.sp].n + ' — 온 바다의 전설이 깨어났어요!!', 3.2, 'mythic');
  } else if (isLegend) {
    AudioSys.sfx('legendSting'); AudioSys.setTrack('heroic');
    banner('전설의 입질!!', FISH[F.catch.sp].n + ' — 지금 바로 눌러서 낚아 올려요!', 2.6, 'legend');
  }
  if (F.chest) toast('뭔가 묵직한 게 걸렸다…!', 'info');
  updateHotbar();
}
function updateFishing(dt) {
  const F = R.fish;
  if (F.state === 'idle') return;
  F.t += dt;
  if (F.state === 'cast') {
    const dur = 0.42 / (1 + calcStats().castSpeed);
    const k = clamp(F.t / dur, 0, 1);
    F.bob.x = lerp(F.from.x, F.target.x, k);
    F.bob.y = lerp(F.from.y, F.target.y, k) - Math.sin(k * Math.PI) * 34;
    if (k >= 1) {
      F.state = 'wait'; F.t = 0;
      F.bob.x = F.target.x; F.bob.y = F.target.y;
      AudioSys.sfx('plop');
      R.ripples.push({ x: F.bob.x, y: F.bob.y, r: 3, rMax: 20, life: 0.55, max: 0.55 });
      spawnParticles(R.particles, F.bob.x, F.bob.y, 8, ['#ffffff', '#cff4ff'], 0.8, 140, 0.8);
      // 입질 예고 스케줄
      const st = calcStats();
      const base = rand(1.5, 3.4) / (1 + st.castSpeed * 0.5);
      const n = randInt(1, 3);
      F.nibTimes = []; let tt = base;
      for (let i = 0; i < n; i++) { F.nibTimes.push(tt); tt += rand(0.45, 0.9); }
      F.nibIdx = 0; F.wait = tt + rand(0.5, 1.1); F.nibMax = F.wait;
    }
  } else if (F.state === 'wait') {
    F.t += 0; // F.t already advanced; use own timer
    F.wait -= dt;
    if (F.nibIdx < F.nibTimes.length && F.t >= F.nibTimes[F.nibIdx]) {
      F.nibIdx++;
      AudioSys.sfx('nibble');
      R.ripples.push({ x: F.bob.x, y: F.bob.y, r: 2, rMax: 11, life: 0.4, max: 0.4 });
      R.bobDip = 0.28;
    }
    if (F.wait <= 0) { startBite(); }
  } else if (F.state === 'bite') {
    F.biteT -= dt;
    if (F.biteT <= 0) {
      // 놓침 → 미끼는 이미 소모, 물고기 도망
      const wasLegend = F.catch && F.catch.grade === 'legend';
      S.counters.escaped++;
      F.state = 'idle'; F.catch = null;
      AudioSys.setTrack(islandTheme()); AudioSys.sfx('fail');
      toast('아… 입질을 놓쳤어요! 미끼 1개를 삼켰어요', 'bad');
      updateHotbar();
    }
  }
}

/* ---------------- 미니게임 ---------------- */
function gradeIdx(g) { return GRADE_KEYS.indexOf(g); }
function startMinigame() {
  const F = R.fish; if (F.state !== 'bite') return;
  const style = RODS[S.equip.rod || 'wood'].style;
  const g = F.catch ? F.catch.grade : 'common';
  const gi = gradeIdx(g);
  const st = calcStats();
  const mg = { style, grade: g, gi, hearts: 3, maxHearts: 3, t: 0, done: false, stabilize: st.stability || 0 };
  if (style === 'timing' || style === 'pirate') {
    mg.pos = 0; mg.dir = 1; mg.need = style === 'pirate' ? 4 : 3; mg.hits = 0;
    mg.speed = [0.72, 0.9, 1.08, 1.28][gi] * (style === 'pirate' ? 1.12 : 1);
    mg.zoneW = clamp([0.34, 0.26, 0.19, 0.14][gi] + mg.stabilize * 0.035 - (style === 'pirate' ? 0.02 : 0), 0.08, 0.6);
    mg.zoneC = pickZoneCenter(mg.zoneW);
    mg.zoneMove = 0;
  } else if (style === 'rhythm') {
    mg.need = [6, 7, 8, 10][gi]; mg.hits = 0; mg.missed = 0;
    mg.gap = [0.86, 0.78, 0.71, 0.62][gi]; mg.window = [0.20, 0.18, 0.15, 0.12][gi] + mg.stabilize * 0.02;
    mg.notes = []; mg.startDelay = 1.0;
    for (let i = 0; i < mg.need; i++) {
      mg.notes.push({ t: mg.startDelay + i * mg.gap, side: Math.random() < 0.5 ? 'L' : 'R', hit: false, missed: false });
    }
  } else if (style === 'reel') {
    mg.tension = 0.35; mg.progress = 0; mg.zoneC = 0.5; mg.zoneW = [0.34, 0.28, 0.22, 0.17][gi] + mg.stabilize * 0.03;
    mg.zoneV = 0; mg.lungeT = rand(1.2, 2.2); mg.pull = false;
  }
  R.mg = mg;
  F.state = 'mg';
  R.banner.t = 0;
  document.body.classList.add('mg-on');
  AudioSys.sfx('open');
  renderMinigameUI();
}
function pickZoneCenter(w) {
  const lo = w / 2 + 0.03, hi = 1 - w / 2 - 0.03;
  return rand(lo, hi);
}
function mgPress() {
  const mg = R.mg; if (!mg || mg.done) return;
  if (mg.style === 'timing' || mg.style === 'pirate') {
    const ok = Math.abs(mg.pos - mg.zoneC) <= mg.zoneW / 2;
    if (ok) {
      mg.hits++; AudioSys.sfx('mgHit');
      spawnParticles(R.particles, R.fish.bob.x, R.fish.bob.y, 8, ['#ffe27a', '#fff3b0', '#fff'], 1.1, 100, 1);
      if (mg.hits >= mg.need) { mgSuccess(); return; }
      mg.zoneC = pickZoneCenter(mg.zoneW); mg.speed *= 1.08;
    } else {
      mg.hearts--; AudioSys.sfx('mgMiss'); R.shake = 0.25;
      if (mg.hearts <= 0) { mgFail(); return; }
    }
  } else if (mg.style === 'rhythm') {
    // 리듬은 mgRhythmPress(side) 사용
  } else if (mg.style === 'reel') {
    // 좌클릭/당기기: 누르는 동안 pull=true (pointerdown/up 로 제어)
  }
  renderMinigameUI();
}
function mgRhythmPress(side) {
  const mg = R.mg; if (!mg || mg.done || mg.style !== 'rhythm') return;
  // 가장 가까운 노트
  let best = null, bd = 1e9;
  for (const n of mg.notes) {
    if (n.hit || n.missed) continue;
    const d = Math.abs(n.t - mg.t);
    if (d < bd) { bd = d; best = n; }
  }
  if (best && bd <= mg.window && best.side === side) {
    best.hit = true; mg.hits++; AudioSys.sfx('mgHit');
    spawnParticles(R.particles, R.fish.bob.x, R.fish.bob.y, 6, ['#ffe27a', '#fff3b0', '#fff'], 1.0, 100, 1);
    if (mg.hits >= mg.need) { mgSuccess(); return; }
  } else if (best && bd <= mg.window && best.side !== side) {
    mg.hearts--; AudioSys.sfx('mgMiss'); R.shake = 0.2;
    if (mg.hearts <= 0) { mgFail(); return; }
  } else {
    // 헛스윙: 페널티는 없지만 소리만
    AudioSys.sfx('mgNote');
  }
  renderMinigameUI();
}
function mgReelSet(pull) { if (R.mg && R.mg.style === 'reel') R.mg.pull = !!pull; }
function updateMinigame(dt) {
  const mg = R.mg; if (!mg || mg.done) return;
  mg.t += dt;
  if (mg.style === 'timing' || mg.style === 'pirate') {
    mg.pos += mg.dir * mg.speed * dt;
    if (mg.pos >= 1) { mg.pos = 1; mg.dir = -1; }
    if (mg.pos <= 0) { mg.pos = 0; mg.dir = 1; }
  } else if (mg.style === 'rhythm') {
    for (const n of mg.notes) {
      if (n.hit || n.missed) continue;
      if (mg.t > n.t + mg.window) {
        n.missed = true; mg.hearts--; AudioSys.sfx('mgMiss'); R.shake = 0.2;
        if (mg.hearts <= 0) { mgFail(); return; }
      }
    }
    // v1.2.0: 하트가 1개라도 남아 있으면 모든 노트가 끝났을 때 성공 처리 (1개 틀려도 즉사하던 버그 수정)
    if (mg.hits + mg.notes.filter((n) => n.missed).length >= mg.need && mg.notes.every((n) => n.hit || n.missed)) {
      if (mg.hearts > 0) { mgSuccess(); return; }
      else { mgFail(); return; }
    }
  } else if (mg.style === 'reel') {
    mg.lungeT -= dt;
    if (mg.lungeT <= 0) {
      mg.lungeT = rand(1.0, 2.0);
      mg.zoneTarget = rand(mg.zoneW / 2 + 0.05, 1 - mg.zoneW / 2 - 0.05);
      mg.zoneV = rand(-0.8, 0.8) + (mg.zoneTarget - mg.zoneC) * 1.6;
      AudioSys.sfx('nibble');
    }
    if (mg.zoneV) {
      mg.zoneC += mg.zoneV * dt; mg.zoneV *= 0.94;
      mg.zoneC = clamp(mg.zoneC, mg.zoneW / 2 + 0.02, 1 - mg.zoneW / 2 - 0.02);
    }
    const pull = (mg.pull || R.mouse.left || R.keys[SET.keys.interact] || R.keys[SET.keys.cast] || R.touch.pull) && !R.mouse.right;
    const inZone = Math.abs(mg.tension - mg.zoneC) <= mg.zoneW / 2;
    if (pull) {
      mg.tension += 0.52 * dt;
      mg.progress += (inZone ? 0.34 : 0.08) * dt;
    } else {
      mg.tension -= 0.42 * dt;
      mg.progress -= 0.045 * dt;
    }
    mg.tension = clamp(mg.tension, 0, 1); mg.progress = clamp(mg.progress, 0, 1);
    if (mg.tension >= 0.985) {
      mg.hearts--; AudioSys.sfx('mgMiss'); R.shake = 0.3;
      mg.tension = 0.4; mg.progress = Math.max(0, mg.progress - 0.12);
      if (mg.hearts <= 0) { mgFail(); return; }
    }
    if (mg.progress >= 1) { mgSuccess(); return; }
  }
  renderMinigameFrame();
}
function mgSuccess() {
  const mg = R.mg; if (!mg) return;
  mg.done = true;
  endMinigame(true);
}
function mgFail() {
  const mg = R.mg; if (!mg) return;
  mg.done = true;
  endMinigame(false);
}
function endMinigame(success, silent) {
  const F = R.fish;
  R.mg = null;
  hideMinigameUI();
  document.body.classList.remove('mg-on');
  AudioSys.setTrack(islandTheme());
  if (silent) { F.state = 'idle'; F.catch = null; return; }
  if (success) {
    const chest = F.chest; const c = F.catch;
    F.state = 'idle'; F.catch = null;
    onCatchLanded(c, chest);
  } else {
    S.counters.escaped++;
    F.state = 'idle'; F.catch = null;
    AudioSys.sfx('mgFail');
    toast('실패… 물고기가 낚싯줄을 끊고 달아났어요 (미끼 1개 소모)', 'bad');
    updateHotbar();
  }
}

/* ---------------- 팔딱 물고기 / 갈매기 ---------------- */
function pickLandingPoint() {
  const p = R.player; const st = calcStats();
  // 플레이어 주변에서 걸을 수 있는 가장 가까운 지점 찾기
  for (let r = 12; r <= 46; r += 6) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * TAU + r * 0.3;
      const x = p.x + Math.cos(ang) * r, y = p.y + Math.sin(ang) * r * 0.75;
      if (walkAt(x, y) && walkAt(x - 6, y) && walkAt(x + 6, y) && !waterAt(x, y)) return { x, y };
    }
  }
  return { x: p.x, y: p.y + 12 };
}
function onCatchLanded(c, chest) {
  const st = calcStats();
  const lp = pickLandingPoint();
  const fl = {
    id: R.flopSeq++, x: lp.x, y: lp.y, tMax: 10 + (st.gullGrace || 0), t: 10 + (st.gullGrace || 0),
    seed: Math.random() * 10, chest: !!chest,
    speciesId: c ? c.sp : -1, cm: c ? c.cm : 0, kg: c ? c.kg : 0, price: c ? c.price : 0, grade: c ? c.grade : 'common',
  };
  R.flopping.push(fl);
  if (!chest) {
    const isLegend = c.grade === 'legend';
    AudioSys.sfx(isLegend ? 'splashBig' : 'caught');
    if (!isLegend) toast('물고기를 낚았다! 10초 안에 다가가 F 로 줍자!', 'good');
  } else {
    AudioSys.sfx('splashBig');
    toast('보물 상자다!! 10초 안에 주워!', 'good');
  }
  spawnParticles(R.particles, lp.x, lp.y, 12, ['#ffffff', '#bff3ff'], 1.2, 160, 1);
  updateHotbar();
}
function updateFlopping(dt) {
  for (let i = R.flopping.length - 1; i >= 0; i--) {
    const fl = R.flopping[i];
    fl.t -= dt;
    if (fl.t <= 0) {
      R.flopping.splice(i, 1);
      S.counters.stolen++;
      AudioSys.sfx('gull');
      if (fl.chest) toast('갈매기가 보물 상자를 채 가 버렸어요…!', 'bad');
      else toast('갈매기가 낚은 물고기를 채 가 버렸어요…! (도감 미등록)', 'bad');
      continue;
    }
  }
}
function nearestFlopInRange() {
  const st = calcStats(); const pr = st.pickupRange || 40;
  let best = null, bd = pr * pr;
  for (const fl of R.flopping) {
    const dx = fl.x - R.player.x, dy = fl.y - R.player.y;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = fl; }
  }
  return best;
}
function pickFlopped(fl) {
  if (!fl) return;
  const i = R.flopping.indexOf(fl); if (i < 0) return;
  if (fl.chest) {
    // 가방 여유 필요 없음: 즉시 개봉
    R.flopping.splice(i, 1);
    openChestAt(fl);
    return;
  }
  const slot = addFish({ sp: fl.speciesId, cm: fl.cm, kg: fl.kg, price: fl.price, grade: fl.grade });
  if (slot < 0) { toast('가방이 가득 찼어요! 상점에서 가방을 넓히거나 물고기를 팔아 주세요', 'bad'); AudioSys.sfx('deny'); return; }
  R.flopping.splice(i, 1);
  const f = FISH[fl.speciesId]; const g = GRADES[fl.grade];
  // 도감 등록
  const prev = S.dex[fl.speciesId];
  const isNew = !prev;
  S.dex[fl.speciesId] = {
    count: (prev ? prev.count : 0) + 1,
    bestCm: Math.max(prev ? prev.bestCm : 0, fl.cm),
    bestKg: Math.max(prev ? prev.bestKg : 0, fl.kg),
    bestPrice: Math.max(prev ? prev.bestPrice : 0, fl.price),
  };
  S.counters.caught++;
  if (typeof onAutoTourCatch === "function" && typeof f !== "undefined") onAutoTourCatch(f, fl.cm || 0);
  S.counters.byGrade[fl.grade] = (S.counters.byGrade[fl.grade] || 0) + 1;
  questEvent('catch_any');
  if (fl.grade !== 'common') questEvent('catch_uncommon');
  if (isNew) questEvent('dex_new');
  questEvent('zone', { zone: zoneAt(fl.x, fl.y) });
  AudioSys.sfx(fl.grade === 'legend' ? 'legendCaught' : 'pickup');
  spawnStars(fl.x, fl.y - 10, fl.grade === 'legend' ? 26 : 8);
  toast((isNew ? '도감 등록! ' : '획득! ') + f.n + ' · ' + fl.cm + 'cm / ' + kgText(fl.kg) + 'kg (+' + fl.price + 'G) [' + g.name + ']', fl.grade === 'legend' ? 'legend' : 'good');
  if (fl.grade === 'legend') {
    banner('전설 포획!! ' + f.n, f.n + ' · ' + fl.cm + 'cm / ' + kgText(fl.kg) + 'kg — 도감에 영원히 남을 기록!', 5.0, 'legend');
    R.shake = 0.6;
  }
  // v7: 멀티 — 전설 포획은 4개 섬 전체 알림 + 대회 기록 자동 제출
  if (isMultiMode() && isNetJoined()) {
    if (fl.grade === 'legend') net.legendAnnounce({ sp: fl.speciesId, cm: fl.cm, kg: fl.kg });
    netSubmitTournamentCatch({ sp: fl.speciesId, cm: fl.cm, kg: fl.kg }, fl.grade === 'legend');
  }
  if (S.tut.step === 2) { S.tut.step = 3; updateTutUI(); }
  checkAchievements();
  updateHotbar(); queueSave();
}
function openChestAt(fl) {
  S.counters.chests++;
  const r = Math.random();
  AudioSys.sfx('chest'); spawnStars(fl.x, fl.y - 14, 20);
  if (r < 0.50) {
    const amt = randInt(80, 320);
    S.coins += amt; S.counters.earned += amt;
    toast('보물 상자 (50%): 금화 +' + amt + 'G!', 'good');
  } else if (r < 0.78) {
    const n = randInt(1, 3);
    addTrash(n);
    toast('보물 상자 (28%): 쓰레기 ×' + n + '… 재활용 기계에 넣어 토큰으로 바꾸자', 'info');
  } else if (r < 0.91) {
    if (Math.random() < 0.65) { addBait('high', 2); toast('보물 상자 (13%): 고급 미끼 ×2!', 'good'); }
    else { addBait('golden', 1); toast('보물 상자 (13%): 희귀 황금 미끼 ×1!!', 'legend'); }
  } else if (r < 0.9499) {
    const amt = randInt(400, 900);
    S.coins += amt; S.counters.earned += amt;
    toast('보물 상자 (4%): 대량 금화 +' + amt + 'G!!', 'good');
  } else if (r < 0.9999) {
    // 5%: 플레이어 성별에 맞는 보물상자 전용 히든 코디 세트 풀!
    const g = (S.look && S.look.gender === 'f') ? 'f' : 'm';
    const pool = (typeof chV7SetList === 'function')
      ? chV7SetList(g).filter((s) => s.source === 'chest' && !chV7IsOwned(g, s.id))
      : [];
    if (pool.length && typeof chV7Unlock === 'function') {
      const sObj = pool[Math.floor(Math.random() * pool.length)];
      chV7Unlock(g, sObj.id);
      banner('보물 상자 대박! (5%)', '히든 코디 세트 [' + sObj.name + '] 획득!! 내 옷장에서 입어 보세요', 4.5, 'legend');
      AudioSys.sfx('legendCaught');
      toast('히든 의상 [' + sObj.name + '] 해금!!', 'legend');
    } else {
      S.coins += 1200; S.counters.earned += 1200;
      addBait('golden', 2);
      toast('보물 상자 대박! 중복 보상: +1,200G & 황금 미끼 ×2', 'legend');
    }
  } else {
    if (!S.owned.rods.pirate) { S.owned.rods.pirate = true; S.equip.rod = 'pirate'; }
    S.counters.pirateTitle = true;
    banner('0.01%의 주인공!', '보물 상자 한정 — 황금 해적 낚싯대 획득!! (칭호: 해적왕)', 5.0, 'legend');
    AudioSys.sfx('legendCaught');
    toast('황금 해적 낚싯대 획득!! 장착돼 있어요', 'legend');
  }
  checkAchievements(); updateHotbar(); queueSave();
  if (R.modal && R.modal.type === 'bag') renderBagModal();
}

/* ============================================================
   상호작용 (F 통합)
   ============================================================ */
function npcVisible(n) { return !n.hidden || (typeof hiddenVisible === 'function' ? hiddenVisible(n) : isSecretFound(S.island || 0)); }
function findNearestNPC() {
  let best = null, bd = 1e9;
  for (const n of R.npcs) {
    if (!npcVisible(n)) continue;
    const dx = R.player.x - n.x, dy = (R.player.y - 10) - n.y;
    const d = Math.hypot(dx, dy);
    const range = 30 + n.r;
    if (d < range && d < bd) { bd = d; best = n; }
  }
  return best;
}
function findNearestObject() {
  let best = null, bd = 1e9;
  for (const o of WORLD.objects) {
    const dx = R.player.x - o.x, dy = R.player.y - o.y;
    const d = Math.hypot(dx, dy);
    if (d < o.r && d < bd) { bd = d; best = o; }
  }
  return best;
}
function interactAction() {
  if (!R.started) return;
  if (R.dialogue) { dlgAdvance(); return; }
  if (R.modal || R.curtain) return;
  const F = R.fish;
  if (R.mg) return;
  if (F.state === 'bite') { startMinigame(); return; }
  if (F.state === 'cast' || F.state === 'wait' || F.state === 'mg') return;
  const fl = nearestFlopInRange();
  if (fl) { pickFlopped(fl); return; }
  const btr = nearestBeachTrash();
  if (btr) { pickBeachTrash(btr); return; }
  const npc = findNearestNPC();
  if (npc) { talkToNPC(npc); return; }
  const obj = findNearestObject();
  if (obj) { activateObject(obj); return; }
  // 물을 향해 캐스팅
  const t = autoCastTarget();
  if (waterAt(t.x, t.y)) tryCastTo(t.x, t.y);
  else { toast('물가로 다가가 낚싯대를 던져 보세요', 'info'); }
}
function activateObject(o) {
  if (o.id === 'shop') { const mina = R.npcs.find((n) => n.id === 'mina'); if (mina) talkToNPC(mina); }
  else if (o.id === 'wardrobe') enterWardrobe('owned');
  else if (o.id === 'recycle') openModal('recycle');
  else if (o.id === 'ferry') { const c = R.npcs.find((n) => n.id === 'captain'); if (c) talkToNPC(c); }
}
function updatePrompt() {
  let tgt = null, key = '';
  const fl = nearestFlopInRange();
  if (fl) { tgt = fl; key = 'F 줍기' + (fl.chest ? ' (보물!)' : ''); }
  else if (!R.mg && R.fish.state === 'idle') {
    const btr = nearestBeachTrash();
    const npc = findNearestNPC();
    if (btr) { tgt = btr; key = 'F 줍기 (쓰레기)'; }
    else if (npc) { tgt = npc; key = 'F 대화'; }
    else { const o = findNearestObject(); if (o) { tgt = o; key = 'F ' + (o.id === 'wardrobe' ? '옷장' : o.id === 'recycle' ? '재활용' : o.id === 'ferry' ? '나룻배' : '상점'); } }
  }
  R.promptTarget = tgt; R.promptKey = key;
}

/* ============================================================
   저장 예약
   ============================================================ */
let _saveDebounce = null;
function queueSave() {
  if (R.autoSaveT) clearTimeout(R.autoSaveT);
  R.autoSaveT = setTimeout(() => { if (S && R.started) writeSave(true); R.autoSaveT = null; }, 1500);
}
