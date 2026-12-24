import { useState } from 'react';
import { Group, Playground, Toggle, type LogEntry, type Scenario } from '../kit';

interface Cfg {
  web: boolean;
  jackson: boolean;
  jdbc: boolean;
  h2: boolean;
  redis: boolean;
  kafka: boolean;
  actuator: boolean;
  dbUrl: boolean;
  userDataSource: boolean;
  userObjectMapper: boolean;
  excludeDs: boolean;
  acmeDisabled: boolean;
}
const DEF: Cfg = {
  web: true,
  jackson: true,
  jdbc: false,
  h2: false,
  redis: false,
  kafka: false,
  actuator: true,
  dbUrl: false,
  userDataSource: false,
  userObjectMapper: false,
  excludeDs: false,
  acmeDisabled: false,
};

interface Cond {
  text: string;
  ok: boolean;
}
interface AC {
  name: string;
  conds: Cond[];
  beans: string[];
  excluded?: boolean;
  backedOff?: string;
  failure?: string;
}

function evaluate(c: Cfg): AC[] {
  const dsAvailable = c.userDataSource || (c.jdbc && !c.excludeDs && (c.dbUrl || c.h2));
  return [
    {
      name: 'DispatcherServletAutoConfiguration',
      conds: [
        { text: '@ConditionalOnClass(DispatcherServlet)', ok: c.web },
        { text: '@ConditionalOnWebApplication(SERVLET)', ok: c.web },
      ],
      beans: ['dispatcherServlet', 'tomcatServletWebServerFactory'],
    },
    {
      name: 'JacksonAutoConfiguration',
      conds: [{ text: '@ConditionalOnClass(ObjectMapper)', ok: c.jackson }],
      beans: c.userObjectMapper ? [] : ['jacksonObjectMapper (with Boot modules & spring.jackson.* props)'],
      backedOff: c.userObjectMapper ? '@ConditionalOnMissingBean(ObjectMapper) did not match: found user bean "objectMapper" → Boot’s JavaTimeModule, spring.jackson.* settings and customizers are no longer applied' : undefined,
    },
    {
      name: 'DataSourceAutoConfiguration',
      conds: [
        { text: '@ConditionalOnClass(DataSource, EmbeddedDatabaseType)', ok: c.jdbc },
        { text: 'not in spring.autoconfigure.exclude', ok: !c.excludeDs },
      ],
      excluded: c.excludeDs,
      beans: c.userDataSource ? [] : c.jdbc && (c.dbUrl || c.h2) ? [c.dbUrl ? 'dataSource (HikariDataSource → postgres)' : 'dataSource (embedded H2)'] : [],
      backedOff: c.userDataSource ? '@ConditionalOnMissingBean(DataSource) did not match: user-defined dataSource found' : undefined,
      failure:
        c.jdbc && !c.excludeDs && !c.userDataSource && !c.dbUrl && !c.h2
          ? "Failed to configure a DataSource: 'url' attribute is not specified and no embedded datasource could be configured. Reason: Failed to determine a suitable driver class"
          : undefined,
    },
    {
      name: 'JdbcTemplateAutoConfiguration',
      conds: [
        { text: '@ConditionalOnClass(JdbcTemplate)', ok: c.jdbc },
        { text: '@ConditionalOnSingleCandidate(DataSource)', ok: !!dsAvailable },
      ],
      beans: ['jdbcTemplate', 'namedParameterJdbcTemplate', 'jdbcClient'],
    },
    {
      name: 'RedisAutoConfiguration',
      conds: [{ text: '@ConditionalOnClass(RedisOperations)', ok: c.redis }],
      beans: ['redisTemplate', 'stringRedisTemplate', 'redisConnectionFactory (Lettuce)'],
    },
    {
      name: 'KafkaAutoConfiguration',
      conds: [{ text: '@ConditionalOnClass(KafkaTemplate)', ok: c.kafka }],
      beans: ['kafkaTemplate', 'kafkaListenerContainerFactory', 'kafkaAdmin'],
    },
    {
      name: 'HealthEndpointAutoConfiguration',
      conds: [
        { text: '@ConditionalOnClass(HealthEndpoint)', ok: c.actuator },
        { text: '@ConditionalOnAvailableEndpoint(health)', ok: c.actuator },
      ],
      beans: ['healthEndpoint', ...(dsAvailable ? ['dbHealthContributor'] : []), ...(c.redis ? ['redisHealthContributor'] : [])],
    },
    {
      name: 'AcmeAuditAutoConfiguration (your starter)',
      conds: [
        { text: '@ConditionalOnClass(DispatcherServlet)', ok: c.web },
        { text: '@ConditionalOnProperty(acme.audit.enabled, matchIfMissing = true)', ok: !c.acmeDisabled },
      ],
      beans: ['acmeAuditFilter', 'acmeAuditProperties'],
    },
  ];
}

export default function AutoConfig() {
  const [c, setC] = useState<Cfg>(DEF);
  const set = (p: Partial<Cfg>) => setC((x) => ({ ...x, ...p }));
  const acs = evaluate(c);
  const matched = acs.filter((a) => a.conds.every((k) => k.ok));
  const failure = acs.find((a) => a.failure && a.conds.every((k) => k.ok))?.failure;
  const beans = matched.flatMap((a) => a.beans);
  const userBeans = [...(c.userDataSource ? ['dataSource (yours)'] : []), ...(c.userObjectMapper ? ['objectMapper (yours)'] : [])];

  const log: LogEntry[] = [];
  if (failure) log.push({ t: 0, level: 'err', text: `APPLICATION FAILED TO START — ${failure}` });
  else log.push({ t: 0, level: 'ok', text: `Started Application: ${matched.length} auto-configurations matched, ${beans.length + userBeans.length} beans from them + yours` });
  for (const a of acs) if (a.backedOff && a.conds.every((k) => k.ok)) log.push({ t: 0, level: 'warn', text: `${a.name}: ${a.backedOff}` });
  if (c.excludeDs && c.jdbc) log.push({ t: 0, level: 'info', text: 'Exclusions: org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration' });

  const scenarios: Scenario[] = [
    { id: 'web', label: 'Plain web app', tag: 'basics', note: 'spring-boot-starter-web brings Spring MVC and Jackson onto the classpath; @ConditionalOnClass makes their auto-configs match.', run: () => setC(DEF) },
    {
      id: 'jpa-no-url',
      label: 'Add a JDBC starter without a database URL',
      tag: 'failure',
      note: 'The classic “Failed to configure a DataSource” startup failure: the class is on the classpath, but there is nothing to connect to.',
      run: () => setC({ ...DEF, jdbc: true }),
    },
    { id: 'h2', label: '…then add H2 to the classpath', tag: 'basics', note: 'With an embedded database on the classpath, Boot configures one automatically. Convenient — and a reason H2 shouldn’t leak into production builds.', run: () => setC({ ...DEF, jdbc: true, h2: true }) },
    {
      id: 'own-mapper',
      label: 'Declare your own ObjectMapper bean',
      tag: 'gotcha',
      note: 'Auto-config backs off completely: you silently lose JavaTimeModule and spring.jackson.* settings. Prefer a Jackson2ObjectMapperBuilderCustomizer.',
      run: () => setC({ ...DEF, userObjectMapper: true }),
    },
    { id: 'exclude', label: 'Exclude DataSourceAutoConfiguration', tag: 'basics', note: 'Startup succeeds, and everything conditional on a DataSource (JdbcTemplate, DB health) disappears with it.', run: () => setC({ ...DEF, jdbc: true, excludeDs: true }) },
    { id: 'starter-off', label: 'Disable your starter with a property', tag: 'basics', note: 'acme.audit.enabled=false flips @ConditionalOnProperty. Opt-out properties are how a good internal starter stays overridable.', run: () => setC({ ...DEF, acmeDisabled: true }) },
  ];

  return (
    <Playground
      id="autoconfig"
      title="Conditions evaluation report"
      metrics={[
        { label: 'startup', value: failure ? 'FAILED' : 'started', tone: failure ? 'bad' : 'ok' },
        { label: 'matched', value: `${matched.length}/${acs.length}` },
        { label: 'auto-config beans', value: failure ? 0 : beans.length },
        { label: 'backed off', value: acs.filter((a) => a.backedOff && a.conds.every((k) => k.ok)).length, tone: c.userObjectMapper ? 'warn' : '' },
      ]}
      stage={
        <div className="vz-box" style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Auto-configuration report">
          <div className="vz-box-title">
            <span>debug=true → CONDITIONS EVALUATION REPORT</span>
          </div>
          <table className="vz-table">
            <thead>
              <tr>
                <th>Auto-configuration</th>
                <th>Conditions</th>
                <th>Beans</th>
              </tr>
            </thead>
            <tbody>
              {acs.map((a) => {
                const ok = a.conds.every((k) => k.ok);
                return (
                  <tr key={a.name} className={ok ? '' : 'dim'}>
                    <td>
                      <span className={`vz-status ${a.failure && ok ? 'bad' : ok ? (a.backedOff ? 'warn' : 'ok') : ''}`} style={{ fontSize: '0.7rem' }}>
                        {a.failure && ok ? 'fails' : ok ? (a.backedOff ? 'partial' : 'matched') : a.excluded ? 'excluded' : 'no match'}
                      </span>
                      <div className="vz-mono" style={{ marginTop: 4 }}>
                        {a.name}
                      </div>
                    </td>
                    <td>
                      {a.conds.map((k) => (
                        <div key={k.text} className="vz-mono" style={{ color: k.ok ? 'var(--pg-ok)' : 'var(--pg-bad)', fontSize: '0.7rem' }}>
                          {k.ok ? '✓' : '✗'} {k.text}
                        </div>
                      ))}
                      {a.backedOff && ok && <div style={{ color: 'var(--pg-warn)', fontSize: '0.72rem' }}>{a.backedOff}</div>}
                    </td>
                    <td className="vz-mono" style={{ fontSize: '0.7rem' }}>
                      {ok && !a.failure ? a.beans.join(', ') || '—' : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Classpath (starters / jars)">
            <Toggle label="spring-webmvc + tomcat" checked={c.web} onChange={(v) => set({ web: v })} />
            <Toggle label="jackson-databind" checked={c.jackson} onChange={(v) => set({ jackson: v })} />
            <Toggle label="spring-jdbc / data-jpa" checked={c.jdbc} onChange={(v) => set({ jdbc: v })} />
            <Toggle label="h2 (embedded DB)" checked={c.h2} onChange={(v) => set({ h2: v })} />
            <Toggle label="spring-data-redis" checked={c.redis} onChange={(v) => set({ redis: v })} />
            <Toggle label="spring-kafka" checked={c.kafka} onChange={(v) => set({ kafka: v })} />
            <Toggle label="spring-boot-actuator" checked={c.actuator} onChange={(v) => set({ actuator: v })} />
          </Group>
          <Group title="Your code & config">
            <Toggle label="spring.datasource.url set" checked={c.dbUrl} onChange={(v) => set({ dbUrl: v })} />
            <Toggle label="@Bean DataSource dataSource()" checked={c.userDataSource} onChange={(v) => set({ userDataSource: v })} />
            <Toggle label="@Bean ObjectMapper objectMapper()" checked={c.userObjectMapper} onChange={(v) => set({ userObjectMapper: v })} />
            <Toggle label="exclude DataSourceAutoConfiguration" checked={c.excludeDs} onChange={(v) => set({ excludeDs: v })} />
            <Toggle label="acme.audit.enabled=false" checked={c.acmeDisabled} onChange={(v) => set({ acmeDisabled: v })} />
          </Group>
        </>
      }
      log={log}
    />
  );
}
