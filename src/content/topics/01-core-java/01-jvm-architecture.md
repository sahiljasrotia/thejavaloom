---
slug: jvm-architecture-memory
title: JVM Architecture & Memory Layout
level: Advanced
readTime: 19
tags: JVM, heap, metaspace, JIT, classloading
summary: How the JVM loads, links, executes and stores your code — heap generations, metaspace, stacks, JIT tiers and class loaders — explained at the depth a senior interview expects.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "The JVM in 2 minutes",
 "cards": [
  {
   "emoji": "🏭",
   "title": "The JVM is a factory",
   "text": "`.class` files come in, a **class loader** brings them in, the **interpreter** runs them, and the **JIT** compiles the hot parts to machine code.",
   "punch": "Load → run → make the hot paths fast."
  },
  {
   "emoji": "🧱",
   "title": "Heap vs stack",
   "text": "**Heap:** all your objects, shared by every thread, cleaned by the GC. **Stack:** one per thread, holding method calls and local variables. Recursion that never ends? `StackOverflowError`.",
   "tone": "info"
  },
  {
   "emoji": "📚",
   "title": "Metaspace",
   "text": "Class metadata lives *outside* the heap, in **Metaspace**. Generating classes in a loop (proxies, reloading) can leak it even when the heap looks fine.",
   "tone": "warn"
  },
  {
   "emoji": "🔥",
   "title": "Why Java gets faster after a while",
   "text": "Code starts interpreted. Hot methods get compiled by **C1** (quick), then **C2** (heavily optimised). That's why the first requests are slow and benchmarks need warm-up.",
   "punch": "Warm-up is the JIT doing its job."
  },
  {
   "emoji": "👨‍👩‍👧",
   "title": "Class loaders ask their parent first",
   "text": "Each loader asks its parent before loading a class itself (**parent delegation**). That stops your code from replacing `java.lang.String`."
  },
  {
   "emoji": "🐳",
   "title": "Containers: heap is not total memory",
   "text": "Your pod uses heap **+** metaspace **+** thread stacks **+** direct buffers. Set `-XX:MaxRAMPercentage=75`, not 100, or Kubernetes kills it (OOMKilled).",
   "punch": "Leave room outside the heap.",
   "tone": "bad"
  }
 ],
 "quiz": {
  "q": "A pod with a 2 GB memory limit and `-Xmx2g` keeps getting OOMKilled, but heap usage looks fine. Why?",
  "options": [
   "The GC is too slow",
   "Kubernetes has a bug",
   "Heap + metaspace + threads + buffers add up to more than 2 GB",
   "The JIT is disabled"
  ],
  "answer": 2,
  "why": "The container limit covers the whole process, not just the heap. Size the heap to ~75% of the limit."
 }
}
```

## Start here: the mental model

**In one sentence:** the JVM is a program that loads your bytecode, keeps your objects in memory it manages for you, and gradually rewrites your hottest code into optimised machine code while it runs.

**An analogy.** Think of the JVM as a restaurant kitchen:

- The **class loaders** are the delivery entrance: recipes (`.class` files) arrive, get checked, and are filed away (Metaspace).
- The **heap** is the shared cold room where every dish in progress (object) is stored. A cleaning crew (the garbage collector) throws away dishes nobody is going to serve.
- Each cook (**thread**) has a small personal workbench (the **stack**) holding only what they are working on right now — and pointers to dishes in the cold room.
- The **JIT compiler** is the head chef watching which recipes are ordered most, then turning them into a fast, specialised routine.

**Why seniors are asked about it.** Almost every production memory or latency incident maps to one of these boxes: a pod killed for using too much memory, a slow first minute after deploy (JIT warm-up), a `Metaspace` OOM after many redeploys, a `StackOverflowError` from deep recursion. Interviewers want to see that you can go from *symptom* → *memory area* → *diagnostic tool* → *fix*.

**How to think about it in three questions:**

1. *Where does this data live?* (heap, stack, Metaspace, off-heap)
2. *Who frees it, and when?* (GC for the heap, frame pop for the stack, class unloading for Metaspace, you/Cleaner for direct memory)
3. *What fails when it fills up, and how do I see it?* (error message, metric, `jcmd` command)

## Key terms

| Term | Plain meaning |
|---|---|
| Bytecode | Platform-independent instructions in `.class` files that the JVM executes |
| Class loader | Component that finds class bytes and turns them into `Class` objects |
| Heap | Shared memory for all objects and arrays, managed by the garbage collector |
| Stack frame | Per-method-call record holding local variables and operands |
| Metaspace | Native (non-heap) memory holding class metadata |
| Code cache | Native memory holding JIT-compiled machine code |
| JIT (C1/C2) | Just-in-time compilers that turn hot bytecode into optimised machine code |
| Escape analysis | JIT proof that an object never leaves a method, so it need not be heap-allocated |
| Safepoint | A moment where all Java threads are paused at a known state (GC, deopt) |
| Compressed oops | 32-bit object references on heaps < ~32 GB, saving memory |
| RSS | Resident Set Size: the real memory a process uses, which the container limit applies to |
| NMT | Native Memory Tracking: JVM feature that breaks down non-heap memory use |

## The big picture

```diagram
{
 "type": "layers",
 "title": "Inside a JVM process",
 "layout": "columns",
 "groups": [
  {
   "label": "Class loader subsystem",
   "sub": "load → link → init",
   "arrow": "",
   "detail": "Turns `.class` bytes into `Class` objects. Parent-delegation (App → Platform → Bootstrap) stops anyone spoofing `java.lang.String`.",
   "items": [
    {
     "label": "Bootstrap loader",
     "detail": "Loads core JDK classes (from the CDS archive when available). Written in native code; shows up as `null` parent."
    },
    {
     "label": "Platform / App loaders",
     "detail": "Application loader reads your classpath. Spring Boot's fat jar adds `LaunchedURLClassLoader` for nested `BOOT-INF/lib` jars; Tomcat uses child-first loaders."
    },
    {
     "label": "Link: verify · prepare · resolve",
     "detail": "Bytecode verification, static fields set to defaults, symbolic references resolved lazily."
    },
    {
     "label": "Init: <clinit>",
     "detail": "Static initializers run once, thread-safely — the reason the holder-idiom singleton works."
    }
   ]
  },
  {
   "label": "Runtime data areas",
   "sub": "where things live",
   "arrow": "",
   "detail": "Map each area to a failure mode and a diagnostic tool — that is the senior answer.",
   "items": [
    {
     "label": "Heap",
     "sub": "shared",
     "tone": "bad",
     "detail": "Objects and arrays, managed by the GC. Fails with `OutOfMemoryError: Java heap space`. Diagnose with heap dumps + Eclipse MAT, JFR Old Object Sample."
    },
    {
     "label": "Metaspace",
     "sub": "native",
     "detail": "Class metadata. Unbounded by default → class-loader leaks show up as `OOM: Metaspace`. Cap with `-XX:MaxMetaspaceSize`."
    },
    {
     "label": "Code cache",
     "sub": "native",
     "detail": "JIT-compiled machine code. When full, the JIT stops compiling and performance falls off a cliff (`CodeCache is full`)."
    },
    {
     "label": "Thread stacks",
     "sub": "per thread",
     "detail": "Frames with locals and operand stacks, ~1 MB reserved per platform thread. Deep recursion → `StackOverflowError`; thread explosion → native OOM."
    },
    {
     "label": "PC register",
     "sub": "per thread",
     "detail": "Address of the bytecode instruction being executed."
    },
    {
     "label": "Direct memory",
     "sub": "off-heap",
     "detail": "`ByteBuffer.allocateDirect`, Netty pools. Fails with `OOM: Direct buffer memory`; cap with `-XX:MaxDirectMemorySize`."
    }
   ]
  },
  {
   "label": "Execution engine",
   "sub": "runs & optimises",
   "detail": "Starts interpreting immediately, then compiles hot code in tiers.",
   "items": [
    {
     "label": "Interpreter",
     "detail": "Executes bytecode straight away while collecting profiles."
    },
    {
     "label": "C1 (tiers 1–3)",
     "detail": "Fast compile with light optimisation and profiling counters."
    },
    {
     "label": "C2 (tier 4)",
     "detail": "Aggressive, speculative optimisation using profiles: inlining, escape analysis, lock elision. Deoptimises when an assumption breaks."
    },
    {
     "label": "GC threads",
     "detail": "Concurrent and parallel collector threads. Pauses need all mutator threads at a safepoint."
    },
    {
     "label": "JNI / FFM",
     "detail": "Native calls. Native frames can pin virtual threads and are invisible to the GC."
    }
   ]
  }
 ]
}
```

A senior answer ties each box to a **production symptom**: `OutOfMemoryError: Metaspace` (class-loader leak), `StackOverflowError` (deep recursion), long GC pauses (heap sizing), slow warm-up (JIT tiers).

## Runtime data areas

| Area | Shared? | Holds | Typical failure |
|---|---|---|---|
| **Heap** | All threads | Objects, arrays | `OOM: Java heap space` |
| **Metaspace** (native) | All threads | Class metadata, method bytecode | `OOM: Metaspace` |
| **Code cache** | All threads | JIT-compiled native code | JIT disabled, "CodeCache is full" |
| **JVM stack** | Per thread | Frames: locals, operand stack | `StackOverflowError` |
| **PC register** | Per thread | Current instruction | — |
| **Native method stack** | Per thread | JNI frames | — |
| **Direct memory** | Off-heap | `ByteBuffer.allocateDirect`, Netty | `OOM: Direct buffer memory` |

> Since Java 8, **PermGen is gone**; class metadata lives in **Metaspace** (native memory, unbounded by default — cap it with `-XX:MaxMetaspaceSize`). Interned strings and static fields moved to the heap.

### Object layout (64-bit HotSpot)

```diagram
{
 "type": "segments",
 "title": "Object layout on 64-bit HotSpot",
 "unit": "bytes",
 "variants": [
  {
   "label": "new Object()",
   "note": "An empty object is 16 bytes: 12 bytes of header padded to an 8-byte boundary.",
   "segments": [
    {
     "label": "mark word",
     "size": 8,
     "detail": "Identity hash, lock state (thin/inflated), GC age bits.",
     "color": "#f89820"
    },
    {
     "label": "klass pointer",
     "size": 4,
     "detail": "Compressed pointer to the class metadata in Metaspace (`UseCompressedClassPointers`, default).",
     "color": "#3e9bff"
    },
    {
     "label": "padding",
     "size": 4,
     "detail": "Objects are 8-byte aligned (`ObjectAlignmentInBytes`).",
     "color": "#8a94a3"
    }
   ]
  },
  {
   "label": "record Point(int x, int y)",
   "note": "12-byte header + 8 bytes of fields = 20 → padded to 24.",
   "segments": [
    {
     "label": "mark word",
     "size": 8,
     "color": "#f89820",
     "detail": "Hash, lock and GC age bits."
    },
    {
     "label": "klass",
     "size": 4,
     "color": "#3e9bff",
     "detail": "Compressed class pointer."
    },
    {
     "label": "int x",
     "size": 4,
     "color": "#6db33f",
     "detail": "Fields are packed by size; the JVM may reorder them."
    },
    {
     "label": "int y",
     "size": 4,
     "color": "#6db33f",
     "detail": "Second field."
    },
    {
     "label": "padding",
     "size": 4,
     "color": "#8a94a3",
     "detail": "Pad to a multiple of 8."
    }
   ]
  },
  {
   "label": "Point, no compressed class ptrs",
   "note": "Same 24 bytes here, but references inside objects double when the heap is > 32 GB (no compressed oops).",
   "segments": [
    {
     "label": "mark word",
     "size": 8,
     "color": "#f89820",
     "detail": "Hash, lock and GC age bits."
    },
    {
     "label": "klass (64-bit)",
     "size": 8,
     "color": "#3e9bff",
     "detail": "Full 8-byte class pointer."
    },
    {
     "label": "int x",
     "size": 4,
     "color": "#6db33f",
     "detail": "Field."
    },
    {
     "label": "int y",
     "size": 4,
     "color": "#6db33f",
     "detail": "Field."
    }
   ]
  },
  {
   "label": "Point, compact headers (JDK 24+)",
   "note": "JEP 450 `-XX:+UseCompactObjectHeaders`: the class pointer moves into the mark word → 16 bytes, a third smaller.",
   "segments": [
    {
     "label": "header (mark + klass)",
     "size": 8,
     "color": "#f89820",
     "detail": "Class pointer squeezed into the mark word (22 bits)."
    },
    {
     "label": "int x",
     "size": 4,
     "color": "#6db33f",
     "detail": "Field."
    },
    {
     "label": "int y",
     "size": 4,
     "color": "#6db33f",
     "detail": "Field."
    }
   ]
  }
 ]
}
```

An empty `new Object()` is **16 bytes**. With Compressed OOPs (default for heaps < ~32 GB) references are 4 bytes — which is why going from a 31 GB to a 33 GB heap can *reduce* usable capacity. Java 24's **Compact Object Headers** (JEP 450, `-XX:+UseCompactObjectHeaders`) shrinks the header to 8 bytes.

## Class loading

1. **Loading** – find bytes, create `Class` object.
2. **Linking** – *verify* bytecode, *prepare* static fields with defaults, *resolve* symbolic references (lazily).
3. **Initialization** – run `<clinit>` (static initializers). Thread-safe, done once — the basis of the *holder idiom* singleton.

**Parent-delegation**: Application → Platform → Bootstrap. A loader asks its parent first, so `java.lang.String` can't be spoofed. Frameworks deliberately break this: Tomcat's `WebappClassLoader` is child-first; Spring Boot's fat jar uses `LaunchedURLClassLoader` to read nested jars.

```java
// Classic class-loader leak: a ThreadLocal or static cache in a shared lib
// holds an object whose class was loaded by an undeployed webapp loader.
// The whole loader (and every class it loaded) can't be collected → Metaspace OOM.
```

## Execution engine & JIT

- **Interpreter** starts immediately.
- **C1** (client) compiles hot methods quickly with light optimization + profiling.
- **C2** (server) recompiles the hottest code with aggressive optimizations using the profile.
- **Tiered compilation** (default): levels 0 → 3 → 4.

Key C2 optimizations to name: **inlining** (the mother of all optimizations), **escape analysis** (scalar replacement — objects that never escape aren't heap-allocated), **lock elision/coarsening**, **loop unrolling**, **intrinsics** (e.g. `System.arraycopy`, `String.equals`), and **deoptimization** when a speculative assumption (e.g. monomorphic call site) breaks.

```bash
-XX:+PrintCompilation                      # see what gets compiled
-XX:+UnlockDiagnosticVMOptions -XX:+PrintInlining
-Xlog:gc*,safepoint:file=gc.log:time,uptime # unified logging (JDK 9+)
```

### Warm-up & startup options
- **CDS / AppCDS** – share pre-parsed class metadata across JVMs (`-XX:SharedArchiveFile`).
- **CRaC** – checkpoint/restore a warmed JVM (Spring Boot 3.2+ supports it).
- **GraalVM native image** – AOT, ms startup, lower RSS; trade-offs: closed-world assumption, reflection config, lower peak throughput without PGO.
- **Project Leyden / AOT cache** (JDK 24+, JEP 483) – ahead-of-time class loading & linking.

## Safepoints

A safepoint is a point where all Java threads are paused at a known state (for GC, deoptimization, biased-lock revocation in older JDKs, thread dumps). **Time-to-safepoint** can dominate a "GC pause": a long counted loop without a safepoint poll can stall every thread. Diagnose with `-Xlog:safepoint`.

## Container awareness

Since JDK 10 (backported to 8u191) the JVM reads cgroup limits. Prefer percentages over fixed `-Xmx` in Kubernetes:

```bash
-XX:MaxRAMPercentage=75.0 -XX:InitialRAMPercentage=50.0 -XX:+ExitOnOutOfMemoryError
```

Remember total RSS = heap + metaspace + code cache + thread stacks (≈1 MB each by default) + direct buffers + GC structures + native libs. A pod OOMKilled with a *healthy heap* is usually off-heap growth — use **Native Memory Tracking** (`-XX:NativeMemoryTracking=summary` then `jcmd <pid> VM.native_memory summary`).

## Worked example: the pod that kept getting OOMKilled

**Symptom.** An order service on Kubernetes (memory limit 2 GiB, `-Xmx1800m`) restarts several times a day with `OOMKilled` (exit code 137). Grafana shows heap usage peaking at 1.3 GB — nowhere near the limit. No `OutOfMemoryError` in the logs, no heap dump.

**Step 1 — read the symptom correctly.** Exit 137 with no Java error means the **Linux kernel** killed the process because its RSS crossed the cgroup limit. The JVM never got a chance to throw anything. So the problem is *total* process memory, not the heap.

**Step 2 — add up what the JVM needs beyond the heap.**

| Area | Rough size |
|---|---|
| Heap (`-Xmx`) | 1800 MB |
| Metaspace | ~150 MB |
| Thread stacks: 400 threads × 1 MB | ~400 MB |
| Code cache, GC structures, direct buffers | ~150 MB |
| **Total** | **~2.5 GB > 2 GiB limit** |

**Step 3 — confirm with data.** Start the JVM with `-XX:NativeMemoryTracking=summary`, then:

```bash
jcmd 1 VM.native_memory baseline
# ... wait for traffic ...
jcmd 1 VM.native_memory summary.diff
```

The diff shows `Thread` growing from 200 MB to 410 MB during peaks: the Tomcat pool plus an unbounded `@Async` executor were creating hundreds of threads.

**Step 4 — fix.**

```bash
# size the heap as a share of the container, leaving room for everything else
-XX:MaxRAMPercentage=70 -XX:MaxMetaspaceSize=256m -XX:+ExitOnOutOfMemoryError
```

…and bound the `@Async` executor (`spring.task.execution.pool.max-size=32`, `queue-capacity=500`). Add an alert on **container RSS vs limit**, not just heap.

**How to tell it in an interview.** "The heap looked healthy, but exit 137 told me the kernel killed us on RSS. NMT showed thread stacks growing with an unbounded executor. We moved from a fixed `-Xmx` to `MaxRAMPercentage=70`, bounded the pool, and alerted on RSS — no restarts since."

## Cheat sheet

- **Heap** → objects; fails with `OutOfMemoryError: Java heap space`; diagnose with heap dump + Eclipse MAT.
- **Metaspace** → class metadata, native, unbounded by default; leaks come from class loaders that can't be unloaded.
- **Stack** → per thread, ~1 MB each; `StackOverflowError` = recursion too deep; many threads = lots of native memory.
- **Exit 137 / OOMKilled** = kernel killed the process on RSS → look off-heap (threads, direct buffers, Metaspace, malloc).
- **Containers:** prefer `-XX:MaxRAMPercentage=70–75` over a fixed `-Xmx`; leave 25–30% for non-heap memory.
- **Heaps above ~32 GB** lose compressed oops → every reference doubles; stay under or go much bigger.
- **JIT:** interpreter → C1 → C2; first minutes after deploy are slower (warm-up); CDS/CRaC/AOT help startup.
- **Tools:** `jcmd <pid> VM.native_memory`, `GC.heap_dump`, `Thread.print`, `GC.class_histogram`; JFR for low-overhead profiling.

<!-- signals -->
- Maps each memory area to a concrete failure mode and the tool used to diagnose it (`jcmd`, NMT, heap dumps, JFR).
- Explains why heap > 32 GB loses compressed OOPs and how that affects sizing decisions.
- Knows the JIT is speculative: inlining, escape analysis, deoptimization — and why micro-benchmarks need JMH.
- Has debugged a real class-loader / Metaspace leak or a container OOMKill and can tell the story.
- Discusses startup trade-offs: CDS, CRaC, GraalVM native image, Leyden.

<!-- pitfalls -->
- Saying "PermGen" for a modern JVM, or claiming Metaspace is part of the heap.
- Setting `-Xmx` equal to the container memory limit — leaves no room for off-heap memory and gets the pod OOMKilled.
- Benchmarking with `System.nanoTime()` loops instead of JMH (dead-code elimination, no warm-up).
- Assuming `String.intern()` is free — the string table is a fixed-size hash table (`-XX:StringTableSize`).

<!-- questions -->
### Q: What happens, step by step, when you run `java -jar app.jar`?
The launcher creates the JVM (parses flags, sizes heap, starts GC/JIT/compiler threads), the **bootstrap loader** loads core classes (from the CDS archive if available), then the **application class loader** reads `Main-Class` from the manifest (for Spring Boot that's `JarLauncher`, which builds a class loader for nested `BOOT-INF/lib` jars and then invokes your `Start-Class`). The main class is loaded → linked (verified, prepared) → initialized (`<clinit>`), and `main` runs on the main thread in the interpreter. Hot methods get compiled by C1 then C2. On exit, shutdown hooks run (Spring uses one to close the context gracefully).

### Q: [Expert] A pod keeps getting OOMKilled but heap usage in Grafana is only 60%. How do you investigate?
The kernel killed the process because **RSS** exceeded the cgroup limit, not because the heap was full (that would be a Java `OutOfMemoryError`). Off-heap suspects: thread stacks (thread explosion — check `jcmd Thread.print` / thread count metric), direct buffers (Netty, NIO — `BufferPoolMXBean`), Metaspace (class generation via proxies/Groovy/scripting), code cache, glibc malloc arenas (set `MALLOC_ARENA_MAX=2`), native libraries (compression, RocksDB). Enable **NMT**, take a baseline and a later `VM.native_memory summary.diff`. Fix by bounding the culprit, lowering `MaxRAMPercentage` to leave headroom, and alerting on RSS vs limit, not just heap.

### Q: Why can a 33 GB heap hold fewer objects than a 31 GB heap?
Below ~32 GB, HotSpot uses **compressed ordinary object pointers**: 32-bit references shifted by 3 (8-byte alignment) can address 32 GB. Above that, references become 64-bit, so every reference field and array slot doubles in size; reference-heavy heaps can lose 20–40% effective capacity. Either stay under the threshold or jump substantially higher (e.g. 48 GB+). `-XX:ObjectAlignmentInBytes=16` extends the range to 64 GB at the cost of padding.

### Q: Explain escape analysis and give an example where it helps.
C2 analyses whether an object reference can **escape** the method/thread. If not, it can do **scalar replacement** (fields become locals in registers; no heap allocation) and **lock elision** (synchronization on a non-escaping object is removed). Example: a `Point` created inside a loop to compute a distance and never stored. It only works if the allocating code gets inlined — so large methods (`-XX:FreqInlineSize`) or megamorphic calls defeat it.

### Q: What is a class-loader leak and how do you find one?
A class loader can only be collected when **no** instance of any class it loaded, nor the `Class` objects themselves, nor the loader, is reachable. Leaks happen when a longer-lived loader (JDK, container) holds a reference into a shorter-lived one: `ThreadLocal`s on pooled threads, JDBC drivers registered in `DriverManager`, static caches, shutdown hooks, MBeans. Symptom: Metaspace grows on every redeploy. Diagnose with a heap dump in Eclipse MAT ("Duplicate classes", path to GC roots from the stale `ClassLoader`), or `jcmd GC.class_stats`/`VM.classloaders`.

### Q: What is a safepoint and why does it matter for latency?
A safepoint is a global stop where all mutator threads are at a well-defined state so the VM can perform operations like GC root scanning or deoptimization. The JVM must wait for **every** thread to reach a poll; a thread stuck in a long counted `int` loop (where the JIT removed polls) delays everyone — "time to safepoint". In logs you'll see the pause split into reaching-safepoint vs at-safepoint time. JDK 10+ **thread-local handshakes** reduce the need for global safepoints.

### Q: [Core] Stack vs heap — what goes where?
Each thread's **stack** holds frames with local primitives and **references**; the **objects** those references point to live on the **heap** (unless escape analysis scalar-replaces them). Stack memory is reclaimed when the frame pops; heap memory is reclaimed by the GC. Static fields live with the `Class` mirror on the heap; class metadata in Metaspace.
