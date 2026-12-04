// Genera todos los íconos de Mando desde un único SVG.
import sharp from 'sharp';
import fs from 'fs';
const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

// Glifo: una TV con el triángulo de "play" dentro.
const glyph = (s = 1, color = '#fff') => `
  <g transform="translate(512 512) scale(${s}) translate(-512 -512)">
    <rect x="196" y="226" width="632" height="452" rx="104" fill="none" stroke="${color}" stroke-width="64"/>
    <path d="M462 370 C462 346 488 332 508 345 L630 425 C649 437 649 465 630 477 L508 557 C488 570 462 556 462 532 Z" fill="${color}"/>
    <path d="M392 800 H632" stroke="${color}" stroke-width="64" stroke-linecap="round"/>
  </g>`;
const bg = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF9156"/><stop offset="1" stop-color="#FF5E3A"/></linearGradient></defs>`;
const full = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg}<rect width="1024" height="1024" rx="232" fill="url(#g)"/>${glyph(1)}</svg>`;
const square = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg}<rect width="1024" height="1024" fill="url(#g)"/>${glyph(1)}</svg>`;
const fg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${glyph(0.62)}</svg>`;
const bgOnly = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg}<rect width="1024" height="1024" fill="url(#g)"/></svg>`;
const tray = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg}<rect x="40" y="40" width="944" height="944" rx="240" fill="url(#g)"/>${glyph(1.08)}</svg>`;

const png = (svg, size, out) => { fs.mkdirSync(out.replace(/[\/][^\/]+$/, ''), { recursive: true }); return sharp(Buffer.from(svg)).resize(size, size).png().toFile(out); };

await png(full, 512, `${root}pc/assets/icon.png`);
await png(tray, 32, `${root}pc/assets/tray.png`);
await png(tray, 64, `${root}pc/assets/tray@2x.png`);
for (const s of [16, 32, 48, 128]) await png(full, s, `${root}extension/icons/${s}.png`);
await png(square, 1024, `${root}movil/assets/icon-only.png`);
await png(fg, 1024, `${root}movil/assets/icon-foreground.png`);
await png(bgOnly, 1024, `${root}movil/assets/icon-background.png`);
await png(full, 1024, `${root}movil/public/icon.png`);
fs.writeFileSync(`${root}movil/public/icon.svg`, full);
console.log('ok');
