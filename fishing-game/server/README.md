# 모여라 낚시의 섬 — 16인 상시 멀티 서버 (`fishing-game/server`)

Node.js + [`ws`](https://www.npmjs.com/package/ws) 기반의 가벼운 **실시간 멀티플레이 상시 서버**입니다.
`fishing-game/v3-src/` · `miniapps/fishing-island-v3/index.html` 과 완전히 분리된 독립 폴더이며, v6 작업이 끝나면
`client-net.js` 어댑터를 붙이기만 하면 됩니다. **솔로(로컬) 저장과 멀티(서버) 저장은 절대 섞이지 않습니다.**

| 파일 | 역할 |
|---|---|
| `server.js` | HTTP(`/health`) + WebSocket(`/ws`) · 방(4개 섬) · 채팅/자랑/전설 알림 · 대회 · 1:1 거래 · 우아한 종료 |
| `sanitize.js` | 서버 세이브 스키마 검증·정규화 · 거래 에스크로(잠금/복구/수령/사전 칸 검사) |
| `storage.js` | `data/players.json` 원자적 저장(tmp → fsync → rename + `.bak`) · dirty 추적 · 직렬 flush |
| `fish-data.js` | 104종 어종·4개 섬·낚싯대·미끼·악세사리·업적·퀘스트 id 표 (자동 생성: `npm run gen-data`) |
| `client-net.js` | 게임(v3-src)에 붙일 WebSocket 클라이언트 어댑터 (의존성 0 · 브라우저/Node 공용) |
| `test_multi.js` | 2클라이언트(희야·친구) 스모크 테스트 (`npm test`) |
| `tools/gen-fish-data.js` | `v3-src/00_data.js` 를 읽어 `fish-data.js` 재생성 (v3-src 는 읽기만 함) |
| `Dockerfile` | Fly.io / Railway / Docker 배포용 |

---

## 1) 빠른 시작 (로컬)

요구: **Node.js 18+** (권장 22)

```bash
cd fishing-game/server
npm install            # 의존성은 ws 하나뿐
npm start              # → http://localhost:8080/health  ·  ws://localhost:8080/ws
npm test               # 2클라이언트 스모크 테스트 (끝나면 서버까지 자동 종료)
```

- 기본 바인딩: `0.0.0.0:$PORT` (기본 8080) — Render / Railway / Fly.io 그대로 동작
- `GET /health` → `{ ok:true, status:'ok', players:{online,max,byIsland}, islands:[…], tournament, trades, storage, autosave, … }`
- `GET /` → 간단한 서버 정보 JSON · 그 외 경로 404 · WS 업그레이드는 `/ws`(또는 `/`)만 허용
- `SIGTERM` / `SIGINT` → 우아한 종료: 진행 중 거래 전부 취소·복구 → 클라이언트에 `server_shutdown` → dirty 계정 원자적 저장 → 종료 (8초 강제 컷)

### 환경 변수

| 변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `8080` | HTTP/WS 포트 (호스팅 서비스가 주입) |
| `HOST` | `0.0.0.0` | 바인딩 주소 |
| `DATA_DIR` | `./data` | `players.json` 저장 폴더 (Render Disk 연결 시 `/var/data` 등) |
| `DATA_FILE` | `players.json` | 저장 파일 이름 |
| `MAX_PLAYERS` | `16` | 동시 접속 정원 (**하드 상한 16**, 이보다 크게 줘도 16으로 클램프) |
| `AUTO_SAVE_MS` | `1800000` (30분) | 주기 자동 저장 간격 (dirty 계정 flush) |
| `DIRTY_DEBOUNCE_MS` | `1500` | 변경된 계정의 지연 저장 (크래시 안전망) |
| `TOURNAMENT_MS` | `600000` (10분) | 대회 기본 진행 시간 (`start` 시 `durationSec` 로 지정 가능, 60초~60분) |
| `SUPABASE_URL` | (없음) | **v1.1 선택** · Supabase 프로젝트 URL (끝 `/` 자동 제거) |
| `SUPABASE_SERVICE_ROLE_KEY` | (없음) | **v1.1 선택** · Supabase service_role 키 — `SUPABASE_URL` 과 **둘 다** 있을 때만 원격 영구 저장 활성 (없으면 기존 `players.json` 전용) |

> **v1.1 Supabase REST 저장 (무의존성 · Node 22 내장 `fetch`)** — 테이블 `fishing_store(key text primary key, value jsonb not null, updated_at timestamptz default now())` 의 행 `key='players_state'` 를 사용한다.
> - 기동 시 `start()` 가 포트를 열기 **전에** `GET /rest/v1/fishing_store?key=eq.players_state&select=value,updated_at` 로 계정을 불러온다 (`[storage] loaded N accounts from supabase` · 비어 있으면 `supabase-empty`). 실패하면 로컬 파일 캐시로 폴백하고 서버는 그대로 뜼다(키는 로그에 남기지 않음).
> - 저장(flush) 시 로컬 `players.json` (캐시/백업) 과 함께 `POST /rest/v1/fishing_store?on_conflict=key` (`Prefer: resolution=merge-duplicates,return=minimal`) 로 upsert.
> - `/health` 의 `storage.backend` 가 `supabase` / `file` 로 어떤 저장소가 활성인지 보여 준다. `node test_supabase.js` 로 mock 검증 가능.

---

## 2) 기능 명세 (요구사항 대응)

### 2.1 16인 · 4개 섬 방(room)
- 동시 접속 **최대 16명** — 초과 시 `error SERVER_FULL` 로 입장 거부
- 4개 섬: `산호초 섬(0)` · `열대 바다 섬(1)` · `안개 낀 바위섬(2)` · `신비로운 호수 섬(3)`
- **같은 섬끼리만** `move` · `look` · `chat` · `showoff` · `player_joined/left` 브로드캐스트
- 이동 메시지는 `{x, y, dir:'down|right|up|left', moving}` · 서버는 15ms 미만 도배를 버림
- 외형은 v5 look: `{gender, hair, outfit, hat, bracelet, necklace}` — 보유(`unlockedAcc`)한 악세사리만 반영
- 연결이 끊기면 **즉시** 방에서 제거 + 진행 중 거래 안전 취소 + 같은 섬에 `player_left` + 즉시 저장
- 같은 계정(닉네임+토큰)으로 다른 곳에서 접속하면 기존 연결을 정리(거래 복구 포함)하고 새 연결로 교체 (기존 소켓 close code `4001` — 클라이언트는 재접속하지 않음)

### 2.2 서버 전용 멀티 세이브 (솔로와 완전 분리)
- 계정 키 = 정규화 닉네임(NFC·공백 정리·소문자). 최초 입장 시 **세션 토큰(24바이트 랜덤 hex)** 발급 → 서버에는 SHA-256 해시만 저장
- 다시 접속할 때 토큰이 없거나 틀리면 `error AUTH_REQUIRED` (닉네임 도용 차단). 클라이언트 어댑터가 `localStorage`(`moyeora-multi-token:<닉네임>`)에 토큰을 보관
- 저장 스키마 (`data/players.json` → `players[계정키] = { nick, tokenHash, createdAt, updatedAt, lastSeenAt, save }`):

```jsonc
"save": {
  "v": 1,
  "look": { "gender":"m|f", "hair":0..2, "outfit":"base|hoodie|sailor|overalls|tee", "hat":null|"straw"|"bucket", "bracelet":null|id, "necklace":null|id },
  "gold": 40,                       // 코인 (검증: 0 ~ 9,999,999)
  "island": 0,                      // 현재 섬 0..3
  "unlockedIslands": [true,false,false,false],
  "rod": null|rodId, "bait": null|baitId,
  "baitStock": { "basic":0, "mid":0, "high":0, "golden":0 },
  "bagCap": 5,                      // 5|10|16|24|32
  "items": [ null | {uid,k:'fish',sp,cm,kg,price,grade} | {uid,k:'trash',qty} | {uid,k:'gear',id,qty} | {uid,k:'bait',id,qty} ],   // 길이 = bagCap
  "dex": { "25": { "count":1, "bestCm":900, "bestKg":2187, "bestPrice":… } },   // 최대 104종
  "quests": { "park":"locked|available|active|done", … },                       // 16개
  "achievements": { "legend1": true },
  "unlockedAcc": ["necklace_whale", …],                                          // ACC_IDS 만 허용
  "stats": { "caught", "byGrade":{common,uncommon,rare,legend}, "sold", "earned", "trash", "tokens", "chests", "dailyDone", "npcDone", "stolen", "escaped", "secretFound", "playTime", "bestCatch":{sp,cm,kg}|null },
  "owned": { "rods":{…}, "bags":{…}, "clothes":{…} }
}
```

- **저장 시점**
  - **30분 자동 저장**: `AUTO_SAVE_MS` 인터벌이 dirty 계정을 flush (로그 `[autosave] 30분 자동 저장 #n …`)
  - **수동 저장**: `save_now` → `saved` 응답 (즉시 디스크 반영)
  - **즉시 저장**: 연결 끊김 · 거래 확정 · **전설 포획** · 대회 상금 지급 · 서버 종료
  - 변경(외형·섬 등)은 dirty 로 표시되어 1.5초 디바운스로도 내려 쓴다 (크래시 안전망)
- 디스크 쓰기는 **원자적**: 임시 파일 → `fsync` → 이전 파일 `.bak` 보존 → `rename` 교체. 로드 시 `players.json` 실패하면 `.bak` 자동 사용
- 클라이언트가 올린 값은 서버가 **항상 검증·정규화** (`sanitize.js`): 등급은 서버 어종 테이블 기준으로 확정, cm/kg/price/코인/미끼/악세사리 id 범위 클램프, 가방 칸 초과분은 버림

### 2.3 실시간 소셜
| 기능 | C→S | S→C | 규칙 |
|---|---|---|---|
| 말풍선 채팅 | `chat {text}` | 같은 섬 `chat {id,nick,text,ts}` | NFC · 제어문자 제거 · **최대 48자 클램프** · 토큰 버킷 **4개 / 1.5초당 1개 회복** → 초과 시 `error CHAT_RATE_LIMIT {retryInMs}` |
| 자랑 물고기 | `showoff {fish, cm, kg}` / 내리기 `{fish:null}` | 같은 섬 `showoff {id,nick,fish,fishName,cm,kg,rarity,show,ts}` | 등급은 서버가 어종 테이블로 결정. 새로 입장한 사람에게도 `welcome.players[].show` 로 보임 |
| 전설 포획 전체 알림 | `legend_announce {fish, cm, kg}` | **4개 섬 전체** `legend_announce {id,nick,island,islandName,fish,fishName,cm,kg,rarity:'legend',ts}` | 전설 4종(`고래상어 25`·`백상아리 51`·`산갈치 77`·`실러캔스 103`)만 · 크기 범위(어종 min~max ±2%) 검증 · 1.5초 간격 제한 · 서버 세이브 `dex`/`stats` 즉시 갱신 + 즉시 저장 |
| 섬 이동 | `island {island}` | 본인 `island_set {island,name,players,tournament}` · 옛 섬 `player_left(travel)` · 새 섬 `player_joined` | `unlockedIslands[i]` 가 true 여야 함 · 거래 중이면 `TRADE_ACTIVE` 로 거부 |

### 2.4 실시간 낚시 대회 (`tournament`)
- `tournament {action:'start', durationSec?, title?}` — 진행 중인 대회가 없을 때 누구나 시작 가능 (5초 쿨다운). 시작한 사람 자동 참가. 기본 10분, 60초~60분
- `action:'join'` / `'leave'` / `'catch' {fish, cm, kg}` / `'info'`
- **리더보드 정렬**: `cm` 큰 순 → `kg` 큰 순 → 먼저 잡은 순. 참가자별 **최고 기록 1개**만 유지 (더 작은 기록은 `catch_ignored`)
- 대회 중 전설 포획(`legend_announce`)은 참가 중이면 자동으로 대회 기록에도 반영
- 종료 시 서버 틱이 자동 판정 → **1위 300G · 2위 150G · 3위 50G** 코인을 서버 세이브에 지급 + 즉시 저장 + `coins_awarded` + 전체 `tournament {event:'ended', state, winners}`
- 연결이 끊겨도 이미 제출한 기록과 상금 수령 자격은 유지 (계정 키로 지급)

### 2.5 1:1 안전 이중 거래 (`trade_*`)
```
trade_request {to: pid | toNick}   → 대상에게 trade_request / 요청자에게 trade_requested   (같은 섬 · 30초 무응답 자동 거절)
trade_accept  {tradeId}            → 양쪽 trade_open {state, holdings}                     (받은 사람만)
trade_deny    {tradeId}            → trade_deny {reason:'declined'}
trade_update  {tradeId, offer}     → 양쪽 trade_update {state, holdings}
trade_confirm {tradeId}            → 양쪽 trade_confirm {state} → 둘 다 true 면 원자적 스와프
trade_cancel  {tradeId}            → 양쪽 trade_cancel {reason:'canceled', holdings}  (에스크로 100% 복귀)
```
- **offer 형식**: `{coins, items:[uid…], bait:[{id, qty}…], rods:[rodId…]}`
  - 코인 · 가방 아이템(uid) · 미끼(`baitStock` 수량) · **중복 보유한 낚싯대**(장착 중인 낚싯대는 불가)
- **에스크로(잠금)**: 거래가 열리면 양쪽 라이브 세이브의 **거래 전용 작업본**을 복사해 두고, 제안을 올린 물건은 그 작업본에서만 빼서 잠근다 → 거래 중에는 같은 아이템을 팔거나 쓸 수 없고, 남은 보유 현황은 `holdings` 로 즉시 내려준다 (라이브 세이브·디스크는 거래 확정 전까지 **건드리지 않음**)
- **제안을 바꾸면 양쪽 `confirm` 이 자동으로 false** — 사기 방지 (확정 후 금액을 몰래 바꿀 수 없음)
- **확정 전 공간 검증**: 상대 물건을 받을 가방 빈칸 · 미끼 999 한도 · 이미 보유한 낚싯대 · 코인 한도 (`TRADE_BAG_FULL` 등)
- **양쪽 확정 → 서버 원자적 교환**: 작업본에 서로의 에스크로를 반영 → 양쪽 라이브 세이브를 같은 틱에 교체 → 즉시 저장 → 양쪽에 `trade_done {sent, received, holdings, gold}`. 예외가 나면 양쪽 세이브 스냅샷으로 복원 후 취소(롤백)
- **취소·연결 끊김·교체·서버 종료 시 100% 복구**: 라이브 세이브를 건드리지 않았으므로 작업본을 버리기만 하면 코인·아이템(원래 칸)·미끼·낚싯대가 그대로 남는다. 저장 파일도 거래 전 상태 그대로라 **서버가 거래 도중 죽어도 손실이 없다**
- 거래창 **5분 무응답**이면 자동 취소 (`idle_timeout`)
- **거래 중에는 `save_now` 를 거부** (`TRADE_ACTIVE`) — 클라이언트의 낡은 가방으로 에스크로를 덮어쓰는 사고/중복을 원천 차단. 거래 중 변경은 dirty 로 표시되고, 거래가 끝나거나 끊기면 서버 사본이 즉시 저장됨

---

## 3) 프로토콜 한눈에 보기

모든 메시지는 JSON `{ "t": "이름", … }` (최대 64KB, 텍스트 프레임만).

| 방향 | `t` |
|---|---|
| 연결 시 서버→클라 | `hello` |
| 입장 | `join {nick, token?, look?, reqId?}` → `welcome {you{id,nick,token,fresh,island,look}, save, players[], online, maxPlayers, islands, tournament, chatMax}` / `error {code, message}` |
| 상시 | `ping`↔`pong` · `online {count,max}` · `server_shutdown` |
| 이동/외형 | `move` · `look` · `island` |
| 소셜 | `chat` · `showoff` · `legend_announce` |
| 대회 | `tournament {action, …}` |
| 거래 | `trade_request` · `trade_accept` · `trade_deny` · `trade_update` · `trade_confirm` · `trade_cancel` |
| 저장 | `save_now {save, reqId?}` → `saved {at, reqId, save}` |
| 오류 코드 | `NICK_INVALID` · `AUTH_REQUIRED` · `SERVER_FULL` · `ALREADY_JOINED` · `NOT_JOINED` · `CHAT_RATE_LIMIT` · `BAD_FISH` · `NOT_LEGEND` · `BAD_CATCH` · `RATE_LIMITED` · `ISLAND_LOCKED` · `TRADE_ACTIVE` · `TRADE_BUSY` · `TRADE_TARGET_BUSY` · `TRADE_NO_TARGET` · `TRADE_SELF` · `TRADE_DIFF_ISLAND` · `TRADE_NOT_FOUND` · `TRADE_STATE` · `TRADE_NOT_TARGET` · `TRADE_INVALID` · `TRADE_BAG_FULL` · `TOURNAMENT_RUNNING` · `TOURNAMENT_IDLE` · `TOURNAMENT_COOLDOWN` · `NOT_JOINED_TOURNAMENT` · `TOURNAMENT_COOLDOWN` · `BAD_JSON` · `UNKNOWN_TYPE` |

### `client-net.js` 어댑터 사용법

```js
const net = FishingNet.createNet({
  url: window.fishingDesktop?.serverUrl || 'wss://<서버주소>/ws',
  nick: '희야',
  look: FishingNet.lookFromState(S),     // {gender,hair,outfit,hat,bracelet,necklace}
  token: null,                            // 있으면 이어하기, 없으면 새 계정 등록 + 토큰 자동 저장
});
net.on('welcome', (w) => { FishingNet.applySaveToState(w.save, S); /* S 갱신 후 스프라이트 재빌드 */ });
net.on('player_joined', p => { /* net.others 에 자동 저장됨 → 렌더 루프에서 그림 */ });
net.on('move', m => { /* net.others.get(m.id) 의 x,y,dir,moving 이 이미 갱신됨 */ });
net.on('chat', m => { /* 말풍선: net.others.get(m.id).bubble */ });
net.on('legend_announce', m => { /* 4개 섬 전체 황금 배너 */ });
net.on('trade_update', m => { FishingNet.applyHoldingsToState(m.holdings, S); /* 거래창 갱신: m.state */ });
net.on('trade_done', m => { FishingNet.applyHoldingsToState(m.holdings, S); });
net.on('trade_cancel', m => { FishingNet.applyHoldingsToState(m.holdings, S); });
net.on('error', e => { /* e.code, e.message */ });
await net.connect();

net.move(p.x, p.y, p.dir, p.moving);        // 80ms 스로틀 내장
net.chat(text);                             // 48자 클램프
net.showoff(S.bag[i]);                      // 자랑 / net.showoff(null)
net.legendAnnounce({ sp, cm, kg });         // 전설 포획 시
net.travelTo(island);                       // 배 탑승
net.setLook(FishingNet.lookFromState(S));   // 옷장·모자·악세사리 변경 후
await net.saveNow(S);                       // 직접 저장 버튼 / 30분 자동 저장
net.tournamentStart(600) / tournamentJoin() / tournamentCatch({sp,cm,kg}) / tournamentInfo()
net.tradeRequest(pid) / tradeAccept(id) / tradeUpdate(id, offer) / tradeConfirm(id) / tradeCancel(id)
```
- 자동 재접속(지수 백오프 1s→15s) + 앱 하트비트(`ping` 20초, 응답 없으면 재연결). 교체(`4001`)·인증 실패 시에는 재접속하지 않음
- 이벤트: `status` · `welcome` · `online` · `player_joined` · `player_left` · `move` · `look` · `chat` · `showoff` · `legend_announce` · `island_set` · `tournament` · `coins_awarded` · `trade_*` · `saved` · `error` · `close` · `raw` (`net.on('*', fn)` 로 전체 수신)

### v6 완료 후 `v3-src/` 연결 순서 (어댑터 1개만 붙이면 됨)
1. `template.html` 에 `client-net.js` 포함 (또는 `build_v3.py` 번들에 추가)
2. `60_main.js` `enterGame()` — `S.slot === 'multi'` 이면 `net.connect({nick:S.nick, look:lookFromState(S), token})`, `welcome.save` → `applySaveToState` → `buildPlayerSprites(S.look)` · `applyIsland(S.island)`
3. `40_game.js` `updatePlayer()` — `net.move(p.x, p.y, p.dir, p.moving)`
4. `50_ui.js` `sendBubble(text)` — 멀티 슬롯이면 `net.chat(text)`
5. `40_game.js` `setHeld(i)` — `net.showoff(i>=0 ? S.bag[i] : null)` · `pickFlopped()` 전설이면 `net.legendAnnounce(...)`
6. `40_game.js` `writeSave()` — `S.slot === 'multi'` 이면 `net.saveNow(S)` (로컬 저장 슬롯 사용 금지) · 거래·대회 이벤트에서 `applyHoldingsToState`
7. `45_island.js` `travelToIsland(i)` — 성공 시 `net.travelTo(i)`
8. `60_main.js` `renderWorld()` — `net.others`(id→{x,y,dir,moving,look,show,bubble}) 를 Y-sort 엔츠에 추가해 친구 캐릭터·이름표·말풍선·자랑 물고기 그리기
9. `55_modals.js` `renderMultiModal()` — `net.connect()` / 거래 UI 는 `trade_*` 메소드에 연결

---

## 4) 무료 배포

### Render (무료 플랜 — 가장 간단)
1. 이 저장소를 GitHub 에 올린다
2. **Blueprint**: [Render 대시보드](https://dashboard.render.com) → *New → Blueprint* → 저장소 선택 → 루트의 `render.yaml` 자동 인식 → *Apply*
   **수동**: *New → Web Service* → 저장소 선택 → Root Directory `fishing-game/server` · Build `npm ci --omit=dev` · Start `npm start` · Health Check Path `/health` · Plan Free
3. 배포 후 `https://<서비스이름>.onrender.com/health` 가 `{"ok":true,…}` 를 반환하면 성공
4. 서버 주소: `wss://<서비스이름>.onrender.com/ws` → `fishing-game/desktop/config.json` 의 `serverUrl` 에 넣기
- ⚠️ **무료 플랜**: 15분 접속이 없으면 잠들고 첫 접속에 **30~60초** 깨어나는 시간이 걸린다 → PC 앱이 시작 시 `/health` 핑으로 미리 깨우고 "서버 깨우는 중" 안내를 띄우면 좋다 (`window.fishingDesktop.pingServer()`)
- ⚠️ **무료 인스턴스 디스크는 임시 저장소** — 재배포/잠듦 해제 때 `players.json` 이 초기화될 수 있다. 캐릭터를 영구 보존하려면 *Disks* 에서 유료 디스크를 `/var/data` 에 붙이고 환경변수 `DATA_DIR=/var/data` 추가 **(또는 v1.1: `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` 를 넣어 Supabase REST 영구 저장을 켜면 디스크 없이도 계정이 보존된다 — `/health` 의 `storage.backend: 'supabase'` 로 확인)**

### Railway
```bash
cd fishing-game/server
npx @railway/cli login
npx @railway/cli init        # 루트가 fishing-game/server 인 서비스 생성
npx @railway/cli up          # Dockerfile 또는 Nixpacks 자동 감지 (PORT 자동 주입)
# Settings → Networking → Generate Domain → wss://<도메인>/ws
# 영구 저장: Volume 을 /data 에 마운트 (Dockerfile 이 DATA_DIR=/data 로 잡아 둠)
```

### Fly.io
```bash
cd fishing-game/server
fly launch --dockerfile Dockerfile --name moyeora-fishing-island --region nrt --no-deploy
fly volumes create fishing_data --size 1 --region nrt      # players.json 영구 보존 (/data)
fly secrets set DATA_DIR=/data
fly deploy
# https://<앱>.fly.dev/health  ·  wss://<앱>.fly.dev/ws
```

---

## 5) PC Windows `.exe` 빌드 (`fishing-game/desktop` + `.github/workflows/build-windows.yml`)

### GitHub Actions 원클릭 (권장)
1. 저장소 루트의 `.github/workflows/build-windows.yml` 이 포함된 상태로 GitHub 에 푸시
2. GitHub → **Actions → "Build Windows EXE (모여라 낚시의 섬)" → Run workflow**
3. 완료 후 Artifacts `moyeora-fishing-island-windows` 다운로드 →
   - `MoyeoraFishingIsland-1.0.0-portable.exe` — 설치 없이 바로 실행
   - `MoyeoraFishingIsland-1.0.0-setup.exe` — NSIS 설치 마법사 (바탕화면/시작 메뉴 바로가기, 아이콘 = `art/app-icon.png`)
4. 태그 푸시(`git tag v1.0.0 && git push origin v1.0.0`) 시 같은 빌드가 **GitHub Release** 에 exe 를 자동 첨부
- 워크플로 단계: `python fishing-game/tools/build_v3.py` (단일 HTML) → `npm ci` → `npm run prepare-web` → `electron-builder --win --x64` (서명 없음, `CSC_IDENTITY_AUTO_DISCOVERY=false`)
- ⚠️ 서명 인증서가 없어서 처음 실행 시 Windows SmartScreen 경고("추가 정보 → 실행")가 뜰 수 있음 (정상)

### 로컬에서 빌드 (Windows / WSL / macOS)
```bash
python3 fishing-game/tools/build_v3.py                 # → miniapps/fishing-island-v3/index.html
cd fishing-game/desktop
npm install
npm run prepare-web                                     # web/index.html · build/icon.png 복사
npm start                                               # 개발 실행 (electron .)
npm run dist                                            # Windows x64 exe 빌드 (Windows 에서 실행)
```

### 서버 주소 설정 (`config.json` / 환경변수)
우선순위: **환경변수 > 사용자 config(`%APPDATA%\모여라 낚시의 섬\config.json` — 첫 실행 시 생성) > 번들 `config.json` > 기본값**

| 키 / 환경변수 | 설명 |
|---|---|
| `serverUrl` / `FISHING_SERVER_URL` | 멀티 서버 WS 주소 (예: `wss://<서비스>.onrender.com/ws`) |
| `healthUrl` / `FISHING_HEALTH_URL` | `/health` 주소 (비우면 serverUrl 에서 자동 유추) |
| `useLocalServer` / `FISHING_LOCAL_SERVER=1` | `true` 면 `ws://127.0.0.1:<localServerPort>/ws` 로 접속 (로컬 테스트) |
| `autoStartLocalServer` | 개발용: 소스 트리에서 실행 중일 때 `../server/server.js` 를 함께 띄움 |
| `webFile` / `FISHING_WEB_FILE` | 게임 HTML 경로 (기본 `web/index.html`, 없으면 `miniapps/fishing-island-v3/index.html` 폴백) |
| `devTools` / `FISHING_DEVTOOLS=1` | 개발자도구(F12) 허용 |

- 렌더러에는 `preload.js` 가 `window.fishingDesktop = { isDesktop, serverUrl, healthUrl, pingServer(), quit(), toggleFullscreen() }` 를 노출하고, `loadFile` 쿼리스트링으로도 `?server=…&health=…&desktop=1` 을 넘긴다
- `client-net.js` 는 `window.fishingDesktop.serverUrl` 을 자동으로 사용한다

---

## 6) 테스트 (`npm test`)

`test_multi.js` 는 임시 데이터 폴더 · 임시 포트로 서버를 띄우고 `client-net.js`(+`ws` 주입)로 두 클라이언트를 붙여 아래를 검증한 뒤 서버를 우아하게 종료합니다 (종료 후 살아 있는 프로세스 없음).

1. 서버 기동 + `GET /health` (maxPlayers 16 · 4개 섬 · 104종)
2. 희야·친구 입장 + 세션 토큰 발급 + **토큰 없는 닉네임 도용 차단** + 올바른 토큰 재접속(연결 교체 4001)
3. 이동 동기화 · 외형(look) 동기화
4. 말풍선 채팅(48자 클램프) · 채팅 레이트 리밋
5. 자랑 물고기(showoff) 브로드캐스트
6. 섬 이동(방 분리) → **다른 섬에 있는 친구도 전설 포획 전체 알림 수신** + 도감 즉시 저장(디스크 확인) + 일반 어종은 거부
7. 실시간 낚시 대회: 시작→참가→리더보드→종료→상금 코인 지급(서버·클라 세이브 확인)
8. 1:1 거래: 요청→수락→에스크로 제안→잘못된 제안 거부→확정→**제안 변경 시 확정 자동 해제**→양쪽 확정→원자적 교환(코인·물고기·미끼·낚싯대) + 디스크 저장
9. 거래 중 연결 끊김 → **양쪽 에스크로 100% 복귀** + 상대에게 `trade_cancel(disconnect)` + 디스크 저장
10. 정원 초과 거부 (`maxPlayers=2` 소형 인스턴스에 3번째 → `SERVER_FULL`)
11. 우아한 종료 후 파일 확인

최근 실행 결과: **24/24 PASS · `TEST_OK`** (자세한 출력은 실행해서 확인)

---

## 7) 설계상의 한계 · 주의

- **신뢰 모델**: 낚시 확률·미니게임·상점 계산은 v3 클라이언트에서 일어나고 서버는 `save_now` 로 올라온 값을 **스키마·범위·어종 테이블 기준으로 검증·정규화**하는 구조다 (완전한 서버 권위 시뮬레이션은 아님). 등급·어종 이름·크기 범위·악세사리 id·가방 칸 수 등은 서버가 강제한다.
- 전설 알림은 크기 범위와 간격만 검증한다 — 클라이언트 개조(치트)까지 막는 구조는 아니다.
- 무료 호스팅은 잠듦·임시 디스크 제약이 있다 (위 Render 항목 참고).
- `fish-data.js` 는 `v3-src/00_data.js` 에서 자동 생성 — 어종/악세사리/퀘스트 목록이 바뀌면 `npm run gen-data` 로 재생성.
- `v3-src/` 와 `miniapps/fishing-island-v3/index.html` 은 이 폴더에서 **건드리지 않는다**.
