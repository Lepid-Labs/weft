import { extractSection } from "../../includes.js";
import {
	type ResolvedCall,
	type Service,
	type ServiceGraph,
	boxId,
	serviceGraph,
} from "../../services/graph.js";
import { savedDiagramProblem } from "../../services/saved.js";
import type { WeftNode } from "../../types.js";
import type { Finding, Rule, Validator } from "../types.js";

export const SERVICE_DUPLICATE: Rule = {
	id: "service-duplicate",
	description: "Two documents describe a service with the same ID",
	defaultSeverity: "error",
};

export const CALL_SERVICE_UNKNOWN: Rule = {
	id: "call-service-unknown",
	description: "A call names a service that no document in the graph describes",
	defaultSeverity: "error",
};

export const CALL_OFFER_MISSING: Rule = {
	id: "call-offer-missing",
	description: "A call names something its target service does not offer",
	defaultSeverity: "error",
};

export const CALL_FLOW_MISSING: Rule = {
	id: "call-flow-missing",
	description: "A call names a flow that no document's front matter has as its ID",
	defaultSeverity: "error",
};

export const FLOW_CALL_UNSTATED: Rule = {
	id: "flow-call-unstated",
	description:
		"A sequence diagram shows a call between two services that neither's document states",
	defaultSeverity: "error",
};

export const OFFER_CHANGED: Rule = {
	id: "offer-changed",
	description: "The documentation of something other services call was edited since the given ref",
	defaultSeverity: "warn",
};

export const DIAGRAM_STALE: Rule = {
	id: "diagram-stale",
	description: "A generated diagram saved in a document is not what weft would draw now",
	defaultSeverity: "warn",
};

/** `orders (Ask for a payment)`, for naming who would notice. */
function callerName({ owner, call }: ResolvedCall): string {
	return `${owner.id} ("${call.name}")`;
}

function duplicates(nodes: readonly WeftNode[], graph: ServiceGraph): Finding[] {
	return nodes.flatMap((node) => {
		const first = node.service && graph.services.get(node.service.id);
		if (!node.service || !first || first.node.id === node.id) return [];
		return [
			{
				rule: SERVICE_DUPLICATE.id,
				message: `${first.node.id} already describes the service "${first.id}"`,
				target: { kind: "node" as const, node: node.id },
			},
		];
	});
}

/** One finding per missing target, naming everything that calls it. */
function missingTargets(graph: ServiceGraph): Finding[] {
	const callers = new Map<
		string,
		{ calls: ResolvedCall[]; service?: Service; serviceId: string; offerId?: string }
	>();
	for (const resolved of graph.calls) {
		if (resolved.to.kind !== "unknown") continue;
		const { serviceId, service, offerId } = resolved.to;
		const entry = callers.get(resolved.call.to) ?? { calls: [], serviceId, service, offerId };
		entry.calls.push(resolved);
		callers.set(resolved.call.to, entry);
	}

	return [...callers].map(([to, { calls, service, serviceId, offerId }]) => {
		const [{ owner, call }] = calls;
		const by = calls.map(callerName).join(", ");
		return {
			rule: service ? CALL_OFFER_MISSING.id : CALL_SERVICE_UNKNOWN.id,
			message: service
				? `${serviceId} offers no "${offerId}", which is called by ${by}`
				: `No document describes the service "${serviceId}", which is called by ${by}`,
			// At the service that lost it when there is one, since that is where the
			// change was made; otherwise at the first call.
			target: {
				kind: "node" as const,
				node: service?.node.id ?? owner.node.id,
				...(service ? {} : { anchor: `#${call.id}` }),
			},
			hint: service
				? `Offer it again under a heading with the ID "${offerId}", or change the callers.`
				: 'Fix the ID, add the repository that describes it, or declare it with an "outside" tag.',
			data: {
				to,
				callers: calls.map((c) => ({ node: c.owner.node.id, call: c.call.id, line: c.call.line })),
			},
		};
	});
}

function missingFlows(graph: ServiceGraph): Finding[] {
	return graph.calls.flatMap(({ owner, call, flows }) =>
		flows
			.filter(({ node }) => !node)
			.map(({ ref }) => ({
				rule: CALL_FLOW_MISSING.id,
				message: `Line ${call.line}: no document has the ID "${ref}" in its front matter`,
				target: { kind: "node" as const, node: owner.node.id, anchor: `#${call.id}` },
				data: { flow: ref, line: call.line },
			}))
	);
}

/** Messages in flows between two described services, held against the calls they state. */
function unstatedCalls(nodes: readonly WeftNode[], graph: ServiceGraph): Finding[] {
	const stated = new Set(graph.calls.map(({ from, to }) => `${boxId(from)} ${boxId(to)}`));
	return nodes.flatMap((node) => {
		const reported = new Set<string>();
		return (node.flowMessages ?? []).flatMap(({ from, to, line }) => {
			const pair = `${from} ${to}`;
			if (stated.has(pair) || reported.has(pair)) return [];
			reported.add(pair);
			return [
				{
					rule: FLOW_CALL_UNSTATED.id,
					message: `Line ${line}: the diagram shows ${from} calling ${to}, which ${from}'s document does not state`,
					target: { kind: "node" as const, node: node.id },
					hint: `Add a "call" to ${to} in ${graph.services.get(from)?.node.id}, or correct the diagram.`,
					data: { from, to, line },
				},
			];
		});
	});
}

/** A section without its heading, whose words may change freely. */
function sectionBody(content: string, id: string): string | undefined {
	const section = extractSection(content, `#${id}`);
	return section?.text.replace(/^#{1,6}\s.*$/m, "").trim();
}

/** Offers that others call and whose text changed, with everyone who should look. */
function changedOffers(
	graph: ServiceGraph,
	before: ReadonlyMap<string, string>,
	after: ReadonlyMap<string, string>
): Finding[] {
	return [...graph.services.values()].flatMap((service) => {
		const old = before.get(service.node.id);
		const current = after.get(service.node.id);
		if (old === undefined || current === undefined || old === current) return [];

		return service.offers.flatMap((offer) => {
			const callers = graph.calls.filter(
				({ to }) => to.kind === "service" && to.service === service && to.offer === offer
			);
			const was = sectionBody(old, offer.id);
			if (!callers.length || was === undefined || was === sectionBody(current, offer.id)) return [];
			return [
				{
					rule: OFFER_CHANGED.id,
					message: `The documentation of "${offer.name}" changed, and it is called by ${callers.map(callerName).join(", ")}`,
					target: { kind: "node" as const, node: service.node.id, anchor: `#${offer.id}` },
					hint: "Check that the callers' documents still hold.",
					data: { callers: callers.map((c) => ({ node: c.owner.node.id, call: c.call.id })) },
				},
			];
		});
	});
}

function staleDiagrams(nodes: readonly WeftNode[], graph: ServiceGraph): Finding[] {
	return nodes.flatMap((node) =>
		(node.savedDiagrams ?? []).flatMap((saved) => {
			const problem = savedDiagramProblem(graph, saved);
			if (!problem) return [];
			return [
				{
					rule: DIAGRAM_STALE.id,
					message: `Line ${saved.line}: ${problem}`,
					target: { kind: "node" as const, node: node.id },
					hint: "Run `weft diagrams` with every repository the services are in.",
					data: { line: saved.line, ...(saved.service ? { service: saved.service } : {}) },
				},
			];
		})
	);
}

/** Check what services' documents say about each other, across every repository in the graph. */
export const serviceValidator: Validator = {
	rules: [
		SERVICE_DUPLICATE,
		CALL_SERVICE_UNKNOWN,
		CALL_OFFER_MISSING,
		CALL_FLOW_MISSING,
		FLOW_CALL_UNSTATED,
		OFFER_CHANGED,
		DIAGRAM_STALE,
	],

	run({ manifest: { nodes }, before, after }) {
		const graph = serviceGraph(nodes);
		return [
			...duplicates(nodes, graph),
			...missingTargets(graph),
			...missingFlows(graph),
			...unstatedCalls(nodes, graph),
			...changedOffers(graph, before, after),
			...staleDiagrams(nodes, graph),
		];
	},
};
