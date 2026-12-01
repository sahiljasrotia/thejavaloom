import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { renderInline } from '../markdown';

/* ------------------------------------------------------------------ */
/* Spec types (authored as JSON inside ```diagram fences)              */
/* ------------------------------------------------------------------ */

type Tone = 'ok' | 'bad' | 'warn' | 'info';

interface FlowNode {
  id: string;
  label: string;
  sub?: string;
  detail?: string;
  kind?: 'step' | 'decision' | 'ok' | 'bad' | 'warn';
  /** default event-log line for this node (variants can override per step) */
  log?: string;
}
interface FlowVariant {
  label: string;
  path: string[];
  note?: string;
  tone?: Tone;
  answers?: Record<string, string>;
  /** one event-log entry per path step (may contain newlines) */
  logs?: string[];
}
interface FlowSpec {
  type: 'flow';
  title: string;
  dir?: 'row' | 'col';
  nodes: FlowNode[];
  variants?: FlowVariant[];
  /** short note shown in the event-log header */
  logNote?: string;
}

interface StateNode {
  id: string;
  label: string;
  x: number;
  y: number;
  detail?: string;
  tone?: Tone;
}
interface Transition {
  from: string;
  to: string;
  label: string;
  detail?: string;
  bend?: number;
}
interface StatesSpec {
  type: 'states';
  title: string;
  width?: number;
  height?: number;
  start: string;
  states: StateNode[];
  transitions: Transition[];
}

interface LayerItem {
  label: string;
  sub?: string;
  detail?: string;
  tone?: Tone;
}
interface LayerGroup extends LayerItem {
  items?: LayerItem[];
  arrow?: string;
}
interface LayersSpec {
  type: 'layers';
  title: string;
  layout?: 'columns' | 'stack' | 'pyramid';
  groups: LayerGroup[];
}

interface Segment {
  label: string;
  size: number;
  detail?: string;
  color?: string;
  text?: string;
}
interface SegmentsSpec {
  type: 'segments';
  title: string;
  unit?: string;
  variants: { label: string; note?: string; segments: Segment[] }[];
}

interface TreeNode {
  label: string;
  sub?: string;
  detail?: string;
  tone?: Tone;
  children?: TreeNode[];
}
interface TreeSpec {
  type: 'tree';
  title: string;
  root: TreeNode;
}

export type DiagramSpec = FlowSpec | StatesSpec | LayersSpec | SegmentsSpec | TreeSpec;

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

const Rich = ({ text }: { text?: string }) => (text ? <span dangerouslySetInnerHTML={{ __html: renderInline(text) }} /> : null);
const PALETTE = ['#f89820', '#3e9bff', '#6db33f', '#a35cff', '#14b8a6', '#e5484d', '#f5c26b', '#8a94a3'];

function Frame({ title, kind, toolbar, children, detail }: { title: string; kind: string; toolbar?: ReactNode; children: ReactNode; detail: ReactNode }) {
  return (
    <figure className="dg">
      <figcaption className="dg-head">
        <span className="dg-kind">{kind}</span>
        <span className="dg-title">{title}</span>
      </figcaption>
      {toolbar && <div className="dg-toolbar">{toolbar}</div>}
      <div className="dg-body">{children}</div>
      <div className="dg-detail" aria-live="polite">
        {detail}
      </div>
    </figure>
  );
}

function Chips<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="dg-chips" role="group">
      {options.map((o) => (
        <button key={String(o.v)} type="button" className={`dg-chip ${o.v === value ? 'on' : ''}`} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Hint = ({ children }: { children: ReactNode }) => <span className="dg-hint">{children}</span>;

/* ------------------------------------------------------------------ */
/* Flow (with selectable paths + playback)                             */
/* ------------------------------------------------------------------ */

function Flow({ spec }: { spec: FlowSpec }) {
  const variants: FlowVariant[] = spec.variants?.length ? spec.variants : [{ label: 'walkthrough', path: spec.nodes.map((n) => n.id) }];
  const [vi, setVi] = useState(0);
  const [pos, setPos] = useState(-1); // index in path
  const [playing, setPlaying] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const v = variants[vi];
  const byId = useMemo(() => new Map(spec.nodes.map((n) => [n.id, n])), [spec.nodes]);
  const logRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight; // keep the newest step in view
  }, [pos, vi]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setPos((p) => {
        if (p >= v.path.length - 1) {
          setPlaying(false);
          return p;
        }
        return p + 1;
      });
    }, 900);
    return () => window.clearInterval(id);
  }, [playing, v.path.length]);

  const choose = (i: number) => {
    setVi(i);
    setPos(-1);
    setPicked(null);
    setPlaying(true);
  };
  const currentId = pos >= 0 ? v.path[pos] : null;
  const shownId = picked ?? currentId;
  const shown = shownId ? byId.get(shownId) : null;
  const finished = pos >= v.path.length - 1;
  const dir = spec.dir ?? 'col';

  const nodeState = (id: string) => {
    const onPath = v.path.includes(id);
    if (!onPath) return spec.variants?.length ? 'off' : '';
    if (pos >= 0 && v.path[pos] === id) return 'cur';
    if (v.path.slice(0, Math.max(0, pos)).includes(id)) return 'done';
    return '';
  };

  return (
    <Frame
      title={spec.title}
      kind="flow"
      toolbar={
        <>
          {spec.variants?.length ? <Chips value={vi} options={variants.map((x, i) => ({ v: i, label: x.label }))} onChange={choose} /> : null}
          <span className="dg-transport">
            <button type="button" className="dg-btn primary" onClick={() => (finished ? (setPos(-1), setPlaying(true)) : setPlaying(!playing))}>
              {playing ? '❚❚' : finished ? '↺ Replay' : '▶ Play'}
            </button>
            <button type="button" className="dg-btn" aria-label="previous step" onClick={() => (setPlaying(false), setPicked(null), setPos((p) => Math.max(-1, p - 1)))}>
              ‹
            </button>
            <button type="button" className="dg-btn" aria-label="next step" onClick={() => (setPlaying(false), setPicked(null), setPos((p) => Math.min(v.path.length - 1, p + 1)))}>
              ›
            </button>
            <span className="dg-count">
              {Math.max(0, pos + 1)}/{v.path.length}
            </span>
          </span>
        </>
      }
      detail={
        shown ? (
          <>
            <b>{shown.label}</b>
            {v.answers?.[shown.id] && <span className="dg-answer">{v.answers[shown.id]}</span>}
            {shown.detail && (
              <p>
                <Rich text={shown.detail} />
              </p>
            )}
            {finished && !picked && v.note && (
              <p className={`dg-note ${v.tone ?? 'info'}`}>
                <Rich text={v.note} />
              </p>
            )}
          </>
        ) : (
          <Hint>▶ Play the flow{spec.variants?.length ? ', switch paths above,' : ''} or click any step for details.</Hint>
        )
      }
    >
      <ol className={`dg-flow ${dir}`}>
        {spec.nodes.map((n, i) => {
          const st = nodeState(n.id);
          const answer = st !== 'off' && st !== '' ? v.answers?.[n.id] : undefined;
          return (
            <li key={n.id} className="dg-flow-item">
              <button
                type="button"
                className={`dg-node k-${n.kind ?? 'step'} s-${st || 'idle'} ${picked === n.id ? 'picked' : ''}`}
                onClick={() => {
                  setPlaying(false);
                  setPicked(n.id);
                }}
              >
                <b>{n.label}</b>
                {n.sub && <small>{n.sub}</small>}
                {answer && <span className="dg-answer">{answer}</span>}
              </button>
              {i < spec.nodes.length - 1 && <span className="dg-arrow" aria-hidden>{dir === 'row' ? '→' : '↓'}</span>}
            </li>
          );
        })}
      </ol>
      <div className="dg-log" aria-live="polite">
        <div className="dg-log-head">
          <span>Event log · step by step, oldest first</span>
          <span>
            {Math.max(0, pos + 1)}/{v.path.length}
          </span>
        </div>
        {spec.logNote && <div className="dg-log-note">{spec.logNote}</div>}
        <ol ref={logRef}>
          {pos < 0 ? (
            <li className="dg-log-empty">Press ▶ Play or › — every step is written here, in the order it happens.</li>
          ) : (
            v.path.slice(0, pos + 1).map((id, i) => {
              const n = byId.get(id)!;
              const text = v.logs?.[i] ?? n.log;
              const answer = v.answers?.[id];
              return (
                <li key={`${vi}-${i}`} className={i === pos ? 'cur' : ''}>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setPicked(null);
                      setPos(i);
                    }}
                    title="Jump to this step"
                  >
                    <span className="dg-log-n">{i + 1}</span>
                    <span className="dg-log-body">
                      <b>{n.label}</b>
                      {answer && <span className="dg-answer">{answer}</span>}
                      {text && (
                        <code className="dg-log-text">
                          {text.split('\n').map((line, k) => (
                            <span key={k} className={line.startsWith('//') ? 'c' : ''}>
                              {line}
                              {'\n'}
                            </span>
                          ))}
                        </code>
                      )}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ol>
      </div>
    </Frame>
  );
}

/* ------------------------------------------------------------------ */
/* State machine                                                       */
/* ------------------------------------------------------------------ */

function States({ spec }: { spec: StatesSpec }) {
  const W = spec.width ?? 640;
  const H = spec.height ?? 240;
  const [cur, setCur] = useState(spec.start);
  const [last, setLast] = useState<Transition | null>(null);
  const [history, setHistory] = useState<string[]>([spec.start]);
  const [picked, setPicked] = useState<string | null>(null);
  const byId = useMemo(() => new Map(spec.states.map((s) => [s.id, s])), [spec.states]);
  const out = spec.transitions.filter((t) => t.from === cur);
  const NW = 116;
  const NH = 44;

  const fire = (t: Transition) => {
    setCur(t.to);
    setLast(t);
    setPicked(null);
    setHistory((h) => [...h, t.to].slice(-8));
  };
  const reset = () => {
    setCur(spec.start);
    setLast(null);
    setPicked(null);
    setHistory([spec.start]);
  };

  const edge = (t: Transition, k: number) => {
    const a = byId.get(t.from)!;
    const b = byId.get(t.to)!;
    const reverse = spec.transitions.some((o) => o.from === t.to && o.to === t.from);
    const bend = t.bend ?? (reverse ? 26 : 0);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    // clip a line from a node centre towards (tx, ty) at the node's rounded-box border
    const clip = (x: number, y: number, tx: number, ty: number) => {
      const ddx = tx - x;
      const ddy = ty - y;
      const k = Math.min((NW / 2 + 4) / Math.max(Math.abs(ddx), 1e-6), (NH / 2 + 4) / Math.max(Math.abs(ddy), 1e-6));
      return [x + ddx * Math.min(k, 1), y + ddy * Math.min(k, 1)];
    };
    const cx = (a.x + b.x) / 2 + nx * bend;
    const cy = (a.y + b.y) / 2 + ny * bend;
    const [sx, sy] = clip(a.x, a.y, cx, cy);
    const [ex, ey] = clip(b.x, b.y, cx, cy);
    // place the label beside the curve, on its outer side
    const off = bend === 0 ? -13 : Math.sign(bend) * 12;
    const mx = (sx + 2 * cx + ex) / 4;
    const my = (sy + 2 * cy + ey) / 4;
    let side = off;
    // keep side labels inside the canvas: flip to the other side of the edge near the borders
    const labelW = t.label.length * 6.4;
    if (Math.abs(nx) > 0.35 && nx * side > 0 && mx + nx * side + labelW > W) side = -side;
    if (Math.abs(nx) > 0.35 && nx * side < 0 && mx + nx * side - labelW < 0) side = -side;
    const lx = mx + nx * side;
    const ly = my + ny * side;
    const anchor = Math.abs(nx) > 0.35 ? (nx * side > 0 ? 'start' : 'end') : 'middle';
    const active = last === t;
    const avail = t.from === cur;
    return (
      <g key={k} className={`dg-edge ${active ? 'active' : ''} ${avail ? 'avail' : ''}`} onClick={() => avail && fire(t)} style={{ cursor: avail ? 'pointer' : 'default' }}>
        <path d={`M${sx},${sy} Q${cx},${cy} ${ex},${ey}`} fill="none" markerEnd={`url(#dg-arr-${active ? 'a' : avail ? 'v' : 'n'})`} />
        <text x={lx} y={ly + 4} textAnchor={anchor}>
          {t.label}
        </text>
      </g>
    );
  };

  const shownState = byId.get(picked ?? cur)!;
  return (
    <Frame
      title={spec.title}
      kind="state machine"
      toolbar={
        <>
          <span className="dg-hint">from {byId.get(cur)!.label}:</span>
          <div className="dg-chips">
            {out.length ? (
              out.map((t) => (
                <button key={t.label + t.to} type="button" className="dg-chip action" onClick={() => fire(t)}>
                  {t.label} → {byId.get(t.to)!.label}
                </button>
              ))
            ) : (
              <span className="dg-hint">no outgoing transitions</span>
            )}
          </div>
          <button type="button" className="dg-btn" onClick={reset}>
            ↺
          </button>
        </>
      }
      detail={
        <>
          {last && !picked ? (
            <>
              <b>
                {byId.get(last.from)!.label} —{last.label}→ {byId.get(last.to)!.label}
              </b>
              {last.detail && (
                <p>
                  <Rich text={last.detail} />
                </p>
              )}
            </>
          ) : (
            <>
              <b>{shownState.label}</b>
              {shownState.detail && (
                <p>
                  <Rich text={shownState.detail} />
                </p>
              )}
            </>
          )}
          <div className="dg-history">
            {history.map((h, i) => (
              <span key={i}>
                {i > 0 && ' → '}
                {byId.get(h)!.label}
              </span>
            ))}
          </div>
        </>
      }
    >
      <svg className="dg-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={spec.title}>
        <defs>
          {(['a', 'v', 'n'] as const).map((k) => (
            <marker key={k} id={`dg-arr-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className={`dg-mark-${k}`} />
            </marker>
          ))}
        </defs>
        {spec.transitions.map(edge)}
        {spec.states.map((s) => (
          <g key={s.id} className={`dg-state ${s.id === cur ? 'cur' : ''} t-${s.tone ?? 'none'}`} onClick={() => setPicked(s.id)} style={{ cursor: 'pointer' }}>
            <rect x={s.x - NW / 2} y={s.y - NH / 2} width={NW} height={NH} rx={NH / 2} />
            <text x={s.x} y={s.y + 4} textAnchor="middle">
              {s.label}
            </text>
          </g>
        ))}
      </svg>
    </Frame>
  );
}

/* ------------------------------------------------------------------ */
/* Layers                                                              */
/* ------------------------------------------------------------------ */

function Layers({ spec }: { spec: LayersSpec }) {
  const [picked, setPicked] = useState<LayerItem | null>(null);
  const layout = spec.layout ?? 'columns';
  const n = spec.groups.length;
  return (
    <Frame
      title={spec.title}
      kind={layout === 'pyramid' ? 'pyramid' : 'layers'}
      detail={
        picked ? (
          <>
            <b>{picked.label}</b>
            {picked.sub && <span className="dg-answer">{picked.sub}</span>}
            {picked.detail && (
              <p>
                <Rich text={picked.detail} />
              </p>
            )}
          </>
        ) : (
          <Hint>Click any box for details.</Hint>
        )
      }
    >
      <div className={`dg-layers ${layout}`}>
        {spec.groups.map((g, gi) => (
          <div key={g.label} className="dg-layer-wrap" style={layout === 'pyramid' ? { width: `${40 + (60 * gi) / Math.max(1, n - 1)}%` } : undefined}>
            <div
              className={`dg-layer t-${g.tone ?? 'none'} ${picked === g ? 'picked' : ''}`}
              style={{ ['--c' as string]: PALETTE[gi % PALETTE.length] }}
              role="button"
              tabIndex={0}
              onClick={() => setPicked(g)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setPicked(g))}
            >
              <div className="dg-layer-head">
                <b>{g.label}</b>
                {g.sub && <small>{g.sub}</small>}
              </div>
              {g.items && (
                <div className="dg-layer-items">
                  {g.items.map((it) => (
                    <button
                      key={it.label}
                      type="button"
                      className={`dg-item t-${it.tone ?? 'none'} ${picked === it ? 'picked' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPicked(it);
                      }}
                    >
                      {it.label}
                      {it.sub && <small>{it.sub}</small>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {g.arrow !== undefined && gi < n - 1 && (
              <div className="dg-layer-arrow">
                <span>{layout === 'columns' ? '→' : '↓'}</span> {g.arrow}
              </div>
            )}
          </div>
        ))}
      </div>
    </Frame>
  );
}

/* ------------------------------------------------------------------ */
/* Segments                                                            */
/* ------------------------------------------------------------------ */

function Segments({ spec }: { spec: SegmentsSpec }) {
  const [vi, setVi] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const v = spec.variants[vi];
  const total = v.segments.reduce((a, s) => a + s.size, 0);
  const maxTotal = Math.max(...spec.variants.map((x) => x.segments.reduce((a, s) => a + s.size, 0)));
  const seg = picked !== null ? v.segments[picked] : null;
  return (
    <Frame
      title={spec.title}
      kind="layout"
      toolbar={spec.variants.length > 1 ? <Chips value={vi} options={spec.variants.map((x, i) => ({ v: i, label: x.label }))} onChange={(i) => (setVi(i), setPicked(null))} /> : undefined}
      detail={
        seg ? (
          <>
            <b>{seg.label}</b>
            <span className="dg-answer">
              {seg.size} {spec.unit ?? ''}
            </span>
            {seg.detail && (
              <p>
                <Rich text={seg.detail} />
              </p>
            )}
          </>
        ) : (
          <>
            <Hint>Click a segment. </Hint>
            {v.note && (
              <span className="dg-note info">
                <Rich text={v.note} />
              </span>
            )}
          </>
        )
      }
    >
      <div className="dg-seg-bar" style={{ width: `${(total / maxTotal) * 100}%` }}>
        {v.segments.map((s, i) => (
          <button
            key={s.label + i}
            type="button"
            className={`dg-seg ${picked === i ? 'picked' : ''}`}
            style={{ flexGrow: s.size, background: s.color ?? PALETTE[i % PALETTE.length] }}
            onClick={() => setPicked(i)}
            title={`${s.label}: ${s.size} ${spec.unit ?? ''}`}
          >
            <span>{s.text ?? s.label}</span>
          </button>
        ))}
      </div>
      <div className="dg-seg-total">
        total: <b>{total}</b> {spec.unit ?? ''}
      </div>
    </Frame>
  );
}

/* ------------------------------------------------------------------ */
/* Tree                                                                */
/* ------------------------------------------------------------------ */

function TreeView({ spec }: { spec: TreeSpec }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(['0']));
  const [picked, setPicked] = useState<TreeNode | null>(null);
  const all = useRef<string[]>([]);
  all.current = [];
  const walk = (n: TreeNode, path: string, depth: number): ReactNode => {
    all.current.push(path);
    const kids = n.children ?? [];
    const isOpen = open.has(path);
    return (
      <li key={path} className="dg-tree-li">
        <div className={`dg-tree-row t-${n.tone ?? 'none'} ${picked === n ? 'picked' : ''}`} style={{ paddingLeft: depth * 18 }}>
          {kids.length ? (
            <button
              type="button"
              className="dg-twisty"
              aria-label={isOpen ? 'collapse' : 'expand'}
              onClick={() =>
                setOpen((o) => {
                  const x = new Set(o);
                  if (x.has(path)) x.delete(path);
                  else x.add(path);
                  return x;
                })
              }
            >
              {isOpen ? '▾' : '▸'}
            </button>
          ) : (
            <span className="dg-twisty leaf">•</span>
          )}
          <button type="button" className="dg-tree-label" onClick={() => setPicked(n)}>
            <b>{n.label}</b>
            {n.sub && <small>{n.sub}</small>}
          </button>
        </div>
        {kids.length > 0 && isOpen && <ul className="dg-tree">{kids.map((k, i) => walk(k, `${path}.${i}`, depth + 1))}</ul>}
      </li>
    );
  };
  const tree = <ul className="dg-tree root">{walk(spec.root, '0', 0)}</ul>;
  return (
    <Frame
      title={spec.title}
      kind="tree"
      toolbar={
        <span className="dg-transport">
          <button type="button" className="dg-btn" onClick={() => setOpen(new Set(all.current))}>
            expand all
          </button>
          <button type="button" className="dg-btn" onClick={() => setOpen(new Set(['0']))}>
            collapse
          </button>
        </span>
      }
      detail={
        picked ? (
          <>
            <b>{picked.label}</b>
            {picked.detail && (
              <p>
                <Rich text={picked.detail} />
              </p>
            )}
          </>
        ) : (
          <Hint>Expand the branches and click any node for details.</Hint>
        )
      }
    >
      {tree}
    </Frame>
  );
}

/* ------------------------------------------------------------------ */

export function Diagram({ source }: { source: string }) {
  let spec: DiagramSpec;
  try {
    spec = JSON.parse(source) as DiagramSpec;
  } catch (e) {
    return <pre className="diagram">{`Diagram spec error: ${(e as Error).message}`}</pre>;
  }
  switch (spec.type) {
    case 'flow':
      return <Flow spec={spec} />;
    case 'states':
      return <States spec={spec} />;
    case 'layers':
      return <Layers spec={spec} />;
    case 'segments':
      return <Segments spec={spec} />;
    case 'tree':
      return <TreeView spec={spec} />;
    default:
      return <pre className="diagram">Unknown diagram type</pre>;
  }
}
