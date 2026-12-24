import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { allQuestions, categories, type Level, type QuestionRef } from '../content';
import { BookmarkButton, LevelBadge, ProgressBar } from '../components/ui';
import { Inline, Markdown } from '../components/rich';
import { progress, useProgress } from '../store';
import { PRERENDER } from '../ssr';
import { usePageTitle } from '../usePageTitle';

type Pool = 'all' | 'unseen' | 'review' | 'bookmarked';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function Practice() {
  usePageTitle('Interview flashcards · The Java Loom');
  const state = useProgress();
  const [cat, setCat] = useState('all');
  const [level, setLevel] = useState<Level | 'All'>('All');
  const [pool, setPool] = useState<Pool>('unseen');
  const [deck, setDeck] = useState<QuestionRef[]>(PRERENDER ? allQuestions : []);
  const [pos, setPos] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const candidates = useMemo(
    () =>
      allQuestions.filter((q) => {
        if (cat !== 'all' && q.category.id !== cat) return false;
        if (level !== 'All' && q.level !== level) return false;
        if (pool === 'unseen') return !state.known.includes(q.id);
        if (pool === 'review') return state.review.includes(q.id);
        if (pool === 'bookmarked') return state.bookmarks.includes(q.id);
        return true;
      }),
    // rebuild only when filters change — not on every rating, so the deck stays stable
    [cat, level, pool],
  );

  const deal = useCallback(() => {
    setDeck(shuffle(candidates));
    setPos(0);
    setRevealed(false);
  }, [candidates]);

  useEffect(deal, [deal]);

  const card = deck[pos];
  const finished = deck.length > 0 && pos >= deck.length;

  const rate = (knownIt: boolean) => {
    if (!card) return;
    if (knownIt) progress.markKnown(card.id);
    else progress.markReview(card.id);
    setPos((p) => p + 1);
    setRevealed(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea')) return;
      if (e.key === ' ' && card) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && (e.key === '1' || e.key.toLowerCase() === 'r')) rate(false);
      else if (revealed && (e.key === '2' || e.key.toLowerCase() === 'g')) rate(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const knownCount = state.known.length;

  return (
    <div className="page practice">
      <header className="page-header">
        <h1>Practice mode</h1>
        <p className="lede">
          Flashcards for spaced repetition. Say your answer out loud, reveal, then be honest: <b>Got it</b> or{' '}
          <b>Review again</b>. Shortcuts: <kbd>Space</kbd> reveal · <kbd>1</kbd> review · <kbd>2</kbd> got it.
        </p>
      </header>

      <div className="filters">
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Track">
          <option value="all">All tracks</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.title}
            </option>
          ))}
        </select>
        <select value={level} onChange={(e) => setLevel(e.target.value as Level | 'All')} aria-label="Level">
          <option value="All">All levels</option>
          <option value="Core">Core</option>
          <option value="Advanced">Advanced</option>
          <option value="Expert">Expert</option>
        </select>
        <div className="seg" role="group" aria-label="Deck">
          {(
            [
              ['unseen', 'Not yet known'],
              ['review', `Review (${state.review.length})`],
              ['bookmarked', `★ (${state.bookmarks.length})`],
              ['all', 'Everything'],
            ] as [Pool, string][]
          ).map(([p, label]) => (
            <button key={p} type="button" className={pool === p ? 'on' : ''} onClick={() => setPool(p)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="btn small" onClick={deal}>
          ⟳ Reshuffle
        </button>
      </div>

      <div className="practice-progress">
        <span className="muted small">Mastered overall</span>
        <ProgressBar value={knownCount} total={allQuestions.length} />
      </div>

      {deck.length === 0 && (
        <div className="flashcard empty-card">
          <h2>Nothing in this deck 🎉</h2>
          <p className="muted">
            {pool === 'unseen'
              ? 'You marked every question here as known. Try “Everything” or another track.'
              : 'Change the filters to build a deck.'}
          </p>
        </div>
      )}

      {finished && (
        <div className="flashcard empty-card">
          <h2>Deck complete</h2>
          <p className="muted">
            You went through {deck.length} card{deck.length === 1 ? '' : 's'}. {state.review.length} question
            {state.review.length === 1 ? '' : 's'} flagged for review.
          </p>
          <div className="row">
            <button type="button" className="btn primary" onClick={deal}>
              Deal again
            </button>
            <button type="button" className="btn" onClick={() => setPool('review')}>
              Drill review pile
            </button>
          </div>
        </div>
      )}

      {card && !finished && (
        <div className="flashcard" style={{ ['--accent' as string]: card.category.accent }}>
          <div className="flashcard-top">
            <span className="muted small">
              Card {pos + 1} / {deck.length}
            </span>
            <div className="row">
              <LevelBadge level={card.level ?? 'Advanced'} />
              <BookmarkButton id={card.id} />
            </div>
          </div>
          <Link to={`/topic/${card.topic.slug}`} className="flashcard-topic">
            {card.category.icon} {card.topic.title}
          </Link>
          <h2 className="flashcard-q">
            <Inline src={card.q} />
          </h2>
          {!revealed ? (
            <button type="button" className="btn primary reveal" onClick={() => setRevealed(true)}>
              Reveal answer
            </button>
          ) : (
            <>
              <div className="flashcard-a">
                <Markdown src={card.a} />
              </div>
              <div className="rate">
                <button type="button" className="btn review" onClick={() => rate(false)}>
                  ↻ Review again
                </button>
                <button type="button" className="btn got" onClick={() => rate(true)}>
                  ✓ Got it
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="practice-reset">
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            if (confirm('Reset all practice ratings?')) progress.resetPractice();
          }}
        >
          Reset practice ratings
        </button>
      </div>
    </div>
  );
}
