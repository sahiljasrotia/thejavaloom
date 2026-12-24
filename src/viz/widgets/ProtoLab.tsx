import { useState } from 'react';
import { Group, Playground, Toggle, type LogEntry, type Scenario } from '../kit';

/* A tiny, real Protobuf encoder/decoder (varint + length-delimited) so every
   change is shown with the bytes an old or new reader actually sees. */

type FType = 'string' | 'int64' | 'int32' | 'enum';
interface Field {
  n: number;
  name: string;
  t: FType;
  /** what the field means, used to detect corruption across schemas */
  concept: string;
}
type Values = Record<string, string | bigint | number>;
const WT: Record<FType, number> = { string: 2, int64: 0, int32: 0, enum: 0 };
const WT_NAME = ['VARINT', 'I64', 'LEN', 'SGROUP', 'EGROUP', 'I32'];
// enum constants shown without the ORDER_STATUS_ prefix to keep the tables readable
const ENUM_OLD = ['UNSPECIFIED', 'PAID', 'SHIPPED'];
const ENUM_NEW = [...ENUM_OLD, 'REFUNDED'];

const OLD: Field[] = [
  { n: 1, name: 'id', t: 'string', concept: 'id' },
  { n: 2, name: 'amount_cents', t: 'int64', concept: 'amount' },
  { n: 3, name: 'currency', t: 'string', concept: 'currency' },
  { n: 4, name: 'status', t: 'enum', concept: 'status' },
];

type ChangeId = 'add' | 'rename' | 'delete' | 'enum' | 'narrow' | 'renumber' | 'reuse' | 'retype';
interface Change {
  id: ChangeId;
  label: string;
  verdict: 'safe' | 'careful' | 'breaking';
  schema: Field[];
  newValues: Values;
  reserved?: string;
  enumNew?: boolean;
  why: string;
  buf?: string;
}
const enc = new TextEncoder();
const dec = new TextDecoder();

function changes(big: boolean): Record<ChangeId, Change> {
  const amount = big ? 3_000_000_000n : 1999n;
  const base: Values = { id: 'o-1', amount, currency: 'EUR', status: 1 };
  return {
    add: {
      id: 'add',
      label: 'Add field 5: coupon',
      verdict: 'safe',
      schema: [...OLD, { n: 5, name: 'coupon', t: 'string', concept: 'coupon' }],
      newValues: { ...base, coupon: 'WELCOME10' },
      why: 'Old readers keep field 5 as an unknown field (and write it back out if they re-serialize). New readers see "" when old writers omit it.',
    },
    rename: {
      id: 'rename',
      label: 'Rename currency → currency_code',
      verdict: 'careful',
      schema: OLD.map((f) => (f.n === 3 ? { ...f, name: 'currency_code' } : f)),
      newValues: base,
      why: 'Names never go on the wire, so binary is unaffected. JSON (transcoding, logs, JsonFormat), FieldMasks and code that uses the old name do break.',
      buf: 'FIELD_SAME_NAME (WIRE_JSON)',
    },
    delete: {
      id: 'delete',
      label: 'Delete currency, reserve 3',
      verdict: 'safe',
      schema: OLD.filter((f) => f.n !== 3),
      newValues: { id: 'o-1', amount, status: 1 },
      reserved: 'reserved 3; reserved "currency";',
      why: 'Old readers simply see the default "". Make sure they cope with that — and the reservation stops anyone reusing number 3 later.',
    },
    enum: {
      id: 'enum',
      label: 'Add enum value REFUNDED = 3',
      verdict: 'careful',
      schema: OLD,
      enumNew: true,
      newValues: { ...base, status: 3 },
      why: 'Old Java readers get UNRECOGNIZED (getStatusValue() == 3). A switch without a default branch, or a mapper that throws, breaks.',
    },
    narrow: {
      id: 'narrow',
      label: 'Change amount_cents int64 → int32',
      verdict: 'careful',
      schema: OLD.map((f) => (f.n === 2 ? { ...f, t: 'int32' as FType } : f)),
      newValues: { ...base, amount: big ? 2_147_483_647n : 1999n },
      why: 'Same wire type (VARINT), so it decodes — but values above 2³¹−1 are silently truncated by the int32 reader. Turn on "large amount" to see it.',
      buf: 'FIELD_SAME_TYPE (FILE) · FIELD_WIRE_COMPATIBLE_TYPE allows it',
    },
    renumber: {
      id: 'renumber',
      label: 'Renumber amount_cents 2 → 6',
      verdict: 'breaking',
      schema: OLD.map((f) => (f.n === 2 ? { ...f, n: 6 } : f)),
      newValues: base,
      why: 'Readers look fields up by number. Each side sees the other’s amount as an unknown field and reports amount = 0.',
      buf: 'FIELD_NO_DELETE_UNLESS_NUMBER_RESERVED',
    },
    reuse: {
      id: 'reuse',
      label: 'Delete currency, reuse 3 for delivery_note',
      verdict: 'breaking',
      schema: [...OLD.filter((f) => f.n !== 3), { n: 3, name: 'delivery_note', t: 'string', concept: 'note' }],
      newValues: { id: 'o-1', amount, status: 1, delivery_note: 'Leave at the back door' },
      why: 'Same number, same wire type: the old reader decodes the note as a currency. No error anywhere — silent corruption.',
      buf: 'FIELD_SAME_NAME · FIELD_NO_DELETE_UNLESS_NUMBER_RESERVED',
    },
    retype: {
      id: 'retype',
      label: 'Change amount_cents int64 → string',
      verdict: 'breaking',
      schema: OLD.map((f) => (f.n === 2 ? { ...f, t: 'string' as FType } : f)),
      newValues: { ...base, amount: '19.99' },
      why: 'Different wire type (VARINT vs LEN). Readers can’t interpret it, keep it as an unknown field, and the amount is lost.',
      buf: 'FIELD_SAME_TYPE · FIELD_WIRE_COMPATIBLE_TYPE',
    },
  };
}

/* ---------------- encoding ---------------- */
function varint(v: bigint): number[] {
  let x = BigInt.asUintN(64, v);
  const out: number[] = [];
  do {
    let b = Number(x & 0x7fn);
    x >>= 7n;
    if (x) b |= 0x80;
    out.push(b);
  } while (x);
  return out;
}
interface Group_ {
  n: number;
  name: string;
  bytes: number[];
}
function encode(schema: Field[], vals: Values): Group_[] {
  const groups: Group_[] = [];
  for (const f of [...schema].sort((a, b) => a.n - b.n)) {
    const v = vals[f.concept === 'note' ? 'delivery_note' : f.concept === 'coupon' ? 'coupon' : f.concept];
    if (v === undefined) continue;
    const tag = varint(BigInt((f.n << 3) | WT[f.t]));
    if (f.t === 'string') {
      const b = Array.from(enc.encode(String(v)));
      if (!b.length) continue; // proto3: defaults are not written
      groups.push({ n: f.n, name: f.name, bytes: [...tag, ...varint(BigInt(b.length)), ...b] });
    } else {
      const big = BigInt(v as bigint | number);
      if (big === 0n) continue;
      groups.push({ n: f.n, name: f.name, bytes: [...tag, ...varint(big)] });
    }
  }
  return groups;
}

/* ---------------- decoding ---------------- */
interface Decoded {
  name: string;
  concept: string;
  value: string;
  from: number | null; // field number that supplied the value
  raw?: bigint | string;
}
interface Unknown {
  n: number;
  wt: number;
  len: number;
}
interface Trace {
  level: 'ok' | 'warn' | 'err' | 'info';
  text: string;
}
function readVarint(b: number[], i: number): [bigint, number] {
  let r = 0n;
  let shift = 0n;
  for (;;) {
    const x = b[i++];
    r |= BigInt(x & 0x7f) << shift;
    if (!(x & 0x80)) return [r, i];
    shift += 7n;
  }
}
function fmtVal(f: Field, raw: bigint | string, enumNames: string[]): string {
  if (f.t === 'string') return JSON.stringify(raw);
  const v = raw as bigint;
  if (f.t === 'int32') return String(BigInt.asIntN(32, v));
  if (f.t === 'enum') {
    const n = Number(BigInt.asIntN(32, v));
    return enumNames[n] ?? `UNRECOGNIZED (${n})`;
  }
  return String(BigInt.asIntN(64, v));
}
function decode(schema: Field[], groups: Group_[], enumNames: string[]) {
  const bytes = groups.flatMap((g) => g.bytes);
  const known = new Map<number, Decoded>();
  const unknown: Unknown[] = [];
  const trace: Trace[] = [];
  let i = 0;
  while (i < bytes.length) {
    const start = i;
    const [tag, j] = readVarint(bytes, i);
    i = j;
    const n = Number(tag >> 3n);
    const wt = Number(tag & 7n);
    let raw: bigint | string;
    if (wt === 0) {
      const [v, k] = readVarint(bytes, i);
      raw = v;
      i = k;
    } else {
      const [len, k] = readVarint(bytes, i);
      raw = dec.decode(new Uint8Array(bytes.slice(k, k + Number(len))));
      i = k + Number(len);
    }
    const hexTag = bytes[start].toString(16).toUpperCase().padStart(2, '0');
    const f = schema.find((x) => x.n === n);
    if (!f) {
      unknown.push({ n, wt, len: i - start });
      trace.push({ level: 'info', text: `tag ${hexTag} → field ${n}, ${WT_NAME[wt]}: not in reader schema → kept as unknown field (${i - start} bytes)` });
    } else if (WT[f.t] !== wt) {
      unknown.push({ n, wt, len: i - start });
      trace.push({ level: 'err', text: `tag ${hexTag} → field ${n}, ${WT_NAME[wt]}: reader expects ${f.name} as ${WT_NAME[WT[f.t]]} → wire-type mismatch, value treated as unknown` });
    } else {
      const value = fmtVal(f, raw, enumNames);
      known.set(n, { name: f.name, concept: f.concept, value, from: n, raw });
      trace.push({ level: 'ok', text: `tag ${hexTag} → field ${n}, ${WT_NAME[wt]} → ${f.name} = ${value}` });
    }
  }
  const fields: Decoded[] = schema.map(
    (f) => known.get(f.n) ?? { name: f.name, concept: f.concept, value: f.t === 'string' ? '""' : f.t === 'enum' ? enumNames[0] : '0', from: null },
  );
  return { fields, unknown, trace, size: bytes.length };
}

type Health = 'ok' | 'lost' | 'corrupt' | 'warn' | 'default';
function judge(d: Decoded, writer: Field[], writerVals: Values, readerField: Field): { h: Health; note: string } {
  const wf = d.from != null ? writer.find((w) => w.n === d.from) : undefined;
  if (d.value.startsWith('UNRECOGNIZED')) return { h: 'warn', note: 'value unknown to this reader' };
  if (wf && wf.concept !== d.concept) return { h: 'corrupt', note: `actually ${wf.name} from the writer` };
  if (wf) {
    const sent = writerVals[wf.concept === 'note' ? 'delivery_note' : wf.concept];
    if (typeof sent === 'bigint' && readerField.t !== 'string' && d.raw !== undefined) {
      const got = readerField.t === 'int32' ? BigInt.asIntN(32, d.raw as bigint) : BigInt.asIntN(64, d.raw as bigint);
      if (got !== sent) return { h: 'corrupt', note: `writer sent ${sent}: truncated to 32 bits` };
    }
    return { h: 'ok', note: wf.name !== d.name ? `writer calls it ${wf.name}` : '' };
  }
  const sameConcept = writer.find((w) => w.concept === d.concept);
  if (sameConcept) {
    const key = sameConcept.concept === 'note' ? 'delivery_note' : sameConcept.concept;
    const sent = writerVals[key];
    if (sent !== undefined && sent !== '' && sent !== 0 && sent !== 0n) return { h: 'lost', note: `writer sent it as field ${sameConcept.n}` };
  }
  return { h: 'default', note: 'not sent → default' };
}

const COLORS = ['#a35cff', '#3e9bff', '#6db33f', '#f5a524', '#14b8a6', '#e5484d', '#8a94a3'];
const colorOf = (n: number) => COLORS[(n - 1) % COLORS.length];
const hex = (b: number) => b.toString(16).toUpperCase().padStart(2, '0');

function Bytes({ groups }: { groups: Group_[] }) {
  return (
    <div className="vz-flex" style={{ gap: 4 }}>
      {groups.map((g) => (
        <span key={g.n} title={`field ${g.n} · ${g.name}`} style={{ display: 'inline-flex', flexWrap: 'wrap', maxWidth: '100%', gap: 2, padding: '2px 3px', borderRadius: 6, background: `color-mix(in srgb, ${colorOf(g.n)} 16%, transparent)`, border: `1px solid ${colorOf(g.n)}` }}>
          {g.bytes.map((b, i) => (
            <code key={i} className="vz-mono" style={{ fontSize: '0.68rem', fontWeight: i === 0 ? 800 : 500 }}>
              {hex(b)}
            </code>
          ))}
        </span>
      ))}
    </div>
  );
}

const TONE: Record<Health, string> = { ok: 'ok', default: '', lost: 'bad', corrupt: 'bad', warn: 'warn' };
const LABEL: Record<Health, string> = { ok: '✓', default: 'default', lost: 'LOST', corrupt: 'CORRUPT', warn: '⚠' };

function Direction({ title, writer, writerVals, reader, enumNames }: { title: string; writer: Field[]; writerVals: Values; reader: Field[]; enumNames: string[] }) {
  const groups = encode(writer, writerVals);
  const d = decode(reader, groups, enumNames);
  return (
    <div className="vz-box">
      <div className="vz-box-title">
        <span>{title}</span>
        <span className="vz-muted">{d.size} bytes</span>
      </div>
      <Bytes groups={groups} />
      <table className="vz-table" style={{ marginTop: 8 }}>
        <tbody>
          {d.fields.map((f) => {
            const rf = reader.find((r) => r.name === f.name)!;
            const j = judge(f, writer, writerVals, rf);
            return (
              <tr key={f.name}>
                <td className="vz-mono">{f.name}</td>
                <td className="vz-mono" style={{ overflowWrap: 'break-word', minWidth: 64 }}>{f.value}</td>
                <td>
                  <span className={`vz-cell ${TONE[j.h]}`} title={j.note} style={{ fontSize: '0.66rem' }}>
                    {LABEL[j.h]}
                  </span>
                  {j.note && j.h !== 'default' && <small className="vz-muted"> {j.note}</small>}
                </td>
              </tr>
            );
          })}
          {d.unknown.map((u) => (
            <tr key={`u${u.n}`}>
              <td className="vz-mono vz-muted">field {u.n}</td>
              <td className="vz-muted" colSpan={2}>
                unknown field · {WT_NAME[u.wt]} · {u.len} bytes kept
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function protoText(schema: Field[], c: Change, isNew: boolean): string {
  const t = (f: Field) => (f.t === 'enum' ? 'OrderStatus' : f.t);
  const lines = [...schema].sort((a, b) => a.n - b.n).map((f) => `  ${t(f)} ${f.name} = ${f.n};`);
  if (isNew && c.reserved) lines.push(`  ${c.reserved}`);
  return `message Order {   // ${isNew ? 'v2 (new)' : 'v1 (old)'}\n${lines.join('\n')}\n}`;
}

export default function ProtoLab() {
  const [id, setId] = useState<ChangeId>('reuse');
  const [big, setBig] = useState(false);
  const all = changes(big);
  const c = all[id];
  const oldVals: Values = { id: 'o-1', amount: big ? 3_000_000_000n : 1999n, currency: 'EUR', status: 1 };
  const enumOld = ENUM_OLD;
  const enumNew = c.enumNew ? ENUM_NEW : ENUM_OLD;

  const n2o = decode(OLD, encode(c.schema, c.newValues), enumOld);
  const o2n = decode(c.schema, encode(OLD, oldVals), enumNew);
  const count = (fields: Decoded[], writer: Field[], wv: Values, reader: Field[], h: Health[]) =>
    fields.filter((f) => h.includes(judge(f, writer, wv, reader.find((r) => r.name === f.name)!).h)).length;
  const bad = count(n2o.fields, c.schema, c.newValues, OLD, ['lost', 'corrupt']) + count(o2n.fields, OLD, oldVals, c.schema, ['lost', 'corrupt']);
  const corrupt = count(n2o.fields, c.schema, c.newValues, OLD, ['corrupt']) + count(o2n.fields, OLD, oldVals, c.schema, ['corrupt']);
  const jsonSize = enc.encode(JSON.stringify({ id: 'o-1', amountCents: Number(oldVals.amount), currency: 'EUR', status: 'ORDER_STATUS_PAID' })).length;

  const log: LogEntry[] = [
    ...n2o.trace.map((t, i) => ({ t: i + 1, level: t.level, text: `old client reads new bytes · ${t.text}` })),
  ].reverse();

  const pick = (x: ChangeId, b = false) => () => {
    setId(x);
    setBig(b);
  };
  const WATCH = 'Compare both tables: which fields come out ✓, LOST or CORRUPT? Hover the bytes to see which field they belong to.';
  const scenarios: Scenario[] = (['add', 'delete', 'rename', 'enum', 'narrow', 'renumber', 'reuse', 'retype'] as ChangeId[]).map((x) => ({
    id: x,
    label: x === 'narrow' ? `${all[x].label} (large amount)` : all[x].label,
    tag: all[x].verdict,
    note: WATCH,
    run: pick(x, x === 'narrow'),
  }));

  return (
    <Playground
      id="proto-evolution"
      title="Schema evolution lab"
      metrics={[
        { label: 'verdict', value: c.verdict.toUpperCase(), tone: c.verdict === 'safe' ? 'ok' : c.verdict === 'careful' ? 'warn' : 'bad' },
        { label: 'fields lost or corrupted', value: bad, tone: bad ? 'bad' : 'ok' },
        { label: 'silent corruption', value: corrupt ? 'YES' : 'no', tone: corrupt ? 'bad' : 'ok' },
        { label: 'v1 message as Protobuf', value: `${encode(OLD, oldVals).flatMap((g) => g.bytes).length} B` },
        { label: 'same message as JSON', value: `${jsonSize} B` },
      ]}
      stage={
        <>
          <div className="pg-note" style={{ marginBottom: 10 }}>
            <b>
              {c.label} · {c.verdict}
            </b>
            <span>
              {c.why}
              {c.buf && (
                <>
                  {' '}
                  <code>buf breaking</code>: {c.buf}
                </>
              )}
            </span>
          </div>
          <div className="vz-grid-2">
            <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.7rem', margin: 0 }}>
              {protoText(OLD, c, false)}
            </pre>
            <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.7rem', margin: 0 }}>
              {protoText(c.schema, c, true)}
            </pre>
          </div>
          <div className="vz-grid-2" style={{ marginTop: 10 }}>
            <Direction title="New server → old client" writer={c.schema} writerVals={c.newValues} reader={OLD} enumNames={enumOld} />
            <Direction title="Old server → new client" writer={OLD} writerVals={oldVals} reader={c.schema} enumNames={enumNew} />
          </div>
          <div className="vz-legend" style={{ marginTop: 8 }}>
            <span>Each coloured group is one field: first byte = tag (field number « 3 | wire type), then length/value.</span>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <Group title="Data">
          <Toggle label="large amount (3,000,000,000 cents > 2³¹)" checked={big} onChange={setBig} />
        </Group>
      }
      log={log}
    />
  );
}
