// Renders the app icons from one drawing: a bumper plate seen face-on, its hub reading zero, as a scale does after "tare".
// Usage: NODE_PATH=<dir with playwright> node scripts/make-icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const plate = (scale, mono, ink = '#12263A', paper = '#FFF') => {
  const c = mono ? ['#000', '#000', '#000'] : ['#D1495B', '#1B4DE4', '#E9A23B'];
  // Three arcs: protein, carbs, fat.
  const arc = (from, to, color) => {
    const p = (a) => [512 + 300 * Math.cos(a), 512 + 300 * Math.sin(a)].join(',');
    const rad = (d) => ((d - 90) * Math.PI) / 180;
    return `<path d="M${p(rad(from))} A300,300 0 ${to - from > 180 ? 1 : 0} 1 ${p(rad(to))}" stroke="${color}" stroke-width="150" fill="none"/>`;
  };
  return `<g transform="translate(512 512) scale(${scale}) translate(-512 -512)">
    <circle cx="512" cy="512" r="430" fill="${mono ? 'none' : ink}" stroke="${ink}" stroke-width="${mono ? 40 : 0}"/>
    ${arc(4, 146, c[1])}${arc(154, 246, c[0])}${arc(254, 356, c[2])}
    <circle cx="512" cy="512" r="196" fill="${mono ? 'none' : paper}"/>
    <ellipse cx="512" cy="512" rx="62" ry="92" fill="none" stroke="${ink}" stroke-width="46"/></g>`;
};
const files = {
  'icon.png': [1024, '#E9EFF4', plate(0.86)],
  'android-icon-foreground.png': [1024, null, plate(0.62)],
  'android-icon-monochrome.png': [1024, null, plate(0.6, true)],
  'splash-icon.png': [1024, null, plate(1)],
  'splash-icon-dark.png': [1024, null, plate(1, false, '#F1F5F9', '#0E1721')],
  'favicon.png': [48, null, plate(1)],
};
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, [size, bg, art]] of Object.entries(files)) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}</style><svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : ''}${art}</svg>`);
  await page.screenshot({ path: new URL(`../assets/${name}`, import.meta.url).pathname, omitBackground: true });
}
await browser.close();
