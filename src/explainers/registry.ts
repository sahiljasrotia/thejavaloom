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
  'ioc-bean-lifecycle': { minutes: 4, load: () => import('./scripts/ioc-bean-lifecycle'), voice: () => import('./voice/ioc-bean-lifecycle.json') },
  'aop-proxies': { minutes: 3, load: () => import('./scripts/aop-proxies'), voice: () => import('./voice/aop-proxies.json') },
  transactions: { minutes: 4, load: () => import('./scripts/transactions'), voice: () => import('./voice/transactions.json') },
  'boot-autoconfiguration': { minutes: 4, load: () => import('./scripts/boot-autoconfiguration'), voice: () => import('./voice/boot-autoconfiguration.json') },
  'rest-api-design': { minutes: 4, load: () => import('./scripts/rest-api-design'), voice: () => import('./voice/rest-api-design.json') },
  'jpa-hibernate': { minutes: 4, load: () => import('./scripts/jpa-hibernate'), voice: () => import('./voice/jpa-hibernate.json') },
  'spring-security': { minutes: 3, load: () => import('./scripts/spring-security'), voice: () => import('./voice/spring-security.json') },
  'testing-strategy': { minutes: 4, load: () => import('./scripts/testing-strategy'), voice: () => import('./voice/testing-strategy.json') },
  observability: { minutes: 4, load: () => import('./scripts/observability'), voice: () => import('./voice/observability.json') },
  'performance-tuning': { minutes: 4, load: () => import('./scripts/performance-tuning'), voice: () => import('./voice/performance-tuning.json') },
  'microservice-patterns': { minutes: 4, load: () => import('./scripts/microservice-patterns'), voice: () => import('./voice/microservice-patterns.json') },
  'resilience-patterns': { minutes: 4, load: () => import('./scripts/resilience-patterns'), voice: () => import('./voice/resilience-patterns.json') },
  'kafka-messaging': { minutes: 4, load: () => import('./scripts/kafka-messaging'), voice: () => import('./voice/kafka-messaging.json') },
  'caching-redis': { minutes: 4, load: () => import('./scripts/caching-redis'), voice: () => import('./voice/caching-redis.json') },
  'spring-cloud': { minutes: 4, load: () => import('./scripts/spring-cloud'), voice: () => import('./voice/spring-cloud.json') },
  'docker-java-images': { minutes: 4, load: () => import('./scripts/docker-java-images'), voice: () => import('./voice/docker-java-images.json') },
  'kubernetes-spring-boot': { minutes: 4, load: () => import('./scripts/kubernetes-spring-boot'), voice: () => import('./voice/kubernetes-spring-boot.json') },
  'jvm-resources-kubernetes': { minutes: 5, load: () => import('./scripts/jvm-resources-kubernetes'), voice: () => import('./voice/jvm-resources-kubernetes.json') },
  'aws-compute-java': { minutes: 5, load: () => import('./scripts/aws-compute-java'), voice: () => import('./voice/aws-compute-java.json') },
  'aws-messaging-data': { minutes: 5, load: () => import('./scripts/aws-messaging-data'), voice: () => import('./voice/aws-messaging-data.json') },
  'aws-security-resilience': { minutes: 4, load: () => import('./scripts/aws-security-resilience'), voice: () => import('./voice/aws-security-resilience.json') },
  'grpc-protobuf': { minutes: 5, load: () => import('./scripts/grpc-protobuf'), voice: () => import('./voice/grpc-protobuf.json') },
  'grpc-spring-boot': { minutes: 5, load: () => import('./scripts/grpc-spring-boot'), voice: () => import('./voice/grpc-spring-boot.json') },
  'grpc-production': { minutes: 5, load: () => import('./scripts/grpc-production'), voice: () => import('./voice/grpc-production.json') },
  'ordered-sorted-maps': { minutes: 5, load: () => import('./scripts/ordered-sorted-maps'), voice: () => import('./voice/ordered-sorted-maps.json') },
  'modern-java': { minutes: 4, load: () => import('./scripts/modern-java'), voice: () => import('./voice/modern-java.json') },
  'object-contracts-generics': { minutes: 5, load: () => import('./scripts/object-contracts-generics'), voice: () => import('./voice/object-contracts-generics.json') },
  'design-patterns': { minutes: 5, load: () => import('./scripts/design-patterns'), voice: () => import('./voice/design-patterns.json') },
  'system-design-java': { minutes: 6, load: () => import('./scripts/system-design-java'), voice: () => import('./voice/system-design-java.json') },
  'leadership-behavioral': { minutes: 5, load: () => import('./scripts/leadership-behavioral'), voice: () => import('./voice/leadership-behavioral.json') },
};
