/**
 * Generate a natural-sounding voice-over for animated explainers.
 *
 *   npm run voice:video <slug> [<slug> ...] [--voice af_heart] [--speed 1.0]
 *   npm run voice:video -- --all [--force]      every registered video whose voice is missing or out of date
 *
 * 1. Every subtitle in the script is spoken by Kokoro, a neural TTS model (scripts/kokoro_tts.py).
 * 2. The clip lengths are saved to src/explainers/voice/<slug>.json. The engine builds the timeline
 *    around them, so each subtitle stays on screen exactly while it is being said.
 * 3. The clips are laid out on that timeline as one track: public/explainers/<slug>/voice.mp3
 *    (played by the in-app player and muxed into the MP4 by scripts/render-explainer.mjs).
 *
 * Re-run this whenever a subtitle changes: the player ignores a voice file that no longer matches
 * its script word for word. Voices: af_heart, af_bella, am_michael, am_fenrir (US); bf_emma, bm_george (UK).
 * Needs Python with kokoro-onnx + soundfile (see scripts/kokoro_tts.py); set KOKORO_PYTHON / KOKORO_DIR if not default.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { allCaptions, scriptLines, timeline, type VoiceTrack } from '../src/explainers/engine';
import { EXPLAINERS } from '../src/explainers/registry';
import { toSpeech } from './speech';

const args = process.argv.slice(2);
const opt = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const VOICE = opt('voice', 'af_heart');
const SPEED = opt('speed', '1.0');
const FORCE = args.includes('--force');
const PY = process.env.KOKORO_PYTHON || 'python3';
/** mono speech at 40 kb/s: indistinguishable from higher rates for a voice, ~2 MB per video */
const BITRATE = '40k';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

async function voiceOne(slug: string) {
  const entry = EXPLAINERS[slug];
  const spec = (await entry.load()).default;
  const lines = scriptLines(spec);
  const jsonPath = join('src/explainers/voice', `${slug}.json`);
  if (!FORCE && existsSync(jsonPath)) {
    const old: VoiceTrack = JSON.parse(readFileSync(jsonPath, 'utf8'));
    if (old.voice === VOICE && old.lines.length === lines.length && old.lines.every((l, i) => l.text === lines[i])) {
      console.log(`${slug}: voice is up to date (use --force to redo it)`);
      return;
    }
  }
  const work = join('exports', '.voice', slug);
  mkdirSync(work, { recursive: true });

  console.log(`${slug}: voicing ${lines.length} lines with ${VOICE} at speed ${SPEED}…`);
  writeFileSync(join(work, 'job.json'), JSON.stringify({ voice: VOICE, speed: SPEED, lines: lines.map(toSpeech) }));
  const durs: number[] = JSON.parse(execFileSync(PY, ['scripts/kokoro_tts.py', 'synth', join(work, 'job.json'), work], { stdio: ['ignore', 'pipe', 'inherit'] }).toString());

  // lay the clips out on the voice-driven timeline
  const draft: VoiceTrack = { src: '', voice: VOICE, lines: lines.map((text, i) => ({ text, dur: durs[i] })) };
  const tl = timeline(spec, draft);
  const caps = allCaptions(tl);
  if (caps.length !== lines.length || caps.some((c, i) => c.text !== lines[i])) throw new Error(`${slug}: caption order does not match the script order (are a scene’s \`say\` times sorted?)`);
  writeFileSync(join(work, 'plan.json'), JSON.stringify({ duration: tl.duration, clips: caps.map((c, i) => ({ file: join(work, `${String(i).padStart(3, '0')}.wav`), at: c.from })) }));
  execFileSync(PY, ['scripts/kokoro_tts.py', 'mix', join(work, 'plan.json'), join(work, 'voice.wav')], { stdio: 'inherit' });

  const outDir = join('public', 'explainers', slug);
  mkdirSync(outDir, { recursive: true });
  const mp3 = join(outDir, 'voice.mp3');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(work, 'voice.wav'), '-ac', '1', '-ar', '24000', '-b:a', BITRATE, mp3]);
  const v = createHash('sha1').update(readFileSync(mp3)).digest('hex').slice(0, 10);

  const track: VoiceTrack = { ...draft, src: `/explainers/${slug}/voice.mp3?v=${v}` };
  mkdirSync('src/explainers/voice', { recursive: true });
  writeFileSync(jsonPath, JSON.stringify(track, null, 1) + '\n');
  console.log(`\n${slug}: ${fmt(tl.duration)} with voice → ${mp3} (${(readFileSync(mp3).length / 1e6).toFixed(1)} MB), ${jsonPath}`);
  if (!entry.voice) console.log(`  add  voice: () => import('./voice/${slug}.json')  to its entry in src/explainers/registry.ts`);
  if (Math.round(entry.minutes) !== Math.round(tl.duration / 60)) console.log(`  set  minutes: ${Math.round(tl.duration / 60)}  in its registry entry (now ${entry.minutes})`);
}

const named = args.filter((a, i) => !a.startsWith('--') && !['--voice', '--speed'].includes(args[i - 1]));
const slugs = args.includes('--all') ? Object.keys(EXPLAINERS) : named;
if (!slugs.length || slugs.some((s) => !EXPLAINERS[s])) {
  console.error(`usage: npm run voice:video <slug> [...] [--voice af_heart] [--speed 1.0]   |   npm run voice:video -- --all [--force]\nknown: ${Object.keys(EXPLAINERS).join(', ')}`);
  process.exit(1);
}
for (const slug of slugs) await voiceOne(slug);
