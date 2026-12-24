import { useState } from 'react';
import { Btn, Group, Playground, Row, Seg, Toggle, type LogEntry, type Scenario } from '../kit';

interface Obj {
  id: number; // identity
  x: number;
  y: number;
  idHash: number; // System.identityHashCode
}
interface Entry {
  obj: Obj;
  storedHash: number;
}
interface Cfg {
  equals: boolean;
  hashCode: boolean;
}
interface St {
  cfg: Cfg;
  entries: Entry[];
  objs: Obj[];
  log: LogEntry[];
  n: number;
}

const BUCKETS = 8;
const newObj = (id: number, x = 1, y = 2): Obj => ({ id, x, y, idHash: Math.floor(Math.random() * 1e9) });

type Decl = 'extends' | 'super' | 'plain';
type Op = 'add' | 'getNumber' | 'getInteger' | 'assign';
const PECS: Record<Decl, Record<Op, [boolean, string]>> = {
  extends: {
    add: [false, 'error: incompatible types: int cannot be converted to CAP#1 (capture of ? extends Number). A producer can’t accept writes.'],
    getNumber: [true, 'OK: every element is at least a Number.'],
    getInteger: [false, 'error: Number cannot be converted to Integer (it might be a List<Double>).'],
    assign: [true, 'OK: List<Integer> is a List<? extends Number> (covariant view).'],
  },
  super: {
    add: [true, 'OK: whatever the list is (Integer, Number, Object), it accepts an Integer. Consumer super.'],
    getNumber: [false, 'error: Object cannot be converted to Number. Reads only give you Object.'],
    getInteger: [false, 'error: Object cannot be converted to Integer.'],
    assign: [true, 'OK: List<Integer> is a List<? super Integer> (so are List<Number> and List<Object>).'],
  },
  plain: {
    add: [true, 'OK: Integer is a Number.'],
    getNumber: [true, 'OK.'],
    getInteger: [false, 'error: Number cannot be converted to Integer.'],
    assign: [false, 'error: List<Integer> cannot be converted to List<Number>. Generics are invariant; otherwise you could add a Double to a List<Integer>.'],
  },
};
const DECL_TXT: Record<Decl, string> = { extends: 'List<? extends Number>', super: 'List<? super Integer>', plain: 'List<Number>' };
const OP_TXT: Record<Op, string> = {
  add: 'list.add(42);',
  getNumber: 'Number n = list.get(0);',
  getInteger: 'Integer i = list.get(0);',
  assign: 'list = new ArrayList<Integer>();',
};

const init = (cfg: Cfg = { equals: true, hashCode: true }): St => ({ cfg, entries: [], objs: [], log: [], n: 0 });

export default function ContractsLab() {
  const [s, setS] = useState<St>(init());
  const [decl, setDecl] = useState<Decl>('extends');
  const [op, setOp] = useState<Op>('add');

  const hashOf = (o: Obj, c: Cfg) => (c.hashCode ? 31 * o.x + o.y : o.idHash);
  const eq = (a: Obj, b: Obj, c: Cfg) => (c.equals ? a.x === b.x && a.y === b.y : a.id === b.id);
  const bucket = (h: number) => (h ^ (h >>> 16)) & (BUCKETS - 1);
  const log = (st: St, level: LogEntry['level'], text: string): St => ({ ...st, log: [{ t: st.log.length + 1, level, text }, ...st.log].slice(0, 40) });

  const add = (st: St, o: Obj): St => {
    const h = hashOf(o, st.cfg);
    const found = st.entries.find((e) => e.storedHash === h && eq(e.obj, o, st.cfg));
    if (found) return log(st, 'ok', `set.add(new Point(${o.x},${o.y})) → false (already present, bucket ${bucket(h)})`);
    return log({ ...st, entries: [...st.entries, { obj: o, storedHash: h }] }, st.entries.some((e) => e.obj.x === o.x && e.obj.y === o.y) ? 'err' : 'info', `set.add(new Point(${o.x},${o.y})) → true · hash ${h} → bucket ${bucket(h)}${st.entries.some((e) => e.obj.x === o.x && e.obj.y === o.y) ? ' · DUPLICATE of an equal point!' : ''}`);
  };
  const contains = (st: St, o: Obj, label: string): St => {
    const h = hashOf(o, st.cfg);
    const b = bucket(h);
    const found = st.entries.some((e) => e.storedHash === h && eq(e.obj, o, st.cfg));
    return log(st, found ? 'ok' : 'err', `set.contains(${label}) → ${found} · looked only in bucket ${b}`);
  };

  const doAddNew = () =>
    setS((st) => {
      const o = newObj(st.n + 1);
      return add({ ...st, n: st.n + 1, objs: [...st.objs, o] }, o);
    });
  const doContainsNew = () => setS((st) => contains(st, newObj(-1), 'new Point(1,2)'));
  const doMutate = () =>
    setS((st) => {
      const p = st.objs[0];
      if (!p) return log(st, 'warn', 'Add a point first.');
      const objs = st.objs.map((o) => (o.id === p.id ? { ...o, x: o.x + 4 } : o));
      const entries = st.entries.map((e) => (e.obj.id === p.id ? { ...e, obj: { ...e.obj, x: e.obj.x + 4 } } : e));
      return log({ ...st, objs, entries }, 'warn', `p.x = ${p.x + 4}; // the entry stays in the bucket of its OLD hash`);
    });
  const doContainsP = () =>
    setS((st) => {
      const p = st.objs[0];
      if (!p) return log(st, 'warn', 'Add a point first.');
      return contains(st, p, 'p  /* same instance */');
    });

  const runOps = (cfg: Cfg, ops: ((st: St) => St)[]) => {
    let st = init(cfg);
    for (const o of ops) st = o(st);
    setS(st);
  };
  const A = (st: St) => {
    const o = newObj(st.n + 1);
    return add({ ...st, n: st.n + 1, objs: [...st.objs, o] }, o);
  };
  const C = (st: St) => contains(st, newObj(-1), 'new Point(1,2)');
  const M = (st: St) => {
    const p = st.objs[0];
    const objs = st.objs.map((o) => (o.id === p.id ? { ...o, x: o.x + 4 } : o));
    const entries = st.entries.map((e) => (e.obj.id === p.id ? { ...e, obj: { ...e.obj, x: e.obj.x + 4 } } : e));
    return log({ ...st, objs, entries }, 'warn', `p.x = ${p.x + 4}; // the entry stays in the bucket of its OLD hash`);
  };
  const CP = (st: St) => contains(st, st.objs[0], 'p  /* same instance */');

  const scenarios: Scenario[] = [
    { id: 'both', label: 'equals + hashCode overridden', tag: 'basics', note: 'Equal points hash to the same bucket and compare equal: one element, contains() is true.', run: () => runOps({ equals: true, hashCode: true }, [A, A, C]) },
    {
      id: 'no-hash',
      label: 'equals without hashCode',
      tag: 'failure',
      note: 'Equal objects get different identity hashes, land in different buckets and are never compared. The set holds “duplicates” and contains() misses.',
      run: () => runOps({ equals: true, hashCode: false }, [A, A, C]),
    },
    { id: 'neither', label: 'Neither overridden (identity)', tag: 'basics', note: 'Default Object semantics: only the same instance is equal.', run: () => runOps({ equals: false, hashCode: false }, [A, A, C]) },
    {
      id: 'mutate',
      label: 'Mutate a field used by hashCode',
      tag: 'gotcha',
      note: 'After p.x changes, its hash changes but the entry is still filed under the old bucket. Even the same instance is “not found”: a silent leak.',
      run: () => runOps({ equals: true, hashCode: true }, [A, M, CP]),
    },
  ];

  const dup = s.entries.length - new Set(s.entries.map((e) => `${e.obj.x},${e.obj.y}`)).size;
  const pecs = PECS[decl][op];

  return (
    <Playground
      id="contracts"
      title="equals / hashCode lab"
      metrics={[
        { label: 'set.size()', value: s.entries.length },
        { label: 'equal duplicates', value: dup, tone: dup ? 'bad' : 'ok' },
        { label: 'equals()', value: s.cfg.equals ? 'value' : 'identity' },
        { label: 'hashCode()', value: s.cfg.hashCode ? '31·x + y' : 'identity', tone: s.cfg.equals && !s.cfg.hashCode ? 'bad' : '' },
        { label: 'contract', value: s.cfg.equals && !s.cfg.hashCode ? 'violated' : 'ok', tone: s.cfg.equals && !s.cfg.hashCode ? 'bad' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>HashSet&lt;Point&gt; · {BUCKETS} buckets</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${BUCKETS}, minmax(0,1fr))`, gap: 4 }}>
              {Array.from({ length: BUCKETS }, (_, b) => (
                <div key={b} style={{ border: '1px solid var(--border)', borderRadius: 6, minHeight: 70, padding: 3, background: 'var(--bg-soft)' }}>
                  <div className="vz-mono" style={{ fontSize: 10, color: 'var(--text-faint)' }}>
                    {b}
                  </div>
                  {s.entries
                    .filter((e) => bucket(e.storedHash) === b)
                    .map((e) => {
                      const stale = hashOf(e.obj, s.cfg) !== e.storedHash;
                      return (
                        <div key={e.obj.id} className={`vz-cell ${stale ? 'bad' : 'on'}`} style={{ width: '100%', marginTop: 3, fontSize: 10 }} title={stale ? 'hash changed after insertion' : ''}>
                          #{e.obj.id} ({e.obj.x},{e.obj.y})
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>
          </div>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Bonus: PECS compiler check</span>
              <span className={`vz-status ${pecs[0] ? 'ok' : 'bad'}`}>{pecs[0] ? '✓ compiles' : '✗ compile error'}</span>
            </div>
            <div className="vz-flex" style={{ marginBottom: 8 }}>
              <Seg value={decl} options={['extends', 'super', 'plain'] as const} labels={{ extends: '? extends Number', super: '? super Integer', plain: 'Number' }} onChange={setDecl} />
              <Seg value={op} options={['add', 'getNumber', 'getInteger', 'assign'] as const} labels={{ add: 'add', getNumber: 'get→Number', getInteger: 'get→Integer', assign: '= List<Integer>' }} onChange={setOp} />
            </div>
            <pre tabIndex={0} className="vz-code">
              {`${DECL_TXT[decl]} list = ...;\n`}
              <span className={pecs[0] ? 'hl-ok' : 'hl-bad'}>{OP_TXT[op]}</span>
              {`\n// ${pecs[1]}`}
            </pre>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="class Point { int x, y; }">
            <Toggle label="override equals()" checked={s.cfg.equals} onChange={(v) => setS(init({ ...s.cfg, equals: v }))} />
            <Toggle label="override hashCode()" checked={s.cfg.hashCode} onChange={(v) => setS(init({ ...s.cfg, hashCode: v }))} />
            <span className="vz-muted">Changing the class clears the set.</span>
          </Group>
          <Group title="Operations">
            <Btn kind="primary" onClick={doAddNew}>
              set.add(new Point(1,2))
            </Btn>
            <Btn onClick={doContainsNew}>set.contains(new Point(1,2))</Btn>
            <Btn kind="danger" onClick={doMutate}>
              p.x += 4 (first point)
            </Btn>
            <Btn onClick={doContainsP}>set.contains(p)</Btn>
            <Row label="">
              <Btn kind="ghost" onClick={() => setS(init(s.cfg))}>
                clear
              </Btn>
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
