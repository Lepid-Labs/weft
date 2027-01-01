import GithubSlugger from "github-slugger";
import type { Heading, Root } from "mdast";
import { toString as mdastToString } from "mdast-util-to-string";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { blankFrontmatter, isMarkdoc, splitHeadingId } from "../markdoc/format.js";
import type { Anchor } from "../types.js";

/**
 * Parse a Markdoc document with the Markdown parser.
 *
 * Headings and links are the same in both formats, so the one parser answers
 * for both and the Markdoc library stays out of every consumer that only wants
 * those. Raw HTML is switched off, because in Markdoc it is ordinary text.
 */
export function parseAsMarkdown(content: string, markdoc = isMarkdoc(content)): Root {
	const processor = unified().use(remarkParse);
	if (!markdoc) return processor.parse(content);
	return processor
		.data("micromarkExtensions", [{ disable: { null: ["htmlFlow", "htmlText"] } }])
		.parse(blankFrontmatter(content));
}

/** Take a heading's annotation off its text, and return the ID it gave. */
function takeHeadingId(node: Heading): string | undefined {
	const last = node.children.at(-1);
	if (last?.type !== "text") return undefined;
	const { text, id } = splitHeadingId(last.value);
	last.value = text;
	return id;
}

/**
 * Split content into lines, tolerating CRLF.
 *
 * A trailing `\r` would otherwise survive into every line: `.` does not match
 * `\r` and `$` (no `m` flag) only matches at end of input, so the line patterns
 * below silently fail on any file checked out with Windows line endings.
 */
function toLines(content: string): string[] {
	return content.split(/\r?\n/);
}

/**
 * Extract heading anchors from Markdown content.
 *
 * Slugs come from `github-slugger`, the implementation GitHub's own rendering
 * uses, rather than an approximation of it: links are authored against how the
 * document renders on GitHub (docs/decisions/0016-standard-markdown-links.md),
 * so GitHub's slugs are the correct ones. The slugger also owns the `-1`, `-2`
 * suffixes it appends to repeated slugs.
 *
 * A heading in a Markdoc document may carry an ID (`## Refunds {% #refunds %}`).
 * That is its slug then, and the one its words give becomes the `alias`, so a
 * link made before the heading had an ID still resolves.
 */
export function extractMarkdownAnchors(content: string): Anchor[] {
	const markdoc = isMarkdoc(content);
	const tree = parseAsMarkdown(content, markdoc);
	const slugger = new GithubSlugger();
	const anchors: Anchor[] = [];

	visit(tree, "heading", (node: Heading) => {
		const id = markdoc ? takeHeadingId(node) : undefined;

		// Slug the heading's *rendered* text, not its source line. GitHub slugs
		// what it rendered, so `## See [docs](x.md)` is `#see-docs` — slugging the
		// raw line would produce `#see-docsxmd` and the id in the page would never
		// match the anchor in the graph.
		//
		// Image alt text and raw HTML are excluded to match `hast-util-to-string`,
		// which is what the renderer's slug plugin sees.
		const text = mdastToString(node, { includeImageAlt: false, includeHtml: false });

		const words = `#${slugger.slug(text)}`;
		const slug = id ? `#${id}` : words;

		anchors.push({
			slug,
			...(words !== slug ? { alias: words } : {}),
			text,
			line: node.position?.start.line ?? 0,
			level: node.depth,
		});
	});

	return anchors;
}

/** Extract the first prose paragraph as a plain-text description. */
export function extractMarkdownDescription(content: string): string | undefined {
	const markdoc = isMarkdoc(content);
	for (const line of toLines(markdoc ? blankFrontmatter(content) : content)) {
		const trimmed = line.trim();
		// A line that is only tags is not prose.
		if (markdoc && trimmed.startsWith("{%")) continue;
		if (
			!trimmed ||
			trimmed.startsWith("#") ||
			trimmed.startsWith(">") ||
			trimmed.startsWith("-") ||
			trimmed.startsWith("|")
		)
			continue;
		const plain = trimmed.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_`]/g, "");
		if (plain.length > 20) return plain.slice(0, 200);
	}
	return undefined;
}

/** Extract the title (first H1) from Markdown content. */
export function extractMarkdownTitle(content: string): string | undefined {
	if (isMarkdoc(content)) {
		return extractMarkdownAnchors(content).find((anchor) => anchor.level === 1)?.text;
	}
	for (const line of toLines(content)) {
		const match = line.match(/^#\s+(.+)$/);
		if (match) return match[1].trim();
	}
	return undefined;
}
