'use strict';
/* ============================================================
   모여라 낚시의 섬 — Electron 메인 프로세스 (Windows .exe 래퍼)
   · 단일 HTML 빌드(miniapps/fishing-island-v3/index.html → web/index.html)를 로드
   · 서버 주소는 우선순위대로 결정:
       환경변수 FISHING_SERVER_URL  >  사용자 config(유저데이터/config.json)
       >  번들 config.json  >  기본값
   · 렌더러에는 preload(contextBridge)로 window.fishingDesktop 을 노출:
       { isDesktop, serverUrl, healthUrl, pingServer(), quit(), toggleFullscreen() }
     + URL 쿼리스트링(?server=wss://…&health=https://…&desktop=1)으로도 전달
   · 아이콘: build/icon.ico (fishing-game/art/app-icon.png 에서 생성)
   ============================================================ */
const { app, BrowserWindow, Menu, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');

const APP_NAME = '모여라 낚시의 섬';
const DEFAULTS = {
  serverUrl: 'wss://moyeora-fishing-island.onrender.com/ws',
  healthUrl: '',                       // 비어 있으면 serverUrl 에서 자동 유추 (wss→https, /ws→/health)
  useLocalServer: false,
  localServerPort: 8080,
  autoStartLocalServer: false,         // 소스 트리에서 실행할 때만: ../server/server.js 를 함께 띄움 (개발 편의)
  webFile: 'web/index.html',
  width: 1280,
  height: 800,
  minWidth: 960,
  minHeight: 600,
  fullscreen: false,
  devTools: false,
  wakeTimeoutMs: 75000,                // Render 무료 티어 잠듦 해제 대기 (헬스 핑)
};

let mainWindow = null;
let localServerChild = null;
let CONFIG = null;

/* ---------------- 설정 읽기 ---------------- */
function readJsonSafe(file) {
  try {
    if (!fs.existsSync(file)) return null;
    const o = JSON.parse(fs.readFileSync(file, 'utf8'));
    return (o && typeof o === 'object') ? o : null;
  } catch (e) { return null; }
}

function loadConfig() {
  const userCfgPath = path.join(app.getPath('userData'), 'config.json');
  const bundledPath = app.isPackaged ? path.join(process.resourcesPath, 'config.json') : path.join(__dirname, 'config.json');
  const cfg = Object.assign({},
    DEFAULTS,
    readJsonSafe(bundledPath) || {},
    readJsonSafe(userCfgPath) || {},
  );
  // 환경변수 최우선
  if (process.env.FISHING_SERVER_URL) cfg.serverUrl = process.env.FISHING_SERVER_URL;
  if (process.env.FISHING_HEALTH_URL) cfg.healthUrl = process.env.FISHING_HEALTH_URL;
  if (process.env.FISHING_WEB_FILE) cfg.webFile = process.env.FISHING_WEB_FILE;
  if (process.env.FISHING_DEVTOOLS === '1') cfg.devTools = true;
  if (process.env.FISHING_LOCAL_SERVER === '1') cfg.useLocalServer = true;
  if (process.env.FISHING_PORT) cfg.localServerPort = Number(process.env.FISHING_PORT) || cfg.localServerPort;

  if (cfg.useLocalServer) {
    cfg.serverUrl = `ws://127.0.0.1:${cfg.localServerPort}/ws`;
    cfg.healthUrl = `http://127.0.0.1:${cfg.localServerPort}/health`;
  }
  if (!cfg.healthUrl) cfg.healthUrl = deriveHealthUrl(cfg.serverUrl);
  // 첫 실행 시 사용자 config 사본을 만들어 두면 설치 후에도 주소를 바꿀 수 있음
  try { if (!fs.existsSync(userCfgPath)) fs.writeFileSync(userCfgPath, JSON.stringify(cfg, null, 2), 'utf8'); } catch (e) { }
  return cfg;
}

function deriveHealthUrl(serverUrl) {
  try {
    const u = new URL(serverUrl);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    u.pathname = '/health';
    u.search = '';
    return u.toString();
  } catch (e) { return ''; }
}

/* ---------------- 게임 HTML 찾기 ---------------- */
function resolveWebFile() {
  const candidates = [];
  const add = (p) => { if (p && !candidates.includes(p)) candidates.push(p); };
  if (CONFIG.webFile) {
    add(path.isAbsolute(CONFIG.webFile) ? CONFIG.webFile : path.join(__dirname, CONFIG.webFile));
    if (app.isPackaged) add(path.join(process.resourcesPath, CONFIG.webFile));
  }
  add(path.join(__dirname, 'web', 'index.html'));
  if (app.isPackaged) add(path.join(process.resourcesPath, 'web', 'index.html'));
  // 개발(소스 트리) 폴백: build_v3.py 산출물
  add(path.join(__dirname, '..', '..', 'miniapps', 'fishing-island-v3', 'index.html'));
  add(path.join(__dirname, '..', '..', 'fishing-game', 'web', 'index.html'));
  for (const p of candidates) { try { if (fs.existsSync(p)) return p; } catch (e) { } }
  return null;
}

function missingBuildPage() {
  const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><title>${APP_NAME}</title>
  <body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;background:#123c4e;color:#fff6d8;font-family:'맑은 고딕',sans-serif;text-align:center">
  <div><h1 style="font-size:28px">🎣 ${APP_NAME}</h1>
  <p>게임 HTML 빌드를 찾지 못했어요.</p>
  <p style="opacity:.85">프로젝트 폴더에서 아래 두 명령을 실행한 뒤 다시 시작해 주세요.</p>
  <pre style="background:#0c2a37;padding:14px 20px;border-radius:10px;display:inline-block;text-align:left">python fishing-game/tools/build_v3.py\ncd fishing-game/desktop &amp;&amp; npm run prepare-web</pre></div></body></html>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

/* ---------------- 개발용 로컬 서버 자동 기동 ---------------- */
function maybeStartLocalServer() {
  if (!CONFIG.useLocalServer || !CONFIG.autoStartLocalServer) return;
  const serverJs = path.join(__dirname, '..', 'server', 'server.js');
  if (!fs.existsSync(serverJs)) return;
  try {
    localServerChild = spawn(process.execPath, [serverJs], {
      env: Object.assign({}, process.env, {
        ELECTRON_RUN_AS_NODE: '1',
        PORT: String(CONFIG.localServerPort),
        HOST: '127.0.0.1',
        DATA_DIR: path.join(app.getPath('userData'), 'server-data'),
      }),
      stdio: 'ignore',
      windowsHide: true,
    });
    localServerChild.on('exit', () => { localServerChild = null; });
  } catch (e) { localServerChild = null; }
}

function stopLocalServer() {
  if (!localServerChild) return;
  try { localServerChild.kill(); } catch (e) { }
  localServerChild = null;
}

/* ---------------- 헬스 핑 (Render 무료 티어 잠듦 해제) ---------------- */
function pingHealth(url, timeoutMs) {
  return new Promise((resolve) => {
    if (!url) return resolve({ ok: false, error: 'no_health_url' });
    const t0 = Date.now();
    let settled = false;
    const done = (r) => { if (!settled) { settled = true; resolve(Object.assign({ ms: Date.now() - t0 }, r)); } };
    let req;
    try {
      const mod = url.startsWith('https') ? https : http;
      req = mod.get(url, { timeout: timeoutMs || 10000 }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { body += c; });
        res.on('end', () => {
          try { done({ ok: res.statusCode === 200, status: res.statusCode, body: JSON.parse(body) }); }
          catch (e) { done({ ok: res.statusCode === 200, status: res.statusCode }); }
        });
      });
      req.on('timeout', () => { try { req.destroy(); } catch (e) { } done({ ok: false, error: 'timeout' }); });
      req.on('error', (err) => done({ ok: false, error: err.message }));
    } catch (e) { done({ ok: false, error: e.message }); }
  });
}

/* ---------------- 창 생성 ---------------- */
function createWindow() {
  const iconPng = path.join(__dirname, 'build', 'icon.png');
  const iconIco = path.join(__dirname, 'build', 'icon.ico');
  const icon = process.platform === 'win32' ? (fs.existsSync(iconIco) ? iconIco : iconPng) : (fs.existsSync(iconPng) ? iconPng : iconIco);

  mainWindow = new BrowserWindow({
    width: CONFIG.width, height: CONFIG.height,
    minWidth: CONFIG.minWidth, minHeight: CONFIG.minHeight,
    backgroundColor: '#123c4e',
    title: APP_NAME,
    icon: icon,
    show: false,
    autoHideMenuBar: true,
    fullscreen: !!CONFIG.fullscreen,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      devTools: !!CONFIG.devTools,
    },
  });
  Menu.setApplicationMenu(null);

  const webFile = resolveWebFile();
  if (!webFile) {
    mainWindow.loadURL(missingBuildPage());
  } else {
    mainWindow.loadFile(webFile, {
      query: { server: CONFIG.serverUrl, health: CONFIG.healthUrl, desktop: '1', v: app.getVersion() },
    }).catch(() => { mainWindow.loadURL(missingBuildPage()); });
  }

  mainWindow.once('ready-to-show', () => { mainWindow.show(); });
  mainWindow.on('closed', () => { mainWindow = null; });

  // 외부 링크는 기본 브라우저로만 열고, 창이 다른 주소로 이동하지 않게 막는다
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (ev, url) => {
    if (url.startsWith('file://') || url.startsWith('data:text/html')) return;
    ev.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });

  // F11 전체 화면 · F12 개발자도구(허용 시) · Ctrl+Shift+I
  mainWindow.webContents.on('before-input-event', (ev, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { mainWindow.setFullScreen(!mainWindow.isFullScreen()); ev.preventDefault(); }
    if ((input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) && CONFIG.devTools) {
      mainWindow.webContents.toggleDevTools(); ev.preventDefault();
    }
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    if (details && details.reason !== 'clean-exit') {
      dialog.showMessageBox(mainWindow, { type: 'warning', title: APP_NAME, message: '게임 화면이 예기치 않게 종료됐어요. 다시 실행해 주세요.' }).catch(() => { });
    }
  });
}

/* ---------------- IPC ---------------- */
function publicConfig() {
  return {
    isDesktop: true, appName: APP_NAME, version: app.getVersion(), platform: process.platform,
    serverUrl: CONFIG.serverUrl, healthUrl: CONFIG.healthUrl,
  };
}
ipcMain.on('fishing:get-config', (ev) => { ev.returnValue = publicConfig(); });
ipcMain.handle('fishing:ping-server', async (_ev, timeoutMs) => pingHealth(CONFIG.healthUrl, timeoutMs || 10000));
ipcMain.handle('fishing:quit', () => { app.quit(); return true; });
ipcMain.handle('fishing:toggle-fullscreen', () => {
  if (!mainWindow) return false;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
  return mainWindow.isFullScreen();
});

/* ---------------- 앱 수명주기 ---------------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.heeyaap.moyeora.fishingisland');
    CONFIG = loadConfig();
    maybeStartLocalServer();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('window-all-closed', () => {
    stopLocalServer();
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('before-quit', () => { stopLocalServer(); });
  process.on('exit', () => { stopLocalServer(); });
}
