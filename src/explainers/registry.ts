import type { ExplainerSpec, VoiceTrack } from './engine';

export interface ExplainerEntry {
  /** rounded length, shown on buttons before the script has loaded */
  minutes: number;
  load: () => Promise<{ default: ExplainerSpec }>;
  /** pre-generated voice-over (scripts/voice-explainer.ts); without it the player falls back to the device's voice */
  voice?: () => Promise<{ default: VoiceTrack }>;
}

/** Animated explainer videos, by lesson slug. Scripts are code-split and load on demand. */
export const EXPLAINERS: Record<string, ExplainerEntry> = {
  'hashmap-vs-concurrenthashmap': {
    minutes: 7,
    load: () => import('./scripts/hashmap-vs-chm'),
    voice: () => import('./voice/hashmap-vs-concurrenthashmap.json'),
  },
  'java-memory-model': { minutes: 7, load: () => import('./scripts/java-memory-model'), voice: () => import('./voice/java-memory-model.json') },
  'locks-synchronizers': { minutes: 6, load: () => import('./scripts/locks-synchronizers'), voice: () => import('./voice/locks-synchronizers.json') },
  'executors-thread-pools': { minutes: 5, load: () => import('./scripts/executors-thread-pools'), voice: () => import('./voice/executors-thread-pools.json') },
  completablefuture: { minutes: 4, load: () => import('./scripts/completablefuture'), voice: () => import('./voice/completablefuture.json') },
  'virtual-threads': { minutes: 4, load: () => import('./scripts/virtual-threads'), voice: () => import('./voice/virtual-threads.json') },
  'jvm-architecture-memory': { minutes: 5, load: () => import('./scripts/jvm-architecture-memory'), voice: () => import('./voice/jvm-architecture-memory.json') },
  'garbage-collection': { minutes: 5, load: () => import('./scripts/garbage-collection'), voice: () => import('./voice/garbage-collection.json') },
  'collections-internals': { minutes: 4, load: () => import('./scripts/collections-internals'), voice: () => import('./voice/collections-internals.json') },
  'lists-deques-queues': { minutes: 4, load: () => import('./scripts/lists-deques-queues'), voice: () => import('./voice/lists-deques-queues.json') },
  'concurrent-collections': { minutes: 4, load: () => import('./scripts/concurrent-collections'), voice: () => import('./voice/concurrent-collections.json') },
};
