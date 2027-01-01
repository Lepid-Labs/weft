/**
 * Browser-safe exports from @lepid-labs/weft-core — no Node.js built-ins.
 * Use this entry point in browser/embed builds.
 */
export {
	openApiOperationAnchor,
	openApiSchemaAnchor,
	parseOpenApiSpec,
} from "./anchors/openapi.js";
export { splitClicks } from "./links/clicks.js";
export type { DiagramClick } from "./links/clicks.js";
export { nodeIdToDocPath } from "./node-path.js";
export {
	INCLUDES,
	INCLUDE_DEFAULTS,
	extractSection,
	includeMatcher,
	linkResolver,
	relativeHref,
	resolveHref,
} from "./includes.js";
export type { SectionRange } from "./includes.js";
export { blankFrontmatter, isMarkdoc } from "./markdoc/format.js";
export { markdocToHast } from "./markdoc/hast.js";
export type { ServicePage } from "./markdoc/hast.js";
export { serviceGraph } from "./services/graph.js";
export type { ServiceGraph } from "./services/graph.js";
export type { MarkdocLibrary } from "./markdoc/parse.js";
export type {
	ServiceFacts,
	ServiceState,
	Anchor,
	Assertions,
	IncludeContributes,
	IncludeDefaults,
	IncludeHeadingShift,
	Manifest,
	ProjectManifest,
	ProjectsIndex,
	WeftNode,
	WeftEdge,
	WeftProject,
	WeftProjectRef,
	LinkRef,
	SearchResult,
	SiteConfig,
	StyleConfig,
	WeftConfig,
} from "./types.js";
