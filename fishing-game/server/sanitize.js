'use strict';
/* ============================================================
   sanitize.js — 멀티 서버 세이브 스키마 · 검증 · 거래 에스크로 로직
   클라이언트(v3 40_game.js 의 S)에서 올라온 값을 신뢰하지 않고
   범위 · id · 어종 테이블 기준으로 정규화한다.

   서버 세이브(save) 스키마:
     v, look{gender,hair,outfit,hat,bracelet,necklace}, gold, island,
     unlockedIslands[4], rod, bait, baitStock{basic,mid,high,golden},
     bagCap, items[], dex{sp:{count,bestCm,bestKg,bestPrice}},
     quests{}, achievements{}, unlockedAcc[], stats{}, owned{rods,bags,clothes}
   ============================================================ */
const crypto = require('crypto');
const D = require('./fish-data');

const LIMITS = {
  gold: 9_999_999,
  bait: 999,
  items: 37,
  cm: 3000,
  kg: 3000,
  price: 50_000,
  trash: 999,
  gear: 99,
};
const DIRS = ['down', 'right', 'up', 'left'];
const QUEST_STATES = ['locked', 'available', 'active', 'done'];
const UID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const GEAR_ID_RE = /^[A-Za-z0-9_:.-]{1,32}$/;
const ACC_BY_ID = new Map(D.ACCS.map((a) => [a.id, a]));
const ROD_SET = new Set(D.ROD_IDS);
const BAIT_SET = new Set(D.BAIT_IDS);
const OUTFIT_SET = new Set(D.OUTFIT_IDS);
const HAT_SET = new Set(D.HAT_IDS);

/* ---------------- 기본값 도우미 ---------------- */
function toNum(v, fb) { const n = typeof v === 'number' ? v : parseFloat(v); return Number.isFinite(n) ? n : fb; }
function toInt(v, fb) { const n = Math.floor(toNum(v, NaN)); return Number.isFinite(n) ? n : fb; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function round2(v) { return Math.round(v * 100) / 100; }
function newUid() { return 'i' + crypto.randomBytes(6).toString('hex'); }
function uidOf(v) { return (typeof v === 'string' && UID_RE.test(v)) ? v : newUid(); }

/** 닉네임 검증: NFC · 1~10글자 · 제어문자/HTML 괄호 금지 */
function normNick(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.normalize('NFC').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').trim().replace(/\s+/g, ' ');
  if (s.length < 1 || s.length > 10) return null;
  if (/[<>{}[\]\\|`^"']/.test(s)) return null;
  return s;
}

/* ---------------- look ---------------- */
const DEFAULT_LOOK = { gender: 'm', hair: 0, outfit: 'base', hat: null, bracelet: null, necklace: null };

function sanitizeLook(raw, prev, unlockedAcc) {
  const base = Object.assign({}, DEFAULT_LOOK, prev || {});
  const out = Object.assign({}, base);
  const r = (raw && typeof raw === 'object') ? raw : {};
  if (r.gender === 'm' || r.gender === 'f') out.gender = r.gender;
  if (r.hair !== undefined) out.hair = clamp(toInt(r.hair, base.hair), 0, 2);
  if (r.outfit !== undefined) out.outfit = OUTFIT_SET.has(r.outfit) ? r.outfit : base.outfit;
  if (r.hat === null) out.hat = null;
  else if (r.hat !== undefined) out.hat = HAT_SET.has(r.hat) ? r.hat : base.hat;
  const accs = new Set(unlockedAcc || []);
  for (const slot of ['bracelet', 'necklace']) {
    if (r[slot] === undefined) continue;
    if (r[slot] === null) { out[slot] = null; continue; }
    const a = ACC_BY_ID.get(r[slot]);
    // 보유(unlockedAcc)한 악세사리만 공개 외형에 반영 (못 얻은 악세사리 장착 방지)
    out[slot] = (a && a.slot === slot && accs.has(a.id)) ? a.id : (base && base[slot] && accs.has(base[slot]) ? base[slot] : null);
  }
  // unlockedAcc 가 줄어든 경우에도 보유하지 않은 악세사리는 공개 외형에서 제거
  for (const slot of ['bracelet', 'necklace']) {
    if (!out[slot]) continue;
    const a = ACC_BY_ID.get(out[slot]);
    if (!(a && a.slot === slot && accs.has(a.id))) out[slot] = null;
  }
  return out;
}

/* ---------------- 아이템 ---------------- */
function sanitizeItem(it, seen) {
  if (!it || typeof it !== 'object') return null;
  if (it.k === 'fish') {
    const sp = toInt(it.sp !== undefined ? it.sp : it.id, -1);
    const f = D.FISH_BY_ID.get(sp);
    if (!f) return null;
    const cm = clamp(toNum(it.cm, f.min), 1, LIMITS.cm);
    const kg = clamp(toNum(it.kg, 0.05), 0.01, LIMITS.kg);
    const price = clamp(toInt(it.price, f.p0), 1, LIMITS.price);
    let uid = uidOf(it.uid);
    if (seen) { while (seen.has(uid)) uid = newUid(); seen.add(uid); }
    // 등급은 클라이언트 주장이 아니라 서버 어종 테이블 기준으로 확정
    return { uid, k: 'fish', sp, cm: round2(cm), kg: round2(kg), price, grade: f.g };
  }
  if (it.k === 'trash') {
    let uid = uidOf(it.uid);
    if (seen) { while (seen.has(uid)) uid = newUid(); seen.add(uid); }
    return { uid, k: 'trash', qty: clamp(toInt(it.qty, 1), 1, LIMITS.trash) };
  }
  if (it.k === 'gear') {
    if (typeof it.id !== 'string' || !GEAR_ID_RE.test(it.id)) return null;
    let uid = uidOf(it.uid);
    if (seen) { while (seen.has(uid)) uid = newUid(); seen.add(uid); }
    return { uid, k: 'gear', id: it.id, qty: clamp(toInt(it.qty, 1), 1, LIMITS.gear) };
  }
  if (it.k === 'bait' && BAIT_SET.has(it.id)) {   // 구버전 '가방 속 미끼' 호환
    let uid = uidOf(it.uid);
    if (seen) { while (seen.has(uid)) uid = newUid(); seen.add(uid); }
    return { uid, k: 'bait', id: it.id, qty: clamp(toInt(it.qty, 1), 1, LIMITS.bait) };
  }
  return null;
}

/** 거래·표시용 아이템 요약 (어종 이름 포함) */
function enrichItem(it) {
  if (!it) return null;
  const o = Object.assign({}, it);
  if (it.k === 'fish') { const f = D.FISH_BY_ID.get(it.sp); o.name = f ? f.n : '물고기'; }
  else if (it.k === 'trash') o.name = '바다 쓰레기';
  else if (it.k === 'bait') o.name = ({ basic: '기본 미끼', mid: '중급 미끼', high: '고급 미끼', golden: '황금 미끼' })[it.id] || it.id;
  else if (it.k === 'gear') o.name = it.id;
  return o;
}

/* ---------------- 세이브 기본값 / 정규화 ---------------- */
function defaultStats() {
  return {
    caught: 0, byGrade: { common: 0, uncommon: 0, rare: 0, legend: 0, mythic: 0 },
    sold: 0, earned: 0, trash: 0, tokens: 0, chests: 0, dailyDone: 0, npcDone: 0,
    stolen: 0, escaped: 0, secretFound: false, playTime: 0, bestCatch: null,
  };
}
function defaultOwned() {
  const rods = {}; for (const id of D.ROD_IDS) rods[id] = false;
  return { rods, bags: { 5: true }, clothes: {} };
}
function defaultQuests() { return Object.assign({}, D.DEFAULT_QUESTS); }

function sanitizeBaitStock(raw, prev) {
  const base = Object.assign({ basic: 0, mid: 0, high: 0, golden: 0 }, prev || {});
  const out = {};
  const r = (raw && typeof raw === 'object') ? raw : {};
  for (const id of D.BAIT_IDS) out[id] = clamp(toInt(r[id] !== undefined ? r[id] : base[id], 0), 0, LIMITS.bait);
  return out;
}

function sanitizeAccList(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const id of raw) if (typeof id === 'string' && ACC_BY_ID.has(id) && !out.includes(id)) out.push(id);
  return out.slice(0, D.ACCS.length);
}

const UNLOCKED_SET_RE = /^[mf]:[a-z0-9_]{1,32}$/;
function sanitizeUnlockedSets(raw, prev) {
  const out = {};
  if (prev && typeof prev === 'object') {
    for (const [k, v] of Object.entries(prev)) {
      if (v && UNLOCKED_SET_RE.test(k)) out[k] = true;
    }
  }
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      if (!UNLOCKED_SET_RE.test(k)) continue;
      if (v) out[k] = true;
    }
  }
  return out;
}

function sanitizeDex(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const id = toInt(k, -1);
    const f = D.FISH_BY_ID.get(id);
    if (!f || !v || typeof v !== 'object') continue;
    out[id] = {
      count: clamp(toInt(v.count, 1), 1, 99_999),
      bestCm: round2(clamp(toNum(v.bestCm, 0), 0, LIMITS.cm)),
      bestKg: round2(clamp(toNum(v.bestKg, 0), 0, LIMITS.kg)),
      bestPrice: clamp(toInt(v.bestPrice, 0), 0, LIMITS.price),
    };
  }
  return out;
}

function sanitizeQuests(raw, prev) {
  const base = Object.assign(defaultQuests(), prev || {});
  const r = (raw && typeof raw === 'object') ? raw : {};
  const out = {};
  for (const id of D.QUEST_IDS) { const v = r[id] !== undefined ? r[id] : base[id]; out[id] = QUEST_STATES.includes(v) ? v : base[id]; }
  return out;
}

function sanitizeAchievements(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of D.ACH_IDS) if (raw[id]) out[id] = true;
  return out;
}

function sanitizeStats(raw, prev) {
  const base = structuredClone(prev || defaultStats());
  const r = (raw && typeof raw === 'object') ? raw : {};
  for (const k of ['caught', 'sold', 'earned', 'trash', 'tokens', 'chests', 'dailyDone', 'npcDone', 'stolen', 'escaped', 'playTime']) {
    if (r[k] !== undefined) base[k] = clamp(toInt(r[k], base[k]), 0, 1e9);
  }
  if (r.byGrade && typeof r.byGrade === 'object') {
    for (const g of D.GRADE_KEYS) if (r.byGrade[g] !== undefined) base.byGrade[g] = clamp(toInt(r.byGrade[g], 0), 0, 1e9);
  }
  if (r.secretFound !== undefined) base.secretFound = !!r.secretFound;
  if (r.bestCatch === null) base.bestCatch = null;
  else if (r.bestCatch && typeof r.bestCatch === 'object') {
    const sp = toInt(r.bestCatch.sp, -1);
    if (D.FISH_BY_ID.has(sp)) base.bestCatch = { sp, cm: round2(clamp(toNum(r.bestCatch.cm, 0), 0, LIMITS.cm)), kg: round2(clamp(toNum(r.bestCatch.kg, 0), 0, LIMITS.kg)) };
  }
  return base;
}

function sanitizeOwned(raw, prev) {
  const base = prev ? structuredClone(prev) : defaultOwned();
  if (!raw || typeof raw !== 'object') return base;
  if (raw.rods && typeof raw.rods === 'object') { for (const id of D.ROD_IDS) if (raw.rods[id] !== undefined) base.rods[id] = !!raw.rods[id]; }
  if (raw.bags && typeof raw.bags === 'object') {
    for (const tier of D.BAG_TIERS) if (raw.bags[tier] !== undefined) base.bags[tier] = !!raw.bags[tier];
    base.bags[5] = true;
  }
  if (raw.clothes && typeof raw.clothes === 'object') {
    base.clothes = {};
    for (const [k, v] of Object.entries(raw.clothes)) if (GEAR_ID_RE.test(k) && v) base.clothes[k] = true;
  }
  return base;
}

/** 백지 서버 세이브 (멀티 첫 입장 — 솔로 세이브와 절대 섞지 않음) */
function makeNewSave(look) {
  const accs = [];
  const now = Date.now();
  return {
    v: 1,
    look: sanitizeLook(look || {}, DEFAULT_LOOK, accs),
    gold: 40,
    island: 0,
    unlockedIslands: [true, false, false, false],
    rod: null,
    bait: null,
    baitStock: { basic: 0, mid: 0, high: 0, golden: 0 },
    bagCap: 5,
    items: [null, null, null, null, null],
    dex: {},
    quests: defaultQuests(),
    achievements: {},
    unlockedAcc: accs,
    unlockedSets: {},
    stats: defaultStats(),
    owned: defaultOwned(),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 클라이언트가 보낸 세이브(부분 허용)를 prev 기준으로 정규화해 새 객체로 반환.
 * prev 를 직접 수정하지 않는다.
 */
function sanitizeSave(raw, prev) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const out = structuredClone(prev);

  if (r.unlockedAcc !== undefined) out.unlockedAcc = sanitizeAccList(r.unlockedAcc);
  if (r.unlockedSets !== undefined || prev.unlockedSets !== undefined) {
    out.unlockedSets = sanitizeUnlockedSets(r.unlockedSets, prev.unlockedSets);
  }
  out.look = sanitizeLook(r.look !== undefined ? r.look : prev.look, prev.look, out.unlockedAcc);

  if (r.gold !== undefined) out.gold = clamp(toInt(r.gold, prev.gold), 0, LIMITS.gold);
  if (r.unlockedIslands !== undefined) {
    const ui = Array.isArray(r.unlockedIslands) ? r.unlockedIslands : [];
    out.unlockedIslands = [true, !!ui[1], !!ui[2], !!ui[3]];
  }
  if (r.island !== undefined) {
    const isl = clamp(toInt(r.island, prev.island), 0, 3);
    out.island = out.unlockedIslands[isl] ? isl : prev.island;
  }
  if (r.rod !== undefined) out.rod = (r.rod === null || r.rod === '') ? null : (ROD_SET.has(r.rod) ? r.rod : prev.rod);
  if (r.bait !== undefined) out.bait = (r.bait === null || r.bait === '') ? null : (BAIT_SET.has(r.bait) ? r.bait : prev.bait);
  if (r.baitStock !== undefined) out.baitStock = sanitizeBaitStock(r.baitStock, prev.baitStock);
  if (r.bagCap !== undefined) { const c = toInt(r.bagCap, -1); out.bagCap = D.BAG_TIERS.includes(c) ? c : prev.bagCap; }
  if (out.bait && (!out.baitStock[out.bait] || out.baitStock[out.bait] <= 0)) out.bait = D.BAIT_IDS.find((id) => out.baitStock[id] > 0) || null;

  // items (구 이름 bag 도 허용)
  const itemsSrc = r.items !== undefined ? r.items : (r.bag !== undefined ? r.bag : null);
  if (itemsSrc !== null) {
    const arr = Array.isArray(itemsSrc) ? itemsSrc.slice(0, 256) : [];
    const items = new Array(out.bagCap).fill(null);
    const seen = new Set();
    let overflow = 0;
    for (let i = 0; i < arr.length; i++) {
      const it = sanitizeItem(arr[i], seen);
      if (!it) continue;
      let slot = (i < out.bagCap && !items[i]) ? i : items.indexOf(null);
      if (slot < 0) { overflow++; continue; }
      items[slot] = it;
    }
    out.items = items;
    void overflow;   // 가방 칸 초과분은 버림 (칸 확장은 상점에서만)
  } else if (!Array.isArray(out.items) || out.items.length !== out.bagCap) {
    const items = new Array(out.bagCap).fill(null);
    for (let i = 0; i < Math.min(out.items ? out.items.length : 0, out.bagCap); i++) items[i] = out.items[i];
    out.items = items;
  }

  if (r.dex !== undefined) out.dex = sanitizeDex(r.dex);
  if (r.quests !== undefined) out.quests = sanitizeQuests(r.quests, prev.quests);
  if (r.achievements !== undefined || r.ach !== undefined) out.achievements = sanitizeAchievements(r.achievements !== undefined ? r.achievements : r.ach);
  if (r.stats !== undefined || r.counters !== undefined) out.stats = sanitizeStats(r.stats !== undefined ? r.stats : r.counters, prev.stats);
  if (r.owned !== undefined) out.owned = sanitizeOwned(r.owned, prev.owned);
  // v1.2.6: owned.bags 에 더 큰 가방 보유 기록이 있으면 bagCap 자동 복구 (구버전 불일치로 5칸 축소된 계정 방지)
  if (out.owned && out.owned.bags) {
    let maxBag = out.bagCap || 5;
    for (const tier of D.BAG_TIERS) if (out.owned.bags[tier] && tier > maxBag) maxBag = tier;
    if (maxBag > out.bagCap) {
      out.bagCap = maxBag;
      if (!Array.isArray(out.items)) out.items = new Array(out.bagCap).fill(null);
      while (out.items.length < out.bagCap) out.items.push(null);
    }
  }
  // v1.2.5: 히든 퀘스트·업적 완료 기록이 있는 계정은 성별 귀속 보상 의상 자동 재지급
  regrantRewardSets(out);
  out.updatedAt = Date.now();
  return out;
}

const HIDDEN_REWARD_QUESTS = ['spirit', 'lagoon', 'fogbell', 'deep'];
const ACH_REWARD_SETS = { chest5: 'pirate', dex100: 'idol' };
function regrantRewardSets(save) {
  if (!save) return false;
  if (!save.unlockedSets || typeof save.unlockedSets !== 'object') save.unlockedSets = {};
  const g = (save.look && save.look.gender === 'f') ? 'f' : 'm';
  let added = false;
  const grant = (id) => {
    const key = g + ':' + id;
    if (!save.unlockedSets[key]) { save.unlockedSets[key] = true; added = true; }
  };
  if (save.quests && HIDDEN_REWARD_QUESTS.some((q) => save.quests[q] === 'done')) {
    grant(g === 'f' ? 'shrine' : 'guardian');
  }
  if (save.achievements) {
    for (const [achId, setId] of Object.entries(ACH_REWARD_SETS)) {
      if (save.achievements[achId]) grant(setId);
    }
  }
  return added;
}

/* ---------------- 보유 현황 스냅샷 (거래 후 클라이언트 동기화용) ---------------- */
function snapshotHoldings(save) {
  return {
    gold: save.gold,
    bagCap: save.bagCap,
    items: save.items.map((it) => (it ? enrichItem(it) : null)),
    baitStock: Object.assign({}, save.baitStock),
    rod: save.rod,
    ownedRods: Object.assign({}, save.owned.rods),
  };
}

function emptyEscrow() { return { coins: 0, items: [], bait: [], rods: [] }; }
function escrowIsEmpty(e) { return !e || (!e.coins && !e.items.length && !e.bait.length && !e.rods.length); }
function escrowValue(e) {
  let v = e.coins || 0;
  for (const it of e.items) v += it.k === 'fish' ? (it.price || 0) : 0;
  return v;
}
function enrichEscrow(e) {
  return {
    coins: e.coins,
    items: e.items.map(enrichItem),
    bait: e.bait.map((b) => Object.assign({}, b)),
    rods: e.rods.slice(),
  };
}
function firstFreeSlot(save) { for (let i = 0; i < save.items.length; i++) if (!save.items[i]) return i; return -1; }
function freeSlots(save) { let n = 0; for (const it of save.items) if (!it) n++; return n; }

/**
 * 에스크로에 잠긴 물건들을 세이브의 보유 현황으로 되돌린다 (취소 · 연결 끊김 · 거래창 수정 시).
 * 100% 복귀 보장: 코인 · 칸별 아이템(원래 칸 우선) · 미끼 · 낚싯대 보유.
 */
function releaseEscrow(save, esc) {
  if (!esc) return;
  save.gold = clamp(save.gold + (esc.coins | 0), 0, LIMITS.gold);
  for (const it of esc.items) {
    const slot0 = it.originSlot;
    const clean = Object.assign({}, it); delete clean.originSlot;
    let slot = (Number.isInteger(slot0) && slot0 >= 0 && slot0 < save.items.length && !save.items[slot0]) ? slot0 : firstFreeSlot(save);
    if (slot < 0) save.items.push(clean);        // 정상 흐름에선 없음 (칸 수가 줄지 않으므로) — 안전망
    else save.items[slot] = clean;
  }
  for (const b of esc.bait) save.baitStock[b.id] = clamp((save.baitStock[b.id] | 0) + b.qty, 0, LIMITS.bait);
  for (const r of esc.rods) save.owned.rods[r] = true;
}

/**
 * 새 거래 제안(offer)을 검증하고 세이브에서 에스크로로 빼낸다.
 * 호출 전에 기존 에스크로는 이미 releaseEscrow 로 돌려놓아야 한다.
 * @returns {{ok:true, escrow:object}|{ok:false, error:string}}
 */
function buildEscrow(save, offer) {
  if (!offer || typeof offer !== 'object') return { ok: false, error: '거래 항목 형식이 올바르지 않아요' };
  const esc = emptyEscrow();

  // 1) 코인
  const coins = toInt(offer.coins, 0);
  if (coins < 0 || coins > save.gold) return { ok: false, error: `코인이 부족해요 (보유 ${save.gold}G)` };
  esc.coins = coins; save.gold -= coins;

  // 2) 가방 아이템 (uid 참조)
  const uids = Array.isArray(offer.items) ? offer.items.slice(0, LIMITS.items) : [];
  const used = new Set();
  for (const rawUid of uids) {
    if (typeof rawUid !== 'string' || used.has(rawUid)) continue;
    used.add(rawUid);
    const slot = save.items.findIndex((it) => it && it.uid === rawUid);
    if (slot < 0) { save.gold += esc.coins; return { ok: false, error: '가방에 없는 아이템은 올릴 수 없어요' }; }
    const copy = Object.assign({}, save.items[slot], { originSlot: slot });
    save.items[slot] = null;
    esc.items.push(copy);
  }

  // 3) 미끼 (baitStock 에서 이동)
  const baits = Array.isArray(offer.bait) ? offer.bait.slice(0, 8) : [];
  const baitSum = {};
  for (const b of baits) {
    if (!b || !BAIT_SET.has(b.id)) continue;
    const qty = toInt(b.qty, 0);
    if (qty <= 0) continue;
    baitSum[b.id] = (baitSum[b.id] || 0) + qty;
  }
  for (const [id, qty] of Object.entries(baitSum)) {
    if (qty > (save.baitStock[id] | 0)) { restore(save, esc); return { ok: false, error: '미끼가 부족해요' }; }
  }
  for (const [id, qty] of Object.entries(baitSum)) { save.baitStock[id] -= qty; esc.bait.push({ id, qty }); }
  if (esc.bait.length && save.bait && save.baitStock[save.bait] <= 0) save.bait = D.BAIT_IDS.find((id) => save.baitStock[id] > 0) || null;

  // 4) 낚싯대 (중복 보유분만 · 장착 중인 낚싯대는 거래 불가)
  const rods = Array.isArray(offer.rods) ? offer.rods.slice(0, 8) : [];
  for (const id of rods) {
    if (!ROD_SET.has(id) || esc.rods.includes(id)) continue;
    if (save.rod === id) { restore(save, esc); return { ok: false, error: '지금 장착 중인 낚싯대는 거래할 수 없어요' }; }
    if (!save.owned.rods[id]) { restore(save, esc); return { ok: false, error: '보유하지 않은 낚싯대예요' }; }
    save.owned.rods[id] = false; esc.rods.push(id);
  }
  return { ok: true, escrow: esc };
}

// buildEscrow 실패 시 이미 빼낸 것을 세이브에 즉시 되돌림 (originSlot 포함이라 안전)
function restore(save, esc) { releaseEscrow(save, esc); }

/** 수령 측이 상대 에스크로를 받을 공간이 있는지 확인 (확정 전 사전 검증) */
function canReceive(save, incoming) {
  if (!incoming) return { ok: true };
  if (freeSlots(save) < incoming.items.length) return { ok: false, error: `가방 칸이 부족해요 (필요 ${incoming.items.length}칸 · 빈칸 ${freeSlots(save)}칸)` };
  for (const b of incoming.bait) if ((save.baitStock[b.id] | 0) + b.qty > LIMITS.bait) return { ok: false, error: '미끼 보유 한도(999개)를 넘어요' };
  for (const r of incoming.rods) if (save.owned.rods[r]) return { ok: false, error: '이미 보유한 낚싯대는 받을 수 없어요' };
  if (save.gold + incoming.coins > LIMITS.gold) return { ok: false, error: '코인 보유 한도를 넘어요' };
  return { ok: true };
}

/** 확정된 상대 에스크로를 내 세이브로 넘김 (에스크로는 비워짐) */
function acceptEscrow(save, incoming) {
  save.gold = clamp(save.gold + incoming.coins, 0, LIMITS.gold);
  for (const it of incoming.items) {
    const copy = Object.assign({}, it); delete copy.originSlot;
    if (copy.uid && !UID_RE.test(copy.uid)) copy.uid = newUid();
    // 같은 uid 충돌 방지
    if (save.items.some((x) => x && x.uid === copy.uid)) copy.uid = newUid();
    const slot = firstFreeSlot(save);
    if (slot < 0) save.items.push(copy); else save.items[slot] = copy;
  }
  for (const b of incoming.bait) save.baitStock[b.id] = clamp((save.baitStock[b.id] | 0) + b.qty, 0, LIMITS.bait);
  for (const r of incoming.rods) save.owned.rods[r] = true;
  if (!save.bait) save.bait = D.BAIT_IDS.find((id) => save.baitStock[id] > 0) || null;
}

module.exports = {
  LIMITS, DIRS, QUEST_STATES, DEFAULT_LOOK,
  toNum, toInt, clamp, round2, newUid,
  normNick, sanitizeLook, sanitizeItem, enrichItem, sanitizeBaitStock, sanitizeUnlockedSets, regrantRewardSets,
  makeNewSave, sanitizeSave, defaultStats, defaultOwned, defaultQuests,
  snapshotHoldings, emptyEscrow, escrowIsEmpty, escrowValue, enrichEscrow,
  firstFreeSlot, freeSlots, releaseEscrow, buildEscrow, canReceive, acceptEscrow,
};
