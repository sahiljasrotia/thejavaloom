import type { ExplainerSpec } from "../engine";
import {
  arrow,
  at,
  box,
  chip,
  code,
  codeH,
  drawIn,
  enter,
  exit,
  introScene,
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * Design patterns in Java & Spring, explained from zero.
 * LEGO connectors, the patterns Spring already ships, strategy via DI, decorators,
 * SOLID applied pragmatically, hexagonal architecture, and a 400-line switch refactored.
 */

const intro = introScene({
  title: "Design Patterns\n**in Java & Spring**",
  subtitle: "Strategy, decorator, SOLID and hexagonal",
  emoji: "🧱 🔀 🎁 ⬡ 🚚",
  say: [
    [0.3, "Design patterns in Java and Spring, explained from zero."],
    [
      3,
      "Which patterns really show up in senior codebases, which ones Spring already gives you, and when not to use one.",
    ],
  ],
});

/* ---------- 1. LEGO instead of carved wood ---------- */
const LEGO: [string, string, Tone, number][] = [
  ["🔀 Strategy", "interchangeable pieces that fit the same slot", "info", 5],
  ["🎁 Decorator", "a layer on top, without changing the piece", "ok", 8.5],
  [
    "📐 Template method",
    "a fixed sequence with a slot you fill in",
    "spring",
    12,
  ],
  [
    "🪞 Proxy",
    "a stand-in that adds behaviour, then passes the call on",
    "java",
    15.5,
  ],
  ["📣 Observer", "“tell me when this happens”", "warn", 19],
];
const lego = scene(
  "lego",
  "LEGO instead of carved wood",
  30,
  [
    box("wood", 85, 150, 1110, 100, "🪵 carved wood", {
      sub: "exactly one shape · to change it, start over",
      tone: "bad",
      size: 26,
      keys: [...enter(0.5), ...exit(4.6)],
    }),
    box("lego", 85, 280, 1110, 100, "🧱 LEGO", {
      sub: "standard connectors · swap a piece without breaking the model",
      tone: "ok",
      size: 26,
      keys: [...enter(2.5), ...exit(4.6)],
    }),
    ...LEGO.map(([t, sub, tone, a], i) =>
      box(`p${i}`, 85, 64 + i * 88, 1110, 74, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
    txt(
      "rule",
      85,
      520,
      1110,
      "choose a pattern because it makes a **specific change** cheaper",
      24,
      { tone: "spring", keys: enter(23) },
    ),
  ],
  [
    [
      0.3,
      "Carving wood gives you exactly one shape. To change it, you start over. LEGO uses standard connectors, so you can swap pieces without breaking the model. Patterns are those connectors.",
    ],
    [
      5,
      "Strategy: interchangeable pieces that fit the same slot, like pay by card or pay by PayPal.",
    ],
    [
      8.5,
      "Decorator: a layer on top of a piece, without changing it. Add tax on top of the base price.",
    ],
    [12, "Template method: a fixed sequence with one slot you fill in."],
    [15.5, "Proxy: a stand-in that adds behaviour, then passes the call on."],
    [19, "And observer: tell me when this happens."],
    [
      23,
      "Interviewers don’t want definitions. They want to hear you choose a pattern because it makes a specific change cheaper.",
    ],
  ],
);

/* ---------- 2. patterns Spring already ships ---------- */
const SPRING: [string, string, Tone, number][] = [
  ["🪞 Proxy", "@Transactional\n@Cacheable, @Async", "java", 2],
  ["📐 Template method", "JdbcTemplate\nTransactionTemplate", "spring", 5],
  ["🏭 Factory", "BeanFactory\n@Bean methods", "info", 8],
  ["1️⃣ Singleton", "default bean scope\nnot a static field", "info", 10.5],
  ["🔀 Strategy", "PasswordEncoder\ntransaction managers", "ok", 13],
  ["📣 Observer", "ApplicationEvent\n@EventListener", "warn", 15.5],
  ["⛓️ Chain of resp.", "servlet filters\nSecurityFilterChain", "info", 18],
  ["🚪 Front controller", "DispatcherServlet", "spring", 20.5],
];
const spring = scene(
  "spring",
  "Patterns Spring already ships",
  30,
  [
    ...SPRING.map(([t, sub, tone, a], i) =>
      box(
        `s${i}`,
        85 + (i % 4) * 285,
        64 + Math.floor(i / 4) * 130,
        255,
        112,
        t,
        {
          sub,
          tone,
          size: 22,
          keys: enter(a),
        },
      ),
    ),
    chip(
      "skill",
      85,
      350,
      "🎯 the senior skill: recognise them, and don’t re-implement them",
      "ok",
      { size: 22, keys: enter(24) },
    ),
  ],
  [
    [0.3, "Spring is full of patterns already."],
    [2, "Transactional and cacheable work through proxies."],
    [5, "JdbcTemplate and TransactionTemplate are template methods."],
    [8, "The bean factory and your bean methods are factories."],
    [
      10.5,
      "Beans are singletons by default, managed by the container, not static fields.",
    ],
    [13, "Password encoders and transaction managers are strategies."],
    [15.5, "Application events are the observer pattern."],
    [18, "The servlet filter chain is a chain of responsibility,"],
    [20.5, "and the DispatcherServlet is a front controller."],
    [
      24,
      "The senior skill is to recognise them, and not build them again yourself.",
    ],
  ],
);

/* ---------- 3. strategy via DI ---------- */
const STRATEGY = `public interface PaymentGateway { PaymentMethod supports(); Receipt charge(Payment p); }

@Component class StripeGateway implements PaymentGateway { /* supports() -> CARD */ }
@Component class PaypalGateway implements PaymentGateway { /* supports() -> PAYPAL */ }

@Service class PaymentService {
    private final Map<PaymentMethod, PaymentGateway> gateways;
    PaymentService(List<PaymentGateway> all) {            // Spring injects every gateway
        gateways = all.stream().collect(toUnmodifiableMap(PaymentGateway::supports, identity()));
    }
    Receipt pay(Payment p) { return gateway(p.method()).charge(p); }
}`;
const strategy = scene(
  "strategy",
  "Strategy via dependency injection",
  32,
  [
    code("src", 85, 64, 1110, codeH(12, 18), STRATEGY, {
      size: 18,
      keys: [
        ...enter(0.5),
        at(1, { hl: 0 }),
        at(5, { hl: 2 }),
        at(9, { hl: 7 }),
        at(13, { hl: 8 }),
        at(17, { hl: 10 }),
        at(21, { hl: -1 }),
      ],
    }),
    chip(
      "ocp",
      85,
      445,
      "➕ a new payment type = one new class · no switch to edit (open/closed)",
      "ok",
      { size: 22, keys: enter(21) },
    ),
    chip(
      "test",
      85,
      505,
      "🧪 each strategy is small and tested on its own",
      "info",
      { size: 22, keys: enter(26) },
    ),
  ],
  [
    [0.3, "The senior favourite is strategy through dependency injection."],
    [
      1,
      "One interface. Each gateway says which payment method it supports, and how to charge.",
    ],
    [5, "Each implementation is just a Spring component."],
    [9, "Spring injects a list of every gateway it found,"],
    [
      13,
      "and the service turns it into an immutable map, keyed by payment method.",
    ],
    [17, "Paying is one lookup, with a clear error for an unsupported method."],
    [
      21,
      "Adding PayPal, or anything else, means adding one class. No giant switch to edit. That’s the open-closed principle in practice.",
    ],
    [26, "And each strategy is small enough to test on its own."],
  ],
);

/* ---------- 4. decorator ---------- */
const DEC = `@Bean
PriceCalculator prices(BasePriceCalculator base, PromotionRepo promos, TaxRates tax) {
    return new TaxDecorator(new PromotionDecorator(base, promos), tax);   // order matters
}`;
const CHAIN: [string, string, number][] = [
  ["🧾 TaxDecorator", "adds tax to what it gets back", 3],
  ["🏷️ PromotionDecorator", "applies the discount", 4],
  ["🧮 BasePriceCalculator", "the list price", 5],
];
const decorator = scene(
  "decorator",
  "Decorator without a subclass explosion",
  28,
  [
    ...CHAIN.map(([t, sub, a], i) =>
      box(`c${i}`, 85 + i * 370, 64, 310, 100, t, {
        sub,
        tone: i === 2 ? "info" : "ok",
        size: 22,
        keys: enter(a),
      }),
    ),
    ...[0, 1].map((i) =>
      arrow(`a${i}`, 400 + i * 370, 114, 450 + i * 370, 114, {
        tone: "spring",
        keys: drawIn(3.6 + i * 0.8),
      }),
    ),
    code("src", 85, 200, 1110, codeH(4, 18), DEC, {
      size: 18,
      keys: [...enter(9), at(9.5, { hl: 2 }), at(15, { hl: -1 })],
    }),
    chip(
      "same",
      85,
      360,
      "🧩 same interface, behaviour layered on: caching, metrics, retry",
      "ok",
      { size: 22, keys: enter(15) },
    ),
    chip(
      "boom",
      85,
      420,
      "💥 the alternative: a subclass for every combination of features",
      "bad",
      { size: 22, keys: enter(19) },
    ),
    chip(
      "sp",
      85,
      480,
      "🌱 Spring does it too: BeanPostProcessor wrapping, TaskDecorator",
      "spring",
      { size: 22, keys: enter(23) },
    ),
  ],
  [
    [
      0.3,
      "A decorator wraps an object to add behaviour, while keeping the same interface.",
    ],
    [
      3,
      "A price request enters the tax decorator, which asks the promotion decorator, which asks the base calculator.",
    ],
    [
      9,
      "You compose them in one bean method. The order is business logic: here, tax is charged on the discounted price.",
    ],
    [15, "The same trick adds caching, metrics or retries around any service."],
    [
      19,
      "The alternative is a subclass for every combination, and that explodes fast.",
    ],
    [23, "Spring uses decorators too, when post-processors wrap your beans."],
  ],
);

/* ---------- 5. SOLID, pragmatically ---------- */
const SOLID: [string, Tone, number][] = [
  ["S · one reason to change: one actor, not one method per class", "info", 1],
  [
    "O · extend by adding a strategy or handler, not by editing old code",
    "ok",
    5,
  ],
  [
    "L · subtypes keep the parent’s promises (Square extends Rectangle)",
    "warn",
    9,
  ],
  [
    "I · small role interfaces: CrudRepository vs ListCrudRepository",
    "info",
    13.5,
  ],
  ["D · depend on abstractions the domain owns: ports", "spring", 17.5],
];
const solid = scene(
  "solid",
  "SOLID, applied pragmatically",
  30,
  [
    ...SOLID.map(([t, tone, a], i) =>
      chip(`s${i}`, 85, 64 + i * 64, t, tone, { size: 22, keys: enter(a) }),
    ),
    txt(
      "y",
      85,
      420,
      1110,
      "apply it where change is likely · no interfaces “just in case”",
      24,
      { tone: "warn", weight: 700, keys: enter(22) },
    ),
  ],
  [
    [0.3, "SOLID, in plain words."],
    [
      1,
      "Single responsibility: one reason to change, meaning one group of people asking for changes. Not one method per class.",
    ],
    [
      5,
      "Open-closed: add behaviour by adding code, not by editing code that works.",
    ],
    [
      9,
      "Liskov: a subtype keeps its parent’s promises. A square that extends rectangle breaks them.",
    ],
    [
      13.5,
      "Interface segregation: small role interfaces, like Spring Data’s repository family.",
    ],
    [
      17.5,
      "Dependency inversion: depend on abstractions your domain owns. Those are ports.",
    ],
    [
      22,
      "And be pragmatic. Apply it where change is likely, and don’t add an interface just in case you might need it.",
    ],
  ],
);

/* ---------- 6. hexagonal ---------- */
const hex = scene(
  "hexagonal",
  "Hexagonal architecture: ports and adapters",
  32,
  [
    box(
      "in",
      85,
      64,
      1110,
      90,
      "🚪 driving adapters: OrderController · KafkaOrderListener",
      {
        sub: "translate HTTP and Kafka into use-case calls · no business rules",
        tone: "info",
        size: 24,
        keys: enter(5),
      },
    ),
    box(
      "core",
      85,
      200,
      1110,
      110,
      "⬡ domain: PlaceOrderService · Order, Money",
      {
        sub: "ports it owns: PlaceOrderUseCase in · OrderRepository, PaymentPort out",
        tone: "ok",
        size: 26,
        keys: enter(0.5),
      },
    ),
    box(
      "out",
      85,
      356,
      1110,
      90,
      "🔌 driven adapters: JpaOrderRepository · StripePaymentAdapter",
      {
        sub: "implement the domain’s ports · swappable infrastructure",
        tone: "spring",
        size: 24,
        keys: enter(10),
      },
    ),
    arrow("a1", 640, 158, 640, 196, { tone: "ok", keys: drawIn(6) }),
    arrow("a2", 640, 352, 640, 314, { tone: "ok", keys: drawIn(11) }),
    chip(
      "t",
      85,
      480,
      "✅ test the core without Spring · enforce the direction with ArchUnit",
      "ok",
      { size: 22, keys: enter(16) },
    ),
    chip(
      "cost",
      85,
      540,
      "⚖️ cost: mapping layers · worth it for complex domains, not small CRUD",
      "warn",
      {
        size: 22,
        keys: [
          ...enter(21),
          at(26, {
            text: "📦 package by feature: order/, payment/ · not controllers/, services/",
          }),
        ],
      },
    ),
  ],
  [
    [
      0.3,
      "Hexagonal architecture puts your business logic in the middle, with no knowledge of HTTP, Kafka or JPA.",
    ],
    [
      5,
      "Driving adapters, like a REST controller or a Kafka listener, turn the outside world into use-case calls.",
    ],
    [
      10,
      "Driven adapters implement the ports the domain declares, like a JPA repository or a payment provider.",
    ],
    [
      13,
      "Every dependency points inwards. Nothing in the middle imports an adapter.",
    ],
    [
      16,
      "So you can test the core without Spring, and enforce the direction with ArchUnit.",
    ],
    [
      21,
      "The cost is mapping layers and indirection. Use it for complex domains, not for a small CRUD service.",
    ],
    [
      26,
      "And package by feature, like order and payment, rather than by layer.",
    ],
  ],
);

/* ---------- 7. the 400-line switch ---------- */
const BEFORE = `public Quote quote(Shipment s) {
    switch (s.carrier()) {
        case DHL:   /* 60 lines: auth, request, mapping */
        case UPS:   /* 70 lines */
        case FEDEX: /* 65 lines */
        default: throw new IllegalArgumentException();
    }
}
// ...and the same switch again in track() and cancel()`;
const FIX: [string, number][] = [
  ["① CarrierGateway: quote, track, cancel · one @Component per carrier", 15],
  ["② Spring injects List<CarrierGateway> → an immutable map by carrier", 19],
  ["③ retries and metrics added once, with a decorator or an aspect", 23],
];
const carriers = scene(
  "carriers",
  "The 400-line switch",
  36,
  [
    chip(
      "sym",
      85,
      64,
      "🐛 every new carrier: edit 3 central classes, retest all, merge conflicts",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(27, {
            text: "✅ a new carrier = one new class and its tests · nothing existing changes",
            tone: "ok",
          }),
        ],
      },
    ),
    code("src", 85, 130, 1110, codeH(9, 18), BEFORE, {
      size: 18,
      keys: [
        ...enter(3),
        at(3.5, { hl: 2 }),
        at(8, { hl: 8 }),
        at(11, { hl: -1 }),
        ...exit(14),
      ],
    }),
    ...FIX.map(([t, a], i) =>
      box(`f${i}`, 85, 130 + i * 84, 1110, 70, t, {
        tone: "ok",
        size: 22,
        keys: enter(a),
      }),
    ),
    txt(
      "when",
      85,
      420,
      1110,
      "two cases that never change? a switch or a sealed type is simpler",
      22,
      { tone: "warn", keys: enter(31) },
    ),
  ],
  [
    [
      0.3,
      "A typical case. A shipping service grew a switch with one branch per carrier.",
    ],
    [
      3,
      "DHL, UPS and FedEx, each sixty or seventy lines of auth, requests and mapping,",
    ],
    [
      8,
      "and the same switch was repeated in track and cancel. Every new carrier meant editing three central classes, retesting every carrier, and merge conflicts between teams.",
    ],
    [
      15,
      "The fix. One carrier gateway interface, and one Spring component per carrier.",
    ],
    [
      19,
      "Spring injects them all, and the service builds an immutable map by carrier.",
    ],
    [23, "Retries and metrics are added once, with a decorator or an aspect."],
    [
      27,
      "Now adding a carrier is one new class and its tests. Nothing that already works has to change.",
    ],
    [
      31,
      "But if there are only two cases that never change, a switch or a sealed type is simpler.",
    ],
  ],
);

const recap = recapScene([
  [
    "🌱  Spring already ships proxy, template, factory, observer",
    "Spring already ships most patterns.",
  ],
  [
    "🔀  Strategy via DI: List<Interface> → Map by key",
    "Strategy through dependency injection replaces a growing switch.",
  ],
  [
    "🎁  Decorators compose behaviour; order is business logic",
    "Decorators layer behaviour, in an order that matters.",
  ],
  ["🧱  Composition over inheritance", "Prefer composition over inheritance."],
  [
    "⬡  Hexagonal: ports owned by the domain, adapters at the edges",
    "Hexagonal keeps the domain in the middle.",
  ],
  [
    "🚩  Patterns solve problems; they aren’t goals",
    "And patterns solve problems. They aren’t goals.",
  ],
]);

const outro = outroScene({
  lab: "Decorator & strategy lab",
  blurb: "stack decorators and swap strategies",
  said: "Now try it yourself: open the decorator and strategy lab on The Java Loom, stack decorators in a different order, and watch the price change.",
});

const spec: ExplainerSpec = {
  slug: "design-patterns",
  title: "Design Patterns in Java & Spring",
  subtitle: "Strategy, decorator, SOLID and hexagonal",
  scenes: [
    intro,
    lego,
    spring,
    strategy,
    decorator,
    solid,
    hex,
    carriers,
    recap,
    outro,
  ],
};

export default spec;
