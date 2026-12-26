/* ============================================================
   60_main — 화면 전환 · 타이틀/캐릭터 생성 렌더 · 월드 렌더 루프 ·
              입력 바인딩 · 터치 조작 · 부팅
   ============================================================ */
let CV = null, CTX = null;

function computeZoom(vw, vh) {
  return 1;
}
function resizeCanvas() {
  const rs = SET.resScale === '75' ? 0.75 : 1;
  // v8: PC 일반 모니터(dpr=1)에서도 강제 2x 고해상도 백버퍼 적용 — 도트·캔버스 글씨 흐림 제거!
  const dpr = Math.max(2, Math.min(3, window.devicePixelRatio || 1));
  const vw = Math.max(320, window.innerWidth), vh = Math.max(240, window.innerHeight);
  const cw = Math.max(320, Math.round(vw * rs * dpr)), ch = Math.max(240, Math.round(vh * rs * dpr));
  CV.width = cw; CV.height = ch;
  CV.style.width = vw + 'px';
  CV.style.height = vh + 'px';
  R.zoom = computeZoom(vw, vh);
  R.vw = vw / R.zoom; R.vh = vh / R.zoom; R.px = cw / R.vw;
  R.dpr = dpr;
  R.quality = SET.quality;
  CTX = CV.getContext('2d');
  CTX.setTransform(R.px, 0, 0, R.px, 0, 0);
  CTX.imageSmoothingEnabled = false;
}
function applySettings() {
  R.quality = SET.quality;
  AudioSys.setVolumes(SET.bgm, SET.sfx);
  resizeCanvas();
  if (R.screen === 'game' && R.modal && R.modal.type === 'bag') renderBagModal();
}

/* ============================================================
   화면 전환
   ============================================================ */
function showScreen(name) {
  R.screen = name;
  $('#scr-title').classList.toggle('hidden', name !== 'title');
  $('#scr-create').classList.toggle('hidden', name !== 'create');
  $('#scr-game').classList.toggle('hidden', name !== 'game');
  document.body.dataset.screen = name;
}
function refreshTitle() {
  refreshSaveMeta();
  const menu = $('#title-menu'); if (!menu) return;
  const sm = SAVE_META.solo;
  let h = '';
  if (sm) h += '<button class="tbtn t-green" id="tb-continue"><span class="t-main">이어하기</span><span class="t-sub">' + escHTML(sm.nick || '낚시꾼') + ' · ' + (sm.day || 1) + '일차 · ' + fmtN(sm.coins || 0) + 'G</span></button>';
  h += '<button class="tbtn t-yellow" id="tb-solo"><span class="t-main">새 게임 (솔로)</span></button>';
  h += '<button class="tbtn t-blue" id="tb-multi"><span class="t-main">멀티 게임</span></button>';
  h += '<button class="tbtn t-cream" id="tb-settings"><span class="t-main">설정</span></button>';
  h += '<button class="tbtn t-coral" id="tb-quit"><span class="t-main">나가기</span></button>';
  menu.innerHTML = h;
  const note = $('#title-note'); if (note) { note.textContent = ''; note.classList.add('hidden'); }
  const cont = $('#tb-continue'); if (cont) cont.onclick = () => { AudioSys.init(); AudioSys.sfx('click'); continueSlot('solo'); };
  $('#tb-solo').onclick = () => {
    AudioSys.init(); AudioSys.sfx('click');
    if (hasSave('solo')) openModal('confirm', { title: '새 게임 (솔로)', text: '기존 솔로 저장(닉네임 ' + escHTML((SAVE_META.solo || {}).nick || '') + ')을 덮어쓰고<br>새 캐릭터로 시작할까요?', yes: '새로 시작', no: '취소', fn: () => openCreate('solo') });
    else openCreate('solo');
  };
  $('#tb-multi').onclick = () => { AudioSys.init(); AudioSys.sfx('click'); openModal('multi'); };
  $('#tb-settings').onclick = () => { AudioSys.init(); AudioSys.sfx('click'); openModal('settings'); };
  $('#tb-quit').onclick = () => {
    AudioSys.sfx('click');
    try { window.close(); } catch (e) { }
    setTimeout(() => {
      const n = $('#title-note'); if (n) { n.textContent = '앱 상단 뒤로가기 버튼으로 나가 주세요'; n.classList.remove('hidden'); }
    }, 150);
  };
}
function openCreate(slot) {
  R.createSlot = slot;
  R.tempLook = Object.assign({}, DEFAULT_LOOK);
  R.previewDir = 'down';
  buildPlayerSprites(R.tempLook);
  const inp = $('#create-nick'); inp.value = '';
  $('#create-slot-tag').textContent = slot === 'multi' ? '멀티 캐릭터' : '솔로';
  renderDressUpEditor($('#create-palettes'), R.tempLook, () => { buildPlayerSprites(R.tempLook); });
  const dl = $('#create-dir-label'); if (dl) dl.textContent = CH_DIR_LABEL.down;
  updateCreateName('');
  showScreen('create');
  setTimeout(() => { if (window.innerWidth >= 700) inp.focus(); }, 60);
}
/* 미리보기 360° 회전 (◀ = 왼쪽, ▶ = 오른쪽) */
const ROT_ORDER = ['down', 'right', 'up', 'left'];
function rotatePreview(delta) {
  const cur = ROT_ORDER.indexOf(R.previewDir || 'down');
  R.previewDir = ROT_ORDER[(cur + delta + 4) % 4];
  const a = $('#create-dir-label'), b = $('#wd-dir-label');
  if (a) a.textContent = CH_DIR_LABEL[R.previewDir];
  if (b) b.textContent = CH_DIR_LABEL[R.previewDir];
  AudioSys.sfx('click');
}
function updateCreateName(nick) {
  const el = $('#create-preview-name'); if (el) el.textContent = (nick && nick.trim()) ? nick.trim().slice(0, 10) : '닉네임';
}
function confirmCreate() {
  const inp = $('#create-nick');
  let nick = (inp.value || '').trim().replace(/\s+/g, ' ');
  if (!nick) { toast('닉네임을 입력해 주세요 (1~10글자)', 'bad'); inp.classList.add('shake'); setTimeout(() => inp.classList.remove('shake'), 400); inp.focus(); return; }
  if (nick.length > 10) nick = nick.slice(0, 10);
  const slot = R.createSlot || 'solo';
  // v7: 멀티 캐릭터는 서버 계정으로 접속한다 (로컬 세이브 없음 · 성공 시 서버 세이브를 불러와 시작)
  if (slot === 'multi') {
    const look = normalizeLook(R.tempLook);
    AudioSys.init(); AudioSys.sfx('tutDone');
    connectMulti(nick, look);
    return;
  }
  S = defaultState(slot);
  S.nick = nick; S.look = normalizeLook(R.tempLook);
  ensureQuests();
  AudioSys.init(); AudioSys.sfx('tutDone');
  enterGame(true);
}
function continueSlot(slot) {
  if (!loadSlot(slot)) { toast('저장된 캐릭터를 불러오지 못했어요', 'bad'); return; }
  enterGame(false);
}
function enterGame(fresh) {
  R.started = true; R.slot = S.slot;
  buildPlayerSprites(S.look);
  R.curtain = null; R.dialogue = null; R.modal = null;
  R.netMoveSig = ''; R.multiTick = 0;
  const lb = $('#legend-banner'); if (lb) { lb.classList.add('hidden'); lb.classList.remove('show'); }
  renderTradeReqPopup();
  R.banner = { text: '', sub: '', t: 0, max: 0, kind: '' };
  R.bubble = { text: '', t: 0, max: 0 };
  R.saveT = 0; R.shake = 0; R.autoSaveT = null; R.fade = 0;
  ensureQuests();
  // v6: 저장된 현재 섬 적용 (맵·마스크·NPC·조명·음악)
  if (!S.unlockedIslands) S.unlockedIslands = [true, false, false, false];
  if (!S.unlockedIslands[S.island || 0]) S.island = 0;
  applyIsland(S.island || 0, { keepPos: true });
  showScreen('game');
  if (isTouchMode()) showTouchUI(); else hideTouchUI();
  updateHUD(); updateHotbar(); updateTutUI(); updateMultiBadge();
  AudioSys.init(); AudioSys.resume(); AudioSys.setTrack(WORLD.theme || 'calm');
  if (fresh) {
    toast(ISLANDS[S.island || 0].name + '에 온 걸 환영해요, ' + S.nick + '님!', 'good');
    if (!S.tut.done) banner('산호초 섬', '박씨 할아버지에게 말을 걸어 낚싯대를 받아 보세요', 4.2, 'good');
  } else {
    toast(S.nick + '님, 다시 오셨네요! (' + S.day + '일차 · ' + ISLANDS[S.island || 0].name + ')', 'good');
  }
}
function backToTitle() {
  // v7: 멀티 — 서버에 마지막으로 한 번 저장(가능하면)하고 연결을 정리한다
  const n = net;
  if (S && S.slot === 'multi' && n) {
    const inTrade = TRADE.open;
    net = null;                       // 이후 이 세션의 이벤트·저장 콜백은 모두 무시됨
    let done = false;
    const finish = () => { if (done) return; done = true; try { n.disconnect(); } catch (e) { } };
    if (inTrade && TRADE.tradeId) { try { n.tradeCancel(TRADE.tradeId); } catch (e) { } }
    try {
      // 거래 중에는 서버가 save_now 를 거부하므로(작업본 보호) 끊기만 하면 100% 복구된다
      if (n.joined && !inTrade) n.saveNow(S).then(finish).catch(finish); else finish();
    } catch (e) { finish(); }
    setTimeout(finish, 1200);
  } else if (S) writeSave(true);
  netCleanupOnTitle();
  R.started = false;
  closeChat();
  R.modal = null; $('#modal-root').innerHTML = '';
  R.curtain = null; R.dialogue = null;
  showScreen('title');
  refreshTitle();
  AudioSys.setTrack('title');
}

/* ============================================================
   타이틀 렌더 (배경 · 갈매기 · 물빛)
   ============================================================ */
const TITLE_SPOTS = [];
(function seedTitleSpots() {
  let s = 42424242;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < 52; i++) TITLE_SPOTS.push({ x: 0.58 + rnd() * 0.40, y: 0.14 + rnd() * 0.80, ph: rnd() * TAU, sp: 0.7 + rnd() * 1.5, k: rnd() });
})();
const TITLE_GULLS = [{ x: 0.05, y: 0.16, sp: 0.030, sc: 1.0 }, { x: 0.30, y: 0.10, sp: 0.022, sc: 0.7 }, { x: 0.62, y: 0.22, sp: 0.026, sc: 0.85 }];
function renderTitle(dt) {
  const g = CTX; const t = R.t;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  const cw = CV.width, ch = CV.height;
  const bg = SPR.titlebg;
  const sc = Math.max(cw / bg.width, ch / bg.height) * 1.07;
  const dw = bg.width * sc, dh = bg.height * sc;
  const sway = Math.sin(t * 0.22) * cw * 0.008, swayY = Math.cos(t * 0.17) * ch * 0.006;
  g.drawImage(bg, Math.round((cw - dw) / 2 + sway), Math.round((ch - dh) / 2 + swayY), Math.round(dw), Math.round(dh));
  // 바다 반짝임
  for (const s of TITLE_SPOTS) {
    const tw = Math.sin(t * s.sp + s.ph);
    if (tw > 0.45) {
      const sx = (cw - dw) / 2 + sway + s.x * dw, sy = (ch - dh) / 2 + swayY + s.y * dh;
      g.fillStyle = 'rgba(240,252,255,' + (0.25 + tw * 0.4).toFixed(2) + ')';
      const w = 3 + tw * 7;
      g.fillRect(Math.round(sx - w / 2), Math.round(sy), Math.round(w), 2);
    }
  }
  // 갈매기
  for (const gu of TITLE_GULLS) {
    const gx = ((gu.x + t * gu.sp) % 1.15 - 0.08) * cw;
    const gy = (gu.y * ch) + Math.sin(t * 1.3 + gu.x * 20) * 8 * gu.sc;
    drawGullScreen(g, gx, gy, 30 * gu.sc * Math.max(0.7, cw / 1280), Math.floor(t * 4 + gu.x * 10) % 2);
  }
  // 은은한 비네트
  const vg = g.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,30,40,0.28)');
  g.fillStyle = vg; g.fillRect(0, 0, cw, ch);
}
function drawGullScreen(g, x, y, size, frame) {
  const wing = frame ? -6 : 4;
  g.save(); g.translate(Math.round(x), Math.round(y)); g.scale(size / 26, size / 26);
  g.fillStyle = '#3a3238'; g.beginPath(); g.ellipse(0, 0, 11, 6, 0, 0, TAU); g.fill();
  g.fillStyle = '#f8f6f0'; g.beginPath(); g.ellipse(0, -1, 9.5, 4.8, 0, 0, TAU); g.fill();
  g.fillStyle = '#e8e6e0';
  g.beginPath(); g.moveTo(-2, 0); g.lineTo(-13, wing - 4); g.lineTo(-3, wing * 0.4); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(2, 0); g.lineTo(13, wing - 4); g.lineTo(3, wing * 0.4); g.closePath(); g.fill();
  g.fillStyle = '#f2a23a'; g.beginPath(); g.moveTo(9, -2); g.lineTo(14, 1); g.lineTo(9, 3); g.closePath(); g.fill();
  g.restore();
}

/* ============================================================
   캐릭터 만들기 미리보기 렌더
   ============================================================ */
function renderCreate(dt) {
  const cv = $('#create-prev'); if (!cv || !SPR.player) return;
  const g = c2d(cv);
  // UI 미리보기는 항상 대기 자세 (걷기 애니메이션 없음)
  chPreview(g, cv, R.previewDir || 'down');
}
function renderWardrobePreview(dt) {
  const cv = $('#wd-prev'); if (!cv || !SPR.player) return;
  const g = c2d(cv);
  chPreview(g, cv, R.previewDir || 'down');
}

/* ============================================================
   월드 렌더
   ============================================================ */
function renderWorld(dt) {
  const g = CTX; const t = R.t;
  const px = R.px, Z = R.zoom;
  const p = R.player;
  // 카메라 목표
  let tx, ty;
  if (R.vw >= WORLD.w) tx = (WORLD.w - R.vw) / 2; else tx = clamp(p.x - R.vw / 2, 0, WORLD.w - R.vw);
  if (R.vh >= WORLD.h) ty = (WORLD.h - R.vh) / 2; else ty = clamp(p.y - R.vh / 2, -10, WORLD.h - R.vh);
  const k = 1 - Math.pow(0.0008, dt);
  R.cam.x = lerp(R.cam.x, tx, k); R.cam.y = lerp(R.cam.y, ty, k);
  if (Math.abs(R.cam.x - tx) > 200) R.cam.x = tx;
  if (Math.abs(R.cam.y - ty) > 200) R.cam.y = ty;
  let shx = 0, shy = 0;
  if (R.shake > 0) { shx = rand(-1, 1) * R.shake * 5; shy = rand(-1, 1) * R.shake * 5; R.shake = Math.max(0, R.shake - dt * 1.6); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#123c4e'; g.fillRect(0, 0, CV.width, CV.height);
  g.imageSmoothingEnabled = false;
  const s = px * Z;
  g.setTransform(s, 0, 0, s, -Math.round((R.cam.x + shx) * s), -Math.round((R.cam.y + shy) * s));

  drawWorldMap(g, R, t);
  drawRipples(g, R);
  // 찌
  drawBobber(g, R, t);
  // v1.1: 해변에 밀려온 쓰레기 (모래사장 위 · 캐릭터 아래 레이어)
  drawBeachTrash(g, R, t);

  // Y 정렬 개체 (플레이어 · NPC · 가로등 전경 — 발밑 y 기준 Stardew식 깊이 정렬)
  const ents = [];
  for (const n of R.npcs) { if (!npcVisible(n)) continue; ents.push({ y: n.y, f: () => drawNpcSprite(g, n, t, R) }); }
  ents.push({ y: p.y, f: () => drawPlayerSprite(g, R, t) });
  if (SPR.lampFg && SPR.lamp) ents.push({ y: SPR.lamp.sortY, f: () => drawLampFg(g) });
  for (const fl of R.flopping) ents.push({ y: fl.y, f: () => { } });
  // v7: 멀티 — 같은 섬에 있는 친구 캐릭터들 (Y-sort · 이름표·말풍선은 아래에서 위로)
  const netLabels = [];
  if (isMultiMode() && net && net.others && net.others.size) {
    for (const o of net.others.values()) {
      if (!o || (o.island | 0) !== ((S.island || 0) | 0)) continue;
      normalizeOther(o);
      ents.push({ y: o._v.y, f: () => drawOtherPlayer(g, o, t, dt, netLabels) });
    }
  }
  ents.sort((a, b) => a.y - b.y);
  for (const e of ents) e.f();
  drawFlopping(g, R, t);

  // 파티클
  for (const pt of R.particles) {
    g.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    g.fillStyle = pt.col; g.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
  }
  g.globalAlpha = 1;

  // 머리 위 이름표 + 말풍선 (자랑 중이면 물고기 위로)
  // v7: 멀티 친구 이름표·말풍선 (엔츠 위에 올려 그린다)
  for (const L of netLabels) {
    drawNameTag(g, L.x, L.headY - 2, L.nick, { col: '#c8f0ff' });
    if (L.bubble) drawBubble(g, L.x, L.headY - 16, L.bubble);
  }
  let headY = p.y - 77;
  if (R.held >= 0) {
    const it = S.bag[R.held];
    if (it && it.k === 'fish') {
      const fw = clamp(14 + Math.max(1, it.cm) * 0.48, 16, 92);
      const im = SPR.fish[it.sp]; const fh = fw * im.height / im.width;
      headY = p.y - (SHOW.ay - SHOW.handY) * PF.scale - fh - 26;
    }
  }
  g.font = 'bold 11px NeoDunggeunmo, monospace';
  drawNameTag(g, p.x, headY - 2, S.nick, { col: '#fff6d8' });
  if (R.bubble.t > 0) drawBubble(g, p.x, headY - 16, R.bubble.text);
  // 상호작용 프롬프트
  if (R.promptTarget && R.promptKey) {
    const o = R.promptTarget;
    const oy = o.id && R.npcs.includes(o) ? o.y - o.h - 8 : (o.chest !== undefined ? o.y - 34 : (o.kind === 'beach' ? o.y - 26 : o.y - 12));
    drawPrompt(g, o.x, oy, R.promptKey, t);
  }

  // 밤 · 날씨 · 섬 분위기
  drawAmbient(g, R, t);
  drawNight(g, R, t);
  drawWeather(g, R, t);

  g.setTransform(1, 0, 0, 1, 0, 0);
  // 커튼 전환
  drawCurtainOverlay();
  // 섬 이동 페이드
  if (R.fade > 0) { g.fillStyle = 'rgba(8,14,22,' + clamp(R.fade, 0, 1).toFixed(3) + ')'; g.fillRect(0, 0, CV.width, CV.height); }
}

function drawBobber(g, R, t) {
  const F = R.fish;
  if (F.state === 'idle' || F.state === 'mg') return;
  const bx = Math.round(F.bob.x), by = Math.round(F.bob.y);
  if (F.state === 'bite') {
    const k = 1 - F.biteT / F.biteMax;
    const jump = Math.abs(Math.sin(t * 18)) * 4;
    g.fillStyle = '#3a2418'; g.beginPath(); g.ellipse(bx, by + 2 + jump * 0.4, 8, 4, 0, 0, TAU); g.fill();
    g.fillStyle = '#f4f0ea'; g.fillRect(bx - 4, by - 10 - jump, 8, 10);
    g.fillStyle = '#e0443a'; g.fillRect(bx - 4, by - 4 - jump, 8, 4);
    g.fillStyle = '#3a2418'; g.fillRect(bx - 1, by - 16 - jump, 2, 6);
    // 느낌표
    const fs = 20 + Math.sin(t * 14) * 3;
    g.font = 'bold ' + fs + 'px NeoDunggeunmo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#3a2418'; g.fillText('!', bx + 1.5, by - 34 + 1.5);
    g.fillStyle = F.catch && F.catch.grade === 'legend' ? '#ffd452' : '#ffe27a'; g.fillText('!', bx, by - 34);
    // 남은 시간 바
    g.fillStyle = 'rgba(20,30,40,0.7)'; g.fillRect(bx - 22, by - 58, 44, 6);
    g.fillStyle = F.catch && F.catch.grade === 'legend' ? '#ffd452' : '#8ff07a'; g.fillRect(bx - 21, by - 57, 42 * (1 - k), 4);
  } else {
    const dip = (R.bobDip > 0) ? Math.sin((0.28 - R.bobDip) / 0.28 * Math.PI) * 3 : 0;
    if (R.bobDip > 0) R.bobDip = Math.max(0, R.bobDip - 0.016);
    const bob = Math.sin(t * 3 + F.bob.x * 0.1) * 1.5;
    g.fillStyle = 'rgba(240,252,255,0.55)'; g.beginPath(); g.ellipse(bx, by + 2, 9, 3, 0, 0, TAU); g.fill();
    g.fillStyle = '#3a2418'; g.fillRect(bx - 4, by - 9 + bob + dip, 8, 10);
    g.fillStyle = '#e0443a'; g.fillRect(bx - 4, by - 4 + bob + dip, 8, 5);
    g.fillStyle = '#f4f0ea'; g.fillRect(bx - 4, by - 9 + bob + dip, 8, 5);
    g.fillStyle = '#3a2418'; g.fillRect(bx - 1, by - 15 + bob + dip, 2, 6);
  }
}

function drawCurtainOverlay() {
  const c = R.curtain; if (!c) return;
  const g = CTX; const W = CV.width, H = CV.height;
  let k;
  if (c.phase === 'close') k = clamp(c.t / 0.55, 0, 1);
  else if (c.phase === 'hold') k = 1;
  else k = clamp(1 - c.t / 0.55, 0, 1);
  k = k * k * (3 - 2 * k);
  if (k <= 0.001) return;
  const panelW = Math.max(4, (W / 2 + 6) * k);
  const drawPanel = (x0, w, side) => {
    // 어두운 극장 배경
    const base = g.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, '#4a0d12'); base.addColorStop(1, '#2e070b');
    g.fillStyle = base; g.fillRect(x0, 0, w, H);
    // 주름
    const fold = Math.max(14, W / 42);
    for (let x = 0; x < w; x += fold) {
      const grd = g.createLinearGradient(x0 + x, 0, x0 + x + fold, 0);
      grd.addColorStop(0, '#7a141c'); grd.addColorStop(0.35, '#c0282f'); grd.addColorStop(0.65, '#a31d26'); grd.addColorStop(1, '#69101a');
      g.fillStyle = grd; g.fillRect(x0 + x, 0, fold - 1, H);
    }
    // 금색 커튼띠
    g.fillStyle = '#e3b03c'; g.fillRect(x0, H * 0.09, w, Math.max(4, H * 0.012));
    g.fillRect(x0, H * 0.88, w, Math.max(4, H * 0.012));
    // 안쪽 끝 술장식
    const ex = side === 'L' ? x0 + w - Math.max(5, W * 0.006) : x0;
    g.fillStyle = '#ffd24a'; g.fillRect(ex, 0, Math.max(5, W * 0.006), H);
    g.fillStyle = '#8a5a12'; g.fillRect(ex + (side === 'L' ? Math.max(5, W * 0.006) : -2), 0, 2, H);
  };
  drawPanel(0, panelW, 'L');
  drawPanel(W - panelW, panelW, 'R');
  // 커튼 다 모였을 때 가운데 이음새
  if (k > 0.95) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(W / 2 - 2, 0, 4, H); }
}

/* ============================================================
   프레임 스텝
   ============================================================ */
let _lastTs = 0;
function step(dt) {
  R.t += dt;
  if (R.fade > 0) R.fade = Math.max(0, R.fade - dt * 1.7);
  if (R.screen !== 'game' || !R.started) return;
  updateBanner(dt);
  if (R.bubble.t > 0) R.bubble.t -= dt;
  updateCurtain(dt);
  if (R.started) tickWorld(dt);
  updatePlayer(dt);
  if (!R.modal && !R.dialogue && !R.curtain) {
    if (R.mg) updateMinigame(dt);
    else updateFishing(dt);
  }
  // v1.1: 멀티 — 내 낚시 모션 상태(cast/wait/bite/mini/idle + 찌 좌표 + 낚싯대)를 친구들에게 동기화
  if (isMultiMode()) netFishSync();
  if (!R.modal && !R.curtain) updateFlopping(dt);
  updateParticles(R.particles, dt);
  for (let i = R.ripples.length - 1; i >= 0; i--) {
    const r = R.ripples[i]; r.life -= dt;
    if (r.life <= 0) { R.ripples.splice(i, 1); continue; }
    const u = 1 - r.life / r.max; r.r = lerp(2, r.rMax, 1 - Math.pow(1 - u, 2));
  }
  updatePrompt();
  // v7: 멀티 실시간 UI (대회 남은 시간 · 거래 신청 팝업 카운트다운)
  multiUiTick(dt);
  // HUD 시간 표시 주기 갱신
  R.hudT = (R.hudT || 0) + dt;
  if (R.hudT > 1) { R.hudT = 0; updateHUD(); }
  // 모달 내 실시간 미리보기
  if (R.modal) {
    if (R.modal.type === 'bag') drawInvPreview();
    else if (R.modal.type === 'wardrobe') renderWardrobePreview(dt);
  }
}
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, _lastTs ? (ts - _lastTs) / 1000 : 0.016);
  _lastTs = ts;
  if (!CV) return;
  if (R.screen === 'title') { R.t += dt; renderTitle(dt); }
  else if (R.screen === 'create') { R.t += dt; renderCreate(dt); if (R.curtain) { } }
  else { step(dt); renderWorld(dt); if (R.curtain && !R.modal) { } }
}

/* ============================================================
   입력 바인딩
   ============================================================ */
function selectChoiceKey(d) {
  if (d.choices) chooseDialogue(d); else dlgClose();
}
function bindKeyboard() {
  window.addEventListener('keydown', (e) => {
    // 입력창(닉네임·채팅)에서는 기본 동작
    const tag = (e.target && e.target.tagName) || '';
    if (R.listeningKey) { e.preventDefault(); assignKey(e.code); return; }
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    // v1.1: F11 전체화면 토글 (Electron 래퍼에서는 메인 프로세스가 직접 처리)
    if (e.code === 'F11') { e.preventDefault(); if (!e.repeat) toggleFullscreen(); return; }
    if (R.screen === 'create') { if (e.code === 'Escape') { showScreen('title'); refreshTitle(); } else if (e.code === 'Enter') { confirmCreate(); } return; }
    if (R.screen !== 'game') { if (e.code === 'Escape' && R.modal) modalEscape(); return; }
    if (R.curtain) { if (e.code === 'Escape' && R.curtain.phase === 'hold') exitWardrobe(); return; }
    if (R.modal) {
      if (e.code === 'Escape') { e.preventDefault(); modalEscape(); return; }
      if (R.modal.type === 'bag' && e.code === SET.keys.bag) { e.preventDefault(); closeModal(); return; }
      return;
    }
    if (R.dialogue) {
      const d = R.dialogue;
      if (e.code === 'Escape') { dlgClose(); return; }
      if (d.choices && !d.single) {
        if (e.code === 'Digit1' || e.code === 'Numpad1') chooseDialogue(0);
        else if (e.code === 'Digit2' || e.code === 'Numpad2') chooseDialogue(1);
        else if (e.code === 'Digit3' || e.code === 'Numpad3') chooseDialogue(2);
        else if (e.code === SET.keys.interact || e.code === 'Enter' || e.code === 'Space') dlgClose();
      } else if (e.code === SET.keys.interact || e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') { e.preventDefault(); dlgClose(); }
      return;
    }
    if (R.chat.open) return;
    if (R.mg) {
      const mg = R.mg;
      if (e.code === 'Escape') { cancelCast(true); return; }
      if (mg.style === 'timing' || mg.style === 'pirate') {
        if (e.code === 'Space' || e.code === SET.keys.interact || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) mgPress(); }
      } else if (mg.style === 'rhythm') {
        if (e.code === SET.keys.left || e.code === 'ArrowLeft') { if (!e.repeat) mgRhythmPress('L'); }
        else if (e.code === SET.keys.right || e.code === 'ArrowRight') { if (!e.repeat) mgRhythmPress('R'); }
      } else if (mg.style === 'reel') {
        if (e.code === 'Space' || e.code === SET.keys.interact || e.code === 'Enter') { R.keys[e.code] = true; e.preventDefault(); }
      }
      return;
    }
    if (e.code === SET.keys.bag) { e.preventDefault(); INV_TAB = 'bag'; INV_PAGE = 0; INV_PICK = null; openModal('bag'); return; }
    if (e.code === 'Escape') { e.preventDefault(); openModal('settings'); return; }
    if (e.code === SET.keys.chat || e.code === 'Enter') { e.preventDefault(); openChat(); return; }
    if (e.code === SET.keys.rodToggle) { toggleRodInHand(); return; }
    if (e.code === 'KeyB') { if (!e.repeat) cycleBait(); return; }
    if (e.code === SET.keys.interact) { if (!e.repeat) interactAction(); return; }
    if (e.code === SET.keys.cast) {
      e.preventDefault();
      if (!e.repeat) {
        if (R.fish.state === 'bite') startMinigame();
        else if (R.fish.state === 'cast' || R.fish.state === 'wait') {
          const bx = R.fish.bob.x, by = R.fish.bob.y;
          cancelCast(false);
          spawnRipplesSmall(bx, by);
          AudioSys.sfx('splash');
          toast('찌를 거뒀어요! (미끼 1개 소모)', 'info');
          queueSave();
        }
        else if (R.fish.state === 'idle') interactAction();
      }
      return;
    }
    if (e.code.startsWith('Digit') || e.code.startsWith('Numpad')) {
      const n = parseInt(e.code.replace('Digit', '').replace('Numpad', ''), 10);
      if (n >= 1 && n <= 5) { setHeld(n - 1); return; }
    }
    R.keys[e.code] = true;
  });
  window.addEventListener('keyup', (e) => {
    R.keys[e.code] = false;
  });
  window.addEventListener('blur', () => { R.keys = {}; R.mouse.left = false; R.mouse.right = false; });
}

function bindCanvasPointer() {
  const toWorld = (ev) => {
    const rect = CV.getBoundingClientRect();
    const cx = (ev.clientX - rect.left) / rect.width * R.vw + R.cam.x;
    const cy = (ev.clientY - rect.top) / rect.height * R.vh + R.cam.y;
    return { x: cx, y: cy };
  };
  CV.addEventListener('contextmenu', (e) => e.preventDefault());
  CV.addEventListener('pointerdown', (ev) => {
    if (R.screen !== 'game' || !R.started) return;
    if (R.listeningKey) return;
    if (R.modal || R.dialogue || R.curtain || R.chat.open) return;
    if (ev.button === 2) { R.mouse.right = true; mgReelSet(false); return; }
    if (R.mg) {
      if (R.mg.style === 'timing' || R.mg.style === 'pirate') { mgPress(); }
      else if (R.mg.style === 'reel') { R.mouse.left = true; mgReelSet(true); }
      return;
    }
    if (R.fish.state === 'bite') { startMinigame(); return; }
    if (R.fish.state === 'idle') {
      const w = toWorld(ev);
      // v1.1: 해변 쓰레기를 직접 클릭해 주울 수 있다 (가까이 있을 때)
      const btr = beachTrashAtWorld(w.x, w.y);
      if (btr) { pickBeachTrash(btr); return; }
      tryCastTo(w.x, w.y);
    }
  });
  const up = () => { R.mouse.left = false; R.mouse.right = false; mgReelSet(false); };
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

/* ============================================================
   터치 조작
   ============================================================ */
function showTouchUI() {
  R.touch.enabled = true;
  const el = $('#touch-ui'); if (el) el.classList.remove('hidden');
  // v1.1: 모바일 레이아웃이 되면 채팅 기록은 💬 배지(접힘)로 시작해 조이스틱을 가리지 않는다
  if (typeof chatLogSyncLayout === 'function') chatLogSyncLayout(true);
}
function hideTouchUI() { R.touch.enabled = false; const el = $('#touch-ui'); if (el) el.classList.add('hidden'); if (typeof chatLogSyncLayout === 'function') chatLogSyncLayout(true); }
function bindTouchControls() {
  const joy = $('#joy'), knob = $('#joy-knob');
  let joyId = null;
  const setJoy = (ev) => {
    const r = joy.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (ev.clientX - cx) / (r.width / 2), dy = (ev.clientY - cy) / (r.height / 2);
    const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
    R.touch.moveX = dx; R.touch.moveY = dy;
    knob.style.transform = 'translate(' + (dx * 26).toFixed(1) + 'px,' + (dy * 26).toFixed(1) + 'px)';
  };
  joy.addEventListener('pointerdown', (ev) => { ev.preventDefault(); joyId = ev.pointerId; joy.setPointerCapture(joyId); setJoy(ev); });
  joy.addEventListener('pointermove', (ev) => { if (ev.pointerId === joyId) setJoy(ev); });
  const endJoy = (ev) => { if (ev.pointerId === joyId) { joyId = null; R.touch.moveX = 0; R.touch.moveY = 0; knob.style.transform = 'translate(0,0)'; } };
  joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
  const tap = (id, fn) => { const b = $(id); if (b) b.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); }); };
  tap('#tb-f', () => interactAction());
  tap('#tb-rod', () => toggleRodInHand());
  tap('#tb-bag', () => { if (R.started && !R.modal && !R.dialogue && !R.curtain) { INV_TAB = 'bag'; INV_PAGE = 0; INV_PICK = null; openModal('bag'); } });
  tap('#tb-chat', () => openChat());
}

/* ============================================================
   v1.1: 전체화면 토글 — Electron 래퍼(window.fishingDesktop.toggleFullscreen) 우선,
   아니면 표준 Fullscreen API, 둘 다 막혔으면 정중한 토스트로 안내 (F11 · HUD ⛶ · 설정 모달 공통)
   ============================================================ */
function fullscreenMode() {
  try {
    if (typeof window !== 'undefined' && window.fishingDesktop && typeof window.fishingDesktop.toggleFullscreen === 'function') return 'desktop';
    const de = document.documentElement;
    if (de && (de.requestFullscreen || de.webkitRequestFullscreen) && (document.exitFullscreen || document.webkitExitFullscreen)) return 'web';
  } catch (e) { }
  return 'none';
}
function isFullscreenNow() {
  try {
    if (fullscreenMode() === 'desktop') return !!R.fsDesktop;
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  } catch (e) { return false; }
}
function updateFullscreenButtons() {
  const on = isFullscreenNow();
  const b = document.getElementById('hud-btn-fs');
  if (b) {
    b.textContent = on ? '⤡' : '⛶';
    b.title = on ? '창 모드로 전환 (F11)' : '전체화면 (F11)';
    b.setAttribute('aria-label', on ? '창 모드' : '전체화면');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.classList.toggle('fs-on', on);
  }
  const sb = document.getElementById('set-fs');
  if (sb) {
    sb.textContent = on ? '⤡ 창 모드' : '⛶ 전체화면';
    sb.classList.toggle('on', on);
  }
  return on;
}
async function toggleFullscreen() {
  try { AudioSys.sfx('click'); } catch (e) { }
  const mode = fullscreenMode();
  if (mode === 'desktop') {
    try {
      const res = await window.fishingDesktop.toggleFullscreen();
      R.fsDesktop = typeof res === 'boolean' ? res : !R.fsDesktop;
      updateFullscreenButtons();
      toast(R.fsDesktop ? '전체화면으로 전환했어요 (창 모드: ⤡ · F11)' : '창 모드로 전환했어요 (전체화면: ⛶ · F11)', 'info');
      return R.fsDesktop;
    } catch (e) {
      toast('전체화면 전환에 실패했어요', 'bad');
      return false;
    }
  }
  if (mode === 'web') {
    try {
      const fe = document.fullscreenElement || document.webkitFullscreenElement;
      if (fe) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } else {
        const de = document.documentElement;
        if (de.requestFullscreen) await de.requestFullscreen();
        else if (de.webkitRequestFullscreen) de.webkitRequestFullscreen();
      }
    } catch (e) {
      // 샌드박스(미니앱 등)에서 막힌 경우 — 서버는 그대로 둔 채 안내만 한다
      toast('이 환경에서는 전체화면이 막혀 있어요 — PC 앱(.exe)이나 브라우저에서 사용할 수 있어요', 'info');
    }
    setTimeout(updateFullscreenButtons, 60);
    const on = isFullscreenNow();
    updateFullscreenButtons();
    return on;
  }
  toast('이 환경에서는 전체화면을 지원하지 않아요 — PC 앱(.exe)이나 브라우저에서 사용할 수 있어요', 'info');
  return false;
}

/* ============================================================
   초기화 · 부팅
   ============================================================ */
function bindStaticUI() {
  $('#btn-create-back').onclick = () => { AudioSys.sfx('click'); showScreen('title'); refreshTitle(); };
  const crl = $('#create-rot-l'), crr = $('#create-rot-r');
  if (crl) crl.onclick = () => rotatePreview(-1);
  if (crr) crr.onclick = () => rotatePreview(1);
  $('#btn-create-go').onclick = () => confirmCreate();
  const inp = $('#create-nick');
  inp.addEventListener('input', () => updateCreateName(inp.value));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); confirmCreate(); } e.stopPropagation(); });
  const _bb = $('#hud-btn-bag'); if (_bb) _bb.onclick = () => { if (R.started && !R.modal && !R.dialogue && !R.curtain) { INV_TAB = 'bag'; INV_PAGE = 0; INV_PICK = null; openModal('bag'); } };
  const _bs = $('#hud-btn-set'); if (_bs) _bs.onclick = () => { if (R.started && !R.modal && !R.curtain) openModal('settings'); };
  const _bv = $('#hud-btn-save'); if (_bv) _bv.onclick = () => { if (R.started) writeSave(); };
  // v1.1: 전체화면 토글 버튼 (HUD ⛶) + 상태 동기화(ESC 등으로 브라우저가 빠져나올 때 포함)
  const fsb = $('#hud-btn-fs'); if (fsb) fsb.onclick = () => { toggleFullscreen(); };
  const onFsSync = () => { updateFullscreenButtons(); resizeCanvas(); setTimeout(resizeCanvas, 80); setTimeout(resizeCanvas, 240); };
  document.addEventListener('fullscreenchange', onFsSync);
  document.addEventListener('webkitfullscreenchange', onFsSync);
  updateFullscreenButtons();
  $('#hud-online').onclick = () => { if (R.started && !R.modal && !R.curtain) { AudioSys.sfx('click'); ONLINE_TAB.cur = 'players'; openModal('online'); } };
  $('#hotbar').addEventListener('pointerdown', (e) => e.stopPropagation());
  document.addEventListener('pointerup', () => { $$('.mg-btn.down').forEach((b) => b.classList.remove('down')); }, { passive: true });
  window.addEventListener('resize', () => {
    resizeCanvas();
    if (R.screen === 'game' && R.modal && R.modal.type === 'bag') renderBagModal();
  });
  window.addEventListener('pointerdown', () => { AudioSys.init(); AudioSys.resume(); }, { once: true });
}

async function boot() {
  CV = $('#cv'); CTX = CV.getContext('2d');
  await loadAllAssets();
  seedWaterSpots();
  loadSettings(); refreshSaveMeta();
  AudioSys.vol.bgm = SET.bgm; AudioSys.vol.sfx = SET.sfx;
  // 터치 기기 감지
  if (FORCE_TOUCH || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) R.touch.enabled = true;
  bindStaticUI(); bindKeyboard(); bindCanvasPointer(); bindTouchControls();
  initChatLog();
  resizeCanvas();
  showScreen('title'); refreshTitle();
  requestAnimationFrame(frame);
}

/* QA/디버그 훅 (개발·검수용) */
window.__g = {
  S: () => S, R, SET: () => SET, FISH, WORLD, META,
  boot: () => boot(),
  startDemo(opts) {
    opts = opts || {};
    S = defaultState(opts.slot || 'solo');
    S.nick = opts.nick || '승희'; S.look = Object.assign({}, DEFAULT_LOOK, opts.look || {});
    ensureQuests();
    S.weather = opts.weather || 'clear'; S.weatherLeft = 600;
    if (opts.time != null) S.time = opts.time;
    if (Array.isArray(opts.unlockedIslands)) S.unlockedIslands = opts.unlockedIslands.map(Boolean);
    if (opts.island != null) S.island = opts.island;
    enterGame(true);
    if (opts.tutSkip) { skipTutorial(); }
    if (opts.pos) { R.player.x = opts.pos[0]; R.player.y = opts.pos[1]; R.player.dir = opts.pos[2] || 'down'; S.pos = { x: R.player.x, y: R.player.y, dir: R.player.dir }; }
  },
  teleport(x, y, dir) { R.player.x = x; R.player.y = y; R.player.dir = dir || R.player.dir; R.cam.x = clamp(x - R.vw / 2, 0, Math.max(0, WORLD.w - R.vw)); R.cam.y = clamp(y - R.vh / 2, 0, Math.max(0, WORLD.h - R.vh)); if (R.vw >= WORLD.w) R.cam.x = (WORLD.w - R.vw) / 2; if (R.vh >= WORLD.h) R.cam.y = (WORLD.h - R.vh) / 2; },
  giveFish(sp, cm, kg, price) { const f = FISH[sp] || FISH[0]; const c = cm || Math.round((f.min + f.max) / 2); const kk = kg || Math.max(0.05, Math.round(Math.pow(c / 100, 3) * f.kg * 100) / 100); const pr = price || Math.round((f.p0 + f.p1) / 2); return addFish({ sp: FISH.indexOf(f), cm: c, kg: kk, price: pr, grade: f.g }); },
  setHeld, setTime(mins) { S.time = mins; updateHUD(); }, setWeather(w) { S.weather = w; updateHUD(); },
  openChat, sendBubble, openModal, closeModal, talkToNPC: (id) => { const n = R.npcs.find((x) => x.id === id); if (n) talkToNPC(n); },
  startMinigame, mgPress, mgRhythmPress, mgReelSet, enterWardrobe, exitWardrobe,
  skipTutorial, addBait, toggleRodInHand, dlgClose, writeSave, completeTutorial,
  grantStarterKit, cancelCast, pickFlopped, interactAction, openChestAt, claimQuest,
  tryCastTo, startBite, rollCatch, discoverTidepool, setHeldAndRender: () => { updateHotbar(); },
  showTitle() { R.started = false; showScreen('title'); refreshTitle(); },
  // v6 섬 여행 훅
  travelToIsland, buyIslandTicket, applyIsland, isIslandUnlocked, ISLANDS, ISLAND_WORLDS,
  islandName: () => ISLANDS[S.island || 0].name,
  // v7 멀티 훅
  getNet: () => net, isMulti: () => isMultiMode(), TRADE, connectMulti, resolveServerUrl,
  openOnline: () => openModal('online'), setOnlineTab: (t) => { ONLINE_TAB.cur = t === 'tour' ? 'tour' : 'players'; if (R.modal && R.modal.type === 'online') renderOnlineModal(); },
  tradeConfirmClick, tradeCancelClick, tradePushNow, tradeAcceptClick, tradeDenyClick,
  showLegendBanner, updateMultiBadge, writeSave, netMoveSync, netSetLook,
  /* QA용: 실제 팔딱 개체를 만들어 F 줍기 경로(pickFlopped)를 그대로 태운다 */
  flopAndPick(sp, cm, kg, price) {
    const f = FISH[sp] || FISH[0]; const c = cm || Math.round((f.min + f.max) / 2);
    const kk = kg || Math.max(0.05, Math.round(Math.pow(c / 100, 3) * f.kg * 100) / 100);
    const pr = price || Math.round((f.p0 + f.p1) / 2);
    const fl = { id: R.flopSeq++, x: R.player.x + 8, y: R.player.y + 10, tMax: 10, t: 10, seed: 1, chest: false, speciesId: sp, cm: c, kg: kk, price: pr, grade: f.g };
    R.flopping.push(fl); pickFlopped(fl); return fl;
  },
  /* v1.1 QA 훅 — 해변 쓰레기 · 채팅 기록 */
  beachList: () => beachList().map((t) => ({ id: t.id, x: t.x, y: t.y, type: t.type, name: BEACH_TRASH_NAME[t.type] })),
  beachState: () => ({ island: S.island | 0, count: beachList().length, max: BEACH_MAX, next: BEACH_NEXT[S.island | 0], elapsed: BEACH_EL[S.island | 0], inited: BEACH_INITED.slice(), all: BEACH_TRASH.map((a) => a.length) }),
  beachForceTimer() { const i = clamp(S.island | 0, 0, 3); BEACH_EL[i] = BEACH_NEXT[i] + 0.01; },
  beachPickNearest: () => pickBeachTrash(nearestBeachTrash(80)),
  chatLog: () => chatLog.slice(),
  chatLogUi: () => ({ open: CHATLOG_UI.open, unread: CHATLOG_UI.unread, touch: CHATLOG_UI.touch, count: chatLog.length }),
  chatLogSetOpen, chatLogToggle, chatLogRender, chatLogClear,
  netFishSync, netFishDesc,
  /* v1.1 QA/디버그 훅 — 전체화면 */
  toggleFullscreen, isFullscreenNow, updateFullscreenButtons, fullscreenMode,
  setDexFilter(v) { DEX_FILTER = v; },
  openCreateSafe: openCreate, confirmCreate,
  renderBag: () => { if (R.modal && R.modal.type === 'bag') renderBagModal(); },
  drawInvPreview, updateHUD, updateHotbar, set INV_TAB(v) { INV_TAB = v; }, get INV_TAB() { return INV_TAB; },
  openBagTab(tab) { if (R.modal && R.modal.type === 'bag') { INV_TAB = tab; renderBagModal(); } },
  touch(bool) { if (bool) { showTouchUI(); } else hideTouchUI(); },
  R2: R,
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
