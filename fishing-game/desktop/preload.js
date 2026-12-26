'use strict';
/* ============================================================
   preload.js — contextBridge 로 window.fishingDesktop 노출
   (client-net.js 는 window.fishingDesktop.serverUrl 을 자동으로 사용)
   ============================================================ */
const { contextBridge, ipcRenderer } = require('electron');

const cfg = ipcRenderer.sendSync('fishing:get-config') || {};

contextBridge.exposeInMainWorld('fishingDesktop', {
  isDesktop: true,
  appName: cfg.appName || '모여라 낚시의 섬',
  version: cfg.version || '',
  platform: cfg.platform || process.platform,
  /** 멀티 서버 WebSocket 주소 (예: wss://moyeora-fishing-island.onrender.com/ws) */
  serverUrl: cfg.serverUrl || '',
  /** 서버 잠듦 해제용 헬스 체크 주소 */
  healthUrl: cfg.healthUrl || '',
  /** GET /health 핑 → { ok, status, ms, body } (Render 무료 티어 깨우기용) */
  pingServer: (timeoutMs) => ipcRenderer.invoke('fishing:ping-server', timeoutMs),
  /** PC 앱 즉시 종료 (타이틀 '나가기' 버튼에서 사용) */
  quit: () => ipcRenderer.invoke('fishing:quit'),
  toggleFullscreen: () => ipcRenderer.invoke('fishing:toggle-fullscreen'),
});
