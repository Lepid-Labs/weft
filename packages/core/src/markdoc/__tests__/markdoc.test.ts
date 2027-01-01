import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import Markdoc from "@markdoc/markdoc";
import { afterEach, describe, expect, it } from "vitest";
import {
	extractMarkdownAnchors,
	extractMarkdownDescription,
	extractMarkdownTitle,
} from "../../anchors/markdown.js";
import { loadConfig } from "../../config.js";
import { extractSection } from "../../includes.js";
import { WeftService } from "../../service.js";
import { readMarkdoc } from "../check.js";
import { isMarkdoc } from "../format.js";
import { type HastContent, markdocToHast } from "../hast.js";

const doc = (body: string) => `---\nformat: markdoc\n---\n${body}`;

describe("isMarkdoc", () => {
	it("needs the format in the front matter", () => {
		expect(isMarkdoc(doc("# A"))).toBe(true);
		expect(isMarkdoc('---\r\ntitle: x\r\nformat: "markdoc" # new\r\n---\r\n# A')).toBe(true);
		expect(isMarkdoc("# A\n\nformat: markdoc\n")).toBe(false);
		expect(isMarkdoc("---\nformat: html\n---\n# A")).toBe(false);
		expect(isMarkdoc("---\ntitle: x\n---\n\n---\nformat: markdoc\n---\n")).toBe(false);
	});
});

describe("anchors of a Markdoc document", () => {
	it("uses the heading's ID and keeps its words as the alias", () => {
		const anchors = extractMarkdownAnchors(
			doc("# Orders\n\n## Ask for a payment {% #ask-payment %}\n\n## Store {% #store %}\n")
		);
		expect(anchors).toEqual([
			{ slug: "#orders", text: "Orders", line: 4, level: 1 },
			{
				slug: "#ask-payment",
				alias: "#ask-for-a-payment",
				text: "Ask for a payment",
				line: 6,
				level: 2,
			},
			{ slug: "#store", text: "Store", line: 8, level: 2 },
		]);
	});

	it("leaves an annotation alone in a plain Markdown document", () => {
		expect(extractMarkdownAnchors("## Store {% #s %}")[0].text).toBe("Store {% #s %}");
	});

	it("does not read an ID out of code, or one that is not valid", () => {
		const anchors = extractMarkdownAnchors(doc("## Write `{% #x %}`\n\n## Two {% #Two %}\n"));
		expect(anchors.map((a) => a.slug)).toEqual(["#write--x-", "#two"]);
	});

	it("finds a heading after raw HTML, which is text here", () => {
		expect(extractMarkdownAnchors(doc("<div>\n## Inside\n</div>"))[0]?.slug).toBe("#inside");
	});

	it("gives a title and a description without their tags", () => {
		const text = doc(
			"# Orders {% #top %}\n\n{% if true %}\nKeeps every order there is.\n{% /if %}\n"
		);
		expect(extractMarkdownTitle(text)).toBe("Orders");
		expect(extractMarkdownDescription(text)).toBe("Keeps every order there is.");
	});
});

describe("extractSection of a Markdoc document", () => {
	const text = doc("# A\n\n## Old words {% #b %}\n\ntext\n\n## C\n");

	it("finds a section by its ID or its words, and stays Markdoc", () => {
		const section = extractSection(text, "#b");
		expect(section?.text).toContain("## Old words {% #b %}\n\ntext");
		expect(section?.text).not.toContain("## C");
		expect(isMarkdoc(section?.text ?? "")).toBe(true);
		expect(extractSection(text, "#old-words")).toEqual(section);
	});
});

describe("readMarkdoc", () => {
	it("accepts a correct document", () => {
		expect(
			readMarkdoc(
				doc("# A {% #a %}\n\n<b>x</b>\n\n```js\na {% nope %} {{ b }}\n```\n\n| a |\n|---|\n| 1 |\n")
			).problems
		).toEqual([]);
	});

	it("reports an unknown tag, an unclosed tag and a bad ID with their lines", () => {
		const { problems } = readMarkdoc(doc("# A {% #Bad %}\n\n{% nope /%}\n\n{% if true %}\nx\n"));
		expect(problems.map((p) => p.line).sort()).toEqual([4, 6, 8]);
		expect(problems.map((p) => p.message).join("\n")).toMatch(/nope[\s\S]*if[\s\S]*"Bad"/);
	});
});

describe("markdocToHast", () => {
	const text = (nodes: HastContent[]): string =>
		nodes.map((n) => (n.type === "text" ? n.value : text(n.children))).join("");

	it("carries section IDs beside the tree, not as attributes", () => {
		const [heading] = markdocToHast(Markdoc, doc("## Store {% #store %}")).children;
		expect(heading).toMatchObject({
			tagName: "h2",
			properties: {},
			data: { sectionId: "store" },
			children: [{ value: "Store" }],
		});
	});

	it("shows HTML as text, drops comments and keeps fences as written", () => {
		const { children } = markdocToHast(
			Markdoc,
			doc("<b>x</b>\n\n<!-- hidden -->\n\n```mermaid\na{%x%} --> {% $b %}\n```\n")
		);
		expect(text(children)).toContain("<b>x</b>");
		expect(text(children)).not.toContain("hidden");
		expect(children.at(-1)).toMatchObject({
			tagName: "pre",
			children: [
				{
					tagName: "code",
					properties: { className: ["language-mermaid"] },
					children: [{ value: "a{%x%} --> {% $b %}\n" }],
				},
			],
		});
	});
});

describe("checking a tree with Markdoc documents", () => {
	const dirs: string[] = [];
	afterEach(() => {
		for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
	});

	async function check(files: Record<string, string>) {
		const root = mkdtempSync(join(tmpdir(), "weft-markdoc-"));
		dirs.push(root);
		for (const [name, content] of Object.entries(files)) {
			mkdirSync(dirname(join(root, "docs", name)), { recursive: true });
			writeFileSync(join(root, "docs", name), content);
		}
		return new WeftService(await loadConfig(root)).validate();
	}

	it("suggests the ID for a link by the heading's words, without failing", async () => {
		const { diagnostics, counts } = await check({
			"a.md": "# A\n\n[pay](b.md#ask-for-a-payment) [id](b.md#pay)\n",
			"b.md": doc("# B\n\n## Ask for a payment {% #pay %}\n"),
		});
		expect(counts.error).toBe(0);
		expect(diagnostics).toMatchObject([{ rule: "edge-anchor-by-words" }]);
		expect(diagnostics[0].hint).toContain("#pay");
	});

	it("fails a link to words that changed, and names the ID", async () => {
		const { diagnostics } = await check({
			"a.md": "# A\n\n[pay](b.md#ask-for-payment)\n",
			"b.md": doc("# B\n\n## Ask for a payment {% #pay %}\n"),
		});
		expect(diagnostics).toMatchObject([{ rule: "edge-anchor-missing" }]);
		expect(diagnostics[0].hint).toContain("#pay");
	});

	it("fails an ID used twice, or equal to another heading's words, with both lines", async () => {
		const { diagnostics } = await check({
			"a.md": doc("# A\n\n## One {% #x %}\n\n## Two {% #x %}\n"),
			"b.md": doc("# B\n\n## Refunds\n\n## Money back {% #refunds %}\n"),
		});
		expect(diagnostics.map((d) => [d.rule, d.data?.lines])).toEqual([
			["section-id-duplicate", [6, 8]],
			["section-id-duplicate", [6, 8]],
		]);
	});

	it("reports an invalid tag with its line", async () => {
		const { diagnostics } = await check({ "a.md": doc("# A\n\n{% nope /%}\n") });
		expect(diagnostics).toMatchObject([{ rule: "markdoc-invalid", data: { line: 6 } }]);
	});
});
