import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, introScene, line, outroScene, recapScene, scene, txt } from '../kit';
import type { Tone } from '../kit';

/*
 * Spring Boot auto-configuration, explained from zero.
 * The self-configuring hotel room, how candidates are discovered and filtered, a real auto-configuration
 * class, the override ladder (and the ObjectMapper trap), externalised config, and "Failed to configure a DataSource".
 */

const intro = introScene({
  title: 'Boot\n**Auto-configuration**',
  subtitle: 'The magic, turned into a readable report',
  emoji: '🏨 🧩 ↩️ 🪜 🔍',
  say: [
    [0.3, 'Spring Boot auto-configuration, explained from zero.'],
    [3, 'Where the magic beans come from, how to override them safely, and how to debug a bean that shouldn’t be there.'],
  ],
});

/* ---------- 1. the hotel room ---------- */
const HOTEL: [string, string, string, number][] = [
  ['💻 Postgres driver on the classpath', '📶 Boot creates a DataSource', '@ConditionalOnClass', 3],
  ['📡 you defined your own DataSource', '📦 Boot’s one stays in the box', '@ConditionalOnMissingBean', 10],
  ['📝 a property: no breakfast', '🚫 that configuration is skipped', '@ConditionalOnProperty', 17],
];
const hotel = scene(
  'hotel',
  'A hotel room that sets itself up',
  27,
  [
    ...HOTEL.flatMap(([a, b, cond, t], i) => [
      chip(`h${i}`, 85, 90 + i * 120, a, 'b', { size: 24, w: 500, keys: enter(t) }),
      arrow(`ha${i}`, 590, 112 + i * 120, 655, 112 + i * 120, { tone: 'spring', keys: drawIn(t + 1.5) }),
      chip(`b${i}`, 660, 90 + i * 120, b, i === 0 ? 'ok' : i === 1 ? 'warn' : 'none', { size: 24, w: 535, keys: enter(t + 2) }),
      txt(`c${i}`, 660, 142 + i * 120, 535, cond, 20, { tone: 'ghost', keys: enter(t + 2.5) }),
    ]),
    line('all', 470, 'every decision is a **condition** · and Boot can print them all', 24, { tone: 'spring', keys: enter(21) }),
  ],
  [
    [0.3, 'Spring Boot auto-configuration is like a hotel room that sets itself up.'],
    [3, 'Staff notice what you brought. You brought a laptop, the Postgres driver, so they set up Wi-Fi: a DataSource.'],
    [10, 'You brought your own router, your own DataSource bean. So theirs stays in the box. Boot backs off.'],
    [17, 'You left a note, a property, saying no breakfast. So they skip it.'],
    [21, 'Every one of those decisions is a condition. And Boot can print them all for you.'],
  ],
);

/* ---------- 2. discovery ---------- */
const STEPS: [string, string, Tone, number][] = [
  ['① your own configuration first', 'auto-configuration is deferred: you get the first say', 'spring', 5],
  ['② read AutoConfiguration.imports in every jar', 'the list of candidate classes', 'none', 9],
  ['③ fast filter: @ConditionalOnClass', 'checked without loading the classes', 'info', 14],
  ['④ check OnBean, OnMissingBean, OnProperty…', 'each decision goes in the conditions report', 'warn', 19],
  ['⑤ register the beans that survive', '', 'ok', 25],
];
const FUNNEL: [string, number, number][] = [
  ['every candidate', 360, 9],
  ['classes present', 280, 14],
  ['conditions match', 200, 19],
];
const discovery = scene(
  'discovery',
  'How Boot picks auto-configurations',
  29,
  [
    line('eq', 60, '`@SpringBootApplication` = `@Configuration` + `@EnableAutoConfiguration` + `@ComponentScan`', 22, { keys: enter(0.5) }),
    ...STEPS.map(([t, sub, tone, at0], i) => box(`s${i}`, 85, 130 + i * 78, 700, 66, t, { sub, tone, size: 22, keys: enter(at0) })),
    ...FUNNEL.map(([t, w, at0], i) => box(`f${i}`, 1012 - w / 2, 150 + i * 110, w, 80, t, { tone: i === 2 ? 'ok' : 'none', size: 20, keys: enter(at0) })),
  ],
  [
    [0.3, 'Where does it start? `@SpringBootApplication` is three annotations. One of them switches on auto-configuration.'],
    [5, 'Boot waits until your own configuration is read. That’s deliberate: your beans get the first say.'],
    [9, 'Then it reads the list of auto-configuration classes, from every jar on the classpath.'],
    [14, 'A fast filter drops the ones whose classes aren’t there, without even loading them.'],
    [19, 'The rest are checked against your beans and properties, and every decision goes in the conditions report.'],
    [25, 'What survives becomes beans.'],
  ],
);

/* ---------- 3. a real auto-configuration ---------- */
const JDBC = [
  '@AutoConfiguration(after = DataSourceAutoConfiguration.class)',
  '@ConditionalOnClass(JdbcTemplate.class)',
  '@ConditionalOnSingleCandidate(DataSource.class)',
  '@EnableConfigurationProperties(JdbcProperties.class)',
  'public class JdbcTemplateAutoConfiguration {',
  '    @Bean @ConditionalOnMissingBean(JdbcOperations.class)',
  '    JdbcTemplate jdbcTemplate(DataSource ds, JdbcProperties props) { … }',
  '}',
].join('\n');
const real = scene(
  'jdbc-autoconfig',
  'Inside a real auto-configuration',
  26,
  [
    code('src', 85, 64, 1110, codeH(8, 20), JDBC, { size: 20, keys: [...enter(0.3), at(4, { hl: 0 }), at(7, { hl: 1 }), at(9, { hl: 2 }), at(13, { hl: 5 }), at(19, { hl: -1 })] }),
    chip('bo', 85, 370, '↩ you defined a JdbcTemplate? Boot backs off', 'warn', { size: 22, keys: enter(15) }),
    chip('d1', 85, 445, '🔧 --debug · debug=true', 'info', { size: 22, keys: enter(19) }),
    chip('d2', 440, 445, '📊 /actuator/conditions', 'info', { size: 22, keys: enter(21) }),
  ],
  [
    [0.3, 'Here’s a real one: the auto-configuration behind JdbcTemplate.'],
    [4, 'It runs after the DataSource one, and only if JdbcTemplate is on the classpath.'],
    [9, 'It needs exactly one DataSource to use.'],
    [13, 'And the bean itself is only created if you haven’t defined your own. That’s the back-off.'],
    [19, 'To see every decision, start with debug, or open the conditions actuator endpoint.'],
  ],
);

/* ---------- 4. the override ladder ---------- */
const LADDER: [string, Tone, number][] = [
  ['① a property · spring.jackson.*', 'ok', 4],
  ['② a customizer bean · tweaks Boot’s bean', 'ok', 7],
  ['③ your own bean · Boot backs off completely', 'warn', 10],
  ['④ exclude the auto-configuration', 'bad', 13],
];
const ladder = scene(
  'override-ladder',
  'Overriding: climb the ladder',
  34,
  [
    ...LADDER.map(([t, tone, at0], i) => chip(`l${i}`, 85 + i * 40, 70 + i * 60, t, tone, { size: 22, keys: enter(at0) })),
    box('om', 85, 340, 340, 80, 'your own ObjectMapper', { sub: 'to change one setting', tone: 'warn', size: 22, keys: enter(16) }),
    box('jb', 470, 340, 340, 80, 'JacksonAutoConfiguration', { sub: 'backed off entirely', tone: 'none', size: 22, keys: enter(21) }),
    box('dt', 855, 340, 340, 80, '📅 dates as numbers', { sub: 'JavaTimeModule and settings lost', tone: 'bad', size: 22, keys: enter(24) }),
    arrow('o1', 427, 380, 468, 380, { tone: 'warn', keys: drawIn(21) }),
    arrow('o2', 812, 380, 853, 380, { tone: 'bad', keys: drawIn(24) }),
    line('fix', 480, 'one setting? `Jackson2ObjectMapperBuilderCustomizer` keeps the rest', 22, { tone: 'ok', keys: enter(29) }),
  ],
  [
    [0.3, 'To change what Boot configured, climb this ladder, and stop at the first rung that works.'],
    [4, 'First a property. Then a customizer bean, which tweaks Boot’s bean without replacing it.'],
    [10, 'Third, your own bean. But then Boot backs off completely. Last, exclude the auto-configuration.'],
    [16, 'Here’s why the order matters. A team defined their own ObjectMapper, to change one setting.'],
    [21, 'Jackson’s auto-configuration backed off entirely, taking the Java time module and the Jackson properties with it. Dates came out as numbers.'],
    [29, 'A customizer would have changed one setting, and kept the rest.'],
  ],
);

/* ---------- 5. externalised config ---------- */
const PREC = ['command line · --server.port=9090', 'environment variable · SERVER_PORT', 'application-prod.yml outside the jar', 'application.yml outside, then inside the jar', 'defaults'];
const PROPS = [
  '@ConfigurationProperties("payments")',
  '@Validated',
  'public record PaymentProperties(',
  '    @NotNull URI baseUrl,',
  '    @DefaultValue("2s") Duration timeout,',
  '    @Min(1) @DefaultValue("3") int maxRetries) {}',
].join('\n');
const props = scene(
  'properties',
  'Config lives outside the code',
  27,
  [
    txt('win', 85, 60, 560, '⬆ higher wins', 20, { tone: 'ghost', keys: enter(0.5) }),
    ...PREC.map((t, i) => box(`p${i}`, 85, 100 + i * 70, 560, 58, t, { tone: i === 0 ? 'spring' : 'none', size: 20, keys: enter(3 + i * 1.2) })),
    code('src', 675, 100, 520, codeH(6, 18), PROPS, { size: 18, keys: enter(15) }),
    chip('v1', 675, 330, '✓ fails at startup if invalid', 'ok', { size: 22, keys: enter(20) }),
    chip('v2', 675, 390, '✓ typed, immutable, IDE hints', 'ok', { size: 22, keys: enter(22) }),
  ],
  [
    [0.3, 'Properties come from many places, and the higher one wins.'],
    [3, 'A command-line flag beats an environment variable, which beats a file outside the jar, which beats the one packaged inside it.'],
    [11, 'So the same jar runs in every environment. Only the config changes.'],
    [15, 'Bind related properties to a typed, validated record, with ConfigurationProperties.'],
    [20, 'A missing URL fails at startup, not at three in the morning. Prefer it to scattered `@Value` fields.'],
  ],
);

/* ---------- 6. failed to configure a DataSource ---------- */
const REPORT = ['DataSourceAutoConfiguration matched:', "   - @ConditionalOnClass found required class 'javax.sql.DataSource'"].join('\n');
const FIXES: [string, Tone, number][] = [
  ['🗄️ needs a database? set spring.datasource.url from a secret', 'ok', 20],
  ['🧹 added by mistake? remove the starter (best)', 'ok', 24],
  ['🚫 shared library? spring.autoconfigure.exclude', 'warn', 28],
  ['🧪 tests? Testcontainers + @ServiceConnection', 'info', 31],
];
const incident = scene(
  'datasource-incident',
  '“Failed to configure a DataSource”',
  36,
  [
    box('svc', 85, 64, 340, 80, 'orders-consumer', { sub: 'reads from Kafka only', tone: 'none', size: 22, keys: enter(0.5) }),
    chip('jpa', 460, 82, '+ spring-boot-starter-data-jpa', 'warn', { size: 22, keys: enter(3) }),
    chip('err', 85, 165, '💥 APPLICATION FAILED TO START · no DataSource URL', 'bad', { size: 22, keys: enter(5) }),
    code('rep', 85, 225, 1110, codeH(2, 18), REPORT, { size: 18, keys: [...enter(9), at(10, { hl: 1 })] }),
    ...FIXES.map(([t, tone, at0], i) => chip(`f${i}`, 85, 330 + i * 56, t, tone, { size: 22, keys: enter(at0) })),
  ],
  [
    [0.3, 'A real incident. Someone adds the JPA starter to a service that only reads from Kafka. The app no longer starts: failed to configure a DataSource.'],
    [9, 'Read the conditions report. The DataSource auto-configuration matched, because the starter put JDBC classes on the classpath.'],
    [16, 'But there’s no URL, and no embedded database. Pick the fix by intent.'],
    [20, 'If the service needs a database, set the URL, from a secret.'],
    [24, 'If the starter was a mistake, remove it. That’s the best fix.'],
    [28, 'A shared library that needs it in only some services can exclude the auto-configuration. And tests should use Testcontainers.'],
  ],
);

const recap = recapScene([
  ['🏨  Boot configures what your classpath asks for', 'Boot configures what your classpath asks for.'],
  ['🧩  Every decision is a condition: --debug shows them', 'Every decision is a condition, and debug shows them all.'],
  ['↩️  Define your own bean and Boot backs off', 'Define your own bean, and Boot backs off.'],
  ['🪜  Property → customizer → own bean → exclude', 'Override with a property, then a customizer, then your own bean, then an exclusion.'],
  ['⚙️  Typed @ConfigurationProperties; config outside the jar', 'Use typed configuration properties, and keep config outside the jar.'],
  ['🔍  Surprise bean or startup failure? Read the report', 'Surprise bean, or a startup failure? Read the conditions report.'],
]);

const outro = outroScene({
  lab: 'Auto-configuration lab',
  blurb: 'flip conditions and watch beans appear and back off',
  said: 'Now try it yourself: open the auto-configuration lab on The Java Loom, flip the conditions, and watch beans appear, and back off.',
});

const spec: ExplainerSpec = {
  slug: 'boot-autoconfiguration',
  title: 'Boot Auto-configuration',
  subtitle: 'The magic, turned into a readable report',
  scenes: [intro, hotel, discovery, real, ladder, props, incident, recap, outro],
};

export default spec;
