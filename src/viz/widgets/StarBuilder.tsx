import { useState } from 'react';
import { Btn, Group, Playground, Row, Seg, type LogEntry, type Scenario } from '../kit';

const CATS = ['design', 'incident', 'migration', 'performance', 'conflict', 'influence', 'mentoring', 'failure'] as const;
type Cat = (typeof CATS)[number];
interface Story {
  id: string;
  title: string;
  cat: Cat;
  s: string;
  t: string;
  a: string;
  r: string;
  x: string;
}
const KEY = 'jl-stories-v1';
const load = (): Story[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
};
const save = (list: Story[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
};
const blank = (): Story => ({ id: '', title: '', cat: 'incident', s: '', t: '', a: '', r: '', x: '' });

const WEAK: Story = {
  id: '',
  title: 'Checkout outage',
  cat: 'incident',
  s: 'We had an outage in checkout one day and the team was under a lot of pressure because it was a busy period and many customers were affected and management was asking for updates all the time.',
  t: 'We needed to fix it.',
  a: 'We looked at the logs and we found the problem with the database and we fixed it and we deployed it.',
  r: 'It was fixed and everyone was happy.',
  x: '',
};
const STRONG: Story = {
  id: '',
  title: 'Black Friday checkout incident',
  cat: 'incident',
  s: 'On Black Friday, checkout p99 jumped from 300 ms to 9 s and error rate hit 18% across 40 pods serving ~2K orders/min.',
  t: 'I was on-call and took the incident commander role: restore checkout first, then find the root cause.',
  a: 'I rolled back the morning release instead of debugging live, which cut errors to 4% within 6 minutes. Traces showed Hikari pending connections at 200; I found a new audit call using REQUIRES_NEW, which doubled connections per request and deadlocked the pool. I chose to feature-flag the audit write off rather than raise the pool size, because the database was already at 85% CPU. I posted updates every 20 minutes to the exec channel.',
  r: 'Checkout recovered in 23 minutes (vs 2 h for the previous P1). In the postmortem I added a query-count and pool-usage test to CI and an alert on pending connections; there were zero pool-exhaustion incidents in the next 12 months.',
  x: 'I would have caught it earlier with load tests on the release branch; we now run a 10-minute soak test before peak events.',
};

const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

function score(st: Story) {
  const iCount = (st.a.match(/\bI\b/g) || []).length;
  const weCount = (st.a.match(/\bwe\b/gi) || []).length;
  const checks = [
    { label: 'Situation is concise (≤ 60 words) with scale/stakes', ok: words(st.s) > 0 && words(st.s) <= 60 && /\d/.test(st.s), hint: 'Lead with the stakes in one or two sentences and include a number (traffic, users, money).' },
    { label: 'Task states YOUR responsibility', ok: /\bI\b|\bmy\b/.test(st.t), hint: 'Say what you owned: “I was the tech lead / on-call / IC…”.' },
    { label: 'Action uses “I” more than “we”', ok: iCount > 0 && iCount >= weCount, hint: `You wrote “I” ${iCount}× and “we” ${weCount}×. Interviewers score what you did.` },
    { label: 'Action shows a trade-off or decision', ok: /instead|trade-?off|chose|rather than|option|alternative|considered|decided/i.test(st.a), hint: 'Mention the option you rejected and why (“I chose X instead of Y because…”).' },
    { label: 'Result is quantified', ok: /\d/.test(st.r) && /%|ms|\bs\b|min|\$|×|x\b|hours?|days?|months?|incidents?|users?|K\b|M\b/i.test(st.r), hint: 'Add numbers: latency, error rate, $, time saved, incidents avoided.' },
    { label: 'Reflection: what you learned / changed', ok: words(st.x) >= 10, hint: 'End with what you’d do differently or how it changed your practice.' },
  ];
  const total = words(st.s) + words(st.t) + words(st.a) + words(st.r) + words(st.x);
  const minutes = total / 150;
  return { checks, score: checks.filter((c) => c.ok).length, minutes, total };
}

export default function StarBuilder() {
  const [st, setSt] = useState<Story>(blank());
  const [bank, setBank] = useState<Story[]>(load);
  const sc = score(st);
  const set = (p: Partial<Story>) => setSt((x) => ({ ...x, ...p }));
  const covered = new Set(bank.map((b) => b.cat));

  const persist = () => {
    const item = { ...st, id: st.id || `${Date.now()}`, title: st.title.trim() || 'Untitled story' };
    const next = [item, ...bank.filter((b) => b.id !== item.id)];
    setBank(next);
    save(next);
    setSt(item);
  };
  const remove = (id: string) => {
    const next = bank.filter((b) => b.id !== id);
    setBank(next);
    save(next);
  };

  const log: LogEntry[] = sc.checks.filter((c) => !c.ok).map((c) => ({ t: 0, level: 'warn' as const, text: c.hint }));
  if (sc.total) log.push({ t: 0, level: sc.minutes > 3.5 ? 'warn' : sc.minutes < 1 ? 'info' : 'ok', text: `≈ ${sc.minutes.toFixed(1)} min to tell at 150 wpm (aim for 2–3 min, with depth ready for follow-ups)` });

  const scenarios: Scenario[] = [
    { id: 'weak', label: 'Load a weak story', tag: 'examples', note: 'Vague, “we”-heavy, no numbers, no trade-offs, no reflection: the kind of answer that reads as mid-level.', run: () => setSt({ ...WEAK }) },
    { id: 'strong', label: 'Load a strong story', tag: 'examples', note: 'Stakes in numbers, clear ownership, a rejected alternative, quantified outcome and a lasting change.', run: () => setSt({ ...STRONG }) },
    { id: 'new', label: 'Start a new story', tag: 'examples', note: 'Write it, check the score, save it to your bank. Aim to cover every category below.', run: () => setSt(blank()) },
  ];

  const field = (k: keyof Story, label: string, ph: string) => (
    <label style={{ display: 'block' }}>
      <span className="vz-box-title" style={{ marginBottom: 4 }}>
        <span>{label}</span>
        <span>{words(st[k] as string)} words</span>
      </span>
      <textarea className="vz-textarea" value={st[k] as string} placeholder={ph} onChange={(e) => set({ [k]: e.target.value } as Partial<Story>)} />
    </label>
  );

  return (
    <Playground
      id="star"
      title="STAR+ story builder"
      metrics={[
        { label: 'story score', value: `${sc.score}/6`, tone: sc.score >= 5 ? 'ok' : sc.score >= 3 ? 'warn' : 'bad' },
        { label: 'speaking time', value: `${sc.minutes.toFixed(1)} min`, tone: sc.minutes > 3.5 ? 'warn' : '' },
        { label: 'stories saved', value: bank.length },
        { label: 'categories covered', value: `${covered.size}/${CATS.length}`, tone: covered.size >= 6 ? 'ok' : covered.size >= 3 ? 'warn' : '' },
      ]}
      stage={
        <div className="vz-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="vz-flex">
            <input className="vz-input" style={{ flex: 1, minWidth: 180 }} value={st.title} placeholder="Story title" onChange={(e) => set({ title: e.target.value })} />
            <Seg value={st.cat} options={CATS} onChange={(v) => set({ cat: v })} />
          </div>
          {field('s', 'S — Situation', 'Context and stakes in 1–2 sentences, with a number.')}
          {field('t', 'T — Task', 'What were YOU responsible for?')}
          {field('a', 'A — Action', 'What you did, the options you considered, why you chose one.')}
          {field('r', 'R — Result', 'Quantified outcome: latency, errors, $, time, incidents.')}
          {field('x', '+ Reflection', 'What would you do differently? What changed in how you work?')}
          <div className="vz-box" style={{ background: 'var(--bg-soft)' }}>
            {sc.checks.map((c) => (
              <div key={c.label} style={{ fontSize: '0.85rem', color: c.ok ? 'var(--pg-ok)' : 'var(--text-muted)' }}>
                {c.ok ? '✓' : '○'} {c.label}
              </div>
            ))}
          </div>
          <div className="vz-flex">
            <Btn kind="primary" onClick={persist}>
              💾 Save to my story bank
            </Btn>
            <Btn kind="ghost" onClick={() => setSt(blank())}>
              New story
            </Btn>
            <span className="vz-muted">Saved in this browser only.</span>
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Coverage">
            <div className="vz-flex">
              {CATS.map((k) => (
                <span key={k} className={`vz-cell ${covered.has(k) ? 'ok' : 'ghost'}`}>
                  {covered.has(k) ? '✓ ' : ''}
                  {k}
                </span>
              ))}
            </div>
          </Group>
          <Group title={`Story bank (${bank.length})`}>
            {bank.length === 0 && <span className="vz-muted">No stories yet.</span>}
            {bank.map((b) => (
              <Row
                key={b.id}
                label={
                  <button type="button" className="link-btn" style={{ textDecoration: 'none', color: 'var(--text)', textAlign: 'left' }} onClick={() => setSt(b)}>
                    {b.title} <span className="vz-muted">· {b.cat} · {score(b).score}/6</span>
                  </button>
                }
              >
                <Btn kind="ghost" onClick={() => remove(b.id)} title="delete">
                  ✕
                </Btn>
              </Row>
            ))}
          </Group>
        </>
      }
      log={log}
    />
  );
}
