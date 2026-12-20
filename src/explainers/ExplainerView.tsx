import { useEffect, useState } from 'react';
import type { ExplainerSpec } from './engine';
import Player from './Player';
import { EXPLAINERS } from './registry';

/** Loads a lesson's explainer script and shows the player (lazy-loaded as a whole). */
export default function ExplainerView({ slug, mode = 'inline', renderScale }: { slug: string; mode?: 'inline' | 'render'; renderScale?: number }) {
  const [spec, setSpec] = useState<ExplainerSpec | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setSpec(null);
    setFailed(false);
    EXPLAINERS[slug]
      ?.load()
      .then((m) => live && setSpec(m.default))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [slug]);
  if (failed) return <p className="muted">The video couldn’t load. Check your connection and try again.</p>;
  if (!spec) return <p className="muted">Loading video…</p>;
  return <Player spec={spec} mode={mode} renderScale={renderScale} />;
}
