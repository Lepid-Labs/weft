import type { Code } from "mdast";
import { visit } from "unist-util-visit";
import { parseAsMarkdown } from "../anchors/markdown.js";
import type { SavedDiagram } from "../types.js";
import { type HrefFor, serviceDiagram, serviceMap } from "./diagram.js";
import type { ServiceGraph } from "./graph.js";

/**
 * A comment that says the Mermaid fence after it is weft's to write:
 * `<!-- weft:service-diagram orders -->` or `<!-- weft:service-map -->`.
 * A comment, so that GitHub shows the diagram and nothing else.
 */
const MARKER = /^<!--\s*weft:(?:service-diagram\s+([\w-]+)|service-map)\s*-->\s*$/;

/** The diagrams weft keeps in a document. `source` is absent where none was written yet. */
export function findSavedDiagrams(content: string): SavedDiagram[] {
	const lines = content.split(/\r?\n/);
	/** Diagrams by the line that opens their fence. */
	const fences = new Map<number, string>();
	/** Lines inside code, where a marker is only an example of one. */
	const code = new Set<number>();
	visit(parseAsMarkdown(content), "code", (node: Code) => {
		const { start, end } = node.position ?? { start: { line: 0 }, end: { line: 0 } };
		for (let line = start.line; line <= end.line; line++) code.add(line);
		if (node.lang === "mermaid") fences.set(start.line, node.value);
	});

	return lines.flatMap((text, index) => {
		const match = MARKER.exec(text);
		if (!match || code.has(index + 1)) return [];
		let next = index + 1;
		while (next < lines.length && lines[next].trim() === "") next++;
		const source = fences.get(next + 1);
		return [
			{
				...(match[1] ? { service: match[1] } : {}),
				line: index + 1,
				...(source !== undefined ? { source } : {}),
			},
		];
	});
}

const generate = (graph: ServiceGraph, saved: SavedDiagram, hrefFor: HrefFor) =>
	saved.service ? serviceDiagram(graph, saved.service, hrefFor) : serviceMap(graph, hrefFor);

/**
 * A diagram without its links. Those depend on which repository's address is
 * known to whoever wrote it, so two correct copies can differ in them.
 */
const withoutLinks = (source: string) =>
	source
		.split(/\r?\n/)
		.filter((line) => !/^\s*click\s/.test(line))
		.join("\n")
		.trim();

/** Why a saved diagram is not what weft would write now, or undefined when it is. */
export function savedDiagramProblem(graph: ServiceGraph, saved: SavedDiagram): string | undefined {
	const current = generate(graph, saved, () => undefined);
	if (current === undefined) {
		return saved.service
			? `no document describes the service "${saved.service}"`
			: "no document describes a service";
	}
	if (saved.source === undefined) return "the diagram was not written yet";
	return withoutLinks(saved.source) === withoutLinks(current)
		? undefined
		: "the saved diagram is out of date";
}

/** Write every diagram weft keeps in a document. Returns the new text; the rest of it is untouched. */
export function writeSavedDiagrams(content: string, graph: ServiceGraph, hrefFor: HrefFor): string {
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content.split(/\r?\n/);
	// From the last, so that the line numbers of the ones before still hold.
	for (const saved of findSavedDiagrams(content).reverse()) {
		const source = generate(graph, saved, hrefFor);
		if (source === undefined) continue;
		const fence = ["", "```mermaid", ...source.split("\n"), "```"];
		let replaced = 0;
		if (saved.source !== undefined) {
			let open = saved.line;
			while (lines[open].trim() === "") open++;
			replaced = open - saved.line + saved.source.split("\n").length + 2;
		}
		lines.splice(saved.line, replaced, ...fence);
	}
	return lines.join(eol);
}
