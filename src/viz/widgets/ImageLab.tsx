import { useState } from 'react';
import { Group, Playground, Row, Seg, Slider, Toggle, fmt, type LogEntry, type Scenario } from '../kit';

/* Illustrative, compressed layer sizes (MB) for a typical Spring Boot service. */
type Strategy = 'naive' | 'fatjar' | 'layered';
type Base = 'jdk' | 'jre' | 'distroless' | 'jlink';
type Change = 'code' | 'snapshot' | 'deps' | 'base';
interface Cfg {
  strategy: Strategy;
  base: Base;
  change: Change;
  nodes: number;
  dockerignore: boolean;
  cacheMount: boolean;
}
const DEF: Cfg = { strategy: 'naive', base: 'jdk', change: 'code', nodes: 20, dockerignore: false, cacheMount: false };

const BASES: Record<Base, { label: string; layers: [string, number][]; note: string }> = {
  jdk: { label: 'eclipse-temurin:21-jdk', layers: [['Ubuntu base', 30], ['full JDK', 165]], note: 'compilers, jshell, jlink… none needed at runtime' },
  jre: { label: 'eclipse-temurin:21-jre', layers: [['Ubuntu base', 30], ['JRE', 55]], note: 'runtime only, has a shell' },
  distroless: { label: 'distroless java21', layers: [['distroless base', 9], ['JRE', 55]], note: 'no shell or package manager, non-root' },
  jlink: { label: 'debian-slim + jlink runtime', layers: [['Debian slim', 28], ['jlink runtime (12 modules)', 24]], note: 'only the JDK modules the app uses' },
};

interface Layer {
  name: string;
  size: number;
  step: string;
  kind: 'base' | 'copy' | 'run';
  /** which change types alter this layer's content */
  changesOn: Change[];
}

function layersFor(c: Cfg): Layer[] {
  const base = BASES[c.strategy === 'naive' ? 'jdk' : c.base].layers.map(
    ([name, size], i): Layer => ({ name, size, step: i === 0 ? `FROM ${BASES[c.strategy === 'naive' ? 'jdk' : c.base].label}` : '(part of the base image)', kind: 'base', changesOn: ['base'] }),
  );
  if (c.strategy === 'naive')
    return [
      ...base,
      { name: 'Maven + wrapper', size: 10, step: 'RUN apt-get install -y maven', kind: 'run', changesOn: ['base'] },
      { name: c.dockerignore ? 'source (pom.xml + src/)' : 'whole repo: src/, .git/, target/', size: c.dockerignore ? 2 : 62, step: 'COPY . .', kind: 'copy', changesOn: ['code', 'snapshot', 'deps'] },
      { name: '~/.m2 downloads + target/', size: 178, step: 'RUN mvn package', kind: 'run', changesOn: ['code', 'snapshot', 'deps', 'base'] },
    ];
  if (c.strategy === 'fatjar') return [...base, { name: 'app.jar (code + all dependencies)', size: 58.1, step: 'COPY --from=build target/app.jar .', kind: 'copy', changesOn: ['code', 'snapshot', 'deps'] }];
  return [
    ...base,
    { name: 'dependencies', size: 55, step: 'COPY --from=build /layers/dependencies/ ./', kind: 'copy', changesOn: ['deps'] },
    { name: 'spring-boot-loader', size: 0.3, step: 'COPY --from=build /layers/spring-boot-loader/ ./', kind: 'copy', changesOn: [] },
    { name: 'snapshot-dependencies', size: 2, step: 'COPY --from=build /layers/snapshot-dependencies/ ./', kind: 'copy', changesOn: ['snapshot'] },
    { name: 'application', size: 0.8, step: 'COPY --from=build /layers/application/ ./', kind: 'copy', changesOn: ['code'] },
  ];
}

type Status = 'cached' | 'rebuilt-same' | 'pushed';
function analyse(c: Cfg) {
  const layers = layersFor(c);
  let invalid = false;
  const rows = layers.map((l) => {
    const contentChanged = l.changesOn.includes(c.change);
    if (contentChanged) invalid = true;
    // a step after a changed one is re-run; a re-run RUN step produces new content (timestamps), a re-run COPY of unchanged files does not
    const status: Status = contentChanged || (invalid && l.kind === 'run') ? 'pushed' : invalid ? 'rebuilt-same' : 'cached';
    return { ...l, status };
  });
  const size = rows.reduce((a, r) => a + r.size, 0);
  const pushed = rows.filter((r) => r.status === 'pushed').reduce((a, r) => a + r.size, 0);
  const firstRebuilt = rows.findIndex((r) => r.status !== 'cached');
  // build time (illustrative): downloading dependencies dominates unless it is cached
  let build: number;
  if (c.strategy === 'naive') {
    const mvnRerun = rows.some((r) => r.name.startsWith('~/.m2') && r.status !== 'cached');
    build = mvnRerun ? (c.cacheMount ? 30 : 95) : 4;
  } else if (c.change === 'base') build = 6; // only the runtime stage changes
  else if (c.change === 'deps') build = c.cacheMount ? 38 : 95; // the dependency:go-offline step re-runs
  else build = 30; // go-offline step cached (pom.xml unchanged): just compile + package
  return { rows, size, pushed, pulled: pushed * c.nodes, firstRebuilt, build };
}

const CHANGE_LABEL: Record<Change, string> = { code: 'code change', snapshot: 'SNAPSHOT bump', deps: 'dependency bump', base: 'base-image patch' };
const STRAT_LABEL: Record<Strategy, string> = { naive: 'single stage, COPY . .', fatjar: 'multi-stage, fat jar', layered: 'multi-stage, layered jar' };

export default function ImageLab() {
  const [c, setC] = useState<Cfg>(DEF);
  const set = (p: Partial<Cfg>) => setC((x) => ({ ...x, ...p }));
  const a = analyse(c);
  const all = (['naive', 'fatjar', 'layered'] as Strategy[]).map((s) => ({ s, r: analyse({ ...c, strategy: s, base: s === 'naive' ? 'jdk' : c.base === 'jdk' ? 'jre' : c.base }) }));
  const maxSize = Math.max(...a.rows.map((r) => r.size));
  const pullSec = (a.pushed / 50) * 1; // ~50 MB/s per node

  const log: LogEntry[] = a.rows
    .map((r, i) => ({
      t: i + 1,
      level: (r.status === 'cached' ? 'info' : r.status === 'pushed' ? (r.size > 20 ? 'err' : 'ok') : 'warn') as LogEntry['level'],
      text:
        r.status === 'cached'
          ? `${r.step} → CACHED`
          : r.status === 'rebuilt-same'
            ? `${r.step} → re-run, same content (digest unchanged): nothing to push`
            : `${r.step} → new layer ${fmt(r.size, 1)} MB pushed${c.nodes > 1 ? `, pulled by ${c.nodes} nodes` : ''}`,
    }))
    .reverse();

  const scenarios: Scenario[] = [
    { id: 'naive', label: 'Single-stage, COPY . ., code change', tag: 'basics', note: 'COPY . . changes on every commit, so the Maven run after it re-downloads dependencies and produces a ~180 MB layer every time — on a JDK base.', run: () => setC({ ...DEF }) },
    { id: 'fatjar', label: 'Multi-stage with a fat jar, code change', tag: 'basics', note: 'The JDK and Maven stay in the build stage, but the app.jar layer holds all dependencies: every commit still ships ~58 MB.', run: () => setC({ ...DEF, strategy: 'fatjar', base: 'jre' }) },
    { id: 'layered', label: 'Layered jar, code change', tag: 'fix', note: 'Only the application layer changes: about 1 MB per deploy. Dependencies stay cached on every node.', run: () => setC({ ...DEF, strategy: 'layered', base: 'jre' }) },
    { id: 'deps', label: 'Layered jar, dependency bump', tag: 'basics', note: 'A dependency bump rebuilds the dependencies layer — expected, and rare compared with code changes. The layers above it are re-run but their content is unchanged.', run: () => setC({ ...DEF, strategy: 'layered', base: 'jre', change: 'deps' }) },
    { id: 'base', label: 'Base-image security patch', tag: 'basics', note: 'The base layers change. Layers built with COPY have identical content, so they keep their digests and are not pushed again.', run: () => setC({ ...DEF, strategy: 'layered', base: 'jre', change: 'base' }) },
    { id: 'distroless', label: 'Layered + distroless base', tag: 'fix', note: 'A smaller, shell-less base: fewer packages to patch and a smaller total image. Debug with kubectl debug instead of exec.', run: () => setC({ ...DEF, strategy: 'layered', base: 'distroless' }) },
    { id: 'jlink', label: 'Layered + jlink runtime', tag: 'fix', note: 'A custom runtime with only the modules the app needs (from jdeps). Smallest image, but you own the runtime build.', run: () => setC({ ...DEF, strategy: 'layered', base: 'jlink' }) },
  ];

  const tone = (s: Status) => (s === 'cached' ? 'var(--pg-info)' : s === 'pushed' ? 'var(--pg-bad)' : 'var(--pg-warn)');
  return (
    <Playground
      id="docker-layers"
      title="Image layer lab"
      metrics={[
        { label: 'pushed per deploy', value: `${fmt(a.pushed, 1)} MB`, tone: a.pushed > 50 ? 'bad' : a.pushed > 5 ? 'warn' : 'ok' },
        { label: `pulled by ${c.nodes} nodes`, value: a.pulled >= 1000 ? `${fmt(a.pulled / 1000, 1)} GB` : `${fmt(a.pulled)} MB`, tone: a.pulled > 1000 ? 'bad' : a.pulled > 100 ? 'warn' : 'ok' },
        { label: 'image size', value: `${fmt(a.size)} MB`, tone: a.size > 250 ? 'bad' : a.size > 120 ? 'warn' : 'ok' },
        { label: 'pull time per node', value: pullSec < 1 ? `${fmt(pullSec * 1000)} ms` : `${fmt(pullSec, 1)} s`, tone: pullSec > 2 ? 'warn' : 'ok' },
        { label: 'build time', value: `~${a.build} s`, tone: a.build > 60 ? 'warn' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>
                Layers (top = last step) · {STRAT_LABEL[c.strategy]} · {CHANGE_LABEL[c.change]}
              </span>
              <span className="vz-muted">compressed MB, illustrative</span>
            </div>
            <div style={{ display: 'grid', gap: 4 }}>
              {[...a.rows].reverse().map((r) => (
                <div key={r.name + r.step} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.1fr) auto', gap: 8, alignItems: 'center' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 600, overflowWrap: 'anywhere' }}>{r.name}</div>
                    <div className="vz-mono" style={{ fontSize: '0.64rem', color: 'var(--text-faint)', overflowWrap: 'anywhere' }}>
                      {r.step}
                    </div>
                  </div>
                  <div style={{ position: 'relative', height: 18, background: 'var(--bg-soft)', borderRadius: 4 }}>
                    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `max(3px, ${(r.size / maxSize) * 100}%)`, borderRadius: 4, background: `color-mix(in srgb, ${tone(r.status)} 45%, transparent)`, border: `1px solid ${tone(r.status)}` }} />
                    <span className="vz-fit" style={{ position: 'absolute', inset: 0, paddingLeft: 6, fontSize: '0.66rem', lineHeight: '18px', fontWeight: 600 }}>
                      {fmt(r.size, r.size < 10 ? 1 : 0)} MB
                    </span>
                  </div>
                  <span className={`vz-status ${r.status === 'cached' ? '' : r.status === 'pushed' ? 'bad' : 'warn'}`} style={{ fontSize: '0.66rem', padding: '2px 8px' }}>
                    {r.status === 'cached' ? 'cached' : r.status === 'pushed' ? 'pushed' : 'same digest'}
                  </span>
                </div>
              ))}
            </div>
            <div className="vz-legend" style={{ marginTop: 8 }}>
              <span>
                <i style={{ background: 'var(--pg-info)' }} />
                cached: not rebuilt
              </span>
              <span>
                <i style={{ background: 'var(--pg-warn)' }} />
                re-run, identical content: not re-pushed
              </span>
              <span>
                <i style={{ background: 'var(--pg-bad)' }} />
                new layer: pushed and pulled by every node
              </span>
            </div>
          </div>
          <div className="vz-box" style={{ marginTop: 10 }}>
            <div className="vz-box-title">
              <span>Same {CHANGE_LABEL[c.change]}, three Dockerfiles</span>
            </div>
            <table className="vz-table">
              <thead>
                <tr>
                  <th>Dockerfile</th>
                  <th>image</th>
                  <th>pushed</th>
                  <th>pulled by {c.nodes} nodes</th>
                </tr>
              </thead>
              <tbody>
                {all.map(({ s, r }) => (
                  <tr key={s} style={{ fontWeight: s === c.strategy ? 700 : 400 }}>
                    <td>{STRAT_LABEL[s]}</td>
                    <td>{fmt(r.size)} MB</td>
                    <td style={{ color: r.pushed > 50 ? 'var(--pg-bad)' : r.pushed > 5 ? 'var(--pg-warn)' : 'var(--pg-ok)' }}>{fmt(r.pushed, 1)} MB</td>
                    <td>{r.pulled >= 1000 ? `${fmt(r.pulled / 1000, 1)} GB` : `${fmt(r.pulled)} MB`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Dockerfile">
            <Row label="build">
              <Seg value={c.strategy} options={['naive', 'fatjar', 'layered'] as const} labels={{ naive: 'single stage', fatjar: 'fat jar', layered: 'layered' }} onChange={(v) => set({ strategy: v, base: v === 'naive' ? 'jdk' : c.base === 'jdk' ? 'jre' : c.base })} />
            </Row>
            <Row label="runtime base">
              <Seg
                value={c.strategy === 'naive' ? 'jdk' : c.base}
                options={['jdk', 'jre', 'distroless', 'jlink'] as const}
                labels={{ jdk: 'JDK', jre: 'JRE', distroless: 'distroless', jlink: 'jlink' }}
                onChange={(v) => set({ base: v, strategy: c.strategy === 'naive' && v !== 'jdk' ? 'layered' : c.strategy })}
              />
            </Row>
            <span className="vz-muted" style={{ fontSize: '0.72rem' }}>
              {BASES[c.strategy === 'naive' ? 'jdk' : c.base].label}: {BASES[c.strategy === 'naive' ? 'jdk' : c.base].note}
            </span>
            {c.strategy === 'naive' && <Toggle label=".dockerignore (target/, .git/)" checked={c.dockerignore} onChange={(v) => set({ dockerignore: v })} />}
            <Toggle label="BuildKit cache mount for ~/.m2" checked={c.cacheMount} onChange={(v) => set({ cacheMount: v })} />
          </Group>
          <Group title="What changed">
            <Row label="change">
              <Seg value={c.change} options={['code', 'snapshot', 'deps', 'base'] as const} labels={{ code: 'code', snapshot: 'SNAPSHOT', deps: 'deps', base: 'base' }} onChange={(v) => set({ change: v })} />
            </Row>
            <Slider label="nodes pulling" value={c.nodes} min={1} max={60} onChange={(v) => set({ nodes: v })} />
          </Group>
        </>
      }
      log={log}
    />
  );
}
