import type { Config, Node, RenderableTreeNode } from "@markdoc/markdoc";
import { serviceDiagram, serviceMap } from "../services/diagram.js";
import { type Endpoint, type ServiceGraph, callTargets } from "../services/graph.js";
import type { ServiceState } from "../types.js";
import { factTags } from "./facts.js";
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

/** What a page needs to say who calls whom. */
export interface ServicePage {
	graph: ServiceGraph;
	/** The document being rendered. */
	nodeId: string;
	/** A link from the page to a document, or to a section of one. */
	hrefFor(nodeId: string, anchor?: string): string;
}

const STATE_TEXT: Record<ServiceState, string> = {
	running: "Running",
	built: "Built, not in use yet",
	planned: "Planned",
};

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

/**
 * How the service tags show. A fact's tag gives the reader what the heading and
 * the text leave out: which service a call goes to, and who calls an offer.
 * Without a page to take that from, as in a section embedded on its own, the
 * tags show nothing and the text around them stays.
 */
function factConfig(
	{ Tag }: MarkdocLibrary,
	ast: Node,
	page: ServicePage | undefined
): Config["tags"] {
	// By line, because Markdoc hands a transform a copy of the node it parsed.
	const headings = new Map([...factTags(ast)].map(({ tag, heading }) => [tag.lines[0], heading]));
	const sectionOf = (tag: Node) => headings.get(tag.lines[0])?.attributes.id;
	const service = [...(page?.graph.services.values() ?? [])].find(
		({ node }) => node.id === page?.nodeId
	);
	const href = (node: { id: string }, anchor?: string) => page?.hrefFor(node.id, anchor);

	const diagram = (source: string | undefined) =>
		source ? [new Tag("pre", {}, [new Tag("code", { class: "language-mermaid" }, [source])])] : [];
	const link = (text: string, to: string | undefined) => new Tag("a", { href: to ?? "" }, [text]);
	const list = (links: InstanceType<typeof Tag>[]) =>
		links.flatMap((item, index) => (index ? [", ", item] : [item]));
	const fact = (...children: RenderableTreeNode[]) =>
		new Tag("p", { class: "weft-fact" }, children);

	const describe = (end: Endpoint): RenderableTreeNode => {
		switch (end.kind) {
			case "service": {
				const name = end.offer ? `${end.service.name}: ${end.offer.name}` : end.service.name;
				return link(name, href(end.service.node, end.offer && `#${end.offer.id}`));
			}
			case "part":
				return link(end.part.name, href(end.service.node, `#${end.part.id}`));
			case "outside":
				return end.outside.name;
			case "unknown":
				return end.offerId ? `${end.serviceId}/${end.offerId}` : end.serviceId;
		}
	};

	return {
		...MARKDOC_CONFIG.tags,
		service: {
			...MARKDOC_CONFIG.tags?.service,
			transform(node, config) {
				const children = node.transformChildren(config);
				if (!page || !service) return children;
				return [
					fact(STATE_TEXT[service.state]),
					...children,
					...diagram(serviceDiagram(page.graph, service.id, href)),
				];
			},
		},
		offer: {
			...MARKDOC_CONFIG.tags?.offer,
			transform(node) {
				const offer = service?.offers.find(({ id }) => id === sectionOf(node));
				const callers = page?.graph.calls.filter(
					({ to }) => offer && to.kind === "service" && to.offer === offer
				);
				if (!offer || !callers?.length) return [];
				return fact(
					"Called by ",
					...list(
						callers.map(({ owner, call }) =>
							link(`${owner.name}: ${call.name}`, href(owner.node, `#${call.id}`))
						)
					)
				);
			},
		},
		call: {
			...MARKDOC_CONFIG.tags?.call,
			transform(node) {
				const resolved = page?.graph.calls.find(
					({ owner, call }) => owner.node.id === page.nodeId && call.id === sectionOf(node)
				);
				if (!resolved) return [];
				const flows = resolved.flows.some(({ node: shown }) => shown) ? callTargets(resolved) : [];
				return fact(
					describe(resolved.from),
					" \u2192 ",
					describe(resolved.to),
					` \u00b7 ${STATE_TEXT[resolved.call.state]}`,
					...(flows.length
						? [" \u00b7 ", ...list(flows.map(({ node: shown, title }) => link(title, href(shown))))]
						: [])
				);
			},
		},
		part: { ...MARKDOC_CONFIG.tags?.part, transform: () => [] },
		outside: { ...MARKDOC_CONFIG.tags?.outside, transform: () => [] },
		"service-map": {
			...MARKDOC_CONFIG.tags?.["service-map"],
			transform: () => (page ? diagram(serviceMap(page.graph, href)) : []),
		},
	};
}

/** Turn a Markdoc document into the HTML tree weft's renderer finishes and sanitizes. */
export function markdocToHast(
	library: MarkdocLibrary,
	content: string,
	page?: ServicePage
): HastRoot {
	const ast = parseMarkdoc(library, content);
	const rendered = library.transform(ast, {
		...renderConfig(library),
		tags: factConfig(library, ast, page),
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
