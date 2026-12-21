import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, outroScene, recapScene, scene, txt } from '../kit';
import type { Tone } from '../kit';

/*
 * REST API design, explained from zero.
 * The post-office contract, a request through Spring MVC, one ProblemDetail error shape, idempotency keys for
 * payments, offset vs keyset pagination, and evolving an API without breaking clients.
 */

const intro = introScene({
  title: 'REST API\n**Design**',
  subtitle: 'A contract clients can rely on for years',
  emoji: '📮 🧾 🔑 📄 🧭',
  say: [
    [0.3, 'REST API design, explained from zero.'],
    [3, 'Honest status codes, one error format, and retries that never charge a card twice.'],
  ],
});

/* ---------- 1. the post office ---------- */
const VERBS: [string, string, Tone][] = [
  ['GET', 'look', 'info'],
  ['POST', 'deliver a new parcel', 'spring'],
  ['PUT', 'replace', 'b'],
  ['PATCH', 'adjust', 'b'],
  ['DELETE', 'remove', 'bad'],
];
const RECEIPTS: [string, Tone][] = [
  ['201 Created + Location', 'ok'],
  ['404 no such address', 'warn'],
  ['409 someone changed it first', 'warn'],
  ['429 come back later', 'bad'],
];
const post = scene(
  'post-office',
  'An API is a post office',
  27,
  [
    box('addr', 85, 64, 1110, 70, '📮 /customers/42/orders', { sub: 'resources are addresses: nouns, plural', tone: 'spring', size: 26, keys: enter(0.5) }),
    ...VERBS.map(([v, what, tone], i) => box(`v${i}`, 85 + i * 225, 165, 205, 80, v, { sub: what, tone, size: 24, keys: enter(5 + i * 0.6) })),
    txt('idem', 85, 262, 1110, 'GET, PUT and DELETE are **idempotent** · POST is not', 22, { tone: 'ghost', keys: enter(10) }),
    ...RECEIPTS.map(([t, tone], i) => chip(`r${i}`, 85 + (i % 2) * 560, 330 + Math.floor(i / 2) * 64, `🧾 ${t}`, tone, { size: 22, w: 530, keys: enter(14 + i * 1.2) })),
    line('never', 480, 'never **200** with an error inside the body', 24, { tone: 'bad', keys: enter(22) }),
  ],
  [
    [0.3, 'Think of an API as a well-run post office. Resources are addresses, like customers, forty-two, orders.'],
    [5, 'HTTP methods are what you do there. GET looks. POST delivers a new parcel. PUT replaces, PATCH adjusts, and DELETE removes.'],
    [10, 'GET, PUT and DELETE are idempotent: doing them twice is the same as once. POST is not.'],
    [14, 'Status codes are the receipt. 201, accepted, with a Location header. 404, no such address. 409, someone changed it first. 429, come back later.'],
    [22, 'And never send 200 with an error hidden in the body.'],
  ],
);

/* ---------- 2. a request through Spring MVC ---------- */
const FLOW: [string, string, number][] = [
  ['🧱 filters', 'security · CORS · tracing', 3],
  ['🚦 DispatcherServlet', 'finds the handler', 5],
  ['🧩 resolvers', '@RequestBody @Valid', 8],
  ['🎮 controller', 'calls the service', 11],
  ['📤 converter', 'response → JSON', 13],
];
const mvc = scene(
  'mvc-flow',
  'A request through Spring MVC',
  28,
  [
    ...FLOW.map(([t, sub, a], i) => box(`f${i}`, 85 + i * 225, 90, 205, 90, t, { sub, tone: 'none', size: 20, keys: [...enter(a), ...(i === 2 ? [at(18, { tone: 'bad', badge: '@Valid failed' })] : [])] })),
    ...[0, 1, 2, 3].map((i) => arrow(`fa${i}`, 291 + i * 225, 135, 309 + i * 225, 135, { tone: 'spring', keys: drawIn(4 + i * 2.5) })),
    chip('ok', 960, 215, '✅ 201 + JSON', 'ok', { size: 22, keys: enter(15) }),
    arrow('down', 412, 182, 412, 288, { tone: 'bad', keys: drawIn(18.5) }),
    box('adv', 260, 290, 400, 80, '@RestControllerAdvice', { sub: 'one global error handler', tone: 'warn', size: 22, keys: enter(19) }),
    arrow('out', 662, 330, 738, 330, { tone: 'bad', keys: drawIn(21) }),
    chip('bad', 740, 308, '400 ProblemDetail + field errors', 'bad', { size: 22, keys: enter(21.5) }),
    line('dto', 450, 'expose **DTOs**, not entities: the API stays when the schema changes', 22, { tone: 'ok', keys: enter(24) }),
  ],
  [
    [0.3, 'Follow one request through Spring MVC.'],
    [3, 'Servlet filters run first: security, CORS and tracing. Then the DispatcherServlet finds the matching controller method.'],
    [8, 'Argument resolvers turn the JSON body into a request object, and validate it.'],
    [11, 'Your controller calls the service, and a message converter writes the response as JSON.'],
    [18, 'If validation fails, the controller never runs. One global handler turns it into a 400, in the same shape as every other error.'],
    [24, 'And send DTOs, never entities. Then the API survives a schema change.'],
  ],
);

/* ---------- 3. one error shape ---------- */
const PROBLEM = [
  '{',
  '  "type":    "https://api.acme.com/problems/validation",',
  '  "title":   "Invalid request",',
  '  "status":  400,',
  '  "errors":  [{ "field": "amount", "message": "must be greater than 0" }],',
  '  "traceId": "4bf92f35…"',
  '}',
].join('\n');
const errors = scene(
  'problem-detail',
  'One error shape for every endpoint',
  24,
  [
    code('src', 85, 64, 1110, codeH(7, 20), PROBLEM, { size: 20, keys: [...enter(0.5), at(4, { hl: 1 }), at(8, { hl: 4 }), at(12, { hl: 5 }), at(17, { hl: -1 })] }),
    chip('rfc', 85, 330, '📐 RFC 9457 ProblemDetail · built into Spring 6', 'spring', { size: 22, keys: enter(2) }),
    chip('no', 85, 395, '🚫 no stack traces · no SQL · no internals', 'bad', { size: 22, keys: enter(15) }),
    chip('tid', 700, 395, '🔎 a trace id for support', 'info', { size: 22, keys: enter(12) }),
  ],
  [
    [0.3, 'Every error, from every endpoint, uses one shape: ProblemDetail, the standard built into Spring 6.'],
    [4, 'A type URI that names the problem, a title, and the status.'],
    [8, 'For validation, a list of field errors, so the client can highlight the right input.'],
    [12, 'And a trace id, so support can find the request in the logs.'],
    [15, 'Never leak stack traces, SQL or internal class names.'],
  ],
);

/* ---------- 4. idempotency keys ---------- */
const KEYS: [string, string, Tone, number][] = [
  ['new key', 'insert IN_PROGRESS · charge · store response', 'ok', 18],
  ['same key, completed', 'return the stored response · no second charge', 'ok', 23],
  ['same key, in progress', '409 Conflict', 'warn', 27],
  ['same key, different body', '422 Unprocessable Entity', 'bad', 30],
];
const idem = scene(
  'idempotency',
  'Retries that never charge twice',
  36,
  [
    box('app', 85, 70, 220, 80, '📱 mobile app', { tone: 'none', size: 22, keys: enter(0.5) }),
    box('api', 640, 70, 260, 80, 'POST /v1/payments', { tone: 'spring', size: 22, keys: enter(1) }),
    box('psp', 975, 70, 220, 80, '💳 card charged', { tone: 'ok', size: 22, keys: [...enter(3.5), at(8, { text: '💳 charged twice', tone: 'bad' }), at(15, { text: '💳 charged once', tone: 'ok' })] }),
    arrow('req', 307, 98, 638, 98, { tone: 'spring', text: 'pay €49.99', keys: drawIn(2) }),
    arrow('chg', 902, 110, 973, 110, { tone: 'ok', keys: drawIn(3) }),
    arrow('lost', 638, 128, 307, 128, { tone: 'bad', text: '⏱ response lost: timeout', keys: [...drawIn(5), ...exit(13)] }),
    chip('retry', 85, 180, '🔁 the app retries', 'warn', { size: 22, keys: [...enter(7), ...exit(13)] }),
    chip('hdr', 85, 180, '🔑 Idempotency-Key: 9f1c2b7e-…', 'info', { size: 22, keys: enter(13) }),
    txt('tbl', 85, 240, 1110, 'idempotency_keys · key is the **primary key**, so a duplicate insert fails', 22, { tone: 'ghost', keys: enter(15) }),
    ...KEYS.map(([k, v, tone, a], i) => box(`k${i}`, 85, 285 + i * 62, 1110, 52, `${k}  →  ${v}`, { tone, size: 20, keys: enter(a) })),
  ],
  [
    [0.3, 'A real problem: a mobile app pays for an order.'],
    [3, 'The card is charged, but the response is lost to a network timeout.'],
    [7, 'So the app retries, and the customer is charged twice.'],
    [13, 'The fix: the client sends an idempotency key, a UUID, with every attempt.'],
    [15, 'The server stores each key in a table, where the key is the primary key.'],
    [18, 'A new key: insert it as in progress, charge the card, and store the response.'],
    [23, 'The same key again, already completed: return the stored response. No second charge.'],
    [27, 'Still in progress: 409. Same key with a different body: 422.'],
  ],
);

/* ---------- 5. pagination ---------- */
const pages = scene(
  'pagination',
  'Pagination that scales',
  24,
  [
    box('off', 85, 70, 530, 110, '?page=2000&size=50', { sub: 'OFFSET 100000: scan and skip 100,000 rows', tone: 'bad', size: 24, keys: enter(0.5) }),
    chip('o1', 85, 200, '🐢 slower on every page', 'bad', { size: 22, keys: enter(4) }),
    chip('o2', 85, 255, '🔀 rows shift when others insert', 'warn', { size: 22, keys: enter(6) }),
    box('key', 665, 70, 530, 110, '?after=2024-05-01T10:00Z_9812', { sub: 'WHERE (created_at, id) > (?, ?) LIMIT 50', tone: 'ok', size: 22, keys: enter(10) }),
    chip('k1', 665, 200, '⚡ uses the index: same speed on every page', 'ok', { size: 22, keys: enter(14) }),
    chip('k2', 665, 255, '📌 stable while rows are added', 'ok', { size: 22, keys: enter(16) }),
    line('sd', 380, 'Spring Data: `ScrollPosition` and `Window`', 24, { tone: 'spring', keys: enter(19) }),
  ],
  [
    [0.3, 'Now a list with a million rows. Offset pagination asks for page two thousand.'],
    [4, 'The database scans and throws away a hundred thousand rows, every time. And rows shift when someone inserts.'],
    [10, 'Keyset, or cursor, pagination asks for fifty rows after the last one you saw.'],
    [14, 'It uses the index, so every page is as fast as the first, and stays stable while rows are added.'],
    [19, 'Spring Data supports it with ScrollPosition and Window.'],
  ],
);

/* ---------- 6. evolving the API ---------- */
const evolve = scene(
  'evolve',
  'Change it without breaking clients',
  26,
  [
    chip('add', 85, 70, '➕ new optional field: fine, clients ignore it', 'ok', { size: 24, keys: enter(0.5) }),
    chip('brk', 85, 135, '💥 renamed or removed field: breaking', 'bad', { size: 24, keys: enter(4) }),
    box('v1', 85, 220, 500, 90, '/v1/payments', { sub: 'Deprecation + Sunset headers', tone: 'warn', size: 24, keys: enter(8) }),
    box('v2', 695, 220, 500, 90, '/v2/payments', { sub: 'the breaking change lives here', tone: 'ok', size: 24, keys: enter(8.5) }),
    arrow('mig', 587, 265, 693, 265, { tone: 'spring', keys: drawIn(9) }),
    chip('m', 85, 345, '📊 measure who still calls /v1 before removing it', 'info', { size: 22, keys: enter(13) }),
    chip('ct', 85, 405, '🤝 contract tests catch breaks before release', 'info', { size: 22, keys: enter(17) }),
    chip('to', 85, 465, '⏱ outbound calls: connect and read timeouts, always', 'warn', { size: 22, keys: enter(21) }),
  ],
  [
    [0.3, 'Clients depend on you for years. Adding an optional field is safe: good clients ignore what they don’t know.'],
    [4, 'Renaming or removing a field breaks them.'],
    [8, 'So a breaking change becomes version two. Version one announces its end with Deprecation and Sunset headers.'],
    [13, 'Measure who still calls version one, before you remove it.'],
    [17, 'Contract tests catch accidental breaks before release.'],
    [21, 'And for the APIs you call: set connect and read timeouts, every time.'],
  ],
);

const recap = recapScene([
  ['📮  Nouns for URLs; methods say what you do', 'Nouns for URLs, and methods say what you do.'],
  ['🧾  Honest status codes: 201, 404, 409, 429', 'Honest status codes. Never 200 with an error.'],
  ['📐  One ProblemDetail shape for every error', 'One ProblemDetail shape for every error.'],
  ['🔑  Idempotency keys make POST retries safe', 'Idempotency keys make POST retries safe.'],
  ['📄  Keyset pagination for big lists', 'Use keyset pagination for big lists.'],
  ['🧭  Additive changes; version only to break', 'Make additive changes, and version only when you must break.'],
]);

const outro = outroScene({
  lab: 'Idempotency lab',
  blurb: 'retry a payment and see what stops the double charge',
  said: 'Now try it yourself: open the idempotency lab on The Java Loom, retry a payment, and see what stops the double charge.',
});

const spec: ExplainerSpec = {
  slug: 'rest-api-design',
  title: 'REST API Design',
  subtitle: 'A contract clients can rely on for years',
  scenes: [intro, post, mvc, errors, idem, pages, evolve, recap, outro],
};

export default spec;
