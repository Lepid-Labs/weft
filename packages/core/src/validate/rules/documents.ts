import { DIAGRAM_CLICK_UNKNOWN } from "../../manifest.js";
import { MARKDOC_INVALID } from "../../markdoc/check.js";
import type { Anchor, WeftNode } from "../../types.js";
import type { Finding, Rule, Validator } from "../types.js";

export const MARKDOC_INVALID_RULE: Rule = {
	id: MARKDOC_INVALID,
	description: "A Markdoc document uses a tag, an attribute or a section ID that is not valid",
	defaultSeverity: "error",
};

export const DIAGRAM_CLICK_UNKNOWN_RULE: Rule = {
	id: DIAGRAM_CLICK_UNKNOWN,
	description: "A diagram's `click` line names a box or an arrow the diagram does not have",
	defaultSeverity: "error",
};

export const SECTION_ID_DUPLICATE: Rule = {
	id: "section-id-duplicate",
	description: "Two sections of one document answer to the same anchor",
	defaultSeverity: "error",
};

/**
 * Anchors two headings of a document share. Only a section ID can cause one:
 * anchors made from headings' words are numbered apart.
 */
function sharedAnchors(node: WeftNode): Finding[] {
	const holders = new Map<string, Anchor[]>();
	for (const anchor of node.anchors) {
		for (const name of new Set([anchor.slug, anchor.alias ?? anchor.slug])) {
			holders.set(name, [...(holders.get(name) ?? []), anchor]);
		}
	}

	return [...holders].flatMap(([name, anchors]) => {
		if (anchors.length < 2) return [];
		const lines = anchors.map((anchor) => anchor.line ?? 0);
		return [
			{
				rule: SECTION_ID_DUPLICATE.id,
				message: `${name} names more than one section: lines ${lines.join(" and ")}`,
				target: { kind: "node" as const, node: node.id, anchor: name },
				hint: "Give one of the sections another ID.",
				data: { lines },
			},
		];
	});
}

/** Check what each document says on its own. */
export const documentValidator: Validator = {
	rules: [MARKDOC_INVALID_RULE, DIAGRAM_CLICK_UNKNOWN_RULE, SECTION_ID_DUPLICATE],

	run({ manifest }) {
		return manifest.nodes.flatMap((node): Finding[] => [
			...(node.problems ?? []).map(({ rule, message, line }) => ({
				rule,
				message: `Line ${line}: ${message}`,
				target: { kind: "node" as const, node: node.id },
				data: { line },
			})),
			...(node.type === "markdown" ? sharedAnchors(node) : []),
		]);
	},
};
