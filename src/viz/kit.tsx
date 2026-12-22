import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';

/* ------------------------------------------------------------------ */
/* Simulation primitives                                               */
/* ------------------------------------------------------------------ */

export type LogLevel = 'ok' | 'warn' | 'err' | 'info';
export interface LogEntry {
  t: number;
  level: LogLevel;
  text: string;
}

export interface SimBase {
  tick: number;
  log: LogEntry[];
}

/** Prepend a log line (newest first), capped. */
export function addLog<S extends SimBase>(s: S, level: LogLevel, text: string): S {
  return { ...s, log: [{ t: s.tick, level, text }, ...s.log].slice(0, 80) };
}

export function useSim<S extends SimBase>(init: () => S, step: (s: S) => S) {
  const [state, setState] = useState<S>(init);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(2);
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setState((s) => stepRef.current(s)), 1000 / speed);
    return () => window.clearInterval(id);
  }, [running, speed]);

  return {
    state,
    setState,
    running,
    setRunning,
    speed,
    setSpeed,
    stepOnce: () => setState((s) => stepRef.current(s)),
    reset: (next?: S) => {
      setRunning(false);
      setState(next ?? init());
    },
  };
}

export const rand = (n: number) => Math.floor(Math.random() * n);
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const fmt = (n: number, d = 0) =>
  Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }) : '–';

/** Percentile of a numeric array. */
export function pct(arr: number[], p: number): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

/* ------------------------------------------------------------------ */
/* "Tried" scenario tracking                                           */
/* ------------------------------------------------------------------ */

const TRIED_KEY = 'jl-tried-v1';
function loadTried(): Record<string, string[]> {
  try {
    return JSON.parse(localStorage.getItem(TRIED_KEY) || '{}');
  } catch {
    return {};
  }
}

export function useTried(id: string) {
  const [tried, setTried] = useState<string[]>(() => loadTried()[id] ?? []);
  const mark = (sid: string) =>
    setTried((t) => {
      if (t.includes(sid)) return t;
      const next = [...t, sid];
      try {
        const all = loadTried();
        all[id] = next;
        localStorage.setItem(TRIED_KEY, JSON.stringify(all));
      } catch {
        /* ignore */
      }
      return next;
    });
  return { tried, mark };
}

/* ------------------------------------------------------------------ */
/* Small controls                                                      */
/* ------------------------------------------------------------------ */

export function Seg<T extends string | number>({
  value,
  options,
  onChange,
  labels,
}: {
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  labels?: Partial<Record<string, string>>;
}) {
  return (
    <div className="pg-seg" role="group">
      {options.map((o) => (
        <button key={String(o)} type="button" className={o === value ? 'is-active' : ''} onClick={() => onChange(o)}>
          {labels?.[String(o)] ?? String(o)}
        </button>
      ))}
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  unit = '',
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  unit?: string;
  format?: (v: number) => string;
}) {
  return (
    <label className="pg-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <b>{format ? format(value) : `${value}${unit}`}</b>
    </label>
  );
}

export function Toggle({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="pg-toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="pg-row">
      <span>{label}</span>
      {children}
    </div>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pg-group">
      <div className="pg-group-title">{title}</div>
      <div className="pg-group-body">{children}</div>
    </div>
  );
}

export function Btn({
  children,
  onClick,
  kind = '',
  title,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  kind?: '' | 'primary' | 'danger' | 'ghost';
  title?: string;
  disabled?: boolean;
}) {
  return (
    <button type="button" className={`pg-btn ${kind}`} onClick={onClick} title={title} disabled={disabled}>
      {children}
    </button>
  );
}

/** Tiny bar sparkline. */
export function Spark({
  data,
  max,
  height = 44,
  color = 'var(--pg-accent)',
  threshold,
  label,
}: {
  data: number[];
  max?: number;
  height?: number;
  color?: string | ((v: number, i: number) => string);
  threshold?: number;
  label?: string;
}) {
  const m = Math.max(max ?? 0, ...data, threshold ?? 0, 1);
  const n = Math.max(data.length, 1);
  const w = 100 / n;
  return (
    <div className="pg-spark">
      {label && <span className="pg-spark-label">{label}</span>}
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ height }} aria-hidden>
        {data.map((v, i) => {
          const h = (v / m) * (height - 2);
          const c = typeof color === 'function' ? color(v, i) : color;
          return <rect key={i} x={i * w + 0.15} y={height - h} width={Math.max(w - 0.3, 0.2)} height={h} fill={c} rx={0.3} />;
        })}
        {threshold !== undefined && (
          <line
            x1={0}
            x2={100}
            y1={height - (threshold / m) * (height - 2)}
            y2={height - (threshold / m) * (height - 2)}
            stroke="var(--pg-bad)"
            strokeDasharray="2 1.5"
            strokeWidth={0.6}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    </div>
  );
}


/* ------------------------------------------------------------------ */
/* Text that must never be shown half cut                              */
/* ------------------------------------------------------------------ */

const FIT_SELECTOR = '.vz-bar > span, .vz-fit, .dg-seg > span';

/**
 * After every render (and on resize), hide labels that don't fit their box instead of letting
 * them be cut in half. The segment/bar itself stays visible; its title/legend still names it.
 * Returns how many labels are currently hidden.
 */
export function useFitLabels(root: RefObject<HTMLElement | null>, selector = FIT_SELECTOR, onChange?: (hidden: Set<Element>) => void) {
  const [tick, setTick] = useState(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const items = [...el.querySelectorAll<HTMLElement>(selector)];
    items.forEach((x) => x.classList.remove('fit-hide')); // write
    const over = items.filter((x) => x.textContent?.trim() && (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 1)); // read
    over.forEach((x) => x.classList.add('fit-hide')); // write
    onChange?.(new Set(over));
  });
  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== w) {
        w = el.clientWidth;
        setTick((t) => t + 1);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [root]);
  return tick;
}

/** A one-line label that falls back to a shorter form, then to no text, rather than being clipped. */
export function FitText({ text, short, style, className }: { text: string; short?: string; style?: CSSProperties; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [st, setSt] = useState({ text, lvl: 0, w: -1 });
  const lvl = st.text === text ? st.lvl : 0;
  const max = short && short !== text ? 2 : 1;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.clientWidth;
    if (st.text !== text || st.w !== w) {
      if (st.text !== text || st.lvl !== 0 || st.w !== w) setSt({ text, lvl: 0, w });
      return;
    }
    if (el.scrollWidth > el.clientWidth + 1 && lvl < max) setSt({ text, lvl: lvl + 1, w });
  });
  const shown = lvl === 0 ? text : lvl === 1 && max === 2 ? short! : '';
  return (
    <span ref={ref} title={text} className={className} style={{ ...style, display: 'block', whiteSpace: 'nowrap', overflow: 'hidden' }}>
      {shown || '\u00a0'}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Playground shell                                                    */
/* ------------------------------------------------------------------ */

export type Tone = 'ok' | 'warn' | 'bad' | '';
export interface Metric {
  label: string;
  value: ReactNode;
  tone?: Tone;
}

export interface Scenario {
  id: string;
  label: string;
  tag?: string;
  /** What to watch for — shown above the stage when selected */
  note: string;
  run: () => void;
}

export interface PlaygroundProps {
  id: string;
  title: string;
  metrics: Metric[];
  stage: ReactNode;
  controls?: ReactNode;
  scenarios?: Scenario[];
  log?: LogEntry[];
  /** Transport (omit for static/calculator widgets) */
  sim?: {
    running: boolean;
    setRunning: (b: boolean) => void;
    stepOnce: () => void;
    reset: () => void;
    speed: number;
    setSpeed: (n: number) => void;
    tick: number;
    tickLabel?: string;
  };
  footer?: ReactNode;
  /** set false when the stage already explains each scenario's outcome */
  showScenarioNote?: boolean;
}

export function Playground({ id, title, metrics, stage, controls, scenarios, log, sim, footer, showScenarioNote = true }: PlaygroundProps) {
  const { tried, mark } = useTried(id);
  const [active, setActive] = useState<Scenario | null>(null);
  const [tag, setTag] = useState('all');
  const tags = scenarios ? ['all', ...Array.from(new Set(scenarios.map((s) => s.tag).filter(Boolean) as string[]))] : [];
  const shown = scenarios?.filter((s) => tag === 'all' || s.tag === tag) ?? [];
  const root = useRef<HTMLDivElement>(null);
  useFitLabels(root);

  return (
    <div className="pg" ref={root}>
      <div className="pg-top">
        {sim ? (
          <div className="pg-transport">
            <Btn kind="primary" onClick={() => sim.setRunning(!sim.running)}>
              {sim.running ? '❚❚ Pause' : '▶ Run'}
            </Btn>
            <Btn onClick={sim.stepOnce} title="Advance one tick">
              Step
            </Btn>
            <Btn
              kind="ghost"
              onClick={() => {
                sim.reset();
                setActive(null);
              }}
            >
              ↺ Reset
            </Btn>
            <label className="pg-speed">
              speed
              <input type="range" min={0.5} max={8} step={0.5} value={sim.speed} onChange={(e) => sim.setSpeed(Number(e.target.value))} />
              <b>{sim.speed}×</b>
            </label>
            <span className="pg-tick">
              {sim.tickLabel ?? 'tick'} {sim.tick}
            </span>
          </div>
        ) : (
          <div className="pg-transport">
            <span className="pg-title-inline">{title}</span>
          </div>
        )}
        <div className="pg-metrics">
          {metrics.map((m) => (
            <div key={m.label} className={`pg-metric ${m.tone ? `t-${m.tone}` : ''} ${typeof m.value === 'string' && m.value.length > 12 ? 'long' : ''}`}>
              <b>{m.value}</b>
              <span>{m.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className={`pg-body ${controls || scenarios ? '' : 'no-side'}`}>
        <div className="pg-stage">
          {active && showScenarioNote && (
            <div className="pg-note">
              <b>💡 {active.label}</b>
              <span>{active.note}</span>
            </div>
          )}
          {stage}
        </div>
        {(controls || scenarios) && (
          <div className="pg-side">
            {scenarios && scenarios.length > 0 && (
              <div className="pg-panel">
                <div className="pg-panel-label">
                  Break-it scenarios · {tried.filter((t) => scenarios.some((s) => s.id === t)).length}/{scenarios.length} tried
                </div>
                {tags.length > 2 && (
                  <div className="pg-chips">
                    {tags.map((t) => (
                      <button key={t} type="button" className={`pg-chip ${t === tag ? 'is-active' : ''}`} onClick={() => setTag(t)}>
                        {t}
                      </button>
                    ))}
                  </div>
                )}
                <ul className="pg-scenarios">
                  {shown.map((s) => (
                    <li key={s.id} className={active?.id === s.id ? 'is-active' : ''}>
                      <button
                        type="button"
                        onClick={() => {
                          mark(s.id);
                          setActive(s);
                          s.run();
                        }}
                      >
                        <span className={`pg-check ${tried.includes(s.id) ? 'done' : ''}`}>{tried.includes(s.id) ? '✓' : '○'}</span>
                        <span>{s.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {controls && (
              <div className="pg-panel">
                <div className="pg-panel-label">Controls</div>
                {controls}
              </div>
            )}
          </div>
        )}
      </div>

      {footer}

      {log && (
        <div className="pg-log">
          <div className="pg-panel-label">Event log · newest first</div>
          {/* scrollable, so keyboard users need to be able to focus it */}
          <ol tabIndex={0} aria-label="Event log">
            {log.length === 0 && <li className="pg-log-info">Press ▶ Run or pick a scenario.</li>}
            {log.slice(0, 40).map((l, i) => (
              <li key={`${l.t}-${i}-${l.text}`} className={`pg-log-${l.level}`}>
                <span className="pg-log-t">t{l.t}</span> {l.text}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

/** Animated packet dots along a horizontal lane, for flow visuals. */
export function Lane({ items, label }: { items: { id: string | number; pos: number; color?: string; title?: string }[]; label?: string }) {
  return (
    <div className="pg-lane">
      {label && <span className="pg-lane-label">{label}</span>}
      <div className="pg-lane-track">
        {items.map((it) => (
          <span
            key={it.id}
            className="pg-dot"
            title={it.title}
            style={{ left: `${clamp(it.pos, 0, 1) * 100}%`, background: it.color ?? 'var(--pg-accent)' }}
          />
        ))}
      </div>
    </div>
  );
}
