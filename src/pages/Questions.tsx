import { useMemo, useState } from 'react';
import { allQuestions, categories, type Level } from '../content';
import { QuestionItem } from '../components/rich';
import { useProgress } from '../store';
import { usePageTitle } from '../usePageTitle';

const LEVELS: (Level | 'All')[] = ['All', 'Core', 'Advanced', 'Expert'];

export function Questions() {
  usePageTitle(`${allQuestions.length} senior Java & Spring Boot interview questions · The Java Loom`);
  const [cat, setCat] = useState('all');
  const [level, setLevel] = useState<Level | 'All'>('All');
  const [text, setText] = useState('');
  const [onlyBookmarks, setOnlyBookmarks] = useState(false);
  const [allOpen, setAllOpen] = useState<boolean | undefined>(undefined);
  const { bookmarks } = useProgress();

  const list = useMemo(() => {
    const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
    return allQuestions.filter(
      (q) =>
        (cat === 'all' || q.category.id === cat) &&
        (level === 'All' || q.level === level) &&
        (!onlyBookmarks || bookmarks.includes(q.id)) &&
        terms.every((t) => `${q.q} ${q.a} ${q.topic.title}`.toLowerCase().includes(t)),
    );
  }, [cat, level, text, onlyBookmarks, bookmarks]);

  return (
    <div className="page">
      <header className="page-header">
        <h1>Question bank</h1>
        <p className="lede">
          Every interview question across all tracks, with model answers written for senior and staff loops.
          Filter, search, and ★ bookmark the ones you want to revisit.
        </p>
      </header>

      <div className="filters">
        <input
          className="filter-search"
          placeholder="Filter questions… (e.g. Kafka ordering)"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Track">
          <option value="all">All tracks</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.title}
            </option>
          ))}
        </select>
        <div className="seg" role="group" aria-label="Level">
          {LEVELS.map((l) => (
            <button key={l} type="button" className={level === l ? 'on' : ''} onClick={() => setLevel(l)}>
              {l}
            </button>
          ))}
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={onlyBookmarks} onChange={(e) => setOnlyBookmarks(e.target.checked)} />
          ★ Bookmarked ({bookmarks.length})
        </label>
      </div>

      <div className="section-head">
        <span className="muted">
          {list.length} question{list.length === 1 ? '' : 's'}
        </span>
        <button type="button" className="btn small" onClick={() => setAllOpen((o) => !o)}>
          {allOpen ? 'Collapse all' : 'Reveal all answers'}
        </button>
      </div>

      <div className="qa-list">
        {list.map((q) => (
          <QuestionItem key={q.id} q={q} showTopic forceOpen={allOpen} />
        ))}
        {list.length === 0 && <p className="empty">No questions match these filters.</p>}
      </div>
    </div>
  );
}
