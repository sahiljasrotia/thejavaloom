import { Btn, Group, Playground, Row, Slider, Spark, Toggle, addLog, fmt, useSim, type Scenario, type SimBase } from '../kit';

interface Cfg {
  rate: number; // messages per second
  consumers: number;
  proc: number; // average processing time, s
  visibility: number; // s
  poisonPct: number;
  dlq: boolean;
  maxReceive: number;
  heartbeat: boolean; // extend visibility while processing
  idempotent: boolean;
}
const DEF: Cfg = { rate: 1.2, consumers: 5, proc: 3, visibility: 30, poisonPct: 0, dlq: true, maxReceive: 4, heartbeat: false, idempotent: false };

interface Msg {
  id: number;
  sent: number;
  visibleAt: number;
  receives: number;
  poison: boolean;
  holder: number | null; // consumer currently believed to hold it
}
interface Consumer {
  id: number;
  msg: number | null;
  started: number;
  doneAt: number;
}
interface S extends SimBase {
  cfg: Cfg;
  queue: Msg[];
  consumers: Consumer[];
  done: Map<number, number>; // message id → times processed
  dlqCount: number;
  processed: number;
  dups: number;
  dupsSkipped: number;
  wasted: number; // consumer-seconds spent on poison retries
  carry: number;
  nextId: number;
  depthHist: number[];
  ageHist: number[];
}
const mkConsumers = (n: number, prev: Consumer[] = []): Consumer[] => Array.from({ length: n }, (_, i) => prev[i] ?? { id: i + 1, msg: null, started: 0, doneAt: 0 });
const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  queue: [],
  consumers: mkConsumers(cfg.consumers),
  done: new Map(),
  dlqCount: 0,
  processed: 0,
  dups: 0,
  dupsSkipped: 0,
  wasted: 0,
  carry: 0,
  nextId: 1,
  depthHist: [],
  ageHist: [],
});

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, queue: s0.queue.map((m) => ({ ...m })), consumers: s0.consumers.map((c) => ({ ...c })), done: new Map(s0.done) };
  const c = s.cfg;
  const now = s.tick;

  // 1. producers
  s.carry += c.rate;
  while (s.carry >= 1) {
    s.carry -= 1;
    s.queue.push({ id: s.nextId++, sent: now, visibleAt: now, receives: 0, poison: Math.random() * 100 < c.poisonPct, holder: null });
  }

  // 2. heartbeat: consumers extend visibility of the message they are working on
  if (c.heartbeat)
    for (const k of s.consumers) {
      const m = k.msg != null ? s.queue.find((x) => x.id === k.msg && x.holder === k.id) : undefined;
      if (m && m.visibleAt - now < c.visibility / 2) m.visibleAt = now + c.visibility;
    }

  // 3. visibility timeouts expire → message visible again (the old consumer may still be working!)
  for (const m of s.queue) {
    if (m.holder != null && m.visibleAt <= now) {
      const stillWorking = s.consumers.some((k) => k.msg === m.id && k.id === m.holder);
      if (stillWorking && !m.poison) s = addLog(s, 'warn', `msg #${m.id}: visibility timeout (${c.visibility}s) expired while consumer ${m.holder} is still processing → visible again`);
      m.holder = null;
    }
  }

  // 4. consumers finish
  for (const k of s.consumers) {
    if (k.msg == null || k.doneAt > now) continue;
    const id = k.msg;
    const m = s.queue.find((x) => x.id === id);
    k.msg = null;
    if (m?.poison) {
      s.wasted += now - k.started;
      continue; // processing failed, no delete: it stays hidden until the visibility timeout, then comes back
    }
    const times = (s.done.get(id) ?? 0) + 1;
    s.done.set(id, times);
    if (times > 1) {
      if (c.idempotent) {
        s.dupsSkipped++;
        s = addLog(s, 'ok', `msg #${id}: consumer ${k.id} sees it was already processed (conditional write) → skipped, deleted`);
      } else {
        s.dups++;
        s = addLog(s, 'err', `msg #${id}: processed AGAIN by consumer ${k.id} → e.g. customer charged twice`);
      }
    } else s.processed++;
    // DeleteMessage (receipt handle may be stale if someone else re-received it, but here it goes)
    s.queue = s.queue.filter((x) => x.id !== id || (x.holder != null && x.holder !== k.id));
  }

  // 5. free consumers receive the oldest visible messages
  for (const k of s.consumers) {
    if (k.msg != null) continue;
    let m: Msg | undefined;
    while ((m = s.queue.find((x) => x.holder == null && x.visibleAt <= now))) {
      if (c.dlq && m.receives >= c.maxReceive) {
        const mm = m;
        s.queue = s.queue.filter((x) => x !== mm);
        s.dlqCount++;
        s = addLog(s, 'warn', `msg #${mm.id}: received ${mm.receives}× (maxReceiveCount ${c.maxReceive}) → moved to DLQ${mm.poison ? ' (poison message)' : ''}`);
        continue;
      }
      break;
    }
    if (!m) break;
    m.receives++;
    m.holder = k.id;
    m.visibleAt = now + c.visibility;
    k.msg = m.id;
    k.started = now;
    const dur = m.poison ? Math.max(1, Math.round(c.proc * 0.3)) : Math.max(1, Math.round(c.proc * (0.5 + Math.random() * 1.0)));
    k.doneAt = now + dur;
    if (m.poison && m.receives > 1 && (!c.dlq || m.receives % 3 === 0)) s = addLog(s, 'err', `msg #${m.id}: poison message received for the ${m.receives}th time — it fails every time${c.dlq ? '' : ', no DLQ to stop it'}`);
  }

  const visible = s.queue.filter((x) => x.holder == null).length;
  const oldest = s.queue.length ? now - Math.min(...s.queue.map((x) => x.sent)) : 0;
  s.depthHist = [...s.depthHist, visible].slice(-60);
  s.ageHist = [...s.ageHist, oldest].slice(-60);
  return s;
}

export default function SqsLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p }, consumers: p.consumers ? mkConsumers(p.consumers, x.consumers) : x.consumers }));
  const spike = () =>
    setState((x) => {
      const q = [...x.queue];
      for (let i = 0; i < 80; i++) q.push({ id: x.nextId + i, sent: x.tick, visibleAt: x.tick, receives: 0, poison: false, holder: null });
      return addLog({ ...x, queue: q, nextId: x.nextId + 80 }, 'info', 'Traffic spike: 80 messages published at once');
    });
  const runWith = (p: Partial<Cfg>, then?: () => void) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => {
      then?.();
      sim.setSpeed(4);
      sim.setRunning(true);
    }, 60);
  };

  const visible = s.queue.filter((x) => x.holder == null);
  const inFlight = s.queue.filter((x) => x.holder != null);
  const age = s.ageHist[s.ageHist.length - 1] ?? 0;
  const busy = s.consumers.filter((k) => k.msg != null).length;

  const scenarios: Scenario[] = [
    { id: 'healthy', label: 'Healthy: processing ≪ visibility timeout', tag: 'basics', note: '5 consumers, ~3 s per message, 30 s visibility timeout. Messages are received, processed and deleted; the queue stays near empty.', run: () => runWith({}) },
    {
      id: 'slow',
      label: 'Processing slower than the visibility timeout',
      tag: 'failure',
      note: 'Messages take 15–45 s but become visible again after 30 s. A second consumer receives a message the first is still working on — duplicates appear.',
      run: () => runWith({ proc: 30, consumers: 8, rate: 0.22 }),
    },
    { id: 'heartbeat', label: 'Fix: extend visibility while working', tag: 'fix', note: 'The consumer calls ChangeMessageVisibility as it goes (a heartbeat), so the message stays hidden for as long as it is being processed.', run: () => runWith({ proc: 30, consumers: 8, rate: 0.22, heartbeat: true }) },
    { id: 'idem', label: 'Defence in depth: idempotent consumer', tag: 'fix', note: 'Even with the short timeout, a conditional write on the message/business key turns the second processing into a harmless no-op.', run: () => runWith({ proc: 30, consumers: 8, rate: 0.22, idempotent: true }) },
    {
      id: 'poison',
      label: 'Poison messages, no DLQ',
      tag: 'failure',
      note: '8% of messages always fail. Without a DLQ they come back after every visibility timeout, forever, stealing consumer time until retention expires.',
      run: () => runWith({ poisonPct: 8, dlq: false, visibility: 10, rate: 1.5 }),
    },
    { id: 'dlq', label: 'Poison messages with a DLQ (maxReceiveCount 3)', tag: 'fix', note: 'After 3 failed receives the message moves to the DLQ. Alarm on DLQ depth, fix the bug, then redrive.', run: () => runWith({ poisonPct: 8, dlq: true, maxReceive: 3, visibility: 10, rate: 1.5 }) },
    { id: 'spike', label: 'Traffic spike with 2 consumers', tag: 'basics', note: 'The queue absorbs the burst — that’s its job. Watch the age of the oldest message, then add consumers to drain the backlog.', run: () => runWith({ consumers: 2 }, spike) },
  ];

  const shown = s.queue.slice(0, 90);
  return (
    <Playground
      id="sqs-visibility"
      title="SQS visibility timeout"
      sim={{ ...sim, tick: s.tick, tickLabel: 'second' }}
      metrics={[
        { label: 'visible', value: visible.length, tone: visible.length > 40 ? 'warn' : '' },
        { label: 'in flight', value: inFlight.length },
        { label: 'oldest message age', value: `${age} s`, tone: age > 120 ? 'bad' : age > 45 ? 'warn' : 'ok' },
        { label: 'processed', value: fmt(s.processed), tone: 'ok' },
        { label: 'processed twice', value: s.dups, tone: s.dups ? 'bad' : 'ok' },
        { label: 'duplicates skipped', value: s.dupsSkipped, tone: s.dupsSkipped ? 'warn' : '' },
        { label: 'in DLQ', value: s.dlqCount, tone: s.dlqCount ? 'warn' : '' },
        { label: 'consumer time on poison', value: `${fmt(s.wasted)} s`, tone: s.wasted > 60 ? 'bad' : s.wasted ? 'warn' : '' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Queue · {s.queue.length} messages</span>
              <span className="vz-muted">visibility timeout {c.visibility} s</span>
            </div>
            <div className="vz-flex" style={{ gap: 3, minHeight: 28 }}>
              {shown.length === 0 && <span className="vz-muted">Empty — press ▶ Run.</span>}
              {shown.map((m) => (
                <span
                  key={m.id}
                  className={`vz-cell ${m.holder != null ? 'warn' : 'info'}`}
                  title={`#${m.id} · received ${m.receives}×${m.poison ? ' · poison' : ''}`}
                  style={{ minWidth: 22, height: 22, fontSize: '0.6rem', fontWeight: 700, padding: 0, ...(m.poison ? { borderColor: 'var(--pg-bad)', borderWidth: 2, color: 'var(--pg-bad)' } : {}) }}
                >
                  {m.poison ? '☠' : m.receives > 1 ? `×${m.receives}` : ''}
                </span>
              ))}
              {s.queue.length > shown.length && <span className="vz-muted">+{s.queue.length - shown.length}</span>}
            </div>
            <div className="vz-legend" style={{ marginTop: 8 }}>
              <span>
                <i style={{ background: 'var(--pg-info)' }} />
                visible
              </span>
              <span>
                <i style={{ background: 'var(--pg-warn)' }} />
                in flight (hidden)
              </span>
              <span>×n = received n times · ☠ = always fails</span>
            </div>
          </div>
          <div className="vz-box" style={{ marginTop: 10 }}>
            <div className="vz-box-title">
              <span>
                Consumers · {busy}/{s.consumers.length} busy
              </span>
              <span className="vz-muted">bar = processing · red line = message becomes visible again</span>
            </div>
            <div style={{ display: 'grid', gap: 5 }}>
              {s.consumers.map((k) => {
                const m = k.msg != null ? s.queue.find((x) => x.id === k.msg) : undefined;
                const span = Math.max(c.visibility * 1.6, k.doneAt - k.started, 1);
                const prog = k.msg != null ? Math.min(1, (s.tick - k.started) / span) : 0;
                const total = k.msg != null ? Math.min(1, (k.doneAt - k.started) / span) : 0;
                const vis = m && m.holder === k.id ? Math.min(1, (m.visibleAt - k.started) / span) : null;
                const lostIt = k.msg != null && (!m || m.holder !== k.id);
                return (
                  <div key={k.id} style={{ display: 'grid', gridTemplateColumns: '92px minmax(0,1fr)', gap: 6, alignItems: 'center' }}>
                    <span className="vz-mono" style={{ fontSize: '0.7rem' }}>
                      consumer {k.id}
                      {k.msg != null ? ` · #${k.msg}` : ''}
                    </span>
                    <div style={{ position: 'relative', height: 16, background: 'var(--bg-soft)', borderRadius: 4 }}>
                      {k.msg != null && <div style={{ position: 'absolute', left: 0, width: `${total * 100}%`, top: 3, bottom: 3, borderRadius: 3, border: '1px dashed var(--border-strong)' }} />}
                      {k.msg != null && <div style={{ position: 'absolute', left: 0, width: `${prog * 100}%`, top: 3, bottom: 3, borderRadius: 3, background: lostIt ? 'var(--pg-bad)' : m?.poison ? 'color-mix(in srgb, var(--pg-bad) 55%, transparent)' : 'var(--pg-ok)', opacity: 0.75 }} />}
                      {vis != null && <div style={{ position: 'absolute', left: `${vis * 100}%`, top: 0, bottom: 0, width: 2, background: 'var(--pg-bad)' }} />}
                      {lostIt && <span style={{ position: 'absolute', right: 4, top: 0, fontSize: '0.6rem', color: 'var(--pg-bad)', fontWeight: 700 }}>visible again — someone else may take it</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="vz-grid-2" style={{ marginTop: 10 }}>
            <Spark label="visible messages" data={s.depthHist} color="#3e9bff" />
            <Spark label="age of oldest message (s)" data={s.ageHist} color={(v) => (v > 120 ? '#e5484d' : v > 45 ? '#f5a524' : '#6db33f')} />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Consumers">
            <Slider label="consumers" value={c.consumers} min={1} max={10} onChange={(v) => setCfg({ consumers: v })} />
            <Slider label="avg processing" value={c.proc} min={1} max={60} unit=" s" onChange={(v) => setCfg({ proc: v })} />
            <Toggle label="extend visibility while working" checked={c.heartbeat} onChange={(v) => setCfg({ heartbeat: v })} />
            <Toggle label="idempotent (conditional write)" checked={c.idempotent} onChange={(v) => setCfg({ idempotent: v })} />
          </Group>
          <Group title="Queue">
            <Slider label="visibility timeout" value={c.visibility} min={5} max={120} step={5} unit=" s" onChange={(v) => setCfg({ visibility: v })} />
            <Toggle label="dead-letter queue" checked={c.dlq} onChange={(v) => setCfg({ dlq: v })} />
            {c.dlq && <Slider label="maxReceiveCount" value={c.maxReceive} min={1} max={10} onChange={(v) => setCfg({ maxReceive: v })} />}
          </Group>
          <Group title="Producers">
            <Slider label="messages" value={c.rate} min={0} max={4} step={0.05} unit="/s" onChange={(v) => setCfg({ rate: v })} />
            <Slider label="poison messages" value={c.poisonPct} min={0} max={20} unit="%" onChange={(v) => setCfg({ poisonPct: v })} />
            <Row label="">
              <Btn onClick={spike}>📈 Spike: +80 messages</Btn>
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
