import { useState } from 'react';
import { Group, Playground, Row, Seg, Slider, addLog, useSim, type Scenario, type SimBase } from '../kit';

/* ============================ Lost update ============================ */

type Strategy = 'naive' | 'optimistic' | 'pessimistic' | 'atomic';
type Sched = 'interleaved' | 'serial';
type OpKind = 'BEGIN' | 'SELECT' | 'SELECT_FU' | 'UPDATE' | 'UPDATE_V' | 'UPDATE_ATOMIC' | 'COMMIT';
interface Tx {
  name: string;
  amount: number;
  pc: number;
  local: number;
  ver: number;
  attempt: number;
  blocked: boolean;
  status: 'running' | 'committed' | 'failed';
  note: string;
}
interface Cfg {
  strategy: Strategy;
  sched: Sched;
  a: number;
  b: number;
}
interface S extends SimBase {
  cfg: Cfg;
  balance: number;
  version: number;
  lock: number; // tx index holding row lock, -1 none
  txs: Tx[];
  turn: number;
}
const START = 100;
const PROGRAM: Record<Strategy, OpKind[]> = {
  naive: ['BEGIN', 'SELECT', 'UPDATE', 'COMMIT'],
  optimistic: ['BEGIN', 'SELECT', 'UPDATE_V', 'COMMIT'],
  pessimistic: ['BEGIN', 'SELECT_FU', 'UPDATE', 'COMMIT'],
  atomic: ['BEGIN', 'UPDATE_ATOMIC', 'COMMIT'],
};
const SQL = (op: OpKind, tx: Tx): string => {
  switch (op) {
    case 'BEGIN':
      return 'BEGIN';
    case 'SELECT':
      return 'SELECT balance, version FROM account WHERE id = 1';
    case 'SELECT_FU':
      return 'SELECT balance FROM account WHERE id = 1 FOR UPDATE';
    case 'UPDATE':
      return `UPDATE account SET balance = ${tx.pc > 1 ? tx.local - tx.amount : `:bal − ${tx.amount}`} WHERE id = 1`;
    case 'UPDATE_V':
      return `UPDATE account SET balance = ${tx.pc > 1 ? tx.local - tx.amount : `:bal − ${tx.amount}`}, version = version + 1 WHERE id = 1 AND version = ${tx.pc > 1 ? tx.ver : ':v'}`;
    case 'UPDATE_ATOMIC':
      return `UPDATE account SET balance = balance − ${tx.amount} WHERE id = 1 AND balance >= ${tx.amount}`;
    case 'COMMIT':
      return 'COMMIT';
  }
};
const DEF: Cfg = { strategy: 'naive', sched: 'interleaved', a: 30, b: 50 };
const mkTx = (name: string, amount: number): Tx => ({ name, amount, pc: 0, local: 0, ver: 0, attempt: 1, blocked: false, status: 'running', note: '' });
const initLU = (cfg: Cfg = DEF): S => ({ tick: 0, log: [], cfg, balance: START, version: 1, lock: -1, txs: [mkTx('Alice', cfg.a), mkTx('Bob', cfg.b)], turn: 0 });

function stepLU(s0: S): S {
  let s: S = { ...s0, txs: s0.txs.map((t) => ({ ...t })) };
  const live = s.txs.map((t, i) => (t.status === 'running' ? i : -1)).filter((i) => i >= 0);
  if (!live.length) return s0;
  s.tick += 1;
  const order = s.cfg.sched === 'serial' ? live : [s.turn % 2, (s.turn + 1) % 2].filter((i) => live.includes(i));
  let i = order[0];
  const prog = PROGRAM[s.cfg.strategy];
  // if chosen tx is blocked on the row lock, let the other run
  const needsLock = (k: number) => {
    const op = prog[s.txs[k].pc];
    return (op === 'SELECT_FU' || op === 'UPDATE' || op === 'UPDATE_V' || op === 'UPDATE_ATOMIC') && s.lock !== -1 && s.lock !== k;
  };
  if (needsLock(i) && order[1] !== undefined) i = order[1];
  s.turn += 1;
  const t = s.txs[i];
  const op = prog[t.pc];
  if (needsLock(i)) {
    t.blocked = true;
    return addLog(s, 'info', `${t.name}: waiting for row lock held by ${s.txs[s.lock].name}`);
  }
  t.blocked = false;
  const L = (lvl: Parameters<typeof addLog>[1], text: string) => (s = addLog(s, lvl, `${t.name}: ${text}`));
  switch (op) {
    case 'BEGIN':
      L('info', `BEGIN${t.attempt > 1 ? ` (retry #${t.attempt - 1})` : ''}`);
      t.pc++;
      break;
    case 'SELECT':
    case 'SELECT_FU':
      t.local = s.balance;
      t.ver = s.version;
      if (op === 'SELECT_FU') s.lock = i;
      L('info', `read balance = ${t.local}${op === 'SELECT' && s.cfg.strategy === 'optimistic' ? `, version = ${t.ver}` : ''}${op === 'SELECT_FU' ? ' and LOCKED the row' : ''}`);
      if (t.local < t.amount) {
        t.status = 'failed';
        t.note = 'insufficient funds';
        if (s.lock === i) s.lock = -1;
        L('warn', `balance ${t.local} < ${t.amount} → business rule: ROLLBACK (insufficient funds)`);
        break;
      }
      t.pc++;
      break;
    case 'UPDATE': {
      const before = s.balance;
      s.balance = t.local - t.amount;
      s.lock = i;
      if (before !== t.local) L('err', `wrote balance = ${s.balance} computed from STALE read ${t.local} (actual was ${before}) → LOST UPDATE`);
      else L('info', `balance ${before} → ${s.balance}`);
      t.pc++;
      break;
    }
    case 'UPDATE_V':
      if (s.version !== t.ver) {
        L('err', `0 rows updated (version is ${s.version}, expected ${t.ver}) → OptimisticLockException → ROLLBACK, retry`);
        t.attempt += 1;
        t.pc = 0;
        if (t.attempt > 3) {
          t.status = 'failed';
          t.note = '409 Conflict';
        }
        break;
      }
      s.balance = t.local - t.amount;
      s.version += 1;
      s.lock = i;
      L('ok', `1 row updated: balance ${t.local} → ${s.balance}, version ${t.ver} → ${s.version}`);
      t.pc++;
      break;
    case 'UPDATE_ATOMIC':
      s.lock = i;
      if (s.balance >= t.amount) {
        L('ok', `1 row updated: balance ${s.balance} → ${s.balance - t.amount} (computed by the database)`);
        s.balance -= t.amount;
        t.pc++;
      } else {
        L('warn', '0 rows updated → insufficient funds, ROLLBACK');
        t.status = 'failed';
        t.note = 'insufficient funds';
        s.lock = -1;
      }
      break;
    case 'COMMIT':
      t.status = 'committed';
      if (s.lock === i) s.lock = -1;
      L('ok', 'COMMIT (row lock released)');
      break;
  }
  if (s.txs.every((x) => x.status !== 'running')) {
    const expected = START - s.txs.filter((x) => x.status === 'committed').reduce((a, x) => a + x.amount, 0);
    s = addLog(s, s.balance === expected && s.balance >= 0 ? 'ok' : 'err', `Done. balance = ${s.balance}; ledger of committed withdrawals says ${expected}${s.balance === expected ? ' ✓' : ' ✗ money appeared out of thin air'}`);
  }
  return s;
}

function LostUpdate() {
  const sim = useSim(() => initLU(), stepLU);
  const { state: s } = sim;
  const c = s.cfg;
  const restart = (p: Partial<Cfg>, run = true) => {
    sim.reset(initLU({ ...c, ...p }));
    if (run)
      setTimeout(() => {
        sim.setSpeed(1.5);
        sim.setRunning(true);
      }, 50);
  };
  const committed = s.txs.filter((x) => x.status === 'committed');
  const expected = START - committed.reduce((a, x) => a + x.amount, 0);
  const finished = s.txs.every((x) => x.status !== 'running');
  const prog = PROGRAM[c.strategy];

  const scenarios: Scenario[] = [
    { id: 'lost', label: 'Read-modify-write under READ COMMITTED', tag: 'failure', note: 'Both read 100. Alice writes 70, Bob writes 50 over it. Two withdrawals committed, only one applied: a lost update.', run: () => restart({ ...DEF, strategy: 'naive' }) },
    { id: 'opt', label: 'Optimistic locking with @Version', tag: 'fix', note: 'Bob’s UPDATE … WHERE version = 1 matches 0 rows, so he gets OptimisticLockException and retries against fresh data.', run: () => restart({ ...DEF, strategy: 'optimistic' }) },
    { id: 'pess', label: 'Pessimistic: SELECT … FOR UPDATE', tag: 'fix', note: 'Bob blocks on the row lock until Alice commits, then reads the new balance. Correct, but contention means waiting.', run: () => restart({ ...DEF, strategy: 'pessimistic' }) },
    { id: 'atomic', label: 'Atomic conditional UPDATE', tag: 'fix', note: 'Let the database do the arithmetic: no stale read is possible, and the WHERE clause enforces the business rule.', run: () => restart({ ...DEF, strategy: 'atomic' }) },
    { id: 'overdraft', label: 'Overdraft race: both withdraw 80', tag: 'failure', note: 'With a naive check both see 100 ≥ 80 and both succeed. Try it with atomic or pessimistic to see the second one refused.', run: () => restart({ ...DEF, strategy: 'naive', a: 80, b: 80 }) },
    { id: 'serial', label: 'Same naive code, run serially', tag: 'basics', note: 'The bug only shows up under concurrency, which is why it passes every unit test.', run: () => restart({ ...DEF, strategy: 'naive', sched: 'serial' }) },
  ];

  return (
    <Playground
      id="tx-lost-update"
      title="Lost update"
      sim={{ ...sim, tick: s.tick, tickLabel: 'statement' }}
      metrics={[
        { label: 'balance', value: s.balance, tone: finished ? (s.balance === expected && s.balance >= 0 ? 'ok' : 'bad') : '' },
        { label: 'should be', value: finished ? expected : '…' },
        { label: 'committed', value: committed.length },
        { label: 'retries', value: s.txs.reduce((a, x) => a + x.attempt - 1, 0), tone: s.txs.some((x) => x.attempt > 1) ? 'warn' : '' },
        { label: 'row lock', value: s.lock >= 0 ? s.txs[s.lock].name : 'free' },
      ]}
      stage={
        <>
          <div className="vz-grid-2">
            {s.txs.map((t) => (
              <div key={t.name} className="vz-box" style={{ borderColor: t.blocked ? 'var(--pg-warn)' : undefined }}>
                <div className="vz-box-title">
                  <span>
                    {t.name}: withdraw {t.amount}
                  </span>
                  <span className={`vz-status ${t.status === 'committed' ? 'ok' : t.status === 'failed' ? 'bad' : t.blocked ? 'warn' : 'info'}`}>
                    {t.status === 'running' ? (t.blocked ? 'blocked' : `attempt ${t.attempt}`) : t.status === 'failed' ? t.note : 'committed'}
                  </span>
                </div>
                <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.66rem', whiteSpace: 'pre-wrap' }}>
                  {prog.map((op, j) => (
                    <span key={j} className={t.status === 'running' && j === t.pc ? (t.blocked ? 'hl-bad' : 'hl') : j < t.pc || t.status === 'committed' ? 'dim' : ''}>
                      {SQL(op, t)};{'\n'}
                    </span>
                  ))}
                </pre>
                <div className="vz-flex" style={{ marginTop: 6 }}>
                  <span className="vz-cell info">local bal = {t.pc > 1 || t.status !== 'running' ? t.local : '?'}</span>
                  {c.strategy === 'optimistic' && <span className="vz-cell">read version = {t.pc > 1 ? t.ver : '?'}</span>}
                </div>
              </div>
            ))}
          </div>
          <div className="vz-box">
            <div className="vz-box-title">account row (id = 1)</div>
            <div className="vz-flex">
              <span className={`vz-cell ${finished ? (s.balance === expected && s.balance >= 0 ? 'ok' : 'bad') : 'on'}`} style={{ height: 40, minWidth: 120, fontSize: '1rem' }}>
                balance = {s.balance}
              </span>
              {c.strategy === 'optimistic' && <span className="vz-cell">version = {s.version}</span>}
              <span className={`vz-cell ${s.lock >= 0 ? 'warn' : ''}`}>🔒 {s.lock >= 0 ? `locked by ${s.txs[s.lock].name}` : 'unlocked'}</span>
            </div>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Strategy">
            <Row label="">
              <Seg value={c.strategy} options={['naive', 'optimistic', 'pessimistic', 'atomic'] as const} labels={{ naive: 'naive', optimistic: '@Version', pessimistic: 'FOR UPDATE', atomic: 'atomic SQL' }} onChange={(v) => restart({ strategy: v }, false)} />
            </Row>
            <Row label="schedule">
              <Seg value={c.sched} options={['interleaved', 'serial'] as const} onChange={(v) => restart({ sched: v }, false)} />
            </Row>
          </Group>
          <Group title="Withdrawals (balance starts at 100)">
            <Slider label="Alice" value={c.a} min={10} max={100} step={10} onChange={(v) => restart({ a: v }, false)} />
            <Slider label="Bob" value={c.b} min={10} max={100} step={10} onChange={(v) => restart({ b: v }, false)} />
          </Group>
        </>
      }
      log={s.log}
    />
  );
}

/* ============================ Pool deadlock ============================ */

interface PCfg {
  pool: number;
  concurrent: number;
  requiresNew: boolean;
  timeout: number;
}
interface Req {
  id: number;
  stage: 'waitOuter' | 'outer' | 'waitInner' | 'inner' | 'done' | 'failed';
  t: number;
  waited: number;
}
interface PS extends SimBase {
  cfg: PCfg;
  conns: number[]; // owner req id or 0
  reqs: Req[];
  ok: number;
  timeouts: number;
  nextId: number;
}
const PDEF: PCfg = { pool: 4, concurrent: 4, requiresNew: true, timeout: 8 };
const initP = (cfg: PCfg = PDEF): PS => ({
  tick: 0,
  log: [],
  cfg,
  conns: Array(cfg.pool).fill(0),
  reqs: Array.from({ length: cfg.concurrent }, (_, i) => ({ id: i + 1, stage: 'waitOuter', t: 0, waited: 0 })),
  ok: 0,
  timeouts: 0,
  nextId: cfg.concurrent + 1,
});
function stepP(s0: PS): PS {
  let s: PS = { ...s0, tick: s0.tick + 1, conns: [...s0.conns], reqs: s0.reqs.map((r) => ({ ...r })) };
  const c = s.cfg;
  const take = (id: number) => {
    const i = s.conns.indexOf(0);
    if (i < 0) return false;
    s.conns[i] = id;
    return true;
  };
  const release = (id: number, n = 1) => {
    for (let k = 0; k < n; k++) {
      const i = s.conns.lastIndexOf(id);
      if (i >= 0) s.conns[i] = 0;
    }
  };
  for (const r of s.reqs) {
    switch (r.stage) {
      case 'waitOuter':
      case 'waitInner':
        if (take(r.id)) {
          r.stage = r.stage === 'waitOuter' ? 'outer' : 'inner';
          r.t = 2;
          r.waited = 0;
        } else {
          r.waited += 1;
          if (r.waited >= c.timeout) {
            s.timeouts += 1;
            release(r.id, 2);
            r.stage = 'failed';
            s = addLog(s, 'err', `req#${r.id}: SQLTransientConnectionException: Connection is not available, request timed out after ${c.timeout} ticks`);
          }
        }
        break;
      case 'outer':
        r.t -= 1;
        if (r.t <= 0) {
          if (c.requiresNew) {
            r.stage = 'waitInner';
            s = addLog(s, 'info', `req#${r.id}: holds 1 connection, calls auditService.log() with REQUIRES_NEW → needs a SECOND connection`);
          } else {
            release(r.id);
            r.stage = 'done';
            s.ok += 1;
          }
        }
        break;
      case 'inner':
        r.t -= 1;
        if (r.t <= 0) {
          release(r.id, 2);
          r.stage = 'done';
          s.ok += 1;
        }
        break;
    }
  }
  // replace finished requests to keep concurrency
  s.reqs = s.reqs.map((r) => (r.stage === 'done' || r.stage === 'failed' ? { id: s.nextId++, stage: 'waitOuter', t: 0, waited: 0 } : r));
  const stuck = s.reqs.filter((r) => r.stage === 'waitInner').length;
  if (stuck && s.conns.every((x) => x !== 0) && s.reqs.every((r) => r.stage === 'waitInner' || r.stage === 'waitOuter') && s.tick % 4 === 0)
    s = addLog(s, 'err', `POOL DEADLOCK: all ${c.pool} connections are held by outer transactions, each waiting for a connection for its inner REQUIRES_NEW transaction`);
  return s;
}

function PoolDeadlock() {
  const sim = useSim(() => initP(), stepP);
  const { state: s } = sim;
  const c = s.cfg;
  const restart = (p: Partial<PCfg>, run = true) => {
    sim.reset(initP({ ...c, ...p }));
    if (run) setTimeout(() => sim.setRunning(true), 50);
  };
  const colors = ['#f89820', '#3e9bff', '#6db33f', '#a35cff', '#e5484d', '#14b8a6', '#f5c26b', '#8a94a3'];
  const scenarios: Scenario[] = [
    { id: 'deadlock', label: 'REQUIRES_NEW, 4 requests, pool of 4', tag: 'failure', note: 'Every request grabs a connection for the outer transaction, then waits for a second one. Nobody can proceed until connectionTimeout fires.', run: () => restart(PDEF) },
    { id: 'required', label: 'Same load with REQUIRED', tag: 'fix', note: 'Inner work joins the outer transaction and reuses its connection: one connection per request.', run: () => restart({ ...PDEF, requiresNew: false }) },
    { id: 'bigger', label: 'Pool ≥ 2 × concurrency', tag: 'fix', note: 'If you really need REQUIRES_NEW, size the pool for two connections per concurrent request (or do the audit write after commit).', run: () => restart({ ...PDEF, pool: 8 }) },
  ];
  return (
    <Playground
      id="tx-pool"
      title="REQUIRES_NEW pool deadlock"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'completed', value: s.ok, tone: s.ok ? 'ok' : '' },
        { label: 'connection timeouts', value: s.timeouts, tone: s.timeouts ? 'bad' : 'ok' },
        { label: 'pool in use', value: `${s.conns.filter((x) => x).length}/${c.pool}` },
        { label: 'waiting for 2nd conn', value: s.reqs.filter((r) => r.stage === 'waitInner').length, tone: s.reqs.filter((r) => r.stage === 'waitInner').length ? 'warn' : '' },
      ]}
      stage={
        <div className="vz-grid-2">
          <div className="vz-box">
            <div className="vz-box-title">HikariCP connections</div>
            <div className="vz-flex">
              {s.conns.map((o, i) => (
                <span key={i} className="vz-cell" style={{ minWidth: 56, height: 40, background: o ? colors[o % colors.length] : undefined, color: o ? '#10141a' : undefined }}>
                  {o ? `req#${o}` : 'free'}
                </span>
              ))}
            </div>
          </div>
          <div className="vz-box">
            <div className="vz-box-title">In-flight requests</div>
            {s.reqs.map((r) => (
              <div key={r.id} className="vz-flex" style={{ marginBottom: 4 }}>
                <span className="vz-cell" style={{ background: colors[r.id % colors.length], color: '#10141a' }}>
                  req#{r.id}
                </span>
                <span className={`vz-status ${r.stage === 'waitInner' || r.stage === 'waitOuter' ? 'warn' : 'info'}`}>
                  {r.stage === 'waitOuter' ? 'waiting for connection' : r.stage === 'outer' ? 'outer TX' : r.stage === 'waitInner' ? 'holds 1, waiting for 2nd' : 'inner REQUIRES_NEW TX'}
                  {r.waited ? ` (${r.waited}/${c.timeout})` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <Group title="Setup">
          <Slider label="maximum-pool-size" value={c.pool} min={2} max={10} onChange={(v) => restart({ pool: v }, false)} />
          <Slider label="concurrent requests" value={c.concurrent} min={1} max={8} onChange={(v) => restart({ concurrent: v }, false)} />
          <Row label="inner propagation">
            <Seg value={c.requiresNew ? 'new' : 'req'} options={['req', 'new'] as const} labels={{ req: 'REQUIRED', new: 'REQUIRES_NEW' }} onChange={(v) => restart({ requiresNew: v === 'new' }, false)} />
          </Row>
          <Slider label="connectionTimeout" value={c.timeout} min={3} max={20} unit=" ticks" onChange={(v) => restart({ timeout: v }, false)} />
        </Group>
      }
      log={s.log}
    />
  );
}

export default function TxLab() {
  const [tab, setTab] = useState<'lost' | 'pool'>('lost');
  return (
    <div>
      <div className="vz-flex" style={{ marginBottom: 12 }}>
        <Seg value={tab} options={['lost', 'pool'] as const} labels={{ lost: '① Lost update & locking', pool: '② REQUIRES_NEW pool deadlock' }} onChange={setTab} />
      </div>
      {tab === 'lost' ? <LostUpdate /> : <PoolDeadlock />}
    </div>
  );
}
