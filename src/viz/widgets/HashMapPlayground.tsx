import { useState } from 'react';
import { Btn, Group, Playground, Row, Seg, addLog, rand, useSim, type Scenario, type SimBase, FitText } from '../kit';

type HashMode = 'string' | 'bad' | 'sequential';
interface Node {
  id: number;
  label: string;
  hash: number; // stored at insertion time
  mutated?: boolean;
}
interface Cfg {
  mode: HashMode;
  lf: number;
  initial: number;
}
interface S extends SimBase {
  cfg: Cfg;
  cap: number;
  table: Node[][];
  trees: number[];
  size: number;
  resizes: number;
  nextId: number;
  seq: number;
  lastBucket: number;
  lookup?: { key: string; bucket: number; probes: number; found: boolean };
}

export const javaStringHash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
};
const spread = (h: number) => h ^ (h >>> 16);

function hashOf(label: string, mode: HashMode): number {
  if (mode === 'bad') return 42;
  if (mode === 'sequential') {
    const n = parseInt(label.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? n : javaStringHash(label);
  }
  return javaStringHash(label);
}
const indexFor = (h: number, cap: number) => spread(h) & (cap - 1);
const tableSizeFor = (n: number) => {
  let c = 1;
  while (c < n) c <<= 1;
  return Math.max(c, 1);
};

const init = (cfg: Cfg = { mode: 'string', lf: 0.75, initial: 16 }): S => ({
  tick: 0,
  log: [],
  cfg,
  cap: cfg.initial,
  table: Array.from({ length: cfg.initial }, () => []),
  trees: [],
  size: 0,
  resizes: 0,
  nextId: 1,
  seq: 0,
  lastBucket: -1,
});

function resize(s: S): S {
  const cap = s.cap * 2;
  const table: Node[][] = Array.from({ length: cap }, () => []);
  for (const bin of s.table) for (const n of bin) table[indexFor(n.hash, cap)].push(n);
  // a split tree bin stays a tree only if it still has > 6 nodes (UNTREEIFY_THRESHOLD)
  const treeIds = new Set(s.trees.flatMap((i) => s.table[i].map((n) => n.id)));
  const trees = table.map((b, i) => (b.length > 6 && b.some((n) => treeIds.has(n.id)) ? i : -1)).filter((i) => i >= 0);
  let next: S = { ...s, cap, table, trees, resizes: s.resizes + 1 };
  next = addLog(next, 'warn', `resize(): ${s.cap} → ${cap} buckets, every node re-placed at i or i + ${s.cap}`);
  return next;
}

function put(s0: S, label: string): S {
  let s = { ...s0, table: s0.table.map((b) => [...b]) };
  const h = hashOf(label, s.cfg.mode);
  const i = indexFor(h, s.cap);
  const bin = s.table[i];
  const existing = bin.find((n) => n.hash === h && n.label === label);
  if (existing) return addLog({ ...s, lastBucket: i }, 'info', `put("${label}") replaced value in bucket ${i}`);
  bin.push({ id: s.nextId, label, hash: h });
  s = { ...s, size: s.size + 1, nextId: s.nextId + 1, lastBucket: i };
  if (bin.length >= 8 && !s.trees.includes(i)) {
    if (s.cap < 64) {
      s = addLog(s, 'warn', `bucket ${i} has ${bin.length} nodes but table < 64 → treeifyBin() resizes instead`);
      s = resize(s);
    } else {
      s = addLog({ ...s, trees: [...s.trees, i] }, 'warn', `bucket ${i} reached 8 nodes → TREEIFIED into a red-black tree (O(log n) lookups)`);
    }
  }
  if (s.size > s.cap * s.cfg.lf) {
    s = addLog(s, 'info', `size ${s.size} > threshold ${Math.floor(s.cap * s.cfg.lf)} (capacity × ${s.cfg.lf})`);
    s = resize(s);
  }
  return s;
}

function get(s: S, label: string): S {
  const h = hashOf(label, s.cfg.mode);
  const i = indexFor(h, s.cap);
  const bin = s.table[i];
  const tree = s.trees.includes(i);
  const idx = bin.findIndex((n) => n.hash === h && n.label === label);
  const probes = tree ? Math.max(1, Math.ceil(Math.log2(bin.length + 1))) : idx >= 0 ? idx + 1 : bin.length;
  const found = idx >= 0;
  return addLog(
    { ...s, lookup: { key: label, bucket: i, probes, found } },
    found ? 'ok' : 'err',
    `get("${label}") → hash ${h}, bucket ${i}: ${found ? `found after ${probes} comparison(s)` : `null after ${probes} comparison(s)`}${tree ? ' (tree bin)' : ''}`,
  );
}

const randomKey = (s: S) => (s.cfg.mode === 'sequential' ? `${(s.seq + 1) * 16}` : `user-${rand(9000) + 1000}`);

function step(s: S): S {
  const key = randomKey(s);
  return put({ ...s, tick: s.tick + 1, seq: s.seq + 1 }, key);
}

export default function HashMapPlayground() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const [key, setKey] = useState('alice');

  const longest = Math.max(0, ...s.table.map((b) => b.length));
  const threshold = Math.floor(s.cap * s.cfg.lf);
  const usedBins = s.table.filter((b) => b.length).length;

  const fresh = (cfg: Partial<Cfg>) => sim.reset(init({ mode: 'string', lf: 0.75, initial: 16, ...cfg }));
  const insertMany = (n: number) =>
    setState((x) => {
      let y = x;
      for (let i = 0; i < n; i++) y = put({ ...y, seq: y.seq + 1 }, randomKey(y));
      return y;
    });

  const scenarios: Scenario[] = [
    {
      id: 'first-resize',
      label: 'Fill past the load factor',
      tag: 'basics',
      note: 'At 13 entries (> 16 × 0.75) the table doubles. Each node moves to bucket i or i + oldCap, decided by a single bit of its hash.',
      run: () => {
        fresh({});
        setTimeout(() => insertMany(13), 30);
      },
    },
    {
      id: 'bad-hash',
      label: 'Broken hashCode() returns 42',
      tag: 'failure',
      note: 'Every key collides into one bucket. Below 64 buckets the map resizes instead; at 64 the bin treeifies, so lookups drop from O(n) to O(log n).',
      run: () => {
        fresh({ mode: 'bad' });
        setTimeout(() => insertMany(20), 30);
      },
    },
    {
      id: 'presize',
      label: 'Pre-size with HashMap.newHashMap(100)',
      tag: 'performance',
      note: 'Capacity is chosen so 100 entries fit under the threshold: zero resizes while loading.',
      run: () => {
        fresh({ initial: tableSizeFor(Math.ceil(100 / 0.75)) });
        setTimeout(() => insertMany(100), 30);
      },
    },
    {
      id: 'mutable-key',
      label: 'Mutate a key after inserting it',
      tag: 'gotcha',
      note: 'The node keeps its old hash in the old bucket. Looking up the mutated key hashes to a different bucket and returns null: the entry is effectively leaked.',
      run: () => {
        fresh({});
        setTimeout(() => {
          setState((x) => {
            let y = x;
            for (const k of ['alice', 'bob', 'carol', 'dave', 'erin']) y = put(y, k);
            const table = y.table.map((b) => b.map((n) => (n.label === 'bob' ? { ...n, label: 'bobby', mutated: true } : n)));
            y = addLog({ ...y, table }, 'warn', 'key.setName("bobby") — the node still carries hash("bob")');
            return get(y, 'bobby');
          });
        }, 30);
      },
    },
    {
      id: 'sequential',
      label: 'Keys that differ only in high bits',
      tag: 'gotcha',
      note: 'Multiples of 16 would all land in bucket 0 with plain (n-1) & h. HashMap XORs the high 16 bits into the low bits (h ^ h>>>16) — watch them still spread out.',
      run: () => {
        fresh({ mode: 'sequential' });
        setTimeout(() => insertMany(12), 30);
      },
    },
  ];

  const cols = s.cap <= 16 ? 8 : s.cap <= 64 ? 16 : 32;
  return (
    <Playground
      id="hashmap"
      title="HashMap playground"
      sim={{ ...sim, tick: s.tick, tickLabel: 'puts' }}
      metrics={[
        { label: 'size', value: s.size },
        { label: 'capacity', value: s.cap },
        { label: 'threshold', value: threshold },
        { label: 'resizes', value: s.resizes, tone: s.resizes > 3 ? 'warn' : '' },
        { label: 'longest chain', value: longest, tone: longest >= 8 ? 'bad' : longest >= 4 ? 'warn' : 'ok' },
        { label: 'tree bins', value: s.trees.length, tone: s.trees.length ? 'warn' : '' },
        { label: 'buckets used', value: `${usedBins}/${s.cap}` },
        {
          label: 'last get()',
          value: s.lookup ? (s.lookup.found ? `✓ ${s.lookup.probes} cmp` : 'null') : '–',
          tone: s.lookup ? (s.lookup.found ? 'ok' : 'bad') : '',
        },
      ]}
      stage={
        <div className="vz-box">
          <div className="vz-box-title">
            <span>table[{s.cap}] · index = (hash ^ hash&gt;&gt;&gt;16) &amp; {s.cap - 1}</span>
            <span>load {(s.size / s.cap).toFixed(2)}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 3 }}>
            {s.table.map((bin, i) => {
              const tree = s.trees.includes(i);
              const hot = i === s.lastBucket;
              const look = s.lookup?.bucket === i;
              return (
                <div
                  key={i}
                  title={`bucket ${i}: ${bin.map((n) => n.label).join(', ') || 'empty'}`}
                  style={{
                    border: `1px solid ${look ? 'var(--pg-info)' : hot ? 'var(--pg-accent)' : 'var(--border)'}`,
                    borderRadius: 5,
                    minHeight: 34,
                    padding: 2,
                    background: tree ? 'color-mix(in srgb, var(--pg-ok) 14%, var(--bg-elev))' : 'var(--bg-soft)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    overflow: 'hidden',
                  }}
                >
                  <FitText text={`${i}${tree ? ' 🌳' : ''}`} short={tree ? '🌳' : undefined} style={{ fontSize: 9, lineHeight: '12px', color: 'var(--text-faint)', fontFamily: 'var(--mono)' }} />
                  {bin.slice(0, cols > 16 ? 3 : 5).map((n) => (
                    <FitText
                      key={n.id}
                      text={n.label}
                      short={n.label.includes('-') ? n.label.split('-').pop() : undefined}
                      style={{
                        fontSize: 9,
                        lineHeight: '13px',
                        minHeight: 13,
                        fontFamily: 'var(--mono)',
                        borderRadius: 3,
                        padding: '0 2px',
                        background: n.mutated ? 'var(--expert-bg)' : 'color-mix(in srgb, var(--pg-accent) 30%, var(--bg-elev))',
                        color: n.mutated ? 'var(--expert)' : 'var(--text)',
                      }}
                    />
                  ))}
                  {bin.length > (cols > 16 ? 3 : 5) && <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>+{bin.length - (cols > 16 ? 3 : 5)}</span>}
                </div>
              );
            })}
          </div>
          <div className="vz-legend" style={{ marginTop: 10 }}>
            <span>
              <i style={{ background: 'var(--pg-accent)' }} />
              last put
            </span>
            <span>
              <i style={{ background: 'var(--pg-info)' }} />
              last get
            </span>
            <span>
              <i style={{ background: 'color-mix(in srgb, var(--pg-ok) 40%, transparent)' }} />
              treeified bin
            </span>
            <span>
              <i style={{ background: 'var(--expert-bg)', border: '1px solid var(--expert)' }} />
              mutated key (stale hash)
            </span>
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Operate on the map">
            <input className="vz-input" value={key} onChange={(e) => setKey(e.target.value)} aria-label="key" />
            <div className="vz-flex">
              <Btn kind="primary" onClick={() => setState((x) => put(x, key.trim() || 'key'))}>
                put
              </Btn>
              <Btn onClick={() => setState((x) => get(x, key.trim() || 'key'))}>get</Btn>
              <Btn onClick={() => insertMany(1)}>+1 random</Btn>
              <Btn onClick={() => insertMany(10)}>+10</Btn>
            </div>
          </Group>
          <Group title="Configuration (resets map)">
            <Row label="hashCode()">
              <Seg value={s.cfg.mode} options={['string', 'bad', 'sequential'] as const} labels={{ string: 'String', bad: 'return 42', sequential: 'n×16' }} onChange={(m) => fresh({ ...s.cfg, mode: m })} />
            </Row>
            <Row label="load factor">
              <Seg value={s.cfg.lf} options={[0.5, 0.75, 1] as const} onChange={(lf) => fresh({ ...s.cfg, lf })} />
            </Row>
            <Row label="initial capacity">
              <Seg value={s.cfg.initial} options={[2, 16, 64, 256] as const} onChange={(initial) => fresh({ ...s.cfg, initial })} />
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
