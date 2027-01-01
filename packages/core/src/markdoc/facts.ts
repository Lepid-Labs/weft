import type { Node } from "@markdoc/markdoc";
import type {
	DocumentProblem,
	ServiceCall,
	ServiceFact,
	ServiceFacts,
	ServiceState,
} from "../types.js";
import { SECTION_ID } from "./format.js";

/** Rule reported for a Markdoc document that doesn't follow the format. */
export const MARKDOC_INVALID = "markdoc-invalid";

/** Tags that take their ID and name from the heading above them. */
const UNDER_HEADING = new Set(["part", "offer", "call"]);
const FACT_TAGS = new Set([...UNDER_HEADING, "outside", "service"]);

/** A service's ID also names its box, where Mermaid gives `--` and `end` a meaning of their own. */
const SERVICE_ID = /^(?!end$)[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/;

const lineOf = (node: Node) => (node.lines[0] ?? 0) + 1;

function headingText(node: Node): string {
	return [...node.walk()]
		.filter((child) => child.type === "text" || child.type === "code")
		.map((child) => String(child.attributes.content ?? ""))
		.join("")
		.trim();
}

/** Each fact tag with the heading it stands under, in document order. */
export function* factTags(ast: Node): Generator<{ tag: Node; heading?: Node }> {
	let heading: Node | undefined;
	for (const node of ast.walk()) {
		if (node.type === "heading") heading = node;
		else if (node.type === "tag" && FACT_TAGS.has(node.tag ?? "")) yield { tag: node, heading };
	}
}

/** Read what a document states about its service, and what is wrong in how it states it. */
export function readServiceFacts(
	ast: Node,
	declaredId: string | undefined
): { service?: ServiceFacts; problems: DocumentProblem[] } {
	const problems: DocumentProblem[] = [];
	const problem = (node: Node, message: string) =>
		problems.push({ rule: MARKDOC_INVALID, message, line: lineOf(node) });

	const tags = [...factTags(ast)];
	if (!tags.length) return { problems };

	const [root, ...others] = tags.filter(({ tag }) => tag.tag === "service");
	if (!root) {
		problem(tags[0].tag, `A "${tags[0].tag.tag}" needs a "service" tag in the same document`);
		return { problems };
	}
	for (const { tag } of others) problem(tag, "A document describes one service");

	if (!declaredId || !SERVICE_ID.test(declaredId)) {
		problem(
			root.tag,
			declaredId
				? `Service ID "${declaredId}" must be lower-case words joined by single "-" or "_"`
				: 'A service needs an "id" in the document\'s front matter'
		);
		return { problems };
	}

	const service: ServiceFacts = {
		id: declaredId,
		name: root.heading ? headingText(root.heading) : declaredId,
		state: stateOf(root.tag),
		parts: [],
		offers: [],
		calls: [],
		outside: [],
	};

	const headings = new Set<Node>();
	for (const { tag, heading } of tags) {
		const { attributes } = tag;
		if (tag.tag === "outside") {
			const { id, name, store } = attributes;
			if (!SERVICE_ID.test(String(id))) {
				problem(tag, `ID "${id}" must be lower-case words joined by single "-" or "_"`);
				continue;
			}
			service.outside.push({
				id,
				name: String(name),
				line: lineOf(tag),
				state: stateOf(tag),
				...(store === true ? { store } : {}),
			});
		}
		if (!UNDER_HEADING.has(tag.tag ?? "")) continue;

		const id = heading?.attributes.id;
		if (!heading || typeof id !== "string" || !SECTION_ID.test(id)) {
			problem(
				tag,
				`A "${tag.tag}" must stand under a heading with an ID, as in "## Name {% #id %}"`
			);
			continue;
		}
		if (headings.has(heading)) {
			problem(
				tag,
				`The heading "${headingText(heading)}" already holds a part, an offer or a call`
			);
			continue;
		}
		headings.add(heading);

		const fact: ServiceFact = { id, name: headingText(heading), line: lineOf(tag) };
		if (tag.tag === "part") service.parts.push(fact);
		if (tag.tag === "offer") {
			service.offers.push({ ...fact, ...(attributes.part ? { part: attributes.part } : {}) });
		}
		if (tag.tag === "call" && typeof attributes.to === "string") {
			service.calls.push({
				...fact,
				...(attributes.from ? { from: attributes.from } : {}),
				to: attributes.to,
				state: stateOf(tag),
				flows: Array.isArray(attributes.flows) ? attributes.flows.map(String) : [],
			});
		}
	}

	const within = new Set([...service.parts, ...service.outside].map(({ id }) => id));
	const report = (fact: ServiceFact, message: string) =>
		problems.push({ rule: MARKDOC_INVALID, message, line: fact.line });
	for (const offer of service.offers) {
		if (offer.part && !service.parts.some((part) => part.id === offer.part)) {
			report(offer, `No part of ${service.id} has the ID "${offer.part}"`);
		}
	}
	for (const call of service.calls) {
		if (call.from && !within.has(call.from)) {
			report(call, `Nothing in this document has the ID "${call.from}", which the call is from`);
		}
		if (endsOutside(service, call)) {
			report(call, `The call from "${call.from}" must end at ${service.id} or one of its parts`);
		}
	}
	return { service, problems };
}

/** A call from outside that isn't to this service, so this is the wrong place to state it. */
function endsOutside(service: ServiceFacts, call: ServiceCall): boolean {
	if (!service.outside.some(({ id }) => id === call.from)) return false;
	return call.to !== service.id && !service.parts.some(({ id }) => id === call.to);
}

function stateOf(tag: Node): ServiceState {
	const { state } = tag.attributes;
	return state === "built" || state === "planned" ? state : "running";
}
