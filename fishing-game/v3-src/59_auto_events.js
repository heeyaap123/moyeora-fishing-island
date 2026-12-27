/* ============================================================
   59_auto_events — v1.2.0 랜덤 3분 자동 낚시 대회 + 날씨 이벤트 (비 개구리떼 · 안개 · 폭풍)
   ============================================================ */
(function () {
  const AUTO_TOUR = {
    active: false,
    nextIn: 240 + Math.random() * 120, // 첫 자동 대회: 4~6분 뒤
    left: 0,
    catches: 0,
    bestCm: 0,
    bestName: '',
    bestSp: -1,
    rankDone: 0,
  };
  const FROGS = [];
  let frogSpawnT = 3;
  let rainBoostLeft = 0;

  window.getRainBoost = () => rainBoostLeft > 0;
  window.getStormBonus = () => S && S.weather === 'storm';
  window.getAutoTour = () => AUTO_TOUR;

  function ensureAutoBadge() {
    let el = document.getElementById('auto-tour-badge');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'auto-tour-badge';
    el.style.cssText = 'position:fixed;top:56px;left:50%;transform:translateX(-50%);z-index:18;padding:4px 10px;border-radius:999px;background:rgba(10,32,52,.78);color:#ffe89b;font-size:12px;border:1px solid rgba(255,224,130,.55);pointer-events:none;display:none;white-space:nowrap;';
    document.body.appendChild(el);
    return el;
  }

  function finishAutoTour() {
    AUTO_TOUR.active = false;
    AUTO_TOUR.nextIn = 300 + Math.random() * 180; // 다음 대회: 5~8분 뒤
    if (AUTO_TOUR.catches <= 0) {
      if (typeof toast === 'function') toast('⏱ 3분 자동 낚시 대회가 끝났어요! 다음 대회에 참가해 보세요', 'info');
    } else {
      const score = AUTO_TOUR.bestCm + AUTO_TOUR.catches * 6;
      const rank = score >= 95 ? 1 : score >= 55 ? 2 : 3;
      const reward = rank === 1 ? 380 : rank === 2 ? 220 : 120;
      S.coins += reward;
      S.counters.earned = (S.counters.earned || 0) + reward;
      if (typeof AudioSys !== 'undefined') AudioSys.sfx('coin');
      if (typeof toast === 'function') {
        toast('🏆 자동 낚시 대회 ' + rank + '등! (' + AUTO_TOUR.catches + '마리 · 최고 ' + AUTO_TOUR.bestCm + 'cm) 보상 +' + reward + 'G', 'good');
      }
      if (typeof queueSave === 'function') queueSave();
      if (typeof updateHUD === 'function') updateHUD();
    }
    AUTO_TOUR.catches = 0; AUTO_TOUR.bestCm = 0; AUTO_TOUR.bestName = ''; AUTO_TOUR.bestSp = -1;
    const b = document.getElementById('auto-tour-badge');
    if (b) b.style.display = 'none';
  }

  window.onAutoTourCatch = function (fish, cm) {
    if (!AUTO_TOUR.active || !fish) return;
    AUTO_TOUR.catches++;
    if (cm > AUTO_TOUR.bestCm) {
      AUTO_TOUR.bestCm = cm;
      AUTO_TOUR.bestName = fish.n || '';
    }
  };

  window.tickAutoEvents = function (dt) {
    if (typeof S === 'undefined' || !S || typeof R === 'undefined' || !R || R.screen !== 'game') return;
    // 1) 솔로 자동 3분 낚시 대회 (멀티 서버 대회 중이면 서버 대회 우선)
    const multiRunning = (typeof net !== 'undefined' && net && net.tournament && net.tournament.status === 'running');
    const badge = ensureAutoBadge();
    if (!multiRunning && S.slot !== 'multi') {
      if (!AUTO_TOUR.active) {
        AUTO_TOUR.nextIn -= dt;
        if (AUTO_TOUR.nextIn <= 0) {
          AUTO_TOUR.active = true;
          AUTO_TOUR.left = 180; // 3분 고정
          AUTO_TOUR.catches = 0; AUTO_TOUR.bestCm = 0; AUTO_TOUR.bestName = '';
          if (typeof toast === 'function') toast('🏆 랜덤 3분 자동 낚시 대회 시작! 지금부터 잡은 물고기로 순위를 매겨요', 'good');
          if (typeof AudioSys !== 'undefined') AudioSys.sfx('unlock');
        }
        badge.style.display = 'none';
      } else {
        AUTO_TOUR.left -= dt;
        const mm = Math.floor(Math.max(0, AUTO_TOUR.left) / 60);
        const ss = String(Math.floor(Math.max(0, AUTO_TOUR.left) % 60)).padStart(2, '0');
        badge.textContent = '🏆 자동 대회 ' + mm + ':' + ss + ' · ' + AUTO_TOUR.catches + '마리 · 최고 ' + AUTO_TOUR.bestCm + 'cm';
        badge.style.display = 'block';
        if (AUTO_TOUR.left <= 0) finishAutoTour();
      }
    } else {
      badge.style.display = 'none';
    }

    // 2) 날씨 연동 이벤트 — 비: 개구리떼 등장(클릭 퇴치 보너스)
    if (rainBoostLeft > 0) rainBoostLeft = Math.max(0, rainBoostLeft - dt);
    if (S.weather === 'rain') {
      frogSpawnT -= dt;
      if (frogSpawnT <= 0 && FROGS.length < 4 && typeof walkAt === 'function') {
        frogSpawnT = 6 + Math.random() * 5;
        for (let tries = 0; tries < 20; tries++) {
          const fx = (R.player ? R.player.x : 500) + (Math.random() - 0.5) * 260;
          const fy = (R.player ? R.player.y : 360) + (Math.random() - 0.5) * 160;
          if (fx > 40 && fy > 60 && fx < 1300 && fy < 700 && walkAt(fx, fy)) {
            FROGS.push({ x: fx, y: fy, ph: Math.random() * 6.28, life: 22 });
            break;
          }
        }
      }
    } else if (FROGS.length) {
      FROGS.length = 0;
    }
    for (let i = FROGS.length - 1; i >= 0; i--) {
      FROGS[i].life -= dt;
      FROGS[i].ph += dt * 5;
      if (FROGS[i].life <= 0) FROGS.splice(i, 1);
    }
  };

  window.drawAutoWeatherEvents = function (g, R) {
    if (typeof S === 'undefined' || !S) return;
    // 비: 개구리떼 그리기 (도트 개구리)
    if (FROGS.length) {
      for (const f of FROGS) {
        const hop = Math.max(0, Math.sin(f.ph)) * 5;
        g.save();
        g.fillStyle = 'rgba(0,0,0,0.28)';
        g.beginPath(); g.ellipse(f.x, f.y + 3, 7, 3, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#48a842';
        g.beginPath(); g.ellipse(f.x, f.y - hop, 7, 5, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#7de062';
        g.fillRect(f.x - 4, f.y - hop - 4, 3, 3);
        g.fillRect(f.x + 1, f.y - hop - 4, 3, 3);
        g.fillStyle = '#142014';
        g.fillRect(f.x - 3, f.y - hop - 3, 1.5, 1.5);
        g.fillRect(f.x + 2, f.y - hop - 3, 1.5, 1.5);
        g.restore();
      }
    }
    // 안개: 찌 주변 흐림 구름(소리·물결 알림 중심 플레이)
    if (S.weather === 'fog' && R.fish && R.fish.bob) {
      const b = R.fish.bob;
      g.save();
      const grad = g.createRadialGradient(b.x, b.y, 4, b.x, b.y, 38);
      grad.addColorStop(0, 'rgba(215,228,236,0.78)');
      grad.addColorStop(0.55, 'rgba(205,220,232,0.52)');
      grad.addColorStop(1, 'rgba(205,220,232,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(b.x, b.y, 38, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  };

  window.tryTapFrogAtWorld = function (wx, wy) {
    for (let i = FROGS.length - 1; i >= 0; i--) {
      const f = FROGS[i];
      if (Math.hypot(f.x - wx, f.y - wy) <= 22) {
        FROGS.splice(i, 1);
        const bonus = 15 + Math.floor(Math.random() * 16);
        S.coins += bonus;
        S.counters.earned = (S.counters.earned || 0) + bonus;
        rainBoostLeft = 20;
        if (typeof AudioSys !== 'undefined') AudioSys.sfx('coin');
        if (typeof toast === 'function') toast('🐸 빗속 개구리 퇴치! +' + bonus + 'G (20초간 입질 속도↑)', 'good');
        if (typeof queueSave === 'function') queueSave();
        if (typeof updateHUD === 'function') updateHUD();
        return true;
      }
    }
    return false;
  };
})();
