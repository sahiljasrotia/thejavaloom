import type { ExplainerSpec } from "../engine";
import {
  at,
  box,
  chip,
  code,
  codeH,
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
 * gRPC in production, explained from zero.
 * The call centre with dedicated lines, why layer-4 load balancing pins gRPC, keepalive and graceful
 * shutdown, streaming without running out of memory, hedging and the edges, and autoscaling that didn't scale.
 */

const intro = introScene({
  title: "gRPC in\n**Production**",
  subtitle: "Load balancing, keepalive and streams",
  emoji: "☎️ ⚖️ 💓 🌊 📈",
  say: [
    [0.3, "gRPC in production, explained from zero."],
    [
      3,
      "Why scaling out a gRPC service can do nothing at all, and the settings that fix it.",
    ],
  ],
});

/* ---------- 1. the call centre ---------- */
const centre = scene(
  "call-centre",
  "A call centre with dedicated lines",
  26,
  [
    box("rest", 85, 64, 540, 110, "☎️ REST over HTTP/1.1", {
      sub: "every call goes through the switchboard\nto whichever agent is free",
      tone: "ok",
      size: 24,
      keys: enter(0.5),
    }),
    box("grpc", 655, 64, 540, 110, "📌 gRPC over HTTP/2", {
      sub: "one dedicated line to one agent,\nopened on day one, used all year",
      tone: "warn",
      size: 24,
      keys: enter(4),
    }),
    chip(
      "idle",
      85,
      210,
      "🪑 hire three new agents: they sit idle, no line goes to them",
      "bad",
      { size: 22, keys: enter(9) },
    ),
    txt("fx", 85, 290, 1110, "three fixes", 22, {
      tone: "ghost",
      keys: enter(13),
    }),
    chip(
      "f1",
      85,
      330,
      "📞 spread your calls over lines to every agent: client-side balancing",
      "ok",
      { size: 22, keys: enter(13) },
    ),
    chip(
      "f2",
      85,
      390,
      "💁 a receptionist routes each call: an L7 proxy or service mesh",
      "ok",
      { size: 22, keys: enter(16) },
    ),
    chip(
      "f3",
      85,
      450,
      "⌛ make every line expire after a few minutes: max connection age",
      "ok",
      { size: 22, keys: enter(19) },
    ),
  ],
  [
    [
      0.3,
      "Think of a call centre. With REST, every call goes through the switchboard, to whichever agent is free.",
    ],
    [
      4,
      "gRPC is a company that gets one dedicated line to one agent on day one, and makes every call of the year on it.",
    ],
    [9, "Hire three new agents, and they sit idle. No lines go to them."],
    [
      13,
      "There are three fixes. Spread your own calls over lines to every agent: that’s client-side load balancing.",
    ],
    [
      16,
      "Put a receptionist in the middle, who routes each call: a layer seven proxy, or a service mesh.",
    ],
    [
      19,
      "Or make every line expire after a few minutes, so it gets re-routed: a maximum connection age.",
    ],
  ],
);

/* ---------- 2. why L4 balancing pins gRPC ---------- */
const PODS: [string, string, Tone, number][] = [
  ["pod 1", "95% CPU", "bad", 3],
  ["pod 2", "95% CPU", "bad", 3],
  ["pod 3", "95% CPU", "bad", 3],
  ["pod 4", "0 calls", "ghost", 6],
  ["pod 5", "0 calls", "ghost", 6],
  ["pod 6", "0 calls", "ghost", 6],
];
const CHANNEL = `ManagedChannel channel = ManagedChannelBuilder
    .forTarget("dns:///orders-headless.shop.svc.cluster.local:9090")   // every pod IP
    .defaultLoadBalancingPolicy("round_robin")                         // default is pick_first
    .build();`;
const pinning = scene(
  "pinning",
  "Why layer-4 balancing pins gRPC",
  36,
  [
    ...PODS.map(([t, sub, tone, a], i) =>
      box(`p${i}`, 85 + i * 187, 64, 172, 90, t, {
        sub,
        tone,
        size: 22,
        keys: [...enter(a), at(22, { tone: "ok", sub: "≈ 33% CPU" })],
      }),
    ),
    txt(
      "l4",
      85,
      180,
      1110,
      "a ClusterIP Service balances **connections**, not requests · grpc-java defaults to pick_first",
      22,
      {
        tone: "warn",
        keys: enter(9),
      },
    ),
    code("src", 85, 230, 1110, codeH(4, 18), CHANNEL, {
      size: 18,
      keys: [
        ...enter(14),
        at(14.5, { hl: 1 }),
        at(18, { hl: 2 }),
        at(22, { hl: -1 }),
      ],
    }),
    chip(
      "mesh",
      85,
      400,
      "🕸️ or a mesh / L7 proxy balancing per request",
      "info",
      { size: 22, keys: enter(25) },
    ),
    chip(
      "age",
      85,
      460,
      "⌛ at least: server maxConnectionAge 5 min + 30 s grace",
      "ok",
      { size: 22, keys: enter(28) },
    ),
    chip(
      "dns",
      85,
      520,
      "🔄 DNS is re-resolved on reconnect, not on a timer",
      "warn",
      { size: 22, keys: enter(32) },
    ),
  ],
  [
    [
      0.3,
      "Here’s what happens in Kubernetes. Clients connect through a Service, which balances at layer four.",
    ],
    [3, "Three pods got the connections, and every call rides on them."],
    [6, "Scale out to six, and the new pods get nothing at all."],
    [
      9,
      "A layer four Service balances connections, not requests. And grpc-java’s default policy, pick first, uses one connection.",
    ],
    [
      14,
      "The proper fix: point the channel at a headless Service, so DNS returns every pod,",
    ],
    [
      18,
      "and choose round robin, so the client spreads calls across all of them.",
    ],
    [22, "Now the load is even."],
    [25, "Or let a mesh, or a layer seven proxy, balance each request."],
    [
      28,
      "At the very least, set a maximum connection age on the server, with a grace period, so clients reconnect and find new pods.",
    ],
    [
      32,
      "Remember that the client re-resolves DNS when it reconnects, not on a timer.",
    ],
  ],
);

/* ---------- 3. keepalive and graceful shutdown ---------- */
const STEPS: [string, string, number][] = [
  ["1 · unready", "no new traffic", 17],
  ["2 · shutdown()", "GOAWAY: no new streams", 19],
  ["3 · await", "running calls finish", 21],
  ["4 · shutdownNow()", "whatever is left", 23],
];
const lifecycle = scene(
  "keepalive",
  "Keepalive and graceful shutdown",
  32,
  [
    chip(
      "why",
      85,
      64,
      "🕳️ NAT and load balancers drop idle connections · ALB: 60 s, NLB: 350 s",
      "warn",
      {
        size: 22,
        keys: enter(0.5),
      },
    ),
    box("cl", 85, 130, 540, 96, "📱 client", {
      sub: "keepAliveTime 60 s: an HTTP/2 PING when idle",
      tone: "info",
      size: 24,
      keys: enter(5),
    }),
    box("sv", 655, 130, 540, 96, "🖥️ server", {
      sub: "permitKeepAliveTime: default 5 minutes",
      tone: "warn",
      size: 24,
      keys: enter(8),
    }),
    chip(
      "calm",
      85,
      250,
      "😤 client pings more often than allowed → GOAWAY too_many_pings → connections flap",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(11),
          at(14, {
            text: "✅ server permit ≤ client keepAliveTime",
            tone: "ok",
          }),
        ],
      },
    ),
    txt("sd", 85, 330, 1110, "graceful shutdown, in order", 22, {
      tone: "ghost",
      keys: enter(17),
    }),
    ...STEPS.map(([t, sub, a], i) =>
      box(`s${i}`, 85 + i * 280, 370, 265, 96, t, {
        sub,
        tone: "ok",
        size: 22,
        keys: enter(a),
      }),
    ),
    chip(
      "long",
      85,
      500,
      "🌊 long streams: a maximum lifetime, or a “reconnect elsewhere” message",
      "info",
      { size: 22, keys: enter(26) },
    ),
  ],
  [
    [
      0.3,
      "Connections also die quietly. NAT gateways, firewalls and load balancers drop idle ones. An AWS ALB after sixty seconds, an NLB after three hundred and fifty.",
    ],
    [5, "So the client sends a keepalive ping after a minute of silence."],
    [
      8,
      "But the server has to permit it, and by default it only allows a ping every five minutes.",
    ],
    [
      11,
      "Ping more often, and the server sends a go-away frame for too many pings. Connections start flapping.",
    ],
    [
      14,
      "So set the server’s permitted interval no higher than the client’s keepalive time.",
    ],
    [
      17,
      "Shutting down, in order. First fail readiness, so no new traffic arrives.",
    ],
    [
      19,
      "Then shutdown, which sends a go-away: no new streams, but running ones continue.",
    ],
    [21, "Wait for them, with a grace period."],
    [23, "And only then force whatever is left."],
    [
      26,
      "Long streams need a maximum lifetime, or a message telling clients to reconnect elsewhere.",
    ],
  ],
);

/* ---------- 4. streaming without running out of memory ---------- */
const STREAM = `var out = (ServerCallStreamObserver<Order>) observer;
Iterator<Order> source = repo.streamAll(req);          // a lazy cursor, not a List
out.setOnReadyHandler(() -> {
    while (out.isReady() && source.hasNext()) {        // only while the transport can take more
        out.onNext(source.next());
    }
    if (!source.hasNext()) out.onCompleted();
});
out.setOnCancelHandler(() -> close(source));           // client gone: release the cursor`;
const streams = scene(
  "streams",
  "Streaming without running out of memory",
  30,
  [
    chip(
      "bad",
      85,
      64,
      "💥 onNext in a tight loop + a slow reader = messages pile up in server memory",
      "bad",
      { size: 22, keys: enter(0.5) },
    ),
    code("src", 85, 130, 1110, codeH(9, 18), STREAM, {
      size: 18,
      keys: [
        ...enter(4),
        at(4.5, { hl: 1 }),
        at(8, { hl: 3 }),
        at(14, { hl: 8 }),
        at(18, { hl: -1 }),
      ],
    }),
    chip(
      "pull",
      85,
      430,
      "📥 receiving side: disableAutoRequest() + request(n) pulls at its own pace",
      "info",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "mb",
      85,
      490,
      "📦 inbound messages over 4 MB → RESOURCE_EXHAUSTED: stream in chunks",
      "warn",
      { size: 22, keys: enter(22) },
    ),
  ],
  [
    [
      0.3,
      "Streams don’t slow the sender down by themselves. Call on next in a tight loop while the client reads slowly, and messages pile up in server memory.",
    ],
    [4, "So read from a lazy cursor, not a list."],
    [
      8,
      "And write only while the stream is ready. When HTTP 2 flow-control windows fill up, it stops being ready, and the handler runs again once it can write.",
    ],
    [14, "If the client goes away, release the cursor."],
    [
      18,
      "On the receiving side, the consumer can request messages a few at a time.",
    ],
    [
      22,
      "And by default, grpc-java rejects inbound messages over four megabytes. Don’t just raise the limit: stream large data in chunks.",
    ],
  ],
);

/* ---------- 5. tail latency and the edges ---------- */
const edges = scene(
  "edges",
  "Hedging, and gRPC at the edges",
  30,
  [
    box("rt", 85, 64, 540, 110, "🔁 retry", {
      sub: "after a failure, with back-off\nfor UNAVAILABLE",
      tone: "info",
      size: 24,
      keys: enter(0.5),
    }),
    box("hg", 655, 64, 540, 110, "🏎️ hedging", {
      sub: "a second copy after ~p95, first answer wins\nidempotent reads only · with throttling",
      tone: "ok",
      size: 24,
      keys: enter(4),
    }),
    chip(
      "e1",
      85,
      220,
      "🌐 browsers can’t read trailers: gRPC-Web through Envoy",
      "warn",
      { size: 22, keys: enter(12) },
    ),
    chip(
      "e2",
      85,
      280,
      "🔀 REST from the same proto: google.api.http + JSON transcoding",
      "info",
      { size: 22, keys: enter(16) },
    ),
    chip(
      "e3",
      85,
      340,
      "☁️ cloud load balancers must speak HTTP/2: ALB target group protocol gRPC",
      "ok",
      { size: 22, keys: enter(20) },
    ),
    chip(
      "e4",
      85,
      400,
      "📌 an NLB is layer 4: the same pinning problem",
      "bad",
      { size: 22, keys: enter(24) },
    ),
    chip(
      "e5",
      85,
      460,
      "🔍 server reflection outside production, so grpcurl works",
      "spring",
      { size: 22, keys: enter(27) },
    ),
  ],
  [
    [
      0.3,
      "Two ways to fight failures and slow tails. A retry waits for a failure, then tries again with back-off, for unavailable.",
    ],
    [
      4,
      "Hedging sends a second copy if the first hasn’t answered by about the p95, and takes whichever wins. Only for idempotent reads, and throttled, because it adds load.",
    ],
    [
      12,
      "At the edges: browsers can’t read trailers, so they use gRPC-Web, translated by Envoy.",
    ],
    [
      16,
      "To serve REST from the same proto, annotate the methods and let a JSON transcoder do it. One implementation, two protocols.",
    ],
    [
      20,
      "Cloud load balancers must speak HTTP 2 to the backends, like an ALB target group with the gRPC protocol.",
    ],
    [24, "An NLB works at layer four, so it has the same pinning problem."],
    [
      27,
      "And turn on server reflection outside production, so tools like grpcurl can call your services.",
    ],
  ],
);

/* ---------- 6. autoscaling that didn't scale ---------- */
const FIX: [string, number][] = [
  ["① now: maxConnectionAge 2 min + 30 s grace on the pricing server", 19],
  ["② properly: headless Service + round_robin in every checkout client", 23],
  ["③ later: a service mesh balancing every request, with mTLS", 27],
];
const blackFriday = scene(
  "black-friday",
  "Autoscaling that didn’t scale",
  36,
  [
    chip(
      "sym",
      85,
      64,
      "📈 HPA scaled pricing 4 → 12 pods · p99 stayed at 800 ms",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(31, {
            text: "✅ p99 800 → 120 ms after the first change, with no new pods",
            tone: "ok",
          }),
        ],
      },
    ),
    box("hot", 85, 130, 540, 96, "4 pods at 95% CPU", {
      sub: "every checkout connection",
      tone: "bad",
      size: 24,
      keys: [...enter(4), ...exit(17.5)],
    }),
    box("idle", 655, 130, 540, 96, "8 pods idle", {
      sub: "≈ 0 calls/s",
      tone: "ghost",
      size: 24,
      keys: [...enter(4), ...exit(17.5)],
    }),
    txt(
      "m",
      85,
      260,
      1110,
      "grpc_server_handled_total by pod: the new pods got nothing",
      22,
      { tone: "warn", keys: [...enter(8), ...exit(17.5)] },
    ),
    txt(
      "ss",
      85,
      310,
      1110,
      "ss -tnp on a checkout pod: **one** connection to one pricing pod, hours old",
      22,
      { tone: "ghost", keys: [...enter(12), ...exit(17.5)] },
    ),
    ...FIX.map(([t, a], i) =>
      box(`f${i}`, 85, 130 + i * 84, 1110, 70, t, {
        tone: "ok",
        size: 22,
        keys: enter(a),
      }),
    ),
  ],
  [
    [
      0.3,
      "A real case. A Black Friday load test. The autoscaler took pricing from four pods to twelve, but p99 stayed at eight hundred milliseconds.",
    ],
    [4, "Four pods sat at ninety-five percent CPU, while eight sat idle."],
    [8, "Per-pod metrics showed the new pods handling almost nothing."],
    [
      12,
      "On a checkout pod, one connection, to one pricing pod, hours old. Opened through the Service before the scale-out.",
    ],
    [
      19,
      "The fix, in stages. Immediately, a two-minute maximum connection age on the server. Within minutes, connections spread over all twelve pods.",
    ],
    [23, "Properly, checkout switched to a headless Service with round robin."],
    [
      27,
      "And later the platform adopted a mesh, which balances each request and adds mutual TLS.",
    ],
    [
      31,
      "p99 fell from eight hundred milliseconds to a hundred and twenty after the first change, with no new pods.",
    ],
  ],
);

const recap = recapScene([
  [
    "📌  L4 balancers pin gRPC connections",
    "Layer four balancers pin gRPC connections.",
  ],
  [
    "⚖️  Headless Service + round_robin, or a mesh",
    "Use a headless Service with round robin, or a mesh.",
  ],
  [
    "⌛  At least: maxConnectionAge + grace",
    "At least, set a maximum connection age.",
  ],
  [
    "💓  Keepalive: server permit ≤ client interval",
    "Match keepalive on client and server.",
  ],
  [
    "🌊  Streams: write only while isReady()",
    "Write to streams only while they’re ready.",
  ],
  [
    "🏎️  Hedge idempotent reads · gRPC-Web for browsers",
    "And hedge idempotent reads to cut the tail.",
  ],
]);

const outro = outroScene({
  lab: "gRPC load-balancing playground",
  blurb: "scale out, kill a pod, compare balancing modes",
  said: "Now try it yourself: open the gRPC load-balancing playground on The Java Loom, scale out, and compare balancing modes.",
});

const spec: ExplainerSpec = {
  slug: "grpc-production",
  title: "gRPC in Production",
  subtitle: "Load balancing, keepalive and streams",
  scenes: [
    intro,
    centre,
    pinning,
    lifecycle,
    streams,
    edges,
    blackFriday,
    recap,
    outro,
  ],
};

export default spec;
