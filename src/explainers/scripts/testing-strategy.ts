import type { ExplainerSpec } from '../engine';
import { at, box, chip, code, codeH, enter, exit, introScene, line, outroScene, recapScene, scene, txt } from '../kit';
import type { Tone } from '../kit';

/*
 * Testing strategy for Spring Boot, explained from zero.
 * The car check (unit, slice, integration, contract, end-to-end), slices, Testcontainers and Awaitility,
 * context caching, and the 25-minute build that dropped to 7.
 */

const intro = introScene({
  title: 'Testing\n**Strategy**',
  subtitle: 'Confidence to change code, fast',
  emoji: '🔧 🧩 🐳 🤝 ⏱️',
  say: [
    [0.3, 'Testing Spring Boot services, explained from zero.'],
    [3, 'What to test where, why real databases beat mocks, and how one team cut a twenty-five minute build to seven.'],
  ],
});

/* ---------- 1. checking a car ---------- */
const LAYERS: [string, string, string, Tone, number, number][] = [
  ['🛣️ end-to-end', 'a test drive · a handful · minutes', 'a few', 'bad', 330, 19],
  ['🔌 contract', 'does your plug fit their charger?', 'per API', 'info', 520, 15],
  ['🔥 integration & slices', 'engine running, real fuel: Postgres, Kafka', 'tens to hundreds', 'warn', 760, 9],
  ['🔧 unit', 'each part on the bench · milliseconds', 'thousands', 'ok', 1000, 3],
];
const car = scene(
  'car-check',
  'Testing is checking a car',
  27,
  [
    ...LAYERS.map(([t, sub, _n, tone, w, a], i) => box(`l${i}`, 640 - w / 2, 70 + i * 100, w, 84, t, { sub, tone, size: 24, keys: enter(a) })),
    line('q', 490, 'ask: what could break, and what’s the **cheapest test** that would catch it?', 22, { tone: 'spring', keys: enter(23) }),
  ],
  [
    [0.3, 'Think of testing a car.'],
    [3, 'Unit tests check each part on the bench: the brake pad, the bulb. Fast, precise, and you have thousands.'],
    [9, 'Slice and integration tests start the engine with real fuel: your service with a real Postgres and Kafka.'],
    [15, 'Contract tests check that your plug fits the charger another team builds.'],
    [19, 'And end-to-end tests are a test drive. Valuable, but slow and sometimes flaky, so keep a few.'],
    [23, 'For any risk, ask: what’s the cheapest test that would really catch it?'],
  ],
);

/* ---------- 2. unit tests and slices ---------- */
const UNIT = [
  'private final PricingService service = new PricingService(rates, Clock.fixed(NOW, UTC));',
  '',
  '@Test void appliesRegionalTax() {',
  '    when(rates.forRegion("EU")).thenReturn(new BigDecimal("0.20"));',
  '    assertThat(service.gross(net("100"), "EU")).isEqualByComparingTo("120");',
  '}',
].join('\n');
const SLICES: [string, string, Tone, number][] = [
  ['@WebMvcTest', 'mapping · validation · error JSON · security', 'b', 12],
  ['@DataJpaTest', 'queries and mappings, on a real database', 'b', 15],
  ['@JsonTest', 'serialization contracts', 'none', 18],
  ['@RestClientTest', 'outbound client mapping', 'none', 19],
];
const slices = scene(
  'slices',
  'Unit tests and slices',
  27,
  [
    code('src', 85, 64, 1110, codeH(6, 18), UNIT, { size: 18, keys: [...enter(0.3), at(4, { hl: 0 }), at(10, { hl: -1 })] }),
    chip('nospring', 85, 260, '⚡ no Spring: constructor injection + a fixed Clock', 'ok', { size: 22, keys: enter(4) }),
    ...SLICES.map(([t, sub, tone, a], i) => box(`s${i}`, 85 + (i % 2) * 565, 330 + Math.floor(i / 2) * 90, 545, 76, t, { sub, tone, size: 22, keys: enter(a) })),
  ],
  [
    [0.3, 'Unit tests need no Spring at all.'],
    [4, 'Constructor injection lets you build the service by hand. Inject a fixed clock, so time never makes a test flaky.'],
    [10, 'For one layer, use a test slice: it starts only part of Spring.'],
    [12, 'WebMvcTest loads the web layer: request mapping, validation, the error JSON and security rules.'],
    [15, 'DataJpaTest loads repositories, for queries and mappings, ideally against a real database.'],
    [18, 'And smaller slices cover JSON and outbound HTTP clients.'],
  ],
);

/* ---------- 3. real infrastructure ---------- */
const IT = [
  '@SpringBootTest(webEnvironment = RANDOM_PORT)',
  '@Testcontainers',
  'class OrderFlowIT {',
  '    @Container @ServiceConnection',
  '    static PostgreSQLContainer<?> db = new PostgreSQLContainer<>("postgres:16-alpine");',
  '',
  '    @Test void placingAnOrderPublishesEvent() {',
  '        var res = http.postForEntity("/api/orders", newOrder(), OrderView.class);',
  '        await().atMost(ofSeconds(10)).untilAsserted(() -> assertThat(events()).isNotEmpty());',
  '    }',
  '}',
].join('\n');
const real = scene(
  'testcontainers',
  'Test against the real thing',
  28,
  [
    chip('h2', 85, 64, '✗ H2 pretending to be Postgres: dialects differ', 'bad', { size: 22, keys: [...enter(0.5), ...exit(6)] }),
    code('src', 85, 64, 1110, codeH(11, 18), IT, { size: 18, keys: [...enter(6), at(7, { hl: 4 }), at(11, { hl: 3 }), at(16, { hl: 8 }), at(23, { hl: -1 })] }),
    chip('sc', 85, 440, '🔌 @ServiceConnection wires host and port', 'spring', { size: 20, keys: enter(11) }),
    chip('aw', 625, 440, '⏳ Awaitility, never Thread.sleep', 'ok', { size: 20, keys: enter(16) }),
    chip('wm', 85, 495, '🎭 WireMock for third-party HTTP APIs', 'info', { size: 20, keys: enter(23) }),
  ],
  [
    [0.3, 'Testing with an in-memory H2 database hides real bugs: its SQL dialect isn’t Postgres.'],
    [6, 'Testcontainers starts a real Postgres in Docker, just for the tests.'],
    [11, 'And with ServiceConnection, Spring Boot wires its host and port into your config. No boilerplate.'],
    [16, 'For async results, like an event on Kafka, wait with Awaitility. It polls until the assertion passes. Never sleep for a fixed time.'],
    [23, 'Third-party HTTP APIs you don’t own? Stub them with WireMock.'],
  ],
);

/* ---------- 4. the 25-minute build ---------- */
const BASE = [
  '@SpringBootTest',
  '@Import(TestcontainersConfig.class)            // one Postgres + Kafka, started once',
  'abstract class IntegrationTest {',
  '    @MockitoBean PaymentClient paymentClient;     // one agreed mock set',
  '    @MockitoBean CrmClient crmClient;',
  '}',
].join('\n');
const CTX_AT = [4, 4.3, 4.6, 4.9, 5.2, 5.5, 5.8, 6.1, 6.4, 6.7, 7, 7.3];
const build = scene(
  'slow-build',
  'The 25-minute build',
  40,
  [
    chip('sym', 85, 64, '🐢 1,800 tests · 25 minutes · re-run until green', 'bad', { w: 640, size: 24, keys: [...enter(0.5), at(35, { text: '⚡ 4 contexts · 7 minutes · no re-runs', tone: 'ok' })] }),
    ...CTX_AT.map((a, i) => box(`c${i}`, 85 + (i % 6) * 185, 135 + Math.floor(i / 6) * 80, 170, 66, `context ${i + 1}`, { sub: '8–10 s to start', tone: 'bad', size: 18, keys: [...enter(a), ...exit(20)] })),
    txt('more', 85, 305, 1110, '… 19 contexts · a Postgres container per test class', 22, { tone: 'bad', keys: [...enter(8), ...exit(20)] }),
    chip('why1', 85, 365, '🧩 each class: a different @MockitoBean set or property', 'warn', { size: 22, keys: [...enter(12), ...exit(20)] }),
    chip('why2', 85, 425, '🗑️ @DirtiesContext throws the cached context away', 'warn', { size: 22, keys: [...enter(16), ...exit(20)] }),
    code('src', 85, 135, 1110, codeH(6, 19), BASE, { size: 19, keys: [...enter(20.5), at(21, { hl: 1 }), at(25, { hl: 3 }), at(29, { hl: -1 })] }),
    chip('f1', 85, 350, '🧩 40 controller tests → @WebMvcTest', 'ok', { size: 22, keys: enter(29) }),
    chip('f2', 85, 410, '⏳ Thread.sleep → Awaitility · each test makes its own data', 'ok', { size: 22, keys: enter(32) }),
  ],
  [
    [0.3, 'A real case. Eighteen hundred tests take twenty-five minutes. People skip them locally, and re-run failures until they go green.'],
    [4, 'Measure first. The logs show nineteen separate Spring contexts, each taking eight to ten seconds to start, plus a new Postgres container for every test class.'],
    [12, 'Why? Spring caches a context by its configuration. Each class mocked a slightly different set of beans, so each needed its own.'],
    [16, 'And a few classes used DirtiesContext, which throws the cached one away.'],
    [20, 'The fix: one shared base class. One set of containers, started once, and one agreed set of mocks.'],
    [29, 'Forty controller tests only checked mapping and validation, so they became WebMvcTest slices.'],
    [32, 'Sleeps became Awaitility, and every test creates its own data.'],
    [35, 'Result: four contexts, seven minutes, and no more re-runs.'],
  ],
);

/* ---------- 5. beyond the service ---------- */
const BEYOND: [string, string, Tone, number][] = [
  ['🤝 contract tests', 'Pact · Spring Cloud Contract: catch breaking API changes in CI', 'info', 0.5],
  ['🏛️ architecture tests', 'ArchUnit · Spring Modulith: “domain must not depend on web”', 'b', 7],
  ['🧬 mutation testing', 'PIT: do your tests actually fail when the code is wrong?', 'none', 12],
  ['🚨 flaky tests are bugs', 'quarantine with an owner and a deadline, then fix the cause', 'bad', 16],
];
const beyond = scene(
  'beyond',
  'Beyond one service',
  23,
  [...BEYOND.map(([t, sub, tone, a], i) => box(`b${i}`, 85, 70 + i * 105, 1110, 88, t, { sub, tone, size: 24, keys: enter(a) }))],
  [
    [0.3, 'Between services, contract tests check that a provider still gives consumers what they use, without starting the whole system.'],
    [7, 'Architecture tests enforce your layering rules, like keeping the domain free of web code.'],
    [12, 'Mutation testing checks whether your tests fail when the code is wrong.'],
    [16, 'And treat flaky tests as bugs. Quarantine them with an owner and a deadline, then fix the real cause.'],
  ],
);

const recap = recapScene([
  ['🔧  Many fast unit tests, no Spring', 'Many fast unit tests, with no Spring.'],
  ['🧩  Slices for one layer: @WebMvcTest, @DataJpaTest', 'Slices for one layer: WebMvcTest and DataJpaTest.'],
  ['🐳  Real infrastructure with Testcontainers, not H2', 'Real infrastructure with Testcontainers, not H2.'],
  ['⏳  Awaitility for async, never Thread.sleep', 'Awaitility for async, never sleep.'],
  ['♻️  Protect context caching: one shared config', 'Protect context caching with one shared configuration.'],
  ['🤝  Contract tests between your own services', 'And contract tests between your own services.'],
]);

const outro = outroScene({
  lab: 'Test suite lab',
  blurb: 'trade build time for confidence',
  said: 'Now try it yourself: open the test suite lab on The Java Loom, and trade build time for confidence.',
});

const spec: ExplainerSpec = {
  slug: 'testing-strategy',
  title: 'Testing Strategy',
  subtitle: 'Confidence to change code, fast',
  scenes: [intro, car, slices, real, build, beyond, recap, outro],
};

export default spec;
