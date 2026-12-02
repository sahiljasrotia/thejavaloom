import { Group, Playground, Slider, Toggle, useSim, type LogEntry, type LogLevel, type Scenario, type SimBase } from '../kit';

type Lane = 0 | 1 | 2 | 3; // client, api, store, provider
const LANES = ['Mobile client', 'Payments API', 'idempotency_keys', 'Card provider'];
interface Msg {
  from: Lane;
  to: Lane;
  text: string;
  level: LogLevel;
  lost?: boolean;
  self?: boolean;
}
interface Cfg {
  dropFirst: boolean;
  retries: number;
  key: boolean;
  doubleClick: boolean;
}
interface S extends SimBase {
  cfg: Cfg;
  i: number;
}
const DEF: Cfg = { dropFirst: true, retries: 2, key: false, doubleClick: false };

function script(c: Cfg) {
  const m: Msg[] = [];
  let charges = 0;
  let stored = false; // completed response stored
  let inProgress = false;
  let clientResult = '';
  const K = 'Idempotency-Key: 7f3a…';
  const handle = (label: string): 'ok' | 'conflict' | 'replay' => {
    if (c.key) {
      if (stored) {
        m.push({ from: 1, to: 2, text: 'SELECT … WHERE key = 7f3a', level: 'info' });
        m.push({ from: 2, to: 1, text: 'COMPLETED → stored 201 response', level: 'ok' });
        return 'replay';
      }
      if (inProgress) {
        m.push({ from: 1, to: 2, text: 'INSERT key (unique) …', level: 'info' });
        m.push({ from: 2, to: 1, text: 'duplicate key: IN_PROGRESS', level: 'warn' });
        return 'conflict';
      }
      m.push({ from: 1, to: 2, text: 'INSERT key, status = IN_PROGRESS', level: 'info' });
      inProgress = true;
    }
    m.push({ from: 1, to: 3, text: `charge $49.00 (${label})`, level: 'info' });
    charges += 1;
    m.push({ from: 3, to: 1, text: `charged ✓ (#${charges})`, level: charges > 1 ? 'err' : 'ok' });
    if (c.key) {
      m.push({ from: 1, to: 2, text: 'UPDATE status = COMPLETED, response = 201', level: 'info' });
      stored = true;
      inProgress = false;
    }
    return 'ok';
  };

  if (c.doubleClick) {
    m.push({ from: 0, to: 1, text: `POST /payments  (tap 1)${c.key ? `  ${K}` : ''}`, level: 'info' });
    m.push({ from: 0, to: 1, text: `POST /payments  (tap 2, 40 ms later)${c.key ? `  ${K}` : ''}`, level: 'info' });
    if (c.key) {
      m.push({ from: 1, to: 2, text: 'tap 1: INSERT key, status = IN_PROGRESS', level: 'info' });
      m.push({ from: 1, to: 2, text: 'tap 2: INSERT key …', level: 'info' });
      m.push({ from: 2, to: 1, text: 'tap 2: unique violation (IN_PROGRESS)', level: 'warn' });
      m.push({ from: 1, to: 3, text: 'charge $49.00 (tap 1)', level: 'info' });
      charges += 1;
      m.push({ from: 3, to: 1, text: 'charged ✓ (#1)', level: 'ok' });
      m.push({ from: 1, to: 2, text: 'UPDATE status = COMPLETED, response = 201', level: 'info' });
      m.push({ from: 1, to: 0, text: '409 Conflict (tap 2: already processing)', level: 'warn' });
      m.push({ from: 1, to: 0, text: '201 Created (tap 1)', level: 'ok' });
      clientResult = 'one payment';
    } else {
      handle('tap 1');
      handle('tap 2');
      m.push({ from: 1, to: 0, text: '201 Created (tap 1)', level: 'ok' });
      m.push({ from: 1, to: 0, text: '201 Created (tap 2, different paymentId)', level: 'err' });
      clientResult = 'two payments';
    }
    return { m, charges, clientResult };
  }

  const attempts = 1 + c.retries;
  for (let a = 1; a <= attempts; a++) {
    m.push({ from: 0, to: 1, text: `POST /payments${a > 1 ? ` (retry ${a - 1})` : ''}${c.key ? `  ${K}` : ''}`, level: 'info' });
    const r = handle(`attempt ${a}`);
    if (r === 'replay') {
      m.push({ from: 1, to: 0, text: '201 Created (replayed from store — no new charge)', level: 'ok' });
      clientResult = 'success';
      break;
    }
    const lost = c.dropFirst && a === 1;
    m.push({ from: 1, to: 0, text: lost ? '201 Created  ✂ lost (connection reset)' : '201 Created', level: lost ? 'warn' : 'ok', lost });
    if (!lost) {
      clientResult = 'success';
      break;
    }
    m.push({ from: 0, to: 0, text: 'read timeout after 10 s → "did it go through?"', level: 'warn', self: true });
    if (a === attempts) clientResult = 'unknown state';
  }
  return { m, charges, clientResult };
}

export default function Idempotency() {
  const sim = useSim<S>(
    () => ({ tick: 0, log: [], cfg: DEF, i: 0 }),
    (s) => {
      const n = script(s.cfg).m.length;
      return s.i >= n ? s : { ...s, tick: s.tick + 1, i: s.i + 1 };
    },
  );
  const { state: s, setState } = sim;
  const c = s.cfg;
  const sc = script(c);
  const shown = sc.m.slice(0, s.i);
  const done = s.i >= sc.m.length;
  const chargesSoFar = shown.filter((x) => x.from === 3 && x.text.startsWith('charged')).length;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p }, i: 0, tick: 0 }));
  const play = (p: Partial<Cfg>) => {
    sim.reset({ tick: 0, log: [], cfg: { ...DEF, ...p }, i: 0 });
    setTimeout(() => {
      sim.setSpeed(2);
      sim.setRunning(true);
    }, 50);
  };

  const W = 640;
  const laneX = (l: number) => 70 + l * ((W - 140) / 3);
  const rowH = 30;
  const H = 46 + Math.max(sc.m.length, 6) * rowH;

  const log: LogEntry[] = shown.map((x, k) => ({ t: k + 1, level: x.level, text: `${LANES[x.from]} → ${LANES[x.to]}: ${x.text}` })).reverse();
  if (done)
    log.unshift({
      t: s.i,
      level: sc.charges > 1 ? 'err' : 'ok',
      text: sc.charges > 1 ? `Customer charged ${sc.charges}× for one purchase. Refunds, support tickets, chargebacks.` : `Exactly one charge. Client outcome: ${sc.clientResult}.`,
    });

  const scenarios: Scenario[] = [
    { id: 'retry-no-key', label: 'Timeout + retry, no idempotency key', tag: 'failure', note: 'The first charge succeeded but the response was lost. The client can’t tell, retries, and the server charges again.', run: () => play({ key: false }) },
    { id: 'retry-key', label: 'Same failure with Idempotency-Key', tag: 'fix', note: 'The retry carries the same key. The server finds a COMPLETED record and replays the original response: no second charge.', run: () => play({ key: true }) },
    { id: 'double', label: 'Double-tap on “Pay”', tag: 'failure', note: 'Two concurrent requests race. Without a key both get processed.', run: () => play({ doubleClick: true, key: false }) },
    { id: 'double-key', label: 'Double-tap with a unique key constraint', tag: 'fix', note: 'The second INSERT hits the unique constraint while the first is IN_PROGRESS, so it never reaches the provider.', run: () => play({ doubleClick: true, key: true }) },
    { id: 'no-retry', label: 'Never retry, never duplicate?', tag: 'gotcha', note: 'With zero retries you avoid duplicates but leave the user in an unknown state. Idempotency keys make retries safe instead.', run: () => play({ retries: 0, key: false }) },
  ];

  return (
    <Playground
      id="idempotency"
      title="Idempotent POST"
      sim={{ ...sim, tick: s.i, tickLabel: 'message' }}
      metrics={[
        { label: 'requests sent', value: shown.filter((x) => x.from === 0 && x.to === 1).length },
        { label: 'card charges', value: chargesSoFar, tone: chargesSoFar > 1 ? 'bad' : chargesSoFar === 1 ? 'ok' : '' },
        { label: 'idempotency key', value: c.key ? 'on' : 'off', tone: c.key ? 'ok' : '' },
        { label: 'client outcome', value: done ? sc.clientResult : '…', tone: done ? (sc.charges > 1 ? 'bad' : sc.clientResult === 'unknown state' ? 'warn' : 'ok') : '' },
      ]}
      stage={
        <div className="vz-box" style={{ overflowX: 'auto' }}>
          <svg className="vz-svg" viewBox={`0 0 ${W} ${H}`} style={{ minWidth: 520 }} role="img" aria-label="Sequence diagram">
            <defs>
              <marker id="idem-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
              </marker>
            </defs>
            {LANES.map((l, i) => (
              <g key={l}>
                <rect x={laneX(i) - 62} y={4} width={124} height={26} rx={6} fill="var(--bg-soft)" stroke="var(--border-strong)" opacity={i === 2 && !c.key ? 0.35 : 1} />
                <text x={laneX(i)} y={21} textAnchor="middle" fontSize={11} fontWeight={700} opacity={i === 2 && !c.key ? 0.35 : 1}>
                  {l}
                </text>
                <line x1={laneX(i)} x2={laneX(i)} y1={30} y2={H} stroke="var(--border-strong)" strokeDasharray="3 4" opacity={i === 2 && !c.key ? 0.35 : 1} />
              </g>
            ))}
            {shown.map((x, k) => {
              const y = 48 + k * rowH;
              const col = x.level === 'err' ? 'var(--pg-bad)' : x.level === 'warn' ? 'var(--pg-warn)' : x.level === 'ok' ? 'var(--pg-ok)' : 'var(--pg-info)';
              if (x.self)
                return (
                  <g key={k}>
                    <path d={`M${laneX(x.from)} ${y - 6} h 26 v 12 h -24`} fill="none" stroke={col} strokeWidth={1.6} markerEnd="url(#idem-arr)" />
                    <text x={laneX(x.from) + 32} y={y + 3} fontSize={10} style={{ fill: col }}>
                      {x.text}
                    </text>
                  </g>
                );
              const x1 = laneX(x.from);
              const x2 = laneX(x.to);
              const xEnd = x.lost ? x1 + (x2 - x1) * 0.55 : x2;
              return (
                <g key={k}>
                  <line x1={x1} y1={y} x2={xEnd} y2={y} stroke={col} strokeWidth={1.8} markerEnd={x.lost ? undefined : 'url(#idem-arr)'} strokeDasharray={x.to < x.from ? '5 3' : undefined} />
                  {x.lost && (
                    <text x={xEnd + 4} y={y + 9} fontSize={12}>
                      ✂
                    </text>
                  )}
                  <text x={(x1 + x2) / 2} y={y - 5} textAnchor="middle" fontSize={10} style={{ fill: 'var(--text)' }}>
                    {x.text}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      }
      scenarios={scenarios}
      controls={
        <Group title="Conditions">
          <Toggle label="first response lost (timeout)" checked={c.dropFirst} onChange={(v) => setCfg({ dropFirst: v })} />
          <Slider label="client retries" value={c.retries} min={0} max={3} onChange={(v) => setCfg({ retries: v })} />
          <Toggle label="Idempotency-Key header + unique constraint" checked={c.key} onChange={(v) => setCfg({ key: v })} />
          <Toggle label="user double-taps (concurrent duplicates)" checked={c.doubleClick} onChange={(v) => setCfg({ doubleClick: v })} />
        </Group>
      }
      log={log}
    />
  );
}
