// Renders build/mark.mjs to the PNG files the app and installers use. Run: npm run icons
import { writeFileSync } from 'node:fs';
import { app, BrowserWindow } from 'electron';
import { mark } from '../build/mark.mjs';

const small = (color, right, width) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="5 5 54 54">${mark({ left: color, right, width, gap: 2.5 })}</svg>`;
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <rect x="64" y="64" width="896" height="896" rx="208" fill="#131c28"/>
  <g transform="translate(128 128) scale(12)">${mark({ left: '#f6f1e9', right: '#35c9b6' })}</g></svg>`;

const files = [
  ['build/icon.png', icon, 1024],
  ['build/tray.png', small('#8d98a8', '#22b3a1', 8), 16],
  ['build/tray@2x.png', small('#8d98a8', '#22b3a1', 8), 32],
  ['build/trayTemplate.png', small('#000', '#000', 7), 18],
  ['build/trayTemplate@2x.png', small('#000', '#000', 7), 36],
];

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false });
  await window.loadURL('data:text/html,<title>icons</title>');
  for (const [path, svg, size] of files) {
    const url = await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = Object.assign(document.createElement('canvas'), { width: ${size}, height: ${size} });
        canvas.getContext('2d').drawImage(image, 0, 0, ${size}, ${size});
        resolve(canvas.toDataURL('image/png'));
      };
      image.onerror = () => reject(new Error('Could not draw ${path}'));
      image.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';
    })`);
    writeFileSync(path, Buffer.from(url.split(',')[1], 'base64'));
  }
  app.quit();
});
