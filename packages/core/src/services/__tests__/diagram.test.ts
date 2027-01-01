import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../config.js";
import { relativeHref } from "../../includes.js";
import { serviceDiagram, serviceMap } from "../diagram.js";
import { serviceGraph } from "../graph.js";
import { findSavedDiagrams, writeSavedDiagrams } from "../saved.js";
import { writeDiagrams } from "../write.js";
import { ORDERS, PAYMENTS, git, makeShop, openShop, removeShops, write } from "./fixture.js";

afterEach(removeShops);

const graphOf = async (files: Record<string, string> = {}) =>
	serviceGraph((await (await openShop(makeShop(files))).getManifest()).nodes);

const href = (node: { id: string }, anchor = "") => `${node.id}${anchor}`;

describe("serviceDiagram", () => {
	it("draws the parts, what is around them, and links to each", async () => {
		expect(serviceDiagram(await graphOf(), "orders", href)).toMatchInlineSnapshot(`
			"%%{init: {"flowchart": {"nodeSpacing": 50, "rankSpacing": 70}}}%%
			flowchart LR
			  subgraph orders["Orders"]
			    part_store["Order store"]
			  end
			  shopper["Shopper"]
			  database[("Database")]
			  payments["Payments"]
			  shopper orders_call_place@-->|"Place an order"| part_store
			  part_store orders_call_save@-->|"Save"| database
			  part_store orders_call_ask-payment@-->|"Ask for a payment"| payments
			  classDef built stroke-dasharray:8 4
			  class orders built
			  classDef planned stroke-dasharray:2 4
			  class orders_call_ask-payment planned
			  click part_store href "orders/architecture.md#store" "Order store"
			  click payments href "payments/architecture.md" "Payments"
			  click orders_call_place href "orders/flows/place-order.md" "Place an order"
			  click orders_call_save href "orders/architecture.md#save" "Save"
			  click orders_call_ask-payment href "orders/flows/place-order.md" "Place an order""
		`);
	});

	it("ends an incoming call at the part that answers the offer", async () => {
		const source = serviceDiagram(await graphOf(), "payments", href);
		expect(source).toContain(
			'  orders orders_call_ask-payment@-->|"Ask for a payment"| part_ledger'
		);
		expect(source).toContain('click orders href "orders/architecture.md" "Orders"');
	});

	it("keeps a label's own characters from being read as Mermaid", async () => {
		const files = { "payments/architecture.md": PAYMENTS.replace("# Payments", '# "Pay" <#1>') };
		expect(serviceDiagram(await graphOf(files), "orders", href)).toContain(
			'payments["#quot;Pay#quot; #lt;#35;1#gt;"]'
		);
	});

	it("draws a service nobody describes as a plain box", async () => {
		const files = { "payments/architecture.md": "# Payments\n" };
		const source = serviceDiagram(await graphOf(files), "orders", href);
		expect(source).toContain('payments["payments"]');
		expect(source).not.toContain("click payments");
	});
});

describe("serviceMap", () => {
	it("draws every service with one arrow for each pair", async () => {
		const files = {
			"orders/architecture.md": `${ORDERS}\n## Give it back {% #give-back %}\n{% call to="payments/refund" state="built" /%}\n`,
		};
		expect(serviceMap(await graphOf(files), href)).toMatchInlineSnapshot(`
			"%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 110}}}%%
			flowchart LR
			  orders["Orders"]
			  payments["Payments"]
			  shopper["Shopper"]
			  shopper shopper__orders@-->|"Place an order"| orders
			  orders orders__payments@-->|"Ask for a payment, Give it back"| payments
			  classDef built stroke-dasharray:8 4
			  class orders built
			  class orders__payments built
			  click orders href "orders/architecture.md" "Orders"
			  click payments href "payments/architecture.md" "Payments"
			  click shopper__orders href "orders/flows/place-order.md" "Place an order"
			  click orders__payments href "orders/flows/place-order.md" "Place an order"
			  click orders__payments href "orders/architecture.md#give-back" "Give it back""
		`);
	});

	it("is nothing without a service", () => {
		expect(serviceMap(serviceGraph([]), href)).toBeUndefined();
	});
});

describe("saved diagrams", () => {
	const PAGE =
		"# Shop\n\n<!-- weft:service-map -->\n\nText after.\n\n<!-- weft:service-diagram orders -->\n";

	it("writes them after their markers, and again without a change", async () => {
		const graph = await graphOf();
		const once = writeSavedDiagrams(PAGE, graph, href);
		expect(once.match(/```mermaid/g)).toHaveLength(2);
		expect(once).toContain("```\n\nText after.");
		expect(writeSavedDiagrams(once, graph, href)).toBe(once);
	});

	it("leaves a marker shown as an example alone", () => {
		expect(findSavedDiagrams("```html\n<!-- weft:service-map -->\n```\n")).toEqual([]);
	});

	it("are reported when missing, unknown or out of date, but not for their links", async () => {
		const graph = await graphOf();
		const root = makeShop();
		const rules = async (text: string) => {
			write(root, { "orders/README.md": text });
			const { diagnostics } = await (await openShop(root)).validate();
			return diagnostics.map((d) => `${d.rule}: ${d.message}`);
		};
		expect(await rules(PAGE)).toEqual([
			"diagram-stale: Line 3: the diagram was not written yet",
			"diagram-stale: Line 7: the diagram was not written yet",
		]);
		const written = writeSavedDiagrams(PAGE, graph, () => undefined);
		expect(await rules(written)).toEqual([]);
		expect(
			await rules(writeSavedDiagrams(PAGE, graph, (node) => `https://x.example/${node.id}`))
		).toEqual([]);
		expect(await rules(written.replace("Order store", "Shop"))).toEqual([
			expect.stringContaining("the saved diagram is out of date"),
		]);
		expect(await rules("<!-- weft:service-diagram nope -->\n")).toEqual([
			'diagram-stale: Line 1: no document describes the service "nope"',
		]);
	});
});

describe("relativeHref", () => {
	it.each([
		["a.md", "b.md", "b.md"],
		["x/a.md", "x/y/b.md", "y/b.md"],
		["x/y/a.md", "z/b c.md", "../../z/b%20c.md"],
		["x/a.md", "b.md", "../b.md"],
	])("goes from %s to %s", (from, to, expected) => {
		expect(relativeHref(from, to)).toBe(expected);
		expect(relativeHref(from, to, "#s")).toBe(`${expected}#s`);
	});
});

describe("writeDiagrams", () => {
	it("writes the files with a marker, linked to GitHub, and leaves them valid", async () => {
		const root = makeShop({ "orders/README.md": "# Shop\n\n<!-- weft:service-map -->\n" });
		git(root, "init", "-q");
		git(root, "remote", "add", "origin", "git@github.com:acme/shop.git");
		const config = await loadConfig(root);

		expect(await writeDiagrams(config)).toEqual([join(root, "orders/README.md")]);
		expect(readFileSync(join(root, "orders/README.md"), "utf-8")).toContain(
			'click payments href "https://github.com/acme/shop/blob/HEAD/payments/architecture.md" "Payments"'
		);
		expect(await writeDiagrams(config)).toEqual([]);
		expect((await (await openShop(root)).validate()).diagnostics).toEqual([]);
	});
});
