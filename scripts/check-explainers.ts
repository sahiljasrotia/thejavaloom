/**
 * Lint every animated explainer (or the ones named): npm run check:video [slug ...]
 *
 *  - BOUNDS   an actor drawn off the stage or into the caption band at the bottom
 *  - OVERLAP  two labels/boxes partly covering each other for 0.6 s or more (one fully inside
 *             another, like a chip in a bucket, is fine)
 *  - FAST     a subtitle shown for less time than it takes to read (only matters without a voice track)
 *  - VOICE    the voice track is missing or out of date with the script
 *  - SYNC     the subtitle on screen is not the line being spoken at that moment
 *
 * Exits with code 1 if anything is found, so it can gate a build or CI step.
 */
import { allCaptions, captionAt, locate, SAFE_H, sample, scriptLines, STAGE_W, timeline, type Actor, type Props } from '../src/explainers/engine';
import { textWidth } from '../src/explainers/kit';
import { EXPLAINERS } from '../src/explainers/registry';

const only = process.argv.slice(2);
const slugs = only.length ? only : Object.keys(EXPLAINERS);
let problems = 0;
const report = (msg: string) => {
  problems++;
  console.log('  ' + msg);
};

type Rect = { x: number; y: number; w: number; h: number };

function rectOf(a: Actor, p: Props): Rect | null {
  switch (a.kind) {
    case 'arrow':
    case 'panel':
    case 'rule':
      return null;
    case 'chip':
      return { x: p.x, y: p.y, w: p.w, h: p.h || 44 };
    case 'emoji':
      return { x: p.x, y: p.y, w: p.w || p.size * 1.6, h: p.size * 1.25 + (p.sub ? 28 : 0) };
    case 'text': {
      // estimate the real text block: wrapped lines inside w, aligned left / centre / right
      const lines = p.text.split('\n');
      const widest = Math.max(...lines.map((l) => textWidth(l, p.size)));
      const tw = Math.min(p.w, widest);
      const rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil(textWidth(l, p.size) / p.w)), 0);
      const x = a.align === 'left' ? p.x : a.align === 'right' ? p.x + p.w - tw : p.x + (p.w - tw) / 2;
      return { x, y: p.y, w: tw, h: rows * p.size * 1.3 };
    }
    default:
      return { x: p.x, y: p.y, w: p.w, h: p.h };
  }
}

const inside = (a: Rect, b: Rect) => a.x >= b.x - 2 && a.y >= b.y - 2 && a.x + a.w <= b.x + b.w + 2 && a.y + a.h <= b.y + b.h + 2;
const overlap = (a: Rect, b: Rect) => {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 6 && oy > 6;
};

for (const slug of slugs) {
  const entry = EXPLAINERS[slug];
  if (!entry) {
    console.log(`${slug}: not in src/explainers/registry.ts`);
    problems++;
    continue;
  }
  const spec = (await entry.load()).default;
  const voice = (await entry.voice?.().catch(() => undefined))?.default;
  const tl = timeline(spec, voice);
  const mins = tl.duration / 60;
  console.log(`${slug}: ${spec.scenes.length} scenes, ${Math.floor(mins)}:${String(Math.round((mins % 1) * 60)).padStart(2, '0')}${tl.voice ? ' (voiced)' : ''}`);

  if (!voice) report('VOICE  no voice track yet: npm run voice:video ' + slug);
  else if (!tl.voice) report('VOICE  voice track is out of date with the script: npm run voice:video ' + slug);
  if (Math.round(entry.minutes) !== Math.round(tl.duration / 60) && tl.voice) report(`MINUTES registry says ${entry.minutes} min, video is ${Math.round(tl.duration / 60)} min`);

  {
    // the subtitle the player shows must be the line being spoken (or read) at every moment
    const caps = allCaptions(tl);
    let off = 0;
    for (let t = 0; t < tl.duration; t += 0.05) {
      const c = caps.find((x) => t >= x.from && t < x.to);
      if (!c) continue;
      const { index, frame } = locate(tl, t);
      if (captionAt(spec.scenes[index], frame) !== c.text) off += 0.05;
    }
    if (off > 0.1) report(`SYNC   subtitles disagree with the narration for ${off.toFixed(1)} s`);
  }

  const ids = new Set<string>();
  for (const s of spec.scenes) {
    if (ids.has(s.id)) report(`DUP    scene id "${s.id}" used twice`);
    ids.add(s.id);
    const actorIds = new Set<string>();
    for (const a of s.actors) {
      if (actorIds.has(a.id)) report(`DUP    ${s.id}: actor id "${a.id}" used twice`);
      actorIds.add(a.id);
    }
    const times = s.say.map(([t]) => t);
    if (times.some((t, i) => i > 0 && t <= times[i - 1])) report(`ORDER  ${s.id}: captions are not in time order`);
    if (times.some((t) => t >= s.dur)) report(`ORDER  ${s.id}: a caption starts after the scene ends`);

    // bounds
    for (const a of s.actors) {
      for (let t = 0; t <= s.dur; t += 0.25) {
        const p = sample(a, t);
        if (p.o < 0.05) continue;
        const r = a.kind === 'arrow' ? { x: Math.min(p.x, p.x2), y: Math.min(p.y, p.y2), w: Math.abs(p.x2 - p.x), h: Math.abs(p.y2 - p.y) } : rectOf(a, p);
        if (!r) continue;
        if (r.x < 0 || r.x + r.w > STAGE_W + 1 || r.y < 46 || r.y + r.h > SAFE_H + 4) {
          report(`BOUNDS ${s.id}/${a.id} at ${t.toFixed(2)}s: x ${Math.round(r.x)}..${Math.round(r.x + r.w)}, y ${Math.round(r.y)}..${Math.round(r.y + r.h)}`);
          break;
        }
      }
    }

    // overlaps that last
    const seen = new Map<string, number>();
    const flagged = new Set<string>();
    for (let t = 0; t <= s.dur; t += 0.2) {
      const vis = s.actors
        .map((a) => ({ a, p: sample(a, t) }))
        .filter(({ p }) => p.o > 0.6)
        .map(({ a, p }) => ({ a, r: rectOf(a, p) }))
        .filter((v): v is { a: Actor; r: Rect } => !!v.r);
      const now = new Set<string>();
      for (let i = 0; i < vis.length; i++)
        for (let j = i + 1; j < vis.length; j++) {
          const A = vis[i];
          const B = vis[j];
          if (!overlap(A.r, B.r) || inside(A.r, B.r) || inside(B.r, A.r)) continue;
          const key = `${A.a.id} × ${B.a.id}`;
          now.add(key);
          const since = seen.get(key) ?? t;
          seen.set(key, since);
          if (t - since >= 0.6 && !flagged.has(key)) {
            flagged.add(key);
            report(`OVERLAP ${s.id}: ${key} from ${since.toFixed(1)}s`);
          }
        }
      for (const k of [...seen.keys()]) if (!now.has(k)) seen.delete(k);
    }
  }

  // reading speed (the voice track sets the pace when there is one)
  if (!tl.voice)
    for (const c of allCaptions(tl)) {
      const words = c.text.replace(/\*|`/g, '').split(/\s+/).length;
      const wps = words / (c.to - c.from);
      if (wps > 3.2) report(`FAST   ${wps.toFixed(1)} words/s at ${c.from.toFixed(1)}s: ${c.text.slice(0, 60)}`);
    }
  if (scriptLines(spec).some((l) => l.length > 190)) report('LONG   a subtitle is over 190 characters: split it so it fits in two lines');
}

console.log(problems ? `\n${problems} problem(s)` : '\nAll explainers look fine.');
process.exit(problems ? 1 : 0);
