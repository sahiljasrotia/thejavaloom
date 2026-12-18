import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { renderInline } from '../markdown';
import { useFitLabels } from './kit';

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

interface Bite {
  emoji: string;
  title: string;
  text: string;
  /** one-line takeaway, shown highlighted */
  punch?: string;
  tone?: Tone;
}
interface BitesQuiz {
  q: string;
  options: string[];
  answer: number;
  why: string;
}
interface BitesSpec {
  type: 'bites';
  title: string;
  cards: Bite[];
  quiz?: BitesQuiz;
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

interface ComicChar {
  /** a face or object emoji */
  emoji: string;
  name: string;
  say?: string;
  tone?: Tone;
}
interface ComicTable {
  label?: string;
  badge?: string;
  tone?: Tone;
  cap: number;
  /** bin index → keys in that bin */
  items?: Record<string, string[]>;
  highlight?: number[];
  locked?: number[];
  moved?: number[];
}
interface ComicPanel {
  title: string;
  /** narrator caption at the top of the panel */
  scene?: string;
  chars: ComicChar[];
  tables?: ComicTable[];
  lost?: string[];
  /** what's really going on, in plain technical terms */
  fact: string;
}
interface ComicSpec {
  type: 'comic';
  title: string;
  panels: ComicPanel[];
}

export type DiagramSpec = FlowSpec | StatesSpec | LayersSpec | SegmentsSpec | TreeSpec | ComicSpec | BitesSpec;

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

  // Box width fits its label, so long names like TRANSIENT_FAILURE stay inside their box.
  const nodeW = (id: string) => Math.max(NW, Math.round(byId.get(id)!.label.length * 7.6 + 28));

  // Pass 1: edge geometry.
  const geo = spec.transitions.map((t) => {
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
    const clip = (id: string, x: number, y: number, tx: number, ty: number) => {
      const ddx = tx - x;
      const ddy = ty - y;
      const k = Math.min((nodeW(id) / 2 + 4) / Math.max(Math.abs(ddx), 1e-6), (NH / 2 + 4) / Math.max(Math.abs(ddy), 1e-6));
      return [x + ddx * Math.min(k, 1), y + ddy * Math.min(k, 1)];
    };
    const cx = (a.x + b.x) / 2 + nx * bend;
    const cy = (a.y + b.y) / 2 + ny * bend;
    const [sx, sy] = clip(t.from, a.x, a.y, cx, cy);
    const [ex, ey] = clip(t.to, b.x, b.y, cx, cy);
    return { t, bend, nx, ny, sx, sy, cx, cy, ex, ey };
  });

  // Pass 2: place each label at the best nearby spot that avoids boxes, other labels and the canvas edge.
  type Box = { l: number; r: number; t: number; b: number };
  const hit = (p: Box, q: Box) => p.l < q.r && p.r > q.l && p.t < q.b && p.b > q.t;
  const nodeBoxes: Box[] = spec.states.map((s) => ({ l: s.x - nodeW(s.id) / 2 - 3, r: s.x + nodeW(s.id) / 2 + 3, t: s.y - NH / 2 - 3, b: s.y + NH / 2 + 3 }));
  const placed: Box[] = [];
  const labels = geo.map((g) => {
    const w = g.t.label.length * 6.5 + 6;
    const pref = g.bend === 0 ? -1 : Math.sign(g.bend);
    let best: { x: number; y: number; anchor: 'start' | 'end' | 'middle'; box: Box; score: number } | null = null;
    for (const [i, tt] of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78].entries()) {
      // point on the quadratic curve
      const px = (1 - tt) ** 2 * g.sx + 2 * (1 - tt) * tt * g.cx + tt ** 2 * g.ex;
      const py = (1 - tt) ** 2 * g.sy + 2 * (1 - tt) * tt * g.cy + tt ** 2 * g.ey;
      for (const side of [pref, -pref]) {
        for (const dist of [12, 20, 30]) {
          const x = px + g.nx * side * dist;
          const y = py + g.ny * side * dist;
          const anchor: 'start' | 'end' | 'middle' = Math.abs(g.nx) > 0.35 ? (g.nx * side > 0 ? 'start' : 'end') : 'middle';
          const l = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
          const box = { l, r: l + w, t: y - 7, b: y + 7 };
          let score = i * 2 + (side === pref ? 0 : 3) + (dist - 12) / 4;
          if (box.l < 2 || box.r > W - 2 || box.t < 2 || box.b > H - 2) score += 100;
          if (nodeBoxes.some((n) => hit(box, n))) score += 200;
          if (placed.some((q) => hit(box, q))) score += 150;
          if (!best || score < best.score) best = { x, y, anchor, box, score };
        }
      }
    }
    placed.push(best!.box);
    return best!;
  });

  const edge = (g: (typeof geo)[number], k: number) => {
    const active = last === g.t;
    const avail = g.t.from === cur;
    return (
      <g key={k} className={`dg-edge ${active ? 'active' : ''} ${avail ? 'avail' : ''}`} onClick={() => avail && fire(g.t)} style={{ cursor: avail ? 'pointer' : 'default' }}>
        <path d={`M${g.sx},${g.sy} Q${g.cx},${g.cy} ${g.ex},${g.ey}`} fill="none" markerEnd={`url(#dg-arr-${active ? 'a' : avail ? 'v' : 'n'})`} />
      </g>
    );
  };
  // labels are drawn last, on top of every box and line, with a halo in the background colour
  const edgeLabel = (g: (typeof geo)[number], k: number) => {
    const active = last === g.t;
    const avail = g.t.from === cur;
    const p = labels[k];
    return (
      <g key={`l${k}`} className={`dg-edge dg-edge-label ${active ? 'active' : ''} ${avail ? 'avail' : ''}`} onClick={() => avail && fire(g.t)} style={{ cursor: avail ? 'pointer' : 'default' }}>
        <text x={p.x} y={p.y + 4} textAnchor={p.anchor}>
          {g.t.label}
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
        {geo.map(edge)}
        {spec.states.map((s) => (
          <g key={s.id} className={`dg-state ${s.id === cur ? 'cur' : ''} t-${s.tone ?? 'none'}`} onClick={() => setPicked(s.id)} style={{ cursor: 'pointer' }}>
            <rect x={s.x - nodeW(s.id) / 2} y={s.y - NH / 2} width={nodeW(s.id)} height={NH} rx={NH / 2} />
            <text x={s.x} y={s.y + 4} textAnchor="middle">
              {s.label}
            </text>
          </g>
        ))}
        {geo.map(edgeLabel)}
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
  // labels that don't fit their segment are hidden, and listed in a small legend instead
  const barRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<number[]>([]);
  useFitLabels(barRef, '.dg-seg > span', (set) => {
    const idx = [...(barRef.current?.querySelectorAll('.dg-seg > span') ?? [])].flatMap((el, i) => (set.has(el) ? [i] : []));
    setHidden((h) => (h.join() === idx.join() ? h : idx));
  });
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
      <div className="dg-seg-bar" ref={barRef} style={{ width: `${(total / maxTotal) * 100}%` }}>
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
      {hidden.length > 0 && (
        <div className="dg-seg-legend">
          {hidden.map((i) => {
            const s = v.segments[i];
            if (!s) return null;
            return (
              <button key={i} type="button" onClick={() => setPicked(i)}>
                <i style={{ background: s.color ?? PALETTE[i % PALETTE.length] }} />
                {s.text ?? s.label}
              </button>
            );
          })}
        </div>
      )}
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
/* Comic strip (a story told in panels, for visual learners)            */
/* ------------------------------------------------------------------ */

function ComicTableSketch({ t }: { t: ComicTable }) {
  const cols = Math.min(t.cap, 8);
  return (
    <div className={`dg-comic-table t-${t.tone ?? 'none'}`}>
      {(t.label || t.badge) && (
        <div className="dg-comic-table-head">
          {t.label && <span>{t.label}</span>}
          {t.badge && <b>{t.badge}</b>}
        </div>
      )}
      <div className="dg-comic-bins" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: t.cap }, (_, i) => {
          const keys = t.items?.[String(i)] ?? [];
          const cls = [t.highlight?.includes(i) && 'hl', t.locked?.includes(i) && 'locked', t.moved?.includes(i) && 'moved'].filter(Boolean).join(' ');
          return (
            <div key={i} className={`dg-comic-bin ${cls}`}>
              <small>
                {i}
                {t.locked?.includes(i) ? ' 🔒' : ''}
              </small>
              {t.moved?.includes(i) ? (
                <span className="dg-comic-fwd" title="moved: a ForwardingNode points to the new table">
                  <span className="long">moved →</span>
                  <span className="short">→</span>
                </span>
              ) : keys.map((k) => <span key={k} className="dg-comic-key">{k}</span>)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ComicPanelView({ p, n, total }: { p: ComicPanel; n: number; total: number }) {
  return (
    <div className="dg-comic-panel">
      <div className="dg-comic-ink" aria-hidden />
      <div className="dg-comic-num">
        {n}/{total} · {p.title}
      </div>
      {p.scene && <div className="dg-comic-scene">{p.scene}</div>}
      <div className="dg-comic-cast">
        {p.chars.map((c, i) => (
          <div key={i} className={`dg-comic-char t-${c.tone ?? 'none'}`}>
            {c.say ? (
              <div className="dg-comic-bubble">
                <div className="dg-comic-ink" aria-hidden />
                <span>{c.say}</span>
              </div>
            ) : (
              <div className="dg-comic-bubble empty" />
            )}
            <div className="dg-comic-face" aria-hidden>
              {c.emoji}
            </div>
            <div className="dg-comic-name">{c.name}</div>
          </div>
        ))}
      </div>
      {p.tables?.map((t, i) => <ComicTableSketch key={i} t={t} />)}
      {p.lost && p.lost.length > 0 && (
        <div className="dg-comic-lost">
          lost forever: {p.lost.map((k) => <s key={k}>{k}</s>)}
        </div>
      )}
    </div>
  );
}

function Comic({ spec }: { spec: ComicSpec }) {
  const [i, setI] = useState(0);
  const [all, setAll] = useState(false);
  const [playing, setPlaying] = useState(false);
  const n = spec.panels.length;
  useEffect(() => {
    if (!playing) return;
    if (i >= n - 1) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => setI((x) => x + 1), 4200);
    return () => window.clearTimeout(id);
  }, [playing, i, n]);
  const p = spec.panels[i];
  return (
    <Frame
      title={spec.title}
      kind="comic"
      toolbar={
        <>
          {!all && (
            <>
              <button type="button" className="dg-btn" aria-label="Previous panel" disabled={i === 0} onClick={() => (setPlaying(false), setI(i - 1))}>
                ‹
              </button>
              <button type="button" className="dg-btn primary" onClick={() => (i >= n - 1 ? (setI(0), setPlaying(true)) : setPlaying(!playing))}>
                {playing ? '❚❚ Pause' : i >= n - 1 ? '↺ Replay' : '▶ Play'}
              </button>
              <button type="button" className="dg-btn" aria-label="Next panel" disabled={i === n - 1} onClick={() => (setPlaying(false), setI(i + 1))}>
                ›
              </button>
              <span className="dg-comic-dots" aria-hidden>
                {spec.panels.map((_, k) => (
                  <button key={k} type="button" className={k === i ? 'on' : ''} onClick={() => (setPlaying(false), setI(k))} tabIndex={-1} />
                ))}
              </span>
            </>
          )}
          <button type="button" className="dg-btn" onClick={() => (setPlaying(false), setAll(!all))}>
            {all ? 'One panel at a time' : 'Show all panels'}
          </button>
        </>
      }
      detail={
        all ? (
          <Hint>Each panel’s “what’s really going on” note is under it.</Hint>
        ) : (
          <>
            <b>🔍 What’s really going on</b>
            <p>
              <Rich text={p.fact} />
            </p>
          </>
        )
      }
    >
      {all ? (
        <div className="dg-comic-grid">
          {spec.panels.map((q, k) => (
            <div key={k}>
              <ComicPanelView p={q} n={k + 1} total={n} />
              <p className="dg-comic-fact">
                🔍 <Rich text={q.fact} />
              </p>
            </div>
          ))}
        </div>
      ) : (
        <ComicPanelView p={p} n={i + 1} total={n} />
      )}
    </Frame>
  );
}

/* ------------------------------------------------------------------ */
/* Bites: a 2-minute card deck for short attention windows              */
/* ------------------------------------------------------------------ */

function Bites({ spec }: { spec: BitesSpec }) {
  const total = spec.cards.length + (spec.quiz ? 1 : 0);
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const touch = useRef<number | null>(null);
  const go = (n: number) => setI(Math.max(0, Math.min(total - 1, n)));
  const card = i < spec.cards.length ? spec.cards[i] : null;
  const quiz = !card ? spec.quiz : undefined;
  const last = i === total - 1;

  const onTap = (e: ReactMouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    const r = e.currentTarget.getBoundingClientRect();
    go(e.clientX - r.left < r.width * 0.3 ? i - 1 : i + 1);
  };

  return (
    <Frame
      title={spec.title}
      kind="2 min"
      toolbar={
        <div className="dg-bites-bar" aria-hidden>
          {Array.from({ length: total }, (_, k) => (
            <span key={k} className={k < i ? 'done' : k === i ? 'on' : ''} onClick={() => go(k)} />
          ))}
        </div>
      }
      detail={
        <div className="dg-bites-nav">
          <button type="button" className="dg-btn" disabled={i === 0} onClick={() => go(i - 1)} aria-label="Previous card">
            ‹ Back
          </button>
          <span className="dg-count">
            {i + 1} / {total}
          </span>
          {last ? (
            <button type="button" className="dg-btn" onClick={() => (setI(0), setPick(null))}>
              ↺ Again
            </button>
          ) : (
            <button type="button" className="dg-btn primary" onClick={() => go(i + 1)}>
              Next ›
            </button>
          )}
        </div>
      }
    >
      <div
        className={`dg-bite t-${card?.tone ?? (quiz ? 'info' : 'none')}`}
        onClick={onTap}
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current == null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 40) go(dx < 0 ? i + 1 : i - 1);
        }}
        key={i}
      >
        {card && (
          <>
            <div className="dg-bite-emoji" aria-hidden>
              {card.emoji}
            </div>
            <h4>{card.title}</h4>
            <p>
              <Rich text={card.text} />
            </p>
            {card.punch && (
              <div className="dg-bite-punch">
                <Rich text={card.punch} />
              </div>
            )}
            {i === 0 && <div className="dg-bite-hint">tap or swipe →</div>}
          </>
        )}
        {quiz && (
          <>
            <div className="dg-bite-emoji" aria-hidden>
              🧠
            </div>
            <h4>Quick check</h4>
            <p>
              <Rich text={quiz.q} />
            </p>
            <div className="dg-bite-opts">
              {quiz.options.map((o, k) => (
                <button
                  key={k}
                  type="button"
                  className={pick == null ? '' : k === quiz.answer ? 'right' : k === pick ? 'wrong' : 'dim'}
                  onClick={() => setPick(k)}
                  disabled={pick != null}
                >
                  <Rich text={o} />
                </button>
              ))}
            </div>
            {pick != null && (
              <div className={`dg-bite-punch ${pick === quiz.answer ? '' : 'miss'}`}>
                {pick === quiz.answer ? '✅ Nailed it. ' : '❌ Not quite. '}
                <Rich text={quiz.why} />
              </div>
            )}
          </>
        )}
      </div>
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
    case 'comic':
      return <Comic spec={spec} />;
    case 'bites':
      return <Bites spec={spec} />;
    default:
      return <pre className="diagram">Unknown diagram type</pre>;
  }
}
