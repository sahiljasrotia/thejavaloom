import { useState, type ReactNode } from 'react';
import { Btn, Group, Playground, Row, Seg, Slider, Toggle, addLog, useSim, type Scenario, type SimBase } from '../kit';

type Mode = 'lru' | 'tree';
function ModeSwitch({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  return (
    <Group title="Structure">
      <Row label="">
        <Seg value={mode} options={['lru', 'tree'] as const} labels={{ lru: 'LinkedHashMap (LRU)', tree: 'TreeMap (red-black)' }} onChange={setMode} />
      </Row>
    </Group>
  );
}

/* LinkedHashMap as a cache ------------------------------------------------ */
interface LruCfg {
  capacity: number;
  accessOrder: boolean;
  pattern: string[];
}
interface LruS extends SimBase {
  cfg: LruCfg;
  list: string[]; // eldest → newest
  i: number;
  hits: number;
  misses: number;
  last: { key: string; hit: boolean; evicted?: string } | null;
}
const PATTERNS: Record<string, { label: string; keys: string[] }> = {
  hot: { label: 'hot key A among others', keys: ['A', 'B', 'C', 'A', 'D', 'A', 'E', 'A', 'B', 'A', 'F', 'A'] },
  scan: { label: 'hot A, B, then a scan C…H', keys: ['A', 'B', 'A', 'B', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'A', 'B'] },
};
const lruInit = (cfg: LruCfg): LruS => ({ tick: 0, log: [], cfg, list: [], i: 0, hits: 0, misses: 0, last: null });
function lruStep(s0: LruS): LruS {
  if (s0.i >= s0.cfg.pattern.length) return s0;
  return lruAccess({ ...s0, tick: s0.tick + 1, i: s0.i + 1 }, s0.cfg.pattern[s0.i]);
}
function lruAccess(s0: LruS, key: string): LruS {
  let s = { ...s0, list: [...s0.list] };
  const c = s.cfg;
  const at = s.list.indexOf(key);
  if (at >= 0) {
    if (c.accessOrder) {
      s.list.splice(at, 1);
      s.list.push(key);
    }
    s.hits++;
    s.last = { key, hit: true };
    return addLog(s, 'ok', `get("${key}") → hit${c.accessOrder ? ` · moved to the tail (most recent)` : ' · insertion order: position unchanged'} · [${s.list.join(' ⇄ ')}]`);
  }
  s.misses++;
  s.list.push(key);
  let evicted: string | undefined;
  if (s.list.length > c.capacity) evicted = s.list.shift();
  s.last = { key, hit: false, evicted };
  s = addLog(s, evicted ? 'warn' : 'info', `get("${key}") → miss, load + put("${key}")${evicted ? ` · size ${c.capacity + 1} > ${c.capacity} → removeEldestEntry evicts "${evicted}"` : ''} · [${s.list.join(' ⇄ ')}]`);
  return s;
}

function LruMode({ modeSwitch }: { modeSwitch: ReactNode }) {
  const [pat, setPat] = useState<keyof typeof PATTERNS>('hot');
  const DEF: LruCfg = { capacity: 3, accessOrder: true, pattern: PATTERNS.hot.keys };
  const sim = useSim(() => lruInit(DEF), lruStep);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const run = (cfg: Partial<LruCfg>, p: keyof typeof PATTERNS) => {
    setPat(p);
    sim.reset(lruInit({ ...DEF, ...cfg, pattern: PATTERNS[p].keys }));
    setTimeout(() => {
      sim.setSpeed(1.5);
      sim.setRunning(true);
    }, 60);
  };
  const scenarios: Scenario[] = [
    { id: 'lru', label: 'Access order: hot key survives', tag: 'basics', note: 'Every get moves the key to the tail, so the eldest entry is always the least recently used. A is used constantly and is never evicted.', run: () => run({ accessOrder: true }, 'hot') },
    { id: 'fifo', label: 'Insertion order: hot key evicted', tag: 'gotcha', note: 'The default LinkedHashMap keeps insertion order: reads don’t count. A is evicted when it reaches the head, then reloaded again and again.', run: () => run({ accessOrder: false }, 'hot') },
    { id: 'scan', label: 'LRU and a one-off scan', tag: 'gotcha', note: 'A sequential scan of C…H pushes the hot keys A and B out, so they miss afterwards. Production caches (Caffeine’s W-TinyLFU) resist this.', run: () => run({ accessOrder: true }, 'scan') },
  ];
  const total = s.hits + s.misses;
  return (
    <Playground
      id="maps-lru"
      title="LinkedHashMap LRU"
      sim={{ ...sim, tick: s.i, tickLabel: 'access' }}
      metrics={[
        { label: 'hit rate', value: total ? `${Math.round((s.hits / total) * 100)}%` : '—', tone: total && s.hits / total > 0.4 ? 'ok' : total ? 'warn' : '' },
        { label: 'hits', value: s.hits },
        { label: 'misses (loads)', value: s.misses },
        { label: 'order', value: c.accessOrder ? 'access' : 'insertion' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Requests</span>
              <span className="vz-muted">{PATTERNS[pat].label}</span>
            </div>
            <div className="vz-flex" style={{ gap: 3 }}>
              {c.pattern.map((k, i) => (
                <span key={i} className={`vz-cell ${i === s.i - 1 ? (s.last?.hit ? 'ok' : 'bad') : i < s.i ? 'ghost' : ''}`} style={{ minWidth: 26, fontWeight: 700 }}>
                  {k}
                </span>
              ))}
            </div>
          </div>
          <div className="vz-box" style={{ marginTop: 10 }}>
            <div className="vz-box-title">
              <span>
                Linked list through the entries · capacity {c.capacity}
              </span>
              {s.last?.evicted && <span className="vz-status warn">evicted {s.last.evicted}</span>}
            </div>
            <div className="vz-flex" style={{ gap: 4, alignItems: 'center', minHeight: 42 }}>
              <small className="vz-muted">head (eldest)</small>
              {s.list.map((k, i) => (
                <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span className={`vz-cell ${k === s.last?.key ? (s.last.hit ? 'ok' : 'info') : 'on'}`} style={{ minWidth: 36, height: 34, fontSize: '0.9rem', fontWeight: 800 }}>
                    {k}
                  </span>
                  {i < s.list.length - 1 && <span style={{ color: 'var(--text-faint)' }}>⇄</span>}
                </span>
              ))}
              <small className="vz-muted">tail (newest)</small>
            </div>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          {modeSwitch}
          <Group title="Cache">
            <Slider label="capacity" value={c.capacity} min={2} max={5} onChange={(v) => setState((x) => ({ ...lruInit({ ...x.cfg, capacity: v }) }))} />
            <Toggle label="accessOrder = true" checked={c.accessOrder} onChange={(v) => setState((x) => lruInit({ ...x.cfg, accessOrder: v }))} />
            <Row label="pattern">
              <Seg
                value={pat}
                options={['hot', 'scan'] as const}
                labels={{ hot: 'hot key', scan: 'scan' }}
                onChange={(p) => {
                  setPat(p);
                  setState((x) => lruInit({ ...x.cfg, pattern: PATTERNS[p].keys }));
                }}
              />
            </Row>
          </Group>
          <Group title="Request a key yourself">
            <Row label="">
              <span className="vz-flex">
                {['A', 'B', 'C', 'D', 'E', 'F'].map((k) => (
                  <Btn key={k} onClick={() => setState((x) => lruAccess({ ...x, tick: x.tick + 1 }, k))}>
                    {k}
                  </Btn>
                ))}
              </span>
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}

/* TreeMap: red-black tree vs plain BST -------------------------------------- */
interface N {
  key: number;
  red: boolean;
  left: N | null;
  right: N | null;
  parent: N | null;
}
interface TreeRes {
  root: N | null;
  rotations: number;
  recolors: number;
}
function bstInsert(root: N | null, key: number): N {
  const n: N = { key, red: false, left: null, right: null, parent: null };
  if (!root) return n;
  let cur = root;
  for (;;) {
    if (key === cur.key) return root;
    const dir = key < cur.key ? 'left' : 'right';
    if (!cur[dir]) {
      cur[dir] = n;
      n.parent = cur;
      return root;
    }
    cur = cur[dir]!;
  }
}
function rbInsert(t: TreeRes, key: number): TreeRes {
  let root = t.root;
  let rotations = t.rotations;
  let recolors = t.recolors;
  const z: N = { key, red: true, left: null, right: null, parent: null };
  let y: N | null = null;
  let x = root;
  while (x) {
    y = x;
    if (key === x.key) return t;
    x = key < x.key ? x.left : x.right;
  }
  z.parent = y;
  if (!y) root = z;
  else if (key < y.key) y.left = z;
  else y.right = z;
  const rotL = (a: N) => {
    const b = a.right!;
    a.right = b.left;
    if (b.left) b.left.parent = a;
    b.parent = a.parent;
    if (!a.parent) root = b;
    else if (a === a.parent.left) a.parent.left = b;
    else a.parent.right = b;
    b.left = a;
    a.parent = b;
    rotations++;
  };
  const rotR = (a: N) => {
    const b = a.left!;
    a.left = b.right;
    if (b.right) b.right.parent = a;
    b.parent = a.parent;
    if (!a.parent) root = b;
    else if (a === a.parent.right) a.parent.right = b;
    else a.parent.left = b;
    b.right = a;
    a.parent = b;
    rotations++;
  };
  let n = z;
  while (n.parent && n.parent.red) {
    const p = n.parent;
    const g = p.parent!;
    if (p === g.left) {
      const u = g.right;
      if (u && u.red) {
        p.red = false;
        u.red = false;
        g.red = true;
        recolors += 3;
        n = g;
      } else {
        if (n === p.right) {
          n = p;
          rotL(n);
        }
        n.parent!.red = false;
        n.parent!.parent!.red = true;
        recolors += 2;
        rotR(n.parent!.parent!);
      }
    } else {
      const u = g.left;
      if (u && u.red) {
        p.red = false;
        u.red = false;
        g.red = true;
        recolors += 3;
        n = g;
      } else {
        if (n === p.left) {
          n = p;
          rotR(n);
        }
        n.parent!.red = false;
        n.parent!.parent!.red = true;
        recolors += 2;
        rotL(n.parent!.parent!);
      }
    }
  }
  root!.red = false;
  return { root, rotations, recolors };
}
const height = (n: N | null): number => (n ? 1 + Math.max(height(n.left), height(n.right)) : 0);
const pathTo = (root: N | null, key: number) => {
  const out: number[] = [];
  let cur = root;
  while (cur) {
    out.push(cur.key);
    if (key === cur.key) break;
    cur = key < cur.key ? cur.left : cur.right;
  }
  return out;
};
function floorKey(root: N | null, key: number) {
  let cur = root;
  let best: number | null = null;
  while (cur) {
    if (cur.key === key) return key;
    if (cur.key < key) {
      best = cur.key;
      cur = cur.right;
    } else cur = cur.left;
  }
  return best;
}

function TreeSvg({ root, colored, hl, maxRows }: { root: N | null; colored: boolean; hl: number[]; maxRows: number }) {
  if (!root) return <span className="vz-muted">empty</span>;
  const nodes: { n: N; x: number; d: number }[] = [];
  let order = 0;
  const walk = (n: N | null, d: number) => {
    if (!n) return;
    walk(n.left, d + 1);
    nodes.push({ n, x: order++, d });
    walk(n.right, d + 1);
  };
  walk(root, 0);
  const W = 340;
  const rows = Math.max(...nodes.map((p) => p.d)) + 1;
  const dy = Math.min(36, 300 / Math.max(rows, maxRows));
  const H = rows * dy + 24;
  const px = (i: number) => ((i + 0.5) / nodes.length) * W;
  const at = new Map(nodes.map((p) => [p.n, p]));
  return (
    <svg className="vz-svg" viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: 560, margin: '0 auto' }} role="img" aria-label="Tree">
      {nodes.map((p) =>
        [p.n.left, p.n.right].map((c, k) =>
          c ? <line key={`${p.n.key}-${k}`} x1={px(p.x)} y1={16 + p.d * dy} x2={px(at.get(c)!.x)} y2={16 + at.get(c)!.d * dy} stroke="var(--border-strong)" /> : null,
        ),
      )}
      {nodes.map((p) => {
        const on = hl.includes(p.n.key);
        const fill = colored ? (p.n.red ? '#e5484d' : '#1f2937') : 'var(--bg-elev)';
        return (
          <g key={p.n.key}>
            <circle cx={px(p.x)} cy={16 + p.d * dy} r={10} fill={fill} stroke={on ? 'var(--pg-warn)' : colored ? 'none' : 'var(--border-strong)'} strokeWidth={on ? 3.5 : 1.5} />
            <text x={px(p.x)} y={16 + p.d * dy + 3.5} textAnchor="middle" fontSize={9.5} fontWeight={700} style={{ fill: colored ? '#fff' : 'var(--text)' }}>
              {p.n.key}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

interface TreeS extends SimBase {
  keys: number[];
  i: number;
  rb: TreeRes;
  bst: N | null;
  query: number;
}
const SEQS: Record<string, { label: string; keys: number[] }> = {
  sorted: { label: 'sorted 1 … 15', keys: Array.from({ length: 15 }, (_, i) => i + 1) },
  random: { label: 'random order', keys: [8, 3, 13, 1, 11, 6, 15, 9, 2, 14, 5, 7, 12, 4, 10] },
};
const treeInit = (keys: number[]): TreeS => ({ tick: 0, log: [], keys, i: 0, rb: { root: null, rotations: 0, recolors: 0 }, bst: null, query: 9 });
function treeStep(s0: TreeS): TreeS {
  if (s0.i >= s0.keys.length) return s0;
  const k = s0.keys[s0.i];
  const before = s0.rb.rotations;
  const rb = rbInsert(s0.rb, k);
  const bst = bstInsert(s0.bst, k);
  const s = { ...s0, tick: s0.tick + 1, i: s0.i + 1, rb, bst };
  return addLog(s, rb.rotations > before ? 'warn' : 'ok', `put(${k}) · red-black height ${height(rb.root)}${rb.rotations > before ? ` · ${rb.rotations - before} rotation${rb.rotations - before > 1 ? 's' : ''} to rebalance` : ''} · plain BST height ${height(bst)}`);
}

function TreeMode({ modeSwitch }: { modeSwitch: ReactNode }) {
  const [seq, setSeq] = useState<keyof typeof SEQS>('sorted');
  const sim = useSim(() => treeInit(SEQS.sorted.keys), treeStep);
  const { state: s, setState } = sim;
  const run = (k: keyof typeof SEQS) => {
    setSeq(k);
    sim.reset(treeInit(SEQS[k].keys));
    setTimeout(() => {
      sim.setSpeed(3);
      sim.setRunning(true);
    }, 60);
  };
  const hRb = height(s.rb.root);
  const hBst = height(s.bst);
  const fl = floorKey(s.rb.root, s.query);
  const scenarios: Scenario[] = [
    { id: 'sorted', label: 'Insert 1 … 15 in sorted order', tag: 'basics', note: 'The plain BST becomes a 15-level linked list (O(n) lookups). The red-black tree rotates as it goes and stays about 6 levels deep (the guarantee is ≤ 2·log₂(n + 1) = 8).', run: () => run('sorted') },
    { id: 'random', label: 'Insert the same keys in random order', tag: 'basics', note: 'Random input keeps even a plain BST fairly shallow — but you rarely control your input order. The red-black tree guarantees it.', run: () => run('random') },
  ];
  return (
    <Playground
      id="maps-tree"
      title="TreeMap red-black tree"
      sim={{ ...sim, tick: s.i, tickLabel: 'put' }}
      metrics={[
        { label: 'red-black height', value: hRb, tone: 'ok' },
        { label: 'plain BST height', value: hBst, tone: hBst > 2 * hRb ? 'bad' : '' },
        { label: 'rotations', value: s.rb.rotations },
        { label: `floorKey(${s.query})`, value: fl ?? 'null' },
        { label: 'nodes visited', value: pathTo(s.rb.root, fl ?? s.query).length },
      ]}
      stage={
        <div style={{ display: 'grid', gap: 10 }}>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>TreeMap (red-black)</span>
              <span className="vz-muted">height {hRb}</span>
            </div>
            <TreeSvg root={s.rb.root} colored hl={pathTo(s.rb.root, fl ?? s.query)} maxRows={Math.max(hBst, 6)} />
          </div>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Plain binary search tree</span>
              <span className="vz-muted">height {hBst}</span>
            </div>
            <TreeSvg root={s.bst} colored={false} hl={pathTo(s.bst, fl ?? s.query)} maxRows={Math.max(hBst, 6)} />
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          {modeSwitch}
          <Group title="Insert order">
            <Row label="keys">
              <Seg value={seq} options={['sorted', 'random'] as const} labels={{ sorted: 'sorted', random: 'random' }} onChange={(k) => { setSeq(k); setState(treeInit(SEQS[k].keys)); }} />
            </Row>
          </Group>
          <Group title="Navigation">
            <Slider label="floorKey(x)" value={s.query} min={0} max={16} onChange={(v) => setState((x) => ({ ...x, query: v }))} />
            <span className="vz-muted" style={{ fontSize: '0.72rem' }}>Highest key ≤ x. The highlighted nodes are the path each tree walks.</span>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}

export default function MapsLab() {
  const [mode, setMode] = useState<Mode>('lru');
  const sw = <ModeSwitch mode={mode} setMode={setMode} />;
  return mode === 'tree' ? <TreeMode modeSwitch={sw} /> : <LruMode modeSwitch={sw} />;
}
