import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { loadConfig } from "../../config.js";
import { WeftService } from "../../service.js";

/** An invented shop: orders calls payments, and a shopper and a database sit outside. */
export const ORDERS = `---
id: orders
format: markdoc
---
# Orders

{% service state="built" %}
Keeps every order.
{% /service %}

{% outside #shopper name="Shopper" /%}
{% outside #database name="Database" store=true /%}

## Order store {% #store %}
{% part /%}

Saves each order.

## Place an order {% #place %}
{% call from="shopper" to="store" flows=["place-order"] /%}

## Save {% #save %}
{% call from="store" to="database" /%}

## Ask for a payment {% #ask-payment %}
{% call from="store" to="payments/charge" state="planned" flows=["place-order"] /%}

Sent once per order.
`;

export const PAYMENTS = `---
id: payments
format: markdoc
---
# Payments

{% service /%}

## Ledger {% #ledger %}
{% part /%}

## Charge {% #charge %}
{% offer part="ledger" /%}

Takes money once.

## Refund {% #refund %}
{% offer /%}
`;

export const FLOW = `---
id: place-order
title: Place an order
---
# Place an order

\`\`\`mermaid
sequenceDiagram
  participant shopper as Shopper
  shopper->>orders: order
  orders->>orders: save it
  orders->>+payments: charge
  payments-->>-orders: receipt
\`\`\`
`;

const SHOP = {
	"orders/architecture.md": ORDERS,
	"orders/flows/place-order.md": FLOW,
	"payments/architecture.md": PAYMENTS,
};

const dirs: string[] = [];

export function removeShops(): void {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function write(root: string, files: Record<string, string>): void {
	for (const [name, content] of Object.entries(files)) {
		mkdirSync(dirname(join(root, name)), { recursive: true });
		writeFileSync(join(root, name), content);
	}
}

/** Two projects, as two repositories would be. `files` replaces or adds to theirs. */
export function makeShop(files: Record<string, string> = {}): string {
	const root = mkdtempSync(join(tmpdir(), "weft-shop-"));
	dirs.push(root);
	write(root, {
		"weft.config.yaml":
			"projects:\n  - { name: orders, docsDir: orders }\n  - { name: payments, docsDir: payments }\n",
		...SHOP,
		...files,
	});
	return root;
}

export const openShop = async (root: string) => new WeftService(await loadConfig(root));

export function git(root: string, ...args: string[]): void {
	execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args]);
}
