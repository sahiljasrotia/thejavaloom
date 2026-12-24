import { useState } from 'react';
import { Btn, Group, Playground, Row, Slider, Toggle, fmt, type LogEntry, type Scenario } from '../kit';

type Dec = 'Promotion' | 'Tax' | 'Rounding' | 'Logging';
const APPLY: Record<Dec, (v: number) => number> = {
  Promotion: (v) => Math.max(0, v - 10),
  Tax: (v) => v * 1.2,
  Rounding: (v) => Math.floor(v) + 0.99,
  Logging: (v) => v,
};
const DESC: Record<Dec, string> = {
  Promotion: '− $10 coupon',
  Tax: '+ 20% VAT',
  Rounding: 'charm price .99',
  Logging: 'logs, no change',
};
const METHODS = ['Card', 'PayPal', 'ApplePay', 'Klarna', 'Crypto'];

interface Cfg {
  order: Dec[]; // outermost first
  on: Record<Dec, boolean>;
  base: number;
  methods: number;
}
const DEF: Cfg = { order: ['Logging', 'Rounding', 'Tax', 'Promotion'], on: { Promotion: true, Tax: true, Rounding: true, Logging: true }, base: 100, methods: 2 };

export default function PatternsLab() {
  const [c, setC] = useState<Cfg>(DEF);
  const active = c.order.filter((d) => c.on[d]);
  // the innermost decorator wraps the base calculator; values flow inner → outer
  const flow: { name: string; value: number }[] = [{ name: 'BasePriceCalculator', value: c.base }];
  for (const d of [...active].reverse()) flow.push({ name: `${d}Decorator`, value: APPLY[d](flow[flow.length - 1].value) });
  const final = flow[flow.length - 1].value;

  const move = (d: Dec, dir: -1 | 1) =>
    setC((x) => {
      const o = [...x.order];
      const i = o.indexOf(d);
      const j = i + dir;
      if (j < 0 || j >= o.length) return x;
      [o[i], o[j]] = [o[j], o[i]];
      return { ...x, order: o };
    });

  const switchFiles = c.methods > 2 ? ['PaymentService.java (switch edited)', 'PaymentServiceTest.java (edited)', 'RefundService.java (switch edited)'] : [];
  const strategyFiles = c.methods > 2 ? METHODS.slice(2, c.methods).map((m) => `${m}Gateway.java (new)`) : [];

  const log: LogEntry[] = [
    { t: 0, level: 'info', text: `price(${c.base}) → ${active.length ? active.join(' → ') + ' → ' : ''}Base = $${fmt(final, 2)}` },
  ];
  if (c.on.Promotion && c.on.Tax) {
    const promoInsideTax = c.order.indexOf('Promotion') > c.order.indexOf('Tax');
    log.push({ t: 0, level: 'info', text: promoInsideTax ? 'Coupon applied before tax (tax on the discounted price).' : 'Coupon applied after tax: the customer saves less tax — order of decorators is business logic!' });
  }
  if (c.on.Rounding && active.filter((d) => d !== 'Logging')[0] !== 'Rounding')
    log.push({ t: 0, level: 'warn', text: 'Rounding is not the outermost price-changing step, so the final price is not a .99 price.' });
  if (c.methods > 2) log.push({ t: 0, level: 'ok', text: `Strategy: ${strategyFiles.length} new class(es), 0 existing classes touched. Switch: ${switchFiles.length} existing files edited for every new method.` });

  const scenarios: Scenario[] = [
    { id: 'default', label: 'Coupon, then tax, then .99 rounding', tag: 'decorator', note: 'Each decorator wraps the next; the call goes outer → inner and the value comes back inner → outer.', run: () => setC(DEF) },
    {
      id: 'swap',
      label: 'Swap Tax and Promotion',
      tag: 'decorator',
      note: 'Composition order is business logic: a flat coupon applied after tax gives a different total. Make the order explicit in one @Bean method and test it.',
      run: () => setC({ ...DEF, order: ['Logging', 'Rounding', 'Promotion', 'Tax'] }),
    },
    { id: 'rounding', label: 'Rounding in the middle', tag: 'decorator', note: 'Put rounding inside tax and the final number is no longer .99. Decorators are powerful but the composition must be deliberate.', run: () => setC({ ...DEF, order: ['Logging', 'Tax', 'Rounding', 'Promotion'] }) },
    { id: 'ocp', label: 'Add three new payment methods', tag: 'strategy', note: 'Switch-based code edits the same central classes every time. Strategy-by-DI adds one class per method; Spring injects it into the List<PaymentGateway>.', run: () => setC({ ...DEF, methods: 5 }) },
  ];

  return (
    <Playground
      id="patterns"
      title="Decorator & strategy"
      metrics={[
        { label: 'final price', value: `$${fmt(final, 2)}` },
        { label: 'decorators', value: active.length },
        { label: 'payment methods', value: c.methods },
        { label: 'edits to existing code (switch)', value: switchFiles.length * (c.methods - 2), tone: switchFiles.length ? 'warn' : '' },
        { label: 'edits to existing code (strategy)', value: 0, tone: 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>PriceCalculator decorator chain</span>
              <span>call: outer → inner · value: inner → outer</span>
            </div>
            <div className="vz-pipeline">
              {[...flow].reverse().map((f, i, arr) => (
                <div key={f.name} style={{ display: 'contents' }}>
                  <div className={`vz-stage ${i === 0 ? 'ok' : ''}`}>
                    <b>{f.name}</b>
                    <small>{f.name === 'BasePriceCalculator' ? 'catalog price' : DESC[f.name.replace('Decorator', '') as Dec]}</small>
                    <div className="vz-mono" style={{ marginTop: 4, fontWeight: 700 }}>
                      ${fmt(f.value, 2)}
                    </div>
                  </div>
                  {i < arr.length - 1 && <span className="vz-arrow">→</span>}
                </div>
              ))}
            </div>
            <pre tabIndex={0} className="vz-code" style={{ marginTop: 10, fontSize: '0.7rem' }}>
              {`@Bean PriceCalculator priceCalculator(BasePriceCalculator base, …) {
    return ${active.map((d) => `new ${d}Decorator(`).join('')}base${')'.repeat(active.length)};
}`}
            </pre>
          </div>
          <div className="vz-grid-2">
            <div className="vz-box">
              <div className="vz-box-title">switch (method) — edit central code</div>
              <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.66rem' }}>
                {`switch (p.method()) {\n`}
                {METHODS.slice(0, c.methods).map((m, i) => (
                  <span key={m} className={i >= 2 ? 'hl-bad' : ''}>{`  case ${m.toUpperCase()} -> ${m.toLowerCase()}Client.charge(p);\n`}</span>
                ))}
                {`  default -> throw new Unsupported(p.method());\n}`}
              </pre>
              <div className="vz-flex" style={{ marginTop: 6 }}>
                {switchFiles.map((f) => (
                  <span key={f} className="vz-cell warn">
                    {f}
                  </span>
                ))}
              </div>
            </div>
            <div className="vz-box">
              <div className="vz-box-title">List&lt;PaymentGateway&gt; — add a class</div>
              <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.66rem' }}>
                {`gateways = all.stream().collect(\n    toMap(PaymentGateway::supports, identity()));\n\n`}
                {METHODS.slice(0, c.methods).map((m, i) => (
                  <span key={m} className={i >= 2 ? 'hl-ok' : ''}>{`@Component class ${m}Gateway implements PaymentGateway\n`}</span>
                ))}
              </pre>
              <div className="vz-flex" style={{ marginTop: 6 }}>
                {strategyFiles.map((f) => (
                  <span key={f} className="vz-cell ok">
                    {f}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Decorators (outer → inner)">
            {c.order.map((d) => (
              <Row key={d} label={<Toggle label={`${d} · ${DESC[d]}`} checked={c.on[d]} onChange={(v) => setC((x) => ({ ...x, on: { ...x.on, [d]: v } }))} />}>
                <span className="vz-flex">
                  <Btn kind="ghost" onClick={() => move(d, -1)}>
                    ↑
                  </Btn>
                  <Btn kind="ghost" onClick={() => move(d, 1)}>
                    ↓
                  </Btn>
                </span>
              </Row>
            ))}
            <Slider label="catalog price" value={c.base} min={20} max={300} step={5} unit=" $" onChange={(v) => setC((x) => ({ ...x, base: v }))} />
          </Group>
          <Group title="Strategy">
            <Slider label="payment methods" value={c.methods} min={2} max={5} onChange={(v) => setC((x) => ({ ...x, methods: v }))} />
          </Group>
        </>
      }
      log={log}
    />
  );
}
