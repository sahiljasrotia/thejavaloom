import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import raw from '../content/day-before.md?raw';
import { categories, stats, topicBySlug, type Category, type TopicRef } from '../content';
import { Inline, Markdown } from '../components/rich';
import { ProgressBar } from '../components/ui';
import { slugify } from '../markdown';
import { progress, useProgress } from '../store';
import { PRERENDER } from '../ssr';
import { usePageTitle } from '../usePageTitle';

interface Item {
  id: string;
  q: string;
  answer: string;
  lesson?: TopicRef;
}

interface Group {
  track: Category;
  items: Item[];
}

/** day-before.md: "## <track id>" groups, "### Q: <question>", then "lesson: <slug>" and the answer. */
function parse(src: string): Group[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const id = block.slice(0, block.indexOf('\n')).trim();
      const track = byId.get(id);
      if (!track) throw new Error(`day-before.md: unknown track "${id}"`);
      const items = block
        .split(/^### Q: /m)
        .slice(1)
        .map((chunk) => {
          const nl = chunk.indexOf('\n');
          const q = chunk.slice(0, nl).trim();
          let rest = chunk.slice(nl + 1).trim();
          const m = /^lesson:\s*(\S+)\s*\n/.exec(rest);
          if (m) rest = rest.slice(m[0].length).trim();
          return { id: `db-${slugify(q)}`, q, answer: rest, lesson: m ? topicBySlug.get(m[1]) : undefined };
        });
      return { track, items };
    });
}

const GROUPS = parse(raw);
const TOTAL = GROUPS.reduce((n, g) => n + g.items.length, 0);

const TONIGHT = [
  'Say your two-minute intro out loud once: who you are, what you own, the impact you’ve had.',
  'Pick the two systems you’d draw on a whiteboard, and the numbers that go with them.',
  'Re-read your three strongest STAR stories, including one production incident.',
  'Write down three questions to ask them about the team, on-call and how seniority is judged.',
  'Check the time, the link and your setup, then stop. Sleep beats one more hour of reading.',
];

function Card({ item, n, open, onToggle }: { item: Item; n: number; open: boolean; onToggle: () => void }) {
  const { ready } = useProgress();
  const isReady = ready.includes(item.id);
  const answerId = `${item.id}-answer`;
  return (
    <article className={`db-card ${isReady ? 'is-ready' : ''}`}>
      <div className="db-head">
        <span className="db-num" aria-hidden>
          {isReady ? '✓' : n}
        </span>
        <h3 className="db-q">
          <Inline src={item.q} />
        </h3>
      </div>
      {(open || PRERENDER) && (
        <div className="db-answer" id={answerId} hidden={PRERENDER}>
          <Markdown src={item.answer} />
        </div>
      )}
      <div className="db-foot">
        <button type="button" className="btn small" aria-expanded={open} aria-controls={answerId} onClick={onToggle}>
          {open ? 'Hide answer' : 'Show answer'}
        </button>
        <button
          type="button"
          className={`btn small db-ready ${isReady ? 'on' : ''}`}
          aria-pressed={isReady}
          onClick={() => progress.toggleReady(item.id)}
        >
          {isReady ? '✓ I can say this' : 'I can say this'}
        </button>
        {item.lesson && (
          <Link className="db-lesson" to={`/topic/${item.lesson.topic.slug}`}>
            Full lesson: {item.lesson.topic.title} →
          </Link>
        )}
      </div>
    </article>
  );
}

export function DayBefore() {
  usePageTitle('The day before your interview · The Java Loom');
  const { ready } = useProgress();
  const [track, setTrack] = useState('all');
  const [onlyLeft, setOnlyLeft] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  const groups = useMemo(
    () =>
      GROUPS.filter((g) => track === 'all' || g.track.id === track)
        .map((g) => ({ ...g, items: g.items.filter((i) => !onlyLeft || !ready.includes(i.id)) }))
        .filter((g) => g.items.length > 0),
    [track, onlyLeft, ready],
  );
  const shown = groups.flatMap((g) => g.items);
  const allOpen = shown.length > 0 && shown.every((i) => open.has(i.id));
  const readyCount = GROUPS.reduce((n, g) => n + g.items.filter((i) => ready.includes(i.id)).length, 0);

  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  let n = 0;
  const numbers = new Map(GROUPS.flatMap((g) => g.items).map((i) => [i.id, ++n]));

  return (
    <div className="page day-before">
      <header className="page-header">
        <p className="eyebrow">Interview tomorrow?</p>
        <h1>The day before your interview</h1>
        <p className="lede">
          The {TOTAL} questions that come up in almost every senior Java loop, each with the short answer you’d actually say, the
          key points, and the follow-up they’ll ask next.
        </p>
        <ol className="db-how">
          <li>Read the question.</li>
          <li>Answer it out loud, as if they’d just asked.</li>
          <li>Show the answer and compare. Tick the ones you nailed; come back to the rest.</li>
        </ol>
      </header>

      <div className="db-progress">
        <ProgressBar value={readyCount} total={TOTAL} label="Questions you can answer" />
        {readyCount > 0 && (
          <button type="button" className="link-btn" onClick={() => progress.resetReady()}>
            Start over
          </button>
        )}
      </div>

      <div className="filters">
        <select value={track} onChange={(e) => setTrack(e.target.value)} aria-label="Track">
          <option value="all">All tracks</option>
          {GROUPS.map((g) => (
            <option key={g.track.id} value={g.track.id}>
              {g.track.icon} {g.track.title}
            </option>
          ))}
        </select>
        <label className="checkbox">
          <input type="checkbox" checked={onlyLeft} onChange={(e) => setOnlyLeft(e.target.checked)} />
          Only the ones I can’t say yet
        </label>
        <button
          type="button"
          className="btn small"
          onClick={() => setOpen(allOpen ? new Set() : new Set(shown.map((i) => i.id)))}
          disabled={shown.length === 0}
        >
          {allOpen ? 'Hide all answers' : 'Show all answers'}
        </button>
      </div>

      {groups.map((g) => (
        <section key={g.track.id} className="db-group" style={{ ['--accent' as string]: g.track.accent }}>
          <h2 className="db-track">
            <span aria-hidden>{g.track.icon}</span> {g.track.title}
          </h2>
          {g.items.map((item) => (
            <Card key={item.id} item={item} n={numbers.get(item.id)!} open={open.has(item.id)} onToggle={() => toggle(item.id)} />
          ))}
        </section>
      ))}
      {groups.length === 0 && (
        <p className="empty">You’ve ticked every question here. Untick “Only the ones I can’t say yet” to read them again.</p>
      )}

      <section className="panel db-tonight">
        <h2>Tonight, before you sleep</h2>
        <ul className="checklist">
          {TONIGHT.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <p className="muted small">
          Want more? The <Link to="/practice">flashcards</Link> cover all {stats.questions} questions, and the{' '}
          <Link to="/questions">question bank</Link> has the full model answers.
        </p>
      </section>
    </div>
  );
}
