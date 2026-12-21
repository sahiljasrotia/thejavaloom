import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, drawIn, enter, exit, introScene, line, outroScene, recapScene, scene, txt } from '../kit';
import type { Tone } from '../kit';

/*
 * Performance tuning for Spring Boot, explained from zero.
 * The motorway bottleneck and Little's Law, the measuring method, sizing HikariCP, the service that fell
 * over at 400 requests per second, and Kubernetes shutdown and CPU throttling.
 */

const intro = introScene({
  title: 'Performance\n**Tuning**',
  subtitle: 'Find the one bottleneck, then measure again',
  emoji: '🛣️ 📐 🔌 🔥 ☸️',
  say: [
    [0.3, 'Performance tuning, explained from zero.'],
    [3, 'How to find the real bottleneck, size a connection pool with one formula, and stop failed requests on every deploy.'],
  ],
});

/* ---------- 1. the motorway ---------- */
const ROAD: [string, Tone][] = [
  ['4 lanes', 'ok'],
  ['4 lanes', 'ok'],
  ['🚧 1 lane: the bridge', 'bad'],
  ['4 lanes', 'ok'],
];
const motorway = scene(
  'motorway',
  'Traffic moves at the narrowest point',
  30,
  [
    ...ROAD.map(([t, tone], i) => box(`r${i}`, 85 + i * 280, i === 2 ? 110 : 80, 260, i === 2 ? 60 : 120, t, { tone, size: 22, keys: enter(0.5 + i * 0.4) })),
    chip('wid', 85, 230, '✗ widening the other stretches does nothing', 'bad', { size: 22, keys: enter(5) }),
    txt('usual', 85, 290, 1110, 'usual bridges: 🗄️ database · 🌐 a slow downstream · 🔌 a pool · 🔥 CPU or GC', 22, { tone: 'ghost', keys: enter(9) }),
    box('law', 240, 350, 800, 100, 'in flight = rate × time', { sub: 'Little’s Law', tone: 'spring', size: 30, keys: enter(15) }),
    line('ex', 485, '400 requests/s × 0.25 s = **100 in flight**: threads, connections, database', 22, { tone: 'info', keys: enter(20) }),
  ],
  [
    [0.3, 'Traffic on a motorway moves at the speed of its narrowest point.'],
    [5, 'While one lane is closed at the bridge, widening every other stretch does nothing.'],
    [9, 'In a Spring Boot service, the bridge is usually the database, a slow downstream service, a pool that’s the wrong size, or CPU and GC.'],
    [15, 'One formula is worth memorizing: Little’s Law. Requests in flight equal the arrival rate, times how long each one takes.'],
    [20, 'Four hundred requests a second, at a quarter of a second each, is a hundred in flight. Every layer needs room for them.'],
  ],
);

/* ---------- 2. the method ---------- */
const STEPS: [string, string, Tone, number][] = [
  ['① reproduce', 'production-like load and data · Gatling, k6', 'none', 1],
  ['② watch saturation', 'which resource fills up first as load rises?', 'warn', 4],
  ['③ profile at the knee', 'async-profiler · JFR: CPU, allocation, wall-clock', 'info', 8],
  ['④ fix one thing', 'the biggest contributor only', 'ok', 12],
  ['⑤ measure again', 'and keep a regression test or alert', 'spring', 15],
];
const method = scene(
  'method',
  'The method, not a list of flags',
  21,
  [...STEPS.map(([t, sub, tone, a], i) => box(`s${i}`, 85 + i * 40, 64 + i * 92, 950, 76, t, { sub, tone, size: 24, keys: enter(a) }))],
  [
    [0.3, 'Don’t start with JVM flags. Start with a method.'],
    [1, 'Reproduce the problem with production-like load and data.'],
    [4, 'Raise the load, and watch which resource saturates first.'],
    [8, 'Profile right at that knee in the curve, with async-profiler or Flight Recorder.'],
    [12, 'Fix the biggest contributor, and only that.'],
    [15, 'Then measure again, and keep a test or an alert so it can’t come back.'],
  ],
);

/* ---------- 3. sizing the pool ---------- */
const hikari = scene(
  'hikari',
  'Connection pools: small and fast-failing',
  28,
  [
    box('big', 85, 64, 530, 110, 'pool of 100', { sub: 'the database thrashes on contention', tone: 'bad', size: 26, keys: enter(0.5) }),
    box('small', 665, 64, 530, 110, 'pool of 16', { sub: 'often faster: less contention in the DB', tone: 'ok', size: 26, keys: enter(4) }),
    box('pods', 85, 210, 1110, 90, '50 pods × 20 connections = 1,000', { sub: 'more than the database’s max_connections', tone: 'bad', size: 26, keys: enter(10) }),
    chip('pgb', 85, 320, '🔀 too many pods? put PgBouncer in front', 'info', { size: 22, keys: enter(15) }),
    chip('to', 85, 385, '⏱ connection-timeout: 2 s, not the 30 s default', 'warn', { size: 22, keys: [...enter(19), at(23, { text: '⏱ 2 s: overload fails fast instead of piling up', tone: 'ok' })] }),
  ],
  [
    [0.3, 'Bigger pools feel safer, but a hundred connections makes the database fight itself.'],
    [4, 'A small pool of around sixteen is often faster, because there’s less contention inside the database.'],
    [10, 'And multiply by your pods. Fifty pods with twenty connections each is a thousand: more than the database allows.'],
    [15, 'With that many pods, put a pooler like PgBouncer in front.'],
    [19, 'Lower the connection timeout from thirty seconds to about two, so overload fails fast, instead of piling up waiting requests.'],
  ],
);

/* ---------- 4. the 400 requests per second incident ---------- */
const SAT: [string, string, Tone][] = [
  ['Tomcat threads', '200 / 200', 'bad'],
  ['Hikari active', '10 / 10', 'bad'],
  ['Hikari pending', '180 waiting', 'bad'],
  ['database CPU', '35%', 'ok'],
  ['app CPU', '40%', 'ok'],
];
const incident = scene(
  'fell-over',
  'Falling over at 400 requests/s',
  42,
  [
    chip('sym', 85, 64, '💥 400 req/s: p99 120 ms → 6 s · “Connection is not available”', 'bad', { w: 820, size: 22, keys: [...enter(0.5), at(37, { text: '✅ 650 req/s at p99 140 ms · same hardware', tone: 'ok' })] }),
    ...SAT.map(([k, v, tone], i) => box(`m${i}`, 85 + i * 225, 130, 205, 80, v, { sub: k, tone, size: 24, keys: [...enter(4 + i * 0.6), ...exit(14)] })),
    txt('q', 85, 235, 1110, 'the database is idle: requests are **queueing for connections**', 24, { tone: 'warn', keys: [...enter(9), ...exit(14)] }),
    txt('jfr', 85, 130, 1110, 'JFR wall-clock: how long is each connection held?', 22, { tone: 'ghost', keys: enter(14.5) }),
    box('sql', 85, 175, 280, 70, 'SQL · 25 ms', { tone: 'ok', size: 22, keys: [...enter(15), at(24, { text: 'SQL · 25 ms', sub: 'the whole hold time now' })] }),
    box('http', 370, 175, 672, 70, '🌐 currency HTTP call · 60 ms · inside @Transactional', { tone: 'bad', size: 22, keys: [...enter(17), at(23, { tone: 'ok', text: '🌐 currency call · before the transaction' })] }),
    chip('idle', 85, 265, '🔌 the connection sits idle while HTTP waits', 'bad', { size: 22, keys: [...enter(19), ...exit(23)] }),
    box('ll', 85, 330, 1110, 80, '500 req/s × 0.025 s ≈ 12.5 busy → pool of 16 per pod', { sub: '6 pods × 16 = 96 connections: well under the limit', tone: 'spring', size: 24, keys: enter(28) }),
    chip('ft', 85, 440, '⏱ connection-timeout 30 s → 2 s', 'warn', { size: 22, keys: enter(33) }),
  ],
  [
    [0.3, 'A real case. A quote service is fine at three hundred requests a second. At four hundred, p99 jumps from 120 milliseconds to six seconds, and connection errors appear.'],
    [4, 'Reproduce it, and watch saturation. Every Tomcat thread is busy. All ten connections are in use, and a hundred and eighty threads are waiting.'],
    [9, 'But the database is only at thirty-five percent. It isn’t slow. Requests are queueing for connections.'],
    [14.5, 'Why are connections held so long? A wall-clock profile shows twenty-five milliseconds of SQL...'],
    [17, 'plus sixty milliseconds of an HTTP call to a currency service, made inside the transaction.'],
    [19, 'The connection sits idle the whole time.'],
    [23, 'Fetch the rate first, then open a short transaction. Hold time drops from eighty-five milliseconds to twenty-five.'],
    [28, 'Now size the pool with Little’s Law: five hundred a second, times twenty-five milliseconds, is about thirteen busy connections. A pool of sixteen.'],
    [33, 'And a two-second timeout, so overload fails fast.'],
    [37, 'Result: six hundred and fifty requests a second, at p99 140 milliseconds, on the same hardware.'],
  ],
);

/* ---------- 5. Kubernetes ---------- */
const K8S: [string, Tone, number][] = [
  ['🗑️ pod terminating', 'none', 3],
  ['😴 preStop: sleep 10', 'warn', 5],
  ['🚦 removed from the load balancer', 'info', 7],
  ['🛑 SIGTERM → drain in-flight requests', 'ok', 9],
];
const k8s = scene(
  'kubernetes',
  'Deploys without 502s',
  30,
  [
    chip('e', 85, 64, '💥 every rolling deploy: a burst of 502s', 'bad', { size: 22, keys: [...enter(0.5), at(13, { text: '✅ zero failed requests on deploy', tone: 'ok' })] }),
    ...K8S.map(([t, tone, a], i) => box(`k${i}`, 85 + i * 285, 130, 260, 80, t, { tone, size: 20, keys: enter(a) })),
    ...[0, 1, 2].map((i) => arrow(`ka${i}`, 347 + i * 285, 170, 368 + i * 285, 170, { tone: 'spring', keys: drawIn(4 + i * 2) })),
    line('gs', 245, '`server.shutdown: graceful` + a preStop sleep, because endpoint removal is asynchronous', 20, { tone: 'spring', keys: enter(10) }),
    chip('cpu', 85, 320, '🔥 tight CPU limit → the whole JVM is paused until the next 100 ms period', 'bad', { size: 22, keys: enter(17) }),
    chip('cpu2', 85, 380, '✓ latency-critical: CPU requests, generous or no limits', 'ok', { size: 22, keys: enter(22) }),
    chip('mem', 85, 440, '✓ memory requests = limits · -XX:MaxRAMPercentage=75', 'ok', { size: 22, keys: enter(25) }),
  ],
  [
    [0.3, 'Two Kubernetes traps. First: every deploy causes a burst of 502 errors.'],
    [3, 'When a pod is terminated, its removal from the load balancer happens asynchronously.'],
    [5, 'So add a short preStop sleep. Traffic stops arriving, and only then does Spring receive the signal and drain in-flight requests.'],
    [13, 'With graceful shutdown and that sleep, deploys fail zero requests.'],
    [17, 'Second: tight CPU limits. Use up the quota, and the whole JVM, garbage collector included, is paused until the next period. Latency spikes.'],
    [22, 'For latency-critical services, set CPU requests with generous limits, or none.'],
    [25, 'For memory, set requests equal to limits, and cap the heap at about seventy-five percent.'],
  ],
);

const recap = recapScene([
  ['🛣️  Find the one bottleneck; fix it; measure again', 'Find the one bottleneck, fix it, and measure again.'],
  ['📐  Little’s Law: in flight = rate × time', 'Little’s Law: in flight equals rate times time.'],
  ['🔌  Small pools, short timeouts; pool × pods ≤ DB limit', 'Small pools and short timeouts, within the database’s limit.'],
  ['🌐  No remote calls inside a transaction', 'No remote calls inside a transaction.'],
  ['😴  Graceful shutdown + preStop sleep', 'Graceful shutdown, plus a preStop sleep.'],
  ['🔥  Beware tight CPU limits: throttling', 'And beware tight CPU limits.'],
]);

const outro = outroScene({
  lab: 'Connection pool playground',
  blurb: 'size a pool and watch the queue',
  said: 'Now try it yourself: open the connection pool playground on The Java Loom, size a pool, and watch the queue.',
});

const spec: ExplainerSpec = {
  slug: 'performance-tuning',
  title: 'Performance Tuning',
  subtitle: 'Find the one bottleneck, then measure again',
  scenes: [intro, motorway, method, hikari, incident, k8s, recap, outro],
};

export default spec;
