import type { WeftEdge, WeftNode } from "../types.js";
import { serviceGraph } from "./graph.js";

/** Edge from a call to the service or offer it names. */
export const CALLS = "calls";
/** Edge from a call to a document that shows it in a flow. */
export const SHOWN_IN = "shown-in";

/**
 * The edges that services' calls make. A target that is missing makes none:
 * the service rules report it, with the line and everyone who calls it.
 */
export function serviceEdges(nodes: readonly WeftNode[]): WeftEdge[] {
	return serviceGraph(nodes).calls.flatMap(({ owner, call, to, flows }) => {
		const from = { node: owner.node.id, anchor: `#${call.id}` };
		const edges: WeftEdge[] = [];
		if (to.kind === "service" && to.service !== owner) {
			edges.push({
				from,
				to: { node: to.service.node.id, ...(to.offer ? { anchor: `#${to.offer.id}` } : {}) },
				type: CALLS,
				label: call.name,
			});
		}
		for (const { node } of flows) {
			if (node) edges.push({ from, to: { node: node.id }, type: SHOWN_IN, label: call.name });
		}
		return edges;
	});
}

/** Keep only the flow messages between two services the graph describes. */
export function keepServiceMessages(nodes: WeftNode[]): WeftNode[] {
	const ids = new Set(nodes.flatMap((node) => (node.service ? [node.service.id] : [])));
	return nodes.map((node) => {
		if (!node.flowMessages) return node;
		const { flowMessages, ...rest } = node;
		const kept = flowMessages.filter(({ from, to }) => ids.has(from) && ids.has(to));
		return kept.length ? { ...rest, flowMessages: kept } : rest;
	});
}
