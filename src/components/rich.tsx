import { PRERENDER } from '../ssr';
import { useEffect, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import type { QuestionRef } from '../content';
import { renderInline, renderMarkdown } from '../markdown';
import { Diagram } from '../viz/diagrams';
import { BookmarkButton, LevelBadge } from './ui';

/*
 * Rich text: Markdown, syntax highlighting and diagrams. Kept apart from ui.tsx so the pages
 * that don't show lesson text (home, roadmap, videos) don't download marked and highlight.js.
 */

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

export function QuestionItem({
  q,
  showTopic = false,
  forceOpen,
}: {
  q: QuestionRef;
  showTopic?: boolean;
  forceOpen?: boolean;
}) {
  const [open, setOpen] = useState(PRERENDER && !!forceOpen);
  useEffect(() => {
    if (forceOpen !== undefined) setOpen(forceOpen);
  }, [forceOpen]);
  return (
    <div className={`qa ${open ? 'open' : ''}`}>
      {/* the whole header toggles on click; keyboard and screen-reader users get the real button
          inside it, so the topic link and bookmark aren't nested in another control */}
      <div className="qa-head" onClick={() => setOpen((o) => !o)}>
        <span className="qa-chevron" aria-hidden />
        <div className="qa-title">
          <button
            type="button"
            className="qa-toggle"
            aria-expanded={open}
            onClick={(e) => {
              e.stopPropagation();
              setOpen((o) => !o);
            }}
          >
            <Inline src={q.q} />
          </button>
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
      {(open || PRERENDER) && (
        <div className="qa-body" hidden={PRERENDER && !forceOpen}>
          <Markdown src={q.a} />
        </div>
      )}
    </div>
  );
}
