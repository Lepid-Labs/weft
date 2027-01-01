/** A link a diagram puts on one of its boxes or arrows. */
export interface DiagramClick {
	/** The ID of the box or the arrow, as the diagram's source names it. */
	element: string;
	href: string;
	title?: string;
	/** 0-based line within the diagram's source. */
	line: number;
}

/**
 * Mermaid's `click` with a link: `click orders href "orders.md" "Orders"`. The
 * forms that call a script are not read, and mermaid's strict mode ignores them.
 */
const CLICK = /^\s*click\s+([^\s"]+)\s+(?:href\s+)?"([^"]*)"(?:\s+"([^"]*)")?(?:\s+_\w+)?\s*;?\s*$/;

/**
 * Take the links out of a diagram's source.
 *
 * Weft puts them on the drawing itself, since mermaid accepts one on an arrow
 * but does nothing with it. Their lines are left empty, so a parse error still
 * names the right line.
 */
export function splitClicks(source: string): { source: string; clicks: DiagramClick[] } {
	const clicks: DiagramClick[] = [];
	const rest = source.split(/\r?\n/).map((text, line) => {
		const match = CLICK.exec(text);
		if (!match) return text;
		const title = match[3] && unescapeLabel(match[3]);
		clicks.push({ element: match[1], href: match[2], line, ...(title ? { title } : {}) });
		return "";
	});
	return { source: rest.join("\n"), clicks };
}

const ENTITIES: Record<string, string> = { quot: '"', lt: "<", gt: ">", amp: "&" };

/** Undo Mermaid's escapes, `#quot;` and `#35;`. */
function unescapeLabel(text: string): string {
	return text.replace(/#(\w+);/g, (whole, name: string) =>
		/^\d+$/.test(name) ? String.fromCodePoint(Number(name)) : (ENTITIES[name] ?? whole)
	);
}

/** Clicks whose box or arrow the rest of the diagram never names. */
export function unknownClicks(source: string): DiagramClick[] {
	const { source: rest, clicks } = splitClicks(source);
	if (!clicks.length) return [];
	const named = rest
		.split("\n")
		.filter((text) => !/^\s*(?:%%|class\s|classDef\s|style\s|linkStyle\s)/.test(text))
		// What is in quotes is a label, not an ID.
		.map((text) => text.replace(/"[^"]*"/g, '""'))
		.join("\n");
	const words = new Set(
		named.split(/[^\w-]+|-{2,}/).flatMap((word) => [word, word.replace(/-+$/, "")])
	);
	return clicks.filter(({ element }) => !words.has(element));
}
