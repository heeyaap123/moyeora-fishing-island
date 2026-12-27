/* ============================================================
   client-net.js — 모여라 낚시의 섬 · 멀티 서버 WebSocket 클라이언트 어댑터
   (v6 작업이 끝난 뒤 fishing-game/v3-src/ 에 그대로 붙여 넣어 쓰는 독립 모듈)

   · 의존성 0 · 브라우저 전역 `FishingNet` / CommonJS module.exports 둘 다 지원
   · Electron(데스크톱) 에서는 preload 가 노출한 window.fishingDesktop.serverUrl 을 우선 사용
   · 서버 세이브(멀티 전용) ↔ 게임 상태 S 매핑(stateToSave / applySaveToState) 포함

   ── v3-src 연결 위치 (v7 에서 적용 완료 · build_v3.py 가 이 파일을 번들에 함께 컴파일) ──
   0) v7: 58_multi.js 가 FishingNet 을 감싸 접속/렌더/접속자·대회·거래 UI 를 담당 (솔로에서는 전혀 호출 안 함)
   2) 40_game.js  writeSave(slot==='multi') → net.saveNow(S) · 기본 자동 저장 30분(SAVE_INTERVAL)과 동일
   3) 60_main.js  enterGame(slot==='multi'): net.connect({nick:S.nick, look:lookFromState(S), token}) → welcome.save 를 applySaveToState(welcome.save, S) 로 반영
   4) 40_game.js  updatePlayer(): net.move(p.x, p.y, p.dir, p.moving)   (어댑터가 80ms 스로틀)
   5) 50_ui.js    sendBubble(text): if (S.slot==='multi') net.chat(text)
   6) 40_game.js  setHeld(i): 자랑 중이면 net.showoff(S.bag[i]), 내리면 net.showoff(null)
   7) 40_game.js  pickFlopped(): fl.grade==='legend' 이면 net.legendAnnounce({sp, cm, kg})
   8) 40_game.js  travelToIsland(i): net.travelTo(i) · 55_modals.js 카드/악세사리 변경 후 net.setLook(lookFromState(S))
   9) 60_main.js  renderWorld(): net.others 를 Y-sort 엔츠에 넣어 친구 캐릭터·이름표·말풍선·자랑 물고기 그리기
   10) 55_modals.js renderMultiModal() → net.connect() · 거래 UI 는 net.tradeRequest/Accept/Update/Confirm/Cancel
   ───────────────────────────────────────────────────────────── */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FishingNet = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PROTOCOL = 1;
  const ISLANDS = [
    { id: 0, name: '산호초 섬' },
    { id: 1, name: '열대 바다 섬' },
    { id: 2, name: '안개 낀 바위섬' },
    { id: 3, name: '신비로운 호수 섬' },
  ];
  const DIRS = ['down', 'right', 'up', 'left'];
  const DEFAULT_CHAT_MAX = 48;

  /* ---------------- 토큰 저장소 (기본: localStorage / Node: 메모리) ---------------- */
  function defaultTokenStore() {
    const mem = new Map();
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        return {
          get: (k) => { try { return localStorage.getItem(k) || null; } catch (e) { return mem.get(k) || null; } },
          set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { mem.set(k, v); } },
          remove: (k) => { try { localStorage.removeItem(k); } catch (e) { mem.delete(k); } },
        };
      }
    } catch (e) { /* file:// 등 */ }
    return { get: (k) => mem.get(k) || null, set: (k, v) => { mem.set(k, v); }, remove: (k) => { mem.delete(k); } };
  }
  function tokenKey(nick) { return 'moyeora-multi-token:' + String(nick || '').normalize('NFC').trim().toLowerCase(); }

  /* ---------------- 닉네임 정규화 (서버와 동일 규칙) ---------------- */
  function normNick(raw) {
    if (typeof raw !== 'string') return null;
    let s = raw.normalize('NFC').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').trim().replace(/\s+/g, ' ');
    if (s.length < 1 || s.length > 10) return null;
    if (/[<>{}[\]\\|`^"']/.test(s)) return null;
    return s;
  }

  /* ---------------- 게임 상태 S ↔ 서버 세이브 매핑 ---------------- */
  function lookFromState(S) {
    const L = (S && S.look) || {};
    const eq = (S && S.equip) || {};
    return {
      gender: L.gender === 'f' ? 'f' : 'm', hair: L.hair | 0, outfit: L.outfit || 'base', hat: L.hat || null,
      bracelet: eq.bracelet || null, necklace: eq.necklace || null,
    };
  }

  /** v3 40_game.js 의 S → 서버 세이브 스키마 (서버가 다시 검증·정규화함) */
  function stateToSave(S) {
    if (!S) return null;
    const cap = S.bagCapacity || 5;
    const bag = Array.isArray(S.bag) ? S.bag : [];
    const items = new Array(cap).fill(null);
    for (let i = 0; i < Math.min(cap, bag.length); i++) items[i] = bag[i] ? Object.assign({}, bag[i]) : null;
    const stats = Object.assign({}, S.counters || {});
    stats.playTime = Math.round(S.playTime || 0);
    return {
      look: lookFromState(S),
      gold: S.coins | 0,
      island: S.island | 0,
      unlockedIslands: Array.isArray(S.unlockedIslands) ? S.unlockedIslands.map(Boolean) : [true, false, false, false],
      rod: (S.equip && S.equip.rod) || null,
      bait: (S.equip && S.equip.bait) || null,
      baitStock: Object.assign({ basic: 0, mid: 0, high: 0, golden: 0 }, S.baitStock || {}),
      bagCap: cap,
      items,
      dex: S.dex ? Object.assign({}, S.dex) : {},
      quests: S.quests ? Object.assign({}, S.quests) : {},
      achievements: S.ach ? Object.assign({}, S.ach) : {},
      unlockedAcc: Array.isArray(S.unlockedAcc) ? S.unlockedAcc.slice() : [],
      unlockedSets: S.unlockedSets ? Object.assign({}, S.unlockedSets) : {},
      stats,
      owned: S.owned ? { rods: Object.assign({}, S.owned.rods || {}), bags: Object.assign({}, S.owned.bags || {}), clothes: Object.assign({}, S.owned.clothes || {}) } : undefined,
    };
  }

  /** 서버 세이브 → v3 S 에 반영 (멀티 이어하기 · welcome 직후) */
  function applySaveToState(save, S) {
    if (!save || !S) return S;
    const L = save.look || {};
    S.coins = save.gold;
    S.look = { v: 3, gender: L.gender === 'f' ? 'f' : 'm', hair: L.hair | 0, outfit: L.outfit || 'base', hat: L.hat || null };
    S.equip = Object.assign({ rod: null, bait: null, bracelet: null, necklace: null }, S.equip || {}, {
      rod: save.rod || null, bait: save.bait || null, bracelet: L.bracelet || null, necklace: L.necklace || null,
    });
    S.island = save.island | 0;
    S.unlockedIslands = (save.unlockedIslands || [true, false, false, false]).slice();
    S.baitStock = Object.assign({ basic: 0, mid: 0, high: 0, golden: 0 }, save.baitStock || {});
    S.bagCapacity = save.bagCap || 5;
    S.bag = new Array(S.bagCapacity).fill(null);
    for (let i = 0; i < Math.min(save.items.length, S.bagCapacity); i++) S.bag[i] = save.items[i] ? Object.assign({}, save.items[i]) : null;
    S.dex = Object.assign({}, save.dex || {});
    S.quests = Object.assign({}, save.quests || {});
    S.ach = Object.assign({}, save.achievements || {});
    S.unlockedAcc = (save.unlockedAcc || []).slice();
    S.unlockedSets = Object.assign({}, save.unlockedSets || {});
    S.counters = Object.assign({ byGrade: { common: 0, uncommon: 0, rare: 0, legend: 0, mythic: 0 } }, S.counters || {}, save.stats || {});
    S.counters.byGrade = Object.assign({ common: 0, uncommon: 0, rare: 0, legend: 0, mythic: 0 }, (save.stats && save.stats.byGrade) || S.counters.byGrade);
    if (save.owned) {
      S.owned = Object.assign({}, S.owned || {});
      S.owned.rods = Object.assign({}, S.owned.rods || {}, save.owned.rods || {});
      S.owned.bags = Object.assign({}, S.owned.bags || {}, save.owned.bags || {});
      S.owned.clothes = Object.assign({}, S.owned.clothes || {}, save.owned.clothes || {});
    }
    return S;
  }

  /** 거래 후 서버가 내려준 holdings 스냅샷을 S 에 반영 (trade_done / trade_cancel / trade_update) */
  function applyHoldingsToState(holdings, S) {
    if (!holdings || !S) return S;
    S.coins = holdings.gold;
    S.bagCapacity = holdings.bagCap;
    S.bag = new Array(S.bagCapacity).fill(null);
    for (let i = 0; i < Math.min(holdings.items.length, S.bagCapacity); i++) S.bag[i] = holdings.items[i] ? Object.assign({}, holdings.items[i]) : null;
    S.baitStock = Object.assign({ basic: 0, mid: 0, high: 0, golden: 0 }, holdings.baitStock || {});
    if (!S.equip) S.equip = { rod: null, bait: null, bracelet: null, necklace: null };
    S.equip.rod = holdings.rod || null;
    if (holdings.ownedRods) { S.owned = Object.assign({}, S.owned || {}); S.owned.rods = Object.assign({}, holdings.ownedRods); }
    return S;
  }

  /* ---------------- 소켓 바인딩 (브라우저 WebSocket / ws 패키지 / Node 내장 WebSocket 공통) ---------------- */
  function bindSocket(ws, h) {
    const msgText = (data) => {
      if (typeof data === 'string') return data;
      if (data && typeof data.toString === 'function') return data.toString('utf8');
      return String(data);
    };
    if (typeof ws.addEventListener === 'function') {
      ws.addEventListener('open', () => h.open && h.open());
      ws.addEventListener('message', (ev) => h.message && h.message(msgText(ev && ev.data !== undefined ? ev.data : ev)));
      ws.addEventListener('close', (ev) => h.close && h.close(ev ? ev.code : 1006, ev ? ev.reason : ''));
      ws.addEventListener('error', (ev) => h.error && h.error(ev));
    } else {
      ws.on('open', () => h.open && h.open());
      ws.on('message', (data) => h.message && h.message(msgText(data)));
      ws.on('close', (code, reason) => h.close && h.close(code, reason ? reason.toString() : ''));
      ws.on('error', (err) => h.error && h.error(err));
    }
  }

  /* ============================================================
     MultiNet
     ============================================================ */
  class MultiNet {
    /**
     * @param {object} opts
     * @param {string} opts.url           예: 'wss://moyeora-fishing-island.onrender.com/ws'  (Electron 이면 window.fishingDesktop.serverUrl)
     * @param {string} opts.nick          멀티 닉네임 (1~10글자 · 계정 키)
     * @param {string} [opts.token]       저장된 세션 토큰 (없으면 서버가 새 계정 등록 + 토큰 발급)
     * @param {object} [opts.look]        {gender, hair, outfit, hat, bracelet, necklace}
     * @param {Function} [opts.WebSocket] Node 에서는 require('ws') 또는 전역 WebSocket 주입
     * @param {object} [opts.tokenStore]  {get,set,remove} 기본 localStorage
     */
    constructor(opts) {
      opts = opts || {};
      this.url = opts.url || '';
      this.nick = opts.nick || '';
      this.token = opts.token || null;
      this.look = opts.look || null;
      this.WebSocketImpl = opts.WebSocket || (typeof WebSocket !== 'undefined' ? WebSocket : null);
      this.tokenStore = opts.tokenStore !== undefined ? opts.tokenStore : defaultTokenStore();
      this.autoReconnect = opts.autoReconnect !== false;
      this.reconnectMinMs = opts.reconnectMinMs || 1000;
      this.reconnectMaxMs = opts.reconnectMaxMs || 15000;
      this.heartbeatMs = opts.heartbeatMs || 20000;
      this.moveThrottleMs = opts.moveThrottleMs == null ? 80 : opts.moveThrottleMs;
      this.pingTimeoutMs = opts.pingTimeoutMs || 0;     // 0이면 heartbeatMs*2.5 자동

      this.ws = null;
      this.status = 'idle';          // idle | connecting | joined | reconnecting | closed
      this.joined = false;
      this.you = null;               // {id, nick, token, island, ...}
      this.save = null;              // 서버 세이브 (권위 사본)
      this.others = new Map();       // pid → {id, nick, island, x, y, dir, moving, look, show, bubble}
      this.islands = ISLANDS.slice();
      this.online = 0;
      this.maxPlayers = 16;
      this.chatMax = DEFAULT_CHAT_MAX;
      this.tournament = null;
      this.trade = null;             // 열려 있는 거래 state (없으면 null)
      this.lastError = null;

      this._handlers = new Map();
      this._connectWaiters = [];
      this._saveWaiters = new Map();
      this._reqSeq = 0;
      this._joining = false;
      this._manualClose = false;
      this._rejected = false;
      this._reconnectAttempts = 0;
      this._reconnectTimer = null;
      this._heartbeatTimer = null;
      this._lastPongAt = 0;
      this._pendingMove = null;
      this._moveTimer = null;
      this._lastMoveSentAt = 0;
      this._isReconnect = false;
      // v1.1: 내 낚시 모션 상태 { fishing, bx, by, rod } (null 이면 전송 안 함 = 구버전과 동일한 move 페이로드)
      this.fishState = null;
    }

    /* ---------------- 이벤트 ---------------- */
    on(ev, fn) {
      if (!this._handlers.has(ev)) this._handlers.set(ev, new Set());
      this._handlers.get(ev).add(fn);
      return () => this.off(ev, fn);
    }
    off(ev, fn) { const s = this._handlers.get(ev); if (s) s.delete(fn); }
    _emit(ev, payload) {
      const s = this._handlers.get(ev);
      if (s) for (const fn of [...s]) { try { fn(payload); } catch (e) { if (typeof console !== 'undefined') console.error('[FishingNet] handler error (' + ev + ')', e); } }
      const all = this._handlers.get('*');
      if (all) for (const fn of [...all]) { try { fn({ ev, payload }); } catch (e) { } }
    }

    /* ---------------- 연결 ---------------- */
    connect(o) {
      o = o || {};
      if (o.url) this.url = o.url;
      if (o.nick !== undefined) this.nick = o.nick;
      if (o.look !== undefined) this.look = o.look;
      if (o.token !== undefined) this.token = o.token;
      if (!this.url && typeof window !== 'undefined' && window.fishingDesktop && window.fishingDesktop.serverUrl) this.url = window.fishingDesktop.serverUrl;
      if (!this.nick) return Promise.reject(this._mkErr('NICK_INVALID', '닉네임이 필요해요'));
      if (this.token == null && this.tokenStore) this.token = this.tokenStore.get(tokenKey(this.nick)) || null;
      this._manualClose = false; this._rejected = false;
      return new Promise((resolve, reject) => {
        this._connectWaiters.push({ resolve, reject });
        this._open();
      });
    }

    _mkErr(code, message, extra) { const e = new Error(message || code); e.code = code; if (extra) Object.assign(e, extra); return e; }

    _open() {
      if (!this.WebSocketImpl) { this._failWaiters(this._mkErr('NO_WEBSOCKET', 'WebSocket 구현이 없어요. options.WebSocket 을 넘겨 주세요')); return; }
      if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) { try { this.ws.close(); } catch (e) { } }
      this._clearHeartbeat();
      this._setStatus(this._isReconnect ? 'reconnecting' : 'connecting');
      let ws;
      try { ws = new this.WebSocketImpl(this.url); }
      catch (err) { this._failWaiters(this._mkErr('CONNECT_FAILED', err.message)); this._scheduleReconnect(); return; }
      this.ws = ws;
      bindSocket(ws, {
        open: () => {
          if (this.ws !== ws) return;
          this._joining = true;
          const joinMsg = { t: 'join', nick: this.nick, reqId: 'join' + (++this._reqSeq) };
          if (this.token) joinMsg.token = this.token;
          if (this.look) joinMsg.look = this.look;
          this._rawSend(joinMsg);
          this._emit('status', { status: this._isReconnect ? 'reconnecting' : 'connecting' });
        },
        message: (text) => { if (this.ws === ws) this._onText(text); },
        close: (code, reason) => { if (this.ws === ws) this._onClose(code, reason); },
        error: () => { /* close 가 뒤따름 */ },
      });
    }

    _rawSend(obj) { try { this.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; } }

    _setStatus(s) { this.status = s; this._emit('status', { status: s, online: this.online, maxPlayers: this.maxPlayers }); }

    _failWaiters(err) {
      const ws = this._connectWaiters; this._connectWaiters = [];
      for (const w of ws) w.reject(err);
      for (const [, w] of this._saveWaiters) { clearTimeout(w.timer); w.reject(err); }
      this._saveWaiters.clear();
    }

    _onClose(code, reason) {
      this._clearHeartbeat();
      if (this._moveTimer) { clearTimeout(this._moveTimer); this._moveTimer = null; }
      const wasJoined = this.joined;
      this.joined = false; this._joining = false;
      const info = { code, reason, wasJoined };
      this._emit('close', info);
      this._failWaiters(this._mkErr('DISCONNECTED', '서버와의 연결이 끊겼어요', { closeCode: code }));
      // 4001: 같은 계정으로 다른 곳에서 접속해 교체됨 → 재접속 금지 (핑퐁 방지)
      if (code === 4001) { this._rejected = true; this._setStatus('closed'); this._emit('error', { t: 'error', code: 'REPLACED', message: '다른 곳에서 같은 닉네임으로 접속했어요' }); return; }
      if (this._manualClose || this._rejected || !this.autoReconnect) { this._setStatus('closed'); return; }
      this._isReconnect = true;
      this._scheduleReconnect();
    }

    _scheduleReconnect() {
      if (this._reconnectTimer || this._manualClose || this._rejected) return;
      const delay = Math.min(this.reconnectMaxMs, this.reconnectMinMs * Math.pow(2, Math.min(6, this._reconnectAttempts++)));
      this._setStatus('reconnecting');
      this._emit('reconnecting', { delayMs: delay, attempt: this._reconnectAttempts });
      this._reconnectTimer = setTimeout(() => { this._reconnectTimer = null; this._open(); }, delay);
    }

    disconnect() {
      this._manualClose = true;
      this.autoReconnect = false;
      if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
      this._clearHeartbeat();
      if (this._moveTimer) { clearTimeout(this._moveTimer); this._moveTimer = null; }
      this._pendingMove = null;
      this.joined = false;
      try { if (this.ws) this.ws.close(1000, 'bye'); } catch (e) { }
      this.ws = null;
      this._setStatus('closed');
    }

    /* ---------------- 하트비트 ---------------- */
    _startHeartbeat() {
      this._clearHeartbeat();
      this._lastPongAt = Date.now();
      this._heartbeatTimer = setInterval(() => {
        if (!this.joined || !this.ws) return;
        const limit = this.pingTimeoutMs || this.heartbeatMs * 2.5;
        if (Date.now() - this._lastPongAt > limit) { try { this.ws.close(); } catch (e) { } return; }
        this._rawSend({ t: 'ping', ts: Date.now() });
      }, this.heartbeatMs);
      if (this._heartbeatTimer.unref) this._heartbeatTimer.unref();
    }
    _clearHeartbeat() { if (this._heartbeatTimer) { clearInterval(this._heartbeatTimer); this._heartbeatTimer = null; } }

    /* ---------------- 수신 처리 ---------------- */
    _onText(text) {
      let msg;
      try { msg = JSON.parse(text); } catch (e) { return; }
      if (!msg || typeof msg.t !== 'string') return;
      this._emit('raw', msg);

      switch (msg.t) {
        case 'hello':
          this._emit('hello', msg);
          return;

        case 'welcome': {
          this._joining = false;
          this._reconnectAttempts = 0;
          this.joined = true;
          this.you = msg.you;
          this.save = msg.save;
          this.token = msg.you && msg.you.token ? msg.you.token : this.token;
          if (this.token && this.tokenStore) this.tokenStore.set(tokenKey(this.nick), this.token);
          this.others = new Map((msg.players || []).map((p) => [p.id, p]));
          this.islands = msg.islands || ISLANDS;
          this.online = msg.online; this.maxPlayers = msg.maxPlayers || 16;
          this.chatMax = msg.chatMax || DEFAULT_CHAT_MAX;
          this.tournament = msg.tournament || null;
          this.trade = null;
          this.lastError = null;
          this._isReconnect = false;
          this._setStatus('joined');
          this._startHeartbeat();
          this._emit('welcome', msg);
          const ws = this._connectWaiters; this._connectWaiters = [];
          for (const w of ws) w.resolve(msg);
          return;
        }

        case 'pong': this._lastPongAt = Date.now(); this._emit('pong', msg); return;

        case 'online': this.online = msg.count; this.maxPlayers = msg.max || this.maxPlayers; this._emit('online', msg); return;

        case 'player_joined':
          if (msg.player && msg.player.id !== (this.you && this.you.id)) this.others.set(msg.player.id, msg.player);
          this._emit('player_joined', msg.player);
          return;

        case 'player_left':
          this.others.delete(msg.id);
          this._emit('player_left', msg);
          return;

        case 'move': {
          const p = this.others.get(msg.id);
          if (p) {
            p.x = msg.x; p.y = msg.y; p.dir = msg.dir; p.moving = msg.moving;
            // v1.1: 낚시 모션 상태(선택 필드) — 있으면 친구 캐릭터 낚시 렌더에 반영
            if (msg.fishing !== undefined) { p.fishing = msg.fishing; p.bx = msg.bx; p.by = msg.by; p.rod = msg.rod || null; }
          }
          this._emit('move', msg);
          return;
        }
        case 'look': {
          const p = this.others.get(msg.id);
          if (p) p.look = msg.look;
          this._emit('look', msg);
          return;
        }
        case 'chat': {
          const p = this.others.get(msg.id);
          if (p) p.bubble = { text: msg.text, until: Date.now() + 6000 };
          this._emit('chat', msg);
          return;
        }
        case 'showoff': {
          const p = this.others.get(msg.id);
          if (p) p.show = msg.show || null;
          this._emit('showoff', msg);
          return;
        }
        case 'island_set': {
          this.others = new Map((msg.players || []).map((p) => [p.id, p]));
          if (this.you) { this.you.island = msg.island; }
          if (this.save) this.save.island = msg.island;
          if (msg.tournament) this.tournament = msg.tournament;
          this._emit('island_set', msg);
          return;
        }
        case 'saved': {
          if (msg.save) this.save = msg.save;
          if (msg.reqId && this._saveWaiters.has(msg.reqId)) {
            const w = this._saveWaiters.get(msg.reqId); this._saveWaiters.delete(msg.reqId); clearTimeout(w.timer); w.resolve(msg);
          }
          this._emit('saved', msg);
          return;
        }
        case 'tournament': this.tournament = msg.state || this.tournament; this._emit('tournament', msg); return;
        case 'coins_awarded': if (this.save) this.save.gold = msg.gold; this._emit('coins_awarded', msg); return;
        case 'legend_announce': this._emit('legend_announce', msg); return;
        case 'server_shutdown': this._emit('server_shutdown', msg); return;

        case 'trade_request': this._emit('trade_request', msg); return;
        case 'trade_requested': this._emit('trade_requested', msg); return;
        case 'trade_open': this.trade = msg.state; this._emit('trade_open', msg); return;
        case 'trade_update': this.trade = msg.state; this._emit('trade_update', msg); return;
        case 'trade_confirm': this.trade = msg.state; this._emit('trade_confirm', msg); return;
        case 'trade_done': this.trade = null; this._emit('trade_done', msg); return;
        case 'trade_cancel': this.trade = null; this._emit('trade_cancel', msg); return;
        case 'trade_deny': this._emit('trade_deny', msg); return;

        case 'error': {
          this.lastError = msg;
          if (this._joining && (msg.code === 'AUTH_REQUIRED' || msg.code === 'NICK_INVALID' || msg.code === 'SERVER_FULL' || msg.code === 'ALREADY_JOINED')) {
            this._joining = false;
            this._rejected = true;
            this._failWaiters(this._mkErr(msg.code, msg.message, { nick: msg.nick }));
          }
          if (msg.reqId && this._saveWaiters.has(msg.reqId)) {
            const w = this._saveWaiters.get(msg.reqId); this._saveWaiters.delete(msg.reqId); clearTimeout(w.timer); w.reject(this._mkErr(msg.code, msg.message));
          }
          this._emit('error', msg);
          return;
        }
        default: return;
      }
    }

    /* ---------------- 송신 ---------------- */
    send(t, payload) {
      if (!this.joined || !this.ws || this.ws.readyState !== 1) return false;
      return this._rawSend(Object.assign({}, payload || {}, { t }));
    }

    /** 이동 (80ms 스로틀 · 마지막 위치는 예약 전송되어 끊김 없음)
     *  v1.1: fishState 가 있으면 move 페이로드에 fishing/bx/by/rod 를 함께 싣는다 (없으면 예전과 동일) */
    move(x, y, dir, moving, fish) {
      if (fish !== undefined) this.fishState = fish || null;
      const pm = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, dir: DIRS.includes(dir) ? dir : 'down', moving: !!moving };
      if (this.fishState) {
        pm.fishing = this.fishState.fishing || 'idle';
        pm.bx = this.fishState.bx || 0; pm.by = this.fishState.by || 0; pm.rod = this.fishState.rod || null;
      }
      this._pendingMove = pm;
      this._flushMove();
    }

    /** v1.1: 낚시 상태 전이(cast/wait/bite/mini/idle)를 가능한 즉시 전송 — 서버 최소 간격(15ms)만 지킨다 */
    setFish(fish, x, y, dir, moving) {
      this.fishState = fish || null;
      if (!this.joined || !this.ws || this.ws.readyState !== 1) return false;
      const pm = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, dir: DIRS.includes(dir) ? dir : 'down', moving: !!moving };
      if (this.fishState) {
        pm.fishing = this.fishState.fishing || 'idle';
        pm.bx = this.fishState.bx || 0; pm.by = this.fishState.by || 0; pm.rod = this.fishState.rod || null;
      }
      this._pendingMove = pm;
      const now = Date.now();
      if (now - this._lastMoveSentAt >= 16) {
        if (this._moveTimer) { clearTimeout(this._moveTimer); this._moveTimer = null; }
        this._lastMoveSentAt = now;
        this._pendingMove = null;
        return this.send('move', pm);
      }
      if (!this._moveTimer) {
        this._moveTimer = setTimeout(() => { this._moveTimer = null; this._flushMove(); }, 20);
        if (this._moveTimer.unref) this._moveTimer.unref();
      }
      return true;
    }
    _flushMove() {
      if (!this._pendingMove) return;
      const now = Date.now();
      const gap = now - this._lastMoveSentAt;
      if (gap >= this.moveThrottleMs) {
        this._lastMoveSentAt = now;
        this.send('move', this._pendingMove);
        this._pendingMove = null;
        return;
      }
      if (!this._moveTimer) {
        this._moveTimer = setTimeout(() => { this._moveTimer = null; this._flushMove(); }, this.moveThrottleMs - gap);
        if (this._moveTimer.unref) this._moveTimer.unref();
      }
    }

    /** 말풍선 채팅 (최대 48자 클램프 — 서버도 다시 클램프) */
    chat(text) {
      let s = String(text == null ? '' : text).normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
      if (!s) return false;
      s = Array.from(s).slice(0, this.chatMax || DEFAULT_CHAT_MAX).join('');
      return this.send('chat', { text: s });
    }

    /** 자랑 물고기 올리기 {sp, cm, kg} / 내리기 null */
    showoff(fish) {
      if (!fish) return this.send('showoff', { fish: null });
      const sp = fish.sp !== undefined ? fish.sp : fish.fish;
      return this.send('showoff', { fish: sp, cm: fish.cm, kg: fish.kg });
    }

    /** 전설 포획 → 4개 섬 전체 알림 */
    legendAnnounce(fish) {
      const sp = fish.sp !== undefined ? fish.sp : fish.fish;
      return this.send('legend_announce', { fish: sp, cm: fish.cm, kg: fish.kg });
    }

    setLook(look) { this.look = look; return this.send('look', { look }); }
    travelTo(island) { return this.send('island', { island: island | 0 }); }

    /** 수동 저장 (즉시 서버 저장) · S 를 넘기면 stateToSave 로 변환 */
    saveNow(S) {
      if (!this.joined) return Promise.reject(this._mkErr('NOT_CONNECTED', '서버에 연결돼 있지 않아요'));
      const save = S ? stateToSave(S) : this.save;
      const reqId = 'save' + (++this._reqSeq);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { this._saveWaiters.delete(reqId); reject(this._mkErr('SAVE_TIMEOUT', '저장 응답이 없어요')); }, 10000);
        if (timer.unref) timer.unref();
        this._saveWaiters.set(reqId, { resolve, reject, timer });
        if (!this._rawSend({ t: 'save_now', save, reqId })) { clearTimeout(timer); this._saveWaiters.delete(reqId); reject(this._mkErr('NOT_CONNECTED', '서버에 연결돼 있지 않아요')); }
      });
    }

    tournamentInfo() { return this.send('tournament', { action: 'info' }); }
    tournamentStart(durationSec, title) { return this.send('tournament', { action: 'start', durationSec, title }); }
    tournamentJoin() { return this.send('tournament', { action: 'join' }); }
    tournamentLeave() { return this.send('tournament', { action: 'leave' }); }
    tournamentCatch(fish) {
      const sp = fish.sp !== undefined ? fish.sp : fish.fish;
      return this.send('tournament', { action: 'catch', fish: sp, cm: fish.cm, kg: fish.kg });
    }

    tradeRequest(to, toNick) { return this.send('trade_request', { to, toNick }); }
    tradeAccept(tradeId) { return this.send('trade_accept', { tradeId }); }
    tradeDeny(tradeId) { return this.send('trade_deny', { tradeId }); }
    /** offer = { coins, items: [uid...], bait: [{id, qty}], rods: [rodId] } */
    tradeUpdate(tradeId, offer) { return this.send('trade_update', { tradeId, offer }); }
    tradeConfirm(tradeId) { return this.send('trade_confirm', { tradeId }); }
    tradeCancel(tradeId) { return this.send('trade_cancel', { tradeId }); }

    /** 현재 내가 참여 중인 거래에서 내 side('a'|'b') 와 상대 side 반환 */
    tradeSides(state) {
      const st = state || this.trade;
      if (!st || !this.you) return null;
      const myId = this.you.id;
      if (st.a.id === myId) return { me: 'a', other: 'b', mine: st.a, theirs: st.b };
      if (st.b.id === myId) return { me: 'b', other: 'a', mine: st.b, theirs: st.a };
      return null;
    }
  }

  function createNet(opts) { return new MultiNet(opts); }

  return {
    PROTOCOL, ISLANDS, DIRS, DEFAULT_CHAT_MAX,
    MultiNet, createNet,
    normNick, tokenKey, lookFromState, stateToSave, applySaveToState, applyHoldingsToState,
  };
});
