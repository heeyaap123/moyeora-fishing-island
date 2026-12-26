# 모여라 낚시의 섬 — 1단계 `산호초 섬` Complete Edition (v3) · 소스 안내

> 100% 순수 HTML5 Canvas 2D + DOM UI · WebGL 0 · 외부 네트워크/CDN 0 · 승인 아트 전부 base64 인라인

## 빌드 파이프라인
```bash
# 1) 승인 아트(v2-stardew + v4-stardew-base) → 게임용 자산으로 가공
#    (컷아웃·슬라이싱·워크/물 마스크·가로등 전경·v4 캐릭터 5포즈 + 파트/존 라벨맵)
python3 fishing-game/tools/prep_v3_assets.py      # → fishing-game/v3-assets/*.png + meta.json + font.woff
#    (내부에서 tools/prep_v4_char.py 호출 — 승인 베이스 시트 컷아웃·정렬·물고기 제거·라벨맵)
#    v5: tools/prep_v5_outfits.py — 실제 도트 의상 시트 10장(of_*) + 헤어 변형 패치(hair_*) 정렬/생성 + meta.hair
python3 fishing-game/tools/prep_v5_outfits.py

# 2) v3-src + v3-assets → 단일 오프라인 HTML
python3 fishing-game/tools/build_v3.py            # → miniapps/fishing-island-v3/index.html (약 3.6MB, 단일 파일)

# 3) 헤드리스 Chromium 시각/기능 QA (스크린샷 + 체크 JSON)
PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/pw \
LD_LIBRARY_PATH=/workspace/.cache/syslibs/root/usr/lib/x86_64-linux-gnu:/workspace/.cache/syslibs/root/usr/lib/x86_64-linux-gnu/pulseaudio:/workspace/.cache/syslibs/root/lib/x86_64-linux-gnu \
python3 fishing-game/tools/qa_v5.py               # v5 의상/헤어/악세사리 실제 클릭·키 QA → fishing-game/v3-screenshots/v5-qa/*.png (10장)
python3 fishing-game/tools/qa_v4.py               # (구) v4 레이어드 리컬러 시절 QA → v3-screenshots/v4-qa/
python3 fishing-game/tools/qa_v3_fix.py           # (구) 레이어드 캐릭터 시절 QA → v3-screenshots/fix2/
```
`mini-app update` 는 메인 에이전트가 시각 QA 후 진행합니다 (빌드 스크립트는 실행하지 않음).

## 소스 구성 (`fishing-game/v3-src/`)
| 파일 | 내용 |
|---|---|
| `template.html` | DOM 골격 (타이틀 · 캐릭터 만들기 · HUD · 핫바 · 대화 · 미니게임 · 터치 조작 · 모달 루트) |
| `style.css` | NeoDunggeunmo(@font-face 인라인 WOFF) 기반 크림/우드 톤 UI, 데스크톱·모바일(390×844 / 844×390) 대응 |
| `00_data.js` | 어종 26종(등급·cm·kg·가격·시간/날씨/구역 가중치) · 미끼 4 · 낚싯대 4 · 악세사리 10 · 업적 10 · NPC 퀘스트 · 팔레트 · 키맵 · 상점/재활용 |
| `10_audio.js` | Web Audio 절차적 BGM(섬 테마·타이틀·전설 입질 웅장 테마) + SFX, BGM/SFX 개별 볼륨 |
| `20_assets.js` | 자산 로딩 · 워크/물 마스크 디코딩 · 물고기/낚싯대/미끼 스프라이트 그리기 도우미 |
| `25_char.js` | **v5 실제 도트 의상·헤어·모자·악세사리 풀 스왑 렌더러** — AI가 그린 5포즈 도트 시트를 통째로 갈아입힘(코드 덧칠·리컬러 0%). 의상 세트 5종(base 기본 속옷 · hoodie · sailor · overalls · tee, `of_{g}_{id}{p}.png`) · 헤어 3종(남 neat/spiky, 여 long/pony, `hair_*`) · 모자 3종(안 쓰기 · 밀짚모자 straw · 바가지 모자 bucket, `hat_*` — 머리 영역 패치 스왑) · 픽셀아트 악세사리(목걸이 6종=쇄골 아래 가슴 체인+펜던트, 팔찌 5종=손목 밴드+비즈, 3톤+#3A2218 외곽선) · 다리 픽셀 시프트 걷기 · UI 대기 미리보기(`chPreview`) |
| `30_world.js` | 맵 렌더(물결 반짝임·그림자·징검다리) · 밤 조명 · 날씨(맑음/비/안개/폭풍) · 개체/팔딱/보물상자/갈매기/이름표/말풍선 렌더 · 가로등 전경(`drawLampFg`, Y-sort) |
| `40_game.js` | 상태·저장(솔로/멀티 분리 슬롯, 30분 자동 저장) · 입력·이동 · 낚시 FSM · 미니게임 4종(타이밍/리듬/릴/황금해적) · 팔딱+갈매기 10초 · 보물상자 · 재활용 · 시간/날씨 · 퀘스트/업적 |
| `50_ui.js` | HUD·핫바·튜토리얼·NPC 대화(우측 초상화 액자+3지선다) · 채팅/이모트/말풍선 · 미니게임 UI · 토스트/배너 |
| `55_modals.js` | 가방&장비(4탭: 가방·장비 / 도감 x/104 / 퀘스트 / 업적) — 데스크톱은 투명 컷아웃 드리프트우드 프레임, 모바일은 같은 테마로 세로 스택(`invm-*`) · **장비 칸 6개(모자·상의·하의·신발 + 팔찌·목걸이) — 클릭하면 의상 세트/모자 퀵 피커, 악세사리는 `unlockedAcc` 가드** · 상점(낚싯대·가방·미끼) · 재활용 · 옷장(빨간 커튼, 360° 회전) · 설정 · 의상·헤어·모자 에디터(`renderDressUpEditor`) |
| `60_main.js` | 화면 전환 · 타이틀/캐릭터 생성 미리보기(대기 자세 + ◀▶ 360° 회전) · 월드 렌더 루프 · 커튼 오버레이 · 키보드/포인터/터치 바인딩 · 부팅 · QA 훅(`window.__g`) |

## 주요 동작 메모
- **타이틀**: 배경 위 중앙 로고(구름/하늘 컷아웃) + `새 게임 (솔로)` / `멀티 게임` / `설정` / `나가기` (세로 4버튼). 솔로 저장이 있으면 `이어하기`가 맨 위에 추가. 키 안내·기술 문구 없음. `나가기`는 `window.close()` 시도 후 앱에서는 "앱 상단 뒤로가기 버튼으로 나가 주세요" 안내.
- **저장 슬롯**: `moyeora-v3-save-solo` / `moyeora-v3-save-multi` 완전 분리, 설정은 `moyeora-v3-settings` 공용.
- **새 게임 → 캐릭터 만들기(필수)**: 닉네임(1~10자) + 성별·헤어(3종)·모자(3종: 안 쓰기 / 밀짚모자 / 바가지 모자)·의상 세트(5종: 기본 속옷 / 후드티 / 세일러 / 멜빵 / 반팔 티). 처음엔 **기본 속옷** 차림에서 시작하고, 의상 세트 칩을 누르면 머리부터 발끝까지 통째로 갈아입는다(이전 세트의 속옷·바지가 비쳐 보이지 않음). 미리보기는 **항상 대기 자세**, `◀ ▶` 로 정면→오른쪽→뒤→왼쪽 360° 회전. 닉네임은 머리 위 & 가방 스탯 패널에 상시 표시. (v2 레이어드 저장은 불러올 때 가장 가까운 의상 세트로 자동 변환)
- **가방 장비 칸 6개(데스크톱·모바일 동일)**: 캐릭터 미리보기 옆에 모자 · 상의 · 하의 · 신발 4칸 + 팔찌 · 목걸이 2칸. 모자/상의/하의/신발 칸을 누르면 퀵 피커가 열려 모자(안 쓰기·밀짚모자·바가지 모자) 또는 의상 세트를 골라 바로 갈아입을 수 있고, 팔찌·목걸이는 누를 때마다 보유(`unlockedAcc`) 악세사리로 교체된다(미보유는 토스트만).
- **미끼 재고**: 미끼는 `state.baitStock` 에만 저장(`[B 미끼]` 칸·개수 표시). 핫바 1~5칸은 낚은 물고기/쓰레기 전용 (스타터 키트를 받아도 1번 칸은 비어 있음). 예전 저장의 가방 속 미끼는 불러올 때 자동 이전.
- **악세사리 잠금**: `state.unlockedAcc`(업적 보상·등불 지기 보상)에 있는 팔찌/목걸이만 장착 가능. 빈 칸을 눌러도 장착되지 않고 토스트만 표시. 예전 저장의 과발동 '산호초 탐험가'는 어획 0이면 불러올 때 되돌림.
- **조작(기본)**: WASD 이동 · Shift 달리기 · F 통합 상호작용 · Space 캐스팅 · Tab 가방 · 1~5 자랑 · R 낚싯대 · Enter 채팅 · Esc 설정. 모두 설정에서 리맵/초기화 가능.
- **미끼 등급 확률(등급 우선)**: 기본 85/12/2.7/0.3(~22cm) · 중급 70/21/7.5/1.5(~50cm) · 고급 55/26/15/4(~100cm) · 황금 38/29/23/10(100cm+). 등급 결정 후 시간대(현실 1분=게임 10분, 06:00 시작, 밤 20:00~05:00)·날씨(10분마다 변화)·구역 가중치로 어종 선택.
- **물가 판정**: 물이 아닌 곳에 캐스팅하면 미끼 미소모 + "낚시가 불가능합니다".
- **보물상자**: 입질 시 0.5%, 코인 55% / 쓰레기 39.99% / 황금 미끼 5% / 황금 해적 낚싯대 0.01%, 10초 제한.
- **재활용**: 쓰레기 1→토큰 1, 토큰 2/6/18/55 → 기본×5 / 중급×3 / 고급×2 / 황금×1.
- **조수웅덩이(오른쪽 바위 지대)**: 부두 끝 → 보트 옆 여울·징검다리를 건너 도달. 처음 들어가면 비밀 장소 발견 + 업적.
- **가로등 충돌·Y-sort**: 부두 입구 가로등은 밑동 받침대(16×8px)만 충돌하고, 기둥·랜턴은 위쪽 돌길을 자유 통과. `SPR.lamp.sortY=377` 기준 Y-sort — 플레이어가 밑동보다 위(뒤)에 있으면 가로등 전경이 덮고, 아래(앞)면 플레이어가 덮는다.
- **QA 훅**: `?debug=1`, `?touch=1`, `window.__g` (startDemo / teleport / giveFish / openModal / openBagTab / startMinigame / enterWardrobe 등).

## 스크린샷 (`fishing-game/v3-screenshots/`)
`01-title` · `02-char-create` · `03-island-start` · `04-chat-bubble` · `05-npc-dialogue` · `06-showoff-2arms` · `07-inventory-ui` · `08-mobile-ad-minigame` · `09-wardrobe-curtain` + 보조 캡처(도감/퀘스트/업적/상점/재활용/설정/밤비/안개/모바일 등)


## v6 (2026-12-26) — 4개 섬 · 104어종 · 섬별 고유 NPC · 티어형 스탯 · 경제 밸런스
- 섬 4개: 산호초 섬(26종) / 열대 바다 섬(26종) / 안개 낀 바위섬(26종) / 신비로운 호수 섬(26종) — 섬마다 일반 17·희귀 5·레어 3·전설 1.
- 섬마다 고정 NPC 3명(민아 상점·꼬까 옷장·갈치 선장 배) + 고유 퀘스트 NPC(인간 2 + 섬 동물 1) + 섬별 히든 NPC 1명(발견 전에는 `???` / 숨김).
- 갈치 선장 배 표: 3,500G / 12,000G / 30,000G (구매 시 해당 섬 영구 잠금 해제). 도감 `도감 X/104` + 섬 필터(전체/산호초/열대/바위/호수).
- 낚싯대 7종(대나무·산호빛 유리섬유대·강철 릴·서리 탄소·황혼 별빛·황금 해적 + 기본 나무) — 섬 상점 티어별 판매, 능력치도 티어별로 상승.
- 스탯 티어: 1섬·쉬운 업적 = 소폭 / 2섬 → 3섬 → 4섬·하드 업적 = 대폭. `calcStats()` 가 luck·castSpeed·moveSpeed·sellBonus·gullGrace·pickupRange·stability 를 합산하고 실제 로직(등급/크기 확률, 대기 시간, 이동 px/s, 판매가, 팔딱 유예, 줍기 반경, 미니게임 판정)에 반영.
- 가방 장비 6칸(모자·상의·하의·신발·팔찌·목걸이)은 읽기 전용 표시 — 실제 파츠 도트(모자 패치 / 의상 부위 크롭 / 펜던트·팔찌 픽셀 아이콘)가 들어가고, 클릭하면 "꼬까 옷장에서 변경" 토스트만. 옷·모자·악세사리 변경은 꼬까 옷장에서만(악세사리 편집기 추가, `unlockedAcc` 엄격 가드).
- 미끼 엄격 게이트: `[B]` 칸에 장착된 미끼가 없거나 수량 0이면 캐스팅 불가(자동 장착 없음). 마지막 미끼 소진 시 자동 해제 + 빈 실루엣 표시.
- 경제 밸런스: 어종 판매가 섬·등급 표에 맞춰 재책정(약 40~50% 삭감 효과), 배 표·가방·낚싯대·미끼 대폭 인상, 기본 미끼 개당 15G 유지.
- 빌드: `python3 fishing-game/tools/build_v3.py` → `miniapps/fishing-island-v3/index.html` (~7.6 MB, 외부 URL 0, WebGL 0)
- QA: `python3 fishing-game/tools/qa_v6.py` → `fishing-game/v3-screenshots/v6-qa/` (스크린샷 01~11 + qa-summary.json, 모든 assert 통과)
- 에셋 재생성: `python3 fishing-game/tools/prep_v6_maps.py` → `prep_v6_assets.py` (maps·fish 78종·npc/portrait 12쌍·part 아이콘 24·rod 3종) → `build_v3.py`

## v7 (2026-12-26) — 실시간 멀티 연동 · 접속자/대회 · 1:1 안전 거래 · 전설 전체 알림
- 빌드: `build_v3.py` 가 `fishing-game/server/client-net.js`(25/25 테스트 통과 어댑터)를 번들 **맨 앞**에 함께 컴파일. 인라인 `<script>` 를 깨뜨리는 `</script` 문자열은 `\<\/script` 로 안전하게 이스케이프. 여전히 **외부 URL 0 · WebGL 0 · 단일 HTML(~7.7MB)**
- **솔로 vs 멀티 완전 분리**: `새 게임/이어하기`(slot `solo`)는 로컬 저장(`moyeora-v3-save-solo`)만 쓰고 WebSocket 을 **한 개도 열지 않는다**. `멀티 게임` 은 `FishingNet` 으로 서버 접속(`?server=` → `window.fishingDesktop.serverUrl` → 저장된 서버 주소 → 기본 `wss://moyeora-fishing-island.onrender.com/ws`)하고 서버 세이브(`welcome.save` → `applySaveToState`)만 사용한다(로컬 멀티 키에 쓰지 않음).
- **접속 실패 폴백**: 미니앱처럼 외부 WebSocket 이 막힌 환경에서는 오션 테마 안내 모달(`#merr`)로 “실시간 멀티는 PC `.exe` / 브라우저에서” 를 짧게 설명하고 `다시 시도 / 타이틀로 / 솔로로 즐기기` 를 제공.
- **월드 동기화**: `updatePlayer` → `netMoveSync()`(80ms 스로틀 어댑터) · `setHeld` → `net.showoff` · `sendBubble` → `net.chat` · `pickFlopped` 전설 → `net.legendAnnounce` + 대회 기록 자동 제출 · `travelToIsland` → `net.travelTo`(방 전환). `renderWorld` 가 같은 섬의 `net.others` 를 v5 도트 렌더러(`chBuildSpriteSet(look, acc)` — 25_char.js 공용 빌더)로 Y-sort 렌더 + 머리 위 닉네임 · 말풍선 · 자랑 물고기.
- **전설 전체 배너**: `legend_announce` 수신 시 상단 황금 배너 `[닉네임]님이 [어종] (XXcm · XXkg)을 낚았습니다!` — 4개 섬 어디에 있어도 표시.
- **저장**: 멀티의 💾 저장 버튼 · 30분 자동 저장 · 변경 후 1.5초 `queueSave` 는 모두 `net.saveNow(S)` → 성공 시 `서버에 저장됐어요!` (거래 중에는 서버가 `TRADE_ACTIVE` 로 거부 → 조용히 넘어감).
- **접속 2/16 배지**(멀티 전용 · `#hud-online`) 클릭 → **바다 친구들** 모달: `접속자` 탭(같은 섬 낚시꾼 닉네임·섬·`거래 신청`) / `낚시 대회` 탭(`대회 시작` 3·10·20분 · `참가/나가기` · 실시간 순위표 · 남은 시간 · 상금 300/150/50G).
- **1:1 안전 거래**: 받은 신청 팝업(`#trade-req` 수락/거절) → 좌우 2단 제안 창(코인 입력 · 가방 물고기/미끼/낚싯대 넣기·빼기 · 상대 제안 실시간 반영) → 서버가 양쪽 `confirm` 을 자동 해제하므로 한쪽이라도 항목을 바꾸면 두 사람 모두 재확인 → 양쪽 `거래 완료` → 원자적 교환(결과 카드) / `거래 취소` · 상대 연결 끊김 → `applyHoldingsToState` 로 **100% 복귀**. 거래창은 Esc·바깥 클릭으로 닫히지 않음.
- QA: `python3 fishing-game/tools/qa_v7.py` — 임시 로컬 서버 + Playwright 2컨텍스트 실시간 검증 → `fishing-game/v3-screenshots/v7-multi-qa/` (01~05 + `qa-summary.json` · `server-log.txt`)
