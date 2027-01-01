import { afterEach, describe, expect, it } from "vitest";
import { flowMessages } from "../../links/diagrams.js";
import { FLOW, ORDERS, PAYMENTS, git, makeShop, openShop, removeShops, write } from "./fixture.js";

afterEach(removeShops);

async function check(files: Record<string, string> = {}) {
	const { diagnostics } = await (await openShop(makeShop(files))).validate();
	return diagnostics;
}

const lineOf = (text: string, needle: string) =>
	text.slice(0, text.indexOf(needle)).split("\n").length;

describe("service facts", () => {
	it("reads the service, its parts, offers, calls and what is outside it", async () => {
		const { nodes } = await (await openShop(makeShop())).getManifest();
		const service = nodes.find((n) => n.id === "orders/architecture.md")?.service;
		expect(service).toMatchObject({
			id: "orders",
			name: "Orders",
			state: "built",
			parts: [{ id: "store", name: "Order store" }],
			outside: [
				{ id: "shopper", name: "Shopper" },
				{ id: "database", name: "Database", store: true },
			],
		});
		expect(service?.calls[2]).toEqual({
			id: "ask-payment",
			name: "Ask for a payment",
			line: lineOf(ORDERS, '{% call from="store" to="payments'),
			from: "store",
			to: "payments/charge",
			state: "planned",
			flows: ["place-order"],
		});
	});

	it("makes edges to the offer and to the flow", async () => {
		const { edges } = await (await openShop(makeShop())).getManifest();
		expect(edges).toContainEqual({
			from: { node: "orders/architecture.md", anchor: "#ask-payment" },
			to: { node: "payments/architecture.md", anchor: "#charge" },
			type: "calls",
			label: "Ask for a payment",
		});
		expect(edges).toContainEqual({
			from: { node: "orders/architecture.md", anchor: "#ask-payment" },
			to: { node: "orders/flows/place-order.md" },
			type: "shown-in",
			label: "Ask for a payment",
		});
	});

	it("finds nothing wrong in a consistent pair", async () => {
		expect(await check()).toEqual([]);
	});

	it.each([
		["a heading without an ID", "{% #store %}", "", "must stand under a heading with an ID"],
		["an invalid state", '"planned"', '"someday"', "someday"],
		[
			"a source that is not there",
			'from="store" to="payments',
			'from="shop" to="payments',
			'"shop"',
		],
		["a missing service ID", "id: orders\n", "", 'needs an "id"'],
		["no service tag", /\{% service[\s\S]*?\/service %\}/, "", 'needs a "service" tag'],
	])("reports %s", async (_, from, to, message) => {
		const text = ORDERS.replace(from, to);
		const found = (await check({ "orders/architecture.md": text })).filter(
			(d) => d.rule === "markdoc-invalid"
		);
		expect(found.map((d) => d.message).join("\n")).toContain(message);
	});

	it("reports two facts under one heading", async () => {
		const text = PAYMENTS.replace('{% offer part="ledger" /%}', "{% offer /%}\n{% part /%}");
		expect(await check({ "payments/architecture.md": text })).toMatchObject([
			{ rule: "markdoc-invalid", message: expect.stringContaining('"Charge" already holds') },
		]);
	});
});

describe("checks across services", () => {
	it("names the callers of an offer that was removed", async () => {
		const text = PAYMENTS.replace("{% #charge %}", "{% #take-money %}");
		expect(await check({ "payments/architecture.md": text })).toMatchObject([
			{
				rule: "call-offer-missing",
				target: { node: "payments/architecture.md" },
				message: 'payments offers no "charge", which is called by orders ("Ask for a payment")',
			},
		]);
	});

	it("does not mind a renamed heading", async () => {
		const text = PAYMENTS.replace("## Charge", "## Take the money");
		expect(await check({ "payments/architecture.md": text })).toEqual([]);
	});

	it("reports an unknown service and a missing flow with their lines", async () => {
		const text = ORDERS.replace("payments/charge", "payment/charge").replace(
			'flows=["place-order"] /%}\n\n## Save',
			'flows=["nope"] /%}\n\n## Save'
		);
		const found = await check({ "orders/architecture.md": text });
		expect(found.map((d) => d.rule)).toEqual([
			"call-service-unknown",
			"call-flow-missing",
			"flow-call-unstated",
		]);
		expect(found[1].message).toContain(`Line ${lineOf(text, '{% call from="shopper')}`);
	});

	it("reports a message no document states, at its line in the file", async () => {
		const text = FLOW.replace("receipt", "receipt\n  payments->>orders: paid");
		expect(await check({ "orders/flows/place-order.md": text })).toMatchObject([
			{
				rule: "flow-call-unstated",
				data: { from: "payments", to: "orders", line: lineOf(text, "payments->>orders: paid") },
			},
		]);
	});

	it("reports a second document for one service", async () => {
		expect(
			await check({ "payments/copy.md": PAYMENTS.replace("Takes", "Collects") })
		).toMatchObject([{ rule: "service-duplicate" }]);
	});
});

describe("comparing with a ref", () => {
	async function since(edit: Record<string, string>) {
		const root = makeShop();
		git(root, "init", "-q");
		git(root, "add", "-A");
		git(root, "commit", "-qm", "first");
		git(root, "tag", "start");
		write(root, edit);
		return (await (await openShop(root)).validate(undefined, { since: "start" })).diagnostics;
	}

	it("names the callers of an offer whose text changed", async () => {
		const text = PAYMENTS.replace("once", "twice");
		expect(await since({ "payments/architecture.md": text })).toMatchObject([
			{
				rule: "offer-changed",
				severity: "warn",
				message: expect.stringContaining('orders ("Ask for a payment")'),
			},
		]);
	});

	it("stays quiet about a renamed heading and an offer nobody calls", async () => {
		const text = `${PAYMENTS.replace("## Charge", "## Take money")}\nGives it back.\n`;
		expect(await since({ "payments/architecture.md": text })).toEqual([]);
	});

	it("fails on a ref no repository has", async () => {
		const root = makeShop();
		git(root, "init", "-q");
		await expect((await openShop(root)).validate(undefined, { since: "nope" })).rejects.toThrow(
			'"nope"'
		);
	});
});

describe("flowMessages", () => {
	it("reads solid arrows between two participants, whatever their names hold", () => {
		const source = [
			"sequenceDiagram",
			"  order-api->>card-box: a",
			"  card-box-->>order-api: no",
			"  order-api-)card-box: b",
			"  order-api->>order-api: no",
			"  Note over order-api: a->>b: no",
		].join("\n");
		expect(flowMessages({ source, line: 10 })).toEqual([
			{ from: "order-api", to: "card-box", line: 11 },
			{ from: "order-api", to: "card-box", line: 13 },
		]);
		expect(flowMessages({ source: "flowchart LR\n a->>b: x", line: 1 })).toEqual([]);
	});
});
