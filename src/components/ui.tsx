import type { Level } from '../content';
import { progress, useProgress } from '../store';

export function LevelBadge({ level }: { level: Level }) {
  return <span className={`badge level-${level.toLowerCase()}`}>{level}</span>;
}

export function ProgressBar({ value, total, label }: { value: number; total: number; label?: string }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="progress" aria-label={label ?? 'progress'}>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="progress-text">
        {value}/{total} · {pct}%
      </span>
    </div>
  );
}

export function BookmarkButton({ id }: { id: string }) {
  const { bookmarks } = useProgress();
  const on = bookmarks.includes(id);
  return (
    <button
      type="button"
      className={`icon-btn bookmark ${on ? 'on' : ''}`}
      title={on ? 'Remove bookmark' : 'Bookmark question'}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation();
        progress.toggleBookmark(id);
      }}
    >
      {on ? '★' : '☆'}
    </button>
  );
}

export function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
