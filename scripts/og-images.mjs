// Generates 1200×630 link-preview images into public/og/ (home.jpg + one per lesson).
// Needs Playwright with Chromium, so it runs locally, not in the Vercel build:
//   node scripts/og-images.mjs        (re-run after adding or renaming lessons, then commit public/og)
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { lessons } from './lessons.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = new URL('../public/og/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const LOGO = `<svg width="64" height="64" viewBox="0 0 64 64"><path d="M20 40c0 6 24 6 24 0" stroke="#f89820" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M26 30c-3-5 6-8 3-14M34 30c-3-5 6-8 3-14" stroke="#6db33f" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M44 36h3a4 4 0 0 1 0 8h-3" stroke="#f89820" stroke-width="3.5" fill="none"/></svg>`;

const card = ({ accent, eyebrow, title, sub, chips }) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&display=swap" rel="stylesheet">
<style>
  html,body{margin:0;width:1200px;height:630px;overflow:hidden;font-family:Inter,system-ui,sans-serif;color:#e6ebf1;
    background:radial-gradient(900px 500px at 15% 10%, color-mix(in srgb, ${accent} 22%, #121a24), #0b1016 70%)}
  .w{position:absolute;inset:0;padding:64px 72px;display:flex;flex-direction:column}
  .bar{position:absolute;left:0;top:0;bottom:0;width:14px;background:${accent}}
  .brand{display:flex;align-items:center;gap:16px;font-size:30px;font-weight:800}
  .brand b{color:#ffa538}
  .logo{width:72px;height:72px;border-radius:18px;background:#0f1720;display:grid;place-items:center;box-shadow:0 0 0 1px #2a3644}
  .eyebrow{margin-top:54px;font-size:28px;font-weight:700;color:${accent};letter-spacing:.01em}
  h1{margin:14px 0 0;font-size:${title.length > 60 ? 48 : title.length > 40 ? 54 : 70}px;line-height:1.08;font-weight:800;letter-spacing:-.02em;max-width:1040px}
  p{margin:22px 0 0;font-size:28px;line-height:1.4;color:#b8c3d1;max-width:1020px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .foot{margin-top:auto;display:flex;gap:14px;flex-wrap:wrap;align-items:center}
  .chip{border:1px solid #2f3c4c;background:#121922;border-radius:999px;padding:9px 20px;font-size:23px;font-weight:600}
  .chip i{font-style:normal;color:#ffa538}
  .foot{padding-right:300px}
  .url{position:absolute;right:72px;bottom:72px;font-size:24px;font-weight:600;color:#7ccb52}
</style></head><body><div class="bar"></div><div class="w">
  <div class="brand"><div class="logo">${LOGO}</div><span>The Java <b>Loom</b></span></div>
  <div class="eyebrow">${esc(eyebrow)}</div>
  <h1>${esc(title)}</h1>
  <p>${esc(sub)}</p>
  <div class="foot">${chips.map((c) => `<span class="chip">${c}</span>`).join('')}<span class="url">thejavaloom.vercel.app</span></div>
</div></body></html>`;

const all = lessons();
const questions = all.reduce((n, l) => n + l.questions, 0);
const jobs = [
  {
    file: 'home.jpg',
    html: card({
      accent: '#ffa538',
      eyebrow: 'Senior Java & Spring Boot interview prep',
      title: 'Learn it by breaking it.',
      sub: 'Leak memory, race threads, lose updates, start retry storms, drop requests mid-deploy — then explain why it broke.',
      chips: [`<i>${all.length}</i> playgrounds`, `<i>${questions}</i> senior Q&amp;As`, 'free · no sign-up'],
    }),
  },
  ...all.map((l) => ({
    file: `${l.slug}.jpg`,
    html: card({
      accent: l.track.accent,
      eyebrow: `${l.track.icon} ${l.track.title} · ${l.level}`,
      title: l.title,
      sub: l.summary,
      chips: ['🎛 interactive playground', `<i>${l.questions}</i> interview questions`],
    }),
  })),
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const j of jobs) {
  await page.setContent(j.html, { waitUntil: 'networkidle' });
  await page.screenshot({ path: OUT + j.file, type: 'jpeg', quality: 82 });
}
await browser.close();
console.log(`og-images: wrote ${jobs.length} images to public/og/`);
