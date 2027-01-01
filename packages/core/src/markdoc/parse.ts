import type Markdoc from "@markdoc/markdoc";
import type { Config, Node } from "@markdoc/markdoc";

/**
 * The Markdoc library, handed in rather than imported, so that this module can
 * be part of a browser bundle while the library is loaded only when needed.
 */
export type MarkdocLibrary = typeof Markdoc;

/**
 * Parse a Markdoc document. HTML comments are left out, as in Markdown.
 *
 * A fence keeps nothing of what Markdoc found inside it, so that code is shown
 * as written: a diagram or a template may hold `{%` of its own.
 */
export function parseMarkdoc(library: MarkdocLibrary, content: string): Node {
	const tokens = new library.Tokenizer({ allowComments: true }).tokenize(content);
	for (const token of tokens) {
		if (token.type !== "fence") continue;
		token.children = null;
		token.errors = [];
	}
	return library.parse(tokens);
}

/** How far along something is: running, built but not in use yet, or only planned. */
export const SERVICE_STATES = ["running", "built", "planned"];

const state = { type: String, matches: SERVICE_STATES };

/**
 * The tags a document may use, beyond Markdoc's own. Each states a fact about
 * the one service the document describes; `facts.ts` reads them.
 */
export const MARKDOC_CONFIG: Config = {
	tags: {
		service: { attributes: { state } },
		part: { selfClosing: true },
		offer: { selfClosing: true, attributes: { part: { type: String } } },
		call: {
			selfClosing: true,
			attributes: {
				from: { type: String },
				to: { type: String, required: true },
				state,
				flows: { type: Array },
			},
		},
		outside: {
			selfClosing: true,
			attributes: {
				id: { type: String, required: true },
				name: { type: String, required: true },
				store: { type: Boolean },
				state,
			},
		},
		"service-map": { selfClosing: true },
	},
};
