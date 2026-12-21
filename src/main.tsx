import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { TopicPage } from './pages/TopicPage';
import { Questions } from './pages/Questions';
import { Practice } from './pages/Practice';
import { Roadmap } from './pages/Roadmap';
import { NotFound } from './pages/NotFound';
import { Watch } from './pages/Watch';
import { Videos } from './pages/Videos';
import './styles.css';
import './viz/viz.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        {/* full-page video player (and the bare stage the MP4 exporter renders), outside the site chrome */}
        <Route path="watch/:slug" element={<Watch />} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="topic/:slug" element={<TopicPage />} />
          <Route path="questions" element={<Questions />} />
          <Route path="practice" element={<Practice />} />
          <Route path="roadmap" element={<Roadmap />} />
          <Route path="videos" element={<Videos />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      {/* Vercel Web Analytics: cookieless page views (route changes included); a no-op outside production */}
      <Analytics />
    </BrowserRouter>
  </StrictMode>,
);
