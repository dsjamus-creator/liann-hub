'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '../../assets/phrasepath-notes-icon.svg'), 'utf8');
  const embedded = svg.match(/data:image\/webp;base64,([A-Za-z0-9+/=]+)/);
  if (!embedded) throw Error('The existing PhrasePath icon is missing');
  // Chromium decodes the embedded WebP on Windows; nativeImage only accepts a narrower set of formats.
  const window = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true } });
  await window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><img id="icon" src="data:image/webp;base64,' + embedded[1] + '">'));
  const png = await window.webContents.executeJavaScript(`(async () => {
    const image = document.getElementById('icon'); await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
    const scale = 512 / Math.min(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    canvas.getContext('2d').drawImage(image, (512 - width) / 2, (512 - height) / 2, width, height);
    return canvas.toDataURL('image/png');
  })()`);
  fs.mkdirSync(path.join(__dirname, 'build'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'build/icon.png'), Buffer.from(png.split(',')[1], 'base64'));
  window.destroy();
  app.quit();
}).catch(error => { console.error(error.message); app.exit(1); });
