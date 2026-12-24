import { useState } from 'react';
import { Group, Playground, Row, Seg, Slider, Toggle, fmt, type LogEntry, type Scenario } from '../kit';

interface Cfg {
  limit: number; // MB
  heapMode: 'percent' | 'xmx';
  ramPct: number;
  xmx: number; // MB
  threads: number;
  stackKb: number;
  metaspace: number;
  direct: number;
  codeCache: number;
  arenaFix: boolean;
  nativeLibs: number;
}

const DEFAULT: Cfg = {
  limit: 2048,
  heapMode: 'percent',
  ramPct: 75,
  xmx: 1536,
  threads: 200,
  stackKb: 1024,
  metaspace: 120,
  direct: 64,
  codeCache: 48,
  arenaFix: false,
  nativeLibs: 30,
};

const COLORS = {
  heap: '#f89820',
  gc: '#f5c26b',
  meta: '#6db33f',
  stacks: '#3e9bff',
  direct: '#a35cff',
  code: '#14b8a6',
  malloc: '#e5484d',
  native: '#8a94a3',
};

export default function MemoryBudget() {
  const [c, setC] = useState<Cfg>(DEFAULT);
  const set = (p: Partial<Cfg>) => setC((x) => ({ ...x, ...p }));

  const heap = c.heapMode === 'percent' ? Math.round((c.limit * c.ramPct) / 100) : c.xmx;
  const gcOverhead = Math.round(heap * 0.06); // G1 remembered sets, card tables, marking bitmaps
  const stacks = Math.round((c.threads * c.stackKb) / 1024);
  const malloc = c.arenaFix ? 20 : Math.min(400, 40 + Math.round(c.threads * 0.6));
  const parts = [
    { k: 'heap', label: 'Heap (-Xmx)', v: heap, color: COLORS.heap },
    { k: 'gc', label: 'GC structures', v: gcOverhead, color: COLORS.gc },
    { k: 'meta', label: 'Metaspace', v: c.metaspace, color: COLORS.meta },
    { k: 'stacks', label: `Thread stacks (${c.threads} × ${c.stackKb} KB)`, v: stacks, color: COLORS.stacks },
    { k: 'direct', label: 'Direct buffers', v: c.direct, color: COLORS.direct },
    { k: 'code', label: 'Code cache', v: c.codeCache, color: COLORS.code },
    { k: 'malloc', label: 'glibc malloc arenas', v: malloc, color: COLORS.malloc },
    { k: 'native', label: 'Native libs / other', v: c.nativeLibs, color: COLORS.native },
  ];
  const rss = parts.reduce((s, p) => s + p.v, 0);
  const headroom = c.limit - rss;
  const scale = Math.max(rss, c.limit) * 1.04;
  const killed = rss > c.limit;
  const tight = !killed && headroom < c.limit * 0.08;

  const log: LogEntry[] = [];
  if (killed)
    log.push({
      t: 0,
      level: 'err',
      text: `Kernel OOM killer: RSS ${fmt(rss)} MB > cgroup limit ${fmt(c.limit)} MB → container killed (exit code 137, reason OOMKilled). No Java OutOfMemoryError, no heap dump.`,
    });
  else if (tight) log.push({ t: 0, level: 'warn', text: `Only ${fmt(headroom)} MB headroom. A traffic spike (more threads, bigger buffers) will get the pod OOMKilled.` });
  else log.push({ t: 0, level: 'ok', text: `RSS ≈ ${fmt(rss)} MB within ${fmt(c.limit)} MB limit (${fmt(headroom)} MB headroom).` });
  if (heap / c.limit > 0.85) log.push({ t: 0, level: 'warn', text: `Heap is ${Math.round((heap / c.limit) * 100)}% of the container: leaves too little room for off-heap memory.` });
  if (heap > 32 * 1024) log.push({ t: 0, level: 'warn', text: 'Heap > 32 GB disables compressed oops: every reference doubles in size.' });
  if (c.threads > 800) log.push({ t: 0, level: 'warn', text: `${c.threads} platform threads: stacks alone are ${fmt(stacks)} MB. Consider virtual threads or bounded pools.` });
  if (!c.arenaFix && c.threads > 300) log.push({ t: 0, level: 'info', text: 'Many threads → many malloc arenas. MALLOC_ARENA_MAX=2 caps native fragmentation.' });

  const scenarios: Scenario[] = [
    {
      id: 'xmx-eq-limit',
      label: '-Xmx equal to the container limit',
      tag: 'failure',
      note: 'Heap alone fills the cgroup. Everything off-heap pushes RSS over the limit, so the kernel kills the pod while heap metrics look healthy.',
      run: () => setC({ ...DEFAULT, heapMode: 'xmx', xmx: 2048 }),
    },
    {
      id: 'thread-explosion',
      label: 'Thread explosion: 1,500 platform threads',
      tag: 'failure',
      note: 'Each platform thread reserves ~1 MB of stack plus malloc arena growth. The heap is unchanged but the pod dies.',
      run: () => setC({ ...DEFAULT, threads: 1500 }),
    },
    {
      id: 'netty-leak',
      label: 'Direct buffer leak (Netty / NIO)',
      tag: 'failure',
      note: 'Direct ByteBuffers live outside the heap. Cap with -XX:MaxDirectMemorySize and track BufferPoolMXBean.',
      run: () => setC({ ...DEFAULT, direct: 700 }),
    },
    {
      id: 'metaspace-leak',
      label: 'Class-loader leak grows Metaspace',
      tag: 'failure',
      note: 'Dynamic proxies / Groovy scripts / redeploys keep generating classes. Metaspace is unbounded unless you set -XX:MaxMetaspaceSize.',
      run: () => setC({ ...DEFAULT, metaspace: 600 }),
    },
    {
      id: 'sensible',
      label: 'Sensible: 70% heap + MALLOC_ARENA_MAX=2',
      tag: 'fix',
      note: 'MaxRAMPercentage=70 leaves ~30% for off-heap. Fixing malloc arenas trims native fragmentation.',
      run: () => setC({ ...DEFAULT, ramPct: 70, arenaFix: true }),
    },
    {
      id: 'tiny',
      label: '512 MB container with defaults',
      tag: 'gotcha',
      note: 'Small containers are dominated by fixed overheads: the 75% heap rule doesn’t fit.',
      run: () => setC({ ...DEFAULT, limit: 512 }),
    },
  ];

  return (
    <Playground
      id="memory-budget"
      title="Where does a JVM pod's memory go?"
      metrics={[
        { label: 'container limit', value: `${fmt(c.limit)} MB` },
        { label: 'heap', value: `${fmt(heap)} MB` },
        { label: 'off-heap', value: `${fmt(rss - heap)} MB` },
        { label: 'est. RSS', value: `${fmt(rss)} MB`, tone: killed ? 'bad' : tight ? 'warn' : 'ok' },
        { label: 'headroom', value: `${fmt(headroom)} MB`, tone: killed ? 'bad' : tight ? 'warn' : 'ok' },
        { label: 'pod status', value: killed ? 'OOMKilled' : 'Running', tone: killed ? 'bad' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Resident memory (RSS) vs cgroup limit</span>
              <span className={`vz-status ${killed ? 'bad' : tight ? 'warn' : 'ok'}`}>{killed ? '☠ OOMKilled (137)' : tight ? '⚠ tight' : '✓ fits'}</span>
            </div>
            <div className="vz-bar" style={{ height: 40 }}>
              {parts.map((p) => (
                <span key={p.k} title={`${p.label}: ${p.v} MB`} style={{ width: `${(p.v / scale) * 100}%`, background: p.color }}>
                  {p.v / scale > 0.07 ? p.k : ''}
                </span>
              ))}
              <i className="vz-limit" style={{ left: `${(c.limit / scale) * 100}%` }} title="container limit" />
            </div>
            <div className="vz-legend" style={{ marginTop: 10 }}>
              {parts.map((p) => (
                <span key={p.k}>
                  <i style={{ background: p.color }} />
                  {p.label}: <b>{fmt(p.v)} MB</b>
                </span>
              ))}
              <span>
                <i style={{ background: 'var(--pg-bad)', width: 3 }} />
                limit {fmt(c.limit)} MB
              </span>
            </div>
          </div>
          <div className="vz-box">
            <div className="vz-box-title">JVM flags this corresponds to</div>
            <pre tabIndex={0} className="vz-code">
              {`java ${c.heapMode === 'percent' ? `-XX:MaxRAMPercentage=${c.ramPct}` : `-Xmx${c.xmx}m`} \\
     -XX:MaxMetaspaceSize=${Math.max(c.metaspace + 64, 256)}m -XX:MaxDirectMemorySize=${Math.max(c.direct * 2, 128)}m \\
     -Xss${c.stackKb}k -XX:+ExitOnOutOfMemoryError -XX:NativeMemoryTracking=summary${c.arenaFix ? '\nMALLOC_ARENA_MAX=2' : ''}
# diagnose: jcmd <pid> VM.native_memory summary`}
            </pre>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Container">
            <Slider label="memory limit" value={c.limit} min={512} max={8192} step={256} unit=" MB" onChange={(v) => set({ limit: v })} />
          </Group>
          <Group title="Heap">
            <Row label="sizing">
              <Seg value={c.heapMode} options={['percent', 'xmx'] as const} labels={{ percent: 'MaxRAM%', xmx: '-Xmx' }} onChange={(v) => set({ heapMode: v })} />
            </Row>
            {c.heapMode === 'percent' ? (
              <Slider label="MaxRAMPercentage" value={c.ramPct} min={25} max={95} unit="%" onChange={(v) => set({ ramPct: v })} />
            ) : (
              <Slider label="-Xmx" value={c.xmx} min={256} max={8192} step={128} unit=" MB" onChange={(v) => set({ xmx: v })} />
            )}
          </Group>
          <Group title="Off-heap">
            <Slider label="platform threads" value={c.threads} min={20} max={2000} step={10} onChange={(v) => set({ threads: v })} />
            <Slider label="metaspace" value={c.metaspace} min={50} max={800} step={10} unit=" MB" onChange={(v) => set({ metaspace: v })} />
            <Slider label="direct buffers" value={c.direct} min={0} max={1000} step={16} unit=" MB" onChange={(v) => set({ direct: v })} />
            <Toggle label="MALLOC_ARENA_MAX=2" checked={c.arenaFix} onChange={(v) => set({ arenaFix: v })} />
          </Group>
        </>
      }
      log={log}
    />
  );
}
