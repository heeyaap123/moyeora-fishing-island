/* ============================================================
   52_chatlog — v1.1 채팅 기록 (최근 50줄 · 스크롤 · 접기)
   · 내 말풍선(sendBubble) · 친구 말풍선(net 'chat') · 짧은 시스템 알림(입장/퇴장 · 전설 · 거래)
   · 데스크톱: 핫바 왼쪽 위의 작은 반투명 남색 카드 (헤더 + 접기 버튼 · 기본 펼침)
   · 모바일(터치): 기본 접힘 — 핫바·조이스틱을 가리지 않는 💬 배지(안 읽음 숫자 점) → 탭하면 열림
   · 모든 텍스트는 textContent 로만 그려 XSS 안전 · 이미 맨 아래를 보고 있을 때만 자동 스크롤
   ============================================================ */
const CHATLOG_MAX = 50;
let chatLog = [];                       // [{ kind: 'me' | 'friend' | 'sys', nick, text, ts }]
const CHATLOG_UI = { open: true, unread: 0, inited: false, touch: false };

function chatLogBadgeMode() {
  if (typeof isTouchMode === 'function' && isTouchMode()) return true;
  return typeof window !== 'undefined' && window.innerWidth <= 700;
}
function chatLogEls() {
  return {
    panel: document.getElementById('chatlog'), body: document.getElementById('cl-body'),
    head: document.getElementById('cl-head'), toggle: document.getElementById('cl-toggle'),
    badge: document.getElementById('cl-badge'), dot: document.getElementById('cl-dot'),
    unread: document.getElementById('cl-unread'),
  };
}
function chatLogVisible() {
  const e = chatLogEls();
  if (!e.panel) return false;
  if (e.panel.classList.contains('hidden') || e.panel.classList.contains('collapsed')) return false;
  return true;
}
function chatLogUpdateBadge() {
  const e = chatLogEls();
  const n = CHATLOG_UI.unread | 0;
  if (e.dot) { e.dot.textContent = n > 99 ? '99+' : String(n); e.dot.classList.toggle('hidden', n <= 0); }
  if (e.unread) { e.unread.textContent = n > 0 ? ('● ' + (n > 99 ? '99+' : n)) : ''; e.unread.classList.toggle('on', n > 0); }
  if (e.badge) e.badge.classList.toggle('has-unread', n > 0);
}

/** 패널 열기/닫기 — 데스크톱은 '접힌 헤더 ↔ 펼친 카드', 모바일은 '💬 배지 ↔ 펼친 카드' */
function chatLogSetOpen(open) {
  CHATLOG_UI.open = !!open;
  const e = chatLogEls(); if (!e.panel) return;
  const badgeMode = chatLogBadgeMode();
  CHATLOG_UI.touch = badgeMode;
  if (badgeMode) {
    e.panel.classList.toggle('hidden', !CHATLOG_UI.open);
    e.panel.classList.remove('collapsed');
    if (e.badge) e.badge.classList.toggle('hidden', CHATLOG_UI.open);
  } else {
    e.panel.classList.remove('hidden');
    e.panel.classList.toggle('collapsed', !CHATLOG_UI.open);
    if (e.badge) e.badge.classList.add('hidden');
  }
  if (e.toggle) {
    e.toggle.textContent = CHATLOG_UI.open ? '▾' : '▸';
    e.toggle.title = CHATLOG_UI.open ? '채팅 기록 접기' : '채팅 기록 펼치기';
    e.toggle.setAttribute('aria-expanded', CHATLOG_UI.open ? 'true' : 'false');
  }
  if (CHATLOG_UI.open) { CHATLOG_UI.unread = 0; chatLogRender(); }
  chatLogUpdateBadge();
}
function chatLogToggle() { chatLogSetOpen(!CHATLOG_UI.open); }

function chatLogClear() {
  chatLog.length = 0; CHATLOG_UI.unread = 0;
  chatLogRender(); chatLogUpdateBadge();
}

/** 기록 그리기 — textContent 만 사용(HTML 주입 없음). 맨 아래를 보고 있었을 때만 자동 스크롤 */
function chatLogRender() {
  const e = chatLogEls(); if (!e.body) return;
  const body = e.body;
  const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight <= 28;
  const keepTop = body.scrollTop;
  body.textContent = '';
  if (!chatLog.length) {
    const em = document.createElement('div');
    em.className = 'cl-empty';
    em.textContent = '아직 채팅 기록이 없어요 — Enter 로 대화를 시작해 보세요';
    body.appendChild(em);
  }
  for (let i = 0; i < chatLog.length; i++) {
    const it = chatLog[i];
    const row = document.createElement('div');
    row.className = 'cl-row cl-' + it.kind;
    if (it.kind === 'sys') {
      row.textContent = '· ' + it.text;
    } else {
      const who = document.createElement('span');
      who.className = 'cl-who';
      who.textContent = (it.kind === 'me' ? '나' : (it.nick || '친구')) + ': ';
      const msg = document.createElement('span');
      msg.className = 'cl-msg';
      msg.textContent = it.text;
      row.appendChild(who); row.appendChild(msg);
    }
    body.appendChild(row);
  }
  if (nearBottom) body.scrollTop = body.scrollHeight;
  else body.scrollTop = Math.min(keepTop, Math.max(0, body.scrollHeight - body.clientHeight));
}

/** 새 줄 추가 (최근 50줄만 유지) */
function chatLogPush(kind, nick, text) {
  let t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (t.length > 96) t = t.slice(0, 95) + '…';
  const k = kind === 'sys' ? 'sys' : (kind === 'me' ? 'me' : 'friend');
  const it = { kind: k, nick: nick ? String(nick).slice(0, 12) : '', text: t, ts: Date.now() };
  chatLog.push(it);
  while (chatLog.length > CHATLOG_MAX) chatLog.shift();
  chatLogRender();
  if (!chatLogVisible() && k !== 'me') CHATLOG_UI.unread = Math.min(99, CHATLOG_UI.unread + 1);
  chatLogUpdateBadge();
  return it;
}

/** 레이아웃(터치 ↔ 데스크톱) 전환 시 기본 상태로 맞춤 */
function chatLogSyncLayout(forceCollapse) {
  const badgeMode = chatLogBadgeMode();
  if (badgeMode !== CHATLOG_UI.touch || forceCollapse) {
    CHATLOG_UI.touch = badgeMode;
    CHATLOG_UI.open = !badgeMode;
    chatLogSetOpen(CHATLOG_UI.open);
  }
}

function initChatLog() {
  const e = chatLogEls(); if (!e.panel || CHATLOG_UI.inited) return;
  CHATLOG_UI.inited = true;
  if (e.toggle) e.toggle.addEventListener('click', (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    try { AudioSys.sfx('click'); } catch (err) { }
    chatLogToggle();
  });
  if (e.head) e.head.addEventListener('click', (ev) => {
    if (ev.target && ev.target.id === 'cl-toggle') return;
    if (!chatLogBadgeMode() && !CHATLOG_UI.open) { chatLogSetOpen(true); }
  });
  if (e.badge) e.badge.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    try { AudioSys.sfx('click'); } catch (err) { }
    chatLogSetOpen(true);
  });
  // 모바일에서 펼친 카드: 헤더(토글 버튼 포함)를 누르면 💬 배지로 접힌다
  if (e.head) e.head.addEventListener('pointerdown', (ev) => {
    if (!chatLogBadgeMode() || !CHATLOG_UI.open) return;
    ev.preventDefault();
    chatLogSetOpen(false);
  });
  window.addEventListener('resize', () => { chatLogSyncLayout(false); });
  CHATLOG_UI.touch = chatLogBadgeMode();
  CHATLOG_UI.open = !CHATLOG_UI.touch;      // 데스크톱: 펼침 · 모바일: 💬 배지로 시작
  chatLogSetOpen(CHATLOG_UI.open);
  chatLogRender();
}
