'use strict';
const { app, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.whenReady().then(() => {
  const svg = fs.readFileSync(path.join(__dirname, '../../assets/phrasepath-notes-icon.svg'), 'utf8');
  const embedded = svg.match(/data:image\/webp;base64,([A-Za-z0-9+/=]+)/);
  if (!embedded) throw Error('The existing PhrasePath icon is missing');
  const icon = nativeImage.createFromBuffer(Buffer.from(embedded[1], 'base64'));
  if (icon.isEmpty()) throw Error('The existing PhrasePath icon could not be read');
  fs.mkdirSync(path.join(__dirname, 'build'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'build/icon.png'), icon.resize({ width: 512, height: 512 }).toPNG());
  app.quit();
}).catch(error => { console.error(error.message); app.exit(1); });
