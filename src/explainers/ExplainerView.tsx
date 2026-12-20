import { useEffect, useState } from 'react';
import type { ExplainerSpec, VoiceTrack } from './engine';
import Player from './Player';
import { EXPLAINERS } from './registry';

/** Loads a lesson's explainer script and shows the player (lazy-loaded as a whole). */
export default function ExplainerView({ slug, mode = 'inline', renderScale }: { slug: string; mode?: 'inline' | 'render'; renderScale?: number }) {
  const [spec, setSpec] = useState<{ spec: ExplainerSpec; voice?: VoiceTrack } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setSpec(null);
    setFailed(false);
    const entry = EXPLAINERS[slug];
    if (!entry) return;
    // a missing voice track is not fatal: the player falls back to the device's voice
    Promise.all([entry.load(), entry.voice?.().catch(() => undefined)])
      .then(([m, v]) => live && setSpec({ spec: m.default, voice: v?.default }))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [slug]);
  if (failed) return <p className="muted">The video couldn’t load. Check your connection and try again.</p>;
  if (!spec) return <p className="muted">Loading video…</p>;
  return <Player spec={spec.spec} voice={spec.voice} mode={mode} renderScale={renderScale} />;
}
