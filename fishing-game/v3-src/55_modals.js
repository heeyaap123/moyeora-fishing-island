/* ============================================================
   55_modals — 가방&장비(4탭) · 상점 · 재활용 · 옷장(커튼) · 설정 ·
               캐릭터 만들기 · 타이틀 메뉴 · 확인/멀티 안내
   ============================================================ */
let INV_TAB = 'bag';
let INV_PAGE = 0;
let DEX_FILTER = 'all';
const INV_TABS = [
  { id: 'bag', label: '가방' }, { id: 'dex', label: '도감' },
  { id: 'quest', label: '퀘스트' }, { id: 'ach', label: '업적' },
];

/* ---------------- 모달 공통 ---------------- */
function openModal(type, data) {
  if (!R.started && !['settings', 'multi', 'multi_err', 'confirm'].includes(type)) return;
  if (R.transitioning) return;
  R.modal = { type: type, data: data || {} };
  R.modalAt = performance.now();
  R.keys = {}; R.mouse.left = false; R.mouse.right = false; R.touch.moveX = 0; R.touch.moveY = 0; R.touch.pull = false;
  if (R.dialogue) dlgClose();
  if (R.chat.open) closeChat();
  if (type === 'bag') { INV_PAGE = 0; }
  renderModal();
  AudioSys.sfx('open');
}
function closeModal() {
  if (!R.modal) return;
  const wasType = R.modal.type;
  R.modal = null;
  INV_PICK = null;
  const root = $('#modal-root'); root.innerHTML = '';
  AudioSys.sfx('close');
  if (wasType === 'wardrobe') { /* handled by exitWardrobe */ }
  if (R.started) updateHotbar();
}
/* 배경(바깥) 클릭으로 닫기 — 방금 모달을 연 탭/클릭이 그대로 배경 클릭으로 이어져 닫히지 않도록 0.35초 가드 */
function backdropClose(e, id) {
  if (e.target.id !== id) return;
  if (performance.now() - (R.modalAt || 0) < 350) return;
  closeModal();
}
function modalEscape() {
  if (R.listeningKey) { R.listeningKey = null; renderModal(); return; }
  if (!R.modal) return;
  if (R.modal.type === 'wardrobe') { exitWardrobe(); return; }
  // 거래창은 실수로 닫히면 안 되므로 Esc 로 닫지 않음 ([거래 취소] · [거래 완료] 버튼으로만)
  if (R.modal.type === 'trade') { toast('거래를 마치려면 [거래 취소] 또는 [거래 완료]를 눌러 주세요', 'info'); return; }
  closeModal();
}
function renderModal() {
  const root = $('#modal-root');
  if (!R.modal) { root.innerHTML = ''; return; }
  const t = R.modal.type;
  if (t === 'bag') renderBagModal();
  else if (t === 'shop') renderShopModal();
  else if (t === 'settings') renderSettingsModal();
  else if (t === 'recycle') renderRecycleModal();
  else if (t === 'wardrobe') renderWardrobeModal();
  else if (t === 'confirm') renderConfirmModal();
  else if (t === 'multi') renderMultiModal();
  else if (t === 'multi_err') renderMultiErrModal();
  else if (t === 'online') renderOnlineModal();
  else if (t === 'trade') renderTradeModal();
  else if (t === 'trade_result') renderTradeResultModal();
  else if (t === 'boat') renderBoatModal();
  else if (t === 'dex') renderBagModal();
  if (t === 'bag') drawInvPreview();
}

/* ============================================================
   가방 & 장비 (inventory-ocean-original-v4.png 프레임에 정밀 오버레이)
   ============================================================ */
function invIsStage() { return window.innerWidth >= 900 && window.innerHeight >= 520; }

function renderBagModal() {
  const root = $('#modal-root');
  const useStage = invIsStage();
  if (useStage) {
    const s = Math.min(window.innerWidth * 0.97 / 1280, window.innerHeight * 0.97 / 800);
    const I = META.inv;
    let tabsHTML = '';
    I.tabs.forEach((tb, i) => {
      const t = INV_TABS[i];
      const lbl = t.id === 'dex' ? '도감 ' + Object.keys(S.dex).length + '/' + TOTAL_DEX : t.label;
      tabsHTML += '<button type="button" class="inv-tab' + (INV_TAB === t.id ? ' on' : '') + (t.id === 'dex' ? ' tab-small' : '') + '" data-tab="' + t.id + '" aria-label="' + t.label + '" style="left:' + tb[0] + 'px;top:' + tb[1] + 'px;width:' + (tb[2] - tb[0]) + 'px;height:' + (tb[3] - tb[1]) + 'px">' +
        '<span class="inv-tab-label">' + lbl + '</span></button>';
    });
    const cl = I.close || [1034, 114, 1092, 172];
    root.innerHTML = '<div class="modal-backdrop inv-backdrop" id="inv-backdrop">' +
      '<div class="inv-stage" id="inv-stage" style="width:1280px;height:800px;transform:scale(' + s.toFixed(4) + ')">' +
      '<img class="inv-bg" src="' + SRC.img['invframe'] + '" alt="">' +
      tabsHTML +
      '<button type="button" class="inv-close" id="inv-close" aria-label="가방 닫기" title="닫기 (Tab · Esc)" style="left:' + cl[0] + 'px;top:' + cl[1] + 'px;width:' + (cl[2] - cl[0]) + 'px;height:' + (cl[3] - cl[1]) + 'px"></button>' +
      '<div id="inv-content" class="inv-content" style="left:0;top:0;width:1280px;height:800px">' + invTabStageHTML() + '</div>' +
      '</div></div>';
    $('#inv-close').onclick = () => closeModal();
    $('#inv-backdrop').onclick = (e) => backdropClose(e, 'inv-backdrop');
    $$('.inv-tab', root).forEach((b) => { b.onclick = () => { INV_TAB = b.dataset.tab; INV_PAGE = 0; INV_PICK = null; renderBagModal(); }; });
    bindInvStageEvents();
  } else {
    // 모바일: 데스크톱과 같은 오션 드리프트우드 테마(틸·밧줄·조개껍질 크림)로 세로 스택
    const delN = Object.keys(S.dex).length;
    const tabDef = [
      { id: 'bag', ic: '🎒', label: '가방' },
      { id: 'dex', ic: '📖', label: '도감 ' + delN + '/' + TOTAL_DEX },
      { id: 'quest', ic: '🧪', label: '퀘스트' },
      { id: 'ach', ic: '⚓', label: '업적' },
    ];
    root.innerHTML = '<div class="modal-backdrop invm-backdrop" id="inv-backdrop">' +
      '<div class="invm-card" id="invm-card">' +
      '<div class="invm-top">' +
      '<div class="invm-tabs">' + tabDef.map((t) => '<button type="button" class="invm-tab' + (INV_TAB === t.id ? ' on' : '') + '" data-tab="' + t.id + '"><span class="invm-tab-ic">' + t.ic + '</span><span class="invm-tab-lb">' + t.label + '</span></button>').join('') + '</div>' +
      '<button type="button" class="invm-close" id="inv-close" aria-label="가방 닫기">✕</button>' +
      '</div>' +
      '<div class="invm-rope"></div>' +
      '<div class="invm-board" id="inv-content">' + invTabMobileHTML() + '</div>' +
      '</div></div>';
    $('#inv-close').onclick = () => closeModal();
    $('#inv-backdrop').onclick = (e) => backdropClose(e, 'inv-backdrop');
    $$('.invm-tab', root).forEach((b) => { b.onclick = () => { INV_TAB = b.dataset.tab; INV_PAGE = 0; INV_PICK = null; renderBagModal(); }; });
    bindInvMobileEvents();
  }
  // 가방 장비 칸(모자·상의·하의·신발·팔찌·목걸이)은 읽기 전용 표시 — 옷·모자·악세사리 변경은 꼬까 옷장에서만!
  if (INV_PICK && INV_TAB === 'bag') { INV_PICK = null; }
  drawInvPreview();
}

/* ---- 탭별 내용 (데스크톱 스테이지: 스테이지 픽셀 좌표 기준) ---- */
function invTabStageHTML() {
  if (INV_TAB === 'bag') return invBagStageHTML();
  if (INV_TAB === 'dex') return '<div class="inv-sub">' + dexHTML() + '</div>';
  if (INV_TAB === 'quest') return '<div class="inv-sub">' + questHTML() + '</div>';
  return '<div class="inv-sub">' + achHTML() + '</div>';
}
function invTabMobileHTML() {
  if (INV_TAB === 'bag') return invBagMobileHTML();
  if (INV_TAB === 'dex') return '<div class="m-sub">' + dexHTML() + '</div>';
  if (INV_TAB === 'quest') return '<div class="m-sub">' + questHTML() + '</div>';
  return '<div class="m-sub">' + achHTML() + '</div>';
}

function slotItemHTML(it, i, compact) {
  if (!it) return '';
  if (it.k === 'fish') {
    const f = FISH[it.sp];
    return '<div class="si-fish"><img src="' + SRC.img['fish_' + it.sp] + '" alt=""><div class="si-name g-' + it.grade + '">' + f.n + '</div><div class="si-info">' + it.cm + 'cm · ' + kgText(it.kg) + 'kg</div></div>';
  }
  if (it.k === 'bait') return '<div class="si-stack"><img src="' + SRC.img['bait_' + BAIT_IDS.indexOf(it.id)] + '" alt=""><div class="si-name">' + BAITS[it.id].name + '</div><div class="si-qty">×' + it.qty + '</div></div>';
  if (it.k === 'trash') return '<div class="si-stack"><div class="si-emoji">🗑</div><div class="si-name">쓰레기</div><div class="si-qty">×' + it.qty + '</div></div>';
  return '';
}
function invBagStageHTML() {
  const I = META.inv; const per = 14;
  const cap = S.bagCapacity; const pages = Math.ceil(cap / per);
  INV_PAGE = clamp(INV_PAGE, 0, pages - 1);
  let h = '';
  // 14개 슬롯 (2줄 × 7칸)
  for (let k = 0; k < per; k++) {
    const i = INV_PAGE * per + k;
    const col = k % 7, row = Math.floor(k / 7);
    const x = I.slotX0 + col * I.slotPitch, y = row === 0 ? I.slotRow1Y : I.slotRow2Y;
    const usable = i < cap;
    const it = usable ? S.bag[i] : null;
    let cls = 'inv-slot' + (usable ? ' usable' : ' locked') + (R.held === i ? ' held' : '') + (it ? ' filled' : '') + (row === 1 ? ' row2' : '');
    if (it && it.k === 'fish') cls += ' g-' + it.grade;
    h += '<div class="' + cls + '" data-slot="' + i + '" style="left:' + x + 'px;top:' + y + 'px;width:' + I.slotW + 'px;height:' + I.slotH + 'px">' +
      (i < 5 && INV_PAGE === 0 ? '<span class="inv-key">' + (i + 1) + '</span>' : '') +
      (usable ? slotItemHTML(it, i) : '') + '</div>';
  }
  if (pages > 1) {
    h += '<button class="inv-page prev" id="inv-prev" style="left:258px;top:401px"' + (INV_PAGE === 0 ? ' disabled' : '') + '>◀</button>' +
      '<span class="inv-pageno" style="left:600px;top:402px;width:60px">' + (INV_PAGE + 1) + ' / ' + pages + '</span>' +
      '<button class="inv-page next" id="inv-next" style="left:966px;top:401px"' + (INV_PAGE >= pages - 1 ? ' disabled' : '') + '>▶</button>';
  }
  // 캐릭터 미리보기 캔버스
  const cp = I.charPic;
  h += '<canvas id="inv-char" width="' + (cp[2] - cp[0]) + '" height="' + (cp[3] - cp[1]) + '" style="left:' + cp[0] + 'px;top:' + cp[1] + 'px;width:' + (cp[2] - cp[0]) + 'px;height:' + (cp[3] - cp[1]) + 'px"></canvas>';
  // 장비 슬롯 6개(읽기 전용): 모자·상의·하의·신발 (실제 파츠 도트) + 팔찌·목걸이 (픽셀아트)
  invEquipDefs().forEach((d) => {
    const a = d.rect;
    h += '<div class="inv-acc inv-eq inv-ro' + (d.on ? ' on' : '') + '" data-eq="' + d.k + '" data-ro="1" style="left:' + a[0] + 'px;top:' + a[1] + 'px;width:' + (a[2] - a[0]) + 'px;height:' + (a[3] - a[1]) + 'px" title="' + d.label + ' (꼬까 옷장에서 변경)">' +
      '<img class="inv-eq-img' + (d.sil ? ' sil-img' : '') + '" src="' + d.img + '" alt=""><span class="inv-eq-name">' + d.name + '</span></div>';
  });
  ['bracelet', 'necklace'].forEach((slot, i) => {
    const a = I.acc[i]; const id = S.equip[slot]; const acc = id ? ACCS[id] : null;
    h += '<div class="inv-acc inv-ro' + (acc ? ' on' : '') + '" data-acc="' + slot + '" data-ro="1" style="left:' + a[0] + 'px;top:' + a[1] + 'px;width:' + (a[2] - a[0]) + 'px;height:' + (a[3] - a[1]) + 'px" title="' + (slot === 'bracelet' ? '팔찌' : '목걸이') + ' (꼬까 옷장에서 변경)">' +
      '<img class="inv-acc-img' + (acc ? '' : ' sil-img') + '" src="' + accIconURL(slot, id) + '" alt=""><span class="inv-acc-name">' + (acc ? acc.name : (slot === 'bracelet' ? '팔찌' : '목걸이')) + '</span></div>';
  });
  // 장비 아이콘 라벨 (기본 차림)
  // 스탯 패널
  const sp = I.statsPanel;
  h += '<div class="inv-stats" style="left:' + (sp[0] + 8) + 'px;top:' + (sp[1] + 6) + 'px;width:' + (sp[2] - sp[0] - 16) + 'px;height:' + (sp[3] - sp[1] - 12) + 'px">' + statsPanelHTML() + '</div>';
  return h;
}
function invBagMobileHTML() {
  const cap = S.bagCapacity; const per = 10; const pages = Math.ceil(cap / per);
  INV_PAGE = clamp(INV_PAGE, 0, pages - 1);
  let h = '<div class="invm-bag">';
  h += '<div class="invm-slots">';
  for (let k = 0; k < per; k++) {
    const i = INV_PAGE * per + k;
    if (i >= cap) break;
    const it = S.bag[i];
    let cls = 'invm-slot' + (i % 2 === 1 ? ' row2' : '') + (R.held === i ? ' held' : '') + (it && it.k === 'fish' ? ' g-' + it.grade : '');
    h += '<div class="' + cls + '" data-slot="' + i + '">' + (i < 5 ? '<span class="inv-key">' + (i + 1) + '</span>' : '') + (it ? slotItemHTML(it, i) : '') + '</div>';
  }
  h += '</div>';
  if (pages > 1) h += '<div class="invm-pager"><button type="button" class="btn small ghost" id="inv-prev"' + (INV_PAGE === 0 ? ' disabled' : '') + '>◀</button><span>' + (INV_PAGE + 1) + ' / ' + pages + '</span><button type="button" class="btn small ghost" id="inv-next"' + (INV_PAGE >= pages - 1 ? ' disabled' : '') + '>▶</button></div>';
  h += '<div class="invm-rope thin"></div>';
  h += '<div class="invm-lower">' +
    '<div class="invm-eqcol">' + invEquipDefs().map((d) => '<div class="invm-eq invm-eq-' + d.k + ' inv-ro' + (d.on ? ' on' : '') + '" data-eq="' + d.k + '" data-ro="1"><img class="invm-eq-img' + (d.sil ? ' sil-img' : '') + '" src="' + d.img + '" alt=""><span class="invm-eq-name">' + d.name + '</span></div>').join('') + '</div>' +
    '<div class="invm-frame"><canvas id="inv-char" width="150" height="168"></canvas></div>' +
    '<div class="invm-accs">' +
    '<div class="invm-acc inv-ro' + (S.equip.bracelet ? ' on' : '') + '" data-acc="bracelet" data-ro="1"><img class="invm-acc-img' + (S.equip.bracelet ? '' : ' sil-img') + '" src="' + accIconURL('bracelet', S.equip.bracelet) + '" alt=""><span>' + (S.equip.bracelet ? ACCS[S.equip.bracelet].name : '팔찌') + '</span></div>' +
    '<div class="invm-acc inv-ro' + (S.equip.necklace ? ' on' : '') + '" data-acc="necklace" data-ro="1"><img class="invm-acc-img' + (S.equip.necklace ? '' : ' sil-img') + '" src="' + accIconURL('necklace', S.equip.necklace) + '" alt=""><span>' + (S.equip.necklace ? ACCS[S.equip.necklace].name : '목걸이') + '</span></div>' +
    '</div></div>';
  h += '<div class="invm-stats">' + statsPanelHTML() + '</div>';
  h += '</div>';
  return h;
}
/* ---- 장비 칸 정의 (읽기 전용 표시 — 실제 파츠 도트 이미지) ---- */
let INV_PICK = null;
/* 가방 장비 칸용 파츠 도트: 모자 패치 / 의상 세트의 상의·하의·신발 부위 크롭 (base 는 회색 실루엣) */
function chPartIconSrc(L, key) {
  const g = L.gender === 'f' ? 'f' : 'm';
  const o = L.outfit || 'base';
  if (key === 'hat') return { img: SRC.img['hat_' + g + '_' + (L.hat || 'straw') + '0'], sil: !L.hat };
  if (o === 'base') return { img: SRC.img['part_' + key + '_' + g + '_tee'], sil: true };
  return { img: SRC.img['part_' + key + '_' + g + '_' + o], sil: false };
}
/* 악세사리 픽셀아트 아이콘 (가방 칸 표시용 — 25_char 의 펜던트·팔찌 스프라이트를 확대 렌더) */
const _ACC_ICONS = {};
function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
function accIconURL(slot, id) {
  const key = slot + '|' + (id || '');
  if (_ACC_ICONS[key]) return _ACC_ICONS[key];
  const cv = mkCanvas(72, 60); const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const px = (c, x, y, s) => { g.fillStyle = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; g.fillRect(x, y, s, s); };
  if (slot === 'necklace') {
    const P = CH_PENDANTS[id] || CH_PENDANTS.necklace_shell;
    const rows = P.rows, pal = P.pal, s = 6;
    const w = rows[0].length, h = rows.length;
    const ox = Math.round((72 - w * s) / 2), oy = Math.round((60 - h * s) / 2);
    for (let ry = 0; ry < h; ry++) for (let rx = 0; rx < rows[ry].length; rx++) {
      const ch = rows[ry][rx]; if (ch === '.') continue;
      const c = ch === 'O' ? CH_OL : pal[ch]; if (!c) continue;
      px(c, ox + rx * s, oy + ry * s, s);
    }
  } else {
    const B = CH_BRACELETS[id] || CH_BRACELETS.bracelet_shell;
    const bx = 8, by = 22, bw = 56, bh = 17;
    g.fillStyle = 'rgb(58,34,24)'; roundRectPath(g, bx - 2, by - 2, bw + 4, bh + 4, 9); g.fill();
    g.fillStyle = 'rgb(' + B.band[0].join(',') + ')'; roundRectPath(g, bx, by, bw, bh, 7); g.fill();
    g.fillStyle = 'rgb(' + B.band[1].join(',') + ')'; roundRectPath(g, bx + 2, by + 5, bw - 4, bh - 8, 4); g.fill();
    g.fillStyle = 'rgb(' + B.band[2].join(',') + ')'; g.fillRect(bx + 5, by + bh - 5, bw - 10, 3);
    if (B.bead) {
      const rows = B.bead.rows, pal = B.bead.pal, s = 5;
      const w = rows[0].length, h = rows.length;
      const ox = Math.round(36 - w * s / 2), oy = Math.round(30 - h * s / 2 - 1);
      for (let ry = 0; ry < h; ry++) for (let rx = 0; rx < rows[ry].length; rx++) {
        const ch = rows[ry][rx]; if (ch === '.') continue;
        const c = ch === 'O' ? CH_OL : pal[ch]; if (!c) continue;
        px(c, ox + rx * s, oy + ry * s, s);
      }
    }
  }
  const url = cv.toDataURL('image/png');
  _ACC_ICONS[key] = url; return url;
}
function invEquipDefs() {
  const I = META.inv;
  const L = normalizeLook(S.look);
  const hat = chHatOf(L.hat);
  const mk = (k, label, rect, name, on) => { const p = chPartIconSrc(L, k); return { k, label, rect, name, on, img: p.img, sil: p.sil }; };
  return [
    mk('hat', '모자', I.equip[0], hat.id ? hat.short : '모자', !!hat.id),
    mk('top', '상의', I.equip[1], chOutfitPart(L, 'top'), true),
    mk('bottom', '하의', I.equip[2], chOutfitPart(L, 'bottom'), true),
    mk('shoes', '신발', I.equip[3], chOutfitPart(L, 'shoes'), true),
  ];
}
function bagEquipToast() {
  AudioSys.sfx('deny');
  toast('옷·모자·악세사리 변경은 꼬까 옷장에서 할 수 있어요!', 'info');
}
function invPickOptions(k) {
  const L = normalizeLook(S.look);
  if (k === 'hat') return CH_HATS.map((h) => ({ id: h.id, ic: h.icon, name: h.name, desc: h.id ? '머리에 쓰기' : '모자 벗기', on: (L.hat || null) === h.id }));
  return CH_OUTFITS.map((o) => ({ id: o.id, ic: o.icon, name: o.name, desc: chOutfitDesc(o, L.gender), on: L.outfit === o.id }));
}
function invPickHTML() {
  if (!INV_PICK) return '';
  const k = INV_PICK;
  const titles = { hat: '모자 고르기', top: '상의 고르기', bottom: '하의 고르기', shoes: '신발 고르기' };
  const note = k === 'hat' ? '모자를 고르면 머리에 바로 씌워져요.' : '의상 세트를 고르면 상의 · 하의 · 신발이 한 벌로 갈아입어요.';
  let h = '<div class="pick-backdrop" id="pick-backdrop"><div class="pick-card" id="pick-card">' +
    '<div class="pick-head"><span class="pick-title">' + titles[k] + '</span><button type="button" class="pick-close" id="pick-close" aria-label="닫기">✕</button></div>' +
    '<div class="pick-note">' + note + '</div><div class="pick-opts">';
  for (const o of invPickOptions(k)) {
    h += '<button type="button" class="pick-opt' + (o.on ? ' on' : '') + '" data-pick-val="' + (o.id == null ? '' : o.id) + '"><span class="pick-ic">' + o.ic + '</span><span class="pick-tx"><b>' + o.name + '</b><small>' + o.desc + '</small></span>' + (o.on ? '<span class="pick-check">✓</span>' : '') + '</button>';
  }
  h += '</div></div></div>';
  return h;
}
function applyInvPick(val) {
  const k = INV_PICK; if (!k) return;
  const id = val || null;
  if (k === 'hat') {
    S.look = normalizeLook(Object.assign({}, S.look, { hat: id }));
    toast(id ? chHatOf(id).name + ' 썼어요!' : '모자를 벗었어요', 'info');
  } else {
    S.look = normalizeLook(Object.assign({}, S.look, { outfit: id || 'base' }));
    toast(chOutfitOf(S.look).name + '로 갈아입었어요!', 'info');
  }
  AudioSys.sfx('equip');
  buildPlayerSprites(S.look); queueSave();
  INV_PICK = null;
  renderBagModal();
}
function bindInvPick(root) {
  const bd = $('#pick-backdrop', root); if (bd) bd.onclick = (e) => { if (e.target.id === 'pick-backdrop') { INV_PICK = null; renderBagModal(); } };
  const cl = $('#pick-close', root); if (cl) cl.onclick = () => { INV_PICK = null; renderBagModal(); };
  $$('.pick-opt', root).forEach((b) => { b.onclick = () => applyInvPick(b.dataset.pickVal); });
}

function statsPanelHTML() {
  const st = calcStats();
  const gTxt = (Math.round(st.gullGrace * 10) / 10) + '초';
  const rows = [
    { n: '행운', v: st.luck / 14, max: 1, txt: '+' + (Math.round(st.luck * 10) / 10), col: '#57c977' },
    { n: '캐스팅 속도', v: st.castSpeed / 0.25, max: 1, txt: '+' + Math.round(st.castSpeed * 100) + '%', col: '#4d9be6' },
    { n: '이동 속도', v: st.moveSpeed / 0.18, max: 1, txt: '+' + Math.round(st.moveSpeed * 100) + '%', col: '#f0954d' },
    { n: '판매 보너스', v: st.sellBonus / 0.25, max: 1, txt: '+' + Math.round(st.sellBonus * 100) + '%', col: '#e6c34d' },
    { n: '갈매기 유예', v: st.gullGrace / 4, max: 1, txt: '+' + gTxt, col: '#b07be0' },
    { n: '줍기 범위', v: (st.pickupRange - 40) / 36, max: 1, txt: st.pickupRange + 'px', col: '#4dbfb0' },
  ];
  let h = '<div class="st-row st-name"><span>닉네임 : <b>' + escHTML(S.nick) + '</b></span></div>';
  h += '<div class="st-row"><span>🪙 소지금 : <b>' + fmtN(S.coins) + 'G</b></span></div>';
  h += '<div class="st-row"><span>🪙 누적 수익 : <b>' + fmtN(S.counters.earned) + 'G</b></span></div>';
  const used = S.bag.filter(Boolean).length;
  const baits = BAIT_IDS.filter((id) => countBait(id) > 0).map((id) => BAITS[id].name.replace(' 미끼', '') + ' ' + countBait(id)).join(' · ') || '없음';
  h += '<div class="st-row st-small"><span>🎒 가방 ' + used + ' / ' + S.bagCapacity + '칸 · 미끼: ' + baits + '</span></div>';
  h += '<div class="st-div"></div>';
  for (const r of rows) {
    const p = clamp(r.v, 0, 1) * 100;
    h += '<div class="st-stat"><span class="st-l">' + r.n + '</span><span class="st-bar"><i style="width:' + p.toFixed(0) + '%;background:' + r.col + '"></i></span><span class="st-v">' + r.txt + '</span></div>';
  }
  return h;
}
function escHTML(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function dexHTML() {
  const found = Object.keys(S.dex).length;
  const islFound = [0, 1, 2, 3].map((ii) => FISH.filter((f, i) => (f.is || 0) === ii && S.dex[i]).length);
  let h = '<div class="dex-head"><span class="dex-title">낚시 도감</span><span class="dex-count">도감 ' + found + ' / ' + TOTAL_DEX + '</span><span class="dex-total">4개 섬 · 104어종</span></div>';
  h += '<div class="dex-filter">';
  h += '<button type="button" class="dex-fbtn' + (DEX_FILTER === 'all' ? ' on' : '') + '" data-df="all">전체 ' + found + '/' + TOTAL_DEX + '</button>';
  for (const ii of [0, 1, 2, 3]) {
    h += '<button type="button" class="dex-fbtn' + (DEX_FILTER === ii ? ' on' : '') + '" data-df="' + ii + '">' + ISLANDS[ii].short + ' ' + islFound[ii] + '/26</button>';
  }
  h += '</div>';
  h += '<div class="dex-grid">';
  FISH.forEach((f, i) => {
    const fi = f.is || 0;
    if (DEX_FILTER !== 'all' && fi !== DEX_FILTER) return;
    const d = S.dex[i]; const g = GRADES[f.g];
    h += '<div class="dex-cell' + (d ? ' found g-' + f.g : ' unknown') + '" data-isl="' + fi + '">' +
      '<div class="dex-img"><img src="' + SRC.img['fish_' + i] + '" alt=""></div>' +
      '<div class="dex-name">' + (d ? f.n : '???') + '</div>' +
      '<div class="dex-meta"><i class="gdot" style="background:' + g.col + '"></i>' + g.name + ' · ' + ISLANDS[fi].short + '</div>' +
      '<div class="dex-rec">' + (d ? '최고 ' + d.bestCm + 'cm · ' + kgText(d.bestKg) + 'kg' : '미발견') + '</div>' +
      '</div>';
  });
  h += '</div>';
  return h;
}
function questHTML() {
  ensureQuests();
  const row = (q, scope) => {
    const done = q.prog >= q.need; const p = clamp(q.prog / q.need, 0, 1) * 100;
    return '<div class="q-row' + (q.claimed ? ' claimed' : done ? ' done' : '') + '">' +
      '<div class="q-main"><div class="q-label">' + q.label + '</div><div class="q-prog"><span class="q-bar"><i style="width:' + p.toFixed(0) + '%"></i></span><span class="q-num">' + Math.min(q.prog, q.need) + ' / ' + q.need + '</span></div></div>' +
      '<div class="q-reward">+' + q.reward + 'G' + (q.id === 'w_dex' ? ' · 황금 미끼' : '') + '</div>' +
      (q.claimed ? '<div class="q-state">완료</div>' : done ? '<button class="btn small primary q-claim" data-scope="' + scope + '" data-id="' + q.id + '">보상 받기</button>' : '<div class="q-state wait">진행 중</div>') +
      '</div>';
  };
  let h = '<div class="quest-head"><span class="dex-title">퀘스트</span><span class="dex-count">' + S.day + '일차</span></div>';
  h += '<div class="q-sec"><div class="q-sec-title">일일 퀘스트 <small>(매일 새로워요)</small></div>' + S.daily.list.map((q) => row(q, 'daily')).join('') + '</div>';
  h += '<div class="q-sec"><div class="q-sec-title">주간 퀘스트 <small>(7일마다)</small></div>' + S.weekly.list.map((q) => row(q, 'weekly')).join('') + '</div>';
  h += '<div class="q-sec"><div class="q-sec-title">NPC 퀘스트 <small>(섬마다 1회성)</small></div>';
  for (const ii of [0, 1, 2, 3]) {
    const rows = [];
    for (const id of ISLAND_QUESTS[ii]) {
      const q = NPC_QUESTS[id]; const st = S.quests[id] || 'available';
      const hid = !!q.hidden;
      if (hid && st === 'locked') continue; // 아직 발견하지 못한 비밀은 목록에도 ??? 없이 숨김
      const stateTxt = { locked: '잠김', available: '수락 전', active: '진행 중', done: '완료' }[st];
      const done = st === 'done';
      const nm = hid ? '???' : (QUEST_NPC_LABEL[id] || '');
      const title = hid ? '???' : q.title;
      const desc = hid ? '???' : (q.desc + (q.reward ? ' · +' + q.reward + 'G' : ' · 특별 보상'));
      rows.push('<div class="q-row npc' + (done ? ' claimed' : '') + '"><div class="q-main"><div class="q-label">' + title + ' <small>· ' + nm + '</small></div><div class="q-desc">' + desc + '</div></div><div class="q-state' + (done ? '' : ' wait') + '">' + stateTxt + '</div></div>');
    }
    if (rows.length) h += '<div class="q-isle">' + ISLANDS[ii].icon + ' ' + ISLANDS[ii].name + '</div>' + rows.join('');
  }
  h += '</div>';
  return h;
}
function achHTML() {
  const got = ACHS.filter((a) => S.ach[a.id]).length;
  let h = '<div class="dex-head"><span class="dex-title">업적</span><span class="dex-count">달성 ' + got + ' / ' + ACHS.length + '</span><span class="dex-total">보상: 팔찌 · 목걸이</span></div>';
  h += '<div class="ach-list">';
  for (const a of ACHS) {
    const p = clamp(Math.min(achProgress(a.id), a.goal) / a.goal, 0, 1) * 100;
    const acc = ACCS[a.reward]; const done = !!S.ach[a.id];
    const eq = S.equip[acc.slot] === acc.id;
    h += '<div class="ach-row' + (done ? ' done' : '') + '">' +
      '<div class="ach-icon">' + (done ? '🏅' : '🔒') + '</div>' +
      '<div class="ach-main"><div class="ach-name">' + a.name + ' <small>' + a.desc + '</small></div>' +
      '<div class="ach-prog"><span class="q-bar"><i style="width:' + p.toFixed(0) + '%"></i></span><span class="q-num">' + Math.min(achProgress(a.id), a.goal) + ' / ' + a.goal + '</span></div></div>' +
      '<div class="ach-reward"><span class="ach-acc">' + acc.name + '</span><small>' + acc.desc + '</small></div>' +
      (done ? '<div class="q-state ach-got">보유 · 옷장에서 장착</div>' : '<div class="q-state wait">진행 중</div>') +
      '</div>';
  }
  h += '</div>';
  return h;
}

/* 스테이지 이벤트 */
function bindInvStageEvents() {
  const root = $('#inv-content'); if (!root) return;
  $$('.inv-slot.usable', root).forEach((el) => {
    el.onclick = () => {
      const i = +el.dataset.slot; const it = S.bag[i];
      if (it && it.k === 'fish') { setHeld(i); renderBagModal(); if (R.held === i) toast('물고기를 머리 위로 들었어요! (다시 누르거나 1~5로 내리기)', 'info'); }
      else if (it && it.k === 'bait') { S.equip.bait = it.id; AudioSys.sfx('equip'); toast(BAITS[it.id].name + ' 장착!', 'info'); renderBagModal(); updateHotbar(); }
      else if (it && it.k === 'trash') toast('쓰레기는 재활용 기계에 넣으면 토큰이 돼요', 'info');
      else toast('빈 칸 — 물고기 1마리·미끼/쓰레기 99개까지', 'info');
    };
  });
  $$('.inv-acc[data-acc]', root).forEach((el) => { el.onclick = () => bagEquipToast(); });
  $$('.inv-eq', root).forEach((el) => { el.onclick = () => bagEquipToast(); });
  $$('.dex-fbtn', root).forEach((b) => { b.onclick = () => { DEX_FILTER = b.dataset.df === 'all' ? 'all' : +b.dataset.df; renderBagModal(); }; });
  $$('.q-claim', root).forEach((b) => { b.onclick = () => { const list = b.dataset.scope === 'daily' ? S.daily.list : S.weekly.list; const q = list.find((x) => x.id === b.dataset.id); if (q) { claimQuest(q, b.dataset.scope); renderBagModal(); } }; });
  $$('.acc-equip', root).forEach((b) => { b.onclick = () => { bagEquipToast(); }; });
  const pv = $('#inv-prev'); if (pv) pv.onclick = () => { INV_PAGE--; renderBagModal(); };
  const nx = $('#inv-next'); if (nx) nx.onclick = () => { INV_PAGE++; renderBagModal(); };
}
function bindInvMobileEvents() {
  const root = $('#inv-content'); if (!root) return;
  $$('.invm-slot', root).forEach((el) => {
    el.onclick = () => {
      const i = +el.dataset.slot; const it = S.bag[i];
      if (it && it.k === 'fish') { setHeld(i); renderBagModal(); if (R.held === i) toast('물고기를 머리 위로 들었어요! (다시 누르면 내려요)', 'info'); }
      else if (it && it.k === 'trash') toast('쓰레기는 재활용 기계에 넣으면 토큰이 돼요', 'info');
      else toast('빈 칸 — 1~5번 칸은 낚은 물고기 보관칸이에요', 'info');
    };
  });
  $$('.q-claim', root).forEach((b) => { b.onclick = () => { const list = b.dataset.scope === 'daily' ? S.daily.list : S.weekly.list; const q = list.find((x) => x.id === b.dataset.id); if (q) { claimQuest(q, b.dataset.scope); renderBagModal(); } }; });
  $$('.acc-equip', root).forEach((b) => { b.onclick = () => { bagEquipToast(); }; });
  $$('.dex-fbtn', root).forEach((b) => { b.onclick = () => { DEX_FILTER = b.dataset.df === 'all' ? 'all' : +b.dataset.df; renderBagModal(); }; });
  // 가방 안에서 옷·모자·악세사리 변경 불가 (읽기 전용 · 꼬까 옷장에서만 변경)
  $$('[data-acc]', root).forEach((b) => { if (b.dataset.ro) b.onclick = () => bagEquipToast(); });
  $$('.invm-eq', root).forEach((el) => { el.onclick = () => bagEquipToast(); });
  const pv = $('#inv-prev'); if (pv) pv.onclick = () => { INV_PAGE--; renderBagModal(); };
  const nx = $('#inv-next'); if (nx) nx.onclick = () => { INV_PAGE++; renderBagModal(); };
}
function accEmptyToast(slot) {
  return slot === 'bracelet' ? '아직 획득한 팔찌가 없어요 (업적 달성 시 획득)' : '아직 획득한 목걸이가 없어요 (업적 달성 시 획득)';
}
/* 잠금 해제(unlockedAcc)된 악세사리만 장착 가능 — 못 얻은 팔찌/목걸이는 절대 장착되지 않음 */
function toggleEquipAcc(id) {
  const acc = ACCS[id]; if (!acc) return;
  if (!(S.unlockedAcc || []).includes(id)) { AudioSys.sfx('deny'); toast(accEmptyToast(acc.slot), 'info'); return; }
  if (S.equip[acc.slot] === id) S.equip[acc.slot] = null; else S.equip[acc.slot] = id;
  AudioSys.sfx('equip'); buildPlayerSprites(S.look); netSetLook(); updateHotbar(); queueSave();
}
function cycleAccessory(slot) {
  const owned = (S.unlockedAcc || []).filter((id) => ACCS[id] && ACCS[id].slot === slot);
  if (!owned.length) { AudioSys.sfx('deny'); toast(accEmptyToast(slot), 'info'); return; }
  if (!S.equip[slot]) { S.equip[slot] = owned[0]; }
  else {
    const cur = owned.indexOf(S.equip[slot]);
    S.equip[slot] = cur < 0 ? owned[0] : (cur + 1 < owned.length ? owned[cur + 1] : null);
  }
  AudioSys.sfx('equip');
  buildPlayerSprites(S.look);
  netSetLook();
  renderBagModal(); updateHotbar(); queueSave();
}
function drawInvPreview() {
  const cv = $('#inv-char'); if (!cv || !SPR.player) return;
  const g = c2d(cv);
  // 인벤토리 초상화: 걷기 없이 대기 자세 (정면)
  chPreview(g, cv, 'down', {});
}

/* ============================================================
   상점
   ============================================================ */
let SHOP_TAB = 'buy';
function renderShopModal() {
  const root = $('#modal-root');
  root.innerHTML = '<div class="modal-backdrop" id="shop-backdrop"><div class="modal-card shop">' +
    '<div class="mc-head"><span class="mc-title">' + ISLANDS[S.island || 0].name + ' 상점 <small>민아</small></span><span class="mc-coins">🪙 ' + fmtN(S.coins) + 'G</span><button class="mc-close" id="shop-close">✕</button></div>' +
    '<div class="shop-tabs"><button class="shop-tab' + (SHOP_TAB === 'buy' ? ' on' : '') + '" data-st="buy">구매하기</button><button class="shop-tab' + (SHOP_TAB === 'sell' ? ' on' : '') + '" data-st="sell">판매하기</button></div>' +
    '<div class="shop-body" id="shop-body">' + (SHOP_TAB === 'buy' ? shopBuyHTML() : shopSellHTML()) + '</div>' +
    '</div></div>';
  $('#shop-close').onclick = () => closeModal();
  $('#shop-backdrop').onclick = (e) => backdropClose(e, 'shop-backdrop');
  $$('.shop-tab', root).forEach((b) => { b.onclick = () => { SHOP_TAB = b.dataset.st; renderShopModal(); }; });
  bindShopEvents();
}
function shopItemIcon(it) {
  if (it.kind === 'rod') return '<img src="' + SRC.img['rod_' + (ROD_SPR[it.id] || 0)] + '" alt="">';
  if (it.kind === 'bait') return '<img src="' + SRC.img['bait_' + BAIT_IDS.indexOf(it.bait)] + '" alt="">';
  if (it.kind === 'cloth') return '<span class="shop-emoji">' + ({ top: '👕', bottom: it.type === 'skirt' ? '👗' : it.type === 'shorts' ? '🩳' : '👖', shoes: it.type === 'boots' ? '🥾' : '👟' }[it.slot] || '👕') + '</span>';
  return '<span class="shop-emoji">🎒</span>';
}
function shopBuyHTML() {
  let h = '<div class="shop-list">';
  for (const it of shopItemsForIsland(S.island || 0)) {
    let owned = false, note = '';
    if (it.kind === 'rod') { owned = !!S.owned.rods[it.id]; note = owned ? '보유 중' : ''; }
    if (it.kind === 'bag') { owned = S.bagCapacity >= it.cap; note = owned ? '이미 확장됨' : ('현재 ' + S.bagCapacity + '칸'); }
    if (it.kind === 'cloth') { owned = !!(S.owned.clothes && S.owned.clothes[it.id]); note = owned ? '옷장에 있음' : ''; }
    const can = !owned && S.coins >= it.price;
    h += '<div class="shop-item' + (owned ? ' owned' : '') + '">' +
      '<div class="shop-ic">' + shopItemIcon(it) + '</div>' +
      '<div class="shop-info"><div class="shop-name">' + it.name + (note ? ' <small>' + note + '</small>' : '') + '</div><div class="shop-desc">' + it.desc + '</div></div>' +
      '<div class="shop-price">' + fmtN(it.price) + 'G</div>' +
      '<button class="btn small ' + (can ? 'primary' : 'ghost') + ' buy-btn" data-id="' + it.id + '"' + (owned ? ' disabled' : '') + '>' + (owned ? '보유' : '구매') + '</button>' +
      '</div>';
  }
  h += '</div><div class="shop-foot">미끼·낚싯대·가방을 여기서 살 수 있어요. 물고기는 [판매하기] 탭에서 팔아요!</div>';
  return h;
}
function shopSellHTML() {
  let total = 0; let rows = '';
  S.bag.forEach((it, i) => {
    if (!it || it.k !== 'fish') return;
    const f = FISH[it.sp]; const p = sellPriceOf(it); total += p;
    rows += '<div class="shop-item">' +
      '<div class="shop-ic"><img src="' + SRC.img['fish_' + it.sp] + '" alt=""></div>' +
      '<div class="shop-info"><div class="shop-name g-' + it.grade + '">' + f.n + ' <small>' + GRADES[it.grade].name + '</small></div><div class="shop-desc">' + it.cm + 'cm · ' + kgText(it.kg) + 'kg</div></div>' +
      '<div class="shop-price">' + fmtN(p) + 'G</div>' +
      '<button class="btn small ghost sell-btn" data-slot="' + i + '">판매</button>' +
      '</div>';
  });
  if (!rows) rows = '<div class="shop-empty">판매할 물고기가 없어요. 물고기를 낚아서 1~5칸에 담아 보세요!</div>';
  return '<div class="shop-list">' + rows + '</div>' +
    '<div class="shop-foot"><span>전체 판매 금액: <b>' + fmtN(total) + 'G</b> (판매 보너스 +' + Math.round(calcStats().sellBonus * 100) + '%)</span><button class="btn small primary" id="sell-all"' + (total ? '' : ' disabled') + '>전체 판매</button></div>';
}
function bindShopEvents() {
  $$('.buy-btn').forEach((b) => { b.onclick = () => buyShopItem(b.dataset.id); });
  $$('.sell-btn').forEach((b) => { b.onclick = () => { sellFishAt(+b.dataset.slot); renderShopModal(); }; });
  const all = $('#sell-all'); if (all) all.onclick = () => { sellAllFish(); renderShopModal(); };
}
function buyShopItem(id) {
  const it = shopItemsForIsland(S.island || 0).find((x) => x.id === id); if (!it) return;
  if (S.coins < it.price) { toast('코인이 부족해요', 'bad'); AudioSys.sfx('deny'); return; }
  if (it.kind === 'rod' && S.owned.rods[it.id]) return;
  if (it.kind === 'bag' && S.bagCapacity >= it.cap) return;
  if (it.kind === 'cloth' && S.owned.clothes && S.owned.clothes[it.id]) return;
  S.coins -= it.price;
  if (it.kind === 'rod') { S.owned.rods[it.id] = true; S.equip.rod = it.id; toast(it.name + ' 구매! 바로 장착했어요', 'good'); }
  else if (it.kind === 'bag') {
    S.bagCapacity = it.cap; S.owned.bags[it.cap] = true;
    while (S.bag.length < S.bagCapacity) S.bag.push(null);
    toast('가방이 ' + it.cap + '칸으로 넓어졌어요!', 'good');
  } else if (it.kind === 'bait') {
    addBait(it.bait, it.qty);
    const cur = countBait(it.bait);
    toast(it.name + ' 구매! [B 미끼] 칸에 ' + cur + '개 있어요', 'good');
  } else if (it.kind === 'cloth') {
    if (!S.owned.clothes) S.owned.clothes = {};
    S.owned.clothes[it.id] = true;
    toast(it.name + ' 구매! 꼬까의 옷장에서 바로 입어 볼 수 있어요', 'good');
  }
  AudioSys.sfx('buy');
  renderShopModal(); updateHUD(); updateHotbar(); queueSave();
}
function sellFishAt(i) {
  const it = S.bag[i]; if (!it || it.k !== 'fish') return;
  const p = sellPriceOf(it);
  S.coins += p; S.counters.earned += p; S.counters.sold++;
  const nm = FISH[it.sp].n;
  removeItemAt(i);
  questEvent('sell');
  AudioSys.sfx('coin'); toast(nm + ' 판매 +' + p + 'G', 'good');
  checkAchievements(); updateHUD(); updateHotbar(); queueSave();
}
function sellAllFish() {
  let total = 0, n = 0;
  for (let i = 0; i < S.bag.length; i++) {
    const it = S.bag[i]; if (!it || it.k !== 'fish') continue;
    total += sellPriceOf(it); S.counters.sold++; n++; removeItemAt(i);
  }
  if (!n) return;
  S.coins += total; S.counters.earned += total;
  for (let k = 0; k < n; k++) questEvent('sell');
  AudioSys.sfx('coin'); toast('물고기 ' + n + '마리 판매 +' + fmtN(total) + 'G', 'good');
  checkAchievements(); updateHUD(); updateHotbar(); queueSave();
}

/* ============================================================
   재활용 기계
   ============================================================ */
function renderRecycleModal() {
  const root = $('#modal-root');
  const trash = countTrash(); const tok = S.counters.tokens;
  let h = '<div class="modal-backdrop" id="rec-backdrop"><div class="modal-card recycle">' +
    '<div class="mc-head"><span class="mc-title">재활용 기계 <small>♻</small></span><button class="mc-close" id="rec-close">✕</button></div>' +
    '<div class="rec-stats"><div class="rec-box"><span>가방 속 쓰레기</span><b>' + trash + '개</b></div><div class="rec-box"><span>보유 토큰</span><b>🪙 ' + tok + '개</b></div></div>' +
    '<button class="btn primary rec-all" id="rec-all"' + (trash ? '' : ' disabled') + '>쓰레기 ' + trash + '개 → 토큰 ' + trash + '개로 바꾸기</button>' +
    '<div class="rec-list">';
  for (const r of RECYCLE) {
    h += '<div class="rec-row"><span class="rec-label">토큰 ' + r.cost + '개 → <b>' + r.label + '</b></span><button class="btn small ' + (tok >= r.cost ? 'primary' : 'ghost') + ' rec-buy" data-cost="' + r.cost + '" data-bait="' + r.bait + '" data-qty="' + r.qty + '"' + (tok >= r.cost ? '' : ' disabled') + '>교환</button></div>';
  }
  h += '</div><div class="shop-foot">쓰레기 1개 → 토큰 1개. 토큰을 모아 좋은 미끼로 바꿔 보세요!</div></div></div>';
  root.innerHTML = h;
  $('#rec-close').onclick = () => closeModal();
  $('#rec-backdrop').onclick = (e) => backdropClose(e, 'rec-backdrop');
  $('#rec-all').onclick = () => {
    const n = countTrash(); if (!n) return;
    for (let i = S.bag.length - 1; i >= 0; i--) { const it = S.bag[i]; if (it && it.k === 'trash') S.bag[i] = null; }
    S.counters.tokens += n; S.counters.tokensEarned += n; S.counters.trash += n;
    AudioSys.sfx('recycle'); toast('쓰레기 ' + n + '개 → 토큰 ' + n + '개!', 'good');
    checkAchievements(); renderRecycleModal(); updateHUD(); updateHotbar(); queueSave();
  };
  $$('.rec-buy', root).forEach((b) => {
    b.onclick = () => {
      const cost = +b.dataset.cost, bait = b.dataset.bait, qty = +b.dataset.qty;
      if (S.counters.tokens < cost) return;
      S.counters.tokens -= cost; addBait(bait, qty);
      AudioSys.sfx('recycle'); toast(BAITS[bait].name + ' ×' + qty + ' 교환!', 'good');
      renderRecycleModal(); updateHotbar(); queueSave();
    };
  });
}

/* ============================================================
   설정 (ESC)
   ============================================================ */
function renderSettingsModal() {
  const root = $('#modal-root');
  const K = SET.keys;
  let keysHTML = '';
  for (const k in KEY_LABELS) {
    const listening = R.listeningKey === k;
    keysHTML += '<div class="key-row"><span class="key-label">' + KEY_LABELS[k] + '</span><button class="key-btn' + (listening ? ' listening' : '') + '" data-key="' + k + '">' + (listening ? '키를 누르세요…' : keyName(K[k])) + '</button></div>';
  }
  root.innerHTML = '<div class="modal-backdrop" id="set-backdrop"><div class="modal-card settings">' +
    '<div class="mc-head"><span class="mc-title">설정</span><button class="mc-close" id="set-close">✕</button></div>' +
    '<div class="set-body">' +
    '<div class="set-sec"><div class="set-title">🔊 사운드</div>' +
    '<div class="set-row"><span>배경음악 (BGM)</span><input type="range" id="set-bgm" min="0" max="100" value="' + SET.bgm + '"><b id="set-bgm-v">' + SET.bgm + '</b></div>' +
    '<div class="set-row"><span>효과음 (SFX)</span><input type="range" id="set-sfx" min="0" max="100" value="' + SET.sfx + '"><b id="set-sfx-v">' + SET.sfx + '</b></div></div>' +
    '<div class="set-sec"><div class="set-title">🖥 화면 · 해상도</div>' +
    '<div class="set-row"><span>전체화면</span><button class="btn small ghost" id="set-fs" type="button">⛶ 전체화면</button></div>' +
    '<div class="set-row"><span>해상도</span><div class="seg" id="set-res">' + [['auto', '자동'], ['100', '100%'], ['75', '75%']].map(([v, l]) => '<button class="seg-btn' + (SET.resScale === v ? ' on' : '') + '" data-v="' + v + '">' + l + '</button>').join('') + '</div></div>' +
    '<div class="set-row"><span>화면 품질</span><div class="seg" id="set-q">' + [['high', '높음'], ['normal', '보통'], ['low', '절전']].map(([v, l]) => '<button class="seg-btn' + (SET.quality === v ? ' on' : '') + '" data-v="' + v + '">' + l + '</button>').join('') + '</div></div></div>' +
    '<div class="set-sec"><div class="set-title">⌨ 키 설정 <button class="btn small ghost" id="key-reset">초기화</button></div><div class="key-grid">' + keysHTML + '</div></div>' +
    (R.started ? '<div class="set-sec"><div class="set-title">🎮 게임</div><div class="set-btns">' +
      (!S.tut.done ? '<button class="btn small ghost" id="set-skip-tut">튜토리얼 건너뛰기</button>' : '') +
      '<button class="btn small primary" id="set-save">직접 저장</button><button class="btn small ghost" id="set-title">타이틀로 돌아가기</button></div></div>' : '') +
    '</div></div></div>';
  const bd = $('#set-backdrop'); if (bd) bd.onclick = (e) => { if (e.target.id === 'set-backdrop' && performance.now() - (R.modalAt || 0) > 350) modalEscape(); };
  $('#set-close').onclick = () => modalEscape();
  const bgm = $('#set-bgm'), sfx = $('#set-sfx');
  bgm.oninput = () => { SET.bgm = +bgm.value; $('#set-bgm-v').textContent = SET.bgm; AudioSys.setVolumes(SET.bgm, SET.sfx); saveSettings(); };
  sfx.oninput = () => { SET.sfx = +sfx.value; $('#set-sfx-v').textContent = SET.sfx; AudioSys.setVolumes(SET.bgm, SET.sfx); saveSettings(); AudioSys.sfx('click'); };
  $$('#set-res .seg-btn').forEach((b) => { b.onclick = () => { SET.resScale = b.dataset.v; saveSettings(); applySettings(); renderSettingsModal(); }; });
  $$('#set-q .seg-btn').forEach((b) => { b.onclick = () => { SET.quality = b.dataset.v; saveSettings(); applySettings(); renderSettingsModal(); }; });
  $$('.key-btn').forEach((b) => { b.onclick = () => { R.listeningKey = b.dataset.key; renderSettingsModal(); }; });
  $('#key-reset').onclick = () => { SET.keys = Object.assign({}, DEFAULT_KEYS); saveSettings(); toast('키 설정을 초기화했어요', 'info'); renderSettingsModal(); };
  const sk = $('#set-skip-tut'); if (sk) sk.onclick = () => { skipTutorial(); renderSettingsModal(); };
  const sv = $('#set-save'); if (sv) sv.onclick = () => { writeSave(); };
  const tt = $('#set-title'); if (tt) tt.onclick = () => { writeSave(true); closeModal(); backToTitle(); };
  // v1.1: 전체화면 토글 버튼 (설정 모달 안에서도 전환 · 상태에 따라 '전체화면' ↔ '창 모드')
  const sfs = $('#set-fs'); if (sfs) sfs.onclick = () => { toggleFullscreen().then(() => { if (R.modal && R.modal.type === 'settings') renderSettingsModal(); }); };
  if (typeof updateFullscreenButtons === 'function') updateFullscreenButtons();
}
function assignKey(code) {
  const k = R.listeningKey; if (!k) return;
  R.listeningKey = null;
  const dup = Object.keys(SET.keys).find((x) => x !== k && SET.keys[x] === code);
  if (dup) { toast('이미 [' + KEY_LABELS[dup] + '] 에 쓰는 키예요', 'bad'); renderSettingsModal(); return; }
  SET.keys[k] = code; saveSettings(); AudioSys.sfx('equip'); renderSettingsModal();
}

/* ============================================================
   확인 / 멀티 안내 모달
   ============================================================ */
function renderConfirmModal() {
  const d = R.modal.data;
  const root = $('#modal-root');
  root.innerHTML = '<div class="modal-backdrop" id="cf-backdrop"><div class="modal-card small"><div class="mc-head"><span class="mc-title">' + d.title + '</span></div>' +
    '<div class="cf-text">' + d.text + '</div><div class="cf-btns"><button class="btn ghost" id="cf-no">' + (d.no || '취소') + '</button><button class="btn primary" id="cf-yes">' + (d.yes || '확인') + '</button></div></div></div>';
  $('#cf-no').onclick = () => closeModal();
  $('#cf-backdrop').onclick = (e) => backdropClose(e, 'cf-backdrop');
  $('#cf-yes').onclick = () => { closeModal(); if (d.fn) d.fn(); };
}
function renderMultiModal() {
  const root = $('#modal-root');
  const srv = resolveServerUrl();
  const lastNick = lastMultiNick();
  root.innerHTML = '<div class="modal-backdrop" id="mu-backdrop"><div class="modal-card small multi-join">' +
    '<div class="mc-head"><span class="mc-title">멀티 게임 <small>16인 실시간 서버</small></span><button class="mc-close" id="mu-close">✕</button></div>' +
    '<div class="mu-text">같은 시간에 접속한 낚시끈들과 <b>4개의 섬</b>을 오가며 함께 낚시해요!<br>말풍선 대화 · 자랑 · 낚시 대회 · 1:1 안전 거래가 열려요.<br><small>솔로 저장과 멀티 저장은 완전히 분리돼 있어요 — 진행도가 섞이지 않아요!</small></div>' +
    (multiErr ? '<div class="mu-err">⚠ ' + escHTML(multiErr) + '</div>' : '') +
    '<div class="mu-form">' +
    '<label class="mu-lbl" for="mu-nick">낚시끈 닉네임 <small>(1~10글자 · 한 번 정하면 그대로 이어서 써요)</small></label>' +
    '<input id="mu-nick" maxlength="10" placeholder="닉네임을 입력하세요" autocomplete="off" spellcheck="false" value="' + escHTML(lastNick) + '">' +
    '<div class="mu-srv">연결할 서버: <b>' + escHTML(srv) + '</b><button type="button" class="mu-srv-btn" id="mu-srv-edit">주소 바꾸기</button></div>' +
    '<div class="mu-srv-box hidden" id="mu-srv-box"><input id="mu-srv" placeholder="ws:// 또는 wss:// 주소" value="' + escHTML(srv) + '"><button type="button" class="btn small ghost" id="mu-srv-save">저장</button></div>' +
    '</div>' +
    '<div class="cf-btns"><button class="btn primary" id="mu-go">서버에 접속</button>' +
    '<button class="btn ghost" id="mu-new">새 캐릭터로 외형 고르기</button>' +
    '<button class="btn ghost" id="mu-close2">닫기</button></div></div></div>';
  $('#mu-close').onclick = () => closeModal(); $('#mu-close2').onclick = () => closeModal();
  $('#mu-backdrop').onclick = (e) => backdropClose(e, 'mu-backdrop');
  const inp = $('#mu-nick');
  const go = () => { const nick = (inp.value || '').trim(); connectMulti(nick, DEFAULT_LOOK); };
  $('#mu-go').onclick = () => { AudioSys.sfx('click'); go(); };
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } });
  $('#mu-new').onclick = () => { AudioSys.sfx('click'); closeModal(); openCreate('multi'); };
  const se = $('#mu-srv-edit'); if (se) se.onclick = () => { $('#mu-srv-box').classList.toggle('hidden'); };
  const ss = $('#mu-srv-save'); if (ss) ss.onclick = () => { if (saveServerUrl($('#mu-srv').value)) renderMultiModal(); };
  setTimeout(() => { if (window.innerWidth >= 700) inp.focus(); }, 80);
}

/* ============================================================
   갈치 선장 — 섬 여행 (배 표 모달: 4개 섬 · 가격 · 잠금 해제/탑승)
   ============================================================ */
function renderBoatModal() {
  const root = $('#modal-root');
  const cur = S.island || 0;
  let rows = '';
  for (const isl of ISLANDS) {
    const i = isl.id;
    const unlocked = i === 0 || isIslandUnlocked(i);
    const isCur = i === cur;
    const can = S.coins >= isl.ticket;
    let cls = 'boat-row ' + (isCur ? 'cur' : unlocked ? 'open' : 'locked');
    let state, btn;
    if (isCur) { state = '<span class="boat-badge cur">현재 섬</span>'; btn = '<button class="btn small ghost boat-btn" disabled>현재 위치</button>'; }
    else if (unlocked) { state = '<span class="boat-badge open">이용 가능</span>'; btn = '<button class="btn small primary boat-btn boat-go" data-isl="' + i + '">탑승하기</button>'; }
    else { state = '<span class="boat-badge lock">표 ' + fmtN(isl.ticket) + 'G</span>'; btn = '<button class="btn small ' + (can ? 'primary' : 'ghost') + ' boat-btn boat-buy" data-isl="' + i + '" data-price="' + isl.ticket + '">표 구매</button>'; }
    rows += '<div class="' + cls + '" data-isl="' + i + '">' +
      '<div class="boat-ic">' + isl.icon + '</div>' +
      '<div class="boat-info"><div class="boat-name">' + (i + 1) + '. ' + isl.name + '</div><div class="boat-desc">' + isl.desc + ' · 어종 26종</div></div>' +
      '<div class="boat-price">' + (i === 0 ? '출발 섬' : fmtN(isl.ticket) + 'G') + '</div>' +
      '<div class="boat-state">' + state + '</div>' + btn + '</div>';
  }
  root.innerHTML = '<div class="modal-backdrop" id="boat-backdrop"><div class="modal-card boat">' +
    '<div class="mc-head"><span class="mc-title">갈치 선장의 배 <small>섬 여행</small></span><span class="mc-coins">🪙 ' + fmtN(S.coins) + 'G</span><button class="mc-close" id="boat-close">✕</button></div>' +
    '<div class="shop-body"><div class="boat-list">' + rows + '</div>' +
    '<div class="shop-foot">한 번 산 배 표는 평생 쓸 수 있고, 산 섬은 언제든 다시 오갈 수 있어요! (현재 섬: ' + ISLANDS[cur].name + ')</div></div></div></div>';
  $('#boat-close').onclick = () => closeModal();
  $('#boat-backdrop').onclick = (e) => backdropClose(e, 'boat-backdrop');
  $$('.boat-buy', root).forEach((b) => { b.onclick = () => { if (buyIslandTicket(+b.dataset.isl)) renderBoatModal(); }; });
  $$('.boat-go', root).forEach((b) => { b.onclick = () => { travelToIsland(+b.dataset.isl); }; });
}

/* ============================================================
   꼬까 옷장 — 빨간 커튼 전환
   ============================================================ */
function enterWardrobe() {
  if (R.curtain || R.modal) return;
  const p = R.player;
  R.curtain = { phase: 'close', t: 0, preX: p.x, preY: p.y, preDir: p.dir };
  if (R.held >= 0) setHeld(-1, true);
  R.tempLook = Object.assign({}, normalizeLook(S.look));
  R.wdBaseEquip = { bracelet: S.equip.bracelet || null, necklace: S.equip.necklace || null };
  R.previewDir = 'down';
  AudioSys.sfx('curtain');
}
function exitWardrobe() {
  if (!R.curtain || R.curtain.phase !== 'hold') return;
  // 외형 확정
  S.look = normalizeLook(R.tempLook);
  buildPlayerSprites(S.look);
  netSetLook();
  R.modal = null; $('#modal-root').innerHTML = '';
  R.curtain = { phase: 'open', t: 0, preX: R.curtain.preX, preY: R.curtain.preY, preDir: R.curtain.preDir };
  AudioSys.sfx('curtain');
  queueSave(); updateHotbar();
}
function updateCurtain(dt) {
  const c = R.curtain; if (!c) return;
  c.t += dt;
  if (c.phase === 'close' && c.t >= 0.55) {
    c.phase = 'hold'; c.t = 0;
    R.modal = { type: 'wardrobe', data: {} };
    renderWardrobeModal();
  } else if (c.phase === 'open' && c.t >= 0.55) {
    // 정확히 입장 전 위치로 복귀
    R.player.x = c.preX; R.player.y = c.preY; R.player.dir = c.preDir; R.player.moving = false;
    R.curtain = null;
  }
}
function renderWardrobeModal() {
  const root = $('#modal-root');
  root.innerHTML = '<div class="modal-backdrop" id="wd-backdrop"><div class="modal-card wardrobe">' +
    '<div class="mc-head"><span class="mc-title">꼬까의 옷장 <small>빨간 커튼 피팅룸</small></span><button class="mc-close" id="wd-close">✕</button></div>' +
    '<div class="wd-body"><div class="wd-left"><canvas id="wd-prev" width="300" height="430"></canvas>' +
    '<div class="rot-row"><button id="wd-rot-l" class="rot-btn" type="button" aria-label="왼쪽으로 돌리기" title="왼쪽으로 돌리기">◀</button><span id="wd-dir-label" class="rot-label">정면</span><button id="wd-rot-r" class="rot-btn" type="button" aria-label="오른쪽으로 돌리기" title="오른쪽으로 돌리기">▶</button></div>' +
    '<div class="wd-preview-name" id="wd-name"></div></div>' +
    '<div class="wd-right"><div id="wd-palettes"></div><div id="wd-accs" class="wd-accs"></div><div id="wd-stats" class="wd-stats"></div></div></div>' +
    '<div class="wd-foot"><span class="wd-hint">의상 세트를 누르면 통째로 갈아입혀져요 · ◀ ▶ 로 360° 회전!</span><button class="btn primary" id="wd-done">나갈래요 (커튼 열기)</button></div></div></div>';
  $('#wd-close').onclick = () => exitWardrobe();
  $('#wd-done').onclick = () => exitWardrobe();
  const wdb = $('#wd-backdrop'); if (wdb) wdb.onclick = (e) => { if (e.target.id === 'wd-backdrop') exitWardrobe(); };
  $('#wd-rot-l').onclick = () => rotatePreview(-1);
  $('#wd-rot-r').onclick = () => rotatePreview(1);
  const dl = $('#wd-dir-label'); if (dl) dl.textContent = CH_DIR_LABEL[R.previewDir || 'down'];
  if (!R.tempLook) R.tempLook = Object.assign({}, normalizeLook(S.look));
  renderDressUpEditor($('#wd-palettes'), R.tempLook, () => { buildPlayerSprites(R.tempLook); });
  // 악세사리(팔찌·목걸이)도 꼬까 옷장에서만 장착/교체 (보유한 것만)
  renderWardrobeAccEditor();
  renderWardrobeStats();
  const nm = $('#wd-name'); if (nm) nm.textContent = S.nick;
}
function calcStatsFor(eq) {
  const st = { luck: 0, castSpeed: 0, moveSpeed: 0, sellBonus: 0, gullGrace: 0, stability: 0, pickupRange: 40 };
  const add = (src) => { if (!src) return; for (const k in src) st[k] = (st[k] || 0) + src[k]; };
  if (S.equip.rod && RODS[S.equip.rod]) add(RODS[S.equip.rod].stats);
  for (const slot of ['bracelet', 'necklace']) {
    const id = eq && eq[slot];
    if (id && ACCS[id]) add(ACCS[id].stats);
  }
  return st;
}
function renderWardrobeStats() {
  const box = $('#wd-stats'); if (!box) return;
  const baseEq = R.wdBaseEquip || { bracelet: null, necklace: null };
  const curEq = { bracelet: S.equip.bracelet || null, necklace: S.equip.necklace || null };
  const b = calcStatsFor(baseEq);
  const c = calcStatsFor(curEq);
  const defs = [
    ['luck', '행운', ''],
    ['castSpeed', '캐스팅 속도', '%'],
    ['moveSpeed', '이동 속도', '%'],
    ['sellBonus', '판매가 보너스', '%'],
    ['gullGrace', '갈매기 유예', '초'],
    ['pickupRange', '줍기 범위', 'px'],
  ];
  let rows = '';
  for (const [k, label, unit] of defs) {
    const bv = b[k] || 0, cv = c[k] || 0;
    const diff = cv - bv;
    const dStr = diff > 0 ? '<span class="ws-up">+' + (Math.round(diff * 10) / 10) + unit + ' ▲</span>'
      : diff < 0 ? '<span class="ws-dn">' + (Math.round(diff * 10) / 10) + unit + ' ▼</span>'
      : '<span class="ws-eq">-</span>';
    const bvTxt = (k === 'pickupRange' || k === 'gullGrace') ? (bv + unit) : ((bv > 0 ? '+' : '') + bv + unit);
    const cvTxt = (k === 'pickupRange' || k === 'gullGrace') ? (cv + unit) : ((cv > 0 ? '+' : '') + cv + unit);
    rows += '<div class="ws-row"><span class="ws-lbl">' + label + '</span><span class="ws-val">' + (diff !== 0 ? '<small class="ws-old">' + bvTxt + '</small> → ' : '') + '<b>' + cvTxt + '</b></span>' + dStr + '</div>';
  }
  box.innerHTML = '<div class="ws-head">📊 능력치 비교 <small>(입장 전 ↔ 지금)</small></div>' + rows +
    '<div class="ws-note">의상·헤어·모자는 꾸미기 전용 · 능력치는 악세사리와 낚싯대에서 올라가요!</div>';
}
function accStatShort(a) {
  if (!a || !a.stats) return '';
  const map = { luck: '행운', castSpeed: '캐스팅', moveSpeed: '이동', sellBonus: '판매가', gullGrace: '갈매기', pickupRange: '줍기', stability: '안정' };
  return Object.keys(a.stats).map((k) => (map[k] || k) + ' +' + a.stats[k]).join(' · ');
}
function wardrobeAccHTML() {
  let h = '<div class="du-row wd-acc-row"><div class="du-label">악세사리</div><div class="du-chips">';
  for (const slot of ['bracelet', 'necklace']) {
    const owned = (S.unlockedAcc || []).filter((id) => ACCS[id] && ACCS[id].slot === slot);
    const cur = S.equip[slot];
    h += '<button type="button" class="du-chip' + (!cur ? ' on' : '') + '" data-wacc="' + slot + '" data-v="">' + (slot === 'bracelet' ? '팔찌 없음' : '목걸이 없음') + '</button>';
    for (const id of owned) {
      const a = ACCS[id];
      const stTxt = accStatShort(a);
      h += '<button type="button" class="du-chip wacc-chip' + (cur === id ? ' on' : '') + '" data-wacc="' + slot + '" data-v="' + id + '" title="' + escHTML(stTxt || a.desc || a.name) + '"><img class="wacc-ic" src="' + accIconURL(slot, id) + '" alt="">' + a.name + (stTxt ? ' <small class="wacc-st">' + escHTML(stTxt) + '</small>' : '') + '</button>';
    }
  }
  h += '</div></div>';
  if (!(S.unlockedAcc || []).some((id) => ACCS[id])) h += '<div class="du-note">아직 모은 악세사리가 없어요 — 업적이나 섬 곳곳의 부탁을 완료하면 얻을 수 있어요!</div>';
  return h;
}
function renderWardrobeAccEditor() {
  const box = $('#wd-accs'); if (!box) return;
  box.innerHTML = wardrobeAccHTML();
  $$('[data-wacc]', box).forEach((b) => {
    b.onclick = () => {
      const slot = b.dataset.wacc; const id = b.dataset.v || null;
      if (id) {
        const acc = ACCS[id];
        // 엄격한 보유 가드 — 잠금 해제(unlockedAcc)된 악세사리만 장착 가능
        if (!acc || !(S.unlockedAcc || []).includes(id)) { AudioSys.sfx('deny'); toast('아직 획득하지 못한 악세사리예요', 'info'); return; }
      }
      S.equip[slot] = id;
      AudioSys.sfx('equip');
      buildPlayerSprites(R.tempLook || S.look);
      renderWardrobeAccEditor();
      renderWardrobeStats();
      queueSave();
    };
  });
}

/* ============================================================
   의상 · 헤어 에디터 (캐릭터 만들기 · 꼬까의 옷장 공용)
   - v5: 실제 AI 도트 의상 세트 5종을 통째로 갈아입음 (코드 덧칠 0)
   - 헤어스타일 3종도 실제 도트 헤어로 교체 · 악세사리는 가방 장비 탭에서
   ============================================================ */
function dressUpHTML(look) {
  const L = normalizeLook(look);
  let h = '';
  h += '<div class="du-row"><div class="du-label">성별</div><div class="du-chips">' +
    CH_GENDERS.map((g) => '<button type="button" class="du-chip' + (L.gender === g.id ? ' on' : '') + '" data-du="gender" data-v="' + g.id + '">' + g.name + '</button>').join('') + '</div></div>';
  h += '<div class="du-row"><div class="du-label">헤어</div><div class="du-chips">' +
    CH_HAIR[L.gender].map((s) => '<button type="button" class="du-chip' + (L.hair === s.id ? ' on' : '') + '" data-du="hair" data-v="' + s.id + '">' + s.name + '</button>').join('') + '</div></div>';
  h += '<div class="du-row"><div class="du-label">모자</div><div class="du-chips">' +
    CH_HATS.map((s) => '<button type="button" class="du-chip' + ((L.hat || null) === s.id ? ' on' : '') + '" data-du="hat" data-v="' + (s.id || '') + '">' + s.icon + ' ' + s.name + '</button>').join('') + '</div></div>';
  h += '<div class="du-row du-row-outfit"><div class="du-label">의상</div><div class="du-chips du-outfits">' +
    CH_OUTFITS.map((o) => '<button type="button" class="du-chip of' + (L.outfit === o.id ? ' on' : '') + '" data-du="outfit" data-v="' + o.id + '" title="' + chOutfitDesc(o, L.gender) + '">' +
      '<span class="of-ico">' + o.icon + '</span><span class="of-tx"><b>' + o.name + '</b><small>' + chOutfitDesc(o, L.gender) + '</small></span></button>').join('') + '</div></div>';
  h += '<div class="du-note">의상 세트를 누르면 머리부터 발끝까지 통째로 갈아입어요 · 목걸이 · 팔찌는 가방의 장비 탭에서 장착!</div>';
  return h;
}
function renderDressUpEditor(container, look, onChange) {
  if (!container) return;
  container.innerHTML = dressUpHTML(look);
  $$('[data-du]', container).forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.du;
      AudioSys.sfx('click');
      if (k === 'gender') { look.gender = b.dataset.v === 'f' ? 'f' : 'm'; }
      else if (k === 'hair') look.hair = +b.dataset.v | 0;
      else if (k === 'hat') look.hat = b.dataset.v || null;
      else if (k === 'outfit') look.outfit = b.dataset.v || 'base';
      if (onChange) onChange();
      renderDressUpEditor(container, look, onChange);
    };
  });
}
