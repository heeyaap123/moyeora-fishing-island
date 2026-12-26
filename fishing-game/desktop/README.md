# 모여라 낚시의 섬 — PC(Windows) 데스크톱 래퍼 (`fishing-game/desktop`)

Electron 최소 래퍼로, 단일 HTML 빌드(`miniapps/fishing-island-v3/index.html`)를 그대로 담아
Windows `.exe`(portable + NSIS 설치본)로 패키징합니다. 자세한 배포·빌드 설명은
[`../server/README.md`](../server/README.md) 5장을 참고하세요.

| 파일 | 역할 |
|---|---|
| `main.js` | Electron 메인: 설정 로드(env > 사용자 config > 번들 config.json) · 창 생성 · F11 전체 화면 · 외부 링크 차단 · `/health` 핑(잠듦 해제) · 개발용 로컬 서버 자동 기동 |
| `preload.js` | `window.fishingDesktop = { isDesktop, serverUrl, healthUrl, pingServer(), quit(), toggleFullscreen() }` 노출 (contextIsolation) |
| `config.json` | 기본 서버 주소(`serverUrl`: `wss://moyeora-fishing-island.onrender.com/ws`) · 창 크기 · webFile |
| `scripts/prepare-web.js` | `web/index.html` · `build/icon.png` 준비 |
| `build/icon.ico` / `build/icon.png` | 승인 아이콘 `fishing-game/art/app-icon.png` 에서 생성 (16~256px 멀티 사이즈 ICO) |
| `package.json` | electron-builder 설정: `portable` + `nsis`(x64), 아이콘, 산출물 이름 |

## 순서
```bash
python3 fishing-game/tools/build_v3.py          # 1) 단일 HTML 빌드 (v6 작업 완료 후!)
cd fishing-game/desktop
npm install                                      # 2) electron · electron-builder
npm run prepare-web                              # 3) web/index.html + 아이콘 준비
npm start                                        # 4) 개발 실행
npm run dist                                     # 5) dist/*.exe 빌드 (Windows 권장)
```
GitHub Actions 로는 저장소 루트의 `.github/workflows/build-windows.yml` 을 쓰면 한 번에 빌드됩니다.

## 로컬 서버로 테스트할 때
```bash
# 터미널 1
cd fishing-game/server && npm install && npm start        # http://localhost:8080/health

# 터미널 2 (로컬 서버 주소로 앱 실행)
cd fishing-game/desktop
FISHING_LOCAL_SERVER=1 npm start        # Windows PowerShell: $env:FISHING_LOCAL_SERVER="1"; npm start
# 또는 config.json 의 useLocalServer 를 true 로
```
