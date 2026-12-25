/** Renders one page to HTML. Built with `vite build --ssr`, used by scripts/prerender-meta.mjs. */
import { renderToString } from 'react-dom/server';
import { Route, Routes, StaticRouter } from 'react-router-dom';
import { Layout } from './components/Layout';
import { loadTopicContent, topicBySlug } from './content';
import { Blog, BlogPost } from './pages/Blog';
import { DayBefore } from './pages/DayBefore';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { Practice } from './pages/Practice';
import { Questions } from './pages/Questions';
import { Roadmap } from './pages/Roadmap';
import { TopicPage } from './pages/TopicPage';
import { Videos } from './pages/Videos';

export async function render(path: string): Promise<string> {
  const slug = /^\/topic\/(.+)$/.exec(path)?.[1];
  if (slug) {
    if (!topicBySlug.has(slug)) throw new Error(`prerender: unknown lesson ${slug}`);
    await loadTopicContent(slug);
  }
  return renderToString(
    <StaticRouter location={path}>
      <Routes>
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
    </StaticRouter>,
  );
}
