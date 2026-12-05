import type { Category, Level, QA, Topic } from './types';

export type { Category, Level, QA, Topic } from './types';

const CATEGORY_META: Record<string, Omit<Category, 'topics'>> = {
  '01-core-java': {
    id: 'core-java',
    title: 'Core Java & JVM',
    icon: '☕',
    accent: '#f89820',
    blurb: 'JVM internals, GC tuning, collections, modern Java 17–25 and the contracts every senior must know cold.',
  },
  '02-concurrency': {
    id: 'concurrency',
    title: 'Concurrency',
    icon: '🧵',
    accent: '#e5484d',
    blurb: 'The Java Memory Model, locks, executors, CompletableFuture and virtual threads — where most senior loops get hard.',
  },
  '03-spring-core': {
    id: 'spring-core',
    title: 'Spring Internals',
    icon: '🌱',
    accent: '#6db33f',
    blurb: 'IoC container, bean lifecycle, AOP proxies, transactions and Boot auto-configuration from the inside.',
  },
  '04-spring-boot': {
    id: 'spring-boot',
    title: 'Spring Boot in Production',
    icon: '🚀',
    accent: '#3e9bff',
    blurb: 'API design, JPA performance, security, testing, observability and running Boot well on Kubernetes.',
  },
  '05-microservices': {
    id: 'microservices',
    title: 'Microservices & Distributed',
    icon: '🕸️',
    accent: '#a35cff',
    blurb: 'Sagas, outbox, resilience, Kafka, caching and the platform decisions behind real distributed systems.',
  },
  '06-grpc': {
    id: 'grpc',
    title: 'gRPC & Protobuf',
    icon: '🔌',
    accent: '#db2777',
    blurb: 'Protobuf encoding and schema evolution, gRPC services in Spring Boot, deadlines, error codes, streaming and load balancing in production.',
  },
  '07-aws': {
    id: 'aws',
    title: 'Java on AWS',
    icon: '☁️',
    accent: '#0891b2',
    blurb: 'Lambda vs containers for the JVM, SQS/SNS/DynamoDB patterns, IAM, networking, multi-AZ resilience and cost — the AWS questions Java seniors get.',
  },
  '08-containers': {
    id: 'containers',
    title: 'Docker & Kubernetes',
    icon: '🐳',
    accent: '#4f46e5',
    blurb: 'Small, fast, cache-friendly Java images, zero-downtime rollouts on Kubernetes, and sizing the JVM for requests, limits and autoscaling.',
  },
  '09-design-leadership': {
    id: 'design-leadership',
    title: 'Design & Leadership',
    icon: '🧭',
    accent: '#14b8a6',
    blurb: 'Patterns and architecture, system design rounds, and the behavioral signals that separate senior from staff.',
  },
};

const files = import.meta.glob('./topics/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const LEVELS: Level[] = ['Core', 'Advanced', 'Expert'];

function parseFrontmatter(src: string): { meta: Record<string, string>; rest: string } {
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

function parseTopic(src: string): Topic {
  const { meta, rest } = parseFrontmatter(src);
  const [body, afterSignals = ''] = rest.split('<!-- signals -->');
  const [signals, afterPitfalls = ''] = afterSignals.split('<!-- pitfalls -->');
  const [pitfalls, questions = ''] = afterPitfalls.split('<!-- questions -->');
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
    body: body.trim(),
    sections: splitSections(body.trim()),
    seniorSignals: listItems(signals),
    pitfalls: listItems(pitfalls),
    questions: parseQuestions(questions, level),
  };
}

function build(): Category[] {
  const byFolder = new Map<string, Topic[]>();
  for (const path of Object.keys(files).sort()) {
    const folder = path.split('/')[2];
    if (!CATEGORY_META[folder]) continue;
    const list = byFolder.get(folder) ?? [];
    list.push(parseTopic(files[path]));
    byFolder.set(folder, list);
  }
  return Object.keys(CATEGORY_META)
    .sort()
    .map((folder) => ({ ...CATEGORY_META[folder], topics: byFolder.get(folder) ?? [] }));
}

export const categories: Category[] = build();

export interface TopicRef {
  topic: Topic;
  category: Category;
  index: number;
}

export const allTopics: TopicRef[] = categories.flatMap((category) =>
  category.topics.map((topic) => ({ topic, category, index: 0 })),
).map((ref, index) => ({ ...ref, index }));

export const topicBySlug = new Map(allTopics.map((r) => [r.topic.slug, r]));

export interface QuestionRef extends QA {
  id: string;
  topic: Topic;
  category: Category;
}

export const allQuestions: QuestionRef[] = allTopics.flatMap(({ topic, category }) =>
  topic.questions.map((qa, i) => ({ ...qa, id: `${topic.slug}#${i}`, topic, category })),
);

export const stats = {
  playgrounds: allTopics.length,
  topics: allTopics.length,
  questions: allQuestions.length,
  hours: Math.round(allTopics.reduce((s, r) => s + r.topic.readTime, 0) / 60),
};
