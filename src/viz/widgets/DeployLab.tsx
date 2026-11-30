import { Group, Playground, Row, Seg, Spark, Toggle, addLog, fmt, useSim, type Scenario, type SimBase } from '../kit';

type Strategy = 'rolling' | 'bluegreen' | 'canary';
type Migration = 'none' | 'breaking' | 'expand';
interface Cfg {
  strategy: Strategy;
  bad: boolean;
  analysis: boolean;
  migration: Migration;
}
interface S extends SimBase {
  cfg: Cfg;
  v1: number;
  v2: number;
  green: number; // idle green pods (blue/green)
  share2: number; // % of traffic to v2
  phase: string;
  timer: number;
  requests: number;
  errors: number;
  errHist: number[];
  shareHist: number[];
  done: boolean;
  rolledBack: boolean;
}
const PODS = 6;
const RATE = 1000; // requests per tick
const DEF: Cfg = { strategy: 'rolling', bad: false, analysis: true, migration: 'none' };
const init = (cfg: Cfg = DEF): S => ({ tick: 0, log: [], cfg, v1: PODS, v2: 0, green: 0, share2: 0, phase: 'start', timer: 0, requests: 0, errors: 0, errHist: [], shareHist: [], done: false, rolledBack: false });

function step(s0: S): S {
  if (s0.done) return s0;
  let s: S = { ...s0, tick: s0.tick + 1 };
  const c = s.cfg;
  const rollback = (why: string) => {
    s.v1 = PODS;
    s.v2 = 0;
    s.green = 0;
    s.share2 = 0;
    s.done = true;
    s.rolledBack = true;
    s.phase = 'rolled back';
    s = addLog(s, 'warn', `Automated rollback: ${why}`);
  };
  if (s.tick === 1 && c.migration !== 'none')
    s = addLog(s, c.migration === 'breaking' ? 'err' : 'ok', c.migration === 'breaking' ? 'Flyway V42: ALTER TABLE orders DROP COLUMN shipping_note — but v1 pods still write it!' : 'Flyway V42 (expand): ADD COLUMN delivery_notes NULL — v1 and v2 both work');

  switch (c.strategy) {
    case 'rolling':
      if (s.tick % 2 === 0 && s.v1 > 0) {
        s.v1 -= 1;
        s.v2 += 1;
        s = addLog(s, 'info', `rolling update: pod ${PODS - s.v1}/${PODS} replaced with v2 (maxSurge 1, maxUnavailable 0)`);
      }
      s.share2 = (s.v2 / PODS) * 100;
      s.phase = s.v1 ? 'rolling' : 'complete';
      break;
    case 'bluegreen':
      if (s.green < PODS && s.v2 === 0) {
        s.green += 2;
        s.phase = 'starting green';
        if (s.green >= PODS) s = addLog(s, 'info', 'Green environment (v2) up and passing smoke tests');
      } else if (s.v2 === 0) {
        s.v2 = PODS;
        s.share2 = 100;
        s.phase = 'switched';
        s.timer = 0;
        s = addLog(s, 'warn', 'Router switched 100% of traffic blue → green in one step');
      } else {
        s.timer += 1;
        if (s.timer >= 6) {
          s.v1 = 0;
          s.phase = 'complete';
        }
      }
      break;
    case 'canary':
      if (s.phase === 'start') {
        s.v2 = 1;
        s.share2 = 10;
        s.phase = 'canary 10%';
        s.timer = 0;
        s = addLog(s, 'info', 'Canary: 1 pod, 10% of traffic. Analysis compares v2 vs v1 error rate & latency');
      } else if (s.phase === 'canary 10%') {
        s.timer += 1;
        if (s.timer >= 5) {
          s.phase = 'canary 50%';
          s.share2 = 50;
          s.v2 = 3;
          s.v1 = 3;
          s.timer = 0;
          s = addLog(s, 'ok', 'Analysis passed → promote to 50%');
        }
      } else if (s.phase === 'canary 50%') {
        s.timer += 1;
        if (s.timer >= 4) {
          s.phase = 'complete';
          s.share2 = 100;
          s.v2 = PODS;
          s.v1 = 0;
          s = addLog(s, 'ok', 'Promoted to 100%');
        }
      }
      break;
  }
  // traffic & errors
  const t2 = (RATE * s.share2) / 100;
  const t1 = RATE - t2;
  const e2 = c.bad ? t2 * 0.3 : 0;
  const e1 = c.migration === 'breaking' && s.tick >= 1 ? t1 * 0.6 : 0;
  const errs = Math.round(e1 + e2);
  s.requests += RATE;
  s.errors += errs;
  s.errHist = [...s.errHist, errs].slice(-60);
  s.shareHist = [...s.shareHist, s.share2].slice(-60);
  if (e1 > 0 && s.tick % 3 === 0) s = addLog(s, 'err', `v1 pods: PSQLException: column "shipping_note" does not exist (${Math.round(e1)} errors/tick)`);

  // automated analysis
  if (c.analysis && s.share2 > 0 && s.share2 < 100 && !s.done && c.bad && (c.strategy === 'canary' || c.strategy === 'rolling') && s.tick > 2) {
    if (c.strategy === 'canary' || s.v2 >= 2) rollback(`v2 error rate 30% vs v1 ${c.migration === 'breaking' ? '60%' : '0%'} (threshold 5%)`);
  }
  if (c.analysis && c.strategy === 'bluegreen' && c.bad && s.phase === 'switched' && s.timer >= 1) rollback('error rate spiked after switch → router flipped back to blue (instant, because blue is still running)');
  if (s.phase === 'complete' && !s.done) {
    s.done = true;
    s = addLog(s, c.bad ? 'err' : 'ok', c.bad ? 'Rollout finished with a bad version serving 100% of traffic' : 'Rollout complete');
  }
  return s;
}

export default function DeployLab() {
  const sim = useSim(() => init(), step);
  const { state: s } = sim;
  const c = s.cfg;
  const restart = (p: Partial<Cfg>, run = true) => {
    sim.reset(init({ ...c, ...p }));
    if (run)
      setTimeout(() => {
        sim.setSpeed(2);
        sim.setRunning(true);
      }, 50);
  };
  const errRate = s.requests ? (s.errors / s.requests) * 100 : 0;
  const budget = RATE * 30 * 0.001; // 0.1% of ~30 ticks of traffic
  const burned = (s.errors / budget) * 100;

  const scenarios: Scenario[] = [
    { id: 'rolling-bad', label: 'Rolling update of a bad version, no analysis', tag: 'failure', note: 'Pods are replaced one by one regardless of health signals beyond readiness. Errors ramp up to 30% of all traffic.', run: () => restart({ strategy: 'rolling', bad: true, analysis: false, migration: 'none' }) },
    { id: 'canary-bad', label: 'Canary with automated analysis', tag: 'fix', note: 'Only 10% of users see v2; the analysis spots the error rate and rolls back. Blast radius stays tiny.', run: () => restart({ strategy: 'canary', bad: true, analysis: true, migration: 'none' }) },
    { id: 'bg-bad', label: 'Blue/green switch of a bad version', tag: 'basics', note: '100% of users hit v2 at once, but rollback is a router flip because blue is still running.', run: () => restart({ strategy: 'bluegreen', bad: true, analysis: true, migration: 'none' }) },
    { id: 'migration', label: 'Breaking migration + rolling deploy', tag: 'failure', note: 'Dropping a column v1 still uses breaks every old pod the moment the migration runs, even though v2 is fine.', run: () => restart({ strategy: 'rolling', bad: false, analysis: false, migration: 'breaking' }) },
    { id: 'expand', label: 'Expand/contract migration', tag: 'fix', note: 'Add the new column first (both versions work), switch code, drop the old column in a later release: zero-downtime.', run: () => restart({ strategy: 'rolling', bad: false, analysis: false, migration: 'expand' }) },
  ];

  return (
    <Playground
      id="deploy"
      title="Deployment strategies"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'phase', value: s.phase, tone: s.rolledBack ? 'warn' : s.done ? (c.bad ? 'bad' : 'ok') : '' },
        { label: 'traffic to v2', value: `${fmt(s.share2)}%` },
        { label: 'error rate', value: `${fmt(errRate, 2)}%`, tone: errRate > 1 ? 'bad' : errRate > 0.1 ? 'warn' : 'ok' },
        { label: 'failed requests', value: fmt(s.errors), tone: s.errors ? 'bad' : 'ok' },
        { label: 'error budget burned', value: `${fmt(burned)}%`, tone: burned > 100 ? 'bad' : burned > 30 ? 'warn' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>orders-api pods</span>
              <span>{c.strategy === 'bluegreen' ? 'blue = v1 · green = v2' : 'v1 → v2'}</span>
            </div>
            <div className="vz-flex">
              {Array.from({ length: s.v1 }, (_, i) => (
                <span key={`a${i}`} className="vz-cell info" style={{ minWidth: 56, height: 40 }}>
                  v1
                </span>
              ))}
              {Array.from({ length: s.v2 }, (_, i) => (
                <span key={`b${i}`} className={`vz-cell ${c.bad ? 'bad' : 'ok'}`} style={{ minWidth: 56, height: 40 }}>
                  v2{c.bad ? ' 🐞' : ''}
                </span>
              ))}
              {c.strategy === 'bluegreen' &&
                s.v2 === 0 &&
                Array.from({ length: s.green }, (_, i) => (
                  <span key={`g${i}`} className="vz-cell ghost" style={{ minWidth: 56, height: 40 }}>
                    v2 idle
                  </span>
                ))}
            </div>
            <div className="vz-muted" style={{ marginTop: 10 }}>
              traffic split
            </div>
            <div className="vz-bar">
              <span style={{ width: `${100 - s.share2}%`, background: '#3e9bff' }}>{100 - s.share2 >= 10 ? `v1 ${fmt(100 - s.share2)}%` : ''}</span>
              <span style={{ width: `${s.share2}%`, background: c.bad ? '#e5484d' : '#6db33f' }}>{s.share2 >= 10 ? `v2 ${fmt(s.share2)}%` : ''}</span>
            </div>
          </div>
          <Spark label="errors per tick" data={s.errHist} max={RATE * 0.6} color="#e5484d" />
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Strategy">
            <Row label="">
              <Seg value={c.strategy} options={['rolling', 'bluegreen', 'canary'] as const} labels={{ rolling: 'rolling', bluegreen: 'blue/green', canary: 'canary' }} onChange={(v) => restart({ strategy: v }, false)} />
            </Row>
            <Toggle label="automated analysis & rollback" checked={c.analysis} onChange={(v) => restart({ analysis: v }, false)} />
          </Group>
          <Group title="Release">
            <Toggle label="v2 has a bug (30% errors)" checked={c.bad} onChange={(v) => restart({ bad: v }, false)} />
            <Row label="DB migration">
              <Seg value={c.migration} options={['none', 'breaking', 'expand'] as const} labels={{ none: 'none', breaking: 'drop column', expand: 'expand' }} onChange={(v) => restart({ migration: v }, false)} />
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
