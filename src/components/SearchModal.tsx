import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { allQuestions, allTopics } from '../content';
import { SearchIcon } from './ui';

interface Hit {
  kind: 'topic' | 'question';
  title: string;
  sub: string;
  to: string;
  score: number;
}

const strip = (s: string) => s.replace(/[`*_]/g, '');

export function SearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setQ('');
      setActive(0);
      setTimeout(() => input.current?.focus(), 10);
    }
  }, [open]);

  const hits = useMemo<Hit[]>(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) {
      return allTopics.slice(0, 8).map(({ topic, category }) => ({
        kind: 'topic',
        title: topic.title,
        sub: `${category.icon} ${category.title}`,
        to: `/topic/${topic.slug}`,
        score: 0,
      }));
    }
    const out: Hit[] = [];
    for (const { topic, category } of allTopics) {
      const title = topic.title.toLowerCase();
      const hay = `${title} ${topic.tags.join(' ')} ${topic.summary}`.toLowerCase();
      if (terms.every((t) => hay.includes(t))) {
        const score = terms.reduce((s, t) => s + (title.includes(t) ? 10 : 3), 0);
        out.push({ kind: 'topic', title: topic.title, sub: `${category.icon} ${category.title}`, to: `/topic/${topic.slug}`, score });
      }
    }
    for (const qa of allQuestions) {
      const qt = qa.q.toLowerCase();
      const hay = `${qt} ${qa.a}`.toLowerCase();
      if (terms.every((t) => hay.includes(t))) {
        const score = terms.reduce((s, t) => s + (qt.includes(t) ? 4 : 1), 0);
        out.push({ kind: 'question', title: strip(qa.q), sub: `Q · ${qa.topic.title}`, to: `/topic/${qa.topic.slug}#questions`, score });
      }
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 30);
  }, [q]);

  useEffect(() => setActive(0), [q]);

  if (!open) return null;

  const go = (h: Hit) => {
    onClose();
    navigate(h.to);
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="search-modal" role="dialog" aria-label="Search" onMouseDown={(e) => e.stopPropagation()}>
        <div className="search-input-row">
          <SearchIcon />
          <input
            ref={input}
            value={q}
            placeholder="Search topics and interview questions…"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, hits.length - 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              }
              if (e.key === 'Enter' && hits[active]) go(hits[active]);
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="search-results">
          {hits.length === 0 && <li className="search-empty">No matches for “{q}”.</li>}
          {hits.map((h, i) => (
            <li key={h.kind + h.to + h.title}>
              <button
                type="button"
                className={`search-hit ${i === active ? 'active' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(h)}
              >
                <span className={`hit-kind ${h.kind}`}>{h.kind === 'topic' ? 'Topic' : 'Q'}</span>
                <span className="hit-text">
                  <span className="hit-title">{h.title}</span>
                  <span className="hit-sub">{h.sub}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
