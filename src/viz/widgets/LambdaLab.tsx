import { useEffect, useRef, useState } from 'react';
import { Btn, Group, Playground, Row, Seg, Toggle, fmt, type LogEntry, type Scenario } from '../kit';

/* Lambda cold starts, told as a story you can drive with three buttons.
   Every request needs a container. A free, warm container answers in ~50 ms; if none is free,
   Lambda must create one first (the cold start). Times are illustrative for a Spring Boot function at 1 GB. */

type Mode = 'jvm' | 'snap' | 'native';
type PhaseKind = 'boot' | 'init' | 'first' | 'restore' | 'handle';
interface Phase {
  kind: PhaseKind;
  from: number;
  to: number;
}
interface Container {
  id: number;
  busyUntil: number; // relative to the current batch start
  provisioned: boolean;
  cold: boolean; // created in the current batch
}
interface Req {
  id: number;
  container: number;
  cold: boolean;
  phases: Phase[];
}
interface S {
  mode: Mode;
  provisioned: boolean;
  containers: Container[];
  nextContainer: number;
  batch: Req[];
  nextReq: number;
  coldTotal: number;
  warmTotal: number;
  last: number | null; // ms the last request in the batch took
  explain: { title: string; text: string; tone: 'ok' | 'warn' | 'bad' | 'info' };
  log: { level: LogEntry['level']; text: string }[];
}

const PHASES: Record<PhaseKind, { label: string; color: string }> = {
  boot: { label: 'start micro-VM + JVM', color: '#8a94a3' },
  restore: { label: 'restore snapshot', color: '#3e9bff' },
  init: { label: 'start Spring', color: '#e5484d' },
  first: { label: 'first request (slow: JIT warm-up)', color: '#f5a524' },
  handle: { label: 'handle request', color: '#6db33f' },
};
const COLD: Record<Mode, [PhaseKind, number][]> = {
  jvm: [
    ['boot', 700],
    ['init', 3000],
    ['first', 600],
  ],
  snap: [
    ['restore', 450],
    ['first', 120],
  ],
  native: [
    ['boot', 150],
    ['init', 100],
    ['first', 30],
  ],
};
const WARM_MS: Record<Mode, number> = { jvm: 50, snap: 50, native: 40 };
const MODE_LABEL: Record<Mode, string> = { jvm: 'plain JVM', snap: 'SnapStart', native: 'native image' };
const PROVISIONED = 3;

const fresh = (mode: Mode = 'jvm', provisioned = false): S => ({
  mode,
  provisioned,
  containers: provisioned ? Array.from({ length: PROVISIONED }, (_, i) => ({ id: i + 1, busyUntil: 0, provisioned: true, cold: false })) : [],
  nextContainer: provisioned ? PROVISIONED + 1 : 1,
  batch: [],
  nextReq: 1,
  coldTotal: 0,
  warmTotal: 0,
  last: null,
  explain: provisioned
    ? { title: `${PROVISIONED} containers are already warm`, text: 'Provisioned concurrency keeps them initialised all day, so their first request is fast. You pay for them even when no request comes.', tone: 'info' }
    : { title: 'No containers yet', text: 'Lambda creates containers only when requests arrive. Press “Send 1 request” to see what happens to the very first one.', tone: 'info' },
  log: [],
});

const secs = (ms: number) => (ms >= 1000 ? `${fmt(ms / 1000, ms >= 10000 ? 0 : 1)} s` : `${fmt(ms)} ms`);

function send(s0: S, n: number): S {
  // a new batch: everything idle from before is free now (time has passed)
  const containers = s0.containers.map((c) => ({ ...c, busyUntil: 0, cold: false }));
  let nextContainer = s0.nextContainer;
  let nextReq = s0.nextReq;
  const batch: Req[] = [];
  const log: S['log'] = [];
  for (let i = 0; i < n; i++) {
    const arrive = i * 2; // a burst: requests arriving within a few milliseconds
    const free = containers.find((c) => c.busyUntil <= arrive);
    if (free) {
      const end = arrive + WARM_MS[s0.mode];
      free.busyUntil = end;
      batch.push({ id: nextReq, container: free.id, cold: false, phases: [{ kind: 'handle', from: arrive, to: end }] });
      log.push({ level: 'ok', text: `request ${nextReq} → container ${free.id} was free and warm → answered in ${secs(end - arrive)}` });
    } else {
      const c: Container = { id: nextContainer++, busyUntil: 0, provisioned: false, cold: true };
      let t = arrive;
      const phases = COLD[s0.mode].map(([kind, ms]) => {
        const p = { kind, from: t, to: t + ms };
        t += ms;
        return p;
      });
      c.busyUntil = t;
      containers.push(c);
      batch.push({ id: nextReq, container: c.id, cold: true, phases });
      log.push({ level: 'err', text: `request ${nextReq} → no free container → Lambda creates container ${c.id} (cold start) → answered in ${secs(t - arrive)}` });
    }
    nextReq++;
  }
  const cold = batch.filter((r) => r.cold).length;
  const warm = batch.length - cold;
  const coldTime = batch.find((r) => r.cold);
  const coldMs = coldTime ? coldTime.phases[coldTime.phases.length - 1].to - coldTime.phases[0].from : 0;
  const lastReq = batch[batch.length - 1];
  const last = lastReq.phases[lastReq.phases.length - 1].to - lastReq.phases[0].from;

  let explain: S['explain'];
  if (n === 1 && cold) {
    explain = {
      title: `Cold start: ${secs(coldMs)} for one request`,
      text:
        s0.mode === 'jvm'
          ? 'No container existed, so Lambda had to create one: start a tiny VM and the JVM, then start Spring (create every bean), then run the first request while the JIT compiler is still warming up. Only after all that does the user get an answer.'
          : s0.mode === 'snap'
            ? 'With SnapStart, Lambda restores a snapshot of a container that already started Spring, so the slow “start Spring” phase is skipped. Still a cold start, but a short one.'
            : 'A native image is already compiled machine code: no JVM to start and no JIT warm-up, so even a brand-new container answers quickly.',
      tone: s0.mode === 'jvm' ? 'bad' : 'warn',
    };
  } else if (n === 1) {
    explain = { title: `Warm: ${secs(last)}`, text: 'A container from the earlier request was still alive and idle, so Lambda reused it. No start-up at all — this is how most requests are served when traffic is steady.', tone: 'ok' };
  } else if (cold === 0) {
    explain = { title: `All ${n} requests warm`, text: `There were enough warm containers for every request, so all ${n} answered in about ${secs(WARM_MS[s0.mode])}.`, tone: 'ok' };
  } else {
    explain = {
      title: `${cold} of ${n} requests hit a cold start`,
      text: `A container handles one request at a time. ${warm ? `${warm} request${warm > 1 ? 's' : ''} found a free warm container; the` : 'The'} other ${cold} arrived while every container was busy, so Lambda created ${cold} new container${cold > 1 ? 's' : ''} and each of those users waited ${secs(coldMs)}.${s0.mode === 'jvm' ? ' Bursts are where cold starts hurt most.' : ` With ${MODE_LABEL[s0.mode]} that’s short — the plain JVM takes about 4.3 s for the same thing.`}`,
      tone: s0.mode === 'jvm' ? 'bad' : 'warn',
    };
  }
  return { ...s0, containers, nextContainer, nextReq, batch, coldTotal: s0.coldTotal + cold, warmTotal: s0.warmTotal + warm, last, explain, log: [...s0.log, ...log] };
}

function wait15(s: S): S {
  const kept = s.containers.filter((c) => c.provisioned);
  const removed = s.containers.length - kept.length;
  return {
    ...s,
    containers: kept.map((c) => ({ ...c, busyUntil: 0, cold: false })),
    batch: [],
    explain: {
      title: removed ? `${removed} idle container${removed > 1 ? 's' : ''} removed` : 'Nothing to remove',
      text: kept.length
        ? `Lambda shuts down containers that sit idle for a while (the exact time isn’t documented; often minutes). The ${kept.length} provisioned containers stay warm because you pay to keep them.`
        : 'Lambda shuts down containers that sit idle for a while (the exact time isn’t documented; often minutes). The next request will be a cold start again — this is why low-traffic functions feel slow.',
      tone: 'info',
    },
    log: [...s.log, { level: 'info', text: `15 minutes with no traffic → ${removed} idle container${removed === 1 ? '' : 's'} shut down` }],
  };
}

function Timeline({ batch, play }: { batch: Req[]; play: number }) {
  if (!batch.length) return <p className="vz-muted" style={{ margin: 0 }}>Send a request to see its timeline.</p>;
  const max = Math.max(1000, ...batch.map((r) => r.phases[r.phases.length - 1].to)) * 1.03;
  const pct = (v: number) => `${(Math.min(v, play) / max) * 100}%`;
  return (
    <div style={{ display: 'grid', gap: 5 }}>
      {batch.map((r) => {
        const start = r.phases[0].from;
        const end = r.phases[r.phases.length - 1].to;
        const done = play >= end;
        return (
          <div key={r.id} className="lam-row">
            <span className="lam-label" style={{ fontSize: '0.74rem', lineHeight: 1.25 }}>
              <b>request {r.id}</b>
              <br />
              <span className="vz-muted">
                container {r.container} {r.cold ? '(new)' : '(warm)'}
              </span>
            </span>
            <div className="lam-bar" style={{ position: 'relative', height: 22, background: 'var(--bg-soft)', borderRadius: 5, overflow: 'hidden' }}>
              {r.phases.map((p, i) =>
                play > p.from ? (
                  <span
                    key={i}
                    className="vz-fit"
                    title={`${PHASES[p.kind].label}: ${secs(p.to - p.from)}`}
                    style={{
                      position: 'absolute',
                      left: pct(p.from),
                      width: `calc(${pct(p.to)} - ${pct(p.from)})`,
                      top: 0,
                      bottom: 0,
                      background: PHASES[p.kind].color,
                      color: '#0f1720',
                      fontSize: '0.64rem',
                      fontWeight: 700,
                      lineHeight: '22px',
                      paddingLeft: 5,
                      borderRight: '1px solid rgba(0,0,0,.2)',
                    }}
                  >
                    {PHASES[p.kind].label}
                  </span>
                ) : null,
              )}
            </div>
            <b className="lam-time" style={{ fontSize: '0.78rem', textAlign: 'right', color: done ? (r.cold ? 'var(--pg-bad)' : 'var(--pg-ok)') : 'var(--text-faint)' }}>{done ? secs(end - start) : '…'}</b>
          </div>
        );
      })}
      <div className="lam-row lam-axis" style={{ fontSize: '0.66rem', color: 'var(--text-faint)' }}>
        <span className="lam-label" />
        <span className="lam-bar" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>0 s</span>
          <span>{secs(max / 2)}</span>
          <span>{secs(max)}</span>
        </span>
        <span className="lam-time" />
      </div>
    </div>
  );
}

export default function LambdaLab() {
  const [s, setS] = useState<S>(() => fresh());
  const [play, setPlay] = useState(0); // animation playhead in simulated ms
  const raf = useRef(0);
  const batchMax = s.batch.length ? Math.max(...s.batch.map((r) => r.phases[r.phases.length - 1].to)) : 0;

  // animate each batch over ~2.5 s of real time (short warm batches over ~0.6 s)
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    if (!batchMax) return;
    const duration = batchMax > 1000 ? 2500 : 600;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      setPlay(k * batchMax * 1.03);
      if (k < 1) raf.current = requestAnimationFrame(tick);
    };
    setPlay(0);
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.batch, batchMax]);

  const run = (steps: ((x: S) => S)[], start: S) => setS(steps.reduce((acc, f) => f(acc), start));
  const scenarios: Scenario[] = [
    { id: 'first', label: 'The very first request', tag: 'basics', note: 'No container exists yet, so this request pays for the whole start-up: VM + JVM, then Spring, then a slow first request.', run: () => run([(x) => send(x, 1)], fresh('jvm')) },
    { id: 'second', label: '…then a second request', tag: 'basics', note: 'The container from the first request is still alive, so the second one is answered in ~50 ms.', run: () => run([(x) => send(x, 1), (x) => send(x, 1)], fresh('jvm')) },
    { id: 'burst', label: '10 requests at the same moment', tag: 'basics', note: 'One warm container can only take one request at a time, so 9 of the 10 trigger cold starts.', run: () => run([(x) => send(x, 1), (x) => send(x, 10)], fresh('jvm')) },
    { id: 'idle', label: 'Quiet for 15 minutes, then a request', tag: 'gotcha', note: 'Idle containers are shut down, so the next request is cold again.', run: () => run([(x) => send(x, 1), wait15, (x) => send(x, 1)], fresh('jvm')) },
    { id: 'snap', label: 'Fix: SnapStart', tag: 'fix', note: 'Cold starts still happen, but restoring a snapshot skips starting Spring: well under a second.', run: () => run([(x) => send(x, 10)], fresh('snap')) },
    { id: 'prov', label: 'Fix: keep 3 containers warm', tag: 'fix', note: 'Provisioned concurrency: 3 containers are always ready, so 3 requests of the burst are fast — the other 7 still cold-start.', run: () => run([(x) => send(x, 10)], fresh('jvm', true)) },
    { id: 'native', label: 'Fix: GraalVM native image', tag: 'fix', note: 'No JVM start and no JIT warm-up: a new container answers in about a quarter of a second.', run: () => run([(x) => send(x, 10)], fresh('native')) },
  ];

  const alive = s.containers.length;
  const busyNow = (c: Container) => s.batch.some((r) => r.container === c.id && play >= r.phases[0].from && play < r.phases[r.phases.length - 1].to);
  const bootingNow = (c: Container) => s.batch.some((r) => r.container === c.id && r.cold && play < r.phases[r.phases.length - 1].to);

  return (
    <Playground
      id="lambda-story"
      title="Lambda cold starts"
      showScenarioNote={false}
      metrics={[
        { label: 'last request took', value: s.last == null ? '—' : secs(s.last), tone: s.last == null ? '' : s.last > 1000 ? 'bad' : s.last > 200 ? 'warn' : 'ok' },
        { label: 'cold starts', value: s.coldTotal, tone: s.coldTotal ? 'bad' : '' },
        { label: 'warm requests', value: s.warmTotal, tone: s.warmTotal ? 'ok' : '' },
        { label: 'containers alive', value: alive },
      ]}
      stage={
        <>
          <div className={`pg-note`} style={{ borderColor: s.explain.tone === 'bad' ? 'var(--pg-bad)' : s.explain.tone === 'warn' ? 'var(--pg-warn)' : s.explain.tone === 'ok' ? 'var(--pg-ok)' : undefined }}>
            <b>{s.explain.title}</b>
            <span>{s.explain.text}</span>
          </div>

          <div className="vz-box" style={{ marginTop: 10 }}>
            <div className="vz-box-title">
              <span>Containers ({MODE_LABEL[s.mode]})</span>
              <span className="vz-muted">each one handles one request at a time</span>
            </div>
            <div className="vz-flex" style={{ gap: 8, minHeight: 58 }}>
              {!alive && <span className="vz-muted">none yet — Lambda creates them when requests arrive</span>}
              {s.containers.map((c) => {
                const booting = bootingNow(c);
                const busy = busyNow(c);
                const cls = booting ? 'warn' : busy ? 'info' : 'ok';
                return (
                  <div key={c.id} className={`vz-stage ${cls}`} style={{ flex: '0 0 auto', minWidth: 96, textAlign: 'center', padding: '6px 8px' }}>
                    <div style={{ fontSize: '1.3rem', lineHeight: 1 }}>📦</div>
                    <b style={{ fontSize: '0.74rem' }}>container {c.id}</b>
                    <small>{booting ? 'starting up…' : busy ? 'busy' : c.provisioned ? 'warm (provisioned)' : 'warm, idle'}</small>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="vz-box" style={{ marginTop: 10 }}>
            <div className="vz-box-title">
              <span>What each request waited for</span>
              <span className="vz-muted">illustrative times · Spring Boot · 1 GB</span>
            </div>
            <Timeline batch={s.batch} play={play} />
            <div className="vz-legend" style={{ marginTop: 8 }}>
              {(s.mode === 'snap' ? (['restore', 'first', 'handle'] as PhaseKind[]) : (['boot', 'init', 'first', 'handle'] as PhaseKind[])).map((k) => (
                <span key={k}>
                  <i style={{ background: PHASES[k].color }} />
                  {PHASES[k].label}
                </span>
              ))}
            </div>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Do something">
            <Row label="">
              <span className="vz-flex">
                <Btn kind="primary" onClick={() => setS((x) => send(x, 1))}>
                  Send 1 request
                </Btn>
                <Btn onClick={() => setS((x) => send(x, 10))}>Send 10 at once</Btn>
                <Btn onClick={() => setS(wait15)}>⏱ Wait 15 minutes</Btn>
              </span>
            </Row>
          </Group>
          <Group title="How the function starts">
            <Row label="start-up">
              <Seg value={s.mode} options={['jvm', 'snap', 'native'] as const} labels={MODE_LABEL} onChange={(m) => setS(fresh(m, m === 'snap' ? false : s.provisioned))} />
            </Row>
            <Toggle label={`keep ${PROVISIONED} containers warm (provisioned concurrency)`} checked={s.provisioned} onChange={(v) => setS(fresh(v && s.mode === 'snap' ? 'jvm' : s.mode, v))} />
            <span className="vz-muted" style={{ fontSize: '0.72rem' }}>
              SnapStart and provisioned concurrency can’t be combined. Changing these starts over.
            </span>
            <Row label="">
              <Btn kind="ghost" onClick={() => setS(fresh(s.mode, s.provisioned))}>
                ↺ Start over
              </Btn>
            </Row>
          </Group>
        </>
      }
      log={s.log.map((l, i) => ({ t: i + 1, level: l.level, text: l.text })).reverse()}
    />
  );
}
