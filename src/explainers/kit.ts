/*
 * Shared building blocks for explainer scripts.
 *
 * Every video uses the same stage (1280×720, keep content above SAFE_H = 600) and the same handful of
 * visual ideas: threads on lanes, rows of slots (buckets, queues, cores, pool workers), stacks of
 * layers, code that highlights line by line, and the standard intro / recap / outro scenes.
 * Times passed to these helpers are authored scene time in seconds (the engine adds the pace).
 */
import { at, enter, exit, move, type Actor, type Keyframe, type Scene, type Tone } from './engine';

export { at, enter, exit, move };
export type { Actor, Keyframe, Scene, Tone };

type Extra = Partial<Actor>;

/** visible from `a` (fade in) until `b` (fade out) */
export const show = (a: number, b?: number): Keyframe[] => (b === undefined ? enter(a) : [...enter(a), ...exit(b)]);

/** rough rendered width of a line of stage text (bold sans): used for chip widths and layout checks */
export const textWidth = (text: string, size: number) => text.replace(/\*\*|`/g, '').length * size * 0.56;

/* ---------- actors ---------- */

export const box = (id: string, x: number, y: number, w: number, h: number, text: string, extra: Extra = {}): Actor => ({
  id,
  kind: 'box',
  x,
  y,
  w,
  h,
  text,
  size: 30,
  ...extra,
});

/** a pill. Width fits the text unless given. */
export const chip = (id: string, x: number, y: number, text: string, tone: Tone, extra: Extra = {}): Actor => {
  const size = extra.size ?? 24;
  return { id, kind: 'chip', x, y, w: Math.round(Math.max(84, textWidth(text, size) + 40)), h: 44, text, tone, size, ...extra };
};

export const txt = (id: string, x: number, y: number, w: number, text: string, size = 30, extra: Extra = {}): Actor => ({
  id,
  kind: 'text',
  x,
  y,
  w,
  text,
  size,
  align: 'center',
  ...extra,
});

/** full-width centred caption-style line on the stage */
export const line = (id: string, y: number, text: string, size = 30, extra: Extra = {}): Actor => txt(id, 100, y, 1080, text, size, extra);

export const emo = (id: string, x: number, y: number, text: string, size = 72, extra: Extra = {}): Actor => ({
  id,
  kind: 'emoji',
  x,
  y,
  w: size * 1.6,
  text,
  size,
  ...extra,
});

export const arrow = (id: string, x: number, y: number, x2: number, y2: number, extra: Extra = {}): Actor => ({
  id,
  kind: 'arrow',
  x,
  y,
  x2,
  y2,
  size: 26,
  ...extra,
});

/** a code block; `hl` keyframes highlight a line (0-based) */
export const code = (id: string, x: number, y: number, w: number, h: number, text: string, extra: Extra = {}): Actor => ({
  id,
  kind: 'code',
  x,
  y,
  w,
  h,
  text,
  size: 26,
  ...extra,
});
/** height a code block needs for n lines at a font size */
export const codeH = (lines: number, size = 26) => Math.round(lines * size * 1.5 + 36);

/** dashed region with a title in its corner */
export const panel = (id: string, x: number, y: number, w: number, h: number, title: string, tone: Tone, extra: Extra = {}): Actor => ({
  id,
  kind: 'panel',
  x,
  y,
  w,
  h,
  text: title,
  tone,
  ...extra,
});

/** draw an arrow from nothing to full length */
export const drawIn = (t: number, d = 0.7): Keyframe[] => [
  { t: 0, draw: 0, o: 0 },
  { t: Math.max(0, t - 0.15), draw: 0, o: 0 },
  { t, draw: 0, o: 1 },
  { t: t + d, draw: 1, e: 'out' },
];

/* ---------- groups ---------- */

/** lines of text revealed one by one */
export function bullets(
  prefix: string,
  lines: string[],
  o: { x?: number; y: number; w?: number; gap?: number; size?: number; start: number; step: number; align?: 'left' | 'center'; tone?: Tone },
): Actor[] {
  return lines.map((l, i) =>
    txt(`${prefix}${i}`, o.x ?? 130, o.y + i * (o.gap ?? 70), o.w ?? 1020, l, o.size ?? 28, {
      align: o.align ?? 'left',
      tone: o.tone,
      keys: enter(o.start + i * o.step),
    }),
  );
}

export interface Row {
  actors: Actor[];
  /** left x / top y of slot i */
  x: (i: number) => number;
  y: number;
  w: number;
  h: number;
  /** left x for a chip of width cw centred in slot i, and its top y (stacked by j) */
  chipX: (i: number, cw?: number) => number;
  chipY: (j?: number) => number;
  /** centre-top and centre-bottom of slot i (arrow ends) */
  top: (i: number) => [number, number];
  bottom: (i: number) => [number, number];
}

/** n slots side by side: buckets, queue places, CPU cores, pool workers. Centred unless x0 is given. */
export function row(
  prefix: string,
  n: number,
  o: {
    y: number;
    w?: number;
    h?: number;
    gap?: number;
    x0?: number;
    label?: (i: number) => string;
    title?: (i: number) => string;
    tone?: Tone | ((i: number) => Tone);
    appear?: number;
    exit?: number;
    keys?: (i: number) => Keyframe[];
  },
): Row {
  const w = o.w ?? 120;
  const h = o.h ?? 100;
  const gap = o.gap ?? 10;
  const x0 = o.x0 ?? (1280 - (n * (w + gap) - gap)) / 2;
  const x = (i: number) => x0 + i * (w + gap);
  const actors: Actor[] = [];
  for (let i = 0; i < n; i++) {
    const k = [...(o.appear !== undefined ? enter(o.appear + i * 0.06) : []), ...(o.exit !== undefined ? exit(o.exit) : [])];
    const tone = typeof o.tone === 'function' ? o.tone(i) : (o.tone ?? 'ghost');
    actors.push(box(`${prefix}${i}`, x(i), o.y, w, h, o.title?.(i) ?? '', { tone, size: 22, keys: [...k, ...(o.keys?.(i) ?? [])] }));
    if (o.label) actors.push(txt(`${prefix}n${i}`, x(i), o.y + h + 6, w, o.label(i), 20, { tone: 'ghost', keys: k }));
  }
  return {
    actors,
    x,
    y: o.y,
    w,
    h,
    chipX: (i, cw = 96) => x(i) + (w - cw) / 2,
    chipY: (j = 0) => o.y + 12 + j * 54,
    top: (i) => [x(i) + w / 2, o.y],
    bottom: (i) => [x(i) + w / 2, o.y + h],
  };
}

export interface Lane {
  actors: Actor[];
  /** centre line of the lane */
  y: number;
  x0: number;
  x1: number;
}

/** a horizontal thread lane: a label on the left and a faint track to the right */
export function lane(id: string, label: string, tone: Tone, y: number, o: { x0?: number; x1?: number; appear?: number; exit?: number; labelW?: number } = {}): Lane {
  const lw = o.labelW ?? 170;
  const x0 = o.x0 ?? 60;
  const x1 = o.x1 ?? 1220;
  const k = [...enter(o.appear ?? 0.3), ...(o.exit !== undefined ? exit(o.exit) : [])];
  return {
    actors: [
      chip(`${id}l`, x0, y - 22, label, tone, { w: lw, size: 22, keys: k }),
      { id: `${id}t`, kind: 'rule', x: x0 + lw + 14, y: y - 1, w: x1 - x0 - lw - 14, keys: k },
    ],
    y,
    x0: x0 + lw + 24,
    x1,
  };
}

/** a block of work on a lane that grows from its left edge, like a timeline bar */
export function bar(id: string, ln: Lane, x: number, w: number, text: string, tone: Tone, o: { at: number; d?: number; exit?: number; h?: number } & Extra): Actor {
  const { at: t, d = 0.8, exit: ex, h = 40, ...extra } = o;
  // the label appears once the bar is nearly full grown, so it never spills out of a thin bar
  return box(id, x, ln.y - h / 2, w, h, '', {
    tone,
    size: 20,
    ...extra,
    keys: [
      { t: 0, o: 0, w: 0 },
      { t, o: 0, w: 0 },
      { t: t + 0.15, o: 1 },
      { t: t + d, w, e: 'out' },
      { t: t + d * 0.8, text },
      ...(ex !== undefined ? exit(ex) : []),
      ...(extra.keys ?? []),
    ],
  });
}

/** boxes stacked top to bottom (layers, call stacks, filter chains) */
export function stack(
  prefix: string,
  items: { text: string; sub?: string; tone?: Tone }[],
  o: { x: number; y: number; w: number; h: number; gap?: number; start: number; step: number; size?: number },
): Actor[] {
  return items.map((it, i) =>
    box(`${prefix}${i}`, o.x, o.y + i * (o.h + (o.gap ?? 12)), o.w, o.h, it.text, {
      sub: it.sub,
      tone: it.tone ?? 'none',
      size: o.size ?? 26,
      keys: enter(o.start + i * o.step),
    }),
  );
}

/* ---------- standard scenes ---------- */

export function scene(id: string, title: string, dur: number, actors: Actor[], say: [number, string][]): Scene {
  return { id, title, dur, actors, say };
}

/** opening title card */
export function introScene(o: { title: string; subtitle: string; emoji: string; say: [number, string][]; dur?: number }): Scene {
  return scene('intro', o.title.replace(/\*\*|\n/g, ' ').replace(/\s+/g, ' ').trim(), o.dur ?? 9, [
    txt('t', 140, 170, 1000, o.title, 64, { weight: 800, keys: enter(0.3, 0.6) }),
    txt('s', 140, 355, 1000, o.subtitle, 30, { tone: 'ghost', keys: enter(1.3) }),
    emo('e', 340, 465, o.emoji, 52, { w: 600, keys: enter(2.2) }),
  ], o.say);
}

/** recap: [line shown on screen, sentence said] */
export function recapScene(items: [string, string][], intro = 'Quick recap.'): Scene {
  const step = 3.2;
  return scene(
    'recap',
    'Recap',
    2.5 + items.length * step + 2,
    [
      txt('h', 140, 60, 1000, 'Recap', 44, { weight: 800, keys: enter(0.2) }),
      ...items.map(([shown], i) => txt(`r${i}`, 120, 140 + i * (items.length > 5 ? 68 : 80), 1060, shown, 27, { align: 'left', keys: enter(2.5 + i * step) })),
    ],
    [[0.3, intro], ...items.map(([, said], i): [number, string] => [2.5 + i * step, said])],
  );
}

/** closing card pointing at the lesson's playground */
export function outroScene(o: { lab: string; blurb: string; said: string }): Scene {
  return scene('outro', 'Try it yourself', 8, [
    txt('t', 140, 170, 1000, 'Now try it yourself', 48, { weight: 800, keys: enter(0.3) }),
    txt('u', 140, 270, 1000, 'thejavaloom.vercel.app', 44, { tone: 'java', weight: 800, keys: enter(1) }),
    txt('s', 140, 350, 1000, `${o.lab} · ${o.blurb}`, 26, { tone: 'ghost', keys: enter(1.8) }),
  ], [[0.3, o.said]]);
}
