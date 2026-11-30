import { Group, Playground, Row, Seg, Slider, addLog, rand, useSim, type Scenario, type SimBase } from '../kit';

type Strategy = 'naive' | 'ordered' | 'trylock';
type Pattern = 'opposite' | 'cycle3' | 'random';
type Phase = 'idle' | 'acq1' | 'hold1' | 'acq2' | 'work' | 'backoff';
interface Th {
  phase: Phase;
  from: number;
  to: number;
  first: number;
  second: number;
  wait: number;
  timer: number;
  done: number;
}
interface Cfg {
  strategy: Strategy;
  pattern: Pattern;
  threads: number;
  holdTicks: number;
}
interface S extends SimBase {
  cfg: Cfg;
  owner: number[]; // lock -> thread or -1
  th: Th[];
  deadlock: number[] | null;
  timeouts: number;
}
const LOCKS = ['A', 'B', 'C'];
const DEF: Cfg = { strategy: 'naive', pattern: 'opposite', threads: 2, holdTicks: 2 };

function pairFor(i: number, p: Pattern): [number, number] {
  if (p === 'opposite') return i % 2 === 0 ? [0, 1] : [1, 0];
  if (p === 'cycle3') return [i % 3, (i + 1) % 3];
  const a = rand(3);
  let b = rand(3);
  while (b === a) b = rand(3);
  return [a, b];
}

const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  owner: [-1, -1, -1],
  th: Array.from({ length: cfg.threads }, () => ({ phase: 'idle' as Phase, from: 0, to: 1, first: 0, second: 1, wait: 0, timer: 0, done: 0 })),
  deadlock: null,
  timeouts: 0,
});

function findCycle(s: S): number[] | null {
  // thread -> thread it waits for
  const waitsFor = (t: number) => {
    const th = s.th[t];
    const lock = th.phase === 'acq1' ? th.first : th.phase === 'acq2' ? th.second : -1;
    return lock >= 0 ? s.owner[lock] : -1;
  };
  for (let start = 0; start < s.th.length; start++) {
    const seen: number[] = [];
    let cur = start;
    while (cur >= 0 && !seen.includes(cur)) {
      seen.push(cur);
      cur = waitsFor(cur);
    }
    if (cur >= 0 && cur === start) return seen;
  }
  return null;
}

function step(s0: S): S {
  if (s0.deadlock) return s0;
  let s: S = { ...s0, tick: s0.tick + 1, owner: [...s0.owner], th: s0.th.map((t) => ({ ...t })) };
  const c = s.cfg;
  const order = s.th.map((_, i) => i).sort(() => Math.random() - 0.5);
  for (const i of order) {
    const t = s.th[i];
    const n = `T${i + 1}`;
    switch (t.phase) {
      case 'idle': {
        const [from, to] = pairFor(i + t.done, c.pattern === 'random' ? 'random' : c.pattern);
        const [a, b] = c.pattern === 'random' ? [from, to] : pairFor(i, c.pattern);
        t.from = a;
        t.to = b;
        if (c.strategy === 'ordered') {
          t.first = Math.min(a, b);
          t.second = Math.max(a, b);
        } else {
          t.first = a;
          t.second = b;
        }
        t.phase = 'acq1';
        break;
      }
      case 'acq1':
        if (s.owner[t.first] === -1) {
          s.owner[t.first] = i;
          t.phase = 'hold1';
          t.timer = c.holdTicks;
          t.wait = 0;
        } else t.wait += 1;
        break;
      case 'hold1':
        t.timer -= 1;
        if (t.timer <= 0) t.phase = 'acq2';
        break;
      case 'acq2':
        if (s.owner[t.second] === -1) {
          s.owner[t.second] = i;
          t.phase = 'work';
          t.timer = 1;
          t.wait = 0;
        } else {
          t.wait += 1;
          if (c.strategy === 'trylock' && t.wait >= 3) {
            s.owner[t.first] = -1;
            t.phase = 'backoff';
            t.timer = 1 + rand(4);
            t.wait = 0;
            s.timeouts += 1;
            s = addLog(s, 'warn', `${n}: tryLock(${LOCKS[t.second]}, 30ms) timed out → released ${LOCKS[t.first]}, backing off ${t.timer} ticks`);
          }
        }
        break;
      case 'work':
        t.timer -= 1;
        if (t.timer <= 0) {
          s.owner[t.first] = -1;
          s.owner[t.second] = -1;
          t.done += 1;
          t.phase = 'idle';
          s = addLog(s, 'ok', `${n}: transfer ${LOCKS[t.from]} → ${LOCKS[t.to]} committed (#${t.done})`);
        }
        break;
      case 'backoff':
        t.timer -= 1;
        if (t.timer <= 0) t.phase = 'acq1';
        break;
    }
  }
  const cyc = findCycle(s);
  if (cyc && c.strategy === 'trylock') {
    if (s.tick % 3 === 0) s = addLog(s, 'info', `Temporary wait cycle (${cyc.map((t) => `T${t + 1}`).join(' ↔ ')}) — not a deadlock: tryLock will time out and back off`);
  } else if (cyc) {
    s.deadlock = cyc;
    const desc = cyc.map((t) => `T${t + 1} holds ${LOCKS[s.th[t].first]}, waits for ${LOCKS[s.th[t].second]}`).join('; ');
    s = addLog(s, 'err', `Found one Java-level deadlock: ${desc}. These threads will never make progress.`);
  }
  return s;
}

export default function DeadlockLab() {
  const sim = useSim(() => init(), step);
  const { state: s } = sim;
  const c = s.cfg;
  const restart = (p: Partial<Cfg>, run = true) => {
    sim.reset(init({ ...c, ...p }));
    if (run) setTimeout(() => sim.setRunning(true), 50);
  };
  const done = s.th.reduce((a, t) => a + t.done, 0);
  const waiting = s.th.filter((t) => t.phase === 'acq1' || t.phase === 'acq2').length;

  // layout
  const W = 520;
  const lockX = (l: number) => 110 + l * 150;
  const thX = (i: number) => (W / (s.th.length + 1)) * (i + 1);
  const inCycle = (i: number) => !!s.deadlock?.includes(i);

  const scenarios: Scenario[] = [
    { id: 'classic', label: 'transfer(A→B) vs transfer(B→A)', tag: 'failure', note: 'Each thread locks its "from" account first. Opposite orders + hold-and-wait = circular wait. It may take a few runs; real deadlocks are timing dependent too.', run: () => restart({ ...DEF, strategy: 'naive', pattern: 'opposite', threads: 2 }) },
    { id: 'cycle3', label: 'Three-way cycle A→B→C→A', tag: 'failure', note: 'Deadlocks are not only pairs: any cycle in the wait-for graph freezes every thread in it.', run: () => restart({ ...DEF, strategy: 'naive', pattern: 'cycle3', threads: 3 }) },
    { id: 'ordered', label: 'Fix: global lock ordering', tag: 'fix', note: 'Always lock the lower id first. A cycle is impossible, so the same workload never deadlocks.', run: () => restart({ ...DEF, strategy: 'ordered', pattern: 'opposite', threads: 4 }) },
    {
      id: 'trylock',
      label: 'Fix: tryLock with timeout + back-off',
      tag: 'fix',
      note: 'Threads give up the first lock when the second isn’t available. No deadlock, but you pay in retries; without random back-off this can livelock.',
      run: () => restart({ ...DEF, strategy: 'trylock', pattern: 'opposite', threads: 4 }),
    },
  ];

  return (
    <Playground
      id="deadlock"
      title="Deadlock lab"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'transfers done', value: done, tone: done ? 'ok' : '' },
        { label: 'threads waiting', value: waiting, tone: waiting ? 'warn' : '' },
        { label: 'tryLock timeouts', value: s.timeouts, tone: s.timeouts ? 'warn' : '' },
        { label: 'state', value: s.deadlock ? 'DEADLOCK' : 'progressing', tone: s.deadlock ? 'bad' : 'ok' },
      ]}
      stage={
        <div className="vz-box">
          <div className="vz-box-title">
            <span>Wait-for graph</span>
            {s.deadlock && <span className="vz-status bad">☠ cycle detected — jstack would report it</span>}
          </div>
          <svg className="vz-svg" viewBox={`0 0 ${W} 230`} role="img" aria-label="Locks and threads">
            <defs>
              <marker id="dl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
              </marker>
            </defs>
            {s.th.map((t, i) => {
              const edges = [];
              const holds = s.owner.map((o, l) => (o === i ? l : -1)).filter((l) => l >= 0);
              for (const l of holds)
                edges.push(<line key={`h${i}${l}`} x1={lockX(l)} y1={58} x2={thX(i)} y2={160} stroke="var(--pg-ok)" strokeWidth={2.5} markerEnd="url(#dl-arrow)" />);
              const waitLock = t.phase === 'acq1' ? t.first : t.phase === 'acq2' ? t.second : -1;
              if (waitLock >= 0)
                edges.push(
                  <line
                    key={`w${i}`}
                    x1={thX(i)}
                    y1={160}
                    x2={lockX(waitLock)}
                    y2={62}
                    stroke={inCycle(i) ? 'var(--pg-bad)' : 'var(--pg-warn)'}
                    strokeWidth={inCycle(i) ? 3 : 2}
                    strokeDasharray="6 4"
                    markerEnd="url(#dl-arrow)"
                  />,
                );
              return edges;
            })}
            {LOCKS.map((l, i) => (
              <g key={l}>
                <rect x={lockX(i) - 34} y={18} width={68} height={40} rx={8} fill="var(--bg-elev)" stroke={s.owner[i] >= 0 ? 'var(--pg-ok)' : 'var(--border-strong)'} strokeWidth={2} />
                <text x={lockX(i)} y={36} textAnchor="middle" fontSize={13} fontWeight={700}>
                  🔒 {l}
                </text>
                <text x={lockX(i)} y={51} textAnchor="middle" fontSize={10} style={{ fill: 'var(--text-muted)' }}>
                  {s.owner[i] >= 0 ? `held by T${s.owner[i] + 1}` : 'free'}
                </text>
              </g>
            ))}
            {s.th.map((t, i) => (
              <g key={i}>
                <circle cx={thX(i)} cy={180} r={24} fill="var(--bg-elev)" stroke={inCycle(i) ? 'var(--pg-bad)' : t.phase.startsWith('acq') ? 'var(--pg-warn)' : 'var(--pg-info)'} strokeWidth={2.5} />
                <text x={thX(i)} y={184} textAnchor="middle" fontSize={13} fontWeight={700}>
                  T{i + 1}
                </text>
                <text x={thX(i)} y={222} textAnchor="middle" fontSize={10} style={{ fill: 'var(--text-muted)' }}>
                  {t.phase === 'idle' ? 'idle' : `${LOCKS[t.from]}→${LOCKS[t.to]} · ${t.phase}`}
                </text>
              </g>
            ))}
          </svg>
          <div className="vz-legend">
            <span>
              <i style={{ background: 'var(--pg-ok)' }} />
              lock held by thread
            </span>
            <span>
              <i style={{ background: 'var(--pg-warn)' }} />
              thread waiting for lock
            </span>
            <span>
              <i style={{ background: 'var(--pg-bad)' }} />
              wait cycle (deadlock)
            </span>
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Locking strategy">
            <Row label="acquire">
              <Seg value={c.strategy} options={['naive', 'ordered', 'trylock'] as const} labels={{ naive: 'from, to', ordered: 'by id', trylock: 'tryLock' }} onChange={(v) => restart({ strategy: v }, false)} />
            </Row>
          </Group>
          <Group title="Workload">
            <Row label="transfers">
              <Seg value={c.pattern} options={['opposite', 'cycle3', 'random'] as const} labels={{ opposite: 'A⇄B', cycle3: 'A→B→C→A', random: 'random' }} onChange={(v) => restart({ pattern: v }, false)} />
            </Row>
            <Slider label="threads" value={c.threads} min={2} max={5} onChange={(v) => restart({ threads: v }, false)} />
            <Slider label="work while holding 1st lock" value={c.holdTicks} min={1} max={5} unit=" ticks" onChange={(v) => restart({ holdTicks: v }, false)} />
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
