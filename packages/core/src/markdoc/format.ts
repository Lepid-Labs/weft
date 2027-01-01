/**
 * What tells a Markdoc document from a Markdown one, and how its section IDs
 * are written. Browser-safe and free of the Markdoc library, so a page whose
 * documents are all plain Markdown never loads it.
 */

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const MARKDOC_FORMAT = /^format:[ \t]*(["']?)markdoc\1[ \t]*(?:#.*)?$/m;

/** The smallest front matter that makes a text a Markdoc document. */
const MARKDOC_HEADER = "---\nformat: markdoc\n---\n";

/** True when a document opts in to Markdoc: `format: markdoc` in its front matter. */
export function isMarkdoc(content: string): boolean {
	const match = FRONTMATTER.exec(content);
	return match !== null && MARKDOC_FORMAT.test(match[1].replace(/\r/g, ""));
}

/** Empty the front matter, keeping its lines so that line numbers still count from the file's top. */
export function blankFrontmatter(content: string): string {
	return content.replace(FRONTMATTER, (block) => block.replace(/[^\n]/g, ""));
}

/** Mark a slice of a Markdoc document as Markdoc, so that it renders as the whole does. */
export function asMarkdoc(slice: string): string {
	return isMarkdoc(slice) ? slice : `${MARKDOC_HEADER}${slice}`;
}

/**
 * The shape of a section ID: a letter, then letters, digits, `-` and `_`, all
 * lower case. No wider than what a heading's words can become, because an ID
 * on the page is also a property of its `window`.
 */
export const SECTION_ID = /^[a-z][a-z0-9_-]*$/;

const TRAILING_ANNOTATION = /\s*\{%((?:[^%]|%(?!\}))*)%\}\s*$/;
const ID_SHORTHAND = /(?:^|\s)#([^\s"'=]+)/;
const ID_ATTRIBUTE = /(?:^|\s)id="([^"]*)"/;

/** Split `Ask for a payment {% #ask-payment %}` into the heading's words and its ID. */
export function splitHeadingId(text: string): { text: string; id?: string } {
	const match = TRAILING_ANNOTATION.exec(text);
	if (!match) return { text };

	const id = (ID_SHORTHAND.exec(match[1]) ?? ID_ATTRIBUTE.exec(match[1]))?.[1];
	return {
		text: text.slice(0, match.index),
		...(id !== undefined && SECTION_ID.test(id) ? { id } : {}),
	};
}
