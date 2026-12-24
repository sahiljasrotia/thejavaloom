// Runs after `vite build`. Link-preview crawlers (LinkedIn, Slack, X…) don't run JavaScript, so a
// single-page app shows the same title and image for every URL. This writes a copy of the app shell
// for each route with that page's own <title>, description, canonical URL and preview image,
// plus sitemap.xml and robots.txt. The app itself is unchanged: React takes over as usual.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SITE, lessons } from './lessons.mjs';

const DIST = new URL('../dist/', import.meta.url).pathname;
const shell = readFileSync(join(DIST, 'index.html'), 'utf8');
const all = lessons();
const questions = all.reduce((n, l) => n + l.questions, 0);
const tracks = new Set(all.map((l) => l.track.id)).size;

// Each page's code is its own chunk (see src/main.tsx). Direct visits would otherwise fetch the
// app, then the page chunk, then the Markdown chunk one after another; preloading them in the
// HTML fetches all three at once.
const assets = readdirSync(join(DIST, 'assets'));
const chunk = (name) => {
  const f = assets.find((a) => a.length === name.length + 12 && a.startsWith(`${name}-`) && a.endsWith('.js'));
  if (!f) throw new Error(`prerender-meta: no ${name} chunk in dist/assets`);
  return `/assets/${f}`;
};
const preloadTags = (names) => names.map((n) => `<link rel="modulepreload" crossorigin href="${chunk(n)}">`).join('\n    ');

// vercel.json's Content-Security-Policy only lets inline scripts run whose hash it lists. If the theme
// script in index.html changes, fail the build here rather than ship a page whose script is blocked.
const csp = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  .headers.flatMap((h) => h.headers)
  .find((h) => h.key === 'Content-Security-Policy')?.value;
if (!csp) throw new Error('prerender-meta: no Content-Security-Policy in vercel.json');
for (const [, body] of shell.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
  const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
  if (!csp.includes(hash)) throw new Error(`prerender-meta: add ${hash} to script-src in vercel.json (the inline script in index.html changed)`);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function setAttr(html, selector, attr, value) {
  // selector is the identifying attribute, e.g. 'property="og:title"'
  const re = new RegExp(`(<[^>]*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^>]*\\s${attr}=")[^"]*(")`);
  if (!re.test(html)) throw new Error(`prerender-meta: ${selector} not found in index.html`);
  return html.replace(re, `$1${esc(value)}$2`);
}

function page({ path, title, description, image = '/og/home.jpg', type = 'website', alt, preload = [] }) {
  const url = `${SITE}${path}`;
  let html = shell.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = setAttr(html, 'name="description"', 'content', description);
  html = setAttr(html, 'rel="canonical"', 'href', url);
  html = setAttr(html, 'property="og:type"', 'content', type);
  html = setAttr(html, 'property="og:url"', 'content', url);
  html = setAttr(html, 'property="og:title"', 'content', title);
  html = setAttr(html, 'property="og:description"', 'content', description);
  html = setAttr(html, 'property="og:image"', 'content', `${SITE}${image}`);
  html = setAttr(html, 'property="og:image:alt"', 'content', alt ?? title);
  html = setAttr(html, 'name="twitter:title"', 'content', title);
  html = setAttr(html, 'name="twitter:description"', 'content', description);
  html = setAttr(html, 'name="twitter:image"', 'content', `${SITE}${image}`);
  if (preload.length) html = html.replace('</head>', `\n    ${preloadTags(preload)}\n  </head>`);
  const file = path === '/' ? join(DIST, 'index.html') : join(DIST, path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  return url;
}

const homeDescription = `Free interview prep for senior Java & Spring Boot engineers: ${all.length} lessons with interactive break-it playgrounds and ${questions} senior-level questions across ${tracks} tracks — JVM, concurrency, Spring internals, microservices, gRPC, AWS, Docker & Kubernetes, system design.`;
const urls = [
  page({ path: '/', title: 'The Java Loom — Senior Java & Spring Boot Prep', description: homeDescription, alt: 'The Java Loom — interactive senior Java interview prep' }),
  page({ path: '/roadmap', preload: ['Roadmap'], title: '8-week senior Java prep roadmap · The Java Loom', description: `A week-by-week plan through ${all.length} lessons, with a hands-on drill every weekend.` }),
  page({ path: '/videos', preload: ['Videos'], title: 'Animated Java & Spring Boot videos · The Java Loom', description: 'Lessons explained from zero with animation, a natural voice-over and subtitles.' }),
  page({ path: '/day-before', preload: ['DayBefore', 'rich'], title: 'The day before your interview · The Java Loom', description: 'The questions that come up in almost every senior Java & Spring Boot interview, with the short answer to say out loud, the key points and the follow-up they’ll ask next.' }),
  page({ path: '/questions', preload: ['Questions', 'rich'], title: `${questions} senior Java & Spring Boot interview questions · The Java Loom`, description: `${questions} senior-level interview questions with model answers, filterable by track and level (Core, Advanced, Expert).` }),
  page({ path: '/practice', preload: ['Practice', 'rich'], title: 'Interview flashcards · The Java Loom', description: `Practise ${questions} senior Java & Spring Boot questions as flashcards: answer out loud, reveal, and rate yourself.` }),
  ...all.map((l) =>
    page({
      path: `/topic/${l.slug}`,
      // the page, the Markdown renderer and this lesson's text
      preload: ['TopicPage', 'rich', l.file],
      title: `${l.title} · The Java Loom`,
      description: `${l.summary} Interactive playground, ${l.questions} interview questions, ~${l.readTime} min.`,
      image: `/og/${l.slug}.jpg`,
      type: 'article',
      alt: `${l.track.title}: ${l.title}`,
    }),
  ),
];

// Unknown URLs get this page with a real 404 status (vercel.json only rewrites /watch/*); the app
// boots and shows its own not-found screen.
writeFileSync(
  join(DIST, '404.html'),
  shell
    .replace(/<title>[^<]*<\/title>/, '<title>Page not found · The Java Loom</title>\n    <meta name="robots" content="noindex" />')
    .replace(/\n\s*<link rel="canonical"[^>]*>/, ''),
);

const today = new Date().toISOString().slice(0, 10);
writeFileSync(
  join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`)
    .join('\n')}\n</urlset>\n`,
);
writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`prerender-meta: ${urls.length} pages, 404.html, sitemap.xml, robots.txt`);
