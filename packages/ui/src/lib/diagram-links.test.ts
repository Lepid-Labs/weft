import { describe, expect, it } from "vitest";
import { isSafeHref, linksByElement } from "./diagram-links.js";

describe("isSafeHref", () => {
	it.each(["a.md", "../b/c.md#x", "#here", "https://github.com/a/b/blob/main/c.md"])(
		"allows %s",
		(href) => expect(isSafeHref(href)).toBe(true)
	);

	it.each(["javascript:alert(1)", " JaVa\tscript:alert(1)", "data:text/html,x", "vbscript:x"])(
		"refuses %j",
		(href) => expect(isSafeHref(href)).toBe(false)
	);
});

describe("linksByElement", () => {
	it("groups an arrow's links in order and leaves unsafe ones out", () => {
		const click = (element: string, href: string) => ({ element, href, line: 0 });
		const links = linksByElement([
			click("a__b", "one.md"),
			click("b", "javascript:x"),
			click("a__b", "two.md"),
		]);
		expect([...links.keys()]).toEqual(["a__b"]);
		expect(links.get("a__b")?.map((l) => l.href)).toEqual(["one.md", "two.md"]);
	});
});
