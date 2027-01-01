import type { MarkdocLibrary } from "@lepid-labs/weft-core/browser";

/**
 * Load the Markdoc library: a lazy chunk of the app's own build. The embed
 * replaces this module with `markdoc-cdn.ts`, since its builds are single files.
 */
export const loadMarkdoc = (): Promise<MarkdocLibrary> =>
	import("@lepid-labs/weft-core/markdoc").then((module) => module.default);
