import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, outroScene, panel, recapScene, scene, txt } from '../kit';
import type { Tone } from '../kit';

/*
 * Observability for Spring Boot, explained from zero.
 * The hospital (metrics, traces, logs, probes, SLOs), liveness vs readiness, RED/USE and cardinality,
 * trace ids across services and logs, and the slow-checkout investigation from the lesson.
 */

const intro = introScene({
  title: 'Observability',
  subtitle: 'What is wrong, where, and why',
  emoji: '🩺 🧭 📝 💓 🎯',
  say: [
    [0.3, 'Observability, explained from zero.'],
    [3, 'Metrics, traces and logs, the health probe that restarts every pod, and how to find a slow request’s real cause.'],
  ],
});

/* ---------- 1. the hospital ---------- */
const SIGNALS: [string, string, string, Tone, number][] = [
  ['💓 metrics', 'the vital signs', 'is something wrong?', 'ok', 3],
  ['🧭 traces', 'the patient’s journey', 'where did the time go?', 'info', 8],
  ['📝 logs', 'the doctor’s notes', 'what exactly happened?', 'warn', 13],
];
const hospital = scene(
  'hospital',
  'Running a hospital',
  25,
  [
    ...SIGNALS.flatMap(([t, sub, q, tone, a], i) => [
      box(`s${i}`, 85 + i * 380, 80, 350, 110, t, { sub, tone, size: 26, keys: enter(a) }),
      txt(`q${i}`, 85 + i * 380, 205, 350, q, 22, { tone: 'ghost', keys: enter(a + 1) }),
    ]),
    chip('id', 85, 285, '🔗 one trace id ties all three together', 'spring', { size: 24, keys: enter(17) }),
    chip('slo', 85, 360, '🎯 SLO: 99.9% of checkouts under 300 ms, over 30 days', 'b', { size: 24, keys: enter(20) }),
  ],
  [
    [0.3, 'Think of running a hospital.'],
    [3, 'Metrics are the vital signs on the monitor. Cheap to collect all the time, and great for alarms. But they don’t tell you why.'],
    [8, 'Traces are the patient’s journey through departments. They show where the time went, across services.'],
    [13, 'Logs are the doctor’s notes: exactly what happened, with context.'],
    [17, 'And one trace id connects all three.'],
    [20, 'The SLO is the hospital’s promise, like ninety-nine point nine percent of checkouts in under three hundred milliseconds.'],
  ],
);

/* ---------- 2. liveness vs readiness ---------- */
const PODS = [0, 1, 2, 3];
const probes = scene(
  'probes',
  'Liveness vs readiness',
  32,
  [
    box('live', 85, 64, 530, 110, '💓 liveness', { sub: 'is the process broken? fail → restart', tone: 'bad', size: 26, keys: enter(0.5) }),
    box('ready', 665, 64, 530, 110, '🚦 readiness', { sub: 'can it take traffic now? fail → no traffic', tone: 'warn', size: 26, keys: enter(5) }),
    box('db', 465, 210, 350, 70, '🗄️ database blip · 20 s', { tone: 'bad', size: 22, keys: enter(11) }),
    ...PODS.map((i) =>
      box(`p${i}`, 85 + i * 285, 320, 255, 80, `pod ${i + 1}`, {
        sub: 'liveness checks the DB',
        tone: 'none',
        size: 22,
        keys: [...enter(11.5 + i * 0.2), at(14 + i * 0.3, { sub: '🔁 restarting', tone: 'bad' }), at(23, { sub: 'liveness: process only', tone: 'ok' })],
      }),
    ),
    txt('cas', 85, 420, 1110, 'every pod restarts at once: a blip becomes an outage', 22, { tone: 'bad', keys: [...enter(16), ...exit(22)] }),
    line('rule', 455, 'liveness: **process-local only** · readiness: may check critical dependencies', 22, { tone: 'ok', keys: enter(23) }),
    line('port', 510, 'Actuator on its own port: `/actuator/health/liveness` and `/readiness`', 20, { tone: 'spring', keys: enter(28) }),
  ],
  [
    [0.3, 'Kubernetes asks two questions. Liveness: is this process broken beyond repair? If it fails, the container restarts.'],
    [5, 'Readiness: can it take traffic right now? If it fails, the pod is just taken out of the load balancer.'],
    [11, 'Now a mistake. Liveness checks the database, and the database has a twenty-second blip.'],
    [14, 'Every pod fails liveness at the same moment, and Kubernetes restarts all of them. A blip becomes an outage.'],
    [23, 'So liveness checks only the process itself. Readiness may check critical dependencies.'],
    [28, 'Actuator exposes both probes. Serve them on a separate management port.'],
  ],
);

/* ---------- 3. metrics that matter ---------- */
const metrics = scene(
  'metrics',
  'Metrics that matter',
  28,
  [
    panel('red', 85, 64, 530, 200, '🔴 RED · for every service', 'bad', { keys: enter(0.5) }),
    ...['Rate', 'Errors', 'Duration'].map((t, i) => chip(`r${i}`, 115 + i * 165, 140, t, 'bad', { size: 22, w: 150, keys: enter(1.5 + i * 0.5) })),
    txt('rn', 110, 210, 480, 'http.server.requests', 20, { tone: 'ghost', keys: enter(3) }),
    panel('use', 665, 64, 530, 200, '📊 USE · for every resource', 'info', { keys: enter(5) }),
    ...['Utilization', 'Saturation', 'Errors'].map((t, i) => chip(`u${i}`, 690 + i * 165, 140, t, 'info', { size: 20, w: 155, keys: enter(6 + i * 0.5) })),
    txt('un', 690, 210, 480, 'pools · queues · GC · consumer lag', 20, { tone: 'ghost', keys: enter(7.5) }),
    chip('hist', 85, 300, '📈 publish histograms: compute p99 in Prometheus, across pods', 'ok', { size: 22, keys: enter(12) }),
    chip('card', 85, 365, '💥 tag = orderId → a million time series', 'bad', { size: 22, keys: [...enter(18), at(23, { text: '✓ tag = /orders/{id} template · never raw ids', tone: 'ok' })] }),
  ],
  [
    [0.3, 'Which metrics? For every service, RED: request rate, errors, and duration.'],
    [5, 'For every resource, like a connection pool, a queue or the garbage collector, USE: utilization, saturation, and errors.'],
    [12, 'Publish latency histograms, and compute percentiles in Prometheus. Percentiles from separate pods can’t be averaged.'],
    [18, 'And watch cardinality. Every distinct tag value is a new time series. Tag with an order id, and you create millions.'],
    [23, 'Tag with the URL template instead, never raw ids.'],
  ],
);

/* ---------- 4. tracing and logs ---------- */
const TRACEPARENT = 'traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
const LOG = '{"level":"WARN","service":"inventory","traceId":"4bf92f35…","msg":"lock wait 2.4 s on stock"}';
const tracing = scene(
  'tracing',
  'One trace id, everywhere',
  27,
  [
    box('a', 85, 70, 250, 80, 'checkout', { tone: 'spring', size: 22, keys: enter(0.5) }),
    box('b', 515, 70, 250, 80, 'inventory', { tone: 'spring', size: 22, keys: enter(1) }),
    box('c', 945, 70, 250, 80, 'Kafka → billing', { tone: 'spring', size: 22, keys: enter(1.5) }),
    arrow('ab', 337, 110, 513, 110, { tone: 'info', keys: drawIn(2) }),
    arrow('bc', 767, 110, 943, 110, { tone: 'info', keys: drawIn(2.5) }),
    code('tp', 85, 180, 1110, codeH(1, 19), TRACEPARENT, { size: 19, keys: enter(3.5) }),
    chip('mdc', 85, 260, '🧵 traceId goes into the MDC → every log line', 'info', { size: 22, keys: enter(9) }),
    code('log', 85, 320, 1110, codeH(1, 18), LOG, { size: 18, keys: enter(11) }),
    chip('bld', 85, 400, '⚠️ build clients from the injected RestClient.Builder, or the header is lost', 'warn', { size: 20, keys: enter(16) }),
    chip('smp', 85, 455, '🎲 sample 10% · keep every error and slow trace', 'ok', { size: 20, keys: enter(21) }),
  ],
  [
    [0.3, 'A request crosses three services and a Kafka topic.'],
    [3.5, 'Micrometer Tracing passes a traceparent header along every hop. The trace id stays the same; each hop adds a span.'],
    [9, 'It also puts the trace id into the logging context, so every log line carries it.'],
    [11, 'Log as structured JSON, one event per line. Then a single search finds every line from one request.'],
    [16, 'One catch: build HTTP clients from the injected builder, or the header isn’t sent.'],
    [21, 'And sample: keep a share of normal traces, but every error and every slow one.'],
  ],
);

/* ---------- 5. the slow checkout ---------- */
const SPANS: [string, number, number, Tone][] = [
  ['POST /checkout · 2,740 ms', 0, 1110, 'none'],
  ['pricing GET /quote · 120 ms', 0, 60, 'ok'],
  ['inventory POST /reserve · 2,450 ms', 70, 990, 'warn'],
  ['SELECT … FOR UPDATE on stock · 2,410 ms', 90, 970, 'bad'],
];
const incident = scene(
  'slow-checkout',
  '“Checkout is slow”',
  40,
  [
    chip('alert', 85, 64, '🚨 checkout SLO burn rate 14× · p99 400 ms → 2.8 s', 'bad', { size: 22, keys: [...enter(0.5), at(33, { text: '✅ burn rate back to normal', tone: 'ok' })] }),
    chip('fine', 85, 120, 'CPU ✓ memory ✓ GC ✓', 'ok', { size: 20, keys: enter(4) }),
    chip('m', 420, 120, '📈 only POST /checkout · on every pod', 'info', { size: 20, keys: enter(7) }),
    ...SPANS.map(([t, x, w, tone], i) => box(`sp${i}`, 85 + x, 190 + i * 62, Math.max(w, 330), 50, t, { tone, size: 18, keys: enter(12 + i * 1.5) })),
    chip('lg', 85, 450, '📝 logs for that traceId: lock waits · a new nightly report holds row locks', 'warn', { size: 20, keys: enter(22) }),
    chip('fx', 85, 505, '🛠 report → read replica now · rewrite it · add a lock-wait metric', 'ok', { size: 20, keys: enter(28) }),
  ],
  [
    [0.3, 'A real investigation. An alert fires: the checkout SLO is burning fourteen times too fast. p99 jumped from four hundred milliseconds to almost three seconds.'],
    [4, 'CPU, memory and GC all look normal.'],
    [7, 'Metrics by endpoint and pod narrow it down: only checkout, and on every pod. Not one bad node.'],
    [12, 'Open a slow trace from the latency graph. Pricing is quick.'],
    [15, 'Inventory takes two and a half seconds, almost all of it in one select for update, waiting for a row lock.'],
    [22, 'Search the logs by the same trace id: lock waits. An hour ago, a deploy added a nightly report that holds locks on the stock table.'],
    [28, 'Move the report to the read replica now, rewrite it later, and add a lock-wait metric, so next time the dashboard says it first.'],
  ],
);

const recap = recapScene([
  ['💓  Metrics notice · traces locate · logs explain', 'Metrics notice, traces locate, and logs explain.'],
  ['🚦  Liveness: process only. Readiness: can I serve?', 'Liveness checks only the process. Readiness asks: can I serve?'],
  ['🔴  RED for services, USE for resources', 'RED for services, USE for resources.'],
  ['💥  Never tag metrics with ids', 'Never tag metrics with ids.'],
  ['🔗  One trace id in every span and log line', 'One trace id in every span and every log line.'],
  ['🎯  Alert on SLO burn rate, not CPU', 'Alert on SLO burn rate, not on CPU.'],
]);

const outro = outroScene({
  lab: 'Kubernetes probe lab',
  blurb: 'break a dependency and watch the probes',
  said: 'Now try it yourself: open the Kubernetes probe lab on The Java Loom, break a dependency, and watch what the probes do.',
});

const spec: ExplainerSpec = {
  slug: 'observability',
  title: 'Observability',
  subtitle: 'What is wrong, where, and why',
  scenes: [intro, hospital, probes, metrics, tracing, incident, recap, outro],
};

export default spec;
