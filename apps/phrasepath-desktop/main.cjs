'use strict';
const { app, BrowserWindow, Menu, shell, session, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { APP_URL, APP_ORIGIN, PARTITION, inside, outside, locationRequest, microphoneRequest, microphoneCheck } = require('./policy.cjs');
const smoke = process.argv.includes('--phrasepath-smoke-test');
// Packaged launch checks always use a disposable profile, never a learner's session or locations.
if (smoke) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'phrasepath-desktop-smoke-')));
app.setAppUserModelId('com.lwliann.phrasepath.desktop');
const grants = new Set();
const microphoneGrants = new Set();
function openOutside(raw) { const url = outside(raw); if (url) void shell.openExternal(url); }
function secureContents(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (inside(url)) { void contents.loadURL(url); return { action: 'deny' }; }
    openOutside(url); return { action: 'deny' };
  });
  const guard = (event, url) => { if (!inside(url)) { event.preventDefault(); openOutside(url); } };
  contents.on('will-navigate', guard);
  contents.on('will-redirect', guard);
  contents.on('will-attach-webview', event => event.preventDefault());
  contents.on('destroyed', () => { grants.delete(contents.id); microphoneGrants.delete(contents.id); });
}
function createWindow() {
  const window = new BrowserWindow({
    width: 1360, height: 900, minWidth: 760, minHeight: 580,
    title: 'PhrasePath', icon: path.join(__dirname, 'build/icon.png'),
    backgroundColor: '#f5f3ec', show: false,
    webPreferences: { partition: PARTITION, nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true }
  });
  window.once('ready-to-show', () => window.show());
  window.webContents.on('did-fail-load', (_event, code, _description, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && inside(url)) void window.loadFile(path.join(__dirname, 'offline.html'));
  });
  if (smoke) {
    const timer = setTimeout(() => app.exit(1), 30000);
    window.webContents.once('did-finish-load', async () => {
      try {
        const prefs = window.webContents.getLastWebPreferences();
        if (prefs.nodeIntegration || !prefs.contextIsolation || !prefs.sandbox || !prefs.webSecurity) throw Error('Unsafe renderer settings');
        const isolated = await window.webContents.executeJavaScript('typeof require === "undefined" && typeof process === "undefined"');
        if (!isolated || app.getVersion() !== '0.1.0-test.2') throw Error('Packaged identity or isolation mismatch');
        console.log('PASS packaged Windows launch, version and isolated renderer');
        clearTimeout(timer); app.exit(0);
      } catch (error) { console.error(error.message); app.exit(1); }
    });
    void window.loadFile(path.join(__dirname, 'offline.html'));
  } else void window.loadURL(APP_URL);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.on('web-contents-created', (_event, contents) => secureContents(contents));
  app.whenReady().then(() => {
    const profile = session.fromPartition(PARTITION);
    profile.setPermissionCheckHandler((contents, permission, origin, details) =>
      (locationRequest(contents, permission, { ...details, requestingUrl: details?.requestingUrl || origin }) && grants.has(contents.id)) ||
      (microphoneCheck(contents, permission, { ...details, requestingUrl: details?.requestingUrl || origin }) && microphoneGrants.has(contents.id)));
    profile.setPermissionRequestHandler(async (contents, permission, callback, details) => {
      if (microphoneRequest(contents, permission, details)) {
        const owner = BrowserWindow.fromWebContents(contents);
        if (!owner) return callback(false);
        try {
          const { response } = await dialog.showMessageBox(owner, {
            type: 'question', title: 'PhrasePath microphone', message: 'Allow live conversation transcription and translation?',
            detail: 'Microphone audio is streamed to Microsoft Azure. No audio recording is saved. Completed text and translations are saved privately to the selected trip location. Camera and screen capture are not requested.',
            buttons: ['Allow for this window', 'Do not allow'], defaultId: 1, cancelId: 1
          });
          const allowed = response === 0 && microphoneRequest(contents, permission, details);
          if (allowed) microphoneGrants.add(contents.id);
          callback(allowed);
        } catch { callback(false); }
        return;
      }
      if (!locationRequest(contents, permission, details)) return callback(false);
      const owner = BrowserWindow.fromWebContents(contents);
      if (!owner) return callback(false);
      try {
        const { response } = await dialog.showMessageBox(owner, {
          type: 'question', title: 'PhrasePath location', message: 'Allow PhrasePath to use this PC’s location?',
          detail: 'Your device and Windows Location settings determine availability and accuracy. Keep the app open to record. Closing it stops location capture.',
          buttons: ['Allow for this window', 'Do not allow'], defaultId: 1, cancelId: 1
        });
        const allowed = response === 0 && locationRequest(contents, permission, details);
        if (allowed) grants.add(contents.id);
        callback(allowed);
      } catch { callback(false); }
    });
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'PhrasePath', submenu: [
        { label: 'My trips', click: () => { const w = BrowserWindow.getFocusedWindow(); if (w) void w.loadURL(APP_URL); } },
        { label: 'Sign in with an email code', click: () => { const w = BrowserWindow.getFocusedWindow(); if (w) void w.loadURL(APP_ORIGIN + '/login?redirect=%2Fphrasepath'); } },
        { label: 'Open in browser', click: () => void shell.openExternal(APP_URL) },
        { label: 'Stop allowing location', click: () => { grants.clear(); const w = BrowserWindow.getFocusedWindow(); if (w) w.reload(); } },
        { label: 'Stop allowing microphone', click: () => { microphoneGrants.clear(); const w = BrowserWindow.getFocusedWindow(); if (w) w.reload(); } },
        { type: 'separator' }, { role: 'quit' }
      ] }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }
    ]));
    createWindow();
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on('window-all-closed', () => app.quit());
}
