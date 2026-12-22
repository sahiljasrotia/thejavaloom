import { lazy, Suspense } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { topicBySlug } from '../content';
import { EXPLAINERS } from '../explainers/registry';
import { usePageTitle } from '../usePageTitle';

const ExplainerView = lazy(() => import('../explainers/ExplainerView'));

/** /watch/:slug — a lesson's animated explainer on its own page. `?render=1` is the bare stage used for MP4 export. */
export function Watch() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const ref = topicBySlug.get(slug);
  usePageTitle(ref ? `${ref.topic.title} — video · The Java Loom` : 'Video · The Java Loom');
  if (!ref || !EXPLAINERS[slug]) {
    return (
      <div className="page">
        <p>No video for this topic yet.</p>
        <Link to="/">← All topics</Link>
      </div>
    );
  }
  if (params.get('render') === '1') {
    return (
      <Suspense fallback={null}>
        <ExplainerView slug={slug} mode="render" renderScale={Number(params.get('scale')) || 1.5} />
      </Suspense>
    );
  }
  return (
    <main className="page watch-page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to={`/topic/${slug}`}>← {ref.topic.title}</Link>
      </nav>
      <h1>🎬 {ref.topic.title}</h1>
      <Suspense fallback={<p className="muted">Loading video…</p>}>
        <ExplainerView slug={slug} />
      </Suspense>
    </main>
  );
}
