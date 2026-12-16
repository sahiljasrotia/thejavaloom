import tracks from './tracks.json';
import type { Category, Level, QA, Topic, TopicContent } from './types';

export type { Category, Level, QA, Topic, TopicContent } from './types';

/** Track names, icons and colours, shared with the build scripts in /scripts. */
const CATEGORY_META: Record<string, Omit<Category, 'topics'>> = tracks;

interface TopicMetaRaw {
  fm: string;
  sectionTitles: string[];
  questions: string;
}
/** Small, eager: front matter, section titles and questions (see the topic-meta plugin in vite.config.ts). */
const metas = import.meta.glob('./topics/**/*.md', {
  query: '?topic-meta',
  import: 'default',
  eager: true,
}) as Record<string, TopicMetaRaw>;
/** Large, lazy: each lesson's full Markdown, fetched only when that lesson is opened. */
const bodies = import.meta.glob('./topics/**/*.md', {
  query: '?raw',
  import: 'default',
}) as Record<string, () => Promise<string>>;

const LEVELS: Level[] = ['Core', 'Advanced', 'Expert'];

function parseFrontmatter(src: string): {
  meta: Record<string, string>;
  rest: string;
} {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(src);
  if (!m) return { meta: {}, rest: src };
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (key !== 'tags' && /^".*"$/.test(value)) value = value.slice(1, -1);
    meta[key] = value;
  }
  return { meta, rest: src.slice(m[0].length) };
}

function listItems(section: string): string[] {
  return section
    .split(/\r?\n/)
    .filter((l) => l.startsWith('- '))
    .map((l) => l.slice(2).trim());
}

function parseQuestions(section: string, fallback: Level): QA[] {
  return section
    .split(/^### Q: /m)
    .slice(1)
    .map((chunk) => {
      const nl = chunk.indexOf('\n');
      let q = (nl < 0 ? chunk : chunk.slice(0, nl)).trim();
      const a = nl < 0 ? '' : chunk.slice(nl + 1).trim();
      let level = fallback;
      const lm = /^\[(Core|Advanced|Expert)\]\s*/.exec(q);
      if (lm) {
        level = lm[1] as Level;
        q = q.slice(lm[0].length);
      }
      return { q, a, level };
    });
}

function splitSections(body: string): { title: string; md: string }[] {
  const out: { title: string; md: string }[] = [];
  let inFence = false;
  let cur: { title: string; lines: string[] } | null = null;
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith('```')) inFence = !inFence;
    const m = !inFence && /^## (.+)$/.exec(line);
    if (m) {
      if (cur) out.push({ title: cur.title, md: cur.lines.join('\n').trim() });
      cur = { title: m[1].trim(), lines: [] };
    } else if (cur) {
      cur.lines.push(line);
    }
  }
  if (cur) out.push({ title: cur.title, md: cur.lines.join('\n').trim() });
  return out;
}

function parseTopic(raw: TopicMetaRaw): Topic {
  const { meta } = parseFrontmatter(raw.fm);
  const level = (LEVELS.includes(meta.level as Level) ? meta.level : 'Advanced') as Level;
  return {
    slug: meta.slug,
    title: meta.title,
    level,
    readTime: Number(meta.readTime) || 10,
    summary: meta.summary ?? '',
    tags: (meta.tags ?? '')
      .split(',')
      .map((t) => t.trim().replace(/^"|"$/g, ''))
      .filter(Boolean),
    sectionTitles: raw.sectionTitles,
    questions: parseQuestions(raw.questions, level),
  };
}

function parseContent(src: string): TopicContent {
  const { rest } = parseFrontmatter(src);
  const [body, afterSignals = ''] = rest.split('<!-- signals -->');
  const [signals, afterPitfalls = ''] = afterSignals.split('<!-- pitfalls -->');
  const [pitfalls] = afterPitfalls.split('<!-- questions -->');
  return {
    sections: splitSections(body.trim()),
    seniorSignals: listItems(signals),
    pitfalls: listItems(pitfalls),
  };
}

const pathBySlug = new Map<string, string>();

function build(): Category[] {
  const byFolder = new Map<string, Topic[]>();
  for (const path of Object.keys(metas).sort()) {
    const folder = path.split('/')[2];
    if (!CATEGORY_META[folder]) continue;
    const list = byFolder.get(folder) ?? [];
    const topic = parseTopic(metas[path]);
    pathBySlug.set(topic.slug, path);
    list.push(topic);
    byFolder.set(folder, list);
  }
  return Object.keys(CATEGORY_META)
    .sort()
    .map((folder) => ({
      ...CATEGORY_META[folder],
      topics: byFolder.get(folder) ?? [],
    }));
}

export const categories: Category[] = build();

export interface TopicRef {
  topic: Topic;
  category: Category;
  index: number;
}

export const allTopics: TopicRef[] = categories
  .flatMap((category) => category.topics.map((topic) => ({ topic, category, index: 0 })))
  .map((ref, index) => ({ ...ref, index }));

export const topicBySlug = new Map(allTopics.map((r) => [r.topic.slug, r]));

export interface QuestionRef extends QA {
  id: string;
  topic: Topic;
  category: Category;
}

export const allQuestions: QuestionRef[] = allTopics.flatMap(({ topic, category }) =>
  topic.questions.map((qa, i) => ({
    ...qa,
    id: `${topic.slug}#${i}`,
    topic,
    category,
  })),
);

export const stats = {
  playgrounds: allTopics.length,
  topics: allTopics.length,
  questions: allQuestions.length,
  hours: Math.round(allTopics.reduce((s, r) => s + r.topic.readTime, 0) / 60),
};

/* ---------------- lazy lesson bodies ---------------- */
const contentCache = new Map<string, TopicContent>();
const pending = new Map<string, Promise<TopicContent>>();

/** Already loaded? Lets the lesson page render instantly on a revisit. */
export const cachedTopicContent = (slug: string) => contentCache.get(slug);

export function loadTopicContent(slug: string): Promise<TopicContent> {
  const hit = contentCache.get(slug);
  if (hit) return Promise.resolve(hit);
  const inFlight = pending.get(slug);
  if (inFlight) return inFlight;
  const path = pathBySlug.get(slug);
  if (!path) return Promise.reject(new Error(`Unknown lesson: ${slug}`));
  const p = bodies[path]()
    .then((src) => {
      const content = parseContent(src);
      contentCache.set(slug, content);
      return content;
    })
    .finally(() => pending.delete(slug));
  pending.set(slug, p);
  return p;
}
