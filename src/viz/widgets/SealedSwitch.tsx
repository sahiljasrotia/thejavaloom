import { useState } from 'react';
import { Btn, Group, Playground, Row, Toggle, type LogEntry, type Scenario } from '../kit';

type CaseId = 'approved' | 'declinedGuard' | 'declined' | 'pending' | 'refunded' | 'default';
interface CaseDef {
  id: CaseId;
  type: string | null; // null = default
  guard?: (v: Value) => boolean;
  code: string;
  result: (v: Value) => string;
}
interface Value {
  type: string;
  label: string;
  code?: number;
}

const CASES: Record<CaseId, CaseDef> = {
  approved: { id: 'approved', type: 'Approved', code: 'case Approved(var txId) -> "OK " + txId;', result: () => '"OK tx-91"' },
  declinedGuard: {
    id: 'declinedGuard',
    type: 'Declined',
    guard: (v) => (v.code ?? 0) >= 500,
    code: 'case Declined(var r, var code) when code >= 500 -> "Retryable: " + r;',
    result: (v) => `"Retryable: ${v.label}"`,
  },
  declined: { id: 'declined', type: 'Declined', code: 'case Declined(var r, var code) -> "Rejected: " + r;', result: (v) => `"Rejected: ${v.label}"` },
  pending: { id: 'pending', type: 'Pending', code: 'case Pending(var after) -> "Retry in " + after.toSeconds() + "s";', result: () => '"Retry in 30s"' },
  refunded: { id: 'refunded', type: 'Refunded', code: 'case Refunded(var amount) -> "Refunded " + amount;', result: () => '"Refunded 49.99"' },
  default: { id: 'default', type: null, code: 'default -> "Unknown result";', result: () => '"Unknown result"' },
};

const VALUES: Value[] = [
  { type: 'Approved', label: 'tx-91' },
  { type: 'Declined', label: 'card expired', code: 402 },
  { type: 'Declined', label: 'gateway timeout', code: 503 },
  { type: 'Pending', label: '30s' },
  { type: 'Refunded', label: '49.99' },
];

interface Cfg {
  refunded: boolean; // new subtype exists
  order: CaseId[];
  enabled: Record<CaseId, boolean>;
  input: number;
}

const BASE: Cfg = {
  refunded: false,
  order: ['approved', 'declinedGuard', 'declined', 'pending', 'refunded', 'default'],
  enabled: { approved: true, declinedGuard: true, declined: true, pending: true, refunded: false, default: false },
  input: 2,
};

export default function SealedSwitch() {
  const [c, setC] = useState<Cfg>(BASE);
  const permits = ['Approved', 'Declined', 'Pending', ...(c.refunded ? ['Refunded'] : [])];
  const active = c.order.filter((id) => c.enabled[id] && (id !== 'refunded' || c.refunded));

  // compile checks
  const errors: { line: CaseId | 'switch'; msg: string }[] = [];
  const seenUnguarded = new Set<string>();
  let defaultSeen = false;
  for (const id of active) {
    const d = CASES[id];
    if (defaultSeen) errors.push({ line: id, msg: 'error: this case label is dominated by a preceding case label (default)' });
    if (d.type === null) defaultSeen = true;
    else if (seenUnguarded.has(d.type)) errors.push({ line: id, msg: `error: this case label is dominated by a preceding case label (${d.type})` });
    else if (!d.guard) seenUnguarded.add(d.type);
  }
  const missing = permits.filter((t) => !seenUnguarded.has(t));
  const exhaustive = defaultSeen || missing.length === 0;
  if (!exhaustive) errors.push({ line: 'switch', msg: `error: the switch expression does not cover all possible input values (missing: ${missing.join(', ')})` });
  const compiles = errors.length === 0;

  const values = VALUES.filter((v) => permits.includes(v.type));
  const input = values[Math.min(c.input, values.length - 1)];
  const match = compiles ? active.find((id) => {
    const d = CASES[id];
    return (d.type === null || d.type === input.type) && (!d.guard || d.guard(input));
  }) : undefined;

  const log: LogEntry[] = [];
  if (!compiles) errors.forEach((e) => log.push({ t: 0, level: 'err', text: e.msg }));
  else {
    log.push({ t: 0, level: 'ok', text: `javac: OK. describe(${input.type}(${input.label}${input.code ? `, ${input.code}` : ''})) → ${match ? CASES[match].result(input) : '?'}` });
    if (defaultSeen && c.refunded && !c.enabled.refunded)
      log.push({ t: 0, level: 'warn', text: 'Refunded compiled silently and falls into `default`. A default branch turns "compiler finds every switch to update" into a runtime surprise.' });
    if (defaultSeen && missing.length === 0) log.push({ t: 0, level: 'info', text: 'default is redundant here: the switch is already exhaustive over the sealed hierarchy.' });
  }

  const move = (id: CaseId, dir: -1 | 1) =>
    setC((x) => {
      const o = [...x.order];
      const i = o.indexOf(id);
      const j = i + dir;
      if (j < 0 || j >= o.length) return x;
      [o[i], o[j]] = [o[j], o[i]];
      return { ...x, order: o };
    });

  const lines: { text: string; cls: string; id?: CaseId }[] = [
    { text: `public sealed interface PaymentResult permits ${permits.join(', ')} {}`, cls: c.refunded ? 'hl' : '' },
    { text: '', cls: '' },
    { text: 'String describe(PaymentResult r) {', cls: '' },
    { text: '    return switch (r) {', cls: errors.some((e) => e.line === 'switch') ? 'hl-bad' : '' },
    ...c.order
      .filter((id) => id !== 'refunded' || c.refunded)
      .map((id) => ({
        id,
        text: `        ${c.enabled[id] ? '' : '// '}${CASES[id].code}`,
        cls: !c.enabled[id] ? 'dim' : errors.some((e) => e.line === id) ? 'hl-bad' : match === id ? 'hl-ok' : '',
      })),
    { text: '    };', cls: '' },
    { text: '}', cls: '' },
  ];

  const scenarios: Scenario[] = [
    { id: 'happy', label: 'Exhaustive switch, no default', tag: 'basics', note: 'Every permitted subtype has an unguarded case, so the compiler proves exhaustiveness without a default.', run: () => setC(BASE) },
    {
      id: 'new-subtype',
      label: 'A release adds `Refunded`',
      tag: 'evolution',
      note: 'Without default the switch stops compiling, so the compiler points to every place you must update. That’s the point of sealed types.',
      run: () => setC({ ...BASE, refunded: true, input: 4 }),
    },
    {
      id: 'default-hides',
      label: 'Same change, but someone added `default`',
      tag: 'evolution',
      note: 'It compiles and Refunded silently goes to default at runtime. Avoid default on sealed hierarchies.',
      run: () => setC({ ...BASE, refunded: true, input: 4, enabled: { ...BASE.enabled, default: true } }),
    },
    {
      id: 'dominated',
      label: 'Unguarded case before the guarded one',
      tag: 'gotcha',
      note: 'Declined(…) matches everything the guarded case would, so the guarded case can never run. javac rejects it as dominated.',
      run: () => setC({ ...BASE, order: ['approved', 'declined', 'declinedGuard', 'pending', 'refunded', 'default'] }),
    },
    {
      id: 'guard-only',
      label: 'Only a guarded case for Declined',
      tag: 'gotcha',
      note: 'Guards don’t count towards exhaustiveness: Declined with code 402 would have no branch, so it doesn’t compile.',
      run: () => setC({ ...BASE, enabled: { ...BASE.enabled, declined: false } }),
    },
  ];

  return (
    <Playground
      id="sealed"
      title="Pattern matching over a sealed hierarchy"
      metrics={[
        { label: 'javac', value: compiles ? 'compiles' : `${errors.length} error${errors.length > 1 ? 's' : ''}`, tone: compiles ? 'ok' : 'bad' },
        { label: 'exhaustive', value: exhaustive ? (defaultSeen ? 'via default' : 'proven') : 'no', tone: exhaustive ? (defaultSeen ? 'warn' : 'ok') : 'bad' },
        { label: 'permitted types', value: permits.length },
        { label: 'active cases', value: active.length },
        { label: 'result', value: match ? CASES[match].result(input) : '—', tone: match ? 'ok' : '' },
      ]}
      stage={
        <>
          <pre tabIndex={0} className="vz-code">
            {lines.map((l, i) => (
              <span key={i} className={l.cls}>
                {l.text}
                {'\n'}
              </span>
            ))}
          </pre>
          <div className="vz-box">
            <div className="vz-box-title">Evaluate describe(…) with</div>
            <div className="vz-flex">
              {values.map((v, i) => (
                <button
                  key={v.type + v.label}
                  type="button"
                  className={`pg-chip ${input === v ? 'is-active' : ''}`}
                  onClick={() => setC((x) => ({ ...x, input: i }))}
                >
                  {v.type}({v.label}
                  {v.code ? `, ${v.code}` : ''})
                </button>
              ))}
            </div>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Hierarchy">
            <Toggle label={<>new release adds <code>record Refunded(BigDecimal amount)</code></>} checked={c.refunded} onChange={(v) => setC((x) => ({ ...x, refunded: v }))} />
          </Group>
          <Group title="Cases (toggle & reorder)">
            {c.order
              .filter((id) => id !== 'refunded' || c.refunded)
              .map((id) => (
                <Row
                  key={id}
                  label={
                    <label className="pg-toggle">
                      <input type="checkbox" checked={c.enabled[id]} onChange={(e) => setC((x) => ({ ...x, enabled: { ...x.enabled, [id]: e.target.checked } }))} />
                      <span className="vz-mono">{CASES[id].type ? `${CASES[id].type}${CASES[id].guard ? ' when…' : ''}` : 'default'}</span>
                    </label>
                  }
                >
                  <span className="vz-flex">
                    <Btn kind="ghost" onClick={() => move(id, -1)} title="move up">
                      ↑
                    </Btn>
                    <Btn kind="ghost" onClick={() => move(id, 1)} title="move down">
                      ↓
                    </Btn>
                  </span>
                </Row>
              ))}
          </Group>
          <Group title="Reset">
            <Btn onClick={() => setC(BASE)}>↺ Reset switch</Btn>
          </Group>
        </>
      }
      log={log}
    />
  );
}
