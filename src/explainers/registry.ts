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
};
