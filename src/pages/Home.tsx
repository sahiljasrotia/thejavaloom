import { Link } from 'react-router-dom';
import { allQuestions, allTopics, categories, stats, topicBySlug } from '../content';
import { LevelBadge, ProgressBar } from '../components/ui';
import { useProgress } from '../store';
import { EXPLAINERS } from '../explainers/registry';

export function Home() {
  const { done, known, lastTopic } = useProgress();
  const resume = lastTopic ? topicBySlug.get(lastTopic) : undefined;
  const nextUp = allTopics.find((r) => !done.includes(r.topic.slug)) ?? allTopics[0];
  const cta = resume && !done.includes(resume.topic.slug) ? resume : nextUp;

  return (
    <div className="page home">
      <section className="hero">
        <p className="eyebrow">{stats.playgrounds} interactive playgrounds · for engineers with 9+ years of experience</p>
        <h1>
          Senior <span className="java">Java</span> &amp; <span className="spring">Spring Boot</span> interview prep,
          made easy.
        </h1>
        <p className="lede">
          Learn it by breaking it: leak memory until the GC gives up, race two threads on a counter, deadlock a
          transfer, starve a thread pool, trigger N+1 queries, kill a Kafka consumer, start a retry storm — then
          read the deep dive and answer the questions interviewers ask senior and staff engineers.
        </p>
        <p className="quick-note">
          ⚡ <b>Short on focus time?</b> Every lesson starts with a 2-minute card version: one idea per card, then one
          quick question.
        </p>
        <div className="hero-cta">
          <Link className="btn primary" to={`/topic/${cta.topic.slug}`}>
            {done.length ? 'Continue' : 'Start'}: {cta.topic.title} →
          </Link>
          <Link className="btn quick-btn" to={`/topic/${cta.topic.slug}#quick`}>
            ⚡ 2-minute version
          </Link>
          <Link className="btn" to="/topic/kafka-messaging">
            Open the Kafka playground
          </Link>
          <Link className="btn" to="/day-before">
            🗓 Interview tomorrow?
          </Link>
        </div>
        <div className="hero-stats">
          <div>
            <b>{stats.topics}</b>
            <span>deep-dive topics</span>
          </div>
          <div>
            <b>{stats.questions}</b>
            <span>senior-level Q&amp;As</span>
          </div>
          <div>
            <b>~{stats.hours}h</b>
            <span>of focused reading</span>
          </div>
          <div>
            <b>{stats.playgrounds}</b>
            <span>interactive playgrounds</span>
          </div>
        </div>
      </section>

      <section className="panel progress-panel">
        <div>
          <h2>Your progress</h2>
          <p className="muted">Mark topics complete and rate yourself in practice mode. Saved in this browser.</p>
        </div>
        <div className="progress-grid">
          <div>
            <span className="muted small">Topics completed</span>
            <ProgressBar value={done.length} total={stats.topics} />
          </div>
          <div>
            <span className="muted small">Questions you know</span>
            <ProgressBar value={known.filter((k) => allQuestions.some((q) => q.id === k)).length} total={stats.questions} />
          </div>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>Learning tracks</h2>
          <Link to="/roadmap" className="muted-link">
            See the 8-week plan →
          </Link>
        </div>
        <div className="track-grid">
          {categories.map((c, i) => {
            const completed = c.topics.filter((t) => done.includes(t.slug)).length;
            return (
              <article key={c.id} className="track" style={{ ['--accent' as string]: c.accent }}>
                <header>
                  <span className="track-icon" aria-hidden>
                    {c.icon}
                  </span>
                  <div>
                    <span className="track-num">Track {i + 1}</span>
                    <h3>{c.title}</h3>
                  </div>
                </header>
                <p>{c.blurb}</p>
                <ul>
                  {c.topics.map((t) => (
                    <li key={t.slug}>
                      <Link to={`/topic/${t.slug}`}>
                        <span className={`check ${done.includes(t.slug) ? 'done' : ''}`} aria-hidden>
                          {done.includes(t.slug) ? '✓' : ''}
                        </span>
                        <span className="track-topic">
                          {t.title}
                          {EXPLAINERS[t.slug] && (
                            <span className="has-video" title="Has an animated video" aria-label="Has a video">
                              {' '}
                              🎬
                            </span>
                          )}
                        </span>
                        <LevelBadge level={t.level} />
                      </Link>
                    </li>
                  ))}
                </ul>
                <ProgressBar value={completed} total={c.topics.length} />
              </article>
            );
          })}
        </div>
      </section>

      <section className="how">
        <h2>How to use it</h2>
        <div className="how-grid">
          <div className="how-step">
            <span>1</span>
            <h3>Break it in the playground</h3>
            <p>Every lesson opens with a simulator. Pick a break-it scenario, press Run, and watch exactly what fails and why.</p>
          </div>
          <div className="how-step">
            <span>2</span>
            <h3>Step through the lesson</h3>
            <p>Internals with production-grade code, then what a 9+ year candidate is expected to show and the pitfalls that sink interviews.</p>
          </div>
          <div className="how-step">
            <span>3</span>
            <h3>Answer out loud</h3>
            <p>Try each question before revealing the model answer. Use flashcards to drill weak spots.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
