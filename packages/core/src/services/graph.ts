import type { ServiceCall, ServiceFact, ServiceFacts, WeftNode } from "../types.js";

/** A service and the document that describes it. */
export interface Service extends ServiceFacts {
	node: WeftNode;
}

/** What one end of a call names. */
export type Endpoint =
	| { kind: "service"; service: Service; offer?: Service["offers"][number] }
	| { kind: "part"; service: Service; part: ServiceFact }
	| { kind: "outside"; outside: Service["outside"][number] }
	/** A service no document describes, or an offer its service does not have. */
	| { kind: "unknown"; serviceId: string; service?: Service; offerId?: string };

/** A call with both its ends looked up, and the documents that show it in a flow. */
export interface ResolvedCall {
	/** The service whose document states the call. */
	owner: Service;
	call: ServiceCall;
	from: Endpoint;
	to: Endpoint;
	flows: { ref: string; node?: WeftNode }[];
}

/**
 * Every described service and the calls between them.
 *
 * Built from nodes alone, so the checks, the diagrams and the page in the
 * browser all work from one reading of who calls whom.
 */
export interface ServiceGraph {
	services: ReadonlyMap<string, Service>;
	calls: ResolvedCall[];
}

export function serviceGraph(nodes: readonly WeftNode[]): ServiceGraph {
	const services = new Map<string, Service>();
	for (const node of nodes) {
		// The first document wins; `service-duplicate` reports the second.
		if (node.service && !services.has(node.service.id)) {
			services.set(node.service.id, { ...node.service, node });
		}
	}

	const calls = [...services.values()].flatMap((owner) =>
		owner.calls.map(
			(call): ResolvedCall => ({
				owner,
				call,
				from: call.from
					? endpoint(owner, call.from, services)
					: { kind: "service", service: owner },
				to: endpoint(owner, call.to, services),
				flows: call.flows.map((ref) => ({ ref, node: findFlow(nodes, owner, ref, services) })),
			})
		)
	);
	return { services, calls };
}

/** Look up one end of a call: what its own document declares first, then other services. */
function endpoint(owner: Service, ref: string, services: Map<string, Service>): Endpoint {
	const part = owner.parts.find(({ id }) => id === ref);
	if (part) return { kind: "part", service: owner, part };
	const outside = owner.outside.find(({ id }) => id === ref);
	if (outside) return { kind: "outside", outside };

	const [serviceId, offerId] = splitRef(ref);
	const service = services.get(serviceId);
	if (!service) return { kind: "unknown", serviceId, ...(offerId ? { offerId } : {}) };
	if (!offerId) return { kind: "service", service };
	const offer = service.offers.find(({ id }) => id === offerId);
	return offer
		? { kind: "service", service, offer }
		: { kind: "unknown", serviceId, service, offerId };
}

/**
 * The document a call names as a flow, by its front matter `id`: one beside the
 * service's own document, or with `service/id`, one beside that service's.
 */
function findFlow(
	nodes: readonly WeftNode[],
	owner: Service,
	ref: string,
	services: Map<string, Service>
): WeftNode | undefined {
	const [first, second] = splitRef(ref);
	const beside = second === undefined ? owner : services.get(first);
	const id = second ?? first;
	return nodes.find((node) => node.declaredId === id && node.project === beside?.node.project);
}

function splitRef(ref: string): [string, string | undefined] {
	const slash = ref.indexOf("/");
	return slash === -1 ? [ref, undefined] : [ref.slice(0, slash), ref.slice(slash + 1)];
}

/** The ID of the box an end of a call belongs to, seen from outside its service. */
export function boxId(end: Endpoint): string {
	switch (end.kind) {
		case "service":
		case "part":
			return end.service.id;
		case "outside":
			return end.outside.id;
		case "unknown":
			return end.serviceId;
	}
}

/** Where to read about a call: the flows that show it, or else the section that states it. */
export function callTargets({ owner, call, flows }: ResolvedCall): {
	node: WeftNode;
	anchor?: string;
	title: string;
}[] {
	const shown = flows.flatMap(({ node }) => (node ? [{ node, title: node.title }] : []));
	return shown.length ? shown : [{ node: owner.node, anchor: `#${call.id}`, title: call.name }];
}
