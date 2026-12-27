/* ============================================================
   58_multi — 실시간 멀티(WebSocket · FishingNet) 연동 (v7)
   · 타이틀 '멀티 게임' → 서버 접속(welcome.save → applySaveToState)
   · 같은 섬 친구 렌더링(외형·이름표·말풍선·자랑 물고기) · 이동/섬이동 동기화
   · 접속자 / 낚시 대회 / 1:1 안전 거래 UI · 전설 포획 4개 섬 전체 알림
   · 솔로(slot==='solo')에서는 어떤 함수도 서버를 건드리지 않는다
   ============================================================ */
const DEFAULT_SERVER_URL = 'wss://moyeora-fishing-island-server.onrender.com/ws';
const MULTI_NICK_KEY = 'moyeora-v3-multi-nick';
const MULTI_SRV_KEY = 'moyeora-v3-multi-server';
const ONLINE_TAB = { cur: 'players' };     // 'players' | 'tour'
const TOUR_DUR_KEY = 'moyeora-v3-tour-dur';
const TOUR_PRIZE_TXT = '🥇 300G · 🥈 150G · 🥉 50G';

let net = null;              // 현재 멀티 세션의 FishingNet 인스턴스 (솔로에서는 항상 null)
let multiConnecting = false;
let multiErr = '';           // 멀티 입장 모달 인라인 오류 메시지
let MULTI_LAST = null;       // 마지막 접속 시도 { nick, look } — '다시 시도' 용
let _tradePushTimer = null;

const TRADE = {
  open: false, tradeId: null, state: null, holdings: null,
  edit: { coins: 0, items: [], bait: {}, rods: [] },
  dirty: false, confirmAfterPush: false,
  outgoing: null, requesting: false, reqAt: 0,
  reqs: [],                  // 받은 거래 신청 대기열 [{ tradeId, from:{id,nick}, expiresAt }]
};

function isMultiMode() { return !!(S && S.slot === 'multi'); }
function isNetJoined() { return !!(net && net.joined); }
function netFn() { return (typeof window !== 'undefined' && window.FishingNet) ? window.FishingNet : null; }

/* ---------------- 서버 주소 결정: ?server= → 데스크톱 preload → 저장값 → 기본값 ---------------- */
function resolveServerUrl() {
  const q = QS.get('server');
  if (q && /^wss?:\/\//i.test(q)) return q;
  try { if (window.fishingDesktop && window.fishingDesktop.serverUrl) return window.fishingDesktop.serverUrl; } catch (e) { }
  try { const sv = localStorage.getItem(MULTI_SRV_KEY); if (sv && /^wss?:\/\//i.test(sv)) return sv; } catch (e) { }
  return DEFAULT_SERVER_URL;
}
function saveServerUrl(u) {
  u = String(u || '').trim();
  if (!/^wss?:\/\/[^\s]+$/i.test(u)) { toast('ws:// 또는 wss:// 로 시작하는 서버 주소를 입력해 주세요', 'bad'); return false; }
  try { localStorage.setItem(MULTI_SRV_KEY, u); } catch (e) { }
  toast('멀티 서버 주소를 저장했어요', 'good');
  return true;
}
function lastMultiNick() {
  try { return localStorage.getItem(MULTI_NICK_KEY) || ''; } catch (e) { return ''; }
}

/* ---------------- 상단 접속 배지 (멀티 전용) ---------------- */
function updateMultiBadge() {
  const el = $('#hud-online'); if (!el) return;
  if (!isMultiMode()) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const max = (net && net.maxPlayers) || 16;
  const on = isNetJoined() ? net.online : 0;
  const n = $('#hud-online-n'), m = $('#hud-online-max');
  if (n) n.textContent = String(on);
  if (m) m.textContent = String(max);
  const running = !!(net && net.tournament && net.tournament.status === 'running');
  const tx = $('#hud-online-tx'); if (tx) tx.textContent = running ? ' · 🏆' : '';
  el.classList.toggle('reconnecting', !(net && net.status === 'joined'));
}

/* ---------------- 접속 중 오버레이 ---------------- */
function setMultiBusy(on, text) {
  const el = $('#multi-busy'); if (!el) return;
  const tx = $('#multi-busy-tx'); if (tx && text) tx.textContent = text;
  el.classList.toggle('hidden', !on);
}

/* ============================================================
   멀티 접속 / 세션 시작
   ============================================================ */
async function connectMulti(nickRaw, look) {
  if (multiConnecting) return false;
  const F = netFn();
  if (!F) { toast('멀티 모듈을 불러오지 못했어요', 'bad'); return false; }
  const nick = F.normNick(nickRaw || '');
  if (!nick) {
    multiErr = '닉네임은 1~10글자로, < > 따옴표 같은 특수문자 없이 정해 주세요.';
    if (R.screen === 'create') { showScreen('title'); refreshTitle(); }
    openModal('multi'); renderMultiModal();
    return false;
  }
  const url = resolveServerUrl();
  const useLook = normalizeLook(look || (S && S.look) || DEFAULT_LOOK);
  const fromCreate = (R.screen === 'create');
  MULTI_LAST = { nick: nick, look: useLook, fromCreate: fromCreate };
  if (net) { try { net.disconnect(); } catch (e) { } net = null; }
  multiConnecting = true; multiErr = '';
  setMultiBusy(true, '멀티 서버에 접속 중이에요…');
  const n = F.createNet({ url: url, nick: nick, look: F.lookFromState({ look: useLook, equip: { bracelet: null, necklace: null } }) });
  net = n;
  bindNetEvents(n);
  let timer = null;
  try {
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => { const e = new Error('서버가 응답하지 않아요'); e.code = 'TIMEOUT'; rej(e); }, 12000); });
    const welcome = await Promise.race([n.connect({ nick: nick, look: n.look }), timeout]);
    if (timer) clearTimeout(timer);
    if (net !== n) return false;
    startMultiSession(welcome, n);
    return true;
  } catch (err) {
    if (timer) clearTimeout(timer);
    if (net === n) { try { n.disconnect(); } catch (e) { } net = null; }
    const code = (err && err.code) || '';
    if (code === 'AUTH_REQUIRED' || code === 'NICK_INVALID' || code === 'SERVER_FULL' || code === 'REPLACED') {
      multiErr = (err && err.message) || '멀티 서버에 입장하지 못했어요';
      if (R.screen === 'create') { showScreen('title'); refreshTitle(); }
      openModal('multi'); renderMultiModal();
      toast(multiErr, 'bad');
      updateMultiBadge();
      return false;
    }
    // 연결 자체가 안 됨(미니앱 샌드박스·서버 꺼짐·주소 오류 등) → 정중한 오션 테마 안내
    updateMultiBadge();
    openModal('multi_err', { code: code, message: (err && err.message) || '연결에 실패했어요' });
    return false;
  } finally {
    multiConnecting = false;
    setMultiBusy(false);
  }
}

function startMultiSession(welcome, n) {
  const you = (welcome && welcome.you) || {};
  try { if (you.nick) localStorage.setItem(MULTI_NICK_KEY, you.nick); } catch (e) { }
  multiErr = '';
  multiResetTrade();
  S = defaultState('multi');
  S.nick = you.nick || MULTI_LAST && MULTI_LAST.nick || '낚시꾼';
  netFn().applySaveToState(welcome.save, S);
  S.slot = 'multi';
  // v1.1.1: 캐릭터 꾸미기 화면에서 골라 온 외형은 서버의 기본값/이전 값으로 덮어쓰지 않고 그대로 입장 + 서버 동기화
  if (MULTI_LAST && MULTI_LAST.fromCreate && MULTI_LAST.look) {
    S.look = normalizeLook(MULTI_LAST.look);
    if (n && n.setLook) n.setLook(netFn().lookFromState(S));
  } else {
    S.look = normalizeLook(S.look);
  }
  // 서버 세이브에 진행 기록이 있으면 튜토리얼은 건너뜀 (새 계정은 박씨 할아버지 튜토리얼부터)
  if (S.equip.rod || (S.counters && S.counters.caught > 0)) S.tut = { step: 4, done: true };
  // v1.2.5: 히든 퀘스트·업적 완료 기록이 있으면 성별 귀속 보상 의상 자동 재지급
  const regranted = [];
  if (typeof chV7Unlock === 'function' && typeof chV7IsOwned === 'function') {
    const g = (S.look && S.look.gender === 'f') ? 'f' : 'm';
    const tryGrant = (id, label) => {
      if (!chV7IsOwned(g, id)) { chV7Unlock(g, id); regranted.push(label); }
    };
    if (S.quests && ['spirit', 'lagoon', 'fogbell', 'deep'].some((q) => S.quests[q] === 'done')) {
      tryGrant(g === 'f' ? 'shrine' : 'guardian', g === 'f' ? '달빛 무녀' : '달빛 호위무사');
    }
    if (S.ach && S.ach.chest5) tryGrant('pirate', g === 'f' ? '붉은 산호 해적선장' : '황금 닻 해적선장');
    if (S.ach && S.ach.dex100) tryGrant('idol', g === 'f' ? '스타라이트 아이돌' : '스타라이트 센터');
  }
  ensureQuests();
  R.modal = null; $('#modal-root').innerHTML = '';
  enterGame(!!you.fresh);
  if (regranted.length) {
    toast('보상 의상 자동 복구: ' + regranted.join(', ') + ' (내 옷장에서 착용)', 'legend');
    queueSave();
  }
  if (welcome.tournament) n.tournament = welcome.tournament;
  (n.others || new Map()).forEach(normalizeOther);
  R.netMoveSig = '';
  netFishReset();
  netMoveSync();
  netFishSync();
  updateMultiBadge();
  toast('멀티 서버에 접속했어요! (전체 접속 ' + (welcome.online || 1) + '/' + (welcome.maxPlayers || 16) + ')', 'good');
}

function netCleanupOnTitle() {
  multiResetTrade();
  TRADE.reqs = [];
  renderTradeReqPopup();
  const lb = $('#legend-banner'); if (lb) { lb.classList.add('hidden'); lb.classList.remove('show'); }
  updateMultiBadge();
}

/* ---------------- 이동/외형/자랑 동기화 (내 상태 → 서버) ---------------- */
function netMoveSync() {
  if (!isNetJoined() || !R.started || !isMultiMode()) return;
  const p = R.player;
  const sig = (Math.round(p.x * 10) / 10) + ',' + (Math.round(p.y * 10) / 10) + ',' + p.dir + ',' + (p.moving ? 1 : 0);
  if (R.netMoveSig === sig) return;
  R.netMoveSig = sig;
  net.move(p.x, p.y, p.dir, p.moving);
}
function netSetLook() {
  if (isNetJoined() && isMultiMode()) net.setLook(netFn().lookFromState(S));
}

/* ---------------- v1.1: 낚시 모션 동기화 (내 상태 → 서버) ----------------
   R.fish.state('idle'|'cast'|'wait'|'bite'|'mg') → 서버 규약('idle'|'cast'|'wait'|'bite'|'mini')
   + 찌 좌표(bx,by) + 장착 낚싯대(rod). 상태가 바뀜/찌가 이동할 때만 전송한다. */
let _netFishSig = '';
function netFishDesc() {
  const F = R.fish;
  const rod = (S && S.equip && S.equip.rod) || null;
  if (!F || F.state === 'idle') return { fishing: 'idle', bx: 0, by: 0, rod: rod };
  const st = F.state === 'mg' ? 'mini' : F.state;
  // cast 중에는 찌가 날아가는 중이라 목표(water) 좌표를 보낸다 — 친구 화면에는 목표 위에 찌가 보인다
  const bx = st === 'cast' ? F.target.x : F.bob.x;
  const by = st === 'cast' ? F.target.y : F.bob.y;
  return { fishing: st, bx: Math.round(bx * 10) / 10, by: Math.round(by * 10) / 10, rod: rod };
}
function netFishSync() {
  if (!isMultiMode() || !isNetJoined() || !R.started) return;
  const d = netFishDesc();
  const sig = d.fishing + ',' + d.bx + ',' + d.by + ',' + (d.rod || '');
  if (sig === _netFishSig) return;
  _netFishSig = sig;
  const p = R.player;
  if (net.setFish) net.setFish(d, p.x, p.y, p.dir, p.moving);
  else net.move(p.x, p.y, p.dir, p.moving, d);
}
function netFishReset() { _netFishSig = ''; if (net && net.fishState) net.fishState = null; }
function netSubmitTournamentCatch(fish, isLegend) {
  if (!isNetJoined() || !isMultiMode()) return;
  if (isLegend) return;   // 전설은 서버가 legend_announce 를 받으면 자동으로 대회 기록에도 반영
  const t = net.tournament;
  if (!t || t.status !== 'running' || !net.you) return;
  const joined = (t.entrants || []).some((e) => e.id === net.you.id);
  if (!joined) return;
  net.tournamentCatch(fish);
}

/* ---------------- 서버 세이브 저장 (멀티) ---------------- */
function writeMultiSave(silent) {
  if (!S) return false;
  if (!isNetJoined()) { if (!silent) toast('멀티 서버에 연결돼 있지 않아요', 'bad'); return false; }
  S.savedAt = Date.now();
  net.saveNow(S).then(() => {
    S.savedAt = Date.now();
    if (!silent) toast('서버에 저장됐어요!', 'good');
  }).catch((err) => {
    const code = err && err.code;
    if (code === 'TRADE_ACTIVE') { if (!silent) toast('거래 중에는 저장할 수 없어요. 거래를 마친 뒤에 저장할게요', 'info'); return; }
    if (!silent) toast('서버 저장에 실패했어요' + (err && err.message ? ': ' + err.message : ''), 'bad');
  });
  return true;
}

/* ============================================================
   서버 이벤트
   ============================================================ */
function normalizeOther(p) {
  if (!p) return p;
  if (typeof p.bubble === 'string') p.bubble = { text: p.bubble, until: Date.now() + 6000 };
  else if (p.bubble == null) p.bubble = null;
  if (!p._v || typeof p._v !== 'object') p._v = { x: p.x | 0, y: p.y | 0, phase: 0 };
  // v1.1: 친구의 낚시 모션 상태 기본값 (구서버/구클라이언트면 항상 idle)
  if (typeof p.fishing !== 'string') p.fishing = 'idle';
  if (typeof p.bx !== 'number') p.bx = 0;
  if (typeof p.by !== 'number') p.by = 0;
  if (typeof p.rod !== 'string') p.rod = null;
  return p;
}

function bindNetEvents(n) {
  n.on('welcome', (w) => {
    if (net !== n) return;
    (n.others || new Map()).forEach(normalizeOther);
    if (R.started && S && S.slot === 'multi') {
      // 자동 재접속 성공
      if (w.tournament) n.tournament = w.tournament;
      toast('서버와 다시 연결됐어요!', 'good');
      R.netMoveSig = '';
      netMoveSync();
      if (w.you && w.you.island !== S.island) n.travelTo(S.island);
      n.saveNow(S).catch(() => { });
    }
    updateMultiBadge();
  });
  n.on('online', () => {
    if (net !== n) return;
    updateMultiBadge();
    if (R.modal && R.modal.type === 'online') renderOnlineModal();
  });
  n.on('status', () => { if (net !== n) return; updateMultiBadge(); });
  n.on('reconnecting', () => { if (net !== n) return; updateMultiBadge(); });
  n.on('player_joined', (p) => {
    if (net !== n) return;
    normalizeOther(p);
    if (R.started) {
      toast((p && p.nick ? p.nick : '낚시꾼') + ' 님이 ' + ISLANDS[S.island || 0].name + '에 왔어요', 'info');
      chatLogPush('sys', '', (p && p.nick ? p.nick : '낚시꾼') + ' 님이 ' + ISLANDS[S.island || 0].name + '에 왔어요');
    }
    if (R.modal && R.modal.type === 'online') renderOnlineModal();
  });
  n.on('player_left', (m) => {
    if (net !== n) return;
    if (R.started && m && m.nick) {
      const why = m.reason === 'travel' ? '다른 섬으로 떠났어요' : m.reason === 'replaced' ? '다른 곳에서 접속했어요' : '접속을 종료했어요';
      toast(m.nick + ' 님이 ' + why, 'info');
      chatLogPush('sys', '', m.nick + ' 님이 ' + why);
    }
    if (R.modal && R.modal.type === 'online') renderOnlineModal();
  });
  // v1.1: 친구 말풍선 채팅 → 채팅 기록(arr)에 순서대로 추가
  n.on('chat', (m) => {
    if (net !== n || !m) return;
    if (net.you && m.id === net.you.id) return;
    chatLogPush('friend', m.nick || '친구', m.text);
  });
  n.on('island_set', (m) => {
    if (net !== n) return;
    (m.players || []).forEach(normalizeOther);
    updateMultiBadge();
    if (R.modal && R.modal.type === 'online') renderOnlineModal();
  });
  n.on('legend_announce', (m) => { if (net !== n) return; showLegendBanner(m); });
  n.on('tournament', (m) => { if (net !== n) return; onTournamentEvent(m); });
  n.on('coins_awarded', (m) => {
    if (net !== n) return;
    if (S && typeof m.gold === 'number') S.coins = m.gold;
    updateHUD && updateHUD();
    toast('🪙 상금 +' + fmtN(m.amount || 0) + 'G 지급! (보유 ' + fmtN(m.gold || 0) + 'G)', 'legend');
  });
  n.on('trade_request', (m) => { if (net !== n) return; onTradeRequest(m); });
  n.on('trade_requested', (m) => {
    if (net !== n) return;
    TRADE.requesting = false;
    TRADE.outgoing = { tradeId: m.tradeId, toId: m.to && m.to.id, toNick: m.to && m.to.nick };
    toast(((m.to && m.to.nick) || '상대') + ' 님에게 거래를 신청했어요 — 수락을 기다리는 중…', 'info');
    if (R.modal && R.modal.type === 'online') renderOnlineModal();
  });
  n.on('trade_open', (m) => { if (net !== n) return; onTradeOpen(m); });
  n.on('trade_update', (m) => { if (net !== n) return; onTradeUpdate(m); });
  n.on('trade_confirm', (m) => { if (net !== n) return; onTradeConfirm(m); });
  n.on('trade_done', (m) => { if (net !== n) return; onTradeDone(m); });
  n.on('trade_cancel', (m) => { if (net !== n) return; onTradeCancel(m); });
  n.on('trade_deny', (m) => { if (net !== n) return; onTradeDeny(m); });
  n.on('server_shutdown', () => { if (net !== n) return; toast('서버가 곧 점검에 들어가요 — 잠시 후 다시 연결할게요', 'info'); });
  n.on('error', (e) => { if (net !== n) return; onNetError(e); });
  n.on('close', (info) => {
    if (net !== n) return;
    if (info && info.wasJoined && R.started && isMultiMode()) toast('서버와 연결이 끊겼어요 — 다시 연결하는 중…', 'bad');
    updateMultiBadge();
  });
}

function onNetError(e) {
  if (!e) return;
  const code = e.code || '';
  // 저장 요청 오류는 writeMultiSave 의 catch 에서 처리
  if (code === 'TRADE_ACTIVE' && typeof e.reqId === 'string' && e.reqId.indexOf('save') === 0) return;
  if (code === 'TRADE_INVALID') {
    TRADE.confirmAfterPush = false; TRADE.dirty = false;
    if (_tradePushTimer) { clearTimeout(_tradePushTimer); _tradePushTimer = null; }
    if (e.state) TRADE.state = e.state;
    if (e.holdings) { TRADE.holdings = e.holdings; netFn().applyHoldingsToState(e.holdings, S); updateHotbar(); updateHUD(); }
    const sides = net && TRADE.state ? net.tradeSides(TRADE.state) : null;
    if (sides) TRADE.edit = offerToEdit(sides.mine.offer);
    if (R.modal && R.modal.type === 'trade') renderTradeModal();
    toast(e.message || '거래 항목을 다시 확인해 주세요', 'bad');
    return;
  }
  if (code === 'TRADE_BAG_FULL') {
    if (e.state) TRADE.state = e.state;
    if (R.modal && R.modal.type === 'trade') renderTradeModal();
    toast(e.message || '가방 칸이 부족해요', 'bad');
    return;
  }
  if (code === 'TRADE_NO_TARGET' || code === 'TRADE_DIFF_ISLAND' || code === 'TRADE_SELF') {
    TRADE.requesting = false; TRADE.outgoing = null;
    if (R.modal && R.modal.type === 'online') renderOnlineModal();
    toast(e.message || '거래를 신청할 수 없어요', 'bad');
    return;
  }
  if (code === 'TRADE_TARGET_BUSY' || code === 'TRADE_BUSY') {
    if (!TRADE.outgoing) { TRADE.requesting = false; if (R.modal && R.modal.type === 'online') renderOnlineModal(); }
    toast(e.message || '지금은 거래할 수 없어요', 'bad');
    return;
  }
  if (code === 'TOURNAMENT_RUNNING' || code === 'TOURNAMENT_COOLDOWN' || code === 'TOURNAMENT_IDLE' || code === 'NOT_JOINED_TOURNAMENT') {
    if (e.state && net) net.tournament = e.state;
    if (R.modal && R.modal.type === 'online') renderOnlineModal();
    toast(e.message || '지금은 할 수 없어요', 'info');
    return;
  }
  if (code === 'CHAT_RATE_LIMIT') { toast('말이 너무 빨라요! 잠깐 쉬었다 보내 주세요', 'info'); return; }
  toast(e.message || ('오류: ' + code), 'bad');
}

/* ============================================================
   전설 포획 — 4개 섬 전체 황금 배너
   ============================================================ */
function showLegendBanner(m) {
  const el = $('#legend-banner'); if (!el || !m) return;
  const fname = m.fishName || (FISH[m.fish] ? FISH[m.fish].n : '전설 어종');
  const cm = Math.round(m.cm || 0);
  const kg = (m.kg || 0) >= 10 ? (m.kg || 0).toFixed(1) : (m.kg || 0).toFixed(2);
  chatLogPush('sys', '', '🏆 ' + (m.nick || '낚시꾼') + ' 님이 ' + fname + ' (' + cm + 'cm) 포획!');
  el.innerHTML = '<div class="lb-ic">🏆</div><div class="lb-tx">' +
    '<div class="lb-main"><b class="lb-nick">' + escHTML(m.nick || '낚시꾼') + '</b>님이 <b class="lb-fish">' + escHTML(fname) + '</b> (' + cm + 'cm · ' + kg + 'kg)을 낚았습니다!</div>' +
    '<div class="lb-sub">' + escHTML(m.islandName || '') + ' · 4개 섬 전체 알림</div></div>';
  el.classList.remove('hidden');
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  if (showLegendBanner._t) clearTimeout(showLegendBanner._t);
  showLegendBanner._t = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => { if (!el.classList.contains('show')) el.classList.add('hidden'); }, 420);
  }, 6500);
  try { AudioSys.sfx('legendSting'); } catch (e) { }
}

/* ============================================================
   접속자 · 낚시 대회 모달 (상단 배지 클릭)
   ============================================================ */
function tourRemainText(t) {
  if (!t || t.status !== 'running') return '0:00';
  const s = Math.max(0, Math.ceil(((t.endsAt || 0) - Date.now()) / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function tourDurPref() {
  let v = 600; try { v = parseInt(localStorage.getItem(TOUR_DUR_KEY), 10) || 600; } catch (e) { }
  return [180, 600, 1200].includes(v) ? v : 600;
}
function tourDurLabel(sec) { return sec === 180 ? '3분' : sec === 1200 ? '20분' : '10분'; }

function renderOnlineModal() {
  const root = $('#modal-root'); if (!root || !R.modal || R.modal.type !== 'online') return;
  const t = (net && net.tournament) || null;
  const running = !!(t && t.status === 'running');
  let body = '';
  if (ONLINE_TAB.cur === 'players') {
    const others = [];
    if (net && net.others) for (const p of net.others.values()) if (p) others.push(p);
    others.sort((a, b) => String(a.nick).localeCompare(String(b.nick)));
    let rows = '';
    rows += '<div class="on-row me"><div class="on-av">🎣</div><div class="on-info"><div class="on-nick">' + escHTML((S && S.nick) || '나') + ' <small>(나)</small></div>' +
      '<div class="on-isl">' + ISLANDS[(S && S.island) || 0].name + (TRADE.open ? ' · 거래 중' : '') + '</div></div><span class="on-badge me">내 캐릭터</span></div>';
    for (const p of others) {
      const canTrade = !TRADE.open && !(TRADE.outgoing) && !(TRADE.requesting && Date.now() - TRADE.reqAt < 4000);
      let lbl = '거래 신청', cls = 'primary';
      if (TRADE.open) { lbl = '거래 중'; cls = 'ghost'; }
      else if (TRADE.outgoing) { lbl = TRADE.outgoing.toId === p.id ? '수락 대기 중…' : '거래 중'; cls = 'ghost'; }
      else if (TRADE.requesting && Date.now() - TRADE.reqAt < 4000) { lbl = '요청 중…'; cls = 'ghost'; }
      rows += '<div class="on-row" data-pid="' + p.id + '"><div class="on-av">🐠</div>' +
        '<div class="on-info"><div class="on-nick">' + escHTML(p.nick || '낚시꾼') + '</div><div class="on-isl">' + ISLANDS[p.island || 0].name + '</div></div>' +
        '<button type="button" class="btn small ' + cls + ' on-trade" data-pid="' + p.id + '" data-nick="' + escHTML(p.nick || '') + '"' + (canTrade ? '' : ' disabled') + '>' + lbl + '</button></div>';
    }
    if (!others.length) rows += '<div class="on-empty">지금은 같은 섬에 혼자 있어요.<br>친구가 접속하면 여기에 보이고, 같은 섬에 있으면 1:1 거래를 신청할 수 있어요!</div>';
    body = '<div class="on-summary"><span class="on-sum-isl">' + ISLANDS[(S && S.island) || 0].name + ' 낚시꾼</span><span class="on-sum-total">전체 접속 ' + ((net && net.online) || 1) + '/' + ((net && net.maxPlayers) || 16) + '</span></div>' +
      '<div class="on-list">' + rows + '</div>' +
      '<div class="on-foot">같은 섬에 있는 낚시꾼과만 거래할 수 있어요. 양쪽이 모두 <b>거래 완료</b>를 눌러야 교환되고, <b>거래 취소</b>하면 물건·코인이 100% 제자리로 돌아와요.</div>';
  } else {
    let h = '<div class="tour-top">' +
      '<div class="tour-head"><span class="tour-ic">🎣</span><span class="tour-title">' + escHTML((t && t.title) || '실시간 낚시 대회') + '</span>' +
      '<span class="tour-state ' + ((t && t.status) || 'idle') + '">' + (running ? '진행 중' : (t && t.status === 'ended') ? '종료' : '대기 중') + '</span></div>' +
      '<div class="tour-prizes">' + TOUR_PRIZE_TXT + '</div></div>';
    if (running) {
      const myId = net && net.you ? net.you.id : 0;
      const joined = !!((t.entrants || []).some((e) => e.id === myId));
      h += '<div class="tour-clock">남은 시간 <b id="tour-remain">' + tourRemainText(t) + '</b> · 참가 <b>' + (t.joinedCount || 0) + '</b>명' + (joined ? ' · <span class="tour-in">참가 중 ✔</span>' : '') + '</div>';
      const lb = t.leaderboard || [];
      h += '<div class="tour-board">';
      if (!lb.length) h += '<div class="tour-empty">아직 기록이 없어요 — 물고기를 낚아 첫 기록을 올려 보세요!</div>';
      for (const r of lb.slice(0, 10)) {
        const me = r.id === myId;
        h += '<div class="tour-row' + (me ? ' me' : '') + (r.rank <= 3 ? ' top r' + r.rank : '') + '">' +
          '<span class="tour-rank">' + (r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank) + '</span>' +
          '<span class="tour-nick">' + escHTML(r.nick) + '</span>' +
          '<span class="tour-fish">' + escHTML(r.fishName || '') + ' <small>' + r.cm + 'cm · ' + kgText(r.kg || 0.1) + 'kg</small></span>' +
          '<span class="tour-isl">' + escHTML(r.islandName || '') + '</span></div>';
      }
      h += '</div>';
      h += '<div class="tour-btns">' + (joined
        ? '<button type="button" class="btn ghost" id="tour-leave">대회 나가기</button>'
        : '<button type="button" class="btn primary" id="tour-join">대회 참가하기</button>') + '</div>';
      h += '<div class="on-foot">대회에 참가하면 낚은 물고기 중 <b>가장 큰 기록 1개</b>가 자동으로 순위표에 올라가요. 종료되면 1위 300G · 2위 150G · 3위 50G가 코인으로 지급돼요!</div>';
    } else {
      const dur = tourDurPref();
      if (t && t.status === 'ended' && t.winners && t.winners.length) {
        h += '<div class="tour-winners"><div class="tour-sec-title">지난 대회 우승자</div>';
        for (const w of t.winners) h += '<div class="tour-row top r' + w.rank + '"><span class="tour-rank">' + (w.rank === 1 ? '🥇' : w.rank === 2 ? '🥈' : '🥉') + '</span><span class="tour-nick">' + escHTML(w.nick) + '</span><span class="tour-fish">' + escHTML(w.fishName || '') + ' <small>' + w.cm + 'cm</small></span><span class="tour-prize">+' + w.prize + 'G</span></div>';
        h += '</div>';
      }
      h += '<div class="tour-empty">지금은 진행 중인 대회가 없어요.<br>대회를 시작하면 4개 섬 모두에 알림이 가고, 누구나 참가할 수 있어요!</div>';
      h += '<div class="tour-start-row"><span class="tour-dur-lb">진행 시간</span><div class="seg" id="tour-dur">' +
        [180, 600, 1200].map((s) => '<button type="button" class="seg-btn' + (dur === s ? ' on' : '') + '" data-dur="' + s + '">' + tourDurLabel(s) + '</button>').join('') +
        '</div><button type="button" class="btn primary" id="tour-start">대회 시작</button></div>';
      h += '<div class="on-foot">대회는 누구나 시작할 수 있어요. 낚은 물고기 중 가장 큰 기록 1개가 순위표에 올라가고, 종료 시 1위 300G · 2위 150G · 3위 50G가 지급돼요!</div>';
    }
    body = h;
  }
  root.innerHTML = '<div class="modal-backdrop" id="on-backdrop"><div class="modal-card online-modal">' +
    '<div class="mc-head"><span class="mc-title">바다 친구들 <small>접속자 · 낚시 대회 · 거래</small></span>' +
    (running ? '<span class="mc-tour-chip">🏆 대회 진행 중</span>' : '') + '<button class="mc-close" id="online-close">✕</button></div>' +
    '<div class="on-tabs"><button type="button" class="on-tab' + (ONLINE_TAB.cur === 'players' ? ' on' : '') + '" data-otab="players">🐠 접속자 <small>' + (1 + ((net && net.others) ? net.others.size : 0)) + '</small></button>' +
    '<button type="button" class="on-tab' + (ONLINE_TAB.cur === 'tour' ? ' on' : '') + '" data-otab="tour">🏆 낚시 대회' + (running ? ' <small>진행 중</small>' : '') + '</button></div>' +
    '<div class="on-body">' + body + '</div></div></div>';
  $('#online-close').onclick = () => closeModal();
  $('#on-backdrop').onclick = (e) => backdropClose(e, 'on-backdrop');
  $$('.on-tab', root).forEach((b) => { b.onclick = () => { ONLINE_TAB.cur = b.dataset.otab; AudioSys.sfx('click'); renderOnlineModal(); }; });
  $$('.on-trade', root).forEach((b) => { b.onclick = () => tradeRequestClick(+b.dataset.pid, b.dataset.nick); });
  const tj = $('#tour-join'); if (tj) tj.onclick = () => { if (isNetJoined()) { net.tournamentJoin(); AudioSys.sfx('click'); } };
  const tl = $('#tour-leave'); if (tl) tl.onclick = () => { if (isNetJoined()) { net.tournamentLeave(); AudioSys.sfx('click'); } };
  const ts = $('#tour-start'); if (ts) ts.onclick = () => {
    if (!isNetJoined()) return;
    const dur = tourDurPref();
    try { localStorage.setItem(TOUR_DUR_KEY, String(dur)); } catch (e) { }
    net.tournamentStart(dur, '실시간 낚시 대회'); AudioSys.sfx('click');
  };
  $$('#tour-dur .seg-btn', root).forEach((b) => {
    b.onclick = () => {
      try { localStorage.setItem(TOUR_DUR_KEY, b.dataset.dur); } catch (e) { }
      AudioSys.sfx('click'); renderOnlineModal();
    };
  });
}

function onTournamentEvent(m) {
  if (!m) return;
  const st = m.state || null;
  if (st) net.tournament = st;
  if (m.event === 'started' && st) {
    const mins = Math.max(1, Math.round((st.durationMs || 600000) / 60000));
    banner('낚시 대회 시작!', (st.title || '실시간 낚시 대회') + ' · ' + mins + '분 · ' + TOUR_PRIZE_TXT, 4.0, 'legend');
    toast('낚시 대회가 시작됐어요! [접속] 배지를 눌러 참가해 보세요', 'good');
  } else if (m.event === 'ended') {
    const w = (m.winners && m.winners.length)
      ? m.winners.map((x) => x.rank + '위 ' + x.nick + '(' + x.fishName + ' ' + x.cm + 'cm · +' + x.prize + 'G)').join(' / ')
      : '참가자 없음';
    banner('낚시 대회 종료!', w, 5.0, 'legend');
    toast('대회 결과 — ' + w, 'legend');
  } else if (m.event === 'catch_ignored') {
    toast('이전 대회 기록보다 작아 순위표에 오르지 않았어요', 'info');
  } else if (m.event === 'joined' && m.id === (net && net.you && net.you.id)) {
    toast('대회에 참가했어요! 가장 큰 물고기를 노려 보세요', 'good');
  }
  updateMultiBadge();
  if (R.modal && R.modal.type === 'online') renderOnlineModal();
}

/* ============================================================
   1:1 안전 거래
   ============================================================ */
function multiResetTrade() {
  if (_tradePushTimer) { clearTimeout(_tradePushTimer); _tradePushTimer = null; }
  TRADE.open = false; TRADE.tradeId = null; TRADE.state = null; TRADE.holdings = null;
  TRADE.edit = { coins: 0, items: [], bait: {}, rods: [] };
  TRADE.dirty = false; TRADE.confirmAfterPush = false; TRADE.outgoing = null; TRADE.requesting = false;
}
function offerToEdit(o) {
  o = o || {};
  const bait = {};
  for (const b of (o.bait || [])) if (b && BAITS[b.id]) bait[b.id] = (bait[b.id] | 0) + (b.qty | 0);
  return { coins: o.coins | 0, items: (o.items || []).map((i) => i.uid).filter(Boolean), bait: bait, rods: (o.rods || []).slice() };
}
function editToOffer(e) {
  const bait = [];
  for (const id of BAIT_IDS) { const q = e.bait[id] | 0; if (q > 0) bait.push({ id: id, qty: Math.min(999, q) }); }
  return { coins: Math.max(0, e.coins | 0), items: e.items.slice(), bait: bait, rods: e.rods.slice() };
}
function tradeMaxCoin() {
  const h = TRADE.holdings; let esc = 0;
  if (net && TRADE.state) { const s = net.tradeSides(TRADE.state); if (s) esc = (s.mine.offer.coins | 0); }
  return Math.max(0, ((h && h.gold) | 0) + esc);
}
function tradePool() {
  const out = {};
  const h = TRADE.holdings;
  if (h && h.items) for (const it of h.items) if (it) out[it.uid] = it;
  const sides = (net && TRADE.state) ? net.tradeSides(TRADE.state) : null;
  if (sides) for (const it of (sides.mine.offer.items || [])) if (it) out[it.uid] = it;
  return out;
}

function onTradeRequest(m) {
  if (!m) return;
  const r = { tradeId: m.tradeId, from: m.from || { id: 0, nick: '낚시꾼' }, expiresAt: Date.now() + (m.expiresInMs || 30000) };
  if (!TRADE.reqs.some((x) => x.tradeId === r.tradeId)) TRADE.reqs.push(r);
  renderTradeReqPopup();
  try { AudioSys.sfx('open'); } catch (e) { }
}
function renderTradeReqPopup() {
  const el = $('#trade-req'); if (!el) return;
  const r = TRADE.reqs[0];
  if (!r || !R.started) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  const left = Math.max(0, Math.ceil((r.expiresAt - Date.now()) / 1000));
  el.classList.remove('hidden');
  el.innerHTML = '<div class="treq-card"><div class="treq-ic">🤝</div><div class="treq-body">' +
    '<div class="treq-title"><b>' + escHTML(r.from.nick || '낚시꾼') + '</b> 님이 거래를 신청했어요!</div>' +
    '<div class="treq-sub">1:1 안전 거래 · 양쪽 확인 후 교환 · <span id="treq-left">' + left + '</span>초 안에 답해 주세요</div>' +
    '<div class="treq-btns"><button type="button" class="btn small primary treq-accept" data-tid="' + r.tradeId + '">수락</button>' +
    '<button type="button" class="btn small ghost treq-deny" data-tid="' + r.tradeId + '">거절</button></div></div></div>';
  $$('.treq-accept', el).forEach((b) => { b.onclick = () => tradeAcceptClick(b.dataset.tid); });
  $$('.treq-deny', el).forEach((b) => { b.onclick = () => tradeDenyClick(b.dataset.tid); });
}
function tradeAcceptClick(tid) {
  const r = TRADE.reqs.find((x) => x.tradeId === tid); if (!r || !isNetJoined()) return;
  TRADE.reqs = TRADE.reqs.filter((x) => x.tradeId !== tid);
  renderTradeReqPopup();
  AudioSys.sfx('click');
  // 거래 작업본이 최신 세이브를 복사하도록, 수락 전에 내 상태를 서버에 먼저 저장
  const go = () => { if (isNetJoined()) net.tradeAccept(tid); };
  net.saveNow(S).then(go).catch(go);
}
function tradeDenyClick(tid) {
  TRADE.reqs = TRADE.reqs.filter((x) => x.tradeId !== tid);
  renderTradeReqPopup();
  AudioSys.sfx('click');
  if (isNetJoined()) net.tradeDeny(tid);
}
function tradeRequestClick(pid, nick) {
  if (!isNetJoined()) return;
  if (TRADE.open) { toast('이미 거래 중이에요', 'info'); return; }
  if (TRADE.outgoing || (TRADE.requesting && Date.now() - TRADE.reqAt < 4000)) { toast('이미 거래를 신청했어요 — 상대의 답을 기다리는 중이에요', 'info'); return; }
  TRADE.requesting = true; TRADE.reqAt = Date.now();
  AudioSys.sfx('click');
  renderOnlineModal();
  const go = () => { if (isNetJoined()) net.tradeRequest(pid, nick); };
  net.saveNow(S).then(go).catch(go);
  setTimeout(() => { if (TRADE.requesting && Date.now() - TRADE.reqAt >= 4000) { TRADE.requesting = false; if (R.modal && R.modal.type === 'online') renderOnlineModal(); } }, 4200);
}

function onTradeOpen(m) {
  if (!m) return;
  TRADE.open = true; TRADE.tradeId = m.tradeId; TRADE.dirty = false; TRADE.confirmAfterPush = false;
  TRADE.outgoing = null; TRADE.requesting = false;
  TRADE.reqs = TRADE.reqs.filter((x) => x.tradeId !== m.tradeId);
  renderTradeReqPopup();
  if (R.fish.state !== 'idle') cancelCast(true);
  TRADE.state = m.state;
  TRADE.holdings = m.holdings || null;
  if (m.holdings) { netFn().applyHoldingsToState(m.holdings, S); if (R.held >= 0) setHeld(-1, true); updateHotbar(); updateHUD(); }
  const sides = net.tradeSides(m.state);
  TRADE.edit = sides ? offerToEdit(sides.mine.offer) : { coins: 0, items: [], bait: {}, rods: [] };
  openModal('trade');
}
function tradeApplyState(state, holdings) {
  if (!state) return;
  TRADE.state = state;
  if (holdings) {
    TRADE.holdings = holdings;
    netFn().applyHoldingsToState(holdings, S);
    if (R.held >= 0) setHeld(-1, true);
    updateHotbar(); updateHUD();
  }
  if (!TRADE.dirty && net) {
    const sides = net.tradeSides(state);
    if (sides) TRADE.edit = offerToEdit(sides.mine.offer);
  }
}
function onTradeUpdate(m) {
  if (!TRADE.open || !m) return;
  tradeApplyState(m.state, m.holdings);
  if (TRADE.confirmAfterPush) {
    TRADE.confirmAfterPush = false;
    if (isNetJoined() && TRADE.tradeId) net.tradeConfirm(TRADE.tradeId);
  }
  if (R.modal && R.modal.type === 'trade') renderTradeModal();
}
function onTradeConfirm(m) {
  if (!TRADE.open || !m) return;
  TRADE.state = m.state;
  if (R.modal && R.modal.type === 'trade') renderTradeModal();
}
function onTradeDone(m) {
  if (!m) return;
  const wasOpen = TRADE.open;
  multiResetTrade();
  renderTradeReqPopup();
  if (S && m.holdings) { netFn().applyHoldingsToState(m.holdings, S); updateHotbar(); updateHUD(); }
  if (R.modal && R.modal.type === 'trade') { R.modal = null; $('#modal-root').innerHTML = ''; }
  if (wasOpen || R.started) {
    try { AudioSys.sfx('coin'); } catch (e) { }
    chatLogPush('sys', '', '거래 완료 — ' + ((m.partner && m.partner.nick) || '상대') + ' 님과 물건을 교환했어요');
    openModal('trade_result', { partner: (m.partner && m.partner.nick) || '상대', sent: m.sent, received: m.received, gold: m.gold });
  }
}
function onTradeCancel(m) {
  if (!m) return;
  const wasOpen = TRADE.open;
  multiResetTrade();
  renderTradeReqPopup();
  if (S && m.holdings) { netFn().applyHoldingsToState(m.holdings, S); updateHotbar(); updateHUD(); }
  if (R.modal && R.modal.type === 'trade') { R.modal = null; $('#modal-root').innerHTML = ''; }
  if (wasOpen) {
    const why = m.reason === 'disconnect' ? '상대가 접속을 종료해 거래가 취소됐어요'
      : m.reason === 'idle_timeout' ? '거래 시간이 초과돼 자동으로 취소됐어요'
      : m.reason === 'travel' ? '섬을 옮겨 거래가 취소됐어요'
      : m.reason === 'error' ? '거래 처리 중 문제가 생겨 취소됐어요'
      : '거래가 취소됐어요';
    toast(why + ' — 물건과 코인이 모두 제자리로 돌아왔어요', 'info');
    chatLogPush('sys', '', why);
  }
}
function onTradeDeny(m) {
  if (!m) return;
  TRADE.reqs = TRADE.reqs.filter((x) => x.tradeId !== m.tradeId);
  renderTradeReqPopup();
  if (TRADE.outgoing && TRADE.outgoing.tradeId === m.tradeId) {
    TRADE.outgoing = null;
    toast(m.reason === 'timeout' ? '거래 신청 시간이 초과됐어요' : '거래 신청이 거절됐어요', 'info');
  }
  if (R.modal && R.modal.type === 'online') renderOnlineModal();
}

/* ---------------- 거래 편집 → 서버 제안 동기화 ---------------- */
function tradeSchedulePush(delay) {
  TRADE.dirty = true;
  if (_tradePushTimer) clearTimeout(_tradePushTimer);
  _tradePushTimer = setTimeout(() => { _tradePushTimer = null; tradePushNow(); }, delay == null ? 240 : delay);
}
function tradePushNow() {
  if (_tradePushTimer) { clearTimeout(_tradePushTimer); _tradePushTimer = null; }
  if (!TRADE.open || !TRADE.state || !isNetJoined()) return;
  if (!TRADE.dirty) return;
  TRADE.dirty = false;
  const offer = editToOffer(TRADE.edit);
  TRADE.edit = offerToEdit(offer);
  net.tradeUpdate(TRADE.tradeId, offer);
}
function tradeConfirmClick() {
  if (!TRADE.open || !TRADE.state || !isNetJoined()) return;
  const sides = net.tradeSides(TRADE.state); if (!sides || sides.mine.confirm) return;
  AudioSys.sfx('click');
  if (TRADE.dirty) { tradePushNow(); TRADE.confirmAfterPush = true; return; }
  net.tradeConfirm(TRADE.tradeId);
}
function tradeCancelClick() {
  if (!TRADE.open || !isNetJoined()) return;
  AudioSys.sfx('click');
  if (_tradePushTimer) { clearTimeout(_tradePushTimer); _tradePushTimer = null; }
  TRADE.dirty = false; TRADE.confirmAfterPush = false;
  net.tradeCancel(TRADE.tradeId);
}

/* ---------------- 거래창 렌더 ---------------- */
function trItemInfoHTML(it) {
  if (!it) return '';
  if (it.k === 'fish') {
    const nm = it.name || (FISH[it.sp] ? FISH[it.sp].n : '물고기');
    return '<img class="tr-ic" src="' + SRC.img['fish_' + it.sp] + '" alt=""><span class="tr-tx"><b class="g-' + (it.grade || 'common') + '">' + escHTML(nm) + '</b><small>' + it.cm + 'cm · ' + kgText(it.kg || 0.1) + 'kg · ' + fmtN(it.price || 0) + 'G</small></span>';
  }
  if (it.k === 'trash') return '<span class="tr-emoji">🗑</span><span class="tr-tx"><b>바다 쓰레기</b><small>×' + (it.qty || 1) + '</small></span>';
  return '<span class="tr-emoji">📦</span><span class="tr-tx"><b>' + escHTML(it.name || '아이템') + '</b><small>×' + (it.qty || 1) + '</small></span>';
}
function trOfferReadHTML(of) {
  of = of || { coins: 0, items: [], bait: [], rods: [] };
  let h = '';
  h += '<div class="tr-offer-coins' + (of.coins ? ' has' : '') + '">🪙 <b>' + fmtN(of.coins || 0) + 'G</b></div>';
  if ((of.items || []).length) {
    h += '<div class="tr-offer-list">';
    for (const it of of.items) h += '<div class="tr-line">' + trItemInfoHTML(it) + '</div>';
    h += '</div>';
  }
  if ((of.bait || []).length) {
    h += '<div class="tr-offer-list">';
    for (const b of of.bait) h += '<div class="tr-line"><img class="tr-ic" src="' + SRC.img['bait_' + BAIT_IDS.indexOf(b.id)] + '" alt=""><span class="tr-tx"><b>' + (BAITS[b.id] ? BAITS[b.id].name : b.id) + '</b><small>×' + b.qty + '</small></span></div>';
    h += '</div>';
  }
  if ((of.rods || []).length) {
    h += '<div class="tr-offer-list">';
    for (const r of of.rods) h += '<div class="tr-line"><img class="tr-ic" src="' + SRC.img['rod_' + (ROD_SPR[r] || 0)] + '" alt=""><span class="tr-tx"><b>' + (RODS[r] ? RODS[r].name : r) + '</b><small>낚싯대</small></span></div>';
    h += '</div>';
  }
  if (!of.coins && !(of.items || []).length && !(of.bait || []).length && !(of.rods || []).length) {
    h += '<div class="tr-empty">아직 아무것도 올리지 않았어요</div>';
  }
  return h;
}

function renderTradeModal() {
  const root = $('#modal-root'); if (!root || !R.modal || R.modal.type !== 'trade') return;
  if (!TRADE.state || !net) return;
  const sides = net.tradeSides(TRADE.state);
  if (!sides) return;
  const prevScroll = (() => { const b = $('.tr-body', root); return b ? b.scrollTop : 0; })();
  const prevFocus = document.activeElement && document.activeElement.id ? document.activeElement.id : '';
  const prevSel = (prevFocus && document.activeElement.setSelectionRange) ? (() => { try { return document.activeElement.selectionStart; } catch (e) { return null; } })() : null;
  const e = TRADE.edit, h = TRADE.holdings || { gold: 0, bagCap: 5, items: [], baitStock: {}, rod: null, ownedRods: {} };
  const pool = tradePool();
  const maxCoin = tradeMaxCoin();
  const myOfferItems = e.items.map((u) => pool[u]).filter(Boolean);
  const bagAvail = (h.items || []).filter((it) => it && e.items.indexOf(it.uid) < 0);
  const myId = (net.you && net.you.id) || 0;

  let mine = '<div class="tr-pane mine">' +
    '<div class="tr-pane-head"><span class="tr-who">🫵 내 제안 · <b>' + escHTML((S && S.nick) || '나') + '</b></span>' +
    '<span class="tr-cf' + (sides.mine.confirm ? ' on' : '') + '">' + (sides.mine.confirm ? '✔ 거래 완료 누름' : '확인 전') + '</span></div>' +
    '<div class="tr-pane-body">' +
    '<div class="tr-offer-coins' + (e.coins ? ' has' : '') + '">🪙 <b id="tr-my-coins">' + fmtN(e.coins) + 'G</b></div>';
  if (myOfferItems.length) {
    mine += '<div class="tr-offer-list">';
    for (const it of myOfferItems) mine += '<div class="tr-line">' + trItemInfoHTML(it) + '<button type="button" class="btn small ghost tr-act" data-act="item-rm" data-uid="' + escHTML(it.uid) + '">빼기</button></div>';
    mine += '</div>';
  }
  const myBaits = BAIT_IDS.filter((id) => (e.bait[id] | 0) > 0);
  if (myBaits.length) {
    mine += '<div class="tr-offer-list">';
    for (const id of myBaits) mine += '<div class="tr-line"><img class="tr-ic" src="' + SRC.img['bait_' + BAIT_IDS.indexOf(id)] + '" alt=""><span class="tr-tx"><b>' + BAITS[id].name + '</b><small>×' + (e.bait[id] | 0) + '</small></span></div>';
    mine += '</div>';
  }
  if (e.rods.length) {
    mine += '<div class="tr-offer-list">';
    for (const r of e.rods) mine += '<div class="tr-line"><img class="tr-ic" src="' + SRC.img['rod_' + (ROD_SPR[r] || 0)] + '" alt=""><span class="tr-tx"><b>' + (RODS[r] ? RODS[r].name : r) + '</b><small>낚싯대</small></span><button type="button" class="btn small ghost tr-act" data-act="rod-rm" data-rod="' + r + '">빼기</button></div>';
    mine += '</div>';
  }
  if (!e.coins && !myOfferItems.length && !myBaits.length && !e.rods.length) mine += '<div class="tr-empty">아직 아무것도 올리지 않았어요</div>';
  mine += '</div></div>';

  const theirs = '<div class="tr-pane theirs"><div class="tr-pane-head"><span class="tr-who">🧑‍🦱 상대 제안 · <b>' + escHTML(sides.theirs.nick || '상대') + '</b></span>' +
    '<span class="tr-cf' + (sides.theirs.confirm ? ' on' : '') + '">' + (sides.theirs.confirm ? '✔ 거래 완료 누름' : '확인 전') + '</span></div>' +
    '<div class="tr-pane-body">' + trOfferReadHTML(sides.theirs.offer) + '</div></div>';

  // 코인 입력
  let editHTML = '<div class="tr-sec"><div class="tr-sec-title">💰 보낼 코인 <small>보낼 수 있는 코인: <b>' + fmtN(maxCoin) + 'G</b></small></div>' +
    '<div class="tr-coin-row"><span class="tr-coin-ic">🪙</span><input id="tr-coin-in" class="tr-coin-in" type="number" inputmode="numeric" min="0" max="' + maxCoin + '" step="10" value="' + (e.coins | 0) + '">' +
    '<span class="tr-coin-g">G</span><button type="button" class="btn small ghost" id="tr-coin-max">전액</button><button type="button" class="btn small ghost" id="tr-coin-zero">0</button></div></div>';

  // 내 가방 아이템
  let itemRows = '';
  for (const it of myOfferItems) itemRows += '<div class="tr-pick on">' + trItemInfoHTML(it) + '<button type="button" class="btn small ghost tr-act" data-act="item-rm" data-uid="' + escHTML(it.uid) + '">빼기</button></div>';
  for (const it of bagAvail) itemRows += '<div class="tr-pick">' + trItemInfoHTML(it) + '<button type="button" class="btn small primary tr-act" data-act="item-add" data-uid="' + escHTML(it.uid) + '">넣기</button></div>';
  if (!itemRows) itemRows = '<div class="tr-empty sm">거래할 물고기·물건이 가방에 없어요</div>';
  editHTML += '<div class="tr-sec"><div class="tr-sec-title">🎒 내 가방 물고기·물건 <small>누르면 내 제안에 올라가요 (' + (myOfferItems.length + bagAvail.length) + '개)</small></div><div class="tr-pick-list">' + itemRows + '</div></div>';

  // 미끼
  let baitRows = '';
  for (const id of BAIT_IDS) {
    const avail = ((h.baitStock && h.baitStock[id]) | 0);
    const cur = e.bait[id] | 0;
    if (avail <= 0 && cur <= 0) continue;
    baitRows += '<div class="tr-pick bait' + (cur > 0 ? ' on' : '') + '"><img class="tr-ic" src="' + SRC.img['bait_' + BAIT_IDS.indexOf(id)] + '" alt=""><span class="tr-tx"><b>' + BAITS[id].name + '</b><small>가방에 ' + avail + '개 · 보내기 <b class="tr-bq">' + cur + '</b>개</small></span>' +
      '<span class="tr-bbtns"><button type="button" class="btn small ghost tr-act" data-act="bait-dec" data-bid="' + id + '"' + (cur <= 0 ? ' disabled' : '') + '>−1</button>' +
      '<button type="button" class="btn small primary tr-act" data-act="bait-inc" data-bid="' + id + '"' + (avail <= 0 ? ' disabled' : '') + '>＋1</button>' +
      '<button type="button" class="btn small ghost tr-act" data-act="bait-all" data-bid="' + id + '"' + (avail <= 0 ? ' disabled' : '') + '>전부</button>' +
      '<button type="button" class="btn small ghost tr-act" data-act="bait-zero" data-bid="' + id + '"' + (cur <= 0 ? ' disabled' : '') + '>빼기</button></span></div>';
  }
  if (baitRows) editHTML += '<div class="tr-sec"><div class="tr-sec-title">🪱 미끼 <small>가방의 미끼를 보낼 수 있어요</small></div><div class="tr-pick-list">' + baitRows + '</div></div>';

  // 낚싯대 (장착 중이 아닌 보유 낚싯대만 거래 가능)
  let rodRows = '';
  const rodsSrc = h.ownedRods || {};
  for (const id of ROD_IDS) {
    const inOffer = e.rods.indexOf(id) >= 0;
    const owned = !!rodsSrc[id] || inOffer;
    if (!owned || (!inOffer && h.rod === id)) continue;
    rodRows += '<div class="tr-pick' + (inOffer ? ' on' : '') + '"><img class="tr-ic" src="' + SRC.img['rod_' + (ROD_SPR[id] || 0)] + '" alt=""><span class="tr-tx"><b>' + RODS[id].name + '</b><small>' + (h.rod === id ? '장착 중 · 거래 불가' : RODS[id].style === 'timing' ? '타이밍 낚싯대' : RODS[id].style === 'rhythm' ? '리듬 낚싯대' : RODS[id].style === 'reel' ? '릴 낚싯대' : '황금 타이밍') + '</small></span>' +
      (inOffer ? '<button type="button" class="btn small ghost tr-act" data-act="rod-rm" data-rod="' + id + '">빼기</button>'
        : '<button type="button" class="btn small primary tr-act" data-act="rod-add" data-rod="' + id + '">넣기</button>') + '</div>';
  }
  if (rodRows) editHTML += '<div class="tr-sec"><div class="tr-sec-title">🎣 낚싯대 <small>장착 중이 아닌 보유 낚싯대만 보낼 수 있어요</small></div><div class="tr-pick-list">' + rodRows + '</div></div>';

  // 상태 문구
  let status = '양쪽이 모두 [거래 완료]를 눌러야 교환돼요. 한쪽이라도 항목을 바꾸면 두 사람의 확인이 자동으로 풀려요.';
  if (sides.mine.confirm && sides.theirs.confirm) status = '✅ 양쪽 확인 완료 — 안전하게 교환하고 있어요…';
  else if (sides.theirs.confirm) status = '✅ 상대가 [거래 완료]를 눌렀어요! 내 물건을 다시 확인하고 [거래 완료]를 눌러 주세요.';
  else if (sides.mine.confirm) status = '⏳ 내 확인 완료 — 상대가 [거래 완료]를 누르면 교환돼요. (상대가 항목을 바꾸면 내 확인도 자동으로 풀려요)';
  else if (TRADE.dirty) status = '항목을 서버에 반영하고 있어요…';

  root.innerHTML = '<div class="modal-backdrop" id="tr-backdrop"><div class="modal-card trade">' +
    '<div class="mc-head"><span class="mc-title">1:1 안전 거래 <small>' + escHTML((S && S.nick) || '나') + ' ↔ ' + escHTML(sides.theirs.nick || '상대') + '</small></span>' +
    '<span class="tr-secure-chip">🔒 이중 확인 · 취소 시 100% 복귀</span></div>' +
    '<div class="tr-body">' +
    '<div class="tr-panes">' + mine + '<div class="tr-vs">⇄</div>' + theirs + '</div>' +
    '<div class="tr-edit">' + editHTML + '</div>' +
    '</div>' +
    '<div class="tr-foot"><div class="tr-status" id="tr-status">' + status + '</div>' +
    '<div class="tr-foot-btns"><button type="button" class="btn ghost" id="tr-cancel">거래 취소</button>' +
    '<button type="button" class="btn primary" id="tr-confirm"' + (sides.mine.confirm ? ' disabled' : '') + '>' + (sides.mine.confirm ? '상대 확인을 기다리는 중…' : '거래 완료') + '</button></div></div>' +
    '</div></div>';

  // 이벤트
  const body = $('.tr-body', root); if (body) body.scrollTop = prevScroll;
  const coinIn = $('#tr-coin-in', root);
  if (coinIn) {
    coinIn.addEventListener('input', () => {
      let v = parseInt(String(coinIn.value).replace(/[^0-9]/g, ''), 10); if (!isFinite(v) || v < 0) v = 0;
      v = Math.min(v, maxCoin);
      TRADE.edit.coins = v;
      const lbl = $('#tr-my-coins'); if (lbl) lbl.textContent = fmtN(v) + 'G';
      tradeSchedulePush(450);
    });
    coinIn.addEventListener('blur', () => { if (coinIn.value === '' || parseInt(coinIn.value, 10) === 0) { coinIn.value = '0'; } });
  }
  const cMax = $('#tr-coin-max', root); if (cMax) cMax.onclick = () => { TRADE.edit.coins = maxCoin; renderTradeModal(); tradeSchedulePush(120); AudioSys.sfx('click'); };
  const cZero = $('#tr-coin-zero', root); if (cZero) cZero.onclick = () => { TRADE.edit.coins = 0; renderTradeModal(); tradeSchedulePush(120); AudioSys.sfx('click'); };
  $$('.tr-act', root).forEach((b) => {
    b.onclick = () => {
      AudioSys.sfx('click');
      tradeAct(b.dataset.act, b.dataset);
    };
  });
  const cb = $('#tr-cancel', root); if (cb) cb.onclick = () => tradeCancelClick();
  const ok = $('#tr-confirm', root); if (ok) ok.onclick = () => tradeConfirmClick();
  const tbd = $('#tr-backdrop', root); if (tbd) tbd.onclick = (ev) => { if (ev.target.id === 'tr-backdrop') { /* 바깥 클릭으로는 닫히지 않음 (실수로 거래가 방치되지 않게) */ } };
  if (prevFocus === 'tr-coin-in' && coinIn) {
    coinIn.focus();
    try { const p = prevSel == null ? coinIn.value.length : prevSel; coinIn.setSelectionRange(p, p); } catch (e) { }
  }
}

function tradeAct(act, ds) {
  if (!TRADE.open) return;
  const e = TRADE.edit;
  if (act === 'item-add') { if (e.items.indexOf(ds.uid) < 0) e.items.push(ds.uid); }
  else if (act === 'item-rm') { e.items = e.items.filter((u) => u !== ds.uid); }
  else if (act === 'bait-dec') { e.bait[ds.bid] = Math.max(0, (e.bait[ds.bid] | 0) - 1); if (!e.bait[ds.bid]) delete e.bait[ds.bid]; }
  else if (act === 'bait-inc') { const avail = ((TRADE.holdings && TRADE.holdings.baitStock && TRADE.holdings.baitStock[ds.bid]) | 0); const cur = e.bait[ds.bid] | 0; if (cur < avail) e.bait[ds.bid] = cur + 1; }
  else if (act === 'bait-all') { const avail = ((TRADE.holdings && TRADE.holdings.baitStock && TRADE.holdings.baitStock[ds.bid]) | 0); const cur = e.bait[ds.bid] | 0; e.bait[ds.bid] = Math.min(999, cur + avail); }
  else if (act === 'bait-zero') { delete e.bait[ds.bid]; }
  else if (act === 'rod-add') { if (e.rods.indexOf(ds.rod) < 0) e.rods.push(ds.rod); }
  else if (act === 'rod-rm') { e.rods = e.rods.filter((r) => r !== ds.rod); }
  else return;
  renderTradeModal();
  tradeSchedulePush(140);
}

/* ---------------- 거래 완료 결과 카드 ---------------- */
function trSummaryList(of) {
  of = of || { coins: 0, items: [], bait: [], rods: [] };
  const rows = [];
  if (of.coins) rows.push('<div class="tr-line"><span class="tr-emoji">🪙</span><span class="tr-tx"><b>' + fmtN(of.coins) + 'G</b></span></div>');
  for (const it of (of.items || [])) rows.push('<div class="tr-line">' + trItemInfoHTML(it) + '</div>');
  for (const b of (of.bait || [])) rows.push('<div class="tr-line"><img class="tr-ic" src="' + SRC.img['bait_' + BAIT_IDS.indexOf(b.id)] + '" alt=""><span class="tr-tx"><b>' + (BAITS[b.id] ? BAITS[b.id].name : b.id) + '</b><small>×' + b.qty + '</small></span></div>');
  for (const r of (of.rods || [])) rows.push('<div class="tr-line"><img class="tr-ic" src="' + SRC.img['rod_' + (ROD_SPR[r] || 0)] + '" alt=""><span class="tr-tx"><b>' + (RODS[r] ? RODS[r].name : r) + '</b><small>낚싯대</small></span></div>');
  if (!rows.length) return '<div class="tr-empty sm">없음</div>';
  return rows.join('');
}
function renderTradeResultModal() {
  const root = $('#modal-root'); if (!root || !R.modal) return;
  const d = R.modal.data || {};
  root.innerHTML = '<div class="modal-backdrop" id="trr-backdrop"><div class="modal-card small trade-result">' +
    '<div class="mc-head"><span class="mc-title">거래 완료! <small>' + escHTML(d.partner || '상대') + ' 님과 교환</small></span><button class="mc-close" id="trr-close">✕</button></div>' +
    '<div class="trr-body"><div class="trr-col"><div class="trr-title send">보낸 것</div>' + trSummaryList(d.sent) + '</div>' +
    '<div class="trr-col"><div class="trr-title get">받은 것</div>' + trSummaryList(d.received) + '</div></div>' +
    '<div class="trr-gold">🪙 보유 코인: <b>' + fmtN(d.gold || (S && S.coins) || 0) + 'G</b></div>' +
    '<div class="cf-btns"><button type="button" class="btn primary" id="trr-ok">확인</button></div></div></div>';
  $('#trr-close').onclick = () => closeModal();
  $('#trr-ok').onclick = () => closeModal();
  $('#trr-backdrop').onclick = (e) => backdropClose(e, 'trr-backdrop');
}

/* ============================================================
   연결 실패 안내 (오프라인 폴백 · 오션 테마)
   ============================================================ */
function renderMultiErrModal() {
  const root = $('#modal-root'); if (!root) return;
  const d = (R.modal && R.modal.data) || {};
  const reason = d.code === 'TIMEOUT' ? '서버가 응답하지 않아요 (시간 초과)'
    : d.code === 'NO_WEBSOCKET' ? '이 기기에서는 실시간 연결을 쓸 수 없어요'
    : d.code === 'DISCONNECTED' ? '서버에 연결되지 않았어요 (연결 거절 · 서버 꺼짐 · 미니앱 외부 연결 제한)'
    : ('연결에 실패했어요' + (d.message ? ' · ' + escHTML(d.message) : ''));
  root.innerHTML = '<div class="modal-backdrop" id="merr-backdrop"><div class="modal-card small merr-card">' +
    '<div class="merr-sea"><div class="merr-sun"></div><div class="merr-wave w1"></div><div class="merr-wave w2"></div><div class="merr-ic">🌊</div></div>' +
    '<div class="mc-head merr-head"><span class="mc-title">잠깐, 바다가 멀어졌어요</span><button class="mc-close" id="merr-close">✕</button></div>' +
    '<div class="merr-text">멀티 서버에 연결하지 못했어요.<br><small>' + reason + '</small></div>' +
    '<div class="merr-note">실시간 멀티플레이는 <b>PC 앱(.exe)</b>이나 <b>브라우저</b>에서 실행할 때 연결돼요.<br>' +
    '지금 앱(미니앱) 안에서는 외부 서버 연결이 막혀 있을 수 있어요.<br>대신 <b>솔로</b>는 인터넷 없이 언제든 즐길 수 있어요!</div>' +
    '<div class="merr-srv">연결을 시도한 서버: ' + escHTML(resolveServerUrl()) + '</div>' +
    '<div class="cf-btns"><button type="button" class="btn ghost" id="merr-retry">다시 시도</button>' +
    '<button type="button" class="btn ghost" id="merr-title">타이틀로</button>' +
    '<button type="button" class="btn primary" id="merr-solo">솔로로 즐기기</button></div></div></div>';
  const toTitle = () => { closeModal(); if (R.screen !== 'title') { showScreen('title'); refreshTitle(); } };
  $('#merr-close').onclick = toTitle;
  $('#merr-title').onclick = () => { AudioSys.sfx('click'); toTitle(); };
  $('#merr-backdrop').onclick = (e) => { if (e.target.id === 'merr-backdrop') toTitle(); };
  $('#merr-retry').onclick = () => {
    AudioSys.sfx('click');
    closeModal();
    if (MULTI_LAST && MULTI_LAST.nick) connectMulti(MULTI_LAST.nick, MULTI_LAST.look);
    else { if (R.screen !== 'title') { showScreen('title'); refreshTitle(); } openModal('multi'); renderMultiModal(); }
  };
  $('#merr-solo').onclick = () => {
    AudioSys.sfx('click');
    closeModal();
    if (R.screen !== 'title') { showScreen('title'); refreshTitle(); }
    if (hasSave('solo')) continueSlot('solo');
    else openCreate('solo');
  };
}

/* ============================================================
   월드 렌더 — 같은 섬 친구 캐릭터 (외형 · 이름표 · 말풍선 · 자랑 물고기)
   ============================================================ */
function drawOtherPlayer(g, p, t, dt, labels) {
  const o = p._v || (p._v = { x: p.x, y: p.y, phase: 0 });
  const k = Math.min(1, dt * 16);
  o.x += (p.x - o.x) * k; o.y += (p.y - o.y) * k;
  if (Math.abs(p.x - o.x) > 140 || Math.abs(p.y - o.y) > 140) { o.x = p.x; o.y = p.y; }
  const lk = p.look || {};
  const L = normalizeLook({ v: 3, gender: lk.gender, hair: lk.hair, outfit: lk.outfit, hat: lk.hat });
  const acc = (lk.bracelet || lk.necklace) ? { bracelet: lk.bracelet || null, necklace: lk.necklace || null } : null;
  const set = chBuildSpriteSet(L, acc);
  if (!set) return;
  const s = PF.scale;
  const dirIdx = DIR_IDX[p.dir] || 0;
  let frame = 0;
  if (p.moving) { o.phase += dt * 8.5; frame = [1, 0, 2, 0][Math.floor(o.phase) % 4]; }
  const bob = p.moving ? -Math.abs(Math.sin(o.phase * Math.PI / 2)) * 1.6 : 0;
  const feetX = Math.round(o.x), feetY = Math.round(o.y + bob);
  drawShadow(g, o.x, o.y + 1, 10, 3.8);
  let headY = o.y - 77;
  const sh = p.show;
  if (sh && SPR.fish && SPR.fish[sh.fish]) {
    // 자랑 자세 (정확히 2팔) + 머리 위 물고기
    g.drawImage(set.showoff, Math.round(feetX - SHOW.ax * s), Math.round(feetY - SHOW.ay * s), Math.round(SHOW.w * s), Math.round(SHOW.h * s));
    const im = SPR.fish[sh.fish];
    const fw = clamp(14 + Math.max(1, sh.cm || 0) * 0.48, 16, 92);
    const fh = fw * im.height / im.width;
    const handY = feetY - (SHOW.ay - SHOW.handY) * s;
    const cy = Math.round(handY - fh / 2 - 2);
    if (sh.rarity === 'legend') {
      g.save(); g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(o.x, cy, 2, o.x, cy, fw * 0.8);
      gr.addColorStop(0, 'rgba(255,215,90,0.35)'); gr.addColorStop(1, 'rgba(255,215,90,0)');
      g.fillStyle = gr; g.fillRect(o.x - fw, cy - fw, fw * 2, fw * 2); g.restore();
    }
    g.drawImage(im, Math.round(o.x - fw / 2), Math.round(cy - fh / 2), Math.round(fw), Math.round(fh));
    const nm = sh.name || (FISH[sh.fish] ? FISH[sh.fish].n : '물고기');
    const lbl = nm + ' ' + Math.round(sh.cm || 0) + 'cm';
    g.font = 'bold 9px NeoDunggeunmo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(lbl).width;
    g.fillStyle = 'rgba(24,32,44,0.78)'; g.fillRect(Math.round(o.x - tw / 2 - 4), Math.round(cy - fh / 2 - 15), Math.round(tw + 8), 12);
    g.fillStyle = sh.rarity === 'legend' ? '#ffd452' : '#fff8e6'; g.fillText(lbl, Math.round(o.x), Math.round(cy - fh / 2 - 9));
    headY = o.y - (SHOW.ay - SHOW.handY) * s - fh - 26;
  } else {
    const spr = set.player[dirIdx] && set.player[dirIdx][frame];
    if (spr) g.drawImage(spr, Math.round(feetX - PF.ax * s), Math.round(feetY - PF.ay * s), Math.round(PF.fw * s), Math.round(PF.fh * s));
  }
  // v1.1: 친구가 낚시 중이면 낚싯대 · 낚싯줄 · 찌 · 물결 · 입질 '!' 를 그린다 (idle 이면 즉시 모두 사라짐)
  if (p.fishing && p.fishing !== 'idle') drawOtherFishing(g, p, feetX, feetY, s, t);
  const bub = (p.bubble && typeof p.bubble === 'object' && p.bubble.until > Date.now() && p.bubble.text) ? p.bubble.text : null;
  if (labels) labels.push({ x: o.x, headY: headY, nick: p.nick || '낚시꾼', bubble: bub });
}

/* ============================================================
   v1.1: 친구 낚시 모션 렌더 — 장착 낚싯대 · 낚싯줄 · 찌 · 물결 링 · 입질 '!' · 릴 떨림
   (서버 move 메세지의 fishing/bx/by/rod 로 전달된 상태만 사용 — idle 이면 호출 안 됨)
   ============================================================ */
function drawFriendFishRings(g, x, y, t, speed, maxR, count, alpha, col) {
  g.save();
  g.strokeStyle = col || 'rgba(228,248,255,0.9)';
  g.lineWidth = 1.25;
  for (let i = 0; i < count; i++) {
    const u = ((t * speed + i / count) % 1 + 1) % 1;
    const r = 3 + u * maxR;
    g.globalAlpha = alpha * (1 - u);
    g.beginPath(); g.ellipse(x, y + 1.5, r, r * 0.42, 0, 0, TAU); g.stroke();
  }
  g.restore();
}
function drawOtherFishing(g, p, feetX, feetY, s, t) {
  const st = p.fishing;
  if (!st || st === 'idle') return;
  const rodIdx = ROD_SPR[p.rod] || 0;
  const hp = chHandPos(p.dir);
  const base = { down: 0.12, up: 0.12, right: -0.42, left: 0.42 }[p.dir] || 0.12;
  let ang = base;
  if (st === 'cast') ang = base - 0.34 + Math.sin(t * 10) * 0.07;                 // 캐스팅 직후 살짝 젖혀진 각
  else if (st === 'wait') ang = base + Math.sin(t * 2.1 + (p.x || 0) * 0.04) * 0.06; // 잔잔한 기울기
  else if (st === 'bite') ang = base + Math.sin(t * 24) * 0.1;                      // 빠른 흔들림
  else if (st === 'mini') ang = base + Math.sin(t * 28) * 0.19 + Math.sin(t * 12.5) * 0.07; // 릴 감는 떨림
  const hx = feetX + (hp.x - PF.ax) * s, hy = feetY + (hp.y - PF.ay) * s;
  const tip = drawHeldRod(g, rodIdx, hx, hy, 23, ang, p.dir);

  const bx = Math.round(p.bx || 0), by = Math.round(p.by || 0);
  const mini = st === 'mini', bite = st === 'bite';
  let bobberX = bx, bobberY = by, jump = 0;
  if (st === 'wait') bobberY += Math.sin(t * 3 + bx * 0.1) * 1.5;
  else if (bite) { jump = Math.abs(Math.sin(t * 18)) * 4; bobberX += Math.sin(t * 40) * 1.2; bobberY += jump * 0.4; }
  else if (mini) { bobberX += Math.sin(t * 22) * 2.6; bobberY += Math.abs(Math.sin(t * 15)) * 1.6; }

  // 1) 낚싯줄 — 로드 끝(tip) → 찌 꼭대기 (살짝 처지는 곡선)
  const lineEndY = bobberY - 14;
  g.strokeStyle = bite ? 'rgba(255,246,214,0.95)' : 'rgba(240,246,250,0.8)';
  g.lineWidth = bite ? 1.15 : 0.9;
  g.beginPath(); g.moveTo(tip.x, tip.y);
  g.quadraticCurveTo((tip.x + bobberX) / 2, (tip.y + lineEndY) / 2 + (mini ? 2 : 5.5), bobberX, lineEndY);
  g.stroke();

  // 2) 물결 링 — 대기(잔물결) / 입질(격렬) / 릴(첨벙임)
  if (st === 'wait') drawFriendFishRings(g, bx, by, t, 0.55, 17, 2, 0.95, 'rgba(236,252,255,1)');
  else if (bite) drawFriendFishRings(g, bx, by, t, 1.9, 26, 3, 0.95, 'rgba(255,250,225,1)');
  else if (mini) drawFriendFishRings(g, bx, by, t, 2.3, 22, 3, 0.9, 'rgba(214,247,255,1)');
  else if (st === 'cast') drawFriendFishRings(g, bx, by, t, 0.9, 14, 1, 0.8, 'rgba(232,251,255,0.95)');

  // 3) 찌 (물표면 하이라이트 → 물그림자 → 몸통 → 빨간 띠 → 꼭지) + 잔물결 반짝임
  g.fillStyle = 'rgba(240,252,255,0.5)'; g.beginPath(); g.ellipse(bobberX, by + 2, 10, 3.4, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(24,50,64,0.32)'; g.beginPath(); g.ellipse(bobberX, by + 2.5, 8, 3.2, 0, 0, TAU); g.fill();
  g.fillStyle = '#3a2418'; g.fillRect(bobberX - 4, bobberY - 9, 8, 10);
  g.fillStyle = '#f4f0ea'; g.fillRect(bobberX - 4, bobberY - 9, 8, 5);
  g.fillStyle = '#e0443a'; g.fillRect(bobberX - 4, bobberY - 4, 8, 5);
  g.fillStyle = '#3a2418'; g.fillRect(bobberX - 1, bobberY - 15, 2, 6);
  const gl = (Math.sin(t * 2.6 + (p.id || 0) * 1.7) + 1) / 2;
  if (gl > 0.55) { g.fillStyle = 'rgba(255,255,255,' + ((gl - 0.55) * 1.4).toFixed(2) + ')'; g.fillRect(bobberX - 2, bobberY - 8, 2, 2); }

  // 4) 미니게임(릴): 찌 주변 물방울이 튀는 첨벙임
  if (mini) {
    for (let i = 0; i < 6; i++) {
      const ph = t * 7 + i * 1.3;
      const a = Math.abs(Math.sin(ph));
      if (a < 0.3) continue;
      g.fillStyle = 'rgba(235,252,255,' + (0.55 + a * 0.45).toFixed(2) + ')';
      const dx = Math.sin(ph * 1.7 + i) * 11, dy = -a * 8;
      g.fillRect(Math.round(bx + dx), Math.round(by - 3 + dy), 2, 2);
      if (i % 2 === 0) g.fillRect(Math.round(bx + dx) + 1, Math.round(by - 3 + dy) - 2, 1, 1);
    }
  }

  // 5) 입질 '!' — 찌 위에서 통통 튀는 또렷한 느낌표 배지
  if (bite) {
    const bounce = Math.abs(Math.sin(t * 11)) * 5;
    const ex = bx, ey = Math.min(by - 32, bobberY - 28) - bounce;
    g.beginPath(); g.arc(ex, ey, 9, 0, TAU);
    g.fillStyle = 'rgba(34,24,12,0.92)'; g.fill();
    g.lineWidth = 1.8; g.strokeStyle = '#ffe27a'; g.stroke();
    g.font = 'bold 14px NeoDunggeunmo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffe27a'; g.fillText('!', ex, ey + 0.5);
  }
}

/* ============================================================
   프레임 틱 (대회 남은 시간 · 거래 신청 팝업 카운트다운)
   ============================================================ */
function multiUiTick(dt) {
  R.multiTick = (R.multiTick || 0) + dt;
  if (R.multiTick < 0.25) return;
  R.multiTick = 0;
  if (!isMultiMode()) return;
  // 받은 거래 신청 팝업
  if (TRADE.reqs.length) {
    const now = Date.now();
    const before = TRADE.reqs.length;
    TRADE.reqs = TRADE.reqs.filter((r) => r.expiresAt > now);
    if (TRADE.reqs.length !== before) { renderTradeReqPopup(); if (R.modal && R.modal.type === 'online') renderOnlineModal(); }
    else {
      const l = $('#treq-left');
      if (l) l.textContent = String(Math.max(0, Math.ceil((TRADE.reqs[0].expiresAt - now) / 1000)));
    }
  }
  // 진행 중인 대회 남은 시간
  if (R.modal && R.modal.type === 'online' && ONLINE_TAB.cur === 'tour' && net && net.tournament) {
    const t = net.tournament;
    if (t.status === 'running') {
      const rem = $('#tour-remain'); if (rem) rem.textContent = tourRemainText(t);
    }
  }
  if (TRADE.requesting && Date.now() - TRADE.reqAt > 4200) {
    TRADE.requesting = false;
    if (R.modal && R.modal.type === 'online') renderOnlineModal();
  }
}
