import { lazy, StrictMode, Suspense, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import { Layout } from './components/Layout';
import { loadTopicContent, topicBySlug } from './content';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import './fonts.css';
import './styles.css';
import './viz/viz.css';

/*
 * Only the home page ships in the first download. Each other page is its own chunk, so the
 * Markdown renderer, code highlighter and diagram engine load only when a lesson needs them.
 */
type PageModule = Record<string, ComponentType>;
function lazyPage(load: () => Promise<PageModule>, name: string) {
  let Loaded: ComponentType | undefined;
  const preload = () =>
    load().then((m) => {
      Loaded = m[name];
      return m;
    });
  const Lazy = lazy(() => preload().then((m) => ({ default: m[name] })));
  // once the chunk is in, render it directly: no Suspense fallback, so nothing flashes or waits
  const Page = () => (Loaded ? <Loaded /> : <Lazy />);
  return Object.assign(Page, { preload });
}
const TopicPage = lazyPage(() => import('./pages/TopicPage'), 'TopicPage');
const Questions = lazyPage(() => import('./pages/Questions'), 'Questions');
const Practice = lazyPage(() => import('./pages/Practice'), 'Practice');
const Roadmap = lazyPage(() => import('./pages/Roadmap'), 'Roadmap');
const Watch = lazyPage(() => import('./pages/Watch'), 'Watch');
const Videos = lazyPage(() => import('./pages/Videos'), 'Videos');
const DayBefore = lazyPage(() => import('./pages/DayBefore'), 'DayBefore');
const Blog = lazyPage(() => import('./pages/Blog'), 'Blog');
const BlogPost = lazyPage(() => import('./pages/Blog'), 'BlogPost');

// The page someone lands on is fetched before the first render (the prerendered HTML has already
// started downloading it), so a direct visit paints the real page, not a loading placeholder.
const first = location.pathname.split('/')[1];
const landing = {
  topic: TopicPage,
  questions: Questions,
  practice: Practice,
  roadmap: Roadmap,
  watch: Watch,
  videos: Videos,
  'day-before': DayBefore,
  blog: location.pathname.split('/')[2] ? BlogPost : Blog,
}[first];

// Lessons are the most visited page: fetch that chunk once the browser is idle so the first
// lesson click doesn't wait on the network.
const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
idle(() => void TopicPage.preload());

const render = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <Routes>
          {/* full-page video player (and the bare stage the MP4 exporter renders), outside the site chrome */}
          <Route
            path="watch/:slug"
            element={
              <Suspense fallback={null}>
                <Watch />
              </Suspense>
            }
          />
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="topic/:slug" element={<TopicPage />} />
            <Route path="questions" element={<Questions />} />
            <Route path="practice" element={<Practice />} />
            <Route path="roadmap" element={<Roadmap />} />
            <Route path="videos" element={<Videos />} />
            <Route path="day-before" element={<DayBefore />} />
            <Route path="blog" element={<Blog />} />
            <Route path="blog/:slug" element={<BlogPost />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        {/* Vercel Web Analytics: cookieless page views (route changes included); a no-op outside production */}
        <Analytics />
      </BrowserRouter>
    </StrictMode>,
  );

// A lesson also needs its text: without it the prerendered page would blink to a loading placeholder.
const slug = first === 'topic' ? location.pathname.split('/')[2] : undefined;
const ready = Promise.all([landing?.preload(), slug && topicBySlug.has(slug) ? loadTopicContent(slug) : undefined]);

// a failed chunk fetch still renders; the lazy route then retries and shows its own fallback
ready.catch(() => undefined).then(render);
