import type { MarkdocLibrary } from "@lepid-labs/weft-core/browser";

/** The Markdoc version this build was made against — replaced at build time. */
declare const __MARKDOC_VERSION__: string;

/**
 * Where the embed loads Markdoc from, for the same reason as mermaid: a bundle
 * is one file, and only a page with a Markdoc document should pay for it. When
 * it cannot be loaded, the document shows with its tags as text.
 */
export const MARKDOC_CDN_URL = `https://cdn.jsdelivr.net/npm/@markdoc/markdoc@${__MARKDOC_VERSION__}/dist/index.mjs`;

/** Stands in for `$lib/markdoc-library.js`; `vite.config.ts` makes the swap. */
export const loadMarkdoc = (): Promise<MarkdocLibrary> =>
	import(/* @vite-ignore */ MARKDOC_CDN_URL).then((module) => module.default);
