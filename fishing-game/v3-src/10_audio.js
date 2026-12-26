/* ============================================================
   10_audio — Web Audio 절차적 BGM(섬 테마 · 전설 테마) & SFX
   ============================================================ */
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const AudioSys = {
  ctx: null, master: null, bgmBus: null, sfxBus: null, calmBus: null, heroicBus: null, noiseBuf: null,
  track: 'calm', timer: null, nextTime: 0, step: 0, bar: 0, vol: { bgm: 60, sfx: 78 }, ready: false,
  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const c = new AC(); this.ctx = c;
      this.master = c.createGain(); this.master.gain.value = 1; this.master.connect(c.destination);
      this.bgmBus = c.createGain(); this.bgmBus.gain.value = 0.9; this.bgmBus.connect(this.master);
      this.sfxBus = c.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.master);
      this.calmBus = c.createGain(); this.calmBus.gain.value = 0; this.calmBus.connect(this.bgmBus);
      this.heroicBus = c.createGain(); this.heroicBus.gain.value = 0; this.heroicBus.connect(this.bgmBus);
      const len = Math.floor(c.sampleRate * 1.0); const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.applyVolumes(); this.ready = true;
      this.setTrack('calm', true);
      this.timer = setInterval(() => this.schedule(), 25);
    } catch (e) { this.ctx = null; }
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') { this.ctx.resume().catch(() => { }); } },
  applyVolumes() {
    if (!this.ctx) return; const c = this.ctx; const t = c.currentTime;
    this.bgmBus.gain.setTargetAtTime(Math.pow(this.vol.bgm / 100, 1.35) * 0.95, t, 0.04);
    this.sfxBus.gain.setTargetAtTime(Math.pow(this.vol.sfx / 100, 1.25) * 0.95, t, 0.03);
  },
  setVolumes(bgm, sfx) { this.vol.bgm = bgm; this.vol.sfx = sfx; this.applyVolumes(); },
  isCalmTrack(name) { return name === 'calm' || name === 'calm1' || name === 'calm2' || name === 'calm3'; },
  setTrack(name, instant) {
    if (name === this.track && !instant) return;
    this.track = name;
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const calmG = this.isCalmTrack(name) ? 0.62 : 0.0;
    const heroG = (name === 'heroic' || name === 'mythic') ? 0.88 : 0.0;
    this.calmBus.gain.cancelScheduledValues(t);
    this.heroicBus.gain.cancelScheduledValues(t);
    this.calmBus.gain.setTargetAtTime(calmG, t, instant ? 0.02 : 0.16);
    this.heroicBus.gain.setTargetAtTime(heroG, t, instant ? 0.02 : 0.07);
    this.nextTime = t + 0.08; this.step = 0; this.bar = 0;
  },
  osc(bus, freq, t, dur, type, gain, opts) {
    const c = this.ctx; if (!c) return; opts = opts || {};
    const o = c.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t + (opts.glide || dur));
    if (opts.detune) o.detune.setValueAtTime(opts.detune, t);
    const g = c.createGain();
    const a = opts.attack == null ? 0.008 : opts.attack;
    const peak = gain == null ? 0.2 : gain;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    if (opts.hold) g.gain.setValueAtTime(peak * (opts.sustain == null ? 0.8 : opts.sustain), t + opts.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.02, dur));
    let last = g;
    if (opts.filter) {
      const f = c.createBiquadFilter(); f.type = opts.filter; f.frequency.setValueAtTime(opts.filterFreq || 900, t); f.Q.value = opts.q || 0.8;
      if (opts.filterTo) f.frequency.exponentialRampToValueAtTime(opts.filterTo, t + dur);
      g.connect(f); last = f;
    }
    o.connect(g); last.connect(bus);
    o.start(t); o.stop(t + dur + 0.08);
  },
  noise(bus, t, dur, gain, f0, f1, type, q) {
    const c = this.ctx; if (!c || !this.noiseBuf) return;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.setValueAtTime(f0 || 1200, t); f.Q.value = q || 0.9;
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = c.createGain(); const peak = gain == null ? 0.2 : gain;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.06);
  },
  schedule() {
    const c = this.ctx; if (!c || c.state !== 'running') { if (c) this.nextTime = Math.max(this.nextTime, c.currentTime); return; }
    let guard = 0;
    while (this.nextTime < c.currentTime + 0.14 && guard++ < 12) {
      if (this.track === 'mythic') this.playMythic(this.step, this.nextTime);
      else if (this.track === 'heroic') this.playHeroic(this.step, this.nextTime);
      else if (this.track === 'calm') this.playCalm(this.step, this.nextTime);
      else if (this.track === 'calm1') this.playCalm1(this.step, this.nextTime);
      else if (this.track === 'calm2') this.playCalm2(this.step, this.nextTime);
      else if (this.track === 'calm3') this.playCalm3(this.step, this.nextTime);
      else if (this.track === 'title') this.playTitle(this.step, this.nextTime);
      const sd = this.track === 'mythic' ? (60 / 156) / 4 : this.track === 'heroic' ? (60 / 140) / 4 : (60 / 86) / 2;
      this.nextTime += sd; this.step++;
      const per = (this.track === 'heroic' || this.track === 'mythic') ? 16 : 8;
      if (this.step >= per) { this.step = 0; this.bar++; }
    }
  },
  /* 섬의 잔잔한 테마 (마림바풍 아르페지오) */
  playCalm(step, t) {
    const bus = this.calmBus; const ch = this.bar % 4;
    const CH = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]];
    const BASS = [36, 45, 41, 43];
    const ARP = [0, 1, 2, 3, 2, 1, 2, 1];
    const chord = CH[ch];
    this.osc(bus, midi(chord[ARP[step]]), t, 0.42, 'triangle', 0.075, { attack: 0.004 });
    this.osc(bus, midi(chord[ARP[step]]) * 2, t, 0.2, 'sine', 0.02, { attack: 0.003 });
    if (step % 2 === 0) this.osc(bus, midi(chord[(step / 2) % 2]), t, 0.3, 'triangle', 0.045, { attack: 0.003 });
    if (step === 0 || step === 4) this.osc(bus, midi(BASS[ch]), t, 0.62, 'sine', 0.17, { attack: 0.02 });
    if (step % 2 === 1) this.noise(bus, t, 0.045, 0.022, 6200, 0, 'highpass');
    if (step === 2 || step === 6) {
      const MEL = [[76, 79], [72, 76], [69, 72], [74, 79]][ch];
      this.osc(bus, midi(MEL[step === 2 ? 0 : 1] + 12), t, 0.5, 'sine', 0.03, { attack: 0.01 });
    }
  },
  /* 2섬 · 열대 바다 섬 — 경쾌한 우쿨렐레풍 */
  playCalm1(step, t) {
    const bus = this.calmBus; const ch = this.bar % 4;
    const CH = [[65, 69, 72, 77], [62, 65, 69, 74], [58, 62, 65, 70], [60, 64, 67, 72]];
    const BASS = [41, 38, 34, 36];
    const ARP = [0, 2, 1, 2, 3, 2, 1, 2];
    const chord = CH[ch];
    this.osc(bus, midi(chord[ARP[step]]), t, 0.3, 'triangle', 0.085, { attack: 0.003 });
    this.osc(bus, midi(chord[ARP[step]] + 12), t + 0.01, 0.18, 'triangle', 0.03, { attack: 0.003 });
    if (step === 0 || step === 4) this.osc(bus, midi(BASS[ch]), t, 0.55, 'sine', 0.16, { attack: 0.015 });
    if (step === 1 || step === 3 || step === 5 || step === 7) this.noise(bus, t, 0.03, 0.02, 7000, 0, 'highpass');
    if (step === 2 || step === 6) this.osc(bus, midi(chord[3] + 12), t, 0.4, 'sine', 0.035, { attack: 0.008 });
  },
  /* 3섬 · 안개 낀 바위섬 — 잔잔하고 쓸쓸한 단조 */
  playCalm2(step, t) {
    const bus = this.calmBus; const ch = this.bar % 4;
    const CH = [[57, 60, 64, 69], [55, 58, 62, 67], [53, 57, 60, 65], [55, 59, 62, 67]];
    const BASS = [33, 31, 29, 31];
    const ARP = [0, 1, 2, 1, 2, 3, 2, 1];
    const chord = CH[ch];
    this.osc(bus, midi(chord[ARP[step]]), t, 0.5, 'triangle', 0.065, { attack: 0.006 });
    if (step === 0 || step === 4) this.osc(bus, midi(BASS[ch]), t, 0.85, 'sine', 0.16, { attack: 0.04 });
    if (step === 0) {
      this.osc(bus, midi(chord[0] + 12), t, 1.4, 'sine', 0.03, { attack: 0.2 });
      this.osc(bus, midi(chord[2] + 12), t + 0.1, 1.3, 'sine', 0.022, { attack: 0.2 });
      this.noise(bus, t, 1.1, 0.018, 500, 320, 'bandpass', 0.6);
    }
    if (step === 5) this.osc(bus, midi(chord[3] + 12), t, 0.5, 'sine', 0.028, { attack: 0.05 });
  },
  /* 4섬 · 신비로운 호수 섬 — 반짝이는 오르골/하프 */
  playCalm3(step, t) {
    const bus = this.calmBus; const ch = this.bar % 4;
    const CH = [[64, 67, 71, 76], [62, 66, 69, 74], [59, 62, 66, 71], [61, 64, 68, 73]];
    const BASS = [40, 38, 35, 37];
    const ARP = [0, 1, 2, 3, 4, 3, 2, 1];
    const chord = CH[ch];
    const n = step === 4 ? chord[3] + 12 : chord[ARP[step] % 4];
    this.osc(bus, midi(n), t, 0.6, 'sine', 0.085, { attack: 0.004 });
    this.osc(bus, midi(n) * 2, t, 0.25, 'sine', 0.025, { attack: 0.002 });
    if (step === 0 || step === 4) this.osc(bus, midi(BASS[ch]), t, 0.9, 'sine', 0.15, { attack: 0.05 });
    if (step === 2 || step === 6) this.osc(bus, midi(chord[1] + 24), t, 0.42, 'sine', 0.022, { attack: 0.01 });
    if (step === 7) this.noise(bus, t, 0.06, 0.015, 5200, 0, 'highpass');
  },
  /* 타이틀 — 한결같이 잔잔한 변주 */
  playTitle(step, t) {
    const bus = this.calmBus; const ch = this.bar % 4;
    const CH = [[62, 66, 69, 74], [59, 62, 66, 71], [55, 59, 62, 67], [57, 61, 64, 69]];
    const BASS = [38, 47, 43, 45];
    const ARP = [0, 1, 2, 1, 3, 2, 1, 0];
    const chord = CH[ch];
    this.osc(bus, midi(chord[ARP[step]]), t, 0.5, 'triangle', 0.07, { attack: 0.006 });
    this.osc(bus, midi(chord[ARP[step]] + 12), t + 0.02, 0.25, 'sine', 0.022, { attack: 0.004 });
    if (step === 0 || step === 4) this.osc(bus, midi(BASS[ch]), t, 0.8, 'sine', 0.16, { attack: 0.03 });
    if (step === 3 || step === 7) this.osc(bus, midi(chord[3] + 12), t, 0.6, 'sine', 0.03, { attack: 0.02 });
  },
  /* 전설 입질 — 웅장한 테마 전환 */
  playHeroic(step, t) {
    const bus = this.heroicBus; const bar = this.bar % 4; const ch = this.bar % 4;
    const CH = [[57, 60, 64, 69], [53, 57, 60, 65], [60, 64, 67, 72], [55, 59, 62, 67]];
    const BASS = [33, 29, 36, 31];
    const chord = CH[ch];
    const barDur = (60 / 140) * 4;
    if (step === 0) {
      for (const n of chord) {
        this.osc(bus, midi(n), t, barDur * 0.98, 'sawtooth', 0.045, { attack: 0.06, hold: 0.2, sustain: 0.75, filter: 'lowpass', filterFreq: 1000, filterTo: 1700, detune: -7 });
        this.osc(bus, midi(n) * 1.004, t, barDur * 0.98, 'sawtooth', 0.04, { attack: 0.07, hold: 0.2, sustain: 0.75, filter: 'lowpass', filterFreq: 1100, filterTo: 1800, detune: 8 });
      }
      this.osc(bus, midi(BASS[ch]), t, barDur * 0.95, 'triangle', 0.2, { attack: 0.01 });
    }
    if (step === 0 || step === 10) {
      this.osc(bus, 96, t, 0.36, 'sine', 0.42, { to: 42, glide: 0.3, attack: 0.004 });
      this.noise(bus, t, 0.1, 0.07, 180, 0, 'lowpass');
    }
    const ARP16 = [0, 1, 2, 3, 2, 3, 1, 2, 0, 1, 2, 3, 2, 1, 3, 2];
    this.osc(bus, midi(chord[ARP16[step]] + 12), t, 0.14, 'triangle', 0.05, { attack: 0.003 });
    const MEL = [
      [76, 0, 81, 0, 79, 0, 76, 0, 72, 0, 76, 0, 74, 0, 72, 0],
      [72, 0, 77, 0, 76, 0, 72, 0, 69, 0, 72, 0, 74, 0, 0, 0],
      [79, 0, 84, 0, 83, 0, 79, 0, 76, 0, 79, 0, 76, 0, 74, 0],
      [74, 0, 79, 0, 78, 0, 74, 0, 71, 0, 74, 0, 76, 0, 79, 0],
    ];
    const mn = MEL[bar][step];
    if (mn) {
      this.osc(bus, midi(mn), t, 0.34, 'sawtooth', 0.055, { attack: 0.01, filter: 'lowpass', filterFreq: 2400 });
      this.osc(bus, midi(mn + 12), t, 0.3, 'triangle', 0.028, { attack: 0.01 });
    }
    if (step % 4 === 2) this.noise(bus, t, 0.05, 0.035, 7000, 0, 'highpass');
  },
  /* 신화 전용 테마 — 156 BPM 반짝이는 아르페지오 & 웅장한 5도 */
  playMythic(step, t) {
    const bus = this.heroicBus; const bar = this.bar % 4; const ch = this.bar % 4;
    const CH = [[62, 66, 69, 74], [59, 62, 66, 71], [67, 71, 74, 79], [64, 68, 71, 76]];
    const BASS = [38, 35, 43, 40];
    const chord = CH[ch];
    const barDur = (60 / 156) * 4;
    if (step === 0) {
      for (const n of chord) {
        this.osc(bus, midi(n), t, barDur * 0.96, 'sawtooth', 0.05, { attack: 0.04, hold: 0.25, sustain: 0.78, filter: 'lowpass', filterFreq: 1300, filterTo: 2400 });
      }
      this.osc(bus, midi(BASS[ch]), t, barDur * 0.95, 'triangle', 0.24, { attack: 0.01 });
    }
    if (step % 4 === 0) this.osc(bus, 120, t, 0.28, 'sine', 0.36, { to: 46, glide: 0.22, attack: 0.004 });
    const ARP = [0, 2, 1, 3, 2, 3, 1, 2, 0, 3, 2, 1, 3, 2, 1, 3];
    this.osc(bus, midi(chord[ARP[step]] + 12), t, 0.16, 'triangle', 0.065, { attack: 0.002 });
    this.osc(bus, midi(chord[ARP[step]] + 24), t, 0.11, 'sine', 0.032, { attack: 0.002 });
    if (step % 2 === 1) this.noise(bus, t, 0.045, 0.03, 8200, 0, 'highpass');
  },
  sfx(name) {
    const c = this.ctx; if (!c || !this.ready) return;
    if (c.state === 'suspended') { c.resume().catch(() => { }); }
    const b = this.sfxBus, t = c.currentTime + 0.005;
    switch (name) {
      case 'click': this.osc(b, 880, t, 0.06, 'square', 0.07, { to: 660, filter: 'lowpass', filterFreq: 2600 }); break;
      case 'open': this.osc(b, 520, t, 0.08, 'triangle', 0.1, { to: 780 }); this.osc(b, 780, t + 0.07, 0.1, 'triangle', 0.08); break;
      case 'close': this.osc(b, 640, t, 0.08, 'triangle', 0.09, { to: 420 }); break;
      case 'cast': this.noise(b, t, 0.3, 0.22, 500, 1900, 'bandpass', 1.2); this.osc(b, 320, t, 0.22, 'sine', 0.07, { to: 620 }); break;
      case 'plop': this.osc(b, 420, t, 0.14, 'sine', 0.24, { to: 130 }); this.noise(b, t, 0.16, 0.12, 900, 300, 'lowpass'); break;
      case 'nibble': this.osc(b, 620, t, 0.05, 'triangle', 0.14, { to: 480 }); this.noise(b, t, 0.05, 0.04, 1500, 600, 'bandpass'); break;
      case 'bite': this.osc(b, 180, t, 0.32, 'sine', 0.4, { to: 55 }); this.noise(b, t, 0.42, 0.3, 1600, 350, 'lowpass'); this.osc(b, 1040, t + 0.02, 0.1, 'square', 0.09, { to: 1560 }); break;
      case 'legendSting':
        this.osc(b, 130.8, t, 1.1, 'sawtooth', 0.15, { attack: 0.015, filter: 'lowpass', filterFreq: 900, filterTo: 2600 });
        this.osc(b, 196, t, 1.1, 'sawtooth', 0.12, { attack: 0.015, filter: 'lowpass', filterFreq: 900, filterTo: 2600 });
        this.osc(b, 261.6, t, 1.1, 'sawtooth', 0.1, { attack: 0.015, filter: 'lowpass', filterFreq: 1000, filterTo: 2800 });
        this.osc(b, 392, t, 1.0, 'triangle', 0.12, { attack: 0.01 });
        this.noise(b, t, 0.9, 0.12, 5200, 2000, 'highpass');
        this.osc(b, 110, t, 0.45, 'sine', 0.5, { to: 44 });
        break;
      case 'mythicSting':
        [196, 293.7, 392, 523.3, 659.3, 784].forEach((fr, i) => {
          this.osc(b, fr, t + i * 0.06, 1.25, 'sawtooth', 0.09, { attack: 0.01, filter: 'lowpass', filterFreq: 1400, filterTo: 3600 });
        });
        this.noise(b, t, 1.1, 0.15, 6500, 2800, 'highpass');
        this.osc(b, 130, t, 0.55, 'sine', 0.5, { to: 44 });
        break;
      case 'caught': [72, 76, 79, 84, 88].forEach((n, i) => this.osc(b, midi(n), t + i * 0.07, 0.34, 'triangle', 0.15, { attack: 0.004 })); this.osc(b, midi(96), t + 0.35, 0.5, 'sine', 0.07); break;
      case 'legendCaught': [72, 76, 79, 84, 88, 91, 96].forEach((n, i) => this.osc(b, midi(n), t + i * 0.085, 0.5, 'sawtooth', 0.085, { attack: 0.006, filter: 'lowpass', filterFreq: 2800 })); this.noise(b, t + 0.1, 0.8, 0.09, 6000, 3000, 'highpass'); break;
      case 'fail': [64, 60, 57, 52].forEach((n, i) => this.osc(b, midi(n), t + i * 0.09, 0.26, 'sawtooth', 0.075, { attack: 0.006, filter: 'lowpass', filterFreq: 1200 })); break;
      case 'pickup': this.osc(b, 784, t, 0.1, 'triangle', 0.16); this.osc(b, 1046, t + 0.08, 0.18, 'triangle', 0.16); break;
      case 'trashPick': this.osc(b, 523, t, 0.08, 'triangle', 0.085); this.osc(b, 698, t + 0.07, 0.14, 'sine', 0.075); this.noise(b, t, 0.07, 0.035, 2600, 1200, 'bandpass', 1.4); break;
      case 'coin': this.osc(b, 1320, t, 0.1, 'triangle', 0.13); this.osc(b, 1760, t + 0.06, 0.2, 'triangle', 0.12); break;
      case 'buy': this.osc(b, 660, t, 0.09, 'triangle', 0.12); this.osc(b, 990, t + 0.07, 0.09, 'triangle', 0.12); this.osc(b, 1320, t + 0.14, 0.2, 'triangle', 0.12); break;
      case 'deny': this.osc(b, 180, t, 0.16, 'square', 0.1, { to: 120, filter: 'lowpass', filterFreq: 800 }); break;
      case 'gull':
        for (let i = 0; i < 2; i++) {
          this.osc(b, 1500, t + i * 0.22, 0.2, 'sawtooth', 0.11, { to: 900, glide: 0.16, attack: 0.01, filter: 'bandpass', filterFreq: 1700, q: 3 });
          this.osc(b, 1250, t + i * 0.22 + 0.02, 0.16, 'square', 0.04, { to: 1900, glide: 0.1, filter: 'bandpass', filterFreq: 1900, q: 4 });
        }
        break;
      case 'mgHit': this.osc(b, 880, t, 0.08, 'triangle', 0.14); this.osc(b, 1320, t + 0.05, 0.12, 'triangle', 0.12); break;
      case 'mgMiss': this.osc(b, 220, t, 0.14, 'square', 0.09, { to: 140, filter: 'lowpass', filterFreq: 700 }); break;
      case 'mgNote': this.osc(b, 660, t, 0.05, 'triangle', 0.08); break;
      case 'mgFail': this.osc(b, 300, t, 0.35, 'sawtooth', 0.12, { to: 70, filter: 'lowpass', filterFreq: 900 }); this.noise(b, t, 0.3, 0.1, 800, 200, 'lowpass'); break;
      case 'curtain': this.noise(b, t, 0.45, 0.14, 700, 300, 'bandpass', 0.7); this.noise(b, t + 0.45, 0.4, 0.1, 400, 900, 'bandpass', 0.7); break;
      case 'step': this.noise(b, t, 0.05, 0.025, 380, 160, 'lowpass'); break;
      case 'splashBig': this.noise(b, t, 0.5, 0.25, 1400, 300, 'lowpass'); this.osc(b, 170, t, 0.25, 'sine', 0.2, { to: 60 }); break;
      case 'equip': this.osc(b, 440, t, 0.06, 'triangle', 0.1); this.osc(b, 660, t + 0.05, 0.1, 'triangle', 0.1); break;
      case 'stow': this.osc(b, 520, t, 0.07, 'triangle', 0.09, { to: 360 }); this.noise(b, t, 0.08, 0.05, 2400, 900, 'bandpass', 1.5); break;
      case 'draw': this.osc(b, 360, t, 0.07, 'triangle', 0.09, { to: 560 }); this.noise(b, t, 0.08, 0.05, 1000, 2600, 'bandpass', 1.5); break;
      case 'gift': [72, 76, 79, 84].forEach((n, i) => this.osc(b, midi(n), t + i * 0.06, 0.3, 'triangle', 0.14, { attack: 0.004 })); this.noise(b, t, 0.3, 0.06, 5200, 2600, 'highpass'); break;
      case 'tutDone': [76, 79, 84, 88, 91, 96].forEach((n, i) => this.osc(b, midi(n), t + i * 0.075, 0.46, 'triangle', 0.15, { attack: 0.004 })); this.osc(b, midi(100), t + 0.46, 0.7, 'sine', 0.07); break;
      case 'chest': this.noise(b, t, 0.18, 0.1, 400, 1200, 'bandpass', 2); [76, 83, 88, 92].forEach((n, i) => this.osc(b, midi(n), t + 0.12 + i * 0.06, 0.3, 'triangle', 0.12)); break;
      case 'recycle': this.osc(b, 260, t, 0.1, 'square', 0.07, { to: 520 }); this.osc(b, 520, t + 0.1, 0.12, 'triangle', 0.1); break;
      case 'secret': [69, 72, 76, 79, 84].forEach((n, i) => this.osc(b, midi(n), t + i * 0.11, 0.7, 'sine', 0.11, { attack: 0.02 })); this.noise(b, t, 1.0, 0.04, 5000, 8000, 'highpass'); break;
    }
  },
};
