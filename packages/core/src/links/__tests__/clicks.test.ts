import { afterEach, describe, expect, it } from "vitest";
import { makeShop, openShop, removeShops } from "../../services/__tests__/fixture.js";
import { splitClicks, unknownClicks } from "../clicks.js";

const DIAGRAM = `flowchart LR
  subgraph shop-api["Shop"]
    desk
  end
  desk shop-api__card-box@-->|"pays ghost"| card-box
  class lost built
  click shop-api__card-box href "pay.md" "Pay #quot;now#quot;"
  click card-box "https://github.com/acme/cards/blob/main/docs/a.md#x" _blank
  click desk call run()`;

describe("splitClicks", () => {
	it("takes links off the source and keeps its lines", () => {
		const { source, clicks } = splitClicks(DIAGRAM);
		expect(clicks).toEqual([
			{ element: "shop-api__card-box", href: "pay.md", title: 'Pay "now"', line: 6 },
			{
				element: "card-box",
				href: "https://github.com/acme/cards/blob/main/docs/a.md#x",
				line: 7,
			},
		]);
		expect(source.split("\n")).toHaveLength(9);
		expect(source).toContain("click desk call run()");
		expect(source).not.toContain("pay.md");
	});
});

describe("unknownClicks", () => {
	it("finds a click on something only a label or a class names", () => {
		expect(unknownClicks(DIAGRAM)).toEqual([]);
		const names = ["ghost", "lost", "nope", "shop-api"].map((id) => `  click ${id} href "a.md"`);
		const found = unknownClicks(`${DIAGRAM}\n${names.join("\n")}`);
		expect(found.map((click) => click.element)).toEqual(["ghost", "lost", "nope"]);
	});

	it("knows an ID written against its arrow", () => {
		expect(
			unknownClicks('flowchart LR\n  a-->b\n  c---d\n  click a href "x"\n  click c href "x"')
		).toEqual([]);
	});
});

describe("links on diagrams in the graph", () => {
	afterEach(removeShops);

	it("become edges that name the box or arrow, and are checked like any other", async () => {
		const files = {
			"orders/README.md":
				'---\ntitle: x\n---\n# Shop\n\n```mermaid\nflowchart LR\n  a a__b@--> b\n  click a href "architecture.md#store" "Store"\n  click a__b href "gone.md"\n  click c href "architecture.md"\n```\n',
		};
		const service = await openShop(makeShop(files));
		expect((await service.getManifest()).edges).toContainEqual({
			from: { node: "orders/README.md", element: "a" },
			to: { node: "orders/architecture.md", anchor: "#store" },
			type: "references",
			label: "Store",
		});
		const { diagnostics } = await service.validate();
		expect(diagnostics.map((d) => [d.rule, d.data?.line ?? d.data?.target])).toEqual([
			["edge-target-missing", "orders/gone.md"],
			["diagram-click-unknown", 11],
		]);
	});
});
