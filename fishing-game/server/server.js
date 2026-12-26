'use strict';
/* ============================================================
   모여라 낚시의 섬 — 16인 상시 멀티 서버 (Node.js + ws)
   server.js

   · 최대 16명 동시 접속 · 4개 섬(산호초 섬 / 열대 바다 섬 / 안개 낀 바위섬 / 신비로운 호수 섬) 방(room) 분리
   · 같은 섬끼리만 위치·방향·걷기·외형(look)·자랑 물고기·채팅 말풍선 브로드캐스트
   · 전설 포획 알림(legend_announce)은 4개 섬 전체 브로드캐스트
   · 실시간 낚시 대회(tournament) · 1:1 안전 이중 거래(trade_*) · 서버 전용 멀티 세이브(솔로와 분리)
   · HTTP: GET /health  ·  WS: /ws (또는 /)  ·  PORT / DATA_DIR / MAX_PLAYERS 환경변수
   · 우아한 종료(SIGTERM/SIGINT): 거래 에스크로 전액 복구 → dirty 계정 원자적 flush

   프로토콜 요약 (모든 메시지는 JSON { t, ... }):
     S→C  hello · welcome · saved · error · online · server_shutdown
          player_joined · player_left · move · look · chat · showoff
          legend_announce · island_set · tournament · coins_awarded
          trade_request · trade_requested · trade_open · trade_update · trade_confirm
          trade_done · trade_cancel · trade_deny
     C→S  join · move · look · island · chat · showoff · legend_announce · save_now · ping
          tournament{action:start|join|leave|catch|info}
          trade_request · trade_accept · trade_deny · trade_update · trade_confirm · trade_cancel
   ============================================================ */
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');
const D = require('./fish-data');
const S = require('./sanitize');
const { PlayerStore, accountKey } = require('./storage');

const PROTOCOL = 1;
const SERVER_NAME = 'moyeora-fishing-island-server';
const MAX_PLAYERS_HARD = 16;

const CHAT_MAX = 48;                 // 말풍선 최대 글자 수 (v3 채팅 input maxlength 와 동일)
const CHAT_BUCKET_CAP = 4;           // 순간 허용 채팅 수
const CHAT_REFILL_MS = 1500;         // 채팅 토큰 1개 회복 시간
const MOVE_MIN_GAP_MS = 15;          // 이동 메시지 최소 간격 (도배 방지)
const LEGEND_MIN_GAP_MS = 1500;      // 전설 알림 최소 간격
const TRADE_REQUEST_TTL_MS = 30_000; // 거래 요청 대기 시간
const TRADE_IDLE_MS = 5 * 60_000;    // 거래창 무응답 자동 취소
const TOURNAMENT_MIN_MS = 60_000;
const TOURNAMENT_MAX_MS = 3_600_000;
const TOURNAMENT_DEFAULT_MS = 10 * 60_000;
const TOURNAMENT_START_COOLDOWN_MS = 5_000;
const TOURNAMENT_PRIZES = [300, 150, 50];   // 1·2·3위 보상 코인
const HEARTBEAT_MS = 30_000;
const AUTO_SAVE_MS_DEFAULT = 30 * 60_000;   // 자동 저장 30분
const MAX_MSG_BYTES = 64 * 1024;
// v1.1: 멀티 낚시 모션 동기화 — move 메세지에 선택 필드(fishing/bx/by/rod)로 함께 실어 보낸다
// (필드가 없는 기존 v1 클라이언트는 그대로 동작 — 하위 호환)
const FISHING_STATES = ['idle', 'cast', 'wait', 'bite', 'mini'];
const FISHING_DEFAULT = { fishing: 'idle', bx: 0, by: 0, rod: null };
const FISH_ROD_RE = /^[a-z][a-z0-9_]{0,15}$/;

function num(v, fb) { const n = Number(v); return Number.isFinite(n) ? n : fb; }

/** move.fishing / bx / by / rod 정제 (없으면 null → 기존 규약 그대로) */
function sanitizeFishing(msg) {
  if (msg.fishing === undefined) return null;
  const fishing = FISHING_STATES.includes(msg.fishing) ? msg.fishing : 'idle';
  if (fishing === 'idle') return { fishing: 'idle', bx: 0, by: 0, rod: null };
  const bx = Number(msg.bx), by = Number(msg.by);
  const rod = (typeof msg.rod === 'string' && FISH_ROD_RE.test(msg.rod)) ? msg.rod : null;
  return {
    fishing,
    bx: Number.isFinite(bx) ? S.round2(S.clamp(bx, -500, 6000)) : 0,
    by: Number.isFinite(by) ? S.round2(S.clamp(by, -500, 6000)) : 0,
    rod,
  };
}

function createGameServer(options = {}) {
  const log = options.log || ((...a) => { if (!options.silent) console.log(new Date().toISOString(), ...a); });
  const cfg = {
    port: num(options.port, num(process.env.PORT, 8080)),
    host: options.host || process.env.HOST || '0.0.0.0',
    dataDir: options.dataDir || process.env.DATA_DIR || path.join(__dirname, 'data'),
    dataFile: options.dataFile || process.env.DATA_FILE || 'players.json',
    maxPlayers: Math.max(1, Math.min(MAX_PLAYERS_HARD, num(options.maxPlayers, num(process.env.MAX_PLAYERS, 16)))),
    autoSaveMs: Math.max(1000, num(options.autoSaveMs, num(process.env.AUTO_SAVE_MS, AUTO_SAVE_MS_DEFAULT))),
    dirtyDebounceMs: num(options.dirtyDebounceMs, num(process.env.DIRTY_DEBOUNCE_MS, 1500)),
    tournamentMs: num(options.tournamentMs, num(process.env.TOURNAMENT_MS, TOURNAMENT_DEFAULT_MS)),
    tournamentMinMs: num(options.tournamentMinMs, TOURNAMENT_MIN_MS),
    tournamentMaxMs: num(options.tournamentMaxMs, TOURNAMENT_MAX_MS),
    tradeRequestTtlMs: num(options.tradeRequestTtlMs, TRADE_REQUEST_TTL_MS),
    tradeIdleMs: num(options.tradeIdleMs, TRADE_IDLE_MS),
    heartbeatMs: num(options.heartbeatMs, HEARTBEAT_MS),
  };

  /* ============================================================
     상태
     ============================================================ */
  const store = new PlayerStore({ dir: cfg.dataDir, fileName: cfg.dataFile, debounceMs: cfg.dirtyDebounceMs, log });
  // v1.1: 기본(로컬 파일) 모드는 예전처럼 즉시 로드 · Supabase 설정 시에는 start() 에서 연결을 받기 전에 원격을 먼저 읽는다
  if (!store.supabaseEnabled) store.load();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MSG_BYTES });
  const connections = new Set();       // 소켓에 붙은 모든 연결 (입장 전 포함)
  const sessions = new Map();          // pid → conn (입장한 플레이어)
  const onlineByKey = new Map();       // accountKey → pid
  const rooms = [new Set(), new Set(), new Set(), new Set()];   // 섬 index → Set<pid>
  const trades = new Map();            // tradeId → trade
  let pidSeq = 0, tradeSeq = 0, tourSeq = 0;
  const startedAt = Date.now();
  let stopping = false;
  let lastAutoSaveAt = startedAt, autoSaveCount = 0;
  const timers = {};

  const tour = {
    status: 'idle',            // 'idle' | 'running' | 'ended'
    id: null, title: '실시간 낚시 대회', host: null,
    startedAt: 0, endsAt: 0, durationMs: 0, endedAt: 0,
    entrants: new Map(),       // pid → { id, nick }
    entries: new Map(),        // pid → { id, nick, key, island, fish, fishName, cm, kg, ts }
    winners: null,
    lastStartedAt: 0,
  };

  /* ============================================================
     기본 도우미
     ============================================================ */
  function send(conn, obj) {
    if (!conn || !conn.ws || conn.ws.readyState !== WebSocket.OPEN) return false;
    try { conn.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  function replyError(conn, code, message, reqId, extra) {
    const out = { t: 'error', code, message };
    if (reqId !== undefined && reqId !== null) out.reqId = reqId;
    if (extra) Object.assign(out, extra);
    send(conn, out);
  }
  function roomBroadcast(island, msg, exceptId) {
    const raw = JSON.stringify(msg);
    for (const pid of rooms[island] || []) {
      if (pid === exceptId) continue;
      const c = sessions.get(pid);
      if (c && c.ws.readyState === WebSocket.OPEN) { try { c.ws.send(raw); } catch (e) { } }
    }
  }
  function globalBroadcast(msg, exceptId) {
    const raw = JSON.stringify(msg);
    for (const c of sessions.values()) {
      if (c.id === exceptId) continue;
      if (c.ws.readyState === WebSocket.OPEN) { try { c.ws.send(raw); } catch (e) { } }
    }
  }
  function liveBubble(c) { return (c.bubble && c.bubble.until > Date.now()) ? c.bubble.text : null; }
  function pub(c) {
    const f = c.fish || FISHING_DEFAULT;
    return {
      id: c.id, nick: c.nick, island: c.island,
      x: S.round2(c.x), y: S.round2(c.y), dir: c.dir, moving: !!c.moving,
      look: c.rec.save.look, show: c.show || null, bubble: liveBubble(c),
      fishing: f.fishing || 'idle', bx: S.round2(f.bx || 0), by: S.round2(f.by || 0), rod: f.rod || null,
    };
  }
  function roomPlayers(island, exceptId) {
    const out = [];
    for (const pid of rooms[island]) { const c = sessions.get(pid); if (c && pid !== exceptId) out.push(pub(c)); }
    return out;
  }
  function broadcastOnline() { globalBroadcast({ t: 'online', count: sessions.size, max: cfg.maxPlayers }); }
  function hashToken(t) { return crypto.createHash('sha256').update(String(t)).digest('hex'); }
  function safeEqualHex(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  }
  function flushAsync(why) {
    store.flush().then((r) => { if (r && r.ok === false) log(`[save] flush 실패 (${why}): ${r.error || ''}`); }).catch(() => { });
  }
  function markSaveDirty(conn) { store.markDirty(conn.key); conn.rec.updatedAt = Date.now(); }

  /* ============================================================
     입장 / 퇴장
     ============================================================ */
  function handleJoin(conn, msg) {
    if (conn.joined) return replyError(conn, 'ALREADY_JOINED', '이미 입장한 상태예요', msg.reqId);
    const nick = S.normNick(msg.nick);
    if (!nick) return replyError(conn, 'NICK_INVALID', '닉네임은 1~10글자여야 하고 < > 따옴표 같은 문자는 쓸 수 없어요', msg.reqId);
    const key = accountKey(nick);
    const existing = store.get(key);

    // 1) 기존 계정 → 세션 토큰 검증 (닉네임 도용 방지)
    if (existing) {
      const tok = typeof msg.token === 'string' ? msg.token : '';
      if (!tok || !existing.tokenHash || !safeEqualHex(hashToken(tok), existing.tokenHash)) {
        return replyError(conn, 'AUTH_REQUIRED', `'${nick}' 닉네임은 이미 등록돼 있어요. 이 닉네임으로 이어서 하려면 세션 토큰이 필요해요.`, msg.reqId, { nick });
      }
      // 2) 같은 계정이 이미 접속 중이면 기존 연결을 정리(거래 복구 포함)하고 새 연결로 교체
      const oldPid = onlineByKey.get(key);
      if (oldPid && sessions.has(oldPid)) {
        const old = sessions.get(oldPid);
        leaveRoom(old, 'replaced');
        try { old.ws.close(4001, 'replaced'); } catch (e) { }
      }
    }

    // 3) 정원 확인 (최대 16명)
    if (sessions.size >= cfg.maxPlayers) {
      return replyError(conn, 'SERVER_FULL', `서버 정원(${cfg.maxPlayers}명)이 가득 찼어요. 잠시 후 다시 시도해 주세요.`, msg.reqId);
    }

    // 4) 새 계정 등록 or 기존 계정 이어하기
    const now = Date.now();
    let rec, token, fresh = false;
    if (existing) {
      rec = existing; token = msg.token;
      rec.nick = nick; rec.lastSeenAt = now;
    } else {
      fresh = true;
      token = crypto.randomBytes(24).toString('hex');
      const save = S.makeNewSave(msg.look);
      rec = { v: 1, key, nick, tokenHash: hashToken(token), createdAt: now, updatedAt: now, lastSeenAt: now, save };
      store.set(key, rec);
      store.markDirty(key);
    }
    const save = rec.save;

    conn.joined = true;
    conn.id = ++pidSeq;
    conn.nick = nick;
    conn.key = key;
    conn.rec = rec;
    conn.token = token;
    conn.island = (save.island >= 0 && save.island <= 3) ? save.island : 0;
    conn.x = S.clamp(S.toNum(msg.x, 0), -500, 6000);
    conn.y = S.clamp(S.toNum(msg.y, 0), -500, 6000);
    conn.dir = S.DIRS.includes(msg.dir) ? msg.dir : 'down';
    conn.moving = false; conn.show = null; conn.bubble = null;
    conn.fish = Object.assign({}, FISHING_DEFAULT);
    conn.joinedAt = now; conn.lastMoveAt = 0; conn.lastLegendAt = 0;
    conn.chatTokens = CHAT_BUCKET_CAP; conn.chatRefillAt = now;
    conn.tradeId = null;

    sessions.set(conn.id, conn);
    onlineByKey.set(key, conn.id);
    rooms[conn.island].add(conn.id);

    send(conn, {
      t: 'welcome', protocol: PROTOCOL, serverTime: now,
      you: { id: conn.id, nick, token, fresh, island: conn.island, x: S.round2(conn.x), y: S.round2(conn.y), dir: conn.dir, look: save.look },
      save, players: roomPlayers(conn.island, conn.id),
      online: sessions.size, maxPlayers: cfg.maxPlayers,
      islands: D.ISLANDS, chatMax: CHAT_MAX, fishCount: D.FISH_TABLE.length,
      tournament: tournamentState(), reqId: msg.reqId,
    });
    roomBroadcast(conn.island, { t: 'player_joined', player: pub(conn) }, conn.id);
    broadcastOnline();
    store.markDirty(key);
    if (fresh) flushAsync('register');
    log(`[join] ${nick} (#${conn.id}) → ${D.ISLAND_NAMES[conn.island]} ${fresh ? '(new account)' : '(returning)'} · online ${sessions.size}/${cfg.maxPlayers}`);
  }

  /** 연결이 끊기거나 교체될 때: 거래 복구 → 대회 정리 → 방 제거 → 즉시 저장 */
  function leaveRoom(conn, reason) {
    if (!conn.joined) return;
    conn.joined = false;

    // 1) 진행 중이던 거래 전부 안전하게 취소 + 양쪽 에스크로 100% 복구
    if (conn.tradeId) { const tr = trades.get(conn.tradeId); if (tr) cancelTradeInternal(tr, reason === 'replaced' ? 'disconnect' : reason, conn.id); }
    for (const tr of [...trades.values()]) {
      if (tr.status === 'pending' && (tr.a === conn.id || tr.b === conn.id)) cancelTradeInternal(tr, reason, conn.id);
    }

    // 2) 대회 참가자 정리 (이미 제출한 기록은 유지 → 상금 수령 가능)
    if (tour.entrants.delete(conn.id)) {
      if (tour.status === 'running') globalBroadcast({ t: 'tournament', event: 'left', id: conn.id, nick: conn.nick, reason, state: tournamentState() });
    }

    // 3) 방에서 즉시 제거 + 같은 섬에 알림
    rooms[conn.island].delete(conn.id);
    roomBroadcast(conn.island, { t: 'player_left', id: conn.id, nick: conn.nick, reason }, conn.id);
    sessions.delete(conn.id);
    if (onlineByKey.get(conn.key) === conn.id) onlineByKey.delete(conn.key);

    // 4) 연결 끊김 즉시 저장
    try {
      conn.rec.lastSeenAt = Date.now(); conn.rec.updatedAt = Date.now();
      store.markDirty(conn.key);
      flushAsync('disconnect');
    } catch (e) { log('[leave] save error', e.message); }

    broadcastOnline();
    log(`[leave] ${conn.nick} (#${conn.id}) reason=${reason} · online ${sessions.size}/${cfg.maxPlayers}`);
  }

  /* ============================================================
     실시간 이동 · 외형 · 채팅 · 자랑 · 전설 알림 · 섬 이동 · 저장
     ============================================================ */
  function handleMove(conn, msg) {
    const now = Date.now();
    if (now - conn.lastMoveAt < MOVE_MIN_GAP_MS) return;      // 도배 방지
    conn.lastMoveAt = now;
    const x = S.clamp(S.toNum(msg.x, conn.x), -500, 6000);
    const y = S.clamp(S.toNum(msg.y, conn.y), -500, 6000);
    conn.x = x; conn.y = y;
    if (S.DIRS.includes(msg.dir)) conn.dir = msg.dir;
    conn.moving = !!msg.moving;
    const out = { t: 'move', id: conn.id, x: S.round2(x), y: S.round2(y), dir: conn.dir, moving: conn.moving };
    // v1.1: 낚시 모션 상태(선택) — 있으면 저장하고 같은 move 로 함께 방송 (다른 클라이언트는 무시 가능)
    const f = sanitizeFishing(msg);
    if (f) {
      conn.fish = f;
      out.fishing = f.fishing; out.bx = f.bx; out.by = f.by; out.rod = f.rod;
    }
    roomBroadcast(conn.island, out, conn.id);
  }

  function handleLook(conn, msg) {
    const save = conn.rec.save;
    const look = S.sanitizeLook(msg.look, save.look, save.unlockedAcc);
    save.look = look;
    markSaveDirty(conn);
    roomBroadcast(conn.island, { t: 'look', id: conn.id, look }, conn.id);
  }

  function handleChat(conn, msg) {
    if (typeof msg.text !== 'string') return;
    let text = msg.text.normalize('NFC').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').trim();
    if (!text) return;
    text = Array.from(text).slice(0, CHAT_MAX).join('');      // 최대 길이 클램프
    const now = Date.now();
    // 토큰 버킷 레이트 리밋
    const refill = Math.floor((now - conn.chatRefillAt) / CHAT_REFILL_MS);
    if (refill > 0) { conn.chatTokens = Math.min(CHAT_BUCKET_CAP, conn.chatTokens + refill); conn.chatRefillAt += refill * CHAT_REFILL_MS; }
    if (conn.chatTokens <= 0) {
      const retryInMs = Math.max(100, CHAT_REFILL_MS - (now - conn.chatRefillAt));
      return replyError(conn, 'CHAT_RATE_LIMIT', '말이 너무 빨라요! 잠깐 쉬었다 보내 주세요', msg.reqId, { retryInMs });
    }
    conn.chatTokens--;
    conn.bubble = { text, until: now + 6000 };
    roomBroadcast(conn.island, { t: 'chat', id: conn.id, nick: conn.nick, text, ts: now });
  }

  function handleShowoff(conn, msg) {
    const now = Date.now();
    // 자랑 내리기: fish:null / show:null / off:true
    if (msg.fish === null || msg.show === null || msg.off === true) {
      conn.show = null;
      roomBroadcast(conn.island, { t: 'showoff', id: conn.id, nick: conn.nick, fish: null, show: null, ts: now });
      return;
    }
    const sp = S.toInt(msg.fish !== undefined ? msg.fish : (msg.sp !== undefined ? msg.sp : msg.id), -1);
    const f = D.FISH_BY_ID.get(sp);
    if (!f) return replyError(conn, 'BAD_FISH', '없는 어종이에요', msg.reqId);
    const cm = S.round2(S.clamp(S.toNum(msg.cm, f.min), 1, S.LIMITS.cm));
    const kg = S.round2(S.clamp(S.toNum(msg.kg, 0.05), 0.01, S.LIMITS.kg));
    conn.show = { fish: sp, name: f.n, cm, kg, rarity: f.g, ts: now };
    roomBroadcast(conn.island, {
      t: 'showoff', id: conn.id, nick: conn.nick,
      fish: sp, fishName: f.n, cm, kg, rarity: f.g,   // 등급은 서버 어종 테이블 기준
      show: conn.show, ts: now,
    });
  }

  function estimatePrice(f, cm) {
    const norm = S.clamp((cm - f.min) / Math.max(1, f.max - f.min), 0, 1);
    return Math.round(f.p0 + (f.p1 - f.p0) * norm);
  }

  /** 전설 포획: 4개 섬 전체 알림 + 서버 세이브(도감·통계) 갱신 + 즉시 저장 */
  function handleLegend(conn, msg) {
    const sp = S.toInt(msg.fish !== undefined ? msg.fish : msg.sp, -1);
    const f = D.FISH_BY_ID.get(sp);
    if (!f || f.g !== 'legend' || !D.LEGEND_SPECIES.has(sp)) {
      return replyError(conn, 'NOT_LEGEND', '전설 등급 어종만 전체 알림을 보낼 수 있어요', msg.reqId);
    }
    const now = Date.now();
    if (now - conn.lastLegendAt < LEGEND_MIN_GAP_MS) return replyError(conn, 'RATE_LIMITED', '전설 알림은 잠시 후 다시 보낼 수 있어요', msg.reqId);
    const cm = S.round2(S.toNum(msg.cm, f.min));
    const kg = S.round2(S.toNum(msg.kg, 0.1));
    if (!(cm >= f.min * 0.98 && cm <= f.max * 1.02)) {
      return replyError(conn, 'BAD_CATCH', `${f.n} 크기 범위(${f.min}~${f.max}cm)를 벗어났어요`, msg.reqId);
    }
    if (!(kg > 0) || kg > 5000) return replyError(conn, 'BAD_CATCH', '무게 값이 올바르지 않아요', msg.reqId);
    conn.lastLegendAt = now;

    // 서버 세이브 기록 (도감 104종 레코드 + 통계)
    const save = conn.rec.save;
    const prev = save.dex[sp] || { count: 0, bestCm: 0, bestKg: 0, bestPrice: 0 };
    const price = estimatePrice(f, cm);
    save.dex[sp] = {
      count: prev.count + 1,
      bestCm: Math.max(prev.bestCm, cm), bestKg: Math.max(prev.bestKg, kg), bestPrice: Math.max(prev.bestPrice, price),
    };
    save.stats.caught++;
    save.stats.byGrade.legend = (save.stats.byGrade.legend || 0) + 1;
    if (!save.stats.bestCatch || cm > save.stats.bestCatch.cm) save.stats.bestCatch = { sp, cm, kg };
    save.updatedAt = now;
    markSaveDirty(conn);
    flushAsync('legend_catch');   // 전설 포획은 즉시 저장

    const out = {
      t: 'legend_announce', id: conn.id, nick: conn.nick,
      island: conn.island, islandName: D.ISLAND_NAMES[conn.island],
      fish: sp, fishName: f.n, cm, kg, rarity: 'legend', ts: now,
    };
    globalBroadcast(out);   // 4개 섬 전체에 브로드캐스트
    tournamentSubmit(conn, sp, cm, kg, false);
    log(`[legend] ${conn.nick} caught ${f.n} ${cm}cm/${kg}kg on ${D.ISLAND_NAMES[conn.island]}`);
  }

  function handleIsland(conn, msg) {
    const target = S.toInt(msg.island, -1);
    if (target < 0 || target > 3) return replyError(conn, 'BAD_ISLAND', '섬 번호가 올바르지 않아요', msg.reqId);
    const save = conn.rec.save;
    if (!save.unlockedIslands[target]) return replyError(conn, 'ISLAND_LOCKED', `${D.ISLAND_NAMES[target]} 배 표가 없어요`, msg.reqId);
    if (conn.tradeId) return replyError(conn, 'TRADE_ACTIVE', '거래 중에는 섬을 옮길 수 없어요', msg.reqId);
    for (const tr of [...trades.values()]) if (tr.status === 'pending' && (tr.a === conn.id || tr.b === conn.id)) cancelTradeInternal(tr, 'travel', conn.id);

    const from = conn.island;
    if (from !== target) {
      rooms[from].delete(conn.id);
      roomBroadcast(from, { t: 'player_left', id: conn.id, nick: conn.nick, reason: 'travel' }, conn.id);
      conn.island = target;
      rooms[target].add(conn.id);
    }
    conn.show = null;
    conn.bubble = null;
    conn.x = S.clamp(S.toNum(msg.x, 0), -500, 6000);
    conn.y = S.clamp(S.toNum(msg.y, 0), -500, 6000);
    conn.dir = S.DIRS.includes(msg.dir) ? msg.dir : 'down';
    conn.moving = false;
    conn.fish = Object.assign({}, FISHING_DEFAULT);   // v1.1: 섬을 옮기면 낚시 모션 상태 초기화
    save.island = target;
    markSaveDirty(conn);
    if (from !== target) roomBroadcast(target, { t: 'player_joined', player: pub(conn) }, conn.id);
    send(conn, { t: 'island_set', island: target, name: D.ISLAND_NAMES[target], players: roomPlayers(target, conn.id), tournament: tournamentState(), reqId: msg.reqId });
    log(`[island] ${conn.nick} ${D.ISLAND_NAMES[from]} → ${D.ISLAND_NAMES[target]}`);
  }

  function handleSaveNow(conn, msg) {
    if (conn.tradeId) return replyError(conn, 'TRADE_ACTIVE', '거래 중에는 저장할 수 없어요. 거래를 마친 뒤에 저장할게요.', msg.reqId);
    const prev = conn.rec.save;
    const next = S.sanitizeSave(msg.save, prev);
    const lookChanged = JSON.stringify(prev.look) !== JSON.stringify(next.look);
    conn.rec.save = next;
    conn.rec.updatedAt = Date.now();
    store.markDirty(conn.key);
    if (lookChanged) roomBroadcast(conn.island, { t: 'look', id: conn.id, look: next.look }, conn.id);
    if (next.island !== conn.island && next.unlockedIslands[next.island]) {
      // 저장본의 섬이 현재 방과 다르면 방도 맞춰 이동 (island 메시지를 놓친 경우 대비)
      rooms[conn.island].delete(conn.id);
      roomBroadcast(conn.island, { t: 'player_left', id: conn.id, nick: conn.nick, reason: 'travel' }, conn.id);
      conn.island = next.island;
      rooms[conn.island].add(conn.id);
      roomBroadcast(conn.island, { t: 'player_joined', player: pub(conn) }, conn.id);
      send(conn, { t: 'island_set', island: conn.island, name: D.ISLAND_NAMES[conn.island], players: roomPlayers(conn.island, conn.id), tournament: tournamentState() });
    }
    store.flush().then((r) => {
      const at = (r && r.at) || Date.now();
      send(conn, { t: 'saved', ok: true, at, reqId: msg.reqId, save: next });
      log(`[save] ${conn.nick} manual save_now (${next.gold}G · bag ${next.items.filter(Boolean).length}/${next.bagCap} · dex ${Object.keys(next.dex).length}/104)`);
    }).catch((err) => {
      replyError(conn, 'SAVE_FAILED', '저장에 실패했어요: ' + err.message, msg.reqId);
    });
  }

  /* ============================================================
     실시간 낚시 대회 (tournament)
     ============================================================ */
  function cmpCatch(a, b) { return (b.cm - a.cm) || (b.kg - a.kg) || (a.ts - b.ts); }

  function tournamentState() {
    const now = Date.now();
    const rows = [...tour.entries.values()].sort(cmpCatch).map((e, i) => ({
      rank: i + 1, id: e.id, nick: e.nick, island: e.island, islandName: D.ISLAND_NAMES[e.island],
      fish: e.fish, fishName: e.fishName, cm: e.cm, kg: e.kg, ts: e.ts,
    }));
    return {
      id: tour.id, status: tour.status, title: tour.title,
      host: tour.host, startedAt: tour.startedAt, endsAt: tour.endsAt, durationMs: tour.durationMs,
      now, remainingMs: tour.status === 'running' ? Math.max(0, tour.endsAt - now) : 0,
      entrants: [...tour.entrants.values()].map((e) => ({ id: e.id, nick: e.nick })),
      joinedCount: tour.entrants.size,
      leaderboard: rows,
      prizes: TOURNAMENT_PRIZES.slice(),
      winners: tour.winners,
    };
  }

  function tournamentSubmit(conn, sp, cm, kg, explicit) {
    const now = Date.now();
    if (tour.status !== 'running' || now >= tour.endsAt) {
      if (explicit) replyError(conn, 'TOURNAMENT_IDLE', '지금 진행 중인 대회가 없어요');
      return false;
    }
    if (!tour.entrants.has(conn.id)) {
      if (explicit) replyError(conn, 'NOT_JOINED_TOURNAMENT', '대회에 참가해야 기록이 올라가요');
      return false;
    }
    const f = D.FISH_BY_ID.get(sp);
    if (!f) { if (explicit) replyError(conn, 'BAD_FISH', '없는 어종이에요'); return false; }
    const c = S.round2(S.clamp(S.toNum(cm, f.min), 1, S.LIMITS.cm));
    const k = S.round2(S.clamp(S.toNum(kg, 0.05), 0.01, S.LIMITS.kg));
    const prev = tour.entries.get(conn.id);
    const next = { id: conn.id, nick: conn.nick, key: conn.key, island: conn.island, fish: sp, fishName: f.n, cm: c, kg: k, ts: now };
    if (prev && cmpCatch(next, prev) >= 0) {
      if (explicit) send(conn, { t: 'tournament', event: 'catch_ignored', reason: '이전 기록보다 작아요', state: tournamentState() });
      return false;
    }
    tour.entries.set(conn.id, next);
    globalBroadcast({ t: 'tournament', event: 'update', id: conn.id, nick: conn.nick, state: tournamentState() });
    return true;
  }

  function addTournamentEntrant(conn) {
    tour.entrants.set(conn.id, { id: conn.id, nick: conn.nick });
  }

  function handleTournament(conn, msg) {
    const action = msg.action || 'info';
    const now = Date.now();
    if (action === 'info' || action === 'state') {
      return send(conn, { t: 'tournament', event: 'state', state: tournamentState(), reqId: msg.reqId });
    }
    if (action === 'start') {
      if (tour.status === 'running') return replyError(conn, 'TOURNAMENT_RUNNING', '이미 낚시 대회가 진행 중이에요', msg.reqId, { state: tournamentState() });
      if (now - tour.lastStartedAt < TOURNAMENT_START_COOLDOWN_MS) return replyError(conn, 'TOURNAMENT_COOLDOWN', '방금 대회가 시작됐어요. 잠시 후 다시 시작할 수 있어요', msg.reqId);
      const durMs = Math.round(S.clamp(S.toNum(msg.durationSec, cfg.tournamentMs / 1000) * 1000, cfg.tournamentMinMs, cfg.tournamentMaxMs));
      const durSec = durMs / 1000;
      tour.status = 'running';
      tour.id = 'tour' + (++tourSeq);
      tour.title = (typeof msg.title === 'string' && msg.title.trim()) ? Array.from(msg.title.trim()).slice(0, 24).join('') : '실시간 낚시 대회';
      tour.host = { id: conn.id, nick: conn.nick };
      tour.startedAt = now; tour.durationMs = durMs; tour.endsAt = now + durMs;
      tour.entrants = new Map(); tour.entries = new Map(); tour.winners = null;
      tour.lastStartedAt = now; tour.endedAt = 0;
      addTournamentEntrant(conn);
      globalBroadcast({ t: 'tournament', event: 'started', state: tournamentState() });
      log(`[tournament] started ${tour.id} "${tour.title}" by ${conn.nick} · ${durSec}s · prizes ${TOURNAMENT_PRIZES.join('/')}`);
      return;
    }
    if (action === 'join') {
      if (tour.status !== 'running') return replyError(conn, 'TOURNAMENT_IDLE', '지금 진행 중인 대회가 없어요', msg.reqId, { state: tournamentState() });
      if (!tour.entrants.has(conn.id)) { addTournamentEntrant(conn); globalBroadcast({ t: 'tournament', event: 'joined', id: conn.id, nick: conn.nick, state: tournamentState() }); }
      else send(conn, { t: 'tournament', event: 'state', state: tournamentState(), reqId: msg.reqId });
      return;
    }
    if (action === 'leave') {
      if (tour.entrants.delete(conn.id)) globalBroadcast({ t: 'tournament', event: 'left', id: conn.id, nick: conn.nick, reason: 'leave', state: tournamentState() });
      return;
    }
    if (action === 'catch' || action === 'submit') {
      const sp = S.toInt(msg.fish !== undefined ? msg.fish : msg.sp, -1);
      tournamentSubmit(conn, sp, msg.cm, msg.kg, true);
      return;
    }
    return replyError(conn, 'BAD_ACTION', '알 수 없는 대회 동작이에요', msg.reqId);
  }

  function finishTournament() {
    const now = Date.now();
    tour.status = 'ended'; tour.endedAt = now;
    const top = [...tour.entries.values()].sort(cmpCatch).slice(0, TOURNAMENT_PRIZES.length);
    const winners = top.map((e, i) => ({
      rank: i + 1, id: e.id, nick: e.nick, island: e.island, islandName: D.ISLAND_NAMES[e.island],
      fish: e.fish, fishName: e.fishName, cm: e.cm, kg: e.kg, prize: TOURNAMENT_PRIZES[i],
    }));
    for (let i = 0; i < top.length; i++) awardCoins(top[i].key, TOURNAMENT_PRIZES[i], 'tournament');
    tour.winners = winners;
    globalBroadcast({ t: 'tournament', event: 'ended', state: tournamentState(), winners });
    flushAsync('tournament_prize');
    log(`[tournament] ended ${tour.id} · winners: ${winners.map((w) => `${w.rank}.${w.nick}(${w.fishName} ${w.cm}cm +${w.prize}G)`).join(', ') || '없음'}`);
  }

  function awardCoins(key, amount, reason) {
    if (!amount) return;
    const rec = store.get(key);
    if (!rec) return;
    rec.save.gold = S.clamp(rec.save.gold + amount, 0, S.LIMITS.gold);
    rec.save.updatedAt = Date.now(); rec.updatedAt = Date.now();
    store.markDirty(key);
    const pid = onlineByKey.get(key);
    const live = pid ? sessions.get(pid) : null;
    if (live) send(live, { t: 'coins_awarded', amount, reason, gold: rec.save.gold });
  }

  /* ============================================================
     1:1 안전 이중 거래 (에스크로 + 양쪽 확정 + 100% 롤백)
     ============================================================ */
  function pendingTradeInvolving(pid) {
    for (const tr of trades.values()) if (tr.status === 'pending' && (tr.a === pid || tr.b === pid)) return tr;
    return null;
  }

  function tradeState(tr) {
    return {
      tradeId: tr.id, status: tr.status,
      a: { id: tr.a, nick: tr.nickA, offer: S.enrichEscrow(tr.escrow[tr.a]), confirm: !!tr.confirm[tr.a] },
      b: { id: tr.b, nick: tr.nickB, offer: S.enrichEscrow(tr.escrow[tr.b]), confirm: !!tr.confirm[tr.b] },
      createdAt: tr.createdAt, openedAt: tr.openedAt || 0,
    };
  }

  function getTradeFor(conn, msg, needStatus) {
    const tr = trades.get(msg.tradeId);
    if (!tr || (tr.a !== conn.id && tr.b !== conn.id)) { replyError(conn, 'TRADE_NOT_FOUND', '진행 중인 거래가 없어요', msg.reqId); return null; }
    if (needStatus && tr.status !== needStatus) { replyError(conn, 'TRADE_STATE', '거래 상태가 올바르지 않아요', msg.reqId, { state: tradeState(tr) }); return null; }
    return tr;
  }

  function clearTradeTimer(tr) { if (tr.timer) { clearTimeout(tr.timer); tr.timer = null; } }

  function cleanupTrade(tr) {
    clearTradeTimer(tr);
    trades.delete(tr.id);
    for (const id of [tr.a, tr.b]) { const c = sessions.get(id); if (c && c.tradeId === tr.id) c.tradeId = null; }
  }

  /**
   * 거래 취소 / 거절 / 시간 초과 / 연결 끊김 → 양쪽 에스크로를 보유 현황으로 100% 복구.
   * 거래 중에는 라이브 세이브(rec.save)를 건드리지 않고 거래 전용 작업본(tr.saves)만 사용하므로,
   * 취소·끊김·서버 종료는 작업본을 버리는 것만으로 100% 원상복구된다 (크래시에도 안전).
   */
  function cancelTradeInternal(tr, reason, byPid) {
    if (!trades.has(tr.id)) return;
    const wasStatus = tr.status;
    clearTradeTimer(tr);
    trades.delete(tr.id);
    tr.saves = null;
    tr.escrow = { [tr.a]: S.emptyEscrow(), [tr.b]: S.emptyEscrow() };   // 작업본 폐기 = 잠긴 물건 전부 원위치

    if (wasStatus === 'open') {
      for (const id of [tr.a, tr.b]) {
        const c = sessions.get(id); if (!c) continue;
        if (c.tradeId === tr.id) c.tradeId = null;
      }
      for (const id of [tr.a, tr.b]) {
        const c = sessions.get(id); if (!c) continue;
        const partnerId = id === tr.a ? tr.b : tr.a;
        const partner = sessions.get(partnerId);
        send(c, {
          t: 'trade_cancel', tradeId: tr.id, reason, by: byPid || 0,
          partner: partner ? { id: partner.id, nick: partner.nick } : null,
          holdings: S.snapshotHoldings(c.rec.save),
        });
      }
      log(`[trade] ${tr.id} canceled (${reason}) — ${tr.nickA} ↔ ${tr.nickB} · 에스크로 복구 완료`);
    } else {
      for (const id of [tr.a, tr.b]) {
        const c = sessions.get(id); if (!c) continue;
        if (c.tradeId === tr.id) c.tradeId = null;
        send(c, { t: 'trade_deny', tradeId: tr.id, reason, by: byPid || 0 });
      }
    }
  }

  function handleTradeRequest(conn, msg) {
    const now = Date.now();
    let targetId = S.toInt(msg.to, -1);
    let target = sessions.get(targetId) || null;
    if (!target && typeof msg.toNick === 'string') {
      const nk = S.normNick(msg.toNick);
      const pid = nk ? onlineByKey.get(accountKey(nk)) : null;
      target = pid ? sessions.get(pid) : null;
    }
    if (!target) return replyError(conn, 'TRADE_NO_TARGET', '그 플레이어는 지금 접속해 있지 않아요', msg.reqId);
    if (target.id === conn.id) return replyError(conn, 'TRADE_SELF', '자기 자신과는 거래할 수 없어요', msg.reqId);
    if (target.island !== conn.island) return replyError(conn, 'TRADE_DIFF_ISLAND', '같은 섬에 있는 플레이어와만 거래할 수 있어요', msg.reqId);
    if (conn.tradeId) return replyError(conn, 'TRADE_BUSY', '이미 거래 중이에요', msg.reqId);
    if (target.tradeId) return replyError(conn, 'TRADE_TARGET_BUSY', `${target.nick} 님은 이미 다른 거래 중이에요`, msg.reqId);
    if (pendingTradeInvolving(conn.id)) return replyError(conn, 'TRADE_BUSY', '이미 진행 중인 거래 요청이 있어요', msg.reqId);
    if (pendingTradeInvolving(target.id)) return replyError(conn, 'TRADE_TARGET_BUSY', `${target.nick} 님에게는 이미 거래 요청이 와 있어요`, msg.reqId);

    const tr = {
      id: 'tr' + (++tradeSeq), status: 'pending',
      a: conn.id, b: target.id, nickA: conn.nick, nickB: target.nick,
      createdAt: now, openedAt: 0, lastActivityAt: now,
      escrow: { [conn.id]: S.emptyEscrow(), [target.id]: S.emptyEscrow() },
      confirm: { [conn.id]: false, [target.id]: false },
      saves: null,          // 거래 열릴 때 양쪽 라이브 세이브의 작업본 복사본
      timer: null,
    };
    tr.timer = setTimeout(() => { const t = trades.get(tr.id); if (t && t.status === 'pending') cancelTradeInternal(t, 'timeout', 0); }, cfg.tradeRequestTtlMs);
    if (tr.timer.unref) tr.timer.unref();
    trades.set(tr.id, tr);
    send(target, { t: 'trade_request', tradeId: tr.id, from: { id: conn.id, nick: conn.nick }, expiresInMs: cfg.tradeRequestTtlMs });
    send(conn, { t: 'trade_requested', tradeId: tr.id, to: { id: target.id, nick: target.nick }, expiresInMs: cfg.tradeRequestTtlMs, reqId: msg.reqId });
  }

  function handleTradeAccept(conn, msg) {
    const tr = getTradeFor(conn, msg, 'pending');
    if (!tr) return;
    if (conn.id !== tr.b) return replyError(conn, 'TRADE_NOT_TARGET', '거래 요청을 받은 사람만 수락할 수 있어요', msg.reqId);
    clearTradeTimer(tr);
    tr.status = 'open'; tr.openedAt = Date.now(); tr.lastActivityAt = Date.now();
    const a = sessions.get(tr.a), b = sessions.get(tr.b);
    if (!a || !b) { cancelTradeInternal(tr, 'disconnect', 0); return; }
    a.tradeId = tr.id; b.tradeId = tr.id;
    // 거래 전용 작업본: 라이브 세이브는 건드리지 않는다 (취소·끊김·크래시 시 자동 원상태)
    tr.saves = { [tr.a]: structuredClone(a.rec.save), [tr.b]: structuredClone(b.rec.save) };
    const st = tradeState(tr);
    send(a, { t: 'trade_open', tradeId: tr.id, state: st, holdings: S.snapshotHoldings(a.rec.save) });
    send(b, { t: 'trade_open', tradeId: tr.id, state: st, holdings: S.snapshotHoldings(b.rec.save), reqId: msg.reqId });
    log(`[trade] ${tr.id} opened — ${tr.nickA} ↔ ${tr.nickB}`);
  }

  function handleTradeDeny(conn, msg) {
    const tr = getTradeFor(conn, msg, 'pending');
    if (!tr) return;
    if (conn.id !== tr.b) return replyError(conn, 'TRADE_NOT_TARGET', '거래 요청을 받은 사람만 거절할 수 있어요', msg.reqId);
    cancelTradeInternal(tr, 'declined', conn.id);
  }

  function handleTradeUpdate(conn, msg) {
    const tr = getTradeFor(conn, msg, 'open');
    if (!tr) return;
    const save = tr.saves[conn.id];                          // 거래 전용 작업본만 편집
    const backup = structuredClone(save);
    S.releaseEscrow(save, tr.escrow[conn.id]);               // 기존 에스크로 먼저 복구
    const res = S.buildEscrow(save, msg.offer);               // 새 제안 검증 + 에스크로 이동
    if (!res.ok) {
      tr.saves[conn.id] = backup;                             // 실패 → 원래 제안 그대로
      return replyError(conn, 'TRADE_INVALID', res.error, msg.reqId, { state: tradeState(tr), holdings: S.snapshotHoldings(backup) });
    }
    tr.escrow[conn.id] = res.escrow;
    // 품목/금액이 바뀌면 양쪽 '거래 완료' 체크 자동 해제 (사기 방지)
    tr.confirm = { [tr.a]: false, [tr.b]: false };
    tr.lastActivityAt = Date.now();
    const st = tradeState(tr);
    const side = conn.id === tr.a ? 'a' : 'b';
    const a = sessions.get(tr.a), b = sessions.get(tr.b);
    send(a, { t: 'trade_update', tradeId: tr.id, from: conn.id, side, state: st, holdings: S.snapshotHoldings(tr.saves[tr.a]), reqId: a.id === conn.id ? msg.reqId : undefined });
    send(b, { t: 'trade_update', tradeId: tr.id, from: conn.id, side, state: st, holdings: S.snapshotHoldings(tr.saves[tr.b]), reqId: b.id === conn.id ? msg.reqId : undefined });
  }

  function handleTradeConfirm(conn, msg) {
    const tr = getTradeFor(conn, msg, 'open');
    if (!tr) return;
    const otherId = conn.id === tr.a ? tr.b : tr.a;
    const other = sessions.get(otherId);
    if (!other) { cancelTradeInternal(tr, 'disconnect', otherId); return; }
    // 확정 전 공간 검증: 내가 상대 물건을 받을 칸 + 상대가 내 물건을 받을 칸 (거래 작업본 기준)
    const cMe = S.canReceive(tr.saves[conn.id], tr.escrow[otherId]);
    if (!cMe.ok) return replyError(conn, 'TRADE_BAG_FULL', cMe.error, msg.reqId, { state: tradeState(tr) });
    const cOther = S.canReceive(tr.saves[otherId], tr.escrow[conn.id]);
    if (!cOther.ok) return replyError(conn, 'TRADE_BAG_FULL', `${other.nick} 님 쪽: ${cOther.error} — 가방을 비운 뒤 다시 확정해 주세요`, msg.reqId, { state: tradeState(tr) });

    tr.confirm[conn.id] = true;
    tr.lastActivityAt = Date.now();
    const st = tradeState(tr);
    const sa = sessions.get(tr.a), sb = sessions.get(tr.b);
    send(sa, { t: 'trade_confirm', tradeId: tr.id, from: conn.id, state: st, reqId: sa.id === conn.id ? msg.reqId : undefined });
    send(sb, { t: 'trade_confirm', tradeId: tr.id, from: conn.id, state: st, reqId: sb.id === conn.id ? msg.reqId : undefined });
    if (tr.confirm[tr.a] && tr.confirm[tr.b]) commitTrade(tr);
  }

  /** 양쪽 확정 완료 → 서버 원자적 스와프 (작업본에 수령 반영 → 라이브 세이브 교체 → 즉시 저장 · 예외 시 롤백) */
  function commitTrade(tr) {
    const a = sessions.get(tr.a), b = sessions.get(tr.b);
    if (!a || !b) return cancelTradeInternal(tr, 'disconnect', 0);
    const snapA = structuredClone(a.rec.save), snapB = structuredClone(b.rec.save);
    try {
      const escA = tr.escrow[tr.a], escB = tr.escrow[tr.b];
      const sentA = S.enrichEscrow(escA), sentB = S.enrichEscrow(escB);
      const finalA = tr.saves[tr.a], finalB = tr.saves[tr.b];
      S.acceptEscrow(finalA, escB);     // A 가 B 의 에스크로를 받음
      S.acceptEscrow(finalB, escA);     // B 가 A 의 에스크로를 받음
      finalA.updatedAt = Date.now(); finalB.updatedAt = Date.now();
      a.rec.save = finalA; b.rec.save = finalB;   // 원자적 교체 (같은 틱 안에서 둘 다)
      a.rec.updatedAt = Date.now(); b.rec.updatedAt = Date.now();
      cleanupTrade(tr);
      tr.saves = null; tr.escrow = { [tr.a]: S.emptyEscrow(), [tr.b]: S.emptyEscrow() };
      store.markDirty(a.key); store.markDirty(b.key);
      store.flush().catch(() => { });
      send(a, { t: 'trade_done', tradeId: tr.id, partner: { id: b.id, nick: b.nick }, sent: sentA, received: sentB, holdings: S.snapshotHoldings(a.rec.save), gold: a.rec.save.gold });
      send(b, { t: 'trade_done', tradeId: tr.id, partner: { id: a.id, nick: a.nick }, sent: sentB, received: sentA, holdings: S.snapshotHoldings(b.rec.save), gold: b.rec.save.gold });
      log(`[trade] ${tr.id} DONE — ${tr.nickA} sent ${sentA.coins}G+${sentA.items.length}item+${sentA.bait.reduce((s, x) => s + x.qty, 0)}bait ↔ ${tr.nickB} sent ${sentB.coins}G+${sentB.items.length}item+${sentB.bait.reduce((s, x) => s + x.qty, 0)}bait`);
    } catch (err) {
      // 예외 시 100% 롤백: 양쪽 라이브 세이브 원상복구 후 거래 취소 처리
      log(`[trade] ${tr.id} commit 오류 → 롤백: ${err.stack || err.message}`);
      a.rec.save = snapA; b.rec.save = snapB;
      cancelTradeInternal(tr, 'error', 0);
    }
  }

  function handleTradeCancel(conn, msg) {
    const tr = trades.get(msg.tradeId);
    if (!tr || (tr.a !== conn.id && tr.b !== conn.id)) return replyError(conn, 'TRADE_NOT_FOUND', '진행 중인 거래가 없어요', msg.reqId);
    if (tr.status !== 'open' && tr.status !== 'pending') return;
    cancelTradeInternal(tr, 'canceled', conn.id);
  }

  /* ============================================================
     메시지 디스패치
     ============================================================ */
  function handleMessage(conn, msg) {
    switch (msg.t) {
      case 'ping': return send(conn, { t: 'pong', ts: msg.ts, serverTime: Date.now(), reqId: msg.reqId });
      case 'join': return handleJoin(conn, msg);
    }
    if (!conn.joined) return replyError(conn, 'NOT_JOINED', '먼저 join 메시지로 입장해 주세요', msg.reqId);
    switch (msg.t) {
      case 'move': return handleMove(conn, msg);
      case 'look': return handleLook(conn, msg);
      case 'chat': return handleChat(conn, msg);
      case 'showoff': return handleShowoff(conn, msg);
      case 'legend_announce': return handleLegend(conn, msg);
      case 'island': return handleIsland(conn, msg);
      case 'save_now': return handleSaveNow(conn, msg);
      case 'tournament': return handleTournament(conn, msg);
      case 'trade_request': return handleTradeRequest(conn, msg);
      case 'trade_accept': return handleTradeAccept(conn, msg);
      case 'trade_deny': return handleTradeDeny(conn, msg);
      case 'trade_update': return handleTradeUpdate(conn, msg);
      case 'trade_confirm': return handleTradeConfirm(conn, msg);
      case 'trade_cancel': return handleTradeCancel(conn, msg);
      default: return replyError(conn, 'UNKNOWN_TYPE', `알 수 없는 메시지 형식이에요: ${String(msg.t).slice(0, 24)}`, msg.reqId);
    }
  }

  /* ============================================================
     1초 틱: 대회 종료 판정 · 거래 무응답 정리
     ============================================================ */
  function tick() {
    const now = Date.now();
    try {
      if (tour.status === 'running' && now >= tour.endsAt) finishTournament();
      for (const tr of [...trades.values()]) {
        if (tr.status === 'open' && now - tr.lastActivityAt > cfg.tradeIdleMs) cancelTradeInternal(tr, 'idle_timeout', 0);
      }
    } catch (err) { log('[tick] error', err.message); }
  }

  function heartbeat() {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) { try { ws.terminate(); } catch (e) { } continue; }
      ws.isAlive = false;
      try { ws.ping(); } catch (e) { }
    }
  }

  function autoSaveTick() {
    const dirtyN = store.dirty.size;
    lastAutoSaveAt = Date.now(); autoSaveCount++;
    store.flush().then((r) => {
      log(`[autosave] 30분 자동 저장 #${autoSaveCount} — dirty ${dirtyN}건 → ${r.written}계정 (${r.bytes}B)`);
    }).catch((err) => log('[autosave] 실패', err.message));
  }

  /* ============================================================
     HTTP (/health, /) + WebSocket 업그레이드
     ============================================================ */
  function healthPayload() {
    const now = Date.now();
    const openTrades = [...trades.values()].filter((t) => t.status === 'open').length;
    const pendingTrades = [...trades.values()].filter((t) => t.status === 'pending').length;
    const st = store.stats(); delete st.dir;
    return {
      ok: true, status: 'ok', name: SERVER_NAME, protocol: PROTOCOL,
      time: now, uptimeSec: Math.round((now - startedAt) / 1000),
      maxPlayers: cfg.maxPlayers,
      players: { online: sessions.size, max: cfg.maxPlayers, byIsland: rooms.map((r) => r.size) },
      islands: D.ISLANDS.map((i, idx) => ({ id: i.id, name: i.name, online: rooms[idx].size })),
      tournament: { status: tour.status, id: tour.id, remainingMs: tour.status === 'running' ? Math.max(0, tour.endsAt - now) : 0, entrants: tour.entrants.size, entries: tour.entries.size },
      trades: { open: openTrades, pending: pendingTrades },
      storage: st,
      autosave: { intervalMs: cfg.autoSaveMs, lastAt: lastAutoSaveAt, count: autoSaveCount },
      limits: { chatMax: CHAT_MAX, maxPlayersHard: MAX_PLAYERS_HARD, tradeRequestTtlMs: cfg.tradeRequestTtlMs, tradeIdleMs: cfg.tradeIdleMs },
      fishCount: D.FISH_TABLE.length,
      memoryMb: Math.round((process.memoryUsage().rss / 1048576) * 10) / 10,
    };
  }

  function sendJson(res, code, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(body);
  }

  const httpServer = http.createServer((req, res) => {
    let pathname = '/';
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (e) { }
    if (req.method === 'GET' && pathname === '/health') return sendJson(res, 200, healthPayload());
    if (req.method === 'GET' && (pathname === '/' || pathname === '/info')) {
      return sendJson(res, 200, {
        ok: true, name: SERVER_NAME, protocol: PROTOCOL, ws: '/ws', health: '/health',
        islands: D.ISLAND_NAMES, maxPlayers: cfg.maxPlayers, fishCount: D.FISH_TABLE.length,
        online: sessions.size,
      });
    }
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,OPTIONS' }); return res.end(); }
    return sendJson(res, 404, { ok: false, error: 'not_found' });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '/';
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (e) { }
    if (stopping || (pathname !== '/ws' && pathname !== '/')) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws, req) => {
    ws.isAlive = true;
    const conn = {
      ws, joined: false, id: 0, nick: null, key: null, rec: null,
      island: 0, x: 0, y: 0, dir: 'down', moving: false, show: null, bubble: null,
      joinedAt: Date.now(), lastMoveAt: 0, lastLegendAt: 0,
      chatTokens: CHAT_BUCKET_CAP, chatRefillAt: Date.now(), tradeId: null,
      remote: (req && req.socket && req.socket.remoteAddress) || '',
    };
    connections.add(conn);

    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (data, isBinary) => {
      if (isBinary || stopping) return;
      const text = data.toString('utf8');
      if (text.length > MAX_MSG_BYTES) return replyError(conn, 'TOO_LARGE', '메시지가 너무 커요');
      let msg;
      try { msg = JSON.parse(text); } catch (e) { return replyError(conn, 'BAD_JSON', 'JSON 형식이 아니에요'); }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return replyError(conn, 'BAD_MESSAGE', 't 필드가 필요해요');
      try { handleMessage(conn, msg); }
      catch (err) { log(`[ws] handler error t=${msg.t}: ${err.stack || err.message}`); replyError(conn, 'SERVER_ERROR', '서버에서 처리하지 못했어요', msg.reqId); }
    });
    ws.on('close', () => {
      try { leaveRoom(conn, 'disconnect'); } catch (err) { log('[ws] close cleanup error', err.message); }
      connections.delete(conn);
    });
    ws.on('error', () => { /* close 이벤트가 뒤따라 정리됨 */ });

    send(conn, {
      t: 'hello', protocol: PROTOCOL, serverTime: Date.now(), online: sessions.size,
      maxPlayers: cfg.maxPlayers, islands: D.ISLANDS, fishCount: D.FISH_TABLE.length, chatMax: CHAT_MAX,
    });
  });

  /* ============================================================
     시작 / 종료
     ============================================================ */
  async function start() {
    // v1.1: Supabase 설정 시 — 포트를 열기 전에 원격 저장소를 먼저 불러온다 (실패하면 로컬 캐시로 폴백)
    if (store.supabaseEnabled && !store.loaded) {
      const r = await store.loadRemote();
      if (!r || !r.ok) store.load();
    }
    return new Promise((resolve, reject) => {
      const onErr = (err) => reject(err);
      httpServer.once('error', onErr);
      httpServer.listen(cfg.port, cfg.host, () => {
        httpServer.removeListener('error', onErr);
        const addr = httpServer.address();
        timers.tick = setInterval(tick, 1000);
        timers.heartbeat = setInterval(heartbeat, cfg.heartbeatMs);
        timers.autosave = setInterval(autoSaveTick, cfg.autoSaveMs);
        for (const t of Object.values(timers)) if (t.unref) t.unref();
        const port = addr.port;
        log(`[server] ${SERVER_NAME} v1 listening on http://${cfg.host}:${port}  ·  ws://<host>:${port}/ws  ·  /health  ·  max ${cfg.maxPlayers} players · ${D.FISH_TABLE.length} fish · data ${path.basename(store.file)} · storage ${store.supabaseEnabled ? 'supabase' : 'file'}`);
        resolve({ port, host: cfg.host, url: `ws://127.0.0.1:${port}/ws`, healthUrl: `http://127.0.0.1:${port}/health` });
      });
    });
  }

  async function stop(reason = 'shutdown') {
    if (stopping) return;
    stopping = true;
    for (const t of Object.values(timers)) clearInterval(t);
    try {
      // 진행 중인 모든 거래 안전 취소 + 에스크로 100% 복구
      for (const tr of [...trades.values()]) cancelTradeInternal(tr, 'shutdown', 0);
      for (const conn of [...connections]) {
        send(conn, { t: 'server_shutdown', reason, message: '서버가 곧 재시작돼요. 잠시 후 자동으로 다시 연결돼요.' });
        try { leaveRoom(conn, 'shutdown'); } catch (e) { }
        try { conn.ws.close(1012, 'server restart'); } catch (e) { }
      }
      await new Promise((res) => { try { wss.close(() => res()); } catch (e) { res(); } setTimeout(res, 500); });
      for (const ws of wss.clients) { try { ws.terminate(); } catch (e) { } }
      await new Promise((res) => { try { httpServer.close(() => res()); } catch (e) { res(); } setTimeout(res, 500); });
      await store.flush(true).catch(() => { });
      store.flushSync();
      log(`[server] stopped cleanly (${reason}) · accounts ${store.size} · flushed ${store.dirty.size === 0 ? 'ok' : 'pending'}`);
    } catch (err) {
      log('[server] stop error', err.message);
      store.flushSync();
    }
  }

  return {
    cfg, store, start, stop, httpServer, wss,
    get port() { const a = httpServer.address(); return a ? a.port : 0; },
    health: healthPayload,
    tournamentState,
    stats() {
      return {
        online: sessions.size, accounts: store.size, rooms: rooms.map((r) => r.size),
        trades: trades.size, tournament: tour.status,
      };
    },
  };
}

module.exports = { createGameServer, PROTOCOL, SERVER_NAME, CHAT_MAX };

/* ============================================================
   직접 실행: node server.js  (Render / Railway / Fly.io / 로컬 공통)
   ============================================================ */
if (require.main === module) {
  const srv = createGameServer();
  let shuttingDown = false;
  const shutdown = (sig) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] ${sig} 수신 → 우아한 종료 시작`);
    const force = setTimeout(() => { console.error('[server] 강제 종료'); try { srv.store.flushSync(); } catch (e) { } process.exit(1); }, 8000);
    force.unref();
    srv.stop(sig).then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  srv.start().catch((err) => { console.error('[server] 시작 실패:', err.message); process.exit(1); });
}
