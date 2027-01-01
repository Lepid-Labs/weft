/**
 * The DOM half of Mermaid rendering: find the placeholders, read the palette
 * the page is actually showing, and put each outcome where its block was.
 * The decisions — theme mapping, isolation, serialization — live in
 * `mermaid.ts`, which needs no DOM.
 */
import { splitClicks } from "@lepid-labs/weft-core/browser";
import { addDiagramLinks } from "./diagram-links.js";
import {
	COLOR_TOKENS,
	type DiagramBlock,
	type MermaidLoader,
	type Palette,
	renderDiagrams,
	themeVariables,
} from "./mermaid.js";

/** Placeholders not yet drawn, and diagrams already drawn — the latter to redraw on a theme change. */
const TARGETS = 'pre[data-lang="mermaid"], div.weft-mermaid';

/** Each drawn diagram's source, so a theme change can redraw it. */
const sources = new WeakMap<Element, string>();

/** Opaque `#rrggbb` for a colour token, composited over `backdrop`. */
function resolveColor(
	root: HTMLElement,
	ctx: CanvasRenderingContext2D,
	token: string,
	backdrop: string
): string | undefined {
	// A probe rather than reading the custom property: its computed `color` has
	// every `var()` and `color-mix()` resolved, which the raw token does not.
	const probe = document.createElement("span");
	probe.style.color = `var(${token})`;
	probe.hidden = true;
	root.appendChild(probe);
	const color = getComputedStyle(probe).color;
	probe.remove();
	if (!color) return undefined;

	// One pixel, painted over the backdrop: flattens translucency (several
	// styles' accent glows are rgba) and converts any colour space to sRGB.
	ctx.fillStyle = backdrop;
	ctx.fillRect(0, 0, 1, 1);
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, 1, 1);
	const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
	return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** The palette in effect at `root` — its own scope, so an embed reads its mount's style. */
export function readPalette(root: HTMLElement): Palette {
	const font = getComputedStyle(root).getPropertyValue("--w-font-sans").trim() || undefined;
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 1;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return { colors: {}, font };

	const colors: Palette["colors"] = {};
	const bg = resolveColor(root, ctx, "--w-bg", "#ffffff");
	if (bg) colors["--w-bg"] = bg;
	for (const token of COLOR_TOKENS) {
		if (token === "--w-bg") continue;
		const value = resolveColor(root, ctx, token, bg ?? "#ffffff");
		if (value) colors[token] = value;
	}
	return { colors, font };
}

function errorBlock(message: string, source: string): HTMLElement {
	const box = document.createElement("div");
	box.className = "weft-mermaid-error";

	const label = document.createElement("strong");
	label.textContent = "Diagram could not be rendered.";

	// Whitespace kept: a parse error points at the fault with a `^` under the
	// quoted line, which reflowed as prose points at nothing.
	// textContent, never innerHTML: mermaid's messages quote the source.
	const detail = document.createElement("span");
	detail.className = "weft-mermaid-message";
	detail.textContent = message;

	const notice = document.createElement("p");
	notice.append(label, detail);

	const pre = document.createElement("pre");
	const code = document.createElement("code");
	code.textContent = source;
	pre.append(code);

	box.append(notice, pre);
	return box;
}

/** The smallest a diagram is drawn, as a share of its natural size: labels of about 8px. */
const MIN_SCALE = 0.5;

/**
 * Stop a wide diagram from shrinking until nobody can read it. Mermaid fits one
 * to the page and keeps its natural width as `max-width`; below the smallest
 * size it scrolls in its own box instead.
 */
function keepReadable(figure: HTMLElement): void {
	const svg = figure.querySelector("svg");
	const natural = Number.parseFloat(svg?.style.maxWidth ?? "");
	if (svg && natural) svg.style.minWidth = `${Math.round(natural * MIN_SCALE)}px`;
}

/**
 * Draw (or redraw) every diagram under `root`. Resolves `true` when there were
 * any, so the caller knows layout below them has moved.
 */
export async function renderMermaidIn(root: HTMLElement, load: MermaidLoader): Promise<boolean> {
	const targets = [...root.querySelectorAll<HTMLElement>(TARGETS)];
	if (!targets.length) return false;

	// Mermaid measures label text as it lays out; measured in a fallback font,
	// boxes come out the wrong size once the webfont arrives.
	await document.fonts?.ready;

	const blocks = targets.map((target): DiagramBlock => {
		const written = sources.get(target) ?? target.textContent ?? "";
		const { source, clicks } = splitClicks(written);
		// A newer render may have replaced the document meanwhile; drawing into a
		// detached element is harmless, but there is no point.
		const replace = (next: HTMLElement) => {
			if (target.isConnected) target.replaceWith(next);
		};
		return {
			source,
			render(svg, id) {
				const figure = document.createElement("div");
				figure.className = "weft-mermaid";
				figure.innerHTML = svg;
				keepReadable(figure);
				addDiagramLinks(figure, clicks, id);
				sources.set(figure, written);
				replace(figure);
			},
			fail(message) {
				replace(errorBlock(message, written));
			},
		};
	});

	await renderDiagrams(blocks, load, themeVariables(readPalette(root)));
	return true;
}
