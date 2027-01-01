/**
 * Links on a drawn diagram's boxes and arrows.
 *
 * Mermaid puts a link on a box but not on an arrow, and opens it its own way.
 * So weft takes the links out of the source before mermaid sees it, and puts
 * every one on the drawing here: as an ordinary `<a>`, which the page's own
 * link handling follows and a keyboard reaches.
 */
import type { DiagramClick } from "@lepid-labs/weft-core/browser";

const SVG = "http://www.w3.org/2000/svg";

/** How wide an arrow is to the pointer. Drawn, it is a line of one or two pixels. */
const HIT_WIDTH = 18;

/**
 * Whether a link may go on the page. These never pass the sanitizer, which has
 * finished by then, so this is what stops a `javascript:` one. Parsed as the
 * browser will parse it, since a scheme can be disguised with control characters.
 */
export function isSafeHref(href: string): boolean {
	try {
		return ["http:", "https:"].includes(new URL(href, "https://weft.invalid/").protocol);
	} catch {
		return false;
	}
}

/** A diagram's links by box or arrow, without the unsafe ones. */
export function linksByElement(clicks: DiagramClick[]): Map<string, DiagramClick[]> {
	const links = new Map<string, DiagramClick[]>();
	for (const click of clicks) {
		if (!isSafeHref(click.href)) continue;
		links.set(click.element, [...(links.get(click.element) ?? []), click]);
	}
	return links;
}

/** The ID a diagram's source gave a box, from the one mermaid gave its element. */
function isBox(element: Element, id: string, renderId: string): boolean {
	const own = element.id.startsWith(`${renderId}-`)
		? element.id.slice(renderId.length + 1)
		: element.id;
	if (own === id) return true;
	return own.startsWith(`flowchart-${id}-`) && /^\d+$/.test(own.slice(`flowchart-${id}-`.length));
}

/** Put a diagram's links on its drawing. `renderId` is the ID mermaid drew it under. */
export function addDiagramLinks(figure: HTMLElement, clicks: DiagramClick[], renderId: string) {
	const boxes = [...figure.querySelectorAll("g.node, g.cluster")];
	const arrows = [...figure.querySelectorAll<SVGPathElement>(".edgePaths path[data-id]")];
	const labels = [...figure.querySelectorAll(".edgeLabel [data-id]")];

	for (const [id, links] of linksByElement(clicks)) {
		const box = boxes.find((element) => isBox(element, id, renderId));
		if (box) {
			link(figure, [box], links);
			continue;
		}
		const arrow = arrows.find((element) => element.dataset.id === id);
		if (!arrow) continue;
		const label = labels.find((element) => element.getAttribute("data-id") === id);
		link(figure, [arrow, ...(label ? [label] : [])], links);

		const hit = arrow.cloneNode() as SVGPathElement;
		for (const name of ["id", "data-id", "marker-start", "marker-end", "class"]) {
			hit.removeAttribute(name);
		}
		hit.setAttribute("class", "weft-diagram-hit");
		hit.setAttribute("style", `fill:none;stroke:transparent;stroke-width:${HIT_WIDTH}`);
		arrow.after(hit);
	}
}

/** Wrap the elements that show one box or arrow, so that they act as one link. */
function link(figure: HTMLElement, shown: Element[], links: DiagramClick[]): void {
	const names = links.map(({ title, href }) => title ?? href);
	const anchors = shown.map((element, index) => {
		const anchor = document.createElementNS(SVG, "a");
		anchor.setAttribute("class", "weft-diagram-link");
		anchor.setAttribute("aria-label", names.join(", "));
		// The label repeats its arrow, so the keyboard stops at the arrow alone.
		anchor.setAttribute("tabindex", index === 0 ? "0" : "-1");
		if (index > 0) anchor.setAttribute("aria-hidden", "true");

		const title = document.createElementNS(SVG, "title");
		title.textContent = names.join("\n");
		element.replaceWith(anchor);
		anchor.append(title, element);
		return anchor;
	});

	const mark = (on: boolean) => () => {
		for (const anchor of anchors) anchor.classList.toggle("weft-active", on);
	};
	for (const anchor of anchors) {
		for (const event of ["pointerenter", "focus"]) anchor.addEventListener(event, mark(true));
		for (const event of ["pointerleave", "blur"]) anchor.addEventListener(event, mark(false));

		if (links.length === 1) anchor.setAttribute("href", links[0].href);
		else offerChoice(figure, anchor, links);
	}
}

/** Several links on one box or arrow: a click opens a small menu of them. */
function offerChoice(figure: HTMLElement, anchor: SVGAElement, links: DiagramClick[]): void {
	anchor.setAttribute("role", "button");
	anchor.setAttribute("aria-haspopup", "true");

	const open = (event: MouseEvent | KeyboardEvent) => {
		event.preventDefault();
		event.stopPropagation();
		showMenu(figure, anchor, links, event);
	};
	anchor.addEventListener("click", open);
	anchor.addEventListener("keydown", (event) => {
		if (event.key === "Enter" || event.key === " ") open(event);
	});
}

function showMenu(
	figure: HTMLElement,
	anchor: SVGAElement,
	links: DiagramClick[],
	event: MouseEvent | KeyboardEvent
): void {
	const menu = document.createElement("div");
	menu.className = "weft-diagram-menu";
	// A popover sits above the page, so a short diagram's box cannot cut it off,
	// and the browser closes it on Escape or a click elsewhere.
	menu.popover = "auto";
	for (const { href, title } of links) {
		const item = document.createElement("a");
		item.setAttribute("href", href);
		item.textContent = title ?? href;
		menu.append(item);
	}
	figure.append(menu);
	menu.showPopover();

	// At the pointer, or at the middle of the arrow for a keyboard.
	const box = anchor.getBoundingClientRect();
	const pointer = event instanceof MouseEvent && (event.clientX || event.clientY);
	const x = pointer ? event.clientX : box.left + box.width / 2;
	const y = pointer ? event.clientY : box.top + box.height / 2;
	const within = (at: number, size: number, room: number) => Math.max(0, Math.min(at, room - size));
	menu.style.left = `${within(x, menu.offsetWidth, window.innerWidth)}px`;
	menu.style.top = `${within(y + 4, menu.offsetHeight, window.innerHeight)}px`;

	const items = [...menu.querySelectorAll("a")];
	items[0].focus({ preventScroll: true });
	menu.addEventListener("keydown", (e) => {
		const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
		if (!step) return;
		e.preventDefault();
		const index = items.findIndex((item) => item.matches(":focus"));
		items[(index + step + items.length) % items.length].focus();
	});

	// It would stay put while the arrow scrolls away.
	const close = () => menu.hidePopover();
	window.addEventListener("scroll", close, { capture: true, once: true });
	menu.addEventListener("toggle", (e) => {
		if ((e as ToggleEvent).newState !== "closed") return;
		window.removeEventListener("scroll", close, { capture: true });
		menu.remove();
	});
}
