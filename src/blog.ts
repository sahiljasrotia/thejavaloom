/** Blog posts: Markdown files in src/content/blog/ with front matter, newest first. */
const files = import.meta.glob('./content/blog/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export interface Post {
  slug: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  image: string;
  video?: string;
  poster?: string;
  body: string;
  minutes: number;
}

function parse(src: string): Post {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(src);
  const meta: Record<string, string> = {};
  for (const line of (m?.[1] ?? '').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const body = src.slice(m ? m[0].length : 0);
  return {
    slug: meta.slug,
    title: meta.title,
    description: meta.description,
    date: meta.date,
    image: meta.image || '/og/home.jpg',
    video: meta.video,
    poster: meta.poster,
    body,
    minutes: Math.max(1, Math.round(body.split(/\s+/).length / 220)),
  };
}

export const posts: Post[] = Object.keys(files)
  .sort()
  .map((k) => parse(files[k]))
  .sort((a, b) => b.date.localeCompare(a.date));
export const postBySlug = new Map(posts.map((p) => [p.slug, p]));

export const formatDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
