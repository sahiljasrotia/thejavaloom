// Runs after `vite build` and `vite build --ssr`. Writes every page as its own HTML file, with that
// page's full text, <title>, description, canonical URL, preview image and schema.org data, plus
// 404.html, sitemap.xml, robots.txt and llms.txt. Search engines, AI crawlers and link previews
// mostly don't run JavaScript, so without this they'd see an empty page. In the browser the app
// then takes over and replaces the static text with the interactive page.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, lessons } from './lessons.mjs';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const shell = readFileSync(join(DIST, 'shell.html'), 'utf8');
const { render } = await import(new URL('../dist-ssr/entry-server.js', import.meta.url).href);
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

const ROOT = '<div id="root"></div>';
if (!shell.includes(ROOT)) throw new Error('prerender-meta: no empty #root in shell.html');
// answers are collapsed until clicked; without JavaScript they are simply shown
const NOSCRIPT = '<noscript><style>[hidden]{display:block!important}</style></noscript>';
const withBody = (html, body) => html.replace(ROOT, () => `<div id="root">${body}</div>`).replace('</head>', () => `    ${NOSCRIPT}\n  </head>`);

const NAME = 'The Java Loom';
const person = { '@type': 'Person', '@id': `${SITE}/#author`, name: 'Sahil Jasrotia', url: 'https://sahiljasrotia.vercel.app/' };
const website = { '@type': 'WebSite', '@id': `${SITE}/#website`, name: NAME, url: `${SITE}/` };
const crumbs = (name, url) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Topics', item: `${SITE}/` },
    { '@type': 'ListItem', position: 2, name, item: url },
  ],
});
// "<" escaped so text can never close the script tag
const ldTag = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

const pages = [];
async function page({ path, title, description, image = '/og/home.jpg', type = 'website', alt, preload = [], ld = [] }) {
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
  if (ld.length) html = html.replace('</head>', () => `    ${ld.map(ldTag).join('\n    ')}\n  </head>`);
  html = withBody(html, await render(path));
  pages.push({ path, url, title: title.replace(` · ${NAME}`, ''), description });
  const file = path === '/' ? join(DIST, 'index.html') : join(DIST, path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  return url;
}

// blog posts: Markdown with front matter in src/content/blog/
const BLOG = fileURLToPath(new URL('../src/content/blog/', import.meta.url));
const blogPosts = readdirSync(BLOG)
  .filter((f) => f.endsWith('.md'))
  .map((f) => {
    const src = readFileSync(join(BLOG, f), 'utf8');
    const meta = Object.fromEntries(
      (/^---\r?\n([\s\S]*?)\r?\n---/.exec(src)?.[1] ?? '').split(/\r?\n/).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]),
    );
    return { ...meta, image: meta.image || '/og/home.jpg' };
  })
  .sort((a, b) => b.date.localeCompare(a.date));

const homeDescription = `Free interview prep for senior Java & Spring Boot engineers: ${all.length} lessons with interactive break-it playgrounds and ${questions} senior-level questions across ${tracks} tracks — JVM, concurrency, Spring internals, microservices, gRPC, AWS, Docker & Kubernetes, system design.`;
const urls = await Promise.all([
  page({
    path: '/',
    ld: [
      {
        '@context': 'https://schema.org',
        ...website,
        alternateName: 'Java Loom',
        description: homeDescription,
        inLanguage: 'en',
        publisher: { '@id': `${SITE}/#organization` },
        author: { '@id': `${SITE}/#author` },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        '@id': `${SITE}/#organization`,
        name: NAME,
        url: `${SITE}/`,
        logo: `${SITE}/icons/icon-512.png`,
        founder: { '@id': `${SITE}/#author` },
        sameAs: ['https://www.youtube.com/@thejavaloom'],
      },
      { '@context': 'https://schema.org', ...person, sameAs: ['https://www.linkedin.com/in/jasrotiasahil/'] },
    ],
    title: 'The Java Loom — Senior Java & Spring Boot Prep', description: homeDescription, alt: 'The Java Loom — interactive senior Java interview prep' }),
  page({ path: '/roadmap', preload: ['Roadmap'], title: '8-week senior Java prep roadmap · The Java Loom', description: `A week-by-week plan through ${all.length} lessons, with a hands-on drill every weekend.` }),
  page({ path: '/videos', preload: ['Videos'], title: 'Animated Java & Spring Boot videos · The Java Loom', description: 'Lessons explained from zero with animation, a natural voice-over and subtitles.' }),
  page({ path: '/day-before', preload: ['DayBefore', 'rich'], title: 'The day before your interview · The Java Loom', description: 'The questions that come up in almost every senior Java & Spring Boot interview, with the short answer to say out loud, the key points and the follow-up they’ll ask next.' }),
  page({ path: '/blog', preload: ['Blog', 'rich'], title: 'Blog · The Java Loom', description: 'Notes on senior Java & Spring Boot interviews: the questions that come up, the answers to give, and how The Java Loom was built.' }),
  ...blogPosts.map((b) =>
    page({
      path: `/blog/${b.slug}`,
      preload: ['Blog', 'rich'],
      title: `${b.title} · The Java Loom`,
      description: b.description,
      image: b.image,
      type: 'article',
      alt: b.title,
      ld: [
        {
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: b.title,
          description: b.description,
          url: `${SITE}/blog/${b.slug}`,
          image: `${SITE}${b.image}`,
          datePublished: b.date,
          dateModified: b.date,
          inLanguage: 'en',
          author: person,
          publisher: { '@type': 'Organization', '@id': `${SITE}/#organization`, name: NAME, url: `${SITE}/` },
          mainEntityOfPage: `${SITE}/blog/${b.slug}`,
          ...(b.video ? { video: { '@type': 'VideoObject', name: 'The Java Loom demo', description: b.description, contentUrl: `${SITE}${b.video}`, thumbnailUrl: `${SITE}${b.poster}`, uploadDate: b.date } } : {}),
        },
        { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Blog', item: `${SITE}/blog` }, { '@type': 'ListItem', position: 2, name: b.title, item: `${SITE}/blog/${b.slug}` }] },
      ],
    }),
  ),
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
      ld: [
        {
          '@context': 'https://schema.org',
          '@type': 'LearningResource',
          name: l.title,
          description: l.summary,
          url: `${SITE}/topic/${l.slug}`,
          image: `${SITE}/og/${l.slug}.jpg`,
          inLanguage: 'en',
          learningResourceType: 'Lesson',
          educationalLevel: l.level,
          timeRequired: `PT${l.readTime}M`,
          about: l.track.title,
          isAccessibleForFree: true,
          isPartOf: website,
          provider: { '@type': 'Organization', '@id': `${SITE}/#organization`, name: NAME, url: `${SITE}/` },
          author: person,
        },
        crumbs(l.title, `${SITE}/topic/${l.slug}`),
      ],
    }),
  ),
]);

// Unknown URLs get this page with a real 404 status; the app
// boots and shows its own not-found screen.
writeFileSync(
  join(DIST, '404.html'),
  shell
    .replace(/<title>[^<]*<\/title>/, '<title>Page not found · The Java Loom</title>\n    <meta name="robots" content="noindex" />')
    .replace(/\n\s*<link rel="canonical"[^>]*>/, ''),
);

// /watch/<slug> is a lesson's video on its own page. It has no text of its own, so its canonical
// URL is the lesson, which shows the same video plus the full lesson. Not in the sitemap; any
// other /watch URL gets the 404 page.
const registry = readFileSync(new URL('../src/explainers/registry.ts', import.meta.url), 'utf8');
const videoSlugs = [...registry.matchAll(/^ {2}'?([a-z0-9-]+)'?: \{/gm)].map((m) => m[1]);
if (!videoSlugs.length) throw new Error('prerender-meta: no videos found in src/explainers/registry.ts');
for (const slug of videoSlugs) {
  const lesson = all.find((l) => l.slug === slug);
  if (!lesson) throw new Error(`prerender-meta: video ${slug} has no lesson`);
  const lessonUrl = `${SITE}/topic/${slug}`;
  const title = `${lesson.title} — video · ${NAME}`;
  const description = `${lesson.title}: a short animated video with voice-over and subtitles. The full lesson, playground and interview questions are at ${lessonUrl}`;
  let html = shell.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = setAttr(html, 'name="description"', 'content', description);
  html = setAttr(html, 'rel="canonical"', 'href', lessonUrl);
  html = setAttr(html, 'property="og:url"', 'content', lessonUrl);
  html = setAttr(html, 'property="og:title"', 'content', title);
  html = setAttr(html, 'property="og:description"', 'content', description);
  html = setAttr(html, 'name="twitter:title"', 'content', title);
  html = setAttr(html, 'name="twitter:description"', 'content', description);
  html = html.replace('</head>', `\n    ${preloadTags(['Watch'])}\n  </head>`);
  mkdirSync(join(DIST, 'watch', slug), { recursive: true });
  writeFileSync(join(DIST, 'watch', slug, 'index.html'), html);
}

const today = new Date().toISOString().slice(0, 10);
writeFileSync(
  join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`)
    .join('\n')}\n</urlset>\n`,
);
writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

const list = (ps) => ps.map((p) => `- [${p.title}](${p.url}): ${p.description}`).join('\n');
const ordered = urls.map((u) => pages.find((p) => p.url === u));
writeFileSync(
  join(DIST, 'llms.txt'),
  `# ${NAME}

> ${homeDescription}

Written and built by ${person.name} (${person.url}). Free, no sign-up. Every page below is plain HTML; lessons include every section, the interview questions and their model answers.

## Lessons

${list(ordered.filter((p) => p.path.startsWith('/topic/')))}

## Pages

${list(ordered.filter((p) => !p.path.startsWith('/topic/')))}
`,
);
console.log(`prerender-meta: ${urls.length} pages, ${videoSlugs.length} video pages, 404.html, sitemap.xml, robots.txt, llms.txt`);
