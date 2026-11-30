---
slug: jvm-architecture-memory
title: JVM Architecture & Memory Layout
level: Advanced
readTime: 14
tags: JVM, heap, metaspace, JIT, classloading
summary: How the JVM loads, links, executes and stores your code — heap generations, metaspace, stacks, JIT tiers and class loaders — explained at the depth a senior interview expects.
---

## The big picture

```
            ┌──────────────────────── JVM process ─────────────────────────┐
 .class ──► │ Class Loader Subsystem ─► Runtime Data Areas ─► Exec Engine  │
            │  (load → link → init)     Heap | Metaspace     Interpreter   │
            │                           Stacks | PC | Native  C1 / C2 JIT  │
            │                                                 GC threads   │
            └──────────────────────────────────────────────────────────────┘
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

```
┌──────────── mark word (8B) ────────────┐ hash, lock state, GC age
├──────────── klass pointer (4B)* ───────┤ compressed class pointer
├──────────── fields ... ────────────────┤
└──────────── padding to 8B ─────────────┘
* with -XX:+UseCompressedClassPointers (default)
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
