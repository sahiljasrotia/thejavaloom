import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

export interface VizEntry {
  label: string;
  kind: 'playground' | 'lab' | 'stepper' | 'builder';
  Component: LazyExoticComponent<ComponentType>;
}

const L = (f: () => Promise<{ default: ComponentType }>) => lazy(f);

export const VIZ: Record<string, VizEntry> = {
  'jvm-architecture-memory': { label: 'Container memory budget', kind: 'lab', Component: L(() => import('./widgets/MemoryBudget')) },
  'garbage-collection': { label: 'GC playground', kind: 'playground', Component: L(() => import('./widgets/GcPlayground')) },
  'collections-internals': { label: 'HashMap playground', kind: 'playground', Component: L(() => import('./widgets/HashMapPlayground')) },
  'hashmap-vs-concurrenthashmap': { label: 'HashMap vs ConcurrentHashMap lab', kind: 'playground', Component: L(() => import('./widgets/HmVsChmLab')) },
  'lists-deques-queues': { label: 'Lists & queues lab', kind: 'lab', Component: L(() => import('./widgets/ListsLab')) },
  'ordered-sorted-maps': { label: 'LRU & TreeMap lab', kind: 'playground', Component: L(() => import('./widgets/MapsLab')) },
  'concurrent-collections': { label: 'Concurrent collections lab', kind: 'playground', Component: L(() => import('./widgets/ConcurrentLab')) },
  'modern-java': { label: 'Sealed switch lab', kind: 'lab', Component: L(() => import('./widgets/SealedSwitch')) },
  'object-contracts-generics': { label: 'equals / hashCode lab', kind: 'lab', Component: L(() => import('./widgets/ContractsLab')) },
  'java-memory-model': { label: 'Race condition lab', kind: 'playground', Component: L(() => import('./widgets/RaceLab')) },
  'locks-synchronizers': { label: 'Deadlock lab', kind: 'playground', Component: L(() => import('./widgets/DeadlockLab')) },
  'executors-thread-pools': { label: 'Thread pool playground', kind: 'playground', Component: L(() => import('./widgets/ThreadPool')) },
  completablefuture: { label: 'Fan-out timeline', kind: 'lab', Component: L(() => import('./widgets/FanOut')) },
  'virtual-threads': { label: 'Virtual threads playground', kind: 'playground', Component: L(() => import('./widgets/VirtualThreads')) },
  'ioc-bean-lifecycle': { label: 'Bean lifecycle stepper', kind: 'stepper', Component: L(() => import('./widgets/BeanLifecycle')) },
  'aop-proxies': { label: 'Proxy call lab', kind: 'lab', Component: L(() => import('./widgets/ProxyLab')) },
  transactions: { label: 'Transaction race lab', kind: 'playground', Component: L(() => import('./widgets/TxLab')) },
  'boot-autoconfiguration': { label: 'Auto-configuration lab', kind: 'lab', Component: L(() => import('./widgets/AutoConfig')) },
  'rest-api-design': { label: 'Idempotency lab', kind: 'playground', Component: L(() => import('./widgets/Idempotency')) },
  'jpa-hibernate': { label: 'N+1 query lab', kind: 'lab', Component: L(() => import('./widgets/JpaLab')) },
  'spring-security': { label: 'Filter chain lab', kind: 'stepper', Component: L(() => import('./widgets/SecurityChain')) },
  'testing-strategy': { label: 'Test suite lab', kind: 'lab', Component: L(() => import('./widgets/TestSuite')) },
  observability: { label: 'Kubernetes probe lab', kind: 'playground', Component: L(() => import('./widgets/Probes')) },
  'performance-tuning': { label: 'Connection pool playground', kind: 'playground', Component: L(() => import('./widgets/HikariLab')) },
  'microservice-patterns': { label: 'Saga & outbox lab', kind: 'stepper', Component: L(() => import('./widgets/SagaLab')) },
  'resilience-patterns': { label: 'Resilience playground', kind: 'playground', Component: L(() => import('./widgets/Resilience')) },
  'spring-cloud': { label: 'Deployment lab', kind: 'playground', Component: L(() => import('./widgets/DeployLab')) },
  'kafka-messaging': { label: 'Kafka playground', kind: 'playground', Component: L(() => import('./widgets/KafkaLab')) },
  'caching-redis': { label: 'Cache stampede lab', kind: 'playground', Component: L(() => import('./widgets/CacheLab')) },
  'grpc-protobuf': { label: 'Schema evolution lab', kind: 'lab', Component: L(() => import('./widgets/ProtoLab')) },
  'grpc-spring-boot': { label: 'Deadline propagation playground', kind: 'playground', Component: L(() => import('./widgets/DeadlineLab')) },
  'grpc-production': { label: 'gRPC load-balancing playground', kind: 'playground', Component: L(() => import('./widgets/GrpcLbLab')) },
  'aws-compute-java': { label: 'Lambda cold-start playground', kind: 'playground', Component: L(() => import('./widgets/LambdaLab')) },
  'aws-messaging-data': { label: 'SQS visibility playground', kind: 'playground', Component: L(() => import('./widgets/SqsLab')) },
  'aws-security-resilience': { label: 'IAM evaluation stepper', kind: 'stepper', Component: L(() => import('./widgets/IamLab')) },
  'docker-java-images': { label: 'Image layer lab', kind: 'lab', Component: L(() => import('./widgets/ImageLab')) },
  'kubernetes-spring-boot': { label: 'Rollout & drain playground', kind: 'playground', Component: L(() => import('./widgets/RolloutLab')) },
  'jvm-resources-kubernetes': { label: 'CPU limits & HPA playground', kind: 'playground', Component: L(() => import('./widgets/JvmK8sLab')) },
  'design-patterns': { label: 'Decorator & strategy lab', kind: 'lab', Component: L(() => import('./widgets/PatternsLab')) },
  'system-design-java': { label: 'Rate limiter playground', kind: 'playground', Component: L(() => import('./widgets/RateLimiter')) },
  'leadership-behavioral': { label: 'STAR story builder', kind: 'builder', Component: L(() => import('./widgets/StarBuilder')) },
};
