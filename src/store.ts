import { useSyncExternalStore } from 'react';

export interface ProgressState {
  /** completed topic slugs */
  done: string[];
  /** bookmarked question ids */
  bookmarks: string[];
  /** question ids marked "got it" in practice */
  known: string[];
  /** question ids marked "review again" in practice */
  review: string[];
  /** day-before questions the reader can answer out loud */
  ready: string[];
  lastTopic?: string;
}

const KEY = 'jl-progress-v1';
const empty: ProgressState = { done: [], bookmarks: [], known: [], review: [], ready: [] };

function load(): ProgressState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty;
    return { ...empty, ...JSON.parse(raw) };
  } catch {
    return empty;
  }
}

let state: ProgressState = load();
const listeners = new Set<() => void>();

function set(next: ProgressState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable — keep in memory */
  }
  listeners.forEach((l) => l());
}

const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

export const progress = {
  toggleDone: (slug: string) => set({ ...state, done: toggle(state.done, slug) }),
  toggleBookmark: (id: string) => set({ ...state, bookmarks: toggle(state.bookmarks, id) }),
  markKnown: (id: string) =>
    set({
      ...state,
      known: state.known.includes(id) ? state.known : [...state.known, id],
      review: state.review.filter((x) => x !== id),
    }),
  markReview: (id: string) =>
    set({
      ...state,
      review: state.review.includes(id) ? state.review : [...state.review, id],
      known: state.known.filter((x) => x !== id),
    }),
  visit: (slug: string) => {
    if (state.lastTopic !== slug) set({ ...state, lastTopic: slug });
  },
  resetPractice: () => set({ ...state, known: [], review: [] }),
  toggleReady: (id: string) => set({ ...state, ready: toggle(state.ready, id) }),
  resetReady: () => set({ ...state, ready: [] }),
  resetAll: () => set(empty),
};

export function useProgress(): ProgressState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state,
  );
}
