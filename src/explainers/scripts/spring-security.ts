import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, outroScene, panel, recapScene, scene, txt } from '../kit';
import type { Tone } from '../kit';

/*
 * Spring Security, explained from zero.
 * Airport security (401 vs 403 vs object checks), the filter chains, validating a JWT (including the audience),
 * which OAuth2 flow to use, and the IDOR hole that authenticated() leaves open.
 */

const intro = introScene({
  title: 'Spring\n**Security**',
  subtitle: 'Who are you, and are you allowed?',
  emoji: '🛂 🚪 🎫 🔑 💺',
  say: [
    [0.3, 'Spring Security, explained from zero.'],
    [3, 'How a request is checked, how to validate a JWT properly, and the hole that lets customers read each other’s orders.'],
  ],
});

/* ---------- 1. airport security ---------- */
const STAGES: [string, string, string, Tone, number][] = [
  ['🛂 check-in', 'authentication: who are you?', '401 Unauthorized · we don’t know you', 'warn', 3],
  ['🚪 the gate', 'authorization: may you go here?', '403 Forbidden · we know you, but no', 'bad', 10],
  ['💺 your seat', 'object level: is this yours?', 'not someone else’s order', 'info', 17],
];
const airport = scene(
  'airport',
  'Security is an airport',
  26,
  [
    ...STAGES.flatMap(([t, sub, fail, tone, a], i) => [
      box(`s${i}`, 85 + i * 380, 90, 350, 110, t, { sub, tone: 'none', size: 26, keys: enter(a) }),
      chip(`f${i}`, 85 + i * 380, 220, fail, tone, { size: 18, w: 350, keys: enter(a + 3) }),
    ]),
    ...[0, 1].map((i) => arrow(`a${i}`, 437 + i * 380, 145, 463 + i * 380, 145, { tone: 'spring', keys: drawIn(9 + i * 7) })),
    line('chain', 360, 'each checkpoint is a **servlet filter**, in a fixed order', 24, { tone: 'spring', keys: enter(21) }),
  ],
  [
    [0.3, 'Spring Security works like airport security.'],
    [3, 'At check-in you prove who you are, with a password or a token. Fail, and you get 401: we don’t know who you are.'],
    [10, 'At the gate, they check whether you may board this flight. Fail, and it’s 403: we know you, but you can’t go here.'],
    [17, 'And even with a valid pass, you can’t take someone else’s seat. In an API, that means someone else’s order.'],
    [21, 'Each checkpoint is a servlet filter, running in a fixed order, before your controller.'],
  ],
);

/* ---------- 2. the filter chains ---------- */
const API_F = ['CORS', 'bearer token', 'access rules'];
const WEB_F = ['CSRF', 'session', 'login', 'access'];
const chains = scene(
  'filter-chains',
  'Which filter chain runs?',
  30,
  [
    box('req', 85, 64, 280, 70, 'GET /api/orders', { tone: 'b', size: 22, keys: enter(0.5) }),
    box('fcp', 450, 64, 380, 70, 'FilterChainProxy', { sub: 'first matching chain wins', tone: 'spring', size: 22, keys: enter(2) }),
    arrow('a0', 367, 99, 448, 99, { tone: 'b', keys: drawIn(2) }),
    panel('api', 85, 170, 530, 200, '🔑 chain 1 · /api/** · stateless', 'ok', { keys: [...enter(5), at(8, { glow: true }), at(12, { glow: false })] }),
    ...API_F.map((f, i) => chip(`af${i}`, 115 + i * 165, 240, f, 'ok', { size: 20, w: 150, keys: enter(6 + i * 0.4) })),
    txt('an', 110, 310, 480, 'CSRF off: no cookies to abuse', 20, { tone: 'ghost', keys: enter(17) }),
    panel('web', 665, 170, 530, 200, '🍪 chain 2 · /** · browser pages', 'none', { keys: enter(13) }),
    ...WEB_F.map((f, i) => chip(`wf${i}`, 690 + i * 125, 240, f, 'none', { size: 18, w: 115, keys: enter(13.5 + i * 0.4) })),
    txt('wn', 690, 310, 480, 'CSRF on: cookies need it', 20, { tone: 'ghost', keys: enter(17) }),
    chip('ctx', 85, 405, '🧵 SecurityContextHolder: the caller, for this thread', 'info', { size: 22, keys: enter(22) }),
    chip('bean', 85, 465, '⚙️ Security 6: expose SecurityFilterChain beans', 'spring', { size: 22, keys: enter(26) }),
  ],
  [
    [0.3, 'A request arrives. The FilterChainProxy picks the first chain whose path matches.'],
    [5, 'An API chain for slash API: stateless, checking a bearer token, then authorization rules.'],
    [13, 'A second chain for browser pages, with sessions, a login page and CSRF protection.'],
    [17, 'CSRF protection matters only for cookies. A pure token API can turn it off.'],
    [22, 'Once authenticated, the caller is kept in the SecurityContextHolder, for this thread.'],
    [26, 'In Security 6, you configure all this by exposing SecurityFilterChain beans.'],
  ],
);

/* ---------- 3. validating a JWT ---------- */
const CLAIMS = ['{', '  "sub":   "customer-17",', '  "iss":   "https://auth.acme.com/realms/main",', '  "aud":   ["billing-api"],', '  "exp":   1767225600,', '  "scope": "orders:read"', '}'].join('\n');
const CHECKS: [string, Tone, number][] = [
  ['✓ signature', 'ok', 6],
  ['✓ exp · not expired', 'ok', 7],
  ['✓ iss · our issuer', 'ok', 8],
  ['✗ aud · not checked!', 'bad', 12],
];
const jwt = scene(
  'jwt',
  'Validating a JWT',
  32,
  [
    code('src', 85, 64, 640, codeH(7, 20), CLAIMS, { size: 20, keys: [...enter(0.5), at(12, { hl: 3 }), at(18, { hl: 4 }), at(24, { hl: -1 })] }),
    ...CHECKS.map(([t, tone, a], i) => chip(`c${i}`, 765, 70 + i * 60, t, tone, { size: 22, w: 430, keys: [...enter(a), ...(i === 3 ? [at(16, { text: '✓ aud · add a validator', tone: 'ok' })] : [])] })),
    txt('acc', 765, 320, 430, 'a token for billing-api would be accepted', 20, { tone: 'bad', keys: [...enter(13), ...exit(16)] }),
    chip('short', 85, 370, '⏱ can’t revoke: 5–15 min access tokens + rotating refresh tokens', 'warn', { size: 22, keys: enter(18) }),
    chip('sign', 85, 430, '👀 signed, not encrypted: no secrets or personal data', 'warn', { size: 22, keys: enter(24) }),
    line('cfg', 515, '`spring.security.oauth2.resourceserver.jwt.issuer-uri` does the rest', 20, { tone: 'spring', keys: enter(28) }),
  ],
  [
    [0.3, 'A JWT is a signed set of claims: who the subject is, who issued it, who it’s for, when it expires, and its scopes.'],
    [6, 'Spring checks the signature, the expiry, and the issuer.'],
    [12, 'But not the audience. A token issued for the billing API would be accepted by your orders API.'],
    [16, 'So add an audience validator.'],
    [18, 'A JWT can’t be revoked before it expires. Keep access tokens short, five to fifteen minutes, with rotating refresh tokens.'],
    [24, 'And it’s only signed, not encrypted. Anyone can read it, so keep secrets out.'],
    [28, 'Point Spring at your issuer, and it fetches the signing keys for you.'],
  ],
);

/* ---------- 4. OAuth2 flows ---------- */
const FLOWS: [string, string, Tone, number][] = [
  ['👤 a user in an app', 'Authorization Code + PKCE', 'ok', 3],
  ['🤖 service to service', 'Client Credentials', 'ok', 7],
  ['🔁 on behalf of a user', 'Token Exchange · downscoped', 'info', 11],
  ['🚫 Implicit · Password', 'deprecated', 'bad', 15],
];
const flows = scene(
  'oauth-flows',
  'Which OAuth2 flow?',
  25,
  [
    ...FLOWS.flatMap(([who, flow, tone, a], i) => [
      box(`w${i}`, 85, 70 + i * 82, 420, 66, who, { tone: 'none', size: 22, keys: enter(a) }),
      arrow(`fa${i}`, 507, 103 + i * 82, 573, 103 + i * 82, { tone: 'spring', keys: drawIn(a + 0.5) }),
      box(`f${i}`, 575, 70 + i * 82, 620, 66, flow, { tone, size: 22, keys: enter(a + 1) }),
    ]),
    line('bff', 430, 'single-page apps: a **BFF** keeps tokens server-side, behind an HttpOnly cookie', 22, { tone: 'spring', keys: enter(19) }),
  ],
  [
    [0.3, 'Which OAuth flow should you use?'],
    [3, 'For a user signing in to an app: Authorization Code, with PKCE.'],
    [7, 'For one service calling another, with no user: Client Credentials.'],
    [11, 'For a service calling onward on a user’s behalf: Token Exchange, with a narrower token.'],
    [15, 'Implicit and Password flows are deprecated.'],
    [19, 'And for single-page apps, a backend-for-frontend keeps tokens on the server, so they never sit in local storage.'],
  ],
);

/* ---------- 5. the IDOR hole ---------- */
const GUARD = ['@PreAuthorize("hasRole(\'ADMIN\') or @orderGuard.isOwner(#id, authentication)")', '@GetMapping("/api/orders/{id}")', 'OrderView get(@PathVariable long id) { … }'].join('\n');
const idor = scene(
  'idor',
  'Logged in is not enough',
  32,
  [
    box('a', 85, 70, 280, 80, '👩 customer A', { sub: 'valid token', tone: 'b', size: 22, keys: enter(0.5) }),
    arrow('ar', 367, 110, 598, 110, { tone: 'b', text: 'GET /api/orders/42', keys: drawIn(2) }),
    box('api', 600, 70, 260, 80, 'authenticated() ✓', { tone: 'ok', size: 22, keys: [...enter(3), at(18, { text: '@PreAuthorize', tone: 'spring' })] }),
    box('o', 935, 70, 260, 80, '📦 order 42', { sub: 'belongs to customer B', tone: 'none', size: 22, keys: [...enter(5), at(8, { tone: 'bad', badge: '200 · leaked' }), at(18, { tone: 'ok', badge: '403' })] }),
    arrow('ao', 862, 110, 933, 110, { tone: 'bad', keys: drawIn(7) }),
    chip('owasp', 85, 185, '🏆 IDOR: the #1 API risk in the OWASP API Top 10', 'bad', { size: 22, keys: [...enter(11), ...exit(17)] }),
    code('src', 85, 185, 1110, codeH(3, 19), GUARD, { size: 19, keys: [...enter(17), at(18, { hl: 0 }), at(26, { hl: -1 })] }),
    chip('or', 85, 320, '🔍 or filter by owner in the query', 'info', { size: 22, keys: enter(23) }),
    chip('test', 85, 380, '🧪 test: A asks for B’s order → expect 403', 'ok', { size: 22, keys: enter(26) }),
  ],
  [
    [0.3, 'The bug that leaks real data. Customer A has a valid token, and asks for order forty-two.'],
    [5, 'The rule says authenticated. A is logged in, so the order comes back. But it belongs to customer B.'],
    [11, 'That’s IDOR, insecure direct object reference, the number one risk on the OWASP API list.'],
    [17, 'URL rules can’t know who owns order forty-two. Add an object-level check with PreAuthorize and a guard bean.'],
    [23, 'Or filter by owner in the query itself.'],
    [26, 'Then write the test: customer A asks for customer B’s order, and expects 403.'],
  ],
);

const recap = recapScene([
  ['🛂  401: who are you? · 403: not allowed', '401 means we don’t know you. 403 means you’re not allowed.'],
  ['🔗  First matching SecurityFilterChain wins', 'The first matching filter chain wins.'],
  ['🍪  CSRF for cookies; token APIs can skip it', 'CSRF protection is for cookies. Token APIs can skip it.'],
  ['🎫  Validate signature, exp, iss and aud', 'Validate the signature, expiry, issuer and audience.'],
  ['⏱  Short access tokens; rotating refresh tokens', 'Keep access tokens short, and rotate refresh tokens.'],
  ['💺  Always check ownership, not just login', 'Always check ownership, not just login.'],
]);

const outro = outroScene({
  lab: 'Filter chain lab',
  blurb: 'step a request through every security filter',
  said: 'Now try it yourself: open the filter chain lab on The Java Loom, and step a request through every security filter.',
});

const spec: ExplainerSpec = {
  slug: 'spring-security',
  title: 'Spring Security',
  subtitle: 'Who are you, and are you allowed?',
  scenes: [intro, airport, chains, jwt, flows, idor, recap, outro],
};

export default spec;
