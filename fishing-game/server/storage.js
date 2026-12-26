'use strict';
/* ============================================================
   storage.js — 멀티 서버 전용 플레이어 저장소 (솔로 세이브와 완전 분리)
   · 파일: data/players.json  (원자적 쓰기: tmp → fsync → rename, 이전 파일은 .bak)
   · 메모리의 players Map 이 기준이며, dirty 표시된 계정만 디스크로 내려쓴다.
   · flush() 는 직렬화된 Promise 체인으로 실행돼 동시 쓰기 충돌이 없다.
   · v1.1: 선택적 Supabase REST 영구 저장(무의존성 — Node 22 내장 fetch)
       환경변수 SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY 가 둘 다 있으면
       테이블 fishing_store (key text primary key, value jsonb, updated_at timestamptz) 의
       key='players_state' 행을 읽고(loadRemote) 덮어쓴다(upsert). 둘 다 없으면 예전과 뚜같이 로컬 파일만 쓴다.
   ============================================================ */
const fs = require('fs');
const path = require('path');

const SUPABASE_TABLE = 'fishing_store';
const SUPABASE_ROW_KEY = 'players_state';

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
    // v1.1: 선택적 Supabase REST 저장 (opts 가 있으면 그 값 우선 · 없으면 환경변수)
    const rawUrl = opts.supabaseUrl !== undefined ? opts.supabaseUrl : process.env.SUPABASE_URL;
    const rawKey = opts.supabaseKey !== undefined ? opts.supabaseKey : process.env.SUPABASE_SERVICE_ROLE_KEY;
    this.supabaseUrl = String(rawUrl || '').trim().replace(/\/+$/, '');
    this.supabaseKey = String(rawKey || '').trim();
    this.supabaseEnabled = !!(this.supabaseUrl && this.supabaseKey);
    this.lastRemoteAt = 0;
    this.lastRemoteOk = null;   // null = 아직 없음 · true/false = 마지막 원격 쓰기 성공 여부
    this.lastRemoteStatus = null;
    this.lastLoadStatus = null;
  }

  /* ---------------- v1.1: Supabase REST (zero-dependency fetch) ---------------- */
  _sbHeaders(extra) {
    return Object.assign({ apikey: this.supabaseKey, Authorization: 'Bearer ' + this.supabaseKey }, extra || {});
  }
  /**
   * 원격(settings 테이블 fishing_store · key='players_state')에서 계정 불러오기.
   * server.js start() 가 연결을 받기 전에 await 한다.
   * 반환: Promise<{ok, count?, status?, error?, skipped?}> — 실패해도 절대 throw 하지 않는다.
   */
  async loadRemote() {
    if (!this.supabaseEnabled) return { ok: false, skipped: true, reason: 'supabase-not-configured' };
    if (typeof fetch !== 'function') {
      this.log('[storage] fetch 없음 (Node 18+) — supabase load 건너뜀');
      return { ok: false, error: 'no-fetch' };
    }
    const url = `${this.supabaseUrl}/rest/v1/${SUPABASE_TABLE}?key=eq.${SUPABASE_ROW_KEY}&select=value,updated_at`;
    try {
      const res = await fetch(url, { method: 'GET', headers: this._sbHeaders({ Accept: 'application/json' }) });
      if (!res.ok) {
        this.lastLoadStatus = res.status;
        let body = ''; try { body = await res.text(); } catch (e) { }
        this.log(`[storage] supabase load 실패: HTTP ${res.status}${body ? ' ' + body.slice(0, 160) : ''}`);
        return { ok: false, status: res.status };
      }
      this.lastLoadStatus = res.status;
      let rows;
      try { rows = await res.json(); } catch (e) { rows = null; }
      const row = Array.isArray(rows) ? rows[0] : (rows && typeof rows === 'object' ? rows : null);
      const value = row && row.value;
      if (value && typeof value === 'object' && value.players && typeof value.players === 'object') {
        let n = 0;
        for (const [key, rec] of Object.entries(value.players)) {
          if (!rec || typeof rec !== 'object' || !rec.save) continue;
          rec.key = key;
          this.players.set(key, rec);
          n++;
        }
        this.lastSavedAt = value.savedAt || (row.updated_at ? (Date.parse(row.updated_at) || 0) : 0);
        this.loaded = true;
        this.lastLoadSource = 'supabase';
        this.log(`[storage] loaded ${this.players.size} accounts from supabase`);
        return { ok: true, count: this.players.size };
      }
      this.loaded = true;
      this.lastLoadSource = 'supabase-empty';
      this.log('[storage] loaded 0 accounts from supabase (빈 저장소)');
      return { ok: true, count: 0 };
    } catch (err) {
      // 키는 절대 로그에 남기지 않는다
      this.log(`[storage] supabase load 오류: ${err && err.message ? err.message : err}`);
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }
  /** 원격 upsert (실패해도 throw 하지 않고 false) */
  async _pushRemote(playersObj, at) {
    if (!this.supabaseEnabled) return true;
    if (typeof fetch !== 'function') return false;
    const url = `${this.supabaseUrl}/rest/v1/${SUPABASE_TABLE}?on_conflict=key`;
    const body = JSON.stringify({
      key: SUPABASE_ROW_KEY,
      value: { v: 1, savedAt: at, players: playersObj },
      updated_at: new Date(at).toISOString(),
    });
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: this._sbHeaders({
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body,
      });
      this.lastRemoteStatus = res.status;
      if (!res.ok) {
        let t = ''; try { t = await res.text(); } catch (e) { }
        this.lastRemoteOk = false;
        this.log(`[storage] supabase save 실패: HTTP ${res.status}${t ? ' ' + t.slice(0, 160) : ''}`);
        return false;
      }
      this.lastRemoteOk = true;
      this.lastRemoteAt = at;
      return true;
    } catch (err) {
      this.lastRemoteOk = false;
      this.log(`[storage] supabase save 오류: ${err && err.message ? err.message : err}`);
      return false;
    }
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

    // v1.1: Supabase 설정 시 원격에도 upsert (로컬 파일은 캐시/백업으로 유지 · 실패해도 서버는 계속 동작)
    let remoteOk = null;
    if (this.supabaseEnabled) remoteOk = await this._pushRemote(playersObj, at);

    this.lastSavedAt = at;
    this._writing = false;
    if (versionAtStart === this._version) this.dirty.clear();
    else {
      // 쓰는 동안 추가 변경이 있었다면 그대로 dirty 유지
    }
    return { ok: true, written: Object.keys(playersObj).length, bytes: Buffer.byteLength(payload), at, remote: remoteOk };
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
      backend: this.supabaseEnabled ? 'supabase' : 'file',
      file: path.basename(this.file),
      dir: this.dir,
      accounts: this.players.size,
      dirty: this.dirty.size,
      lastSavedAt: this.lastSavedAt,
      lastRemoteAt: this.lastRemoteAt,
      lastRemoteOk: this.lastRemoteOk,
      lastRemoteStatus: this.lastRemoteStatus,
      lastLoadStatus: this.lastLoadStatus,
      loadedFrom: this.lastLoadSource,
    };
  }
}

module.exports = { PlayerStore, accountKey };
