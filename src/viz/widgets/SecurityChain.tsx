import { Group, Playground, Row, Seg, Toggle, useSim, type LogEntry, type LogLevel, type Scenario, type SimBase } from '../kit';

type Endpoint = 'products' | 'order' | 'admin';
type Token = 'none' | 'expired' | 'issuer' | 'audience' | 'user' | 'admin';
interface Cfg {
  endpoint: Endpoint;
  token: Token;
  aud: boolean;
  owner: 'mine' | 'other';
  ownerCheck: boolean;
}
interface Stage {
  key: string;
  title: string;
  sub: string;
}
const STAGES: Stage[] = [
  { key: 'cors', title: 'CorsFilter', sub: 'origin allowed?' },
  { key: 'csrf', title: 'CsrfFilter', sub: 'disabled: stateless API' },
  { key: 'bearer', title: 'BearerTokenAuthenticationFilter', sub: 'decode + validate JWT' },
  { key: 'authz', title: 'AuthorizationFilter', sub: 'authorizeHttpRequests rules' },
  { key: 'method', title: 'Method security', sub: '@PreAuthorize' },
  { key: 'controller', title: 'Controller', sub: 'business logic' },
];
const ENDPOINT_TXT: Record<Endpoint, string> = { products: 'GET /api/products', order: 'GET /api/orders/42', admin: 'DELETE /api/admin/users/7' };
const TOKEN_TXT: Record<Token, string> = {
  none: 'no Authorization header',
  expired: 'JWT (exp in the past)',
  issuer: 'JWT from an unknown issuer',
  audience: 'valid JWT minted for billing-api',
  user: 'valid JWT · SCOPE_orders:read, ROLE_USER',
  admin: 'valid JWT · ROLE_ADMIN',
};

interface Res {
  results: { key: string; state: 'ok' | 'bad' | 'skip' | 'warn'; text: string; level: LogLevel }[];
  status: number;
  verdict: string;
  leak: boolean;
}

function run(c: Cfg): Res {
  const r: Res['results'] = [];
  const done = (status: number, verdict: string, leak = false): Res => {
    for (const s of STAGES) if (!r.some((x) => x.key === s.key)) r.push({ key: s.key, state: 'skip', text: 'not reached', level: 'info' });
    return { results: r, status, verdict, leak };
  };
  r.push({ key: 'cors', state: 'ok', text: 'Origin https://app.acme.com allowed', level: 'ok' });
  r.push({ key: 'csrf', state: 'skip', text: 'csrf().disable() — no cookies, bearer tokens only', level: 'info' });
  // bearer
  if (c.token === 'none') r.push({ key: 'bearer', state: 'skip', text: 'no token → request continues as anonymous', level: 'info' });
  else if (c.token === 'expired') {
    r.push({ key: 'bearer', state: 'bad', text: 'JwtValidationException: Jwt expired at 2026-11-30T05:02:11Z', level: 'err' });
    return done(401, '401 · WWW-Authenticate: Bearer error="invalid_token" (even permitAll endpoints reject a bad token)');
  } else if (c.token === 'issuer') {
    r.push({ key: 'bearer', state: 'bad', text: 'The iss claim is not valid (signature key not in our JWKS either)', level: 'err' });
    return done(401, '401 · invalid_token');
  } else if (c.token === 'audience') {
    if (c.aud) {
      r.push({ key: 'bearer', state: 'bad', text: 'aud = [billing-api] does not contain orders-api → rejected', level: 'err' });
      return done(401, '401 · token was issued for a different API');
    }
    r.push({ key: 'bearer', state: 'warn', text: 'signature ✓, exp ✓, iss ✓ … aud NOT checked → accepted a token meant for billing-api', level: 'warn' });
  } else r.push({ key: 'bearer', state: 'ok', text: `JwtAuthenticationToken: ${c.token === 'admin' ? 'ROLE_ADMIN' : 'SCOPE_orders:read, ROLE_USER'}`, level: 'ok' });

  const authenticated = c.token !== 'none';
  const isAdmin = c.token === 'admin';
  // authz
  if (c.endpoint === 'products') r.push({ key: 'authz', state: 'ok', text: 'requestMatchers(GET, "/api/products/**").permitAll()', level: 'ok' });
  else if (!authenticated) {
    r.push({ key: 'authz', state: 'bad', text: 'anyRequest().authenticated() → AnonymousAuthenticationToken denied', level: 'err' });
    return done(401, '401 · AuthenticationEntryPoint (please authenticate)');
  } else if (c.endpoint === 'admin' && !isAdmin) {
    r.push({ key: 'authz', state: 'bad', text: '"/api/admin/**" hasRole("ADMIN") → AccessDeniedException', level: 'err' });
    return done(403, '403 · authenticated, but not allowed');
  } else r.push({ key: 'authz', state: 'ok', text: c.endpoint === 'admin' ? 'hasRole("ADMIN") ✓' : 'authenticated() ✓', level: 'ok' });

  // method security
  if (c.endpoint === 'order') {
    if (!c.ownerCheck) r.push({ key: 'method', state: 'skip', text: 'no @PreAuthorize on getOrder(id)', level: 'info' });
    else if (c.owner === 'other' && !isAdmin) {
      r.push({ key: 'method', state: 'bad', text: '@PreAuthorize("@orderGuard.isOwner(#id, authentication)") → false', level: 'err' });
      return done(403, '403 · not your order');
    } else r.push({ key: 'method', state: 'ok', text: 'ownership check ✓', level: 'ok' });
  } else r.push({ key: 'method', state: 'skip', text: 'no method-level rule', level: 'info' });

  const leak = c.endpoint === 'order' && c.owner === 'other' && !c.ownerCheck && !isAdmin;
  r.push({
    key: 'controller',
    state: leak || (c.token === 'audience' && !c.aud) ? 'warn' : 'ok',
    text: leak ? 'returns order 42, which belongs to ANOTHER customer' : c.endpoint === 'admin' ? 'user 7 deleted' : c.endpoint === 'order' ? 'order 42 returned' : 'product list returned',
    level: leak ? 'err' : 'ok',
  });
  return done(c.endpoint === 'admin' ? 204 : 200, leak ? '200 · IDOR: broken object-level authorization (OWASP API #1)' : c.token === 'audience' && !c.aud ? '200 · but you trusted a token issued for another service' : '200/204 · allowed', leak);
}

interface S extends SimBase {
  cfg: Cfg;
  i: number;
}
const DEF: Cfg = { endpoint: 'order', token: 'user', aud: true, owner: 'mine', ownerCheck: true };

export default function SecurityChain() {
  const sim = useSim<S>(
    () => ({ tick: 0, log: [], cfg: DEF, i: 0 }),
    (s) => (s.i >= STAGES.length ? s : { ...s, tick: s.tick + 1, i: s.i + 1 }),
  );
  const { state: s, setState } = sim;
  const c = s.cfg;
  const res = run(c);
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p }, i: 0, tick: 0 }));
  const play = (p: Partial<Cfg>) => {
    sim.reset({ tick: 0, log: [], cfg: { ...DEF, ...p }, i: 0 });
    setTimeout(() => {
      sim.setSpeed(2.5);
      sim.setRunning(true);
    }, 50);
  };
  const finished = s.i >= STAGES.length;
  const stoppedAt = res.results.findIndex((x) => x.state === 'bad');

  const log: LogEntry[] = res.results
    .slice(0, s.i)
    .filter((x) => !(x.state === 'skip' && x.text === 'not reached'))
    .map((x, k) => ({ t: k + 1, level: x.level, text: `${STAGES.find((st) => st.key === x.key)!.title}: ${x.text}` }))
    .reverse();
  if (finished) log.unshift({ t: s.i, level: res.status >= 400 ? 'warn' : res.leak ? 'err' : 'ok', text: `HTTP ${res.verdict}` });

  const scenarios: Scenario[] = [
    { id: 'anon', label: 'No token on a protected endpoint', tag: 'authn', note: 'Anonymous requests pass the bearer filter but are stopped by authorization → 401 via the entry point.', run: () => play({ token: 'none' }) },
    { id: 'expired', label: 'Expired token on a public endpoint', tag: 'authn', note: 'A present-but-invalid bearer token is rejected even on permitAll routes: authentication fails before authorization.', run: () => play({ endpoint: 'products', token: 'expired' }) },
    { id: 'aud-off', label: 'Token for billing-api, no audience check', tag: 'gotcha', note: 'Same issuer, valid signature, so it is accepted. Spring checks iss and exp, but you must add an audience validator yourself.', run: () => play({ token: 'audience', aud: false }) },
    { id: 'aud-on', label: '…with an audience validator', tag: 'fix', note: 'JwtValidators + JwtClaimValidator("aud", …) rejects tokens meant for other services.', run: () => play({ token: 'audience', aud: true }) },
    { id: 'role', label: 'USER calls an ADMIN endpoint', tag: 'authz', note: 'Authenticated (so not 401) but not authorized → 403.', run: () => play({ endpoint: 'admin', token: 'user' }) },
    { id: 'idor', label: 'Read someone else’s order (no ownership check)', tag: 'gotcha', note: 'URL rules only check “logged in”. Without an object-level check any user can read order 42 by changing the id.', run: () => play({ owner: 'other', ownerCheck: false }) },
    { id: 'idor-fix', label: 'Fix IDOR with @PreAuthorize ownership', tag: 'fix', note: 'Method security with a domain-aware guard bean blocks access to other users’ resources.', run: () => play({ owner: 'other', ownerCheck: true }) },
  ];

  return (
    <Playground
      id="security"
      title="Security filter chain"
      sim={{ ...sim, tick: s.i, tickLabel: 'filter' }}
      metrics={[
        { label: 'request', value: ENDPOINT_TXT[c.endpoint].split(' ')[0] },
        { label: 'HTTP status', value: finished ? res.status : '…', tone: finished ? (res.leak ? 'bad' : res.status >= 400 ? 'warn' : 'ok') : '' },
        { label: 'stopped at', value: finished && stoppedAt >= 0 ? STAGES[stoppedAt].title.replace('Filter', '') : finished ? 'controller' : '…' },
        { label: 'data leak', value: res.leak ? 'YES' : 'no', tone: finished ? (res.leak ? 'bad' : 'ok') : '' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span className="vz-mono">
                {ENDPOINT_TXT[c.endpoint]} · {TOKEN_TXT[c.token]}
              </span>
            </div>
            <div className="vz-pipeline">
              {STAGES.map((st, k) => {
                const r = res.results.find((x) => x.key === st.key)!;
                const cls = k < s.i ? (r.state === 'skip' ? 'skip' : r.state) : k === s.i && !finished && sim.running ? 'active' : '';
                return (
                  <div key={st.key} style={{ display: 'contents' }}>
                    <div className={`vz-stage ${cls}`}>
                      <b>{st.title}</b>
                      <small>{k < s.i ? r.text : st.sub}</small>
                    </div>
                    {k < STAGES.length - 1 && <span className="vz-arrow">→</span>}
                  </div>
                );
              })}
            </div>
            {finished && (
              <div style={{ marginTop: 12 }}>
                <span className={`vz-status ${res.leak ? 'bad' : res.status >= 400 ? 'warn' : 'ok'}`}>HTTP {res.verdict}</span>
              </div>
            )}
          </div>
          <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.68rem' }}>
            {`http.securityMatcher("/api/**")
    .csrf(csrf -> csrf.disable())
    .sessionManagement(s -> s.sessionCreationPolicy(STATELESS))
    .authorizeHttpRequests(a -> a
        .requestMatchers(GET, "/api/products/**").permitAll()
        .requestMatchers("/api/admin/**").hasRole("ADMIN")
        .anyRequest().authenticated())
    .oauth2ResourceServer(o -> o.jwt(${c.aud ? 'j -> j.decoder(decoderWithAudience("orders-api"))' : 'Customizer.withDefaults()  // iss + exp only'}));

${c.ownerCheck ? '@PreAuthorize("@orderGuard.isOwner(#id, authentication)")\n' : ''}@GetMapping("/api/orders/{id}") OrderView get(@PathVariable long id) { … }`}
          </pre>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Request">
            <Row label="endpoint">
              <Seg value={c.endpoint} options={['products', 'order', 'admin'] as const} labels={{ products: 'products', order: 'orders/42', admin: 'admin' }} onChange={(v) => setCfg({ endpoint: v })} />
            </Row>
            <Row label="token">
              <Seg value={c.token} options={['none', 'expired', 'issuer', 'audience', 'user', 'admin'] as const} labels={{ none: 'none', expired: 'expired', issuer: 'bad iss', audience: 'other aud', user: 'user', admin: 'admin' }} onChange={(v) => setCfg({ token: v })} />
            </Row>
            {c.endpoint === 'order' && (
              <Row label="order 42 belongs to">
                <Seg value={c.owner} options={['mine', 'other'] as const} labels={{ mine: 'me', other: 'someone else' }} onChange={(v) => setCfg({ owner: v })} />
              </Row>
            )}
          </Group>
          <Group title="Configuration">
            <Toggle label="validate aud claim" checked={c.aud} onChange={(v) => setCfg({ aud: v })} />
            <Toggle label="@PreAuthorize ownership check" checked={c.ownerCheck} onChange={(v) => setCfg({ ownerCheck: v })} />
          </Group>
        </>
      }
      log={log}
    />
  );
}
