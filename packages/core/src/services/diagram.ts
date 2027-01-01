import type { ServiceState, WeftNode } from "../types.js";
import {
	type Endpoint,
	type ResolvedCall,
	type ServiceGraph,
	boxId,
	callTargets,
} from "./graph.js";

/** Where a link to a document, or a section of one, points. Undefined leaves the box or arrow unlinked. */
export type HrefFor = (node: WeftNode, anchor?: string) => string | undefined;

interface Click {
	element: string;
	href: string;
	title: string;
}

interface Box {
	name: string;
	state: ServiceState;
	store?: boolean;
	target?: { node: WeftNode; title: string };
}

interface Arrow {
	id: string;
	from: string;
	to: string;
	label: string;
	state: ServiceState;
	calls: ResolvedCall[];
}

/** More labels than this on one arrow are counted instead of listed. */
const MAX_LABELS = 3;

const STATE_STYLE: Record<Exclude<ServiceState, "running">, string> = {
	built: "stroke-dasharray:8 4",
	planned: "stroke-dasharray:2 4",
};

/**
 * A quoted Mermaid label. Its entity form is the only escape Mermaid has, and
 * `#` starts one, so that goes first.
 */
function quote(text: string): string {
	const escaped = text
		.replace(/#/g, "#35;")
		.replace(/"/g, "#quot;")
		.replace(/</g, "#lt;")
		.replace(/>/g, "#gt;")
		.replace(/`/g, "#96;");
	return `"${escaped}"`;
}

/** Parts sit in their service's box; the prefix keeps their IDs apart from other services'. */
const partId = (id: string) => `part_${id.replace(/-{2,}/g, "-")}`;

const callId = ({ owner, call }: ResolvedCall) =>
	`${owner.id}_call_${call.id.replace(/-{2,}/g, "-")}`;

/** A URL as a `click` line can hold it. */
const safeHref = (href: string) => href.replace(/"/g, "%22").replace(/\s/g, "%20");

/** The box an end of a call is, seen from outside its service. */
function boxOf(end: Endpoint): Box {
	switch (end.kind) {
		case "service":
		case "part": {
			const { name, state, node } = end.service;
			return { name, state, target: { node, title: name } };
		}
		case "outside": {
			const { name, state, store } = end.outside;
			return { name, state, ...(store ? { store } : {}) };
		}
		case "unknown": {
			const { service, serviceId } = end;
			return service
				? {
						name: service.name,
						state: service.state,
						target: { node: service.node, title: service.name },
					}
				: { name: serviceId, state: "running" };
		}
	}
}

const draw = (id: string, { name, store }: Box) =>
	store ? `${id}[(${quote(name)})]` : `${id}[${quote(name)}]`;

/** The lines both kinds of diagram end with: arrows, states and links. */
function finish(
	lines: string[],
	boxes: Map<string, Box>,
	arrows: Arrow[],
	hrefFor: HrefFor,
	own: { states: [string, ServiceState][]; clicks: Click[] } = { states: [], clicks: [] }
): string {
	const links = [...own.clicks];
	for (const [element, { target }] of boxes) {
		const href = target && hrefFor(target.node);
		if (target && href) links.push({ element, href, title: target.title });
	}

	const states = [...own.states];
	for (const [id, { state }] of boxes) states.push([id, state]);
	for (const { id, from, to, label, state, calls } of arrows) {
		lines.push(`  ${from} ${id}@-->|${quote(label)}| ${to}`);
		states.push([id, state]);
		const seen = new Set<string>();
		for (const { node, anchor, title } of calls.flatMap(callTargets)) {
			const href = hrefFor(node, anchor);
			if (!href || seen.has(href)) continue;
			seen.add(href);
			links.push({ element: id, href, title });
		}
	}

	for (const state of ["built", "planned"] as const) {
		const ids = states.filter(([, s]) => s === state).map(([id]) => id);
		if (!ids.length) continue;
		lines.push(`  classDef ${state} ${STATE_STYLE[state]}`);
		for (const id of ids) lines.push(`  class ${id} ${state}`);
	}
	for (const { element, href, title } of links) {
		lines.push(`  click ${element} href "${safeHref(href)}" ${quote(title)}`);
	}
	return lines.join("\n");
}

function header(nodeSpacing: number, rankSpacing: number): string[] {
	return [
		`%%{init: {"flowchart": {"nodeSpacing": ${nodeSpacing}, "rankSpacing": ${rankSpacing}}}}%%`,
		"flowchart LR",
	];
}

/**
 * One service: its parts in a box, everything it calls or that calls it around
 * it, and an arrow for each call.
 */
export function serviceDiagram(
	graph: ServiceGraph,
	serviceId: string,
	hrefFor: HrefFor
): string | undefined {
	const service = graph.services.get(serviceId);
	if (!service) return undefined;

	const calls = graph.calls.filter(
		({ owner, from, to }) =>
			owner === service || boxId(from) === serviceId || boxId(to) === serviceId
	);
	const around = new Map<string, Box>();
	const end = (at: Endpoint, incoming: boolean): string => {
		if (boxId(at) !== serviceId || at.kind === "outside") {
			around.set(boxId(at), boxOf(at));
			return boxId(at);
		}
		if (at.kind === "part") return partId(at.part.id);
		const answering = at.kind === "service" && incoming ? at.offer?.part : undefined;
		return answering ? partId(answering) : serviceId;
	};
	const arrows = calls.map(
		(call): Arrow => ({
			id: callId(call),
			from: end(call.from, false),
			to: end(call.to, true),
			label: call.call.name,
			state: call.call.state,
			calls: [call],
		})
	);

	const lines = header(50, 70);
	const own: Click[] = [];
	if (service.parts.length) {
		lines.push(`  subgraph ${serviceId}[${quote(service.name)}]`);
		for (const part of service.parts) {
			lines.push(`    ${partId(part.id)}[${quote(part.name)}]`);
			const href = hrefFor(service.node, `#${part.id}`);
			if (href) own.push({ element: partId(part.id), href, title: part.name });
		}
		lines.push("  end");
	} else {
		lines.push(`  ${draw(serviceId, { name: service.name, state: service.state })}`);
	}
	for (const [id, box] of around) lines.push(`  ${draw(id, box)}`);
	return finish(lines, around, arrows, hrefFor, {
		states: [[serviceId, service.state]],
		clicks: own,
	});
}

/** The furthest along of several calls drawn as one arrow. */
function combined(calls: ResolvedCall[]): ServiceState {
	const states = calls.map(({ call }) => call.state);
	return states.find((s) => s === "running") ?? states.find((s) => s === "built") ?? "planned";
}

const isStore = (end: Endpoint) => end.kind === "outside" && end.outside.store === true;

/** Every service and what is outside them, except stores, with one arrow for each pair that talks. */
export function serviceMap(graph: ServiceGraph, hrefFor: HrefFor): string | undefined {
	if (!graph.services.size) return undefined;

	const boxes = new Map<string, Box>();
	for (const [id, service] of graph.services) boxes.set(id, boxOf({ kind: "service", service }));

	const pairs = new Map<string, ResolvedCall[]>();
	for (const call of graph.calls) {
		const [from, to] = [boxId(call.from), boxId(call.to)];
		// What a service keeps its data in says nothing about how services work
		// together, and a database they share would pull an arrow from each of them.
		if (from === to || isStore(call.from) || isStore(call.to)) continue;
		for (const at of [call.from, call.to]) {
			// A described service wins over another's word that it is outside.
			if (!boxes.has(boxId(at))) boxes.set(boxId(at), boxOf(at));
		}
		pairs.set(`${from} ${to}`, [...(pairs.get(`${from} ${to}`) ?? []), call]);
	}

	const arrows = [...pairs].map(([pair, calls]): Arrow => {
		const [from, to] = pair.split(" ");
		const names = [...new Set(calls.map(({ call }) => call.name))];
		return {
			id: `${from}__${to}`,
			from,
			to,
			label: names.length > MAX_LABELS ? `${names.length} calls` : names.join(", "),
			state: combined(calls),
			calls,
		};
	});

	const lines = header(40, 110);
	for (const [id, box] of boxes) lines.push(`  ${draw(id, box)}`);
	return finish(lines, boxes, arrows, hrefFor);
}
