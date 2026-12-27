#!/usr/bin/env node
'use strict';
/* ============================================================
   gen-fish-data.js — v3-src/00_data.js 에서 서버 검증용 정적 테이블 추출
   실행:  node fishing-game/server/tools/gen-fish-data.js
   산출:  fishing-game/server/fish-data.js  (v3-src 는 읽기만 함 · 수정 X)

   00_data.js 를 vm 샌드박스에서 평가해 FISH 104종 · ISLANDS 4개 ·
   RODS · BAITS · ACCS · 업적/퀘스트 id 를 그대로 뽑아낸다.
   ============================================================ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.resolve(__dirname, '..', '..', 'v3-src', '00_data.js');
const OUT = path.resolve(__dirname, '..', 'fish-data.js');

const code = fs.readFileSync(SRC, 'utf8');
const sandbox = {
  location: { search: '' },
  URLSearchParams,
  document: { querySelector: () => null, querySelectorAll: () => [] },
  console,
};
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: '00_data.js' });

const grab = (expr) => JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, sandbox));

const fish = grab(`FISH.map((f, i) => ({ id: i, n: f.n, g: f.g, is: f.is || 0, min: f.min, max: f.max, kg: f.kg, p0: f.p0, p1: f.p1 }))`);
const islands = grab(`ISLANDS.map(x => ({ id: x.id, name: x.name, short: x.short, ticket: x.ticket }))`);
const rods = grab(`ROD_IDS`);
const baits = grab(`BAIT_IDS`);
const accs = grab(`Object.keys(ACCS).map(k => ({ id: k, slot: ACCS[k].slot, name: ACCS[k].name }))`);
const achList = grab(`ACHS.map(a => ({ id: a.id, reward: a.reward }))`);
const achIds = achList.map((a) => a.id);
const questIds = grab(`Object.keys(NPC_QUESTS)`);
const defaultQuests = grab(`defaultQuestStates()`);
const questAcc = grab(`Object.keys(NPC_QUESTS).filter(k => NPC_QUESTS[k].acc).map(k => [k, NPC_QUESTS[k].acc])`);
const outfits = grab(`(() => {
  const s = new Set(['base','hoodie','sailor','overalls','tee','daily','marine','dandy',
    'knight','bard','wizard','tropical','royal','detective','ninja','cyber','astro',
    'scholar','mermaid','angel','samurai','pirate','idol','guardian',
    'mage','fairy','elf','princess','maid','witch','hanbok','fox','shrine']);
  if (typeof CH_OUTFITS !== 'undefined') CH_OUTFITS.forEach(o => s.add(o.id));
  return [...s];
})()`);
const hats = grab(`typeof CH_HATS !== 'undefined' ? CH_HATS.map(h => h.id) : [null,'straw','bucket']`);
const bagTiers = grab(`BAG_TIERS`);
const grades = grab(`GRADE_KEYS`);

const legend = fish.filter((f) => f.g === 'legend').map((f) => ({ id: f.id, n: f.n, is: f.is }));
if (fish.length < 104) {
  console.error('WARNING: FISH count is ' + fish.length + ' (expected >= 104)');
}

const banner = `'use strict';
/* ============================================================
   fish-data.js — 자동 생성 파일 (tools/gen-fish-data.js)
   원본: fishing-game/v3-src/00_data.js  ·  수정하지 말고 재생성하세요.
   서버는 이 테이블로 어종 id · 등급 · 전설 여부 · 크기 범위를 검증합니다.
   ============================================================ */
`;

const body = [
  `const FISH_TABLE = ${JSON.stringify(fish)};`,
  `const ISLANDS = ${JSON.stringify(islands)};`,
  `const ROD_IDS = ${JSON.stringify(rods)};`,
  `const BAIT_IDS = ${JSON.stringify(baits)};`,
  `const ACCS = ${JSON.stringify(accs)};`,
  `const ACC_IDS = ACCS.map(a => a.id);`,
  `const ACHS = ${JSON.stringify(achList)};`,
  `const ACH_IDS = ACHS.map(a => a.id);`,
  `const QUEST_IDS = ${JSON.stringify(questIds)};`,
  `const DEFAULT_QUESTS = ${JSON.stringify(defaultQuests)};`,
  `const QUEST_ACC = ${JSON.stringify(questAcc)};`,
  `const OUTFIT_IDS = ${JSON.stringify(outfits)};`,
  `const HAT_IDS = ${JSON.stringify(hats)};`,
  `const BAG_TIERS = ${JSON.stringify(bagTiers)};`,
  `const GRADE_KEYS = ${JSON.stringify(grades)};`,
  ``,
  `const FISH_BY_ID = new Map(FISH_TABLE.map((f) => [f.id, f]));`,
  `const ISLAND_NAMES = ISLANDS.map((i) => i.name);`,
  `const LEGEND_SPECIES = new Set(FISH_TABLE.filter((f) => f.g === 'legend').map((f) => f.id));`,
  ``,
  `module.exports = { FISH_TABLE, FISH_BY_ID, ISLANDS, ISLAND_NAMES, LEGEND_SPECIES, ROD_IDS, BAIT_IDS, ACCS, ACC_IDS, ACHS, ACH_IDS, QUEST_IDS, DEFAULT_QUESTS, QUEST_ACC, OUTFIT_IDS, HAT_IDS, BAG_TIERS, GRADE_KEYS };`,
  ``,
].join('\n');

fs.writeFileSync(OUT, banner + body, 'utf8');
console.log(`wrote ${OUT}`);
console.log(`  fish=${fish.length} legends=[${legend.map((f) => f.id + ':' + f.n).join(', ')}] islands=${islands.map((i) => i.name).join('/')}`);
console.log(`  rods=${rods.length} baits=${baits.length} accs=${accs.length} quests=${questIds.length} achs=${achIds.length} bagTiers=${bagTiers.join(',')}`);
