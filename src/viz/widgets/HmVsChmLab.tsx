import { Btn, FitText, Group, Playground, Row, Seg, Slider, addLog, useSim, type Scenario, type SimBase } from '../kit';

/* The same keys go into a HashMap and a ConcurrentHashMap from several threads at once.
   One tick = every thread attempts its next step on each map. */

const COLORS = ['#3e9bff', '#6db33f', '#f5a524', '#a35cff'];
const LETTERS = 'abcdefgh';
const strHash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
};
const indexFor = (key: string, cap: number) => {
  const h = strHash(key);
  return (h ^ (h >>> 16)) & (cap - 1);
};

interface Cfg {
  threads: number;
  perThread: number;
  cap: number;
}
interface E {
  key: string;
  t: number;
}
type TStatus = { text: string; tone: 'ok' | 'warn' | 'bad' | 'info' };
interface HM {
  bins: E[][];
  cap: number;
  size: number; // the racy int field
  resizes: number;
  lost: E[];
  pos: number[];
  status: TStatus[];
  hl: number[];
  nullKey: boolean;
}
interface CHM {
  bins: E[][];
  cap: number;
  resizes: number;
  pos: number[];
  status: TStatus[];
  next: E[][] | null;
  moved: boolean[];
  transferIdx: number;
  casFails: number;
  lockWaits: number;
  helps: number;
  locked: Record<number, number>; // bin → thread holding its lock this tick
  cased: number[];
}
interface S extends SimBase {
  cfg: Cfg;
  keys: string[][]; // per thread
  hm: HM;
  chm: CHM;
}

/** Deterministic keys: on even steps threads 1 and 2 hit the same bin, so collisions always happen. */
function planKeys(c: Cfg): string[][] {
  const used = new Set<string>();
  const out: string[][] = Array.from({ length: c.threads }, () => []);
  for (let j = 0; j < c.perThread; j++)
    for (let t = 0; t < c.threads; t++) {
      const want = t < 2 && j % 2 === 0 && c.threads > 1 ? (j * 5 + 1) % c.cap : (j * 7 + t * 3 + 2) % c.cap;
      let n = 1;
      let key = '';
      for (;;) {
        key = `${LETTERS[t]}${n}`;
        if (!used.has(key) && indexFor(key, c.cap) === want) break;
        n++;
        if (n > 5000) {
          key = `${LETTERS[t]}${j}`;
          break;
        }
      }
      used.add(key);
      out[t].push(key);
    }
  return out;
}

const emptyBins = (n: number): E[][] => Array.from({ length: n }, () => []);
const init = (cfg: Cfg): S => ({
  tick: 0,
  log: [],
  cfg,
  keys: planKeys(cfg),
  hm: { bins: emptyBins(cfg.cap), cap: cfg.cap, size: 0, resizes: 0, lost: [], pos: Array(cfg.threads).fill(0), status: Array(cfg.threads).fill({ text: 'idle', tone: 'info' }), hl: [], nullKey: false },
  chm: { bins: emptyBins(cfg.cap), cap: cfg.cap, resizes: 0, pos: Array(cfg.threads).fill(0), status: Array(cfg.threads).fill({ text: 'idle', tone: 'info' }), next: null, moved: [], transferIdx: 0, casFails: 0, lockWaits: 0, helps: 0, locked: {}, cased: [] },
});
const shuffle = <T,>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
const rehash = (bins: E[][], cap: number) => {
  const out = emptyBins(cap);
  bins.flat().forEach((e) => out[indexFor(e.key, cap)].push(e));
  return out;
};

function stepHashMap(s0: S): S {
  let s = s0;
  const hm: HM = { ...s.hm, bins: s.hm.bins.map((b) => [...b]), pos: [...s.hm.pos], status: [...s.hm.status], lost: [...s.hm.lost], hl: [] };
  const groups = new Map<number, number[]>();
  const active: number[] = [];
  for (let t = 0; t < s.cfg.threads; t++) {
    if (hm.pos[t] >= s.keys[t].length) {
      hm.status[t] = { text: 'done', tone: 'info' };
      continue;
    }
    active.push(t);
    const i = indexFor(s.keys[t][hm.pos[t]], hm.cap);
    groups.set(i, [...(groups.get(i) ?? []), t]);
  }
  const insertedNow: E[] = [];
  for (const [i, ts] of groups) {
    // every thread reads the same bin head / tail and writes its own node: the last write wins
    const order = shuffle(ts);
    const winner = order[order.length - 1];
    for (const t of order) {
      const e = { key: s.keys[t][hm.pos[t]], t };
      if (t === winner) {
        hm.bins[i].push(e);
        insertedNow.push(e);
        hm.status[t] = { text: `put(${e.key}) → bin ${i}`, tone: 'ok' };
      } else {
        hm.lost.push(e);
        hm.status[t] = { text: `put(${e.key}) → bin ${i} — overwritten!`, tone: 'bad' };
      }
      hm.pos[t]++;
    }
    hm.hl.push(i);
    if (ts.length > 1) s = addLog(s, 'err', `HashMap: ${ts.map((t) => `T${t + 1}`).join(' and ')} wrote bin ${i} at the same moment → ${ts.length - 1} entr${ts.length > 2 ? 'ies' : 'y'} silently lost`);
    hm.size += ts.length; // size++ from every thread, even though only one node survived
  }
  if (hm.size > hm.cap * 0.75 && active.length) {
    const newCap = hm.cap * 2;
    if (active.length >= 2 && insertedNow.length >= 2) {
      // two threads resize at once; the last table published wins, the other's new entries are gone
      const victims = shuffle(insertedNow).slice(0, Math.max(1, Math.floor(insertedNow.length / 2)));
      victims.forEach((v) => {
        hm.bins = hm.bins.map((b) => b.filter((e) => e !== v));
        hm.lost.push(v);
      });
      s = addLog(s, 'err', `HashMap: ${active.length} threads resized ${hm.cap} → ${newCap} at once; the last table published wins → ${victims.map((v) => v.key).join(', ')} lost`);
    } else s = addLog(s, 'info', `HashMap: size ${hm.size} > ${hm.cap * 0.75} → resize ${hm.cap} → ${newCap} by one thread`);
    hm.bins = rehash(hm.bins, newCap);
    hm.cap = newCap;
    hm.resizes++;
  }
  return { ...s, hm };
}

function stepChm(s0: S): S {
  let s = s0;
  const c: CHM = { ...s.chm, bins: s.chm.bins.map((b) => [...b]), pos: [...s.chm.pos], status: [...s.chm.status], locked: {}, cased: [], moved: [...s.chm.moved], next: s.chm.next ? s.chm.next.map((b) => [...b]) : null };
  const active = Array.from({ length: s.cfg.threads }, (_, t) => t).filter((t) => c.pos[t] < s.keys[t].length);
  for (let t = 0; t < s.cfg.threads; t++) if (!active.includes(t)) c.status[t] = { text: 'done', tone: 'info' };

  if (c.next) {
    // cooperative transfer: every thread that shows up claims a stride of bins (2 here; ≥ 16 in the JDK)
    for (const t of shuffle(active)) {
      if (c.transferIdx <= 0) {
        c.status[t] = { text: 'transfer finished, retrying put', tone: 'info' };
        continue;
      }
      const hi = c.transferIdx - 1;
      const lo = Math.max(0, c.transferIdx - 2);
      for (let i = hi; i >= lo; i--) {
        c.bins[i].forEach((e) => c.next![indexFor(e.key, c.cap * 2)].push(e));
        c.moved[i] = true;
      }
      c.transferIdx = lo;
      c.helps++;
      c.status[t] = { text: `helping resize: moved bins ${lo}–${hi}`, tone: 'warn' };
    }
    s = addLog(s, 'warn', `CHM: ${active.length} thread${active.length > 1 ? 's' : ''} helping the transfer; ${c.transferIdx} bins left · readers of moved bins follow the ForwardingNode`);
    if (c.transferIdx <= 0) {
      c.bins = c.next;
      c.cap *= 2;
      c.next = null;
      c.moved = [];
      c.resizes++;
      s = addLog(s, 'ok', `CHM: transfer complete → table ${c.cap}, nothing lost`);
    }
    return { ...s, chm: c };
  }

  const groups = new Map<number, number[]>();
  for (const t of active) {
    const i = indexFor(s.keys[t][c.pos[t]], c.cap);
    groups.set(i, [...(groups.get(i) ?? []), t]);
  }
  let added = 0;
  for (const [i, ts] of groups) {
    const order = shuffle(ts);
    const empty = c.bins[i].length === 0;
    order.forEach((t, k) => {
      const key = s.keys[t][c.pos[t]];
      if (k === 0) {
        c.bins[i].push({ key, t });
        c.pos[t]++;
        added++;
        if (empty) {
          c.cased.push(i);
          c.status[t] = { text: `CAS ${key} into empty bin ${i} ✓`, tone: 'ok' };
        } else {
          c.locked[i] = t;
          c.status[t] = { text: `synchronized(bin ${i}) → append ${key}`, tone: 'ok' };
        }
      } else if (empty) {
        c.casFails++;
        c.status[t] = { text: `CAS on bin ${i} failed → retry`, tone: 'warn' };
      } else {
        c.lockWaits++;
        c.status[t] = { text: `waiting for bin ${i}'s lock`, tone: 'warn' };
      }
    });
    if (ts.length > 1) s = addLog(s, 'info', `CHM: ${ts.map((t) => `T${t + 1}`).join(' and ')} raced for bin ${i} → ${empty ? 'one CAS wins, the other retries' : 'one holds the bin lock, the other waits'}; nothing lost`);
  }
  const size = c.bins.reduce((a, b) => a + b.length, 0);
  if (added && size >= c.cap - (c.cap >>> 2)) {
    c.next = emptyBins(c.cap * 2);
    c.moved = Array(c.cap).fill(false);
    c.transferIdx = c.cap;
    s = addLog(s, 'warn', `CHM: size ${size} ≥ sizeCtl ${c.cap - (c.cap >>> 2)} → allocate nextTable(${c.cap * 2}); threads will share the transfer`);
  }
  return { ...s, chm: c };
}

function step(s0: S): S {
  const allDone = s0.hm.pos.every((p, t) => p >= s0.keys[t].length) && s0.chm.pos.every((p, t) => p >= s0.keys[t].length) && !s0.chm.next;
  if (allDone) return s0;
  return stepChm(stepHashMap({ ...s0, tick: s0.tick + 1 }));
}

function Table({ bins, cap, hl, locked, cased, moved }: { bins: E[][]; cap: number; hl?: number[]; locked?: Record<number, number>; cased?: number[]; moved?: boolean[] }) {
  const cols = cap <= 8 ? 4 : 8;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 3 }}>
      {bins.map((b, i) => {
        const isLocked = locked && locked[i] !== undefined;
        const isCas = cased?.includes(i);
        const isMoved = moved?.[i];
        const border = isLocked ? 'var(--pg-warn)' : isCas ? 'var(--pg-ok)' : hl?.includes(i) ? 'var(--pg-info)' : 'var(--border)';
        return (
          <div key={i} style={{ border: `1.5px solid ${border}`, borderRadius: 5, padding: 2, minHeight: 34, background: isMoved ? 'color-mix(in srgb, var(--pg-warn) 12%, var(--bg-soft))' : 'var(--bg-soft)', display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <FitText text={`${i}${isLocked ? ` 🔒T${locked![i] + 1}` : isCas ? ' CAS' : ''}${isMoved ? ' →fwd' : ''}`} short={`${i}`} style={{ fontSize: 9, lineHeight: '11px', color: 'var(--text-faint)', fontFamily: 'var(--mono)' }} />
            {!isMoved &&
              b.slice(0, 3).map((e) => (
                <FitText key={e.key} text={e.key} style={{ fontSize: 9.5, lineHeight: '13px', fontFamily: 'var(--mono)', fontWeight: 700, borderRadius: 3, padding: '0 2px', background: `color-mix(in srgb, ${COLORS[e.t]} 30%, var(--bg-elev))` }} />
              ))}
            {!isMoved && b.length > 3 && <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>+{b.length - 3}</span>}
          </div>
        );
      })}
    </div>
  );
}

function Threads({ status, n }: { status: TStatus[]; n: number }) {
  return (
    <div style={{ display: 'grid', gap: 3, marginTop: 8 }}>
      {status.slice(0, n).map((st, t) => (
        <div key={t} style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
          <span className="vz-mono" style={{ fontSize: '0.68rem', fontWeight: 700, color: `color-mix(in srgb, ${COLORS[t]}, var(--ink) var(--ink-share))`, width: 20, flex: 'none' }}>
            T{t + 1}
          </span>
          <span className={`vz-status ${st.tone === 'info' ? '' : st.tone}`} style={{ fontSize: '0.64rem', padding: '1px 7px', whiteSpace: 'normal' }}>
            {st.text}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function HmVsChmLab() {
  const DEF: Cfg = { threads: 4, perThread: 5, cap: 32 };
  const sim = useSim(() => init(DEF), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const runWith = (p: Partial<Cfg>) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => {
      sim.setSpeed(1.5);
      sim.setRunning(true);
    }, 60);
  };
  const putNull = () =>
    setState((x) => {
      let y = addLog(x, 'ok', 'HashMap.put(null, "v") → stored: a null key always lives in bin 0 (hash 0)');
      y = addLog(y, 'err', 'ConcurrentHashMap.put(null, "v") → NullPointerException: null would make get(k) == null ambiguous');
      return { ...y, hm: { ...y.hm, nullKey: true } };
    });
  const total = c.threads * c.perThread;
  const hmPresent = s.hm.bins.reduce((a, b) => a + b.length, 0);
  const chmPresent = (s.chm.next ? s.chm.bins.filter((_, i) => !s.chm.moved[i]).reduce((a, b) => a + b.length, 0) + s.chm.next.reduce((a, b) => a + b.length, 0) : s.chm.bins.reduce((a, b) => a + b.length, 0));
  const hmDone = s.hm.pos.every((p, t) => p >= s.keys[t].length);
  const chmDone = s.chm.pos.every((p, t) => p >= s.keys[t].length) && !s.chm.next;

  const scenarios: Scenario[] = [
    { id: 'one', label: 'One thread, 10 keys', tag: 'basics', note: 'With a single thread both maps end up identical. ConcurrentHashMap fills empty bins with a CAS and only takes a bin lock when the bin already has a node.', run: () => runWith({ threads: 1, perThread: 10, cap: 32 }) },
    { id: 'four', label: 'Four threads, no resize', tag: 'failure', note: 'Threads 1 and 2 keep hitting the same bin at the same moment. In the HashMap the last write wins and the other entry vanishes; in ConcurrentHashMap one CAS (or lock) wins and the other thread retries.', run: () => runWith({ threads: 4, perThread: 5, cap: 32 }) },
    { id: 'resize', label: 'Four threads through two resizes', tag: 'failure', note: 'Starting at 8 bins, both maps must grow twice. Racing HashMap resizes publish one thread’s table and drop the other’s entries. ConcurrentHashMap threads take turns moving strides of bins, leaving ForwardingNodes behind.', run: () => runWith({ threads: 4, perThread: 6, cap: 8 }) },
    { id: 'null', label: 'put(null, …) into both', tag: 'gotcha', note: 'HashMap allows one null key (in bin 0) and null values. ConcurrentHashMap rejects both with NullPointerException.', run: () => { sim.reset(init({ ...DEF, threads: 1, perThread: 4 })); setTimeout(() => { putNull(); sim.setSpeed(1.5); sim.setRunning(true); }, 60); } },
  ];

  return (
    <Playground
      id="hm-vs-chm"
      title="HashMap vs ConcurrentHashMap"
      sim={{ ...sim, tick: s.tick, tickLabel: 'step' }}
      metrics={[
        { label: 'keys put', value: total },
        { label: 'HashMap holds', value: `${hmPresent + (s.hm.nullKey ? 1 : 0)}`, tone: s.hm.lost.length ? 'bad' : hmDone ? 'ok' : '' },
        { label: 'HashMap lost', value: s.hm.lost.length, tone: s.hm.lost.length ? 'bad' : 'ok' },
        { label: 'HashMap size() says', value: s.hm.size + (s.hm.nullKey ? 1 : 0), tone: s.hm.size !== hmPresent ? 'bad' : '' },
        { label: 'CHM holds', value: chmPresent, tone: chmDone && chmPresent === total ? 'ok' : '' },
        { label: 'CAS retries', value: s.chm.casFails, tone: s.chm.casFails ? 'warn' : '' },
        { label: 'bin-lock waits', value: s.chm.lockWaits, tone: s.chm.lockWaits ? 'warn' : '' },
        { label: 'resize helper strides', value: s.chm.helps },
      ]}
      stage={
        <div className="vz-grid-2">
          <div className="vz-box">
            <div className="vz-box-title">
              <span>HashMap · {s.hm.cap} bins</span>
              <span className="vz-muted">{s.hm.resizes ? `${s.hm.resizes} resize${s.hm.resizes > 1 ? 's' : ''}` : 'no locks, no CAS'}</span>
            </div>
            <Table bins={s.hm.nullKey ? s.hm.bins.map((b, i) => (i === 0 ? [{ key: 'null', t: 0 }, ...b] : b)) : s.hm.bins} cap={s.hm.cap} hl={s.hm.hl} />
            <Threads status={s.hm.status} n={c.threads} />
            {s.hm.lost.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <small className="vz-muted">silently lost: </small>
                <span className="vz-flex" style={{ display: 'inline-flex', gap: 3 }}>
                  {s.hm.lost.map((e) => (
                    <span key={e.key} className="vz-cell bad" style={{ minWidth: 0, height: 18, fontSize: '0.64rem', textDecoration: 'line-through' }}>
                      {e.key}
                    </span>
                  ))}
                </span>
              </div>
            )}
          </div>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>ConcurrentHashMap · {s.chm.cap} bins</span>
              <span className="vz-muted">{s.chm.next ? `resizing → ${s.chm.cap * 2}` : s.chm.resizes ? `${s.chm.resizes} resize${s.chm.resizes > 1 ? 's' : ''}` : 'CAS + per-bin locks'}</span>
            </div>
            <Table bins={s.chm.bins} cap={s.chm.cap} locked={s.chm.locked} cased={s.chm.cased} moved={s.chm.next ? s.chm.moved : undefined} />
            {s.chm.next && (
              <div style={{ marginTop: 8 }}>
                <small className="vz-muted">nextTable ({s.chm.cap * 2} bins) being filled by helpers</small>
                <Table bins={s.chm.next} cap={s.chm.cap * 2} />
              </div>
            )}
            <Threads status={s.chm.status} n={c.threads} />
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Workload">
            <Slider label="threads" value={c.threads} min={1} max={4} onChange={(v) => setState(init({ ...c, threads: v }))} />
            <Slider label="keys per thread" value={c.perThread} min={3} max={8} onChange={(v) => setState(init({ ...c, perThread: v }))} />
            <Row label="initial capacity">
              <Seg value={c.cap} options={[8, 16, 32] as const} onChange={(v) => setState(init({ ...c, cap: v }))} />
            </Row>
          </Group>
          <Group title="Nulls">
            <Row label="">
              <Btn onClick={putNull}>put(null, "v") into both</Btn>
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
