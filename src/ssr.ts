/**
 * True only while the build renders pages to static HTML (src/entry-server.tsx). That HTML carries
 * text the app normally shows on demand (every lesson step, every answer), so crawlers and readers
 * without JavaScript get the whole page. In the browser this is always false.
 */
export const PRERENDER: boolean = import.meta.env.SSR;
