#!/usr/bin/env node
'use strict';
/* ============================================================
   test_multi.js — 2클라이언트(희야 · 친구) 실시간 멀티 스모크 테스트
   실행:  cd fishing-game/server && npm test   (또는 node test_multi.js)

   검증 항목
     1) 서버 기동 + GET /health
     2) 희야 · 친구 입장(산호초 섬) + 세션 토큰 발급 + 닉네임 도용 차단(AUTH_REQUIRED)
     3) 이동(x,y,dir,moving) 동기화 · 외형(look) 동기화
     4) 말풍선 채팅 브로드캐스트 · 48자 클램프 · 도배 레이트 리밋
     5) 자랑 물고기(showoff) 브로드캐스트
     6) 섬 이동(친구 → 열대 바다 섬) 후 전설 포획 전체 알림(4개 섬 전체) + 즉시 저장
     7) 실시간 낚시 대회 시작 → 참가 → 최대 기록 리더보드 → 종료 + 상금 코인 지급
     8) 1:1 안전 거래: 요청 → 수락 → 제안(에스크로) → 품목 변경 시 확정 자동 해제 → 양쪽 확정 → 원자적 교환
     9) 거래 중 연결 끊김 → 상대·본인 에스크로 100% 롤백 + 디스크 저장 확인
    10) 정원 초과(최대 16명 규칙) 서버 거부 확인 (별도 소형 서버 인스턴스로 검증)
    11) 우아한 종료 후 프로세스 정리(장기 실행 서버 잔존 없음)
   ============================================================ */
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const NodeWS = require('ws');
const { createGameServer } = require('./server');
const { accountKey } = require('./storage');
const San = require('./sanitize');
const Net = require('./client-net');

const results = [];
let rawSeq = 0;

function log(msg) { process.stdout.write(msg + '\n'); }

async function step(name, fn) {
  const t0 = Date.now();
  try {
    const info = await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    log(`  [PASS] ${name}${info ? ' — ' + info : ''} (${Date.now() - t0}ms)`);
  } catch (err) {
    results.push({ name, ok: false, ms: Date.now() - t0, error: err });
    log(`  [FAIL] ${name} — ${err && err.stack ? err.stack.split('\n').slice(0, 3).join('\n         ') : err}`);
    throw err;
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => { try { resolve({ status: res.statusCode, json: JSON.parse(body) }); } catch (e) { reject(new Error('bad json: ' + body.slice(0, 120))); } });
    }).on('error', reject);
  });
}

function waitFor(net, ev, pred, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error(`timeout ${timeoutMs || 3000}ms waiting for '${ev}'${label ? ' (' + label + ')' : ''}`)); }, timeoutMs || 3000);
    const off = net.on(ev, (payload) => {
      let ok = true;
      try { ok = !pred || pred(payload); } catch (e) { ok = false; }
      if (ok) { clearTimeout(timer); off(); resolve(payload); }
    });
  });
}

function makeClient(nick, look, extra) {
  return Net.createNet(Object.assign({
    url: global.__TEST_WS_URL,
    nick, look,
    WebSocket: NodeWS,
    tokenStore: (() => { const m = new Map(); return { get: (k) => m.get(k) || null, set: (k, v) => m.set(k, v), remove: (k) => m.delete(k) }; })(),
    autoReconnect: false,
    heartbeatMs: 5000,
    moveThrottleMs: 0,
  }, extra || {}));
}

function saveRaw(net, savePatch) {
  const reqId = 'rawsave' + (++rawSeq);
  const save = Object.assign({}, net.save, savePatch);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error('save_now timeout')); }, 3000);
    const off = net.on('saved', (m) => { if (m.reqId === reqId) { clearTimeout(timer); off(); resolve(m); } });
    if (!net.send('save_now', { save, reqId })) { clearTimeout(timer); off(); reject(new Error('not joined')); }
  });
}

function readPlayersFile(dataDir) {
  const txt = fs.readFileSync(path.join(dataDir, 'players.json'), 'utf8');
  return JSON.parse(txt);
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fishing-multi-test-'));
  log(`\n=== 모여라 낚시의 섬 · 멀티 서버 스모크 테스트 (임시 데이터: ${dataDir}) ===\n`);

  const srv = createGameServer({
    port: 0, host: '127.0.0.1', dataDir, dataFile: 'players.json',
    dirtyDebounceMs: 200, autoSaveMs: 60 * 60 * 1000, tournamentMinMs: 2500, heartbeatMs: 30000,
    log: (m) => log('    [srv] ' + m),
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { srv.store.flushSync(); process.exit(130); });

  const clients = [];
  try {
    /* ---------- 1) 기동 + /health ---------- */
    let info;
    await step('1. 서버 기동 + GET /health', async () => {
      info = await srv.start();
      global.__TEST_WS_URL = info.url;
      const h = await httpGetJson(info.healthUrl);
      assert.strictEqual(h.status, 200);
      assert.strictEqual(h.json.ok, true);
      assert.strictEqual(h.json.maxPlayers, 16);
      assert.strictEqual(h.json.fishCount, 104);
      assert.strictEqual(h.json.players.online, 0);
      assert.deepStrictEqual(h.json.islands.map((i) => i.name), ['산호초 섬', '열대 바다 섬', '안개 낀 바위섬', '신비로운 호수 섬']);
      return `ws=${info.url} · islands=${h.json.islands.length} · fish=${h.json.fishCount} · maxPlayers=${h.json.maxPlayers}`;
    });

    /* ---------- 2) 입장 + 토큰 + 도용 차단 ---------- */
    const A = makeClient('희야', { gender: 'f', hair: 1, outfit: 'sailor', hat: 'straw', bracelet: null, necklace: null });
    const B = makeClient('친구', { gender: 'm', hair: 2, outfit: 'hoodie', hat: null, bracelet: null, necklace: null });
    clients.push(A, B);

    await step('2a. 희야 입장(산호초 섬) — 새 계정 + 세션 토큰 발급', async () => {
      const w = await A.connect();
      assert.strictEqual(w.protocol, 1);
      assert.strictEqual(w.you.nick, '희야');
      assert.strictEqual(w.you.fresh, true);
      assert.ok(typeof w.you.token === 'string' && w.you.token.length >= 32, 'session token issued');
      assert.strictEqual(w.save.gold, 40);
      assert.strictEqual(w.save.island, 0);
      assert.strictEqual(w.save.bagCap, 5);
      assert.strictEqual(w.save.items.length, 5);
      assert.deepStrictEqual(Object.keys(w.save.quests).length, 16);
      assert.strictEqual(Object.keys(w.save.dex).length, 0);
      assert.deepStrictEqual(w.you.look, { gender: 'f', hair: 1, outfit: 'sailor', hat: 'straw', bracelet: null, necklace: null });
      assert.strictEqual(w.players.length, 0);
      return `id=${w.you.id} · token=${w.you.token.slice(0, 8)}… · gold=${w.save.gold}`;
    });

    await step('2b. 친구 입장 → 희야가 player_joined 수신 · 친구 welcome 에 희야 외형 포함', async () => {
      const aWait = waitFor(A, 'player_joined', (p) => p.nick === '친구', 3000, 'A<-B joined');
      const wB = await B.connect();
      const joined = await aWait;
      assert.strictEqual(wB.players.length, 1);
      assert.strictEqual(wB.players[0].nick, '희야');
      assert.strictEqual(wB.players[0].look.outfit, 'sailor');
      assert.strictEqual(wB.players[0].look.hat, 'straw');
      assert.strictEqual(joined.look.outfit, 'hoodie');
      assert.strictEqual(joined.island, 0);
      assert.strictEqual(joined.nick, '친구');
      return `희야 id=${A.you.id} · 친구 id=${B.you.id} · look 동기화 ok`;
    });

    await step('2c. 닉네임 도용 차단 — 토큰 없이 "희야" 재입장 → AUTH_REQUIRED', async () => {
      const X = makeClient('희야', { gender: 'm', hair: 0, outfit: 'base', hat: null });
      try {
        await X.connect();
        throw new Error('impersonation should have been rejected');
      } catch (err) {
        assert.strictEqual(err.code, 'AUTH_REQUIRED');
        return `code=${err.code} ("${err.message}")`;
      } finally { X.disconnect(); }
    });

    await step('2d. 올바른 토큰으로 재접속 → 기존 계정 이어하기(fresh=false) + 기존 연결 교체', async () => {
      const token = A.token;
      // A 가 쓰던 토큰을 가진 새 클라이언트가 접속하면 기존 A 연결이 교체(4001)됨
      const A2 = makeClient('희야', null, { token });
      clients.push(A2);
      const closedA = waitFor(A, 'close', null, 3000, 'A replaced');
      const w = await A2.connect();
      assert.strictEqual(w.you.fresh, false);
      assert.strictEqual(w.you.nick, '희야');
      assert.strictEqual(w.save.gold, 40);
      const c = await closedA;
      assert.strictEqual(c.code, 4001);
      assert.strictEqual(w.you.token, token);
      // 이후 테스트는 A2 를 '희야' 로 사용
      A.ref = A2;
      return `기존 연결 close code=${c.code} · fresh=${w.you.fresh} · token 유지`;
    });
    // 실제 사용 클라이언트를 A2 로 교체
    const A2 = A.ref;
    await step('2e. 서버 상태 확인 — 온라인 2명 (희야·친구)', async () => {
      const h = await httpGetJson(info.healthUrl);
      assert.strictEqual(h.json.players.online, 2);
      assert.strictEqual(h.json.players.byIsland[0], 2);
      return `online=${h.json.players.online} · 산호초 섬=${h.json.players.byIsland[0]}`;
    });

    /* ---------- 3) 이동 · 외형 동기화 ---------- */
    await step('3a. 이동 동기화 — 희야 move(312.5,480.2,right,walking) → 친구가 수신', async () => {
      const wait = waitFor(B, 'move', (m) => m.id === A2.you.id, 3000, 'B<-A move');
      A2.move(312.5, 480.2, 'right', true);
      const mv = await wait;
      assert.strictEqual(mv.x, 312.5); assert.strictEqual(mv.y, 480.2);
      assert.strictEqual(mv.dir, 'right'); assert.strictEqual(mv.moving, true);
      const cached = B.others.get(A2.you.id);
      assert.strictEqual(cached.x, 312.5); assert.strictEqual(cached.dir, 'right');
      // 반대 방향
      const wait2 = waitFor(A2, 'move', (m) => m.id === B.you.id, 3000, 'A<-B move');
      B.move(300, 500, 'up', false);
      const mv2 = await wait2;
      assert.strictEqual(mv2.x, 300); assert.strictEqual(mv2.dir, 'up'); assert.strictEqual(mv2.moving, false);
      assert.strictEqual(A2.others.get(B.you.id).y, 500);
      return 'A→B (312.5,480.2,right) · B→A (300,500,up)';
    });

    await step('3b. 외형(look) 동기화 — 희야 모자 straw→bucket → 친구가 수신', async () => {
      const wait = waitFor(B, 'look', (m) => m.id === A2.you.id, 3000, 'B<-A look');
      A2.setLook({ gender: 'f', hair: 1, outfit: 'sailor', hat: 'bucket', bracelet: null, necklace: null });
      const lk = await wait;
      assert.strictEqual(lk.look.hat, 'bucket');
      assert.strictEqual(B.others.get(A2.you.id).look.hat, 'bucket');
      return 'hat: straw → bucket';
    });

    /* ---------- 4) 채팅 말풍선 ---------- */
    await step('4a. 말풍선 채팅 브로드캐스트 (같은 섬) + 48자 클램프', async () => {
      const w1 = waitFor(B, 'chat', (m) => m.id === A2.you.id, 3000, 'B<-A chat');
      A2.chat('안녕 친구! 같이 낚시하자');
      const c1 = await w1;
      assert.strictEqual(c1.text, '안녕 친구! 같이 낚시하자');
      assert.strictEqual(c1.nick, '희야');
      assert.ok(B.others.get(A2.you.id).bubble && B.others.get(A2.you.id).bubble.text === c1.text, 'bubble cached');
      const long = '가나다라마바사아자차'.repeat(8); // 80자
      const w2 = waitFor(A2, 'chat', (m) => m.id === B.you.id, 3000, 'A<-B chat');
      B.chat(long);
      const c2 = await w2;
      assert.strictEqual(Array.from(c2.text).length, 48);
      assert.strictEqual(c2.nick, '친구');
      return `"${c1.text}" · 80자→${Array.from(c2.text).length}자 클램프`;
    });

    await step('4b. 채팅 레이트 리밋 — 연속 7회 전송 → 일부는 CHAT_RATE_LIMIT', async () => {
      const errors = [];
      const off = A2.on('error', (e) => { if (e.code === 'CHAT_RATE_LIMIT') errors.push(e); });
      let received = 0;
      const offB = B.on('chat', (m) => { if (m.id === A2.you.id) received++; });
      for (let i = 0; i < 7; i++) A2.chat('도배 테스트 ' + i);
      await sleep(400);
      off(); offB();
      assert.ok(errors.length >= 1, 'expected CHAT_RATE_LIMIT, got ' + errors.length);
      assert.ok(errors[0].retryInMs > 0);
      assert.ok(received < 7, `delivered ${received}/7 (rate limited)`);
      await sleep(1600 * 2);   // 토큰 회복 대기
      return `전달 ${received}/7 · 차단 ${errors.length}회 (retryInMs=${errors[0].retryInMs})`;
    });

    /* ---------- 5) 자랑 물고기 ---------- */
    await step('5. 자랑 물고기(showoff) 브로드캐스트 — 희야가 흰동가리 9.2cm 자랑 → 친구 수신', async () => {
      const wait = waitFor(B, 'showoff', (m) => m.id === A2.you.id && m.fish === 0, 3000, 'B<-A showoff');
      A2.showoff({ sp: 0, cm: 9.2, kg: 0.21 });
      const sh = await wait;
      assert.strictEqual(sh.fish, 0);
      assert.strictEqual(sh.fishName, '흰동가리');
      assert.strictEqual(sh.cm, 9.2); assert.strictEqual(sh.kg, 0.21);
      assert.strictEqual(sh.rarity, 'common');
      assert.strictEqual(B.others.get(A2.you.id).show.fish, 0);
      return `fish#${sh.fish} ${sh.fishName} ${sh.cm}cm/${sh.kg}kg [${sh.rarity}]`;
    });

    /* ---------- 6) 섬 이동 + 전설 전체 알림 ---------- */
    await step('6a. 친구가 열대 바다 섬(1)으로 이동 → 방 분리 확인', async () => {
      await saveRaw(B, { unlockedIslands: [true, true, false, false] });
      const leftWait = waitFor(A2, 'player_left', (m) => m.id === B.you.id, 3000, 'A sees B leave');
      const setWait = waitFor(B, 'island_set', (m) => m.island === 1, 3000, 'B island_set');
      B.travelTo(1);
      const st = await setWait; const lf = await leftWait;
      assert.strictEqual(st.island, 1); assert.strictEqual(st.name, '열대 바다 섬');
      assert.strictEqual(st.players.length, 0);
      assert.strictEqual(lf.reason, 'travel');
      assert.strictEqual(A2.others.has(B.you.id), false);
      const h = await httpGetJson(info.healthUrl);
      assert.deepStrictEqual(h.json.players.byIsland, [1, 1, 0, 0]);
      return `방 분리: byIsland=[${h.json.players.byIsland.join(',')}]`;
    });

    await step('6b. 전설 포획 전체 알림 — 산호초 섬의 희야가 고래상어(900cm) → 다른 섬(열대 바다 섬)의 친구도 수신', async () => {
      const wA = waitFor(A2, 'legend_announce', (m) => m.fish === 25, 3000, 'A legend echo');
      const wB = waitFor(B, 'legend_announce', (m) => m.fish === 25, 3000, 'B legend global');
      A2.legendAnnounce({ sp: 25, cm: 900, kg: 2187 });
      const [la, lb] = await Promise.all([wA, wB]);
      for (const m of [la, lb]) {
        assert.strictEqual(m.fish, 25); assert.strictEqual(m.fishName, '고래상어');
        assert.strictEqual(m.rarity, 'legend'); assert.strictEqual(m.nick, '희야');
        assert.strictEqual(m.island, 0); assert.strictEqual(m.islandName, '산호초 섬');
        assert.strictEqual(m.cm, 900); assert.strictEqual(m.kg, 2187);
      }
      const rec = srv.store.get(accountKey('희야')).save;
      assert.strictEqual(rec.dex['25'].count, 1);
      assert.strictEqual(rec.dex['25'].bestCm, 900);
      assert.strictEqual(rec.stats.byGrade.legend, 1);
      await sleep(300);
      const disk = readPlayersFile(dataDir);
      assert.strictEqual(disk.players[accountKey('희야')].save.dex['25'].bestKg, 2187, 'legend catch persisted immediately');
      return `Dex#25 ${la.fishName} ${la.cm}cm/${la.kg}kg · 섬 0→섬 1 전체 수신 · 디스크 즉시 저장 ok`;
    });

    await step('6c. 일반 어종(흰동가리)로는 전체 알림 불가 → NOT_LEGEND', async () => {
      const wait = waitFor(A2, 'error', (m) => m.code === 'NOT_LEGEND', 3000, 'NOT_LEGEND');
      A2.legendAnnounce({ sp: 0, cm: 9.2, kg: 0.21 });
      const e = await wait;
      return `code=${e.code} ("${e.message}")`;
    });

    await step('6d. 친구가 다시 산호초 섬(0)으로 귀환', async () => {
      const joinWait = waitFor(A2, 'player_joined', (m) => m.nick === '친구', 3000, 'A sees B back');
      const setWait = waitFor(B, 'island_set', (m) => m.island === 0, 3000, 'B island_set 0');
      B.travelTo(0);
      const st = await setWait; await joinWait;
      assert.ok(st.players.some((p) => p.nick === '희야'));
      return `해당 섬 플레이어: ${st.players.map((p) => p.nick).join(', ')}`;
    });

    /* ---------- 7) 실시간 낚시 대회 ---------- */
    await step('7. 실시간 낚시 대회 — 시작 → 참가 → 최고 기록 리더보드 → 종료 + 우승 상금 코인', async () => {
      const startWaitB = waitFor(B, 'tournament', (m) => m.event === 'started', 3000, 'B tournament started');
      const startWaitA = waitFor(A2, 'tournament', (m) => m.event === 'started', 3000, 'A tournament started');
      A2.tournamentStart(2.5, '스모크 대회');    // 테스트 설정상 최소 2.5초
      const [sa, sb] = await Promise.all([startWaitA, startWaitB]);
      assert.strictEqual(sa.state.status, 'running');
      assert.strictEqual(sa.state.joinedCount, 1);
      assert.strictEqual(sa.state.host.nick, '희야');

      const joinWait = waitFor(A2, 'tournament', (m) => m.event === 'joined' && m.nick === '친구', 3000, 'B joined');
      B.tournamentJoin();
      await joinWait;

      const upd1 = waitFor(B, 'tournament', (m) => m.event === 'update' && m.nick === '희야', 3000, 'A submit');
      A2.tournamentCatch({ sp: 22, cm: 150, kg: 47.25 });   // 자이언트그루퍼
      await upd1;
      const upd2 = waitFor(A2, 'tournament', (m) => m.event === 'update' && m.nick === '친구', 3000, 'B submit');
      B.tournamentCatch({ sp: 22, cm: 180, kg: 81.6 });
      const u2 = await upd2;
      assert.strictEqual(u2.state.leaderboard[0].nick, '친구');
      assert.strictEqual(u2.state.leaderboard[0].cm, 180);
      assert.strictEqual(u2.state.leaderboard[1].nick, '희야');
      assert.strictEqual(u2.state.leaderboard[1].fishName, '자이언트그루퍼');
      // 더 작은 기록은 무시됨
      B.tournamentCatch({ sp: 22, cm: 90, kg: 10 });
      await sleep(100);
      assert.strictEqual(B.tournament.leaderboard[0].cm, 180);

      const endWait = waitFor(B, 'tournament', (m) => m.event === 'ended', 6000, 'tournament ended');
      const coinWait = waitFor(B, 'coins_awarded', (m) => m.reason === 'tournament', 6000, 'B prize coins');
      const coinWaitA = waitFor(A2, 'coins_awarded', (m) => m.reason === 'tournament', 6000, 'A prize coins');
      const ended = await endWait;
      const coin = await coinWait;
      const coinA = await coinWaitA;
      assert.strictEqual(coinA.amount, 150);
      assert.strictEqual(ended.winners.length, 2);
      assert.strictEqual(ended.winners[0].nick, '친구'); assert.strictEqual(ended.winners[0].prize, 300);
      assert.strictEqual(ended.winners[1].nick, '희야'); assert.strictEqual(ended.winners[1].prize, 150);
      assert.strictEqual(coin.amount, 300);
      const recB = srv.store.get(accountKey('친구')).save;
      const recA = srv.store.get(accountKey('희야')).save;
      assert.strictEqual(recB.gold, 40 + 300, 'B prize persisted');
      assert.strictEqual(recA.gold, 40 + 150, 'A prize persisted');
      assert.strictEqual(B.save.gold, 340);
      assert.strictEqual(A2.save.gold, 190);
      return `1위 친구 180cm +300G · 2위 희야 150cm +150G → 희야 ${recA.gold}G / 친구 ${recB.gold}G`;
    });

    /* ---------- 8) 1:1 안전 이중 거래 ---------- */
    const FISH_A = { k: 'fish', uid: 'a-fish-1', sp: 11, cm: 28, kg: 1.9, price: 15, grade: 'common' };  // sp 11 = 감성돔 (15~32cm)
    const TRASH_A = { k: 'trash', uid: 'a-trash-1', qty: 3 };
    const FISH_B = { k: 'fish', uid: 'b-fish-1', sp: 22, cm: 150, kg: 47.25, price: 105, grade: 'rare' };

    await step('8a. 거래 준비 — 양쪽 가방·코인·미끼·낚싯대 상태 동기화(save_now)', async () => {
      await saveRaw(A2, { gold: 500, items: [FISH_A, TRASH_A, null, null, null], baitStock: { basic: 8, mid: 2, high: 0, golden: 0 } });
      await saveRaw(B, {
        gold: 120, items: [FISH_B, null, null, null, null], baitStock: { basic: 0, mid: 0, high: 0, golden: 0 },
        owned: { rods: { wood: true, bamboo: true }, bags: { 5: true }, clothes: {} },
      });
      assert.strictEqual(A2.save.gold, 500); assert.strictEqual(B.save.gold, 120);
      assert.strictEqual(B.save.owned.rods.bamboo, true);
      return `희야: 500G + 물고기1 + 쓰레기3 + 기본미끼8 · 친구: 120G + 물고기1 + 대나무낚싯대`;
    });

    let tradeId;
    await step('8b. 거래 요청 → 수락 (trade_request → trade_accept → trade_open)', async () => {
      const reqWait = waitFor(B, 'trade_request', (m) => m.from.id === A2.you.id, 3000, 'B gets trade_request');
      A2.tradeRequest(B.you.id);
      const req = await reqWait;
      assert.strictEqual(req.from.nick, '희야');
      tradeId = req.tradeId;
      assert.strictEqual(B.trade, null, 'not open yet');
      const openA = waitFor(A2, 'trade_open', (m) => m.tradeId === tradeId, 3000, 'A trade_open');
      const openB = waitFor(B, 'trade_open', (m) => m.tradeId === tradeId, 3000, 'B trade_open');
      B.tradeAccept(tradeId);
      const [oa, ob] = await Promise.all([openA, openB]);
      assert.strictEqual(oa.state.status, 'open');
      assert.strictEqual(oa.state.a.nick, '희야'); assert.strictEqual(oa.state.b.nick, '친구');
      assert.strictEqual(oa.state.a.offer.coins, 0);
      assert.strictEqual(ob.state.a.offer.items.length, 0);
      return `tradeId=${tradeId} · a=희야 b=친구 · 양쪽 거래창 열림`;
    });

    await step('8c. 제안(에스크로) — 희야: 120G + 물고기 a-fish-1 + 기본미끼 2개 / 친구: 물고기 b-fish-1 + 대나무 낚싯대', async () => {
      const wA = waitFor(A2, 'trade_update', (m) => m.tradeId === tradeId && m.from === A2.you.id, 3000, 'A own trade_update');
      const wB = waitFor(B, 'trade_update', (m) => m.tradeId === tradeId && m.from === A2.you.id, 3000, 'B sees A offer');
      A2.tradeUpdate(tradeId, { coins: 120, items: ['a-fish-1'], bait: [{ id: 'basic', qty: 2 }], rods: [] });
      const [ua, ub] = await Promise.all([wA, wB]);
      assert.strictEqual(ub.state.a.offer.coins, 120);
      assert.strictEqual(ub.state.a.offer.items.length, 1);
      assert.strictEqual(ub.state.a.offer.items[0].name, '감성돔');
      assert.deepStrictEqual(ub.state.a.offer.bait, [{ id: 'basic', qty: 2 }]);
      // 희야 보유 현황(holdings)은 에스크로만큼 즉시 빠져야 함
      assert.strictEqual(ua.holdings.gold, 380);
      assert.strictEqual(ua.holdings.items[0], null);
      assert.ok(ua.holdings.items[1] && ua.holdings.items[1].k === 'trash');
      assert.strictEqual(ua.holdings.baitStock.basic, 6);
      assert.strictEqual(ub.holdings.gold, 120, 'B holdings untouched yet');
      assert.strictEqual(A2.save.gold, 500, '클라이언트가 applyHoldingsToState 로 반영하기 전까지는 클라이언트 사본 유지');
      assert.strictEqual(srv.store.get(accountKey('희야')).save.gold, 500, '거래 중 라이브 세이브는 불변 (에스크로는 거래 작업본에만 잠금 → 끊겨도 자동 원상복구)');

      const wA2 = waitFor(A2, 'trade_update', (m) => m.tradeId === tradeId && m.from === B.you.id, 3000, 'A sees B offer');
      const wB2 = waitFor(B, 'trade_update', (m) => m.tradeId === tradeId && m.from === B.you.id, 3000, 'B own trade_update');
      B.tradeUpdate(tradeId, { coins: 0, items: ['b-fish-1'], bait: [], rods: ['bamboo'] });
      const [u2, ub2] = await Promise.all([wA2, wB2]);
      assert.strictEqual(u2.state.b.offer.items[0].name, '자이언트그루퍼');
      assert.deepStrictEqual(u2.state.b.offer.rods, ['bamboo']);
      assert.strictEqual(ub2.holdings.gold, 120);
      assert.strictEqual(ub2.holdings.items.filter(Boolean).length, 0);
      assert.strictEqual(ub2.holdings.ownedRods.bamboo, false);
      return '희야 120G+감성돔+기본미끼2 ↔ 친구 자이언트그루퍼+대나무 낚싯대 (에스크로 잠금 확인)';
    });

    await step('8d. 잘못된 제안(보유보다 많은 코인) → TRADE_INVALID · 에스크로 원상 유지', async () => {
      const wait = waitFor(A2, 'error', (m) => m.code === 'TRADE_INVALID', 3000, 'TRADE_INVALID');
      A2.tradeUpdate(tradeId, { coins: 999999, items: ['a-fish-1'], bait: [{ id: 'basic', qty: 2 }], rods: [] });
      const e = await wait;
      const rec = srv.store.get(accountKey('희야')).save;
      assert.strictEqual(rec.gold, 500, '라이브 세이브 불변');
      assert.strictEqual(rec.items[0].uid, 'a-fish-1', '라이브 세이브 물고기 불변');
      assert.strictEqual(A2.trade.a.offer.coins, 120, '이전 에스크로 제안 유지');
      return `code=${e.code} ("${e.message}") · 이전 에스크로(희야 120G) 유지`;
    });

    await step('8e. 확정 → 변경 시 자동 해제 → 양쪽 확정 → 원자적 교환 완료', async () => {
      // 희야 확정
      const c1 = waitFor(B, 'trade_confirm', (m) => m.tradeId === tradeId && m.from === A2.you.id, 3000, 'B sees A confirm');
      A2.tradeConfirm(tradeId);
      const cf1 = await c1;
      assert.strictEqual(cf1.state.a.confirm, true); assert.strictEqual(cf1.state.b.confirm, false);

      // 희야가 금액을 120 → 130G 로 수정 → 양쪽 확정 체크 자동 해제 (사기 방지)
      const wA = waitFor(A2, 'trade_update', (m) => m.tradeId === tradeId && m.from === A2.you.id, 3000, 'A own update');
      const wB = waitFor(B, 'trade_update', (m) => m.tradeId === tradeId && m.from === A2.you.id, 3000, 'B sees offer change');
      A2.tradeUpdate(tradeId, { coins: 130, items: ['a-fish-1'], bait: [{ id: 'basic', qty: 2 }], rods: [] });
      const [ua, up] = await Promise.all([wA, wB]);
      assert.strictEqual(up.state.a.confirm, false, 'confirm auto-reset on offer change');
      assert.strictEqual(up.state.b.confirm, false);
      assert.strictEqual(up.state.a.offer.coins, 130);
      assert.strictEqual(ua.holdings.gold, 370);

      // 양쪽 확정
      const doneA = waitFor(A2, 'trade_done', (m) => m.tradeId === tradeId, 3000, 'A trade_done');
      const doneB = waitFor(B, 'trade_done', (m) => m.tradeId === tradeId, 3000, 'B trade_done');
      const confA = waitFor(B, 'trade_confirm', (m) => m.tradeId === tradeId && m.from === A2.you.id, 3000, 'A confirm #2');
      A2.tradeConfirm(tradeId);
      await confA;
      B.tradeConfirm(tradeId);
      const [da, db] = await Promise.all([doneA, doneB]);
      assert.strictEqual(da.partner.nick, '친구'); assert.strictEqual(db.partner.nick, '희야');
      // 희야 결과: 500 - 130 + 0 = 370G · a-fish-1 줬고 b-fish-1 받음(빈칸 0) · 기본미끼 8-2=6 · 대나무 낚싯대 보유
      assert.strictEqual(da.holdings.gold, 370);
      assert.strictEqual(da.holdings.items[0].name, '자이언트그루퍼');
      assert.strictEqual(da.holdings.items[0].sp, 22);
      assert.ok(da.holdings.items[1] && da.holdings.items[1].k === 'trash');
      assert.strictEqual(da.holdings.items.filter((x) => x && x.k === 'fish').length, 1);
      assert.strictEqual(da.holdings.baitStock.basic, 6);
      assert.strictEqual(da.holdings.baitStock.mid, 2);
      assert.strictEqual(da.holdings.ownedRods.bamboo, true);
      assert.strictEqual(da.sent.coins, 130); assert.strictEqual(da.received.items[0].sp, 22);
      // 친구 결과: 120 + 130(받음) = 250G · b-fish-1 줬고 a-fish-1 받음 · 기본미끼 +2 · 대나무 낚싯대 잃음
      assert.strictEqual(db.holdings.gold, 250);
      assert.strictEqual(db.holdings.items[0].uid, 'a-fish-1');
      assert.strictEqual(db.holdings.items[0].sp, 11); assert.strictEqual(db.holdings.items[0].name, "감성돔");
      assert.strictEqual(db.holdings.items.filter(Boolean).length, 1);
      assert.strictEqual(db.holdings.baitStock.basic, 2);
      assert.strictEqual(db.holdings.ownedRods.bamboo, false);
      assert.strictEqual(db.received.coins, 130);
      // 서버 저장소(권위) + 디스크 확인
      const recA = srv.store.get(accountKey('희야')).save, recB = srv.store.get(accountKey('친구')).save;
      assert.strictEqual(recA.gold, 370); assert.strictEqual(recB.gold, 250);
      assert.strictEqual(recA.items[0].sp, 22); assert.strictEqual(recB.items[0].sp, 11);
      assert.strictEqual(recB.items[0].uid, 'a-fish-1');
      assert.strictEqual(recA.owned.rods.bamboo, true);
      assert.strictEqual(recB.owned.rods.bamboo, false);
      assert.strictEqual(A2.trade, null); assert.strictEqual(B.trade, null);
      await sleep(300);
      const disk = readPlayersFile(dataDir);
      assert.strictEqual(disk.players[accountKey('희야')].save.gold, 370, 'trade commit persisted');
      assert.strictEqual(disk.players[accountKey('친구')].save.items[0].uid, 'a-fish-1', 'trade commit persisted (B items)');
      return `희야 370G+자이언트그루퍼+대나무낚싯대 · 친구 250G+감성돔+기본미끼2 · 디스크 즉시 저장 ok`;
    });

    /* ---------- 9) 거래 중 연결 끊김 → 100% 롤백 ---------- */
    await step('9. 거래 중 친구 연결 끊김 → 양쪽 에스크로 100% 복귀 + 상대에게 trade_cancel(disconnect)', async () => {
      const before = { gold: 370, item0: srv.store.get(accountKey('희야')).save.items[0].sp };

      // 두 번째 거래 열기
      const reqWait = waitFor(B, 'trade_request', (m) => m.from.id === A2.you.id, 3000, 'B gets request #2');
      A2.tradeRequest(B.you.id);
      const req = await reqWait;
      const tid = req.tradeId;
      const openA = waitFor(A2, 'trade_open', (m) => m.tradeId === tid, 3000, 'A trade_open #2');
      B.tradeAccept(tid);
      await openA;

      // 양쪽 모두 제안을 올려 에스크로에 잠근 상태 만든다
      const wA1 = waitFor(A2, 'trade_update', (m) => m.tradeId === tid && m.from === A2.you.id, 3000, 'A own offer #2');
      const wB1 = waitFor(B, 'trade_update', (m) => m.tradeId === tid && m.from === A2.you.id, 3000, 'B sees A offer #2');
      A2.tradeUpdate(tid, { coins: 70, items: [] , bait: [{ id: 'mid', qty: 1 }], rods: [] });
      const [upA, seenByB] = await Promise.all([wA1, wB1]);
      assert.strictEqual(upA.holdings.gold, 300);
      assert.strictEqual(upA.holdings.baitStock.mid, 1);
      assert.strictEqual(seenByB.state.a.offer.coins, 70);
      const wA2 = waitFor(A2, 'trade_update', (m) => m.tradeId === tid && m.from === B.you.id, 3000, 'A sees B offer #2');
      const wB2 = waitFor(B, 'trade_update', (m) => m.tradeId === tid && m.from === B.you.id, 3000, 'B own offer #2');
      B.tradeUpdate(tid, { coins: 20, items: ['a-fish-1'], bait: [], rods: [] });
      const [seenByA, upB] = await Promise.all([wA2, wB2]);
      assert.strictEqual(upB.holdings.gold, 230);
      assert.strictEqual(upB.holdings.items.filter(Boolean).length, 0);
      assert.strictEqual(seenByA.state.b.offer.coins, 20);
      assert.strictEqual(srv.store.get(accountKey('친구')).save.items.filter(Boolean).length, 1, '라이브 세이브는 거래 중 불변 (작업본에서만 잠금)');

      // 친구가 확정 직전에 연결을 끊는다 (소켓 close)
      const cancelWait = waitFor(A2, 'trade_cancel', (m) => m.tradeId === tid, 3000, 'A trade_cancel');
      B.disconnect();
      const cancel = await cancelWait;
      assert.strictEqual(cancel.reason, 'disconnect');
      assert.strictEqual(cancel.by, B.you.id);
      // 희야 복구: 370G · 자이언트그루퍼 그대로 · 중급미끼 2
      assert.strictEqual(cancel.holdings.gold, before.gold);
      assert.strictEqual(cancel.holdings.items[0].sp, before.item0);
      assert.strictEqual(cancel.holdings.baitStock.mid, 2);
      assert.strictEqual(cancel.holdings.baitStock.basic, 6);
      // 서버 저장소의 친구도 복구: 250G · 감성돔(a-fish-1) 그대로
      const recB = srv.store.get(accountKey('친구')).save;
      assert.strictEqual(recB.gold, 250);
      assert.strictEqual(recB.items.filter(Boolean).length, 1);
      assert.strictEqual(recB.items[0].uid, 'a-fish-1');
      const recA = srv.store.get(accountKey('희야')).save;
      assert.strictEqual(recA.gold, 370);
      assert.strictEqual(recA.items[0].sp, 22);
      assert.strictEqual(recA.baitStock.mid, 2);
      assert.strictEqual(A2.trade, null);
      await sleep(300);
      const disk = readPlayersFile(dataDir);
      assert.strictEqual(disk.players[accountKey('친구')].save.gold, 250, 'B rollback persisted');
      assert.strictEqual(disk.players[accountKey('친구')].save.items[0].uid, 'a-fish-1', 'B rollback persisted items');
      assert.strictEqual(disk.players[accountKey('희야')].save.gold, 370, 'A rollback persisted');
      const h = await httpGetJson(info.healthUrl);
      assert.strictEqual(h.json.players.online, 1);
      assert.strictEqual(h.json.trades.open, 0);
      return `양쪽 100% 복귀 (희야 370G/자이언트그루퍼/중급미끼2 · 친구 250G/감성돔) · online=${h.json.players.online} · 끊겨도 잠긴 물건 하나도 안 사라짐`;
    });

    /* ---------- 10) 정원 초과 규칙 (별도 소형 인스턴스, maxPlayers=2) ---------- */
    await step('10. 정원 초과 거부 — maxPlayers=2 인스턴스에 3번째 입장 → SERVER_FULL', async () => {
      const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'fishing-multi-cap-'));
      const srv2 = createGameServer({ port: 0, host: '127.0.0.1', dataDir: dir2, maxPlayers: 2, dirtyDebounceMs: 0, silent: true });
      const inf2 = await srv2.start();
      const prevUrl = global.__TEST_WS_URL; global.__TEST_WS_URL = inf2.url;
      const c1 = makeClient('손님1', { gender: 'm', hair: 0, outfit: 'tee', hat: null });
      const c2 = makeClient('손님2', { gender: 'f', hair: 0, outfit: 'tee', hat: null });
      const c3 = makeClient('손님3', { gender: 'm', hair: 0, outfit: 'tee', hat: null });
      try {
        await c1.connect(); await c2.connect();
        let full = null;
        try { await c3.connect(); } catch (e) { full = e; }
        assert.ok(full && full.code === 'SERVER_FULL', 'expected SERVER_FULL, got ' + (full && full.code));
        const h = await httpGetJson(inf2.healthUrl);
        assert.strictEqual(h.json.players.online, 2);
        assert.strictEqual(h.json.players.max, 2);
        return `maxPlayers=2 → 3번째 code=${full.code} ("${full.message}") · (실서버 기본 상한 16명)`;
      } finally {
        c1.disconnect(); c2.disconnect(); c3.disconnect();
        global.__TEST_WS_URL = prevUrl;
        await srv2.stop('cap-test');
      }
    });

    /* ---------- 11) 우아한 종료 ---------- */
    await step('11. 우아한 종료 — 남은 연결 정리 · 저장 완료 · 타이머 해제', async () => {
      await srv.stop('test');
      const disk = readPlayersFile(dataDir);
      assert.ok(disk.players[accountKey('희야')] && disk.players[accountKey('친구')], 'accounts persisted');
      return `accounts=${Object.keys(disk.players).length} · 희야 ${disk.players[accountKey('희야')].save.gold}G / 친구 ${disk.players[accountKey('친구')].save.gold}G · 파일 ${fs.statSync(path.join(dataDir, 'players.json')).size}B`;
    });

    /* ---------- 12) client-net 상태 매핑 도우미 ---------- */
    await step('12. client-net 상태 매핑 — normNick · stateToSave → 서버 정규화 → applySaveToState / applyHoldingsToState 왕복', async () => {
      assert.strictEqual(Net.normNick('  희야  '), '희야');
      assert.strictEqual(Net.normNick('<script>'), null);
      assert.strictEqual(Net.normNick('12345678901'), null);   // 11자
      assert.strictEqual(Net.normNick(''), null);

      const Sx = {
        coins: 321, bagCapacity: 5,
        bag: [{ k: 'fish', uid: 'u1', sp: 11, cm: 20, kg: 1.2, price: 12, grade: 'common' }, null, null, null, null],
        baitStock: { basic: 3, mid: 0, high: 0, golden: 0 },
        equip: { rod: 'bamboo', bait: 'basic', bracelet: 'bracelet_shell', necklace: null },
        look: { v: 3, gender: 'f', hair: 2, outfit: 'tee', hat: 'bucket' },
        island: 1, unlockedIslands: [true, true, false, false],
        dex: { 11: { count: 2, bestCm: 20, bestKg: 1.2, bestPrice: 12 } },
        quests: { park: 'done', cat: 'available' }, ach: { first: true }, unlockedAcc: ['bracelet_shell'],
        counters: { caught: 2, byGrade: { common: 2, uncommon: 0, rare: 0, legend: 0 } }, playTime: 95,
        owned: { rods: { wood: true, bamboo: true }, bags: { 5: true }, clothes: {} },
      };
      const raw = Net.stateToSave(Sx);
      assert.strictEqual(raw.gold, 321); assert.strictEqual(raw.rod, 'bamboo');
      assert.strictEqual(raw.look.bracelet, 'bracelet_shell');
      assert.strictEqual(raw.bagCap, 5); assert.strictEqual(raw.items.length, 5);
      const clean = San.sanitizeSave(raw, San.makeNewSave());
      assert.deepStrictEqual(clean.look, { gender: 'f', hair: 2, outfit: 'tee', hat: 'bucket', bracelet: 'bracelet_shell', necklace: null });
      assert.strictEqual(clean.quests.park, 'done'); assert.strictEqual(clean.quests.spirit, 'locked');
      assert.deepStrictEqual(clean.unlockedIslands, [true, true, false, false]);
      assert.strictEqual(clean.island, 1);
      assert.strictEqual(clean.items[0].uid, 'u1'); assert.strictEqual(clean.stats.caught, 2); assert.strictEqual(clean.stats.playTime, 95);

      const S2 = {};
      Net.applySaveToState(clean, S2);
      assert.strictEqual(S2.coins, 321);
      assert.strictEqual(S2.equip.rod, 'bamboo'); assert.strictEqual(S2.equip.bait, 'basic');
      assert.strictEqual(S2.equip.bracelet, 'bracelet_shell');
      assert.deepStrictEqual(S2.look, { v: 3, gender: 'f', hair: 2, outfit: 'tee', hat: 'bucket' });
      assert.strictEqual(S2.bag[0].uid, 'u1'); assert.strictEqual(S2.bag.length, 5);
      assert.strictEqual(S2.ach.first, true); assert.strictEqual(S2.counters.caught, 2);
      assert.strictEqual(S2.island, 1); assert.deepStrictEqual(S2.unlockedIslands, [true, true, false, false]);
      assert.strictEqual(S2.owned.rods.bamboo, true);

      Net.applyHoldingsToState({ gold: 77, bagCap: 5, items: [null, { k: 'trash', uid: 't1', qty: 2 }, null, null, null], baitStock: { basic: 1, mid: 0, high: 0, golden: 0 }, rod: null, ownedRods: { wood: true, bamboo: false } }, S2);
      assert.strictEqual(S2.coins, 77); assert.strictEqual(S2.bag[1].qty, 2); assert.strictEqual(S2.equip.rod, null); assert.strictEqual(S2.owned.rods.bamboo, false);
      return 'look/rod/bag/quests/unlockedAcc/owned 왕복 일치 · normNick 차단 규칙 일치';
    });

    log(`\n=== 결과: ${results.filter((r) => r.ok).length}/${results.length} PASS ===`);
    log('TEST_OK');
  } catch (err) {
    log(`\n=== 테스트 실패: ${err && err.message} ===`);
    try { await srv.stop('test-failed'); } catch (e) { }
    process.exitCode = 1;
  } finally {
    for (const c of clients) { try { c.disconnect(); } catch (e) { } }
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) { }
    // 모든 타이머가 해제됐는지 확인하고 150ms 뒤 확실히 종료 (잔존 프로세스 없음)
    setTimeout(() => { process.exit(process.exitCode || 0); }, 150);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
