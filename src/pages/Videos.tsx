import { Link } from 'react-router-dom';
import { allTopics } from '../content';
import { EXPLAINERS } from '../explainers/registry';
import { usePageTitle } from '../usePageTitle';

/** where each video was left off (written by the player) */
function savedPositions(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem('jl-video-v1') ?? '{}');
  } catch {
    return {};
  }
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function Videos() {
  usePageTitle('Animated videos');
  const refs = allTopics.filter(({ topic }) => EXPLAINERS[topic.slug]);
  const minutes = refs.reduce((n, { topic }) => n + EXPLAINERS[topic.slug].minutes, 0);
  const pos = savedPositions();

  return (
    <div className="page">
      <header className="page-header">
        <h1>🎬 Animated videos</h1>
        <p className="lede">
          Each lesson explained from zero with animation, a voice-over and subtitles. Pause any time; every chapter is marked on the timeline.
        </p>
        <p className="muted small">
          {refs.length} of {allTopics.length} lessons have a video so far · {minutes} minutes in total. More are on the way, track by track.
        </p>
      </header>

      <ul className="video-grid">
        {refs.map(({ topic, category }) => {
          const v = EXPLAINERS[topic.slug];
          const at = pos[topic.slug] ?? 0;
          return (
            <li key={topic.slug} className="video-card">
              <Link to={`/watch/${topic.slug}`} className="video-thumb" aria-label={`Watch ${topic.title}`}>
                <span className="video-play" aria-hidden>
                  ▶
                </span>
                <span className="video-len">{v.minutes} min</span>
              </Link>
              <div className="video-body">
                <span className="track-num">
                  {category.icon} {category.title}
                </span>
                <h2>
                  <Link to={`/watch/${topic.slug}`}>{topic.title}</Link>
                </h2>
                <p className="muted small">
                  {at > 2 ? `Resume at ${clock(at)} · ` : ''}
                  <Link to={`/topic/${topic.slug}`}>Open the lesson →</Link>
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
