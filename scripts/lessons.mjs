// Reads lesson front matter for the build scripts (no app code, no dependencies).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE = 'https://thejavaloom.vercel.app';
const ROOT = fileURLToPath(new URL('../src/content/', import.meta.url));

export const tracks = JSON.parse(readFileSync(join(ROOT, 'tracks.json'), 'utf8'));

function frontMatter(src) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(src);
  const meta = {};
  for (const line of (m?.[1] ?? '').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, '$1');
  }
  return meta;
}

/** All lessons in app order, with their track. */
export function lessons() {
  const out = [];
  for (const folder of Object.keys(tracks).sort()) {
    const dir = join(ROOT, 'topics', folder);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) {
      const src = readFileSync(join(dir, file), 'utf8');
      const meta = frontMatter(src);
      const questions = (src.split('<!-- questions -->')[1] ?? '').split(/^### Q: /m).length - 1;
      out.push({ ...meta, readTime: Number(meta.readTime) || 10, questions, track: tracks[folder], file: file.slice(0, -3) });
    }
  }
  return out;
}
