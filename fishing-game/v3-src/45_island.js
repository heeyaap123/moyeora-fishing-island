/* ============================================================
   45_island — v6 섬 여행 · 섬별 월드 적용(맵·NPC·조명·음악) · 비밀 장소
   ============================================================ */

function islandTheme() {
  try { return (WORLD && WORLD.theme) || 'calm'; } catch (e) { return 'calm'; }
}
function isIslandUnlocked(i) { return !!(S && S.unlockedIslands && S.unlockedIslands[i]); }
function isSecretFound(i) {
  if (!S) return false;
  if (i === 0) return !!S.counters.secretFound;
  return !!(S.secretFlags && S.secretFlags[i]);
}
/* 히든 NPC 노출 여부 (그 섬의 비밀 장소를 발견해야 모습을 드러냄) */
function hiddenVisible(n) { return !n.hidden || !S || isSecretFound(S.island || 0); }

/* 섬 월드 적용: 맵·마스크·NPC·물빛·조명·배경음악까지 한번에 교체 */
function applyIsland(i, opts) {
  opts = opts || {};
  i = clamp(parseInt(i, 10) || 0, 0, 3);
  if (!S.unlockedIslands) S.unlockedIslands = [true, false, false, false];
  if (!Array.isArray(S.secretFlags)) S.secretFlags = [false, false, false, false];
  S.island = i;
  WORLD = ISLAND_WORLDS[i];
  SPR.map = SPR.maps[i];
  SPR.lampFg = WORLD.lamp ? SPR.lampFgAll : null;
  SPR.lamp = WORLD.lamp ? META.lamp : null;
  setActiveMask(i);
  seedWaterSpots(i);
  SHADOWS = WORLD.shadows || SHADOWS_0;
  // 진행 중이던 낚시/팔딱 개체 정리
  if (R.mg) endMinigame(false, true);
  R.fish.state = 'idle'; R.fish.catch = null;
  if (R.held >= 0) R.held = -1;
  R.flopping = []; R.ripples = []; R.particles = [];
  R.dialogue = null;
  // NPC 재배치
  R.npcs = [];
  NpcList();
  // v1.1: 해변 쓰레기 — 첫 입장이면 모래사장에 2개 스폰 (NPC 목록 확정 뒤 검증하도록 여기서 호출)
  if (R.started) beachOnEnter(i);
  // 플레이어 위치
  const p = R.player;
  const sp = (opts.keepPos && S.pos) ? S.pos : WORLD.spawn;
  p.x = sp.x; p.y = sp.y; p.dir = sp.dir || 'down'; p.moving = false; p.walkPhase = 0;
  R.cam.x = clamp(p.x - R.vw / 2, 0, Math.max(0, WORLD.w - R.vw));
  R.cam.y = clamp(p.y - R.vh / 2, 0, Math.max(0, WORLD.h - R.vh));
  if (R.vw >= WORLD.w) R.cam.x = (WORLD.w - R.vw) / 2;
  if (R.vh >= WORLD.h) R.cam.y = (WORLD.h - R.vh) / 2;
  S.pos = { x: p.x, y: p.y, dir: p.dir };
  if (AudioSys && AudioSys.setTrack) AudioSys.setTrack(WORLD.theme || 'calm');
  if (R.started) { updateHUD(); updateHotbar(); }
  return WORLD;
}

/* 표 구매 (코인 차감 → 영구 잠금 해제) */
function buyIslandTicket(i) {
  const isl = ISLANDS[i]; if (!isl) return false;
  if (i === 0 || isIslandUnlocked(i)) return true;
  if (S.coins < isl.ticket) { AudioSys.sfx('deny'); toast('코인이 부족해요 (' + fmtN(S.coins) + 'G / ' + fmtN(isl.ticket) + 'G)', 'bad'); return false; }
  S.coins -= isl.ticket;
  S.unlockedIslands[i] = true;
  AudioSys.sfx('buy');
  toast(isl.name + ' 배 표 구매! 이제 언제든 오갈 수 있어요', 'good');
  checkAchievements(); updateHUD(); queueSave();
  return true;
}

/* 다른 섬으로 이동 (표가 있어야 출항) */
function travelToIsland(i) {
  if (!S || !R.started) return false;
  i = clamp(parseInt(i, 10) || 0, 0, 3);
  if (i === (S.island || 0)) { toast('이미 ' + ISLANDS[i].name + '에 있어요', 'info'); return false; }
  if (!isIslandUnlocked(i)) { AudioSys.sfx('deny'); toast('아직 배 표가 없어요 — 갈치 선장에게서 표를 사세요', 'info'); return false; }
  if (R.transitioning) return false;
  // v7: 멀티 — 거래 중에는 섬을 옮길 수 없어요 (서버 규칙과 동일)
  if (isMultiMode() && TRADE.open) { AudioSys.sfx('deny'); toast('거래 중에는 섬을 옮길 수 없어요', 'info'); return false; }
  if (R.modal) { R.modal = null; $('#modal-root').innerHTML = ''; }
  if (R.dialogue) dlgClose();
  R.transitioning = true;
  applyIsland(i);
  R.fade = 1;
  banner(ISLANDS[i].name, ISLANDS[i].desc, 4.0, 'good');
  toast(ISLANDS[i].name + '에 도착했어요!', 'good');
  AudioSys.sfx('secret');
  spawnStars(R.player.x, R.player.y - 30, 16);
  // v7: 멀티 — 방(room) 전환 + 새 섬 스폰 위치를 친구들에게 알림
  if (isMultiMode() && isNetJoined()) {
    net.travelTo(i);
    R.netMoveSig = '';
    netMoveSync();
  }
  setTimeout(() => { R.transitioning = false; }, 250);
  queueSave();
  return true;
}
