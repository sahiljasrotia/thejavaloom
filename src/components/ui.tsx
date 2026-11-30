import { useEffect, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Level, QuestionRef } from '../content';
import { renderInline, renderMarkdown } from '../markdown';
import { Diagram } from '../viz/diagrams';
import { progress, useProgress } from '../store';

export function LevelBadge({ level }: { level: Level }) {
  return <span className={`badge level-${level.toLowerCase()}`}>{level}</span>;
}

const DIAGRAM_RE = /^```diagram[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;

export function Markdown({ src, className = '' }: { src: string; className?: string }) {
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const btn = (e.target as HTMLElement).closest('.copy-btn') as HTMLButtonElement | null;
    if (!btn) return;
    const code = btn.closest('.code-block')?.querySelector('code')?.textContent ?? '';
    navigator.clipboard?.writeText(code).then(
      () => {
        btn.textContent = 'Copied';
        setTimeout(() => (btn.textContent = 'Copy'), 1400);
      },
      () => undefined,
    );
  };
  // split out ```diagram blocks and render them as interactive React diagrams
  const parts: { md?: string; diagram?: string }[] = [];
  let last = 0;
  for (const m of src.matchAll(DIAGRAM_RE)) {
    if (m.index! > last) parts.push({ md: src.slice(last, m.index) });
    parts.push({ diagram: m[1] });
    last = m.index! + m[0].length;
  }
  if (last < src.length) parts.push({ md: src.slice(last) });
  return (
    <div className={`prose ${className}`} onClick={onClick}>
      {parts.map((p, i) =>
        p.diagram !== undefined ? (
          <Diagram key={i} source={p.diagram} />
        ) : p.md!.trim() ? (
          <div key={i} dangerouslySetInnerHTML={{ __html: renderMarkdown(p.md!) }} />
        ) : null,
      )}
    </div>
  );
}

export function Inline({ src }: { src: string }) {
  return <span dangerouslySetInnerHTML={{ __html: renderInline(src) }} />;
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

export function QuestionItem({
  q,
  showTopic = false,
  forceOpen,
}: {
  q: QuestionRef;
  showTopic?: boolean;
  forceOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (forceOpen !== undefined) setOpen(forceOpen);
  }, [forceOpen]);
  return (
    <div className={`qa ${open ? 'open' : ''}`}>
      <div
        className="qa-head"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((o) => !o);
          }
        }}
      >
        <span className="qa-chevron" aria-hidden />
        <div className="qa-title">
          <Inline src={q.q} />
          <div className="qa-meta">
            <LevelBadge level={q.level ?? 'Advanced'} />
            {showTopic && (
              <Link to={`/topic/${q.topic.slug}`} className="qa-topic" onClick={(e) => e.stopPropagation()}>
                {q.category.icon} {q.topic.title}
              </Link>
            )}
          </div>
        </div>
        <BookmarkButton id={q.id} />
      </div>
      {open && (
        <div className="qa-body">
          <Markdown src={q.a} />
        </div>
      )}
    </div>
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
