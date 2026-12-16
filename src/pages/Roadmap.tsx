import { Link } from 'react-router-dom';
import { topicBySlug } from '../content';
import { useProgress } from '../store';
import { usePageTitle } from '../usePageTitle';

const PLAN: { week: string; theme: string; goal: string; slugs: string[]; drill: string }[] = [
  {
    week: 'Week 1',
    theme: 'JVM foundations',
    goal: 'Explain memory, GC and every major collection at the level of production incidents.',
    slugs: ['jvm-architecture-memory', 'garbage-collection', 'collections-internals', 'hashmap-vs-concurrenthashmap', 'lists-deques-queues', 'ordered-sorted-maps', 'object-contracts-generics'],
    drill: 'Read a real GC log; take and analyse a heap dump of a toy app with Eclipse MAT.',
  },
  {
    week: 'Week 2',
    theme: 'Concurrency & modern Java',
    goal: 'Reason about visibility, contention and async composition without hand-waving.',
    slugs: ['java-memory-model', 'locks-synchronizers', 'concurrent-collections', 'executors-thread-pools', 'completablefuture', 'virtual-threads', 'modern-java'],
    drill: 'Write a bounded producer–consumer, a fan-out with timeouts, and a virtual-thread load test.',
  },
  {
    week: 'Week 3',
    theme: 'Spring internals',
    goal: 'Describe exactly what the container and proxies do — and the bugs that follow.',
    slugs: ['ioc-bean-lifecycle', 'aop-proxies', 'transactions', 'boot-autoconfiguration'],
    drill: 'Build a tiny custom starter with ApplicationContextRunner tests; reproduce the self-invocation bug.',
  },
  {
    week: 'Week 4',
    theme: 'Spring Boot in production',
    goal: 'Show you have run, secured, tested and tuned Boot services at scale.',
    slugs: ['rest-api-design', 'jpa-hibernate', 'spring-security', 'testing-strategy', 'observability', 'performance-tuning'],
    drill: 'Find and fix an N+1 with a query-count test; wire Testcontainers + Micrometer tracing end to end.',
  },
  {
    week: 'Week 5',
    theme: 'Distributed systems',
    goal: 'Design for partial failure and eventual consistency with concrete patterns.',
    slugs: ['microservice-patterns', 'resilience-patterns', 'kafka-messaging', 'caching-redis', 'spring-cloud'],
    drill: 'Implement an outbox + idempotent Kafka consumer; tune a Resilience4j circuit breaker under chaos.',
  },
  {
    week: 'Week 6',
    theme: 'gRPC & AWS',
    goal: 'Show you can run Java services across the wire and in the cloud: contracts, deadlines, IAM, queues and cold starts.',
    slugs: ['grpc-protobuf', 'grpc-spring-boot', 'grpc-production', 'aws-compute-java', 'aws-messaging-data', 'aws-security-resilience'],
    drill: 'Evolve a .proto with buf breaking in CI; propagate deadlines across two gRPC hops; build an idempotent SQS consumer with a DLQ; enable SnapStart on a Spring Boot Lambda and measure.',
  },
  {
    week: 'Week 7',
    theme: 'Docker & Kubernetes',
    goal: 'Ship Java services as small, fast images and run them on Kubernetes without dropped requests or CPU surprises.',
    slugs: ['docker-java-images', 'kubernetes-spring-boot', 'jvm-resources-kubernetes'],
    drill: 'Turn a fat-jar Dockerfile into a layered multi-stage build and compare pushed MB; run a rolling deploy under load with and without a preStop hook; measure CFS throttling with and without a CPU limit.',
  },
  {
    week: 'Week 8',
    theme: 'Design rounds & leadership',
    goal: 'Drive system design sessions and tell crisp, quantified leadership stories.',
    slugs: ['design-patterns', 'system-design-java', 'leadership-behavioral'],
    drill: 'Do 3 timed mock system designs; write 8–10 STAR+ stories with numbers; mock behavioral with a peer.',
  },
];

const CHECKLIST = [
  'Two-minute pitch: who you are, scope you own, the impact you’ve had.',
  'Three systems you can whiteboard end to end, with numbers and trade-offs.',
  'One production incident story with detection → mitigation → root cause → follow-ups.',
  'Know your current stack versions (Java, Boot, Kafka, Postgres) and why.',
  'Practise coding in a plain editor: collections, streams, concurrency utilities without autocomplete.',
  'Prepare questions for them: decision-making, on-call, how senior/staff is scoped.',
];

export function Roadmap() {
  usePageTitle('8-week senior Java prep roadmap · The Java Loom');
  const { done } = useProgress();
  return (
    <div className="page">
      <header className="page-header">
        <h1>8-week senior prep roadmap</h1>
        <p className="lede">
          A focused plan for experienced engineers: ~1–1.5 hours on weekdays plus a hands-on drill each weekend.
          Short on time? Weeks 2, 3 and 5 are where senior Java/Spring loops are won or lost.
        </p>
      </header>

      <ol className="timeline">
        {PLAN.map((w) => {
          const refs = w.slugs.map((s) => topicBySlug.get(s)).filter((r) => r !== undefined);
          const completed = refs.filter((r) => done.includes(r.topic.slug)).length;
          return (
            <li key={w.week} className="timeline-item">
              <div className="timeline-marker" aria-hidden>
                {completed === refs.length ? '✓' : w.week.split(' ')[1]}
              </div>
              <div className="timeline-card">
                <div className="timeline-head">
                  <span className="track-num">{w.week}</span>
                  <span className="muted small">
                    {completed}/{refs.length} done
                  </span>
                </div>
                <h2>{w.theme}</h2>
                <p className="muted">{w.goal}</p>
                <ul className="chip-list">
                  {refs.map((r) => (
                    <li key={r.topic.slug}>
                      <Link
                        to={`/topic/${r.topic.slug}`}
                        className={`chip ${done.includes(r.topic.slug) ? 'done' : ''}`}
                        style={{ ['--accent' as string]: r.category.accent }}
                      >
                        {done.includes(r.topic.slug) ? '✓ ' : ''}
                        {r.topic.title}
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="drill">
                  <b>Weekend drill:</b> {w.drill}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      <section className="panel">
        <h2>Interview-week checklist</h2>
        <ul className="checklist">
          {CHECKLIST.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
