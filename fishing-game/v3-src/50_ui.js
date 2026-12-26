/* ============================================================
   50_ui — HUD · 핫바 · 튜토리얼 · 대화(초상화+3지선다) · 채팅/말풍선 ·
           토스트/배너 · 미니게임 UI · 터치 조작
   ============================================================ */
const ICONS = {
  bag: '🎒', gear: '⚙', save: '💾', chat: '💬', book: '📖', quest: '📜', medal: '🏅', coin: '🪙',
  fish: '🐟', bait: '🪱', trash: '🗑', trashbin: '♻', token: '🪙', lock: '🔒', check: '✔', star: '⭐',
};

/* ---------------- HUD ---------------- */
function updateHUD() {
  if (!S) return;
  const hr = Math.floor((S.time % 1440) / 60);
  const ti = timeIndex(hr);
  const w = WEATHERS[S.weather];
  const el = $('#hud-time');
  if (el) el.textContent = S.day + '일차 ' + clockText(S.time) + ' · ' + TIME_NAMES[ti] + ' · ' + w.icon + ' ' + w.name;
  const c = $('#hud-coins'); if (c) c.textContent = fmtN(S.coins) + 'G';
  const isl = $('#hud-island'); if (isl) isl.textContent = ISLANDS[S.island || 0].name;
}

function updateTutUI() {
  const card = $('#tut-card'); if (!card) return;
  if (!S || S.tut.done) { card.classList.add('hidden'); return; }
  const texts = [
    '박씨 할아버지에게 말을 걸어 <b>낚싯대와 미끼</b>를 받으세요',
    '물가에서 <b>캐스팅!</b> (물을 클릭하거나 F · Space)',
    '입질이 오면 미니게임! 낚은 물고기는 <b>F 로 줍기</b>',
    '<b>1~5 숫자키</b>로 물고기를 머리 위에 자랑하기!',
  ];
  const step = clamp(S.tut.step, 0, 3);
  card.classList.remove('hidden');
  card.innerHTML = '<div class="tut-head"><span class="tut-badge">튜토리얼 ' + (step + 1) + '/4</span>' +
    '<span class="tut-dots">' + [0, 1, 2, 3].map((i) => '<i class="' + (i < step ? 'done' : i === step ? 'on' : '') + '"></i>').join('') + '</span>' +
    '<button id="btn-tut-skip" class="tut-skip">건너뛰기</button></div>' +
    '<div class="tut-text">' + texts[step] + '</div>';
  const sk = $('#btn-tut-skip'); if (sk) sk.onclick = (e) => { e.stopPropagation(); skipTutorial(); };
}

/* ---------------- 핫바 ---------------- */
function fishImgHTML(sp, cls) { return '<img class="' + (cls || '') + '" src="' + SRC.img['fish_' + sp] + '" alt="">'; }
function updateHotbar() {
  const bar = $('#hotbar'); if (!bar || !S) return;
  const st = calcStats();
  // 낚싯대 슬롯
  let rodHTML = '';
  if (S.equip.rod) {
    const idx = ROD_SPR[S.equip.rod] || 0;
    rodHTML = '<img class="slot-img' + (S.rodInHand ? '' : ' dim') + '" src="' + SRC.img['rod_' + idx] + '" alt="">';
  } else {
    rodHTML = '<img class="slot-img silh" src="' + SRC.img['rod_0'] + '" alt=""><span class="slot-ph">낚싯대</span>';
  }
  const rodActive = S.rodInHand ? ' active' : '';
  // 미끼 슬롯
  let baitHTML = '';
  const bcnt = S.equip.bait ? countBait(S.equip.bait) : 0;
  if (S.equip.bait && bcnt > 0) {
    const bi = BAIT_IDS.indexOf(S.equip.bait);
    baitHTML = '<img class="slot-img" src="' + SRC.img['bait_' + bi] + '" alt=""><span class="slot-qty">' + bcnt + '</span><span class="slot-sub">' + BAITS[S.equip.bait].name.replace(' 미끼', '') + '</span>';
  } else {
    baitHTML = '<img class="slot-img silh" src="' + SRC.img['bait_0'] + '" alt=""><span class="slot-ph">미끼</span>';
  }
  // 1~5 슬롯 (가방 앞 5칸)
  let slots = '';
  for (let i = 0; i < 5; i++) {
    const it = S.bag[i];
    let inner = '';
    if (it && it.k === 'fish') {
      const f = FISH[it.sp];
      inner = fishImgHTML(it.sp, 'slot-img') + '<span class="slot-sub g-' + it.grade + '">' + f.n.slice(0, 4) + '</span>' + (it.grade === 'legend' ? '<span class="slot-star">★</span>' : '');
    } else if (it && it.k === 'trash') {
      inner = '<span class="slot-emoji">🗑</span><span class="slot-qty">' + it.qty + '</span>';
    } else {
      inner = '<span class="slot-num">' + (i + 1) + '</span>';
    }
    const cls = 'hslot' + (it ? ' filled' : '') + (R.held === i ? ' held' : '') + (it && it.k === 'fish' ? ' g-' + it.grade : '');
    slots += '<div class="' + cls + '" data-slot="' + i + '"><span class="slot-key">' + (i + 1) + '</span>' + inner + '</div>';
  }
  // 대기 중인 팔딱 물고기 안내
  bar.innerHTML =
    '<div class="hslot rod-slot' + rodActive + '" id="hb-rod" title="낚싯대 꺼내기/넣기 (R)"><span class="slot-key">R</span>' + rodHTML + '</div>' +
    '<div class="hsep"></div>' + slots + '<div class="hsep"></div>' +
    '<div class="hslot bait-slot" id="hb-bait" title="미끼 바꾸기"><span class="slot-key">B</span>' + baitHTML + '</div>';
  const rod = $('#hb-rod'); if (rod) rod.onclick = () => { toggleRodInHand(); };
  const bait = $('#hb-bait'); if (bait) bait.onclick = () => { cycleBait(); };
  $$('.hslot[data-slot]', bar).forEach((el) => { el.onclick = () => { const i = +el.dataset.slot; if (S.bag[i] && S.bag[i].k === 'fish') setHeld(i); else if (!S.bag[i]) toast('' + (i + 1) + '번 칸은 비어 있어요 · 1~5 칸은 낚은 물고기 보관칸이에요', 'info'); }; });
}
function cycleBait() {
  const have = BAIT_IDS.filter((id) => countBait(id) > 0);
  if (!have.length) { toast('가진 미끼가 없어요', 'info'); return; }
  if (have.length === 1) {
    const id = have[0];
    S.equip.bait = id;
    updateHotbar();
    toast('현재 미끼: ' + BAITS[id].name + ' ×' + countBait(id) + ' (' + BAITS[id].desc + ')', 'info');
    return;
  }
  const i = have.indexOf(S.equip.bait);
  const next = have[(i + 1) % have.length];
  S.equip.bait = next;
  AudioSys.sfx('equip'); updateHotbar(); queueSave();
  toast('미끼 장착: ' + BAITS[next].name + ' ×' + countBait(next) + ' (' + BAITS[next].desc + ')', 'info');
}

/* ============================================================
   대화 (초상화 액자 + 3지선다)
   ============================================================ */
function dlgOpen(cfg) {
  R.dialogue = Object.assign({ t: 0 }, cfg);
  if (R.held >= 0) setHeld(-1, true);
  if (R.fish.state === 'cast' || R.fish.state === 'wait' || R.fish.state === 'bite') cancelCast(true);
  renderDialogue();
  AudioSys.sfx('click');
}
function dlgClose() {
  if (!R.dialogue) return;
  R.dialogue = null;
  const el = $('#dialogue'); el.classList.add('hidden'); el.innerHTML = '';
}
function dlgAdvance() {
  const d = R.dialogue; if (!d) return;
  if (d.single || !d.choices) { dlgClose(); return; }
  if (d.autoClose) dlgClose();
}
function renderDialogue() {
  const d = R.dialogue; if (!d) return;
  const el = $('#dialogue');
  const porSrc = SRC.img['portrait_' + d.portrait];
  let h = '<div class="dlg-card' + (d.single ? ' single' : '') + '">' +
    '<div class="dlg-main">' +
    '<div class="dlg-name">' + d.name + '</div>' +
    '<div class="dlg-text">' + d.text.replace(/\n/g, '<br>') + '</div>' +
    (d.sub ? '<div class="dlg-sub">' + d.sub + '</div>' : '');
  if (d.choices && !d.single) {
    h += '<div class="dlg-choices">' + d.choices.map((c, i) => '<button class="dlg-choice c' + (i + 1) + '" data-choice="' + i + '"><span class="k">' + (i + 1) + '</span><span>' + c.label + '</span></button>').join('') + '</div>';
  } else {
    h += '<div class="dlg-hint">클릭 · F · Space 로 계속</div>';
  }
  h += '</div><div class="dlg-portrait"><img src="' + porSrc + '" alt=""></div></div>';
  el.innerHTML = h; el.classList.remove('hidden');
  $$('.dlg-choice', el).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); chooseDialogue(+b.dataset.choice); }; });
  el.onclick = () => { if (d.single || !d.choices) dlgClose(); };
}
function chooseDialogue(i) {
  const d = R.dialogue; if (!d || d.single || !d.choices) return;
  const c = d.choices[i]; if (!c) return;
  AudioSys.sfx('click');
  if (c.fn) c.fn();
}
function talkToNPC(n) {
  const base = { portrait: n.por, name: n.name };
  if (n.id === 'grandpa') return talkGrandpa(base);
  if (n.id === 'mina') return talkMina(base);
  if (n.id === 'chicken') return talkChicken(base);
  if (n.id === 'captain') return talkCaptain(base);
  if (n.id === 'cat') return talkCat(base);
  if (n.id === 'child') return talkChild(base);
  if (n.id === 'spirit') return talkSpirit(base);
  if (NPC_DIALOG[n.id]) return talkQuestNPC(n, base);
}
function bagCountForFilter(filter) {
  if (filter === 'rare') return gradeCountInBag('rare');
  if (filter === 'uncommon') return gradeCountInBag('uncommon');
  return gradeCountInBag('common');
}
/* 2~4섬 고유 NPC — 데이터(NPC_DIALOG) 기반 3지선다 + 퀘스트 상태별 고유 대사 */
function talkQuestNPC(n, base) {
  const D = NPC_DIALOG[n.id]; if (!D) return;
  const q = NPC_QUESTS[D.quest]; const st = S.quests[D.quest] || 'available';
  if (st === 'done') return singleLine(base, D.doneText, D.doneSub);
  if (st === 'active') {
    if (questReady(D.quest)) {
      return dlgOpen(Object.assign({}, base, {
        text: D.readyText, sub: D.readySub,
        choices: [
          { label: D.readyC1, fn() { finishNpcQuest(D.quest, base, D.doneText); } },
          { label: D.readyC2, fn() { singleLine(base, D.readyNoText); } },
          { label: '대화 종료', fn() { dlgClose(); } },
        ],
      }));
    }
    return singleLine(base, D.progressText, D.progressSub);
  }
  return dlgOpen(Object.assign({}, base, {
    text: D.askText, sub: D.askSub,
    choices: [
      { label: D.acceptC, fn() { S.quests[D.quest] = 'active'; AudioSys.sfx('open'); queueSave(); singleLine(base, D.acceptText, D.progressSub); } },
      { label: D.declineC, fn() { singleLine(base, D.declineText); } },
      { label: '대화 종료', fn() { dlgClose(); } },
    ],
  }));
}
function singleLine(base, text, sub) { dlgOpen(Object.assign({}, base, { single: true, text, sub })); }

function talkGrandpa(base) {
  // 1) 튜토리얼 1단계
  if (!S.tut.done && S.tut.step === 0) {
    return dlgOpen(Object.assign({}, base, {
      text: '어서 오게, 젊은이! 산호초 섬에 낚시하러 왔는가?\n자네 같은 새내기 낚시꾼에겐 이만한 게 없지.',
      choices: [
        { label: '네! 낚싯대와 미끼를 주세요', fn() { grantStarterKit(); singleLine(base, '여기, 낡은 나무 낚싯대와 기본 미끼 10개일세.\n부두 끝이나 물가에서 바다를 향해 던져 보게나!', '(낚싯대 장착 · 기본 미끼 ×10 · R 키로 낚싯대를 넣고 뺄 수 있어)'); } },
        { label: '아니요, 구경만 할게요', fn() { singleLine(base, '허허, 마음이 바뀌면 언제든 다시 오게나~'); } },
        { label: '대화 종료', fn() { dlgClose(); } },
      ],
    }));
  }
  if (!S.tut.done) {
    const hints = ['허허, 낚싯대는 잘 받았나? 물을 향해 캐스팅해 보게!', '입질이 오면 바로 눌러서 낚아 올리지!', '낚은 물고기는 10초 안에 주워야 하네. 갈매기가 노리거든!', '허허, 물고기를 머리 위로 들어 자랑해 보게나! 1~5 키일세.'];
    return singleLine(base, hints[clamp(S.tut.step, 0, 3)] || hints[0]);
  }
  const q = NPC_QUESTS.park; const st = S.quests.park === 'locked' ? 'available' : S.quests.park;
  const have = gradeCountInBag('common');
  if (st === 'done') return singleLine(base, '자네 덕분에 오늘은 뜨끈한 매운탕을 끓이겠구먼. 정말 고맙네!', '(할아버지의 매운탕 — 완료)');
  if (st === 'active') {
    if (have >= q.need) {
      return dlgOpen(Object.assign({}, base, {
        text: '오오! 그물이 제법 찼구먼!\n일반 물고기 다섯 마리, 내게 건네주겠나?',
        choices: [
          { label: '여기, 받으세요!', fn() { finishNpcQuest('park', base, '자네 덕분에 오늘은 뜨끈한 매운탕을 끓이겠구먼. 고맙네!'); } },
          { label: '아직 아쉬워서 더 잡아올게요', fn() { singleLine(base, '그려그려, 욕심나면 더 잡아와도 좋지!'); } },
          { label: '대화 종료', fn() { dlgClose(); } },
        ],
      }));
    }
    return singleLine(base, '허허, 아직 그물이 덜 찼구먼. 일반 물고기 다섯 마리면 되는디… 천천히 해도 괜찮네~');
  }
  return dlgOpen(Object.assign({}, base, {
    text: '허허, 이봐 젊은이! 오늘 뽀시락한 일반 물고기 좀 잡아 오겠나?\n매운탕 끓이려면 일반 물고기가 다섯 마리쯤 있으면 딱이야.',
    choices: [
      { label: '제가 잡아다 드릴게요!', fn() { S.quests.park = 'active'; AudioSys.sfx('open'); queueSave(); singleLine(base, '허허 고맙제! 일반 등급 물고기 5마리를 모아 오면 되네~'); } },
      { label: '아니요, 나중에요', fn() { singleLine(base, '허허, 그럼 다음에 보자는 거여~'); } },
      { label: '대화 종료', fn() { dlgClose(); } },
    ],
  }));
}
function finishNpcQuest(id, base, doneLine) {
  const q = NPC_QUESTS[id];
  const took = takeFishFromBag(q.filter, q.need);
  if (took < q.need) { singleLine(base, '어라? 물고기가 모자란 것 같은데…'); return; }
  S.quests[id] = 'done';
  S.counters.npcDone++;
  if (q.reward > 0) { S.coins += q.reward; S.counters.earned += q.reward; AudioSys.sfx('coin'); }
  if (q.acc) {
    // v8: 팔찌·목걸이 보상 완전 삭제 → 성별 귀속 히든 코디 세트(여: 달빛 무녀 / 남: 달빛 호위무사) + 미끼 지급!
    const g = (S.look && S.look.gender === 'f') ? 'f' : 'm';
    const hId = (g === 'f') ? 'shrine' : 'guardian';
    let sub = '(';
    if (q.bait) { addBait(q.bait[0], q.bait[1]); sub += BAITS[q.bait[0]].name + ' ×' + q.bait[1] + ' · '; }
    let rewardLabel = '보상 획득!';
    if (typeof chV7GetSet === 'function' && typeof chV7Unlock === 'function' && !chV7IsOwned(g, hId)) {
      const sObj = chV7GetSet(g, hId);
      chV7Unlock(g, hId);
      rewardLabel = '[' + sObj.name + '] 해금!';
      sub += sObj.name + ' 세트 해금! · 내 옷장에서 장착';
    } else {
      S.coins += 1000; S.counters.earned += 1000;
      rewardLabel = '+1,000G';
      sub += '+1,000G';
    }
    sub += ')';
    singleLine(base, doneLine, sub);
    toast((q.bait ? BAITS[q.bait[0]].name + ' ×' + q.bait[1] + ' · ' : '') + rewardLabel, 'legend');
  } else {
    singleLine(base, doneLine, '(+' + q.reward + 'G · ' + q.title + ' 완료)');
  }
  spawnStars(R.player.x, R.player.y - 30, 14);
  checkAchievements(); updateHUD(); updateHotbar(); queueSave();
}
function talkMina(base) {
  const isl = S.island || 0;
  dlgOpen(Object.assign({}, base, {
    text: MINA_GREET[isl] || MINA_GREET[0],
    choices: [
      { label: '상점을 둘러볼게요', fn() { dlgClose(); openModal('shop'); } },
      { label: '그냥 구경하러 왔어요', fn() { singleLine(base, MINA_NOPE[isl] || MINA_NOPE[0]); } },
      { label: '대화 종료', fn() { dlgClose(); } },
    ],
  }));
}
function talkChicken(base) {
  const isl = S.island || 0;
  dlgOpen(Object.assign({}, base, {
    text: '꼬꼬! 꼬꼬꼬!',
    sub: CHICKEN_SUB[isl] || CHICKEN_SUB[0],
    choices: [
      { label: '판매 의상 피팅룸 (입어보고 구매)', fn() { dlgClose(); enterWardrobe('shop'); } },
      { label: '내 옷장 열기 (기본·보유 의상)', fn() { dlgClose(); enterWardrobe('owned'); } },
      { label: '아니, 다음에 올게', fn() { singleLine(base, CHICKEN_NOPE[isl] || CHICKEN_NOPE[0]); } },
      { label: '대화 종료', fn() { dlgClose(); } },
    ],
  }));
}
function talkCaptain(base) {
  const isl = S.island || 0;
  const cur = ISLANDS[isl];
  dlgOpen(Object.assign({}, base, {
    text: '파도가 좋구먼! 지금 ' + cur.name + '에 정박 중이라네.\n어디로 떠나고 싶은가? 지금 자네 주머니: ' + fmtN(S.coins) + 'G',
    choices: [
      { label: '배 표를 볼게요 (섬 여행)', fn() { dlgClose(); openModal('boat'); } },
      { label: '다른 섬은 어떤 곳이에요?', fn() { singleLine(base, '열대 바다 섬은 3,500G, 안개 낀 바위섬은 12,000G, 신비로운 호수 섬은 30,000G라네.\n한 번 산 표는 평생 쓸 수 있지 — 천천히, 마음에 드는 섬부터 하나씩 늘려 가게!'); } },
      { label: '대화 종료', fn() { dlgClose(); } },
    ],
  }));
}
function talkCat(base) {
  const q = NPC_QUESTS.cat; const st = S.quests.cat; const have = gradeCountInBag('common');
  if (st === 'done') return singleLine(base, '골골골…!', '(기분 좋게 내 발목에 볼을 비빈다)');
  if (st === 'active') {
    if (have >= q.need) {
      return dlgOpen(Object.assign({}, base, {
        text: '야-옹! 야-옹!', sub: '(눈이 반짝이며 발밑을 빙글빙글 돈다)',
        choices: [
          { label: '자, 물고기 3마리 줄게!', fn() { finishNpcQuest('cat', base, '골골골…!'); } },
          { label: '아직 간식이 아까워', fn() { singleLine(base, '냐… (슬쩍 눈을 피한다)'); } },
          { label: '대화 종료', fn() { dlgClose(); } },
        ],
      }));
    }
    return singleLine(base, '냐… 응…?', '(아직 배가 고픈 눈치로 꼬리를 살랑거린다 · 일반 물고기 3마리)');
  }
  dlgOpen(Object.assign({}, base, {
    text: '야-옹~', sub: '(고양이 고등어가 일반 등급 물고기 3마리를 원하는 것 같다)',
    choices: [
      { label: '좋아, 잡아 줄게!', fn() { S.quests.cat = 'active'; AudioSys.sfx('open'); queueSave(); singleLine(base, '냐아~', '(기대되는 눈빛으로 꼬리를 살랑거린다 · 일반 등급 물고기 3마리)'); } },
      { label: '안 돼, 내가 먹을 거야', fn() { singleLine(base, '냐… (삐진 듯 고개를 돌린다)'); } },
      { label: '대화 종료', fn() { dlgClose(); } },
    ],
  }));
}
function talkChild(base) {
  const q = NPC_QUESTS.child; const st = S.quests.child; const have = gradeCountInBag('uncommon');
  if (st === 'done') return singleLine(base, '초롱아, 고마워요! 이제 밤바다가 무섭지 않아요!', '(초롱이의 밤낚시 — 완료)');
  if (st === 'active') {
    if (have >= q.need) {
      return dlgOpen(Object.assign({}, base, {
        text: '와아! 반짝이는 물고기예요?!\n희귀한 물고기를 두 마리나 가져왔어요?',
        choices: [
          { label: '여기, 두 마리 받아!', fn() { finishNpcQuest('child', base, '고마워요! 이 등불이 더 밝아졌어요!'); } },
          { label: '아직은 내 보물이야', fn() { singleLine(base, '흐엥… 알았어요, 다음에 또 올게요!'); } },
          { label: '대화 종료', fn() { dlgClose(); } },
        ],
      }));
    }
    return singleLine(base, '헤헤, 희귀한 물고기 두 마리면 돼요! 기다릴게요!', '(희귀 이상 물고기 2마리)');
  }
  dlgOpen(Object.assign({}, base, {
    text: '안녕하세요! 저는 초롱이예요. 밤바다가 무서워서 랜턴을 들고 다녀요.\n희귀한 물고기를 보면 용기가 생길 것 같아요!',
    choices: [
      { label: '내가 희귀한 물고기 잡아 올게!', fn() { S.quests.child = 'active'; AudioSys.sfx('open'); queueSave(); singleLine(base, '와아, 정말요? 희귀 이상 물고기 두 마리면 돼요!'); } },
      { label: '무서우면 집에 있어', fn() { singleLine(base, '으으… 그래도 바다는 좋아요!'); } },
      { label: '대화 종료', fn() { dlgClose(); } },
    ],
  }));
}
function talkSpirit(base) {
  const q = NPC_QUESTS.spirit; const st = S.quests.spirit; const have = gradeCountInBag('rare');
  const dexN = Object.keys(S.dex).length;
  if (st === 'done') return singleLine(base, '…바다의 등불이 당신을 기억할 거예요.', '(등불 지기 — 완료)');
  if (st === 'active') {
    if (questReady('spirit')) {
      return dlgOpen(Object.assign({}, base, {
        text: '…레어한 기운이 느껴져요. 그 물고기들을 이 등불에게 보여 주시겠어요?',
        choices: [
          { label: '여기, 받으세요', fn() { finishNpcQuest('spirit', base, '…고맙습니다.'); } },
          { label: '아직은 안 돼요', fn() { singleLine(base, '…괜찮아요. 기다릴게요.'); } },
          { label: '대화 종료', fn() { dlgClose(); } },
        ],
      }));
    }
    return singleLine(base, '…아직 등불이 잠겨 있어요. 레어 이상 물고기 ' + q.need + '마리와 도감 ' + q.needDex + '종 이상의 기록이 필요해요.\n(지금 ' + Math.min(have, q.need) + '/' + q.need + '마리 · 도감 ' + dexN + '/' + q.needDex + '종)');
  }
  dlgOpen(Object.assign({}, base, {
    text: '…이곳 조수웅덩이의 등불을 지키는 사람이에요.\n레어 이상 물고기 ' + q.need + '마리와, 도감 ' + q.needDex + '종 이상의 기록이 모이면 등불이 다시 깨어날 거예요.',
    choices: [
      { label: '제가 도와드릴게요', fn() { S.quests.spirit = 'active'; AudioSys.sfx('open'); queueSave(); singleLine(base, '…고맙습니다. 레어 이상 물고기 ' + q.need + '마리와 도감 ' + q.needDex + '종 이상의 기록을 모아 오세요.'); } },
      { label: '무서워요…', fn() { singleLine(base, '…으스스한 곳은 아니에요. 언제든 다시 와요.'); } },
      { label: '대화 종료', fn() { dlgClose(); } },
    ],
  }));
}

/* ============================================================
   채팅 · 말풍선
   ============================================================ */
const EMOTES = ['안녕하세요!', '최고!', '입질이다!!', '대박 🐟', 'ㅋㅋㅋ', '고마워!'];
function openChat() {
  if (!R.started || R.modal || R.dialogue || R.curtain || R.mg) return;
  R.chat.open = true;
  // v1.1: Enter 로 채팅 입력을 열 때 채팅 기록도 함께 깔끔하게 펼쳐 보여 준다
  document.body.classList.add('chat-open');
  if (typeof chatLogSetOpen === 'function') chatLogSetOpen(true);
  const bar = $('#chatbar'); bar.classList.remove('hidden');
  renderChatBar();
  const inp = $('#chat-input'); if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 30); }
}
function closeChat() {
  R.chat.open = false;
  document.body.classList.remove('chat-open');
  // 모바일에서는 입력이 닫히면 기록도 💬 배지로 돌아간다 (데스크톱은 펼쳐 둔 채 유지)
  if (typeof chatLogBadgeMode === 'function' && chatLogBadgeMode() && typeof chatLogSetOpen === 'function') chatLogSetOpen(false);
  const bar = $('#chatbar'); bar.classList.add('hidden');
  const inp = $('#chat-input'); if (inp) inp.blur();
}
function renderChatBar() {
  const bar = $('#chatbar');
  const openedAt = performance.now();
  // 모바일에서 💬 버튼 탭의 합성 click 이 방금 뜬 버튼(같은 자리의 보내기 등)에 떨어져 바로 닫히는 것을 무시
  const fresh = () => performance.now() - openedAt < 280;
  bar.innerHTML = '<div class="chat-row"><input id="chat-input" maxlength="48" placeholder="메시지를 입력하고 Enter…" autocomplete="off">' +
    '<button id="chat-send" class="btn small primary">보내기</button><button id="chat-cancel" class="btn small ghost">닫기</button></div>' +
    '<div class="chat-emotes">' + EMOTES.map((e, i) => '<button class="emote" data-emote="' + i + '">' + e + '</button>').join('') + '</div>';
  $('#chat-send').onclick = () => { if (fresh()) return; sendChat(); };
  $('#chat-cancel').onclick = () => { if (fresh()) return; closeChat(); };
  $$('.emote', bar).forEach((b) => { b.onclick = () => { if (fresh()) return; sendBubble(EMOTES[+b.dataset.emote]); closeChat(); }; });
  const inp = $('#chat-input');
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); sendChat(); } else if (e.key === 'Escape') { e.preventDefault(); closeChat(); } };
}
function sendChat() {
  const inp = $('#chat-input'); if (!inp) return;
  const v = inp.value.trim(); if (!v) { closeChat(); return; }
  sendBubble(v); closeChat();
}
function sendBubble(text) {
  R.bubble = { text: String(text).slice(0, 48), t: 6, max: 6 };
  // v1.1: 내가 보낸 말풍선도 채팅 기록에 남긴다
  if (typeof chatLogPush === 'function') chatLogPush('me', (S && S.nick) || '나', R.bubble.text);
  // v7: 멀티 — 같은 섬 친구들에게 말풍선 채팅 브로드캐스트 (48자 클램프는 어댑터가 한 번 더)
  if (isMultiMode() && isNetJoined()) net.chat(R.bubble.text);
  // 채팅 말풍선을 띄우면 화면 중앙 배너(환영/발견 등)는 바로 내려 말풍선과 겹치지 않게 함
  if (R.banner && R.banner.t > 0) {
    R.banner.t = 0;
    const el = $('#banner');
    if (el) el.className = 'banner ' + (R.banner.kind || '');
  }
  AudioSys.sfx('click');
}

/* ============================================================
   미니게임 UI
   ============================================================ */
function isTouchMode() { return FORCE_TOUCH || R.touch.enabled; }
function renderMinigameUI() {
  const mg = R.mg; if (!mg) return;
  const el = $('#minigame');
  el.classList.remove('hidden', 'style-timing', 'style-rhythm', 'style-reel', 'style-pirate');
  el.classList.add('style-' + mg.style);
  const g = mg.grade ? GRADES[mg.grade] : null;
  let title = '입질!';
  if (mg.style === 'timing') title = '타이밍 바';
  else if (mg.style === 'rhythm') title = 'A/D 리듬';
  else if (mg.style === 'reel') title = '강철 릴';
  else if (mg.style === 'pirate') title = '황금 해적 타이밍';
  let hint = '';
  if (mg.style === 'timing' || mg.style === 'pirate') hint = isTouchMode() ? '초록 칸에 닿았을 때 <b>탭!</b>' : '초록 칸에 닿았을 때 <b>Space · 클릭</b>';
  else if (mg.style === 'rhythm') hint = isTouchMode() ? '노트가 선에 닿을 때 <b>◀ A</b> / <b>D ▶</b>' : '노트가 선에 닿을 때 <b>A</b> / <b>D</b>';
  else if (mg.style === 'reel') hint = isTouchMode() ? '<b>당기기(꾹)</b>로 텐션을 초록 칸에 유지!' : '<b>좌클릭(꾹) 당기기</b> · <b>우클릭 풀기</b> — 텐션을 초록 칸에!';
  const btnHTML = isTouchMode() ? (
    mg.style === 'rhythm'
      ? '<div class="mg-btns rhythm"><button class="mg-btn left" id="mg-A">◀ A</button><button class="mg-btn right" id="mg-D">D ▶</button></div>'
      : mg.style === 'reel'
        ? '<div class="mg-btns reel"><button class="mg-btn left" id="mg-release">풀기</button><button class="mg-btn right" id="mg-pull">당기기(꾹)</button></div>'
        : '<div class="mg-btns"><button class="mg-btn tap" id="mg-tap">탭!</button></div>'
  ) : '';
  el.innerHTML =
    '<div class="mg-card">' +
    '<div class="mg-head"><span class="mg-title">' + title + '</span>' + (g ? '<span class="mg-grade g-' + mg.grade + '">' + g.name + ' · ' + g.diff + '</span>' : '') +
    '<span class="mg-hearts" id="mg-hearts"></span></div>' +
    '<canvas id="mgcv" width="480" height="104"></canvas>' +
    '<div class="mg-hint">' + hint + '</div>' + btnHTML +
    '</div>';
  // bind buttons
  const tap = $('#mg-tap'); if (tap) { tap.onpointerdown = (e) => { e.preventDefault(); tap.classList.add('down'); mgPress(); }; tap.onpointerup = () => tap.classList.remove('down'); tap.onpointercancel = () => tap.classList.remove('down'); }
  const a = $('#mg-A'); if (a) a.onpointerdown = (e) => { e.preventDefault(); a.classList.add('down'); mgRhythmPress('L'); };
  const d = $('#mg-D'); if (d) d.onpointerdown = (e) => { e.preventDefault(); d.classList.add('down'); mgRhythmPress('R'); };
  const pull = $('#mg-pull'); if (pull) { pull.onpointerdown = (e) => { e.preventDefault(); pull.classList.add('down'); mgReelSet(true); }; pull.onpointerup = () => { pull.classList.remove('down'); mgReelSet(false); }; pull.onpointerleave = () => { pull.classList.remove('down'); mgReelSet(false); }; }
  const rel = $('#mg-release'); if (rel) rel.onpointerdown = (e) => { e.preventDefault(); mgReelSet(false); };
  renderMinigameFrame();
}
function hideMinigameUI() { const el = $('#minigame'); if (el) { el.classList.add('hidden'); el.innerHTML = ''; } }

function renderMinigameFrame() {
  const mg = R.mg; if (!mg) return;
  const cv = $('#mgcv'); if (!cv) return;
  const g = c2d(cv); const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const hEl = $('#mg-hearts'); if (hEl) hEl.innerHTML = Array.from({ length: mg.maxHearts }, (_, i) => '<span class="' + (i < mg.hearts ? 'on' : 'off') + '">♥</span>').join('');
  if (mg.style === 'timing' || mg.style === 'pirate') {
    const x0 = 24, x1 = W - 24, y0 = 40, h = 26;
    g.fillStyle = '#22303e'; g.fillRect(x0 - 3, y0 - 3, x1 - x0 + 6, h + 6);
    g.fillStyle = '#f4ead2'; g.fillRect(x0, y0, x1 - x0, h);
    // 성공 칸
    const zx = x0 + (mg.zoneC - mg.zoneW / 2) * (x1 - x0), zw = mg.zoneW * (x1 - x0);
    const grad = g.createLinearGradient(zx, 0, zx + zw, 0);
    grad.addColorStop(0, '#57c977'); grad.addColorStop(0.5, '#9bf07a'); grad.addColorStop(1, '#57c977');
    g.fillStyle = grad; g.fillRect(zx, y0, zw, h);
    g.strokeStyle = '#2f6e44'; g.lineWidth = 2; g.strokeRect(zx + 1, y0 + 1, zw - 2, h - 2);
    if (mg.style === 'pirate') { g.fillStyle = 'rgba(255,215,80,0.35)'; g.fillRect(zx, y0, zw, h * 0.5); }
    // 마커
    const mx = x0 + mg.pos * (x1 - x0);
    g.fillStyle = '#2a1c16'; g.fillRect(mx - 5, y0 - 12, 10, h + 24);
    g.fillStyle = '#ffd24a'; g.fillRect(mx - 3, y0 - 10, 6, h + 20);
    g.fillStyle = '#fff'; g.fillRect(mx - 1.5, y0 - 8, 3, h + 16);
    // 히트 표시
    for (let i = 0; i < mg.need; i++) {
      g.fillStyle = i < mg.hits ? '#ffd24a' : '#5c6b7a';
      g.beginPath(); g.arc(W / 2 - (mg.need - 1) * 9 + i * 18, y0 + h + 16, 5, 0, TAU); g.fill();
    }
    g.fillStyle = '#22303e'; g.font = 'bold 12px NeoDunggeunmo, monospace'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(mg.hits + ' / ' + mg.need, 8, 14);
  } else if (mg.style === 'rhythm') {
    const hitX = 84, noteSpeed = 250;
    // 레인
    g.fillStyle = '#e9f2f6'; g.fillRect(0, 10, W, 40); g.fillRect(0, 54, W, 40);
    g.fillStyle = '#cfe4ee'; g.fillRect(0, 50, W, 4);
    // 판정선
    g.fillStyle = '#2a1c16'; g.fillRect(hitX - 3, 6, 6, 92);
    g.fillStyle = '#ffd24a'; g.fillRect(hitX - 1, 8, 2, 88);
    g.font = 'bold 12px NeoDunggeunmo, monospace'; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillStyle = '#3a6ea8'; g.fillText('◀ A', 34, 30); g.fillStyle = '#c26a2a'; g.fillText('D ▶', 34, 74);
    for (const n of mg.notes) {
      if (n.hit || n.missed) continue;
      const nx = hitX + (n.t - mg.t) * noteSpeed;
      if (nx > W + 20 || nx < -20) continue;
      const yC = n.side === 'L' ? 30 : 74;
      g.fillStyle = '#2a1c16'; g.beginPath(); g.ellipse(nx, yC, 15, 15, 0, 0, TAU); g.fill();
      g.fillStyle = n.side === 'L' ? '#4d9be6' : '#f0954d'; g.beginPath(); g.ellipse(nx, yC, 11.5, 11.5, 0, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 12px NeoDunggeunmo, monospace'; g.fillText(n.side === 'L' ? 'A' : 'D', nx, yC + 0.5);
    }
    g.fillStyle = '#22303e'; g.font = 'bold 12px NeoDunggeunmo, monospace'; g.textAlign = 'left';
    g.fillText(mg.hits + ' / ' + mg.need, 8, 14);
  } else if (mg.style === 'reel') {
    const x0 = 24, x1 = W - 24, y0 = 22, h = 24;
    g.fillStyle = '#22303e'; g.fillRect(x0 - 3, y0 - 3, x1 - x0 + 6, h + 6);
    // 텐션 게이지 (초록→노랑→빨강)
    const grad = g.createLinearGradient(x0, 0, x1, 0);
    grad.addColorStop(0, '#7fd6e6'); grad.addColorStop(0.55, '#9bf07a'); grad.addColorStop(0.82, '#ffd24a'); grad.addColorStop(1, '#ff5a4a');
    g.fillStyle = grad; g.fillRect(x0, y0, x1 - x0, h);
    const zx = x0 + (mg.zoneC - mg.zoneW / 2) * (x1 - x0), zw = mg.zoneW * (x1 - x0);
    g.strokeStyle = '#1f5a36'; g.lineWidth = 3; g.strokeRect(zx, y0, zw, h);
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(zx, y0, zw, h);
    const tx = x0 + mg.tension * (x1 - x0);
    g.fillStyle = '#2a1c16'; g.fillRect(tx - 4, y0 - 8, 8, h + 16);
    g.fillStyle = '#fff'; g.fillRect(tx - 2, y0 - 6, 4, h + 12);
    // 진행도
    const py = 66, ph = 14;
    g.fillStyle = '#22303e'; g.fillRect(x0 - 3, py - 3, x1 - x0 + 6, ph + 6);
    g.fillStyle = '#f4ead2'; g.fillRect(x0, py, x1 - x0, ph);
    g.fillStyle = '#ffb347'; g.fillRect(x0, py, (x1 - x0) * mg.progress, ph);
    g.fillStyle = '#22303e'; g.font = 'bold 11px NeoDunggeunmo, monospace'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('끌어올리기 ' + Math.round(mg.progress * 100) + '%', 8, 12);
    g.textAlign = 'right'; g.fillText((mg.pull || R.mouse.left || R.keys[SET.keys.interact] || R.keys[SET.keys.cast] || R.touch.pull) ? '당기는 중!' : '풀어둠', W - 8, 12);
  }
}

/* ============================================================
   토스트 · 배너 (프레임 루프에서 배너 갱신)
   ============================================================ */
function updateBanner(dt) {
  const b = R.banner; const el = $('#banner'); if (!el) return;
  if (b.t > 0) {
    b.t -= dt;
    el.className = 'banner show ' + (b.kind || '');
    el.innerHTML = '<div class="banner-main">' + b.text + '</div>' + (b.sub ? '<div class="banner-sub">' + b.sub + '</div>' : '');
    if (b.t <= 0) el.className = 'banner ' + (b.kind || '');
  } else if (!el.classList.contains('hidden')) {
    el.className = 'banner ' + (b.kind || '');
  }
}
