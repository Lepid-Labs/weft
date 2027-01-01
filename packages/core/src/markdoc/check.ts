import Markdoc from "@markdoc/markdoc";
import type { DocumentProblem } from "../types.js";
import { SECTION_ID } from "./format.js";
import { MARKDOC_CONFIG, parseMarkdoc } from "./parse.js";

/** Rule reported for a Markdoc document that doesn't follow the format. */
export const MARKDOC_INVALID = "markdoc-invalid";

/** Everything wrong in a Markdoc document on its own, with no other document at hand. */
export function checkMarkdoc(content: string): DocumentProblem[] {
	const ast = parseMarkdoc(Markdoc, content);
	const problems: DocumentProblem[] = Markdoc.validate(ast, MARKDOC_CONFIG).map((found) => ({
		rule: MARKDOC_INVALID,
		message: found.error.message,
		line: (found.lines[0] ?? 0) + 1,
	}));

	for (const node of ast.walk()) {
		if (node.type !== "heading" || node.attributes.id === undefined) continue;
		if (SECTION_ID.test(String(node.attributes.id))) continue;
		problems.push({
			rule: MARKDOC_INVALID,
			message: `Section ID "${node.attributes.id}" must start with a lower-case letter and hold only lower-case letters, digits, "-" and "_"`,
			line: (node.lines[0] ?? 0) + 1,
		});
	}
	return problems;
}
