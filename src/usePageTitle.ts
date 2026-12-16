import { useEffect } from 'react';

const DEFAULT_TITLE = 'The Java Loom — Senior Java & Spring Boot Prep';

/** Sets the browser tab title for a page (kept in sync with scripts/prerender-meta.mjs). */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title;
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [title]);
}
