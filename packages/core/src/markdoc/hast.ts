import type { Config, RenderableTreeNode } from "@markdoc/markdoc";
import { SECTION_ID } from "./format.js";
import { MARKDOC_CONFIG, type MarkdocLibrary, parseMarkdoc } from "./parse.js";

/** The part of `hast` this produces, declared here so core needs no types for it. */
export interface HastElement {
	type: "element";
	tagName: string;
	properties: Record<string, string | number | boolean | string[]>;
	children: HastContent[];
	/** `sectionId`: an ID the document gave this heading. Raw HTML has no way to set it. */
	data?: { sectionId?: string };
}
export type HastContent = HastElement | { type: "text"; value: string };
export interface HastRoot {
	type: "root";
	children: HastContent[];
}

const HEADING = /^h[1-6]$/;

const renderConfig = ({ Tag, nodes }: MarkdocLibrary): Config => ({
	nodes: {
		// The shape Markdown's own pipeline gives a fence, so that highlighting,
		// the language chip and diagrams treat both alike.
		fence: {
			attributes: nodes.fence.attributes,
			transform(node) {
				const language = String(node.attributes.language ?? "").split(/\s/)[0];
				return new Tag("pre", {}, [
					new Tag("code", language ? { class: `language-${language}` } : {}, [
						String(node.attributes.content ?? ""),
					]),
				]);
			},
		},
	},
});

/** Turn a Markdoc document into the HTML tree weft's renderer finishes and sanitizes. */
export function markdocToHast(library: MarkdocLibrary, content: string): HastRoot {
	const rendered = library.transform(parseMarkdoc(library, content), {
		...MARKDOC_CONFIG,
		...renderConfig(library),
	});
	const children = library.Tag.isTag(rendered) ? rendered.children : [rendered];
	return { type: "root", children: children.flatMap((child) => toHast(library, child)) };
}

function toHast(
	library: MarkdocLibrary,
	node: RenderableTreeNode | RenderableTreeNode[]
): HastContent[] {
	if (Array.isArray(node)) return node.flatMap((child) => toHast(library, child));
	if (!library.Tag.isTag(node)) {
		if (node === null || node === undefined || typeof node === "object") return [];
		return [{ type: "text", value: String(node) }];
	}

	const { id, class: className, ...rest } = node.attributes;
	const properties: HastElement["properties"] = {};
	for (const [name, value] of Object.entries(rest)) {
		if (["string", "number", "boolean"].includes(typeof value)) properties[name] = value;
	}
	if (typeof className === "string") properties.className = className.split(/\s+/);

	const sectionId =
		HEADING.test(node.name) && typeof id === "string" && SECTION_ID.test(id) ? id : undefined;
	const children = node.children.flatMap((child) => toHast(library, child));
	if (HEADING.test(node.name)) trimEnd(children);

	return [
		{
			type: "element",
			tagName: node.name,
			properties,
			children,
			...(sectionId ? { data: { sectionId } } : {}),
		},
	];
}

/** Drop the space left between a heading's words and the annotation that followed them. */
function trimEnd(children: HastContent[]): void {
	const last = children.at(-1);
	if (last?.type === "text") last.value = last.value.trimEnd();
}
