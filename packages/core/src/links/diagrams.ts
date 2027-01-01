import type { Code, Root } from "mdast";
import { visit } from "unist-util-visit";
import { parseAsMarkdown } from "../anchors/markdown.js";
import type { FlowMessage } from "../types.js";

/** One diagram of a document, and the line its source starts on. */
export interface DiagramSource {
	source: string;
	/** 1-based, in the text the diagram was found in. */
	line: number;
}

/** Every Mermaid fence of a document, given as text or already parsed. */
export function findDiagrams(content: string | Root): DiagramSource[] {
	const tree = typeof content === "string" ? parseAsMarkdown(content) : content;
	const diagrams: DiagramSource[] = [];
	visit(tree, "code", (node: Code) => {
		if (node.lang !== "mermaid") return;
		diagrams.push({ source: node.value, line: (node.position?.start.line ?? 0) + 1 });
	});
	return diagrams;
}

/**
 * A message that asks for something: a solid arrow. A dashed one (`-->>`) is an
 * answer, which no service states as a call.
 */
const MESSAGE = /^\s*(\w+(?:-\w+)*)\s*(?:<<)?-(?:>>|>|\)|x)\s*[+-]?\s*(\w+(?:-\w+)*)\s*:/;

/** The messages of a sequence diagram from one participant to another. */
export function flowMessages({ source, line }: DiagramSource): FlowMessage[] {
	if (!/^\s*sequenceDiagram\b/m.test(source)) return [];
	return source.split(/\r?\n/).flatMap((text, index) => {
		const match = MESSAGE.exec(text);
		if (!match || match[1] === match[2]) return [];
		return [{ from: match[1], to: match[2], line: line + index }];
	});
}
