import type { ExplainerSpec } from './engine';

export interface ExplainerEntry {
  /** rounded length, shown on buttons before the script has loaded */
  minutes: number;
  load: () => Promise<{ default: ExplainerSpec }>;
}

/** Animated explainer videos, by lesson slug. Scripts are code-split and load on demand. */
export const EXPLAINERS: Record<string, ExplainerEntry> = {
  'hashmap-vs-concurrenthashmap': { minutes: 10, load: () => import('./scripts/hashmap-vs-chm') },
};
