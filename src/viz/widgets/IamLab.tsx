import { Group, Playground, Toggle, useSim, type LogEntry, type Scenario, type SimBase } from '../kit';

/* A small, simplified IAM evaluator: explicit deny → SCPs → resource policy → identity policy → permissions boundary. */

interface Cond {
  key: 'aws:SecureTransport' | 'aws:RequestedRegion';
  op: 'Bool' | 'StringNotLike';
  value: string;
}
interface Stmt {
  effect: 'Allow' | 'Deny';
  action: string[];
  resource: string[];
  principal?: string[];
  cond?: Cond;
}
type Kind = 'identity' | 'resource' | 'scp' | 'boundary';
interface Policy {
  name: string;
  kind: Kind;
  stmts: Stmt[];
}
interface Req {
  principal: string;
  account: string;
  action: string;
  resource: string;
  resourceAccount: string;
  secure: boolean;
  region: string;
}
interface Case {
  id: string;
  title: string;
  req: Req;
  policies: Policy[];
  fixLabel?: string;
  fix?: (c: Case) => Case;
  lesson: string;
}

const A = '111122223333';
const B = '444455556666';
const role = (name: string, acct = A) => `arn:aws:iam::${acct}:role/${name}`;
const ADMIN: Policy = { name: 'AdministratorAccess', kind: 'identity', stmts: [{ effect: 'Allow', action: ['*'], resource: ['*'] }] };

const CASES: Case[] = [
  {
    id: 'ok',
    title: 'Lambda reads an object from its own bucket',
    req: { principal: role('orders-fn-role'), account: A, action: 's3:GetObject', resource: 'arn:aws:s3:::orders-docs/invoices/42.pdf', resourceAccount: A, secure: true, region: 'eu-west-1' },
    policies: [{ name: 'orders-fn-s3', kind: 'identity', stmts: [{ effect: 'Allow', action: ['s3:GetObject', 's3:PutObject'], resource: ['arn:aws:s3:::orders-docs/*'] }] }],
    lesson: 'No deny, no guard rails, and the identity policy allows the action on the object ARN.',
  },
  {
    id: 'arn',
    title: 'Allow on the bucket ARN, not the objects',
    req: { principal: role('orders-fn-role'), account: A, action: 's3:GetObject', resource: 'arn:aws:s3:::orders-docs/invoices/42.pdf', resourceAccount: A, secure: true, region: 'eu-west-1' },
    policies: [{ name: 'orders-fn-s3', kind: 'identity', stmts: [{ effect: 'Allow', action: ['s3:GetObject'], resource: ['arn:aws:s3:::orders-docs'] }] }],
    fixLabel: 'use arn:aws:s3:::orders-docs/*',
    fix: (c) => ({ ...c, policies: [{ ...c.policies[0], stmts: [{ ...c.policies[0].stmts[0], resource: ['arn:aws:s3:::orders-docs/*'] }] }] }),
    lesson: 'Object actions need the object ARN (`bucket/*`); bucket actions like `s3:ListBucket` need the bucket ARN. Nothing matched, so it is an implicit deny.',
  },
  {
    id: 'tls',
    title: 'Bucket policy denies non-TLS requests',
    req: { principal: role('orders-fn-role'), account: A, action: 's3:GetObject', resource: 'arn:aws:s3:::orders-docs/invoices/42.pdf', resourceAccount: A, secure: false, region: 'eu-west-1' },
    policies: [
      { name: 'orders-fn-s3', kind: 'identity', stmts: [{ effect: 'Allow', action: ['s3:GetObject'], resource: ['arn:aws:s3:::orders-docs/*'] }] },
      {
        name: 'orders-docs bucket policy',
        kind: 'resource',
        stmts: [{ effect: 'Deny', principal: ['*'], action: ['s3:*'], resource: ['arn:aws:s3:::orders-docs', 'arn:aws:s3:::orders-docs/*'], cond: { key: 'aws:SecureTransport', op: 'Bool', value: 'false' } }],
      },
    ],
    fixLabel: 'call over HTTPS (the SDK default)',
    fix: (c) => ({ ...c, req: { ...c.req, secure: true } }),
    lesson: 'An explicit deny wins over any allow. Here a client configured with an http:// endpoint hit the classic "deny insecure transport" guard rail.',
  },
  {
    id: 'cross',
    title: 'Cross-account: bucket in another account',
    req: { principal: role('reporting-task-role'), account: A, action: 's3:GetObject', resource: 'arn:aws:s3:::acme-invoices/2026/11.pdf', resourceAccount: B, secure: true, region: 'eu-west-1' },
    policies: [
      { name: 'reporting-s3-read', kind: 'identity', stmts: [{ effect: 'Allow', action: ['s3:GetObject'], resource: ['arn:aws:s3:::acme-invoices/*'] }] },
      { name: `acme-invoices bucket policy (account ${B})`, kind: 'resource', stmts: [{ effect: 'Allow', principal: [`arn:aws:iam::${B}:root`], action: ['s3:GetObject'], resource: ['arn:aws:s3:::acme-invoices/*'] }] },
    ],
    fixLabel: 'grant the role in the bucket policy',
    fix: (c) => ({
      ...c,
      policies: [c.policies[0], { ...c.policies[1], stmts: [...c.policies[1].stmts, { effect: 'Allow', principal: [role('reporting-task-role')], action: ['s3:GetObject'], resource: ['arn:aws:s3:::acme-invoices/*'] }] }],
    }),
    lesson: 'Across accounts both sides must allow: the caller’s identity policy AND the resource’s policy. (With SSE-KMS the key policy must allow kms:Decrypt too.)',
  },
  {
    id: 'scp',
    title: 'Admin role, but an SCP restricts regions',
    req: { principal: role('ops-admin'), account: A, action: 'dynamodb:PutItem', resource: `arn:aws:dynamodb:us-east-1:${A}:table/orders`, resourceAccount: A, secure: true, region: 'us-east-1' },
    policies: [
      ADMIN,
      {
        name: 'SCP: FullAWSAccess + DenyOutsideEU',
        kind: 'scp',
        stmts: [
          { effect: 'Allow', action: ['*'], resource: ['*'] },
          { effect: 'Deny', action: ['*'], resource: ['*'], cond: { key: 'aws:RequestedRegion', op: 'StringNotLike', value: 'eu-*' } },
        ],
      },
    ],
    fixLabel: 'use the eu-west-1 table',
    fix: (c) => ({ ...c, req: { ...c.req, region: 'eu-west-1', resource: `arn:aws:dynamodb:eu-west-1:${A}:table/orders` } }),
    lesson: 'SCPs are guard rails set by the organisation. Their explicit deny beats even AdministratorAccess.',
  },
  {
    id: 'boundary',
    title: 'Role created with a permissions boundary',
    req: { principal: role('team-x-worker'), account: A, action: 'sqs:SendMessage', resource: `arn:aws:sqs:eu-west-1:${A}:payments`, resourceAccount: A, secure: true, region: 'eu-west-1' },
    policies: [ADMIN, { name: 'team-x-boundary', kind: 'boundary', stmts: [{ effect: 'Allow', action: ['s3:*', 'dynamodb:*', 'logs:*'], resource: ['*'] }] }],
    fixLabel: 'add sqs:SendMessage to the boundary',
    fix: (c) => ({ ...c, policies: [c.policies[0], { ...c.policies[1], stmts: [{ ...c.policies[1].stmts[0], action: [...c.policies[1].stmts[0].action, 'sqs:SendMessage'] }] }] }),
    lesson: 'The identity policy says "everything", but the boundary caps the role: effective permissions are the intersection. That’s how platform teams let developers create roles safely.',
  },
];

/* ---------------- evaluator ---------------- */
const glob = (pattern: string, value: string) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i').test(value);
function condOk(c: Cond | undefined, r: Req) {
  if (!c) return true;
  const v = c.key === 'aws:SecureTransport' ? String(r.secure) : r.region;
  return c.op === 'Bool' ? v === c.value : !glob(c.value, v);
}
function principalOk(p: string[] | undefined, r: Req) {
  if (!p) return true;
  return p.some((x) => x === '*' || x === r.principal || x === `arn:aws:iam::${r.account}:root`);
}
const matches = (s: Stmt, r: Req) => s.action.some((a) => glob(a, r.action)) && s.resource.some((x) => glob(x, r.resource)) && condOk(s.cond, r) && principalOk(s.principal, r);

type StepState = 'ok' | 'bad' | 'skip' | 'warn';
interface Step {
  title: string;
  sub: string;
  state: StepState;
  text: string;
  policy?: string;
}
interface Result {
  steps: Step[];
  verdict: 'ALLOW' | 'DENY (explicit)' | 'DENY (implicit)';
}
function evaluate(c: Case): Result {
  const r = c.req;
  const steps: Step[] = [];
  const of = (k: Kind) => c.policies.filter((p) => p.kind === k);
  const allowIn = (ps: Policy[]) => ps.find((p) => p.stmts.some((s) => s.effect === 'Allow' && matches(s, r)));
  const end = (v: Result['verdict']): Result => {
    const titles = ['Explicit deny?', 'SCP guard rails', 'Resource policy', 'Identity policy', 'Permissions boundary'];
    for (const t of titles) if (!steps.some((s) => s.title === t)) steps.push({ title: t, sub: '', state: 'skip', text: 'not reached' });
    return { steps, verdict: v };
  };

  // 1. explicit deny anywhere
  const denyBy = c.policies.find((p) => p.stmts.some((s) => s.effect === 'Deny' && matches(s, r)));
  if (denyBy) {
    steps.push({ title: 'Explicit deny?', sub: 'all policy types', state: 'bad', text: `Deny statement in "${denyBy.name}" matches`, policy: denyBy.name });
    return end('DENY (explicit)');
  }
  steps.push({ title: 'Explicit deny?', sub: 'all policy types', state: 'ok', text: 'no Deny statement matches' });

  // 2. SCPs
  const scps = of('scp');
  if (!scps.length) steps.push({ title: 'SCP guard rails', sub: 'AWS Organizations', state: 'skip', text: 'no SCP applies to this account' });
  else if (allowIn(scps)) steps.push({ title: 'SCP guard rails', sub: 'AWS Organizations', state: 'ok', text: `allowed by "${allowIn(scps)!.name}"`, policy: allowIn(scps)!.name });
  else {
    steps.push({ title: 'SCP guard rails', sub: 'AWS Organizations', state: 'bad', text: 'no SCP allows it', policy: scps[0].name });
    return end('DENY (implicit)');
  }

  // 3. resource-based policy
  const cross = r.account !== r.resourceAccount;
  const res = of('resource');
  const resAllow = allowIn(res);
  if (!res.length) steps.push({ title: 'Resource policy', sub: cross ? 'cross-account: required' : 'same account: optional', state: cross ? 'bad' : 'skip', text: cross ? 'no resource policy grants this account' : 'no resource policy' });
  else if (resAllow) {
    steps.push({ title: 'Resource policy', sub: cross ? 'cross-account: required' : 'same account: enough on its own', state: 'ok', text: `"${resAllow.name}" allows this principal`, policy: resAllow.name });
    if (!cross) return end('ALLOW');
  } else steps.push({ title: 'Resource policy', sub: cross ? 'cross-account: required' : 'same account: optional', state: cross ? 'bad' : 'warn', text: cross ? `"${res[0].name}" does not grant ${r.principal.split(':')[4]}` : 'no statement allows this principal', policy: res[0].name });

  // 4. identity-based policy
  const idAllow = allowIn(of('identity'));
  steps.push({ title: 'Identity policy', sub: 'attached to the role', state: idAllow ? 'ok' : 'bad', text: idAllow ? `"${idAllow.name}" allows ${r.action}` : `no statement allows ${r.action} on ${r.resource}`, policy: idAllow?.name ?? of('identity')[0]?.name });

  // 5. permissions boundary
  const b = of('boundary');
  let boundaryOk = true;
  if (!b.length) steps.push({ title: 'Permissions boundary', sub: 'caps the role', state: 'skip', text: 'no boundary set' });
  else {
    boundaryOk = !!allowIn(b);
    steps.push({ title: 'Permissions boundary', sub: 'caps the role', state: boundaryOk ? 'ok' : 'bad', text: boundaryOk ? 'boundary allows it' : `boundary does not include ${r.action}`, policy: b[0].name });
  }
  const ok = !!idAllow && boundaryOk && (!cross || !!resAllow);
  return end(ok ? 'ALLOW' : 'DENY (implicit)');
}

function policyJson(p: Policy): string {
  const stmts = p.stmts.map((s) => {
    const o: Record<string, unknown> = { Effect: s.effect };
    if (s.principal) o.Principal = s.principal.length === 1 && s.principal[0] === '*' ? '*' : { AWS: s.principal.length === 1 ? s.principal[0] : s.principal };
    o.Action = s.action.length === 1 ? s.action[0] : s.action;
    o.Resource = s.resource.length === 1 ? s.resource[0] : s.resource;
    if (s.cond) o.Condition = { [s.cond.op]: { [s.cond.key]: s.cond.value } };
    return o;
  });
  return JSON.stringify({ Statement: stmts }, null, 1).replace(/\n\s*/g, (m) => '\n' + ' '.repeat(Math.max(0, m.length - 1)));
}
const KIND_LABEL: Record<Kind, string> = { identity: 'identity policy', resource: 'resource policy', scp: 'SCP', boundary: 'permissions boundary' };

interface S extends SimBase {
  caseId: string;
  fixed: boolean;
  i: number;
}

export default function IamLab() {
  const sim = useSim<S>(
    () => ({ tick: 0, log: [], caseId: 'cross', fixed: false, i: 0 }),
    (s) => (s.i >= 5 ? s : { ...s, tick: s.tick + 1, i: s.i + 1 }),
  );
  const { state: s } = sim;
  const base = CASES.find((x) => x.id === s.caseId)!;
  const cur = s.fixed && base.fix ? base.fix(base) : base;
  const res = evaluate(cur);
  const finished = s.i >= res.steps.length;
  const current = res.steps[Math.min(s.i, res.steps.length - 1)];
  const play = (caseId: string, fixed = false) => {
    sim.reset({ tick: 0, log: [], caseId, fixed, i: 0 });
    setTimeout(() => {
      sim.setSpeed(2);
      sim.setRunning(true);
    }, 50);
  };

  const log: LogEntry[] = res.steps
    .slice(0, s.i)
    .filter((x) => x.text !== 'not reached')
    .map((x, k) => ({ t: k + 1, level: x.state === 'bad' ? 'err' : x.state === 'ok' ? 'ok' : x.state === 'warn' ? 'warn' : 'info', text: `${x.title.replace(/\?$/, '')}: ${x.text}` }))
    .reverse() as LogEntry[];
  if (finished) log.unshift({ t: s.i, level: res.verdict === 'ALLOW' ? 'ok' : 'err', text: `Decision: ${res.verdict}` });

  const scenarios: Scenario[] = CASES.map((x) => ({ id: x.id, label: x.title, tag: x.id === 'ok' ? 'basics' : x.id === 'cross' || x.id === 'scp' || x.id === 'boundary' ? 'guard rails' : 'gotcha', note: x.lesson, run: () => play(x.id) }));
  const r = cur.req;
  const reqText = `principal  ${r.principal}
action     ${r.action}
resource   ${r.resource}
resource account ${r.resourceAccount}${r.account !== r.resourceAccount ? '   ← different account' : ''}
context    aws:SecureTransport=${r.secure}  aws:RequestedRegion=${r.region}`;

  return (
    <Playground
      id="iam-eval"
      title="IAM policy evaluation"
      sim={{ ...sim, tick: s.i, tickLabel: 'step' }}
      metrics={[
        { label: 'decision', value: finished ? res.verdict : '…', tone: finished ? (res.verdict === 'ALLOW' ? 'ok' : 'bad') : '' },
        { label: 'accounts', value: r.account === r.resourceAccount ? 'same' : 'cross', tone: r.account === r.resourceAccount ? '' : 'warn' },
        { label: 'policies in play', value: cur.policies.length },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Request · {cur.title}</span>
            </div>
            <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.68rem', margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {reqText}
            </pre>
          </div>
          <div className="vz-pipeline" style={{ marginTop: 10 }}>
            {res.steps.map((st, k) => {
              const cls = k < s.i ? st.state : k === s.i && !finished && sim.running ? 'active' : '';
              return (
                <div key={st.title} style={{ display: 'contents' }}>
                  <div className={`vz-stage ${cls}`}>
                    <b>{st.title}</b>
                    <small>{k < s.i ? st.text : st.sub || ' '}</small>
                  </div>
                  {k < res.steps.length - 1 && <span className="vz-arrow">→</span>}
                </div>
              );
            })}
          </div>
          {finished && (
            <div style={{ marginTop: 10 }}>
              <span className={`vz-status ${res.verdict === 'ALLOW' ? 'ok' : 'bad'}`}>{res.verdict}</span>
            </div>
          )}
          <div className="vz-grid-2" style={{ marginTop: 10 }}>
            {cur.policies.map((p) => {
              const hot = !finished ? current?.policy === p.name && s.i > 0 : res.steps.some((x) => x.policy === p.name && x.state === 'bad');
              return (
                <div key={p.name} className="vz-box" style={{ borderColor: hot ? 'var(--pg-warn)' : undefined, boxShadow: hot ? '0 0 0 3px color-mix(in srgb, var(--pg-warn) 25%, transparent)' : undefined }}>
                  <div className="vz-box-title">
                    <span>{p.name}</span>
                    <span className="vz-muted">{KIND_LABEL[p.kind]}</span>
                  </div>
                  <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.64rem', margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {policyJson(p)}
                  </pre>
                </div>
              );
            })}
          </div>
          <p className="vz-muted" style={{ fontSize: '0.72rem', marginTop: 8 }}>
            Simplified model of AWS policy evaluation (no session policies, RCPs, VPC endpoint policies or role-session nuances).
          </p>
        </>
      }
      scenarios={scenarios}
      controls={
        <Group title="Fix it">
          {base.fix ? (
            <Toggle label={base.fixLabel} checked={s.fixed} onChange={(v) => play(base.id, v)} />
          ) : (
            <span className="vz-muted" style={{ fontSize: '0.8rem' }}>
              Nothing to fix here: this one is allowed.
            </span>
          )}
        </Group>
      }
      log={log}
    />
  );
}
