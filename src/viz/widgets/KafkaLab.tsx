import { Btn, Group, Playground, Row, Seg, Slider, Toggle, addLog, fmt, rand, useSim, type Scenario, type SimBase } from '../kit';

type KeyMode = 'random' | 'hot' | 'none';
type Commit = 'after' | 'before';
interface Part {
  keys: string[]; // key per offset (index = offset)
  committed: number;
  pos: number; // next offset to process
  inflight: number; // fetched-but-unprocessed (commit-before mode)
  owner: number; // consumer id or -1
  poison: number[];
  tries: number;
}
interface Consumer {
  id: number;
  rate: number;
}
interface Cfg {
  rate: number;
  keyMode: KeyMode;
  commit: Commit;
  dlt: boolean;
}
interface S extends SimBase {
  cfg: Cfg;
  parts: Part[];
  consumers: Consumer[];
  nextCid: number;
  paused: number;
  rebalances: number;
  processed: number;
  dupes: number;
  lost: number;
  dlt: number;
  orderingBreaks: number;
  rr: number;
  sinceCommit: number;
  pendingDupes: Record<number, number>; // partition -> offsets that will be reprocessed
}
const KEYS = Array.from({ length: 40 }, (_, i) => `user-${i + 1}`);
const hashKey = (k: string) => {
  let h = 0;
  for (let i = 0; i < k.length; i++) h = (Math.imul(31, h) + k.charCodeAt(i)) | 0;
  return Math.abs(h);
};
const DEF: Cfg = { rate: 12, keyMode: 'random', commit: 'after', dlt: false };
const mkPart = (): Part => ({ keys: [], committed: 0, pos: 0, inflight: 0, owner: -1, poison: [], tries: 0 });

function assign(s: S): S {
  const parts = s.parts.map((p) => ({ ...p, owner: -1 }));
  if (s.consumers.length) parts.forEach((p, i) => (p.owner = s.consumers[i % s.consumers.length].id));
  return { ...s, parts };
}
function rebalance(s0: S, why: string): S {
  // everyone restarts from the last committed offset
  let s = assign({ ...s0, paused: 2, rebalances: s0.rebalances + 1 });
  s = { ...s, parts: s.parts.map((p) => ({ ...p, pos: p.committed, inflight: 0, tries: 0 })) };
  return addLog(s, 'warn', `Rebalance (${why}): consumption paused, partitions reassigned, positions reset to committed offsets`);
}
const init = (cfg: Cfg = DEF): S =>
  assign({
    tick: 0,
    log: [],
    cfg,
    parts: Array.from({ length: 4 }, mkPart),
    consumers: [
      { id: 1, rate: 4 },
      { id: 2, rate: 4 },
    ],
    nextCid: 3,
    paused: 0,
    rebalances: 0,
    processed: 0,
    dupes: 0,
    lost: 0,
    dlt: 0,
    orderingBreaks: 0,
    rr: 0,
    sinceCommit: 0,
    pendingDupes: {},
  });

function produce(s: S, n: number, poison = false): S {
  const parts = s.parts.map((p) => ({ ...p, keys: [...p.keys], poison: [...p.poison] }));
  let rr = s.rr;
  for (let i = 0; i < n; i++) {
    const key = s.cfg.keyMode === 'none' ? '' : s.cfg.keyMode === 'hot' && Math.random() < 0.7 ? 'user-1' : KEYS[rand(KEYS.length)];
    const pi = key ? hashKey(key) % parts.length : rr++ % parts.length;
    if (poison && i === 0) parts[pi].poison.push(parts[pi].keys.length);
    parts[pi].keys.push(key);
  }
  return { ...s, parts, rr };
}

function step(s0: S): S {
  let s = produce({ ...s0, tick: s0.tick + 1 }, s0.cfg.rate);
  const c = s.cfg;
  if (s.paused > 0) {
    s.paused -= 1;
    return s;
  }
  const parts = s.parts.map((p) => ({ ...p }));
  const pending = { ...s.pendingDupes };
  for (const con of s.consumers) {
    const mine = parts.map((p, i) => (p.owner === con.id ? i : -1)).filter((i) => i >= 0);
    let budget = con.rate;
    for (const pi of mine) {
      const p = parts[pi];
      if (c.commit === 'before') {
        // poll → commit immediately → process the batch over the next ticks
        if (p.inflight > 0) {
          const n = Math.min(budget, p.inflight);
          p.inflight -= n;
          s.processed += n;
          budget -= n;
        }
        if (p.inflight === 0 && p.pos < p.keys.length) {
          const n = Math.min(con.rate * 2, p.keys.length - p.pos);
          const skipped = p.poison.filter((o) => o >= p.pos && o < p.pos + n);
          if (skipped.length) {
            p.poison = p.poison.filter((o) => !skipped.includes(o));
            s.lost += skipped.length;
            s = addLog(s, 'err', `P${pi}: poison record failed, but its offset was already committed → silently skipped (lost)`);
          }
          p.pos += n;
          p.committed = p.pos;
          p.inflight = n - skipped.length;
        }
        continue;
      }
      while (budget > 0 && p.pos < p.keys.length) {
        const off = p.pos;
        if (p.poison.includes(off)) {
          p.tries += 1;
          if (c.dlt && p.tries >= 3) {
            s.dlt += 1;
            p.poison = p.poison.filter((x) => x !== off);
            p.pos += 1;
            p.tries = 0;
            s = addLog(s, 'warn', `P${pi} offset ${off}: failed 3× → published to orders.DLT, partition continues`);
          } else {
            if (p.tries === 1 || p.tries % 6 === 0) s = addLog(s, 'err', `P${pi} offset ${off}: deserialization/processing fails (attempt ${p.tries}) — partition is BLOCKED behind it`);
            budget = 0;
          }
          break;
        }
        p.pos += 1;
        budget -= 1;
        s.processed += 1;
        if (pending[pi] && pending[pi] > 0) {
          pending[pi] -= 1;
          s.dupes += 1;
        }
      }
    }
  }
  s.sinceCommit += 1;
  if (c.commit === 'after' && s.sinceCommit >= 3) {
    s.sinceCommit = 0;
    parts.forEach((p) => (p.committed = p.pos));
  }
  return { ...s, parts, pendingDupes: pending };
}

export default function KafkaLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const runWith = (p: Partial<Cfg>, after?: (x: S) => S, delay = 0) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => {
      sim.setRunning(true);
      if (after) setTimeout(() => setState(after), delay);
    }, 50);
  };

  const crash = (x: S, id: number): S => {
    const owned = x.parts.map((p, i) => (p.owner === id ? i : -1)).filter((i) => i >= 0);
    let dupes = 0;
    let lost = 0;
    const pending = { ...x.pendingDupes };
    owned.forEach((i) => {
      const p = x.parts[i];
      if (x.cfg.commit === 'after') {
        const d = p.pos - p.committed;
        dupes += d;
        pending[i] = (pending[i] ?? 0) + d;
      } else lost += p.inflight;
    });
    let y: S = { ...x, consumers: x.consumers.filter((k) => k.id !== id), lost: x.lost + lost, pendingDupes: pending };
    y = addLog(
      y,
      'err',
      x.cfg.commit === 'after'
        ? `💥 c${id} crashed: ${dupes} processed-but-uncommitted records will be processed AGAIN by the next owner (at-least-once)`
        : `💥 c${id} crashed: ${lost} fetched records were already committed but never processed → LOST (at-most-once)`,
    );
    return rebalance(y, `c${id} left`);
  };
  const addConsumer = (x: S) => rebalance({ ...x, consumers: [...x.consumers, { id: x.nextCid, rate: 4 }], nextCid: x.nextCid + 1 }, `c${x.nextCid} joined`);
  const addPartition = (x: S): S => {
    // which keys with unconsumed records now map to a different partition?
    const n = x.parts.length;
    const moved = new Set<string>();
    x.parts.forEach((p) => {
      for (let o = p.committed; o < p.keys.length; o++) {
        const k = p.keys[o];
        if (k && hashKey(k) % (n + 1) !== hashKey(k) % n) moved.add(k);
      }
    });
    let y = rebalance({ ...x, parts: [...x.parts, mkPart()], orderingBreaks: x.orderingBreaks + moved.size }, 'partition added');
    y = addLog(y, moved.size ? 'err' : 'info', `Partitions ${n} → ${n + 1}: hash(key) % N changed for ${moved.size} keys that still have unconsumed records → their new events may be processed BEFORE older ones`);
    return y;
  };

  const lag = s.parts.reduce((a, p) => a + (p.keys.length - p.committed), 0);
  const idle = s.consumers.filter((k) => !s.parts.some((p) => p.owner === k.id)).length;
  const produced = s.parts.reduce((a, p) => a + p.keys.length, 0);
  const maxLen = Math.max(50, ...s.parts.map((p) => p.keys.length));

  const scenarios: Scenario[] = [
    { id: 'basics', label: 'Keys → partitions → consumer group', tag: 'basics', note: 'Same key → same partition → ordered. Each partition is owned by exactly one consumer in the group.', run: () => runWith({}) },
    { id: 'hot', label: 'Hot key → hot partition', tag: 'scale', note: '70% of events carry user-1, so one partition gets most of the traffic and its lag grows while other consumers idle. More consumers can’t fix it.', run: () => runWith({ keyMode: 'hot' }) },
    {
      id: 'idle',
      label: 'More consumers than partitions',
      tag: 'scale',
      note: 'Partitions cap a group’s parallelism: the 5th and 6th consumers get nothing to do.',
      run: () => runWith({}, (x) => [3, 4, 5, 6].reduce((y) => addConsumer(y), x), 300),
    },
    { id: 'crash-after', label: 'Consumer crash, commit after processing', tag: 'failure', note: 'Work processed since the last commit is redelivered to the new owner: duplicates. Make consumers idempotent.', run: () => runWith({ commit: 'after' }, (x) => crash(x, 1), 2200) },
    { id: 'crash-before', label: 'Consumer crash, commit before processing', tag: 'failure', note: 'Offsets were committed on fetch, so the in-flight batch is never processed by anyone: silent data loss.', run: () => runWith({ commit: 'before' }, (x) => crash(x, 1), 2200) },
    { id: 'poison', label: 'Poison message blocks a partition', tag: 'failure', note: 'A record that always fails stops its partition: lag grows forever while others flow.', run: () => runWith({ dlt: false }, (x) => addLog(produce(x, 1, true), 'warn', '☠ poison record produced'), 800) },
    { id: 'poison-dlt', label: 'Poison message + dead-letter topic', tag: 'fix', note: 'After bounded retries the record goes to orders.DLT and the partition keeps moving. Alert on DLT traffic.', run: () => runWith({ dlt: true }, (x) => addLog(produce(x, 1, true), 'warn', '☠ poison record produced'), 800) },
    { id: 'repartition', label: 'Add a partition to a keyed topic', tag: 'gotcha', note: 'hash(key) % N changes, so new events for a key can land on a different partition than its older, unconsumed events.', run: () => runWith({ rate: 20 }, (x) => addPartition(x), 1500) },
  ];

  return (
    <Playground
      id="kafka"
      title="Kafka playground"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'produced', value: fmt(produced) },
        { label: 'processed', value: fmt(s.processed) },
        { label: 'total lag', value: fmt(lag), tone: lag > 150 ? 'bad' : lag > 50 ? 'warn' : 'ok' },
        { label: 'duplicates', value: s.dupes, tone: s.dupes ? 'warn' : 'ok' },
        { label: 'lost', value: s.lost, tone: s.lost ? 'bad' : 'ok' },
        { label: 'DLT', value: s.dlt, tone: s.dlt ? 'warn' : '' },
        { label: 'idle consumers', value: idle, tone: idle ? 'warn' : '' },
        { label: 'rebalances', value: s.rebalances },
        { label: 'ordering breaks', value: s.orderingBreaks, tone: s.orderingBreaks ? 'bad' : 'ok' },
      ]}
      stage={
        <div className="vz-box">
          <div className="vz-box-title">
            <span>topic orders · {s.parts.length} partitions · group billing</span>
            {s.paused > 0 && <span className="vz-status warn vz-pulse">⏸ rebalancing</span>}
          </div>
          {s.parts.map((p, i) => {
            const end = p.keys.length;
            const plag = end - p.committed;
            const stuck = p.poison.includes(p.pos);
            return (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '44px 1fr 120px', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <b className="vz-mono">P{i}</b>
                <div style={{ position: 'relative', height: 22, background: 'var(--bg-soft)', border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
                  <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${(p.committed / maxLen) * 100}%`, background: 'color-mix(in srgb, var(--pg-ok) 45%, transparent)' }} />
                  <span style={{ position: 'absolute', left: `${(p.committed / maxLen) * 100}%`, top: 0, bottom: 0, width: `${(Math.max(0, p.pos - p.committed) / maxLen) * 100}%`, background: 'color-mix(in srgb, var(--pg-info) 45%, transparent)' }} />
                  <span style={{ position: 'absolute', left: `${(p.pos / maxLen) * 100}%`, top: 0, bottom: 0, width: `${(Math.max(0, end - p.pos) / maxLen) * 100}%`, background: plag > 60 ? 'color-mix(in srgb, var(--pg-bad) 40%, transparent)' : 'color-mix(in srgb, var(--pg-warn) 35%, transparent)' }} />
                  {p.poison.map((o) => (
                    <span key={o} title="poison record" style={{ position: 'absolute', left: `calc(${(o / maxLen) * 100}% - 4px)`, top: 2, fontSize: 12 }}>
                      ☠
                    </span>
                  ))}
                  <span style={{ position: 'absolute', right: 6, top: 2, fontSize: 10, color: 'var(--text-muted)' }}>end {end}</span>
                </div>
                <span className="vz-flex" style={{ gap: 4 }}>
                  <span className={`vz-cell ${p.owner < 0 ? 'bad' : 'on'}`}>{p.owner < 0 ? 'unowned' : `c${p.owner}`}</span>
                  <span className={`vz-cell ${stuck ? 'bad' : plag > 60 ? 'warn' : ''}`}>lag {plag}</span>
                </span>
              </div>
            );
          })}
          <div className="vz-muted" style={{ margin: '10px 0 4px' }}>
            consumers
          </div>
          <div className="vz-flex">
            {s.consumers.map((k) => {
              const owns = s.parts.map((p, i) => (p.owner === k.id ? `P${i}` : '')).filter(Boolean);
              return (
                <span key={k.id} className={`vz-cell ${owns.length ? 'on' : 'ghost'}`} style={{ height: 'auto', padding: '4px 8px', gap: 6, display: 'inline-flex' }}>
                  c{k.id} {owns.length ? `← ${owns.join(',')}` : 'idle'}
                  <button type="button" className="pg-btn danger" style={{ padding: '0 5px' }} title="crash (no commit)" onClick={() => setState((x) => crash(x, k.id))}>
                    💥
                  </button>
                </span>
              );
            })}
            {s.consumers.length === 0 && <span className="vz-status bad">no consumers: lag grows</span>}
          </div>
          <div className="vz-legend" style={{ marginTop: 10 }}>
            <span>
              <i style={{ background: 'color-mix(in srgb, var(--pg-ok) 45%, transparent)' }} />
              committed
            </span>
            <span>
              <i style={{ background: 'color-mix(in srgb, var(--pg-info) 45%, transparent)' }} />
              processed, not yet committed
            </span>
            <span>
              <i style={{ background: 'color-mix(in srgb, var(--pg-warn) 45%, transparent)' }} />
              not yet consumed (lag)
            </span>
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Producer">
            <Slider label="rate" value={c.rate} min={0} max={40} unit=" msgs/tick" onChange={(v) => setCfg({ rate: v })} />
            <Row label="key">
              <Seg value={c.keyMode} options={['random', 'hot', 'none'] as const} labels={{ random: 'random', hot: 'hot key', none: 'no key' }} onChange={(v) => setCfg({ keyMode: v })} />
            </Row>
            <span className="vz-flex">
              <Btn onClick={() => setState((x) => produce(x, 200))}>+200 msgs</Btn>
              <Btn kind="danger" onClick={() => setState((x) => addLog(produce(x, 1, true), 'warn', '☠ poison record produced'))}>
                ☠ poison
              </Btn>
            </span>
          </Group>
          <Group title="Consumer group">
            <Row label="commit">
              <Seg value={c.commit} options={['after', 'before'] as const} labels={{ after: 'after processing', before: 'on fetch' }} onChange={(v) => setCfg({ commit: v })} />
            </Row>
            <Toggle label="dead-letter topic after 3 failures" checked={c.dlt} onChange={(v) => setCfg({ dlt: v })} />
            <span className="vz-flex">
              <Btn onClick={() => setState(addConsumer)}>+ consumer</Btn>
              <Btn onClick={() => setState(addPartition)}>+ partition</Btn>
            </span>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
