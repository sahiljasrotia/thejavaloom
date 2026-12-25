import { readFile } from 'node:fs/promises';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * `lesson.md?topic-meta` → just what lists, search and the question bank need: front matter,
 * section titles and the questions. Lesson bodies are imported separately and loaded on demand,
 * so the first page load doesn't download every lesson.
 */
function topicMeta(): Plugin {
  const SUFFIX = '?topic-meta';
  return {
    name: 'topic-meta',
    enforce: 'pre',
    async load(id) {
      if (!id.endsWith(SUFFIX)) return null;
      const file = id.slice(0, -SUFFIX.length);
      this.addWatchFile(file);
      const src = await readFile(file, 'utf8');
      const fm = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(src)?.[0] ?? '';
      const [body, after = ''] = src.slice(fm.length).split('<!-- signals -->');
      const questions = after.split('<!-- questions -->')[1] ?? '';
      const sectionTitles: string[] = [];
      let inFence = false;
      for (const line of body.split(/\r?\n/)) {
        if (line.startsWith('```')) inFence = !inFence;
        const m = !inFence && /^## (.+)$/.exec(line);
        if (m) sectionTitles.push(m[1].trim());
      }
      return `export default ${JSON.stringify({ fm, sectionTitles, questions })};`;
    },
  };
}

/**
 * scripts/prerender-meta.mjs replaces index.html with the prerendered home page. shell.html keeps
 * the empty app, for offline visits to pages the browser hasn't opened yet and for /watch/*.
 */
function appShell(): Plugin {
  return {
    name: 'app-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const index = bundle['index.html'];
      if (index?.type === 'asset') this.emitFile({ type: 'asset', fileName: 'shell.html', source: index.source });
    },
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [
    topicMeta(),
    react(),
    !isSsrBuild && appShell(),
    VitePWA({
      disable: isSsrBuild,
      // show an "update available" prompt instead of swapping code under the user
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'The Java Loom — Senior Java & Spring Boot Prep',
        short_name: 'Java Loom',
        description:
          'Interview prep for senior Java & Spring Boot engineers: interactive playgrounds for the JVM, concurrency, Spring internals, microservices and system design.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#0b1016',
        background_color: '#0b1016',
        categories: ['education', 'developer', 'productivity'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Practice flashcards',
            url: '/practice',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'Day before the interview',
            url: '/day-before',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'Question bank',
            url: '/questions',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: '8-week roadmap',
            url: '/roadmap',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
        ],
      },
      workbox: {
        // precache the app shell and every lazily-loaded playground chunk → fully usable offline
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        // Pages always come from the network, so a page added in a new deploy works straight away
        // (a cached app from before the deploy would not know its route). The cached shell is only
        // the offline fallback.
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkOnly',
            options: { precacheFallback: { fallbackURL: '/shell.html' } },
          },
        ],
        // a new deploy's worker takes over at once instead of waiting for every tab to close
        skipWaiting: true,
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 1500,
    // the server build only feeds the prerender step
    copyPublicDir: !isSsrBuild,
  },
}));
