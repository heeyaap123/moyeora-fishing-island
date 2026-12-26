'use strict';
/* ============================================================
   storage.js — 멀티 서버 전용 플레이어 저장소 (솔로 세이브와 완전 분리)
   · 파일: data/players.json  (원자적 쓰기: tmp → fsync → rename, 이전 파일은 .bak)
   · 메모리의 players Map 이 기준이며, dirty 표시된 계정만 디스크로 내려쓴다.
   · flush() 는 직렬화된 Promise 체인으로 실행돼 동시 쓰기 충돌이 없다.
   ============================================================ */
const fs = require('fs');
const path = require('path');

/** 닉네임 → 계정 키 (NFC · 앞뒤 공백 제거 · 연속 공백 1칸 · 소문자) */
function accountKey(nick) {
  return String(nick || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

class PlayerStore {
  /**
   * @param {object} opts
   * @param {string} opts.dir        데이터 폴더 (예: .../server/data)
   * @param {string} [opts.fileName] 파일 이름 (기본 players.json)
   * @param {number} [opts.debounceMs] dirty 표시 후 자동 flush 까지 대기 (기본 1500ms, 0이면 끔)
   * @param {(msg:string)=>void} [opts.log]
   */
  constructor(opts) {
    this.dir = opts.dir;
    this.file = path.join(opts.dir, opts.fileName || 'players.json');
    this.bak = this.file + '.bak';
    this.debounceMs = opts.debounceMs == null ? 1500 : opts.debounceMs;
    this.log = opts.log || (() => {});
    this.players = new Map();     // key → record { v, key, nick, tokenHash, createdAt, updatedAt, lastSeenAt, save }
    this.dirty = new Set();
    this.loaded = false;
    this.lastSavedAt = 0;
    this.lastLoadSource = 'none';
    this._writeChain = Promise.resolve();
    this._debounceTimer = null;
    this._version = 0;
    this._writing = false;
  }

  /* ---------------- 로드 ---------------- */
  load() {
    let raw = null;
    let source = 'none';
    for (const [p, tag] of [[this.file, 'main'], [this.bak, 'backup']]) {
      try {
        if (!fs.existsSync(p)) continue;
        const txt = fs.readFileSync(p, 'utf8');
        const parsed = JSON.parse(txt);
        if (!parsed || typeof parsed !== 'object' || !parsed.players) throw new Error('bad shape');
        raw = parsed;
        source = tag;
        break;
      } catch (err) {
        this.log(`[storage] ${path.basename(p)} 읽기 실패 (${tag}): ${err.message}`);
      }
    }
    if (raw) {
      for (const [key, rec] of Object.entries(raw.players)) {
        if (!rec || typeof rec !== 'object' || !rec.save) continue;
        rec.key = key;
        this.players.set(key, rec);
      }
      this.lastSavedAt = raw.savedAt || 0;
    }
    this.loaded = true;
    this.lastLoadSource = source;
    this.log(`[storage] loaded ${this.players.size} accounts from ${path.basename(this.file)} (${source})`);
    return this;
  }

  /* ---------------- 메모리 조작 ---------------- */
  get(key) { return this.players.get(key) || null; }
  set(key, rec) { this.players.set(key, rec); return rec; }
  delete(key) { const ok = this.players.delete(key); this.dirty.delete(key); return ok; }
  get size() { return this.players.size; }

  /** 변경된 계정을 dirty 로 표시 → debounce 후 자동 flush */
  markDirty(key) {
    if (!key) return;
    this.dirty.add(key);
    this._version++;
    if (this.debounceMs > 0) this._scheduleFlush();
  }

  _scheduleFlush() {
    if (this._debounceTimer) return;
    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null;
      this.flush().catch((err) => this.log(`[storage] debounce flush 실패: ${err.message}`));
    }, this.debounceMs);
    if (this._debounceTimer.unref) this._debounceTimer.unref();
  }

  /* ---------------- 원자적 flush ---------------- */
  /**
   * dirty 계정(또는 force=true 면 전체)을 디스크에 원자적으로 저장.
   * 반환: Promise<{ok, written, bytes, at}>
   */
  flush(force) {
    if (!force && this.dirty.size === 0) return Promise.resolve({ ok: true, written: 0, bytes: 0, at: this.lastSavedAt });
    this._writeChain = this._writeChain.then(() => this._writeNow(!!force)).catch((err) => {
      this.log(`[storage] flush 실패: ${err.message}`);
      return { ok: false, error: err.message };
    });
    return this._writeChain;
  }

  async _writeNow(force) {
    if (!force && this.dirty.size === 0) return { ok: true, written: 0, bytes: 0, at: this.lastSavedAt };
    const versionAtStart = this._version;
    const at = Date.now();
    const playersObj = {};
    for (const [key, rec] of this.players) playersObj[key] = rec;
    const payload = JSON.stringify({ v: 1, savedAt: at, players: playersObj });

    await fs.promises.mkdir(this.dir, { recursive: true });
    const tmp = `${this.file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
    const fh = await fs.promises.open(tmp, 'w');
    try {
      await fh.writeFile(payload, 'utf8');
      await fh.sync();               // fsync: 디스크 반영 보장
    } finally {
      await fh.close();
    }
    // 이전 정상 파일은 .bak 으로 보존
    try { await fs.promises.copyFile(this.file, this.bak); } catch (e) { /* 첫 저장이면 없음 */ }
    await fs.promises.rename(tmp, this.file);  // 같은 폴더 내 rename = 원자적 교체

    this.lastSavedAt = at;
    this._writing = false;
    if (versionAtStart === this._version) this.dirty.clear();
    else {
      // 쓰는 동안 추가 변경이 있었다면 그대로 dirty 유지
    }
    return { ok: true, written: Object.keys(playersObj).length, bytes: Buffer.byteLength(payload), at };
  }

  /** 프로세스 종료 직전 동기 저장 (비동기 flush 실패 대비 최후 안전망) */
  flushSync() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const playersObj = {};
      for (const [key, rec] of this.players) playersObj[key] = rec;
      const payload = JSON.stringify({ v: 1, savedAt: Date.now(), players: playersObj });
      const tmp = `${this.file}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, payload, 'utf8');
      try { fs.copyFileSync(this.file, this.bak); } catch (e) { }
      fs.renameSync(tmp, this.file);
      this.dirty.clear();
      this.lastSavedAt = Date.now();
      return true;
    } catch (err) {
      this.log(`[storage] flushSync 실패: ${err.message}`);
      return false;
    }
  }

  stats() {
    return {
      file: path.basename(this.file),
      dir: this.dir,
      accounts: this.players.size,
      dirty: this.dirty.size,
      lastSavedAt: this.lastSavedAt,
      loadedFrom: this.lastLoadSource,
    };
  }
}

module.exports = { PlayerStore, accountKey };
