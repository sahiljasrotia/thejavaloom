import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { allQuestions, allTopics, cachedTopicContent, loadTopicContent, topicBySlug, type TopicContent } from '../content';
import { LevelBadge } from '../components/ui';
import { Inline, Markdown, QuestionItem } from '../components/rich';
import { progress, useProgress } from '../store';
import { VIZ } from '../viz/registry';
import { EXPLAINERS } from '../explainers/registry';
import { PRERENDER } from '../ssr';
import { NotFound } from './NotFound';

const ExplainerView = lazy(() => import('../explainers/ExplainerView'));

/** Scroll so the 2-minute card deck (or the steps, before it renders) sits just under the sticky header. */
function scrollToDeck() {
  const el = document.querySelector('.dg-bite')?.closest('.dg') ?? document.getElementById('lesson-steps');
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 76 });
}

class VizBoundary extends Component<{ children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() {
    return { err: true };
  }
  render() {
    return this.state.err ? <p className="muted">This visual failed to load. Refresh to try again.</p> : this.props.children;
  }
}

/* ---- Saved lesson position (per topic) + "show all steps" preference ---- */
const LESSON_KEY = 'jl-lesson-v1';
const SHOW_ALL_KEY = 'jl-show-all-v1';
interface SavedLesson {
  step: number;
  visited: number[];
}
function loadLessons(): Record<string, SavedLesson> {
  try {
    return JSON.parse(localStorage.getItem(LESSON_KEY) || '{}');
  } catch {
    return {};
  }
}
function saveLesson(slug: string, step: number, visited: Set<number>) {
  try {
    const all = loadLessons();
    all[slug] = { step, visited: [...visited].sort((a, b) => a - b) };
    localStorage.setItem(LESSON_KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable: position just isn't remembered */
  }
}
function loadShowAll(): boolean {
  try {
    return localStorage.getItem(SHOW_ALL_KEY) === '1';
  } catch {
    return false;
  }
}

interface Step {
  id: string;
  title: string;
  render: () => ReactNode;
}

/** The lesson body is fetched on demand; revisits come from an in-memory cache instantly. */
function useTopicContent(slug: string) {
  const [state, setState] = useState<{
    slug: string;
    content?: TopicContent;
    error?: boolean;
  }>(() => ({ slug, content: cachedTopicContent(slug) }));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const cached = cachedTopicContent(slug);
    if (cached) {
      setState({ slug, content: cached });
      return;
    }
    setState({ slug });
    loadTopicContent(slug)
      .then((content) => alive && setState({ slug, content }))
      .catch(() => alive && setState({ slug, error: true }));
    return () => {
      alive = false;
    };
  }, [slug, attempt]);
  const current = state.slug === slug ? state : { slug, content: cachedTopicContent(slug) };
  return { ...current, retry: () => setAttempt((a) => a + 1) };
}

function LessonPending({ error, retry }: { error?: boolean; retry: () => void }) {
  return error ? (
    <p className="muted">
      Couldn’t load this lesson — check your connection.{' '}
      <button type="button" className="btn small" onClick={retry}>
        Try again
      </button>
    </p>
  ) : (
    <div className="lesson-loading" aria-busy="true" aria-label="Loading lesson">
      <span />
      <span />
      <span />
    </div>
  );
}

// text colour for buttons filled with the track colour: dark unless the track colour is too dark for it
function onAccent(hex: string) {
  const lum = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => lum(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (l + 0.05) / (0.0067 + 0.05) >= 4.5 ? '#10141a' : '#ffffff';
}

export function TopicPage() {
  const { slug = '' } = useParams();
  const location = useLocation();
  const ref = topicBySlug.get(slug);
  const lesson = useTopicContent(slug);
  const content = lesson.content;
  const pendingView = <LessonPending error={lesson.error} retry={lesson.retry} />;
  const { done } = useProgress();
  const [step, setStep] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(new Set([0]));
  const [showAll, setShowAllState] = useState(PRERENDER || loadShowAll());
  const setShowAll = (f: (b: boolean) => boolean) =>
    setShowAllState((b) => {
      const next = f(b);
      try {
        localStorage.setItem(SHOW_ALL_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  const [tab, setTab] = useState<'viz' | 'map' | 'video'>('viz');
  const [allOpen, setAllOpen] = useState<boolean | undefined>(PRERENDER || undefined);

  const questions = ref ? allQuestions.filter((q) => q.topic.slug === ref.topic.slug) : [];

  const steps: Step[] = ref
    ? [
        ...ref.topic.sectionTitles.map((title, i) => ({
          id: `s${i}`,
          title,
          render: () => (content ? <Markdown src={content.sections[i]?.md ?? ''} /> : pendingView),
        })),
        {
          id: 'senior-signals',
          title: 'Senior signals',
          render: () =>
            !content ? (
              pendingView
            ) : (
              <>
                <section className="callout signals">
                  <h3>🎯 What interviewers expect at 9+ years</h3>
                  <ul>
                    {content.seniorSignals.map((s) => (
                      <li key={s}>
                        <Inline src={s} />
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="callout pitfalls">
                  <h3>⚠️ Pitfalls that sink senior candidates</h3>
                  <ul>
                    {content.pitfalls.map((s) => (
                      <li key={s}>
                        <Inline src={s} />
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            ),
        },
        {
          id: 'questions',
          title: 'Check yourself',
          render: () => (
            <>
              <div className="section-head">
                <p className="muted small" style={{ margin: 0 }}>
                  Answer out loud first, then compare with the model answer.
                </p>
                <button type="button" className="btn small" onClick={() => setAllOpen((o) => !o)}>
                  {allOpen ? 'Collapse all' : 'Reveal all answers'}
                </button>
              </div>
              <div className="qa-list">
                {questions.map((q) => (
                  <QuestionItem key={q.id} q={q} forceOpen={allOpen} />
                ))}
              </div>
            </>
          ),
        },
      ]
    : [];

  // reset per topic
  useEffect(() => {
    if (!ref) return;
    progress.visit(ref.topic.slug);
    document.title = `${ref.topic.title} · The Java Loom`;
    // Resume where the reader left off in this lesson (a #questions link still wins).
    const last = ref.topic.sectionTitles.length + 1;
    const saved = loadLessons()[ref.topic.slug];
    const clampStep = (n: number) => Math.max(0, Math.min(last, Math.floor(Number(n) || 0)));
    const quick = ref.topic.sectionTitles.findIndex((t) => t.startsWith('⚡'));
    const start =
      location.hash === '#questions' ? last : location.hash === '#quick' && quick >= 0 ? quick : clampStep(saved?.step ?? 0);
    if (location.hash === '#quick') {
      setShowAllState(false);
      // the playground above loads lazily and pushes the steps down, so keep them in view
      // until the page settles, and stop as soon as the reader scrolls on their own
      let userMoved = false;
      const stop = () => (userMoved = true);
      window.addEventListener('wheel', stop, { once: true, passive: true });
      window.addEventListener('touchmove', stop, { once: true, passive: true });
      for (const ms of [60, 400, 900, 1600]) {
        window.setTimeout(() => {
          if (!userMoved) scrollToDeck();
        }, ms);
      }
    }
    const seen = new Set<number>((saved?.visited ?? []).map(clampStep));
    seen.add(start);
    setStep(start);
    setVisited(seen);
    saveLesson(ref.topic.slug, start, seen);
    setTab('viz');
    setAllOpen(undefined);
    return () => {
      document.title = 'The Java Loom — Senior Java & Spring Boot Prep';
    };
  }, [ref, location.hash]);

  const go = (i: number, scroll = true) => {
    const n = Math.max(0, Math.min(steps.length - 1, i));
    const seen = new Set(visited).add(n);
    setStep(n);
    setVisited(seen);
    if (ref) saveLesson(ref.topic.slug, n, seen);
    if (scroll) document.getElementById('lesson-steps')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight') go(step + 1, false);
      if (e.key === 'ArrowLeft') go(step - 1, false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!ref) return <NotFound />;
  const { topic, category, index } = ref;
  const prev = allTopics[index - 1];
  const next = allTopics[index + 1];
  const isDone = done.includes(topic.slug);
  const viz = VIZ[topic.slug];
  const safeStep = Math.min(step, steps.length - 1);
  const current = steps[safeStep];
  const quickIdx = steps.findIndex((s) => s.title.startsWith('⚡'));
  const video = EXPLAINERS[topic.slug];

  return (
    <div className="page topic-page lesson" style={{ ['--accent' as string]: category.accent, ['--on-accent' as string]: onAccent(category.accent) }}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Topics</Link>
        <span>/</span>
        <span>
          {category.icon} {category.title}
        </span>
      </nav>
      <header className="topic-header lesson-head">
        <div>
          <h1>{topic.title}</h1>
          <div className="topic-meta">
            <LevelBadge level={topic.level} />
            <span className="muted">⏱ {topic.readTime} min</span>
            <span className="muted">❓ {questions.length} questions</span>
            {viz && <span className="muted">🎛 {viz.label}</span>}
          </div>
          <p className="lede">{topic.summary}</p>
          {quickIdx >= 0 && (
            <button
              type="button"
              className="btn quick-btn"
              onClick={() => {
                setShowAll(() => false);
                go(quickIdx, false);
                window.setTimeout(scrollToDeck, 60);
              }}
            >
              ⚡ Short on time? Get it in 2 minutes
            </button>
          )}
          {video && (
            <button
              type="button"
              className="btn video-btn"
              onClick={() => {
                setTab('video');
                window.setTimeout(() => document.getElementById('lesson-visual')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
              }}
            >
              🎬 Watch the {video.minutes}-minute animated video
            </button>
          )}
          <div className="tags">
            {topic.tags.map((t) => (
              <span key={t} className="tag">
                {t}
              </span>
            ))}
          </div>
        </div>
        <button type="button" className={`btn ${isDone ? 'done' : 'primary'}`} onClick={() => progress.toggleDone(topic.slug)}>
          {isDone ? '✓ Completed' : 'Mark as complete'}
        </button>
      </header>

      <section className="lesson-visual" id="lesson-visual" aria-label="Interactive visual">
        <div className="vis-tabs" role="tablist">
          {viz && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'viz'}
              className={`vis-tab ${tab === 'viz' ? 'is-active' : ''}`}
              onClick={() => setTab('viz')}
            >
              🎛 {viz.label}
            </button>
          )}
          {video && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'video'}
              className={`vis-tab ${tab === 'video' ? 'is-active' : ''}`}
              onClick={() => setTab('video')}
            >
              🎬 Video ({video.minutes} min)
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'map'}
            className={`vis-tab ${tab === 'map' || (!viz && tab !== 'video') ? 'is-active' : ''}`}
            onClick={() => setTab('map')}
          >
            ☰ Lesson map
          </button>
        </div>
        {video && tab === 'video' ? (
          <Suspense fallback={<p className="muted">Loading video…</p>}>
            <ExplainerView slug={topic.slug} />
          </Suspense>
        ) : viz && tab === 'viz' ? (
          <VizBoundary key={topic.slug}>
            <Suspense
              fallback={
                <div className="vis-loading" aria-busy="true">
                  <p className="muted">Loading playground…</p>
                </div>
              }
            >
              {PRERENDER ? <p className="muted">Loading playground…</p> : <viz.Component />}
            </Suspense>
          </VizBoundary>
        ) : (
          <div className="lesson-map">
            {steps.map((s, i) => (
              <button key={s.id} type="button" className={i === step ? 'is-current' : ''} onClick={() => go(i)}>
                <span className="num">{i + 1}</span>
                <span>{s.title}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <div id="lesson-steps" className="stepper">
        <div className="section-head">
          <span className="eyebrow" style={{ margin: 0 }}>
            In this lesson
          </span>
          <span className="row">
            <span className="muted small">
              Step {step + 1} of {steps.length} · use ← → keys
            </span>
            {!showAll && step > 0 && (
              <button
                type="button"
                className="btn small"
                title="Go back to step 1 and clear the ticks for this lesson"
                onClick={() => {
                  const fresh = new Set([0]);
                  setStep(0);
                  setVisited(fresh);
                  saveLesson(topic.slug, 0, fresh);
                }}
              >
                ↺ Start over
              </button>
            )}
            <button type="button" className="btn small" onClick={() => setShowAll((s) => !s)}>
              {showAll ? 'One step at a time' : 'Show all steps'}
            </button>
          </span>
        </div>
        {!showAll && (
          <div className="stepper-row">
            <button type="button" className="round" disabled={step === 0} aria-label="Previous step" onClick={() => go(step - 1, false)}>
              ‹
            </button>
            <ol className="stepper-dots">
              {steps.map((s, i) => (
                <li key={s.id} className={`${i === step ? 'is-active' : ''} ${visited.has(i) && i !== step ? 'is-done' : ''}`}>
                  <button type="button" onClick={() => go(i, false)}>
                    <span className="dot">{visited.has(i) && i !== step ? '✓' : i + 1}</span>
                    <span>{s.title}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className="round" disabled={step === steps.length - 1} aria-label="Next step" onClick={() => go(step + 1, false)}>
              ›
            </button>
          </div>
        )}
      </div>

      {showAll ? (
        steps.map((s, i) => (
          <section key={s.id} id={s.id} className="step-card" style={{ marginBottom: 16 }}>
            <div className="step-top">
              <span>
                Step {i + 1} / {steps.length}
              </span>
            </div>
            <h2>{s.title}</h2>
            {s.render()}
          </section>
        ))
      ) : (
        <section className="step-card" id={current.id}>
          <div className="step-top">
            <span>
              Step {step + 1} / {steps.length}
            </span>
            <span className="tag">{current.title}</span>
          </div>
          <h2>{current.title}</h2>
          {current.render()}
          <div className="step-nav">
            <button type="button" className="btn" disabled={step === 0} onClick={() => go(step - 1)}>
              ← Back
            </button>
            {step < steps.length - 1 ? (
              <button type="button" className="btn primary" onClick={() => go(step + 1)}>
                Next: {steps[step + 1].title} →
              </button>
            ) : (
              <button type="button" className={`btn ${isDone ? 'done' : 'primary'}`} onClick={() => progress.toggleDone(topic.slug)}>
                {isDone ? '✓ Completed' : 'Mark lesson complete'}
              </button>
            )}
          </div>
        </section>
      )}

      <nav className="pager" aria-label="Topic navigation" style={{ marginTop: 28 }}>
        {prev ? (
          <Link to={`/topic/${prev.topic.slug}`} className="pager-link">
            <span className="muted small">← Previous</span>
            <span>{prev.topic.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link to={`/topic/${next.topic.slug}`} className="pager-link next">
            <span className="muted small">Next →</span>
            <span>{next.topic.title}</span>
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </div>
  );
}
