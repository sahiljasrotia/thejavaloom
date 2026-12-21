#!/usr/bin/env node
/**
 * Export an animated explainer as a 1080p MP4 with burned-in subtitles, plus
 *   - <slug>.srt                  subtitles to upload to YouTube (or to turn captions on/off there)
 *   - <slug>-narration.txt        the script with timestamps (a transcript, or to record your own voice)
 * The voice-over from scripts/voice-explainer.ts (public/explainers/<slug>/voice.mp3) is added when present.
 *   - <slug>-youtube.txt          title, description and chapter list for YouTube
 *
 * Usage:  npm run build && npm run render:video <slug> [<slug> ...] [--fps 30] [--workers 3] [--no-burn]
 *         npm run render:video -- --all      every video that has a voice track
 * Needs:  ffmpeg on PATH, and Playwright with Chromium (npm i -D playwright && npx playwright install chromium).
 * Output: exports/  (git-ignored)
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const valueFlags = ['--fps', '--workers', '--url'];
const named = args.filter((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]));
// several videos (or --all: every video with a voice track): render them one after another
if (named.length > 1 || args.includes('--all')) {
  const { readdirSync } = await import('node:fs');
  const list = args.includes('--all') ? readdirSync('src/explainers/voice').filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : named;
  const rest = args.filter((a) => a !== '--all' && !named.includes(a));
  for (const s of list) {
    console.log(`\n=== ${s} ===`);
    const code = await new Promise((res) => spawn(process.execPath, [process.argv[1], s, ...rest], { stdio: 'inherit' }).on('close', res));
    if (code !== 0) process.exit(code);
  }
  process.exit(0);
}
const slug = named[0];
if (!slug) {
  console.error('usage: node scripts/render-explainer.mjs <slug> [<slug> ...] | --all  [--fps 30] [--workers 3] [--no-burn] [--url http://localhost:4173]');
  process.exit(1);
}
const FPS = Number(opt('fps', 30));
const WORKERS = Math.max(1, Number(opt('workers', 3)));
const BURN = !args.includes('--no-burn');
const OUT = resolve('exports');
const PORT = 4179;

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright not found. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

/* ---------- serve dist/ unless a URL was given ---------- */
let server;
let base = opt('url');
if (!base) {
  if (!existsSync('dist/index.html')) {
    console.error('dist/ is missing: run `npm run build` first (or pass --url).');
    process.exit(1);
  }
  server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
  base = `http://localhost:${PORT}`;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}
const stop = () => server?.kill();
process.on('exit', stop);
process.on('SIGINT', () => process.exit(130));

const pageUrl = `${base}/watch/${slug}?render=1&scale=1.5${BURN ? '' : '&burn=0'}`;

async function openStage(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(pageUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__explainer, null, { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/* ---------- helpers ---------- */
const pad = (n, w = 2) => String(n).padStart(w, '0');
const srtTime = (s) => {
  const ms = Math.round(s * 1000);
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};
const clock = (s) => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
const plain = (t) => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/`([^`]+)`/g, '$1');

/** render frames [from, to) into one MP4 part */
async function renderPart(browser, from, to, file, onFrame) {
  const page = await openStage(browser);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS), file], { stdio: ['pipe', 'ignore', 'inherit'] });
  const closed = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited ${c}`)))));
  for (let f = from; f < to; f++) {
    await page.evaluate((t) => window.__explainer.seek(t), f / FPS);
    const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
    onFrame();
  }
  ff.stdin.end();
  await closed;
  await page.close();
}

/* ---------- main ---------- */
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const probe = await openStage(browser);
const info = await probe.evaluate(() => ({
  duration: window.__explainer.duration,
  captions: window.__explainer.captions,
  chapters: window.__explainer.chapters,
  title: document.title,
}));
await probe.close();

/* subtitles, narration script, YouTube text */
writeFileSync(join(OUT, `${slug}.srt`), info.captions.map((c, i) => `${i + 1}\n${srtTime(c.from)} --> ${srtTime(c.to)}\n${plain(c.text)}\n`).join('\n'));
let narration = `Voice-over script: ${slug}\nRead each line when its timestamp comes up. Total length ${clock(info.duration)}.\n`;
let ci = 0;
for (const c of info.captions) {
  while (ci < info.chapters.length && info.chapters[ci].at <= c.from + 0.01) {
    narration += `\n## ${pad(ci + 1)} · ${info.chapters[ci].title}  (${clock(info.chapters[ci].at)})\n\n`;
    ci++;
  }
  narration += `[${clock(c.from)}]  ${plain(c.text)}\n`;
}
writeFileSync(join(OUT, `${slug}-narration.txt`), narration);
const chapterList = info.chapters.map((c) => `${clock(c.at)} ${c.title}`).join('\n');
writeFileSync(
  join(OUT, `${slug}-youtube.txt`),
  `${info.chapters[0].title}, explained from zero | The Java Loom\n\n` +
    `An animated, beginner-friendly walkthrough. Try the interactive version: https://thejavaloom.vercel.app/topic/${slug}\n\n` +
    `Chapters\n${chapterList}\n`,
);

/* frames → MP4 parts → one file */
const total = Math.ceil(info.duration * FPS);
const per = Math.ceil(total / WORKERS);
let done = 0;
const t0 = Date.now();
const tick = setInterval(() => {
  const pct = (done / total) * 100;
  const eta = done ? ((Date.now() - t0) / done) * (total - done) / 1000 : 0;
  process.stdout.write(`\r  ${done}/${total} frames  ${pct.toFixed(1)}%  ~${Math.ceil(eta / 60)} min left   `);
}, 1000);
console.log(`Rendering ${slug}: ${clock(info.duration)} at ${FPS} fps (${total} frames, ${WORKERS} workers)`);
const parts = [];
await Promise.all(
  Array.from({ length: WORKERS }, (_, w) => {
    const from = w * per;
    const to = Math.min(total, from + per);
    const file = join(OUT, `.${slug}.part${w}.mp4`);
    parts.push(file);
    return from < to ? renderPart(browser, from, to, file, () => done++) : Promise.resolve();
  }),
);
clearInterval(tick);
await browser.close();

const list = join(OUT, `.${slug}.parts.txt`);
writeFileSync(list, parts.filter(existsSync).map((p) => `file '${p}'`).join('\n'));
const mp4 = join(OUT, `${slug}.mp4`);
const voiceFile = existsSync(join('public', 'explainers', slug, 'voice.mp3')) ? join('public', 'explainers', slug, 'voice.mp3') : null;
console.log(voiceFile ? `\nAdding voice-over from ${voiceFile}` : '\nNo voice-over found (npm run voice:video): the MP4 will be silent.');
await new Promise((res, rej) => {
  // add the recorded voice-over (scripts/voice-explainer.ts) when there is one
  const audio = voiceFile ? ['-i', voiceFile, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k'] : ['-c', 'copy'];
  const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...audio, '-movflags', '+faststart', mp4], { stdio: 'inherit' });
  p.on('close', (c) => (c === 0 ? res() : rej(new Error(`concat failed (${c})`))));
});
for (const p of [...parts, list]) rmSync(p, { force: true });

console.log(`\n\nDone in ${Math.round((Date.now() - t0) / 1000)} s:`);
for (const f of [`${slug}.mp4`, `${slug}.srt`, `${slug}-narration.txt`, `${slug}-youtube.txt`]) console.log('  exports/' + f);
stop();
process.exit(0);
