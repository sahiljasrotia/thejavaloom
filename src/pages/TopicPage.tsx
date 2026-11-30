import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { allQuestions, allTopics, topicBySlug } from '../content';
import { Inline, LevelBadge, Markdown, QuestionItem } from '../components/ui';
import { extractToc } from '../markdown';
import { progress, useProgress } from '../store';
import { NotFound } from './NotFound';

export function TopicPage() {
  const { slug = '' } = useParams();
  const ref = topicBySlug.get(slug);
  const { done } = useProgress();
  const [allOpen, setAllOpen] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    if (ref) {
      progress.visit(ref.topic.slug);
      document.title = `${ref.topic.title} · The Java Loom`;
    }
    setAllOpen(undefined);
    return () => {
      document.title = 'The Java Loom — Senior Java & Spring Boot Prep';
    };
  }, [ref]);

  const toc = useMemo(() => (ref ? extractToc(ref.topic.body).filter((t) => t.depth === 2) : []), [ref]);

  if (!ref) return <NotFound />;
  const { topic, category, index } = ref;
  const prev = allTopics[index - 1];
  const next = allTopics[index + 1];
  const questions = allQuestions.filter((q) => q.topic.slug === topic.slug);
  const isDone = done.includes(topic.slug);

  return (
    <div className="page topic-page" style={{ ['--accent' as string]: category.accent }}>
      <div className="topic-layout">
        <article className="topic-main">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link to="/">Topics</Link>
            <span>/</span>
            <span>
              {category.icon} {category.title}
            </span>
          </nav>
          <header className="topic-header">
            <h1>{topic.title}</h1>
            <div className="topic-meta">
              <LevelBadge level={topic.level} />
              <span className="muted">⏱ {topic.readTime} min read</span>
              <span className="muted">❓ {questions.length} questions</span>
            </div>
            <p className="lede">{topic.summary}</p>
            <div className="tags">
              {topic.tags.map((t) => (
                <span key={t} className="tag">
                  {t}
                </span>
              ))}
            </div>
            <button
              type="button"
              className={`btn ${isDone ? 'done' : 'primary'}`}
              onClick={() => progress.toggleDone(topic.slug)}
            >
              {isDone ? '✓ Completed' : 'Mark as complete'}
            </button>
          </header>

          <Markdown src={topic.body} />

          {topic.seniorSignals.length > 0 && (
            <section className="callout signals" id="senior-signals">
              <h2>🎯 What interviewers expect at 9+ years</h2>
              <ul>
                {topic.seniorSignals.map((s) => (
                  <li key={s}>
                    <Inline src={s} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {topic.pitfalls.length > 0 && (
            <section className="callout pitfalls" id="pitfalls">
              <h2>⚠️ Pitfalls that sink senior candidates</h2>
              <ul>
                {topic.pitfalls.map((s) => (
                  <li key={s}>
                    <Inline src={s} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section id="questions" className="questions-section">
            <div className="section-head">
              <h2>Interview questions</h2>
              <button type="button" className="btn small" onClick={() => setAllOpen((o) => !o)}>
                {allOpen ? 'Collapse all' : 'Reveal all answers'}
              </button>
            </div>
            <p className="muted small">Answer out loud first, then compare with the model answer.</p>
            <div className="qa-list">
              {questions.map((q) => (
                <QuestionItem key={q.id} q={q} forceOpen={allOpen} />
              ))}
            </div>
          </section>

          <div className="topic-footer-actions">
            <button
              type="button"
              className={`btn ${isDone ? 'done' : 'primary'}`}
              onClick={() => progress.toggleDone(topic.slug)}
            >
              {isDone ? '✓ Completed' : 'Mark as complete'}
            </button>
          </div>

          <nav className="pager" aria-label="Topic navigation">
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
        </article>

        <aside className="toc" aria-label="On this page">
          <div className="toc-inner">
            <span className="toc-title">On this page</span>
            <ul>
              {toc.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`}>{t.text}</a>
                </li>
              ))}
              <li>
                <a href="#senior-signals">Senior signals</a>
              </li>
              <li>
                <a href="#pitfalls">Pitfalls</a>
              </li>
              <li>
                <a href="#questions">Interview questions</a>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
