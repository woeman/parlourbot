// Usage: node scripts/shot.mjs <url-hash> <out.png> [width] [height]
// Serves dist/ via vite preview (must be running on 4173) and screenshots with a seeded profile.
const { chromium } = require('playwright');
(async () => {
const [hash = '', out = 'shot.png', w = '390', h = '844'] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto('http://localhost:4173/');
await page.evaluate(() => {
  if (!localStorage.getItem('pb:profiles')) {
    localStorage.setItem('pb:profiles', JSON.stringify([{ id: 'will', name: 'Will', avatar: 0, colour: '#2b4c7e', createdAt: 0 }]));
    localStorage.setItem('pb:activeProfile', JSON.stringify('will'));
  }
});
await page.goto('http://localhost:4173/#/' + hash);
await page.reload();
await page.waitForTimeout(800);
await page.screenshot({ path: out, fullPage: false });
if (errors.length) console.log('ERRORS:\n' + errors.filter(e=>!e.includes('404')&&!e.includes('Failed to load resource')).join('\n'));
await browser.close();
})();
