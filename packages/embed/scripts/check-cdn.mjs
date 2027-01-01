/**
 * Fail the build if a bundle carries mermaid or Markdoc itself, or loads a
 * version other than the one installed.
 *
 * A build step for the same reason `check-scoping.mjs` is one: both are facts
 * about files the build has just written. Nothing at source level shows that
 * an innocent `import("mermaid")` somewhere in `$lib` would put several MB
 * into `weft.iife.js` — lib-mode IIFE cannot split a chunk off, so it inlines.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const coreManifest = fileURLToPath(new URL("../../core/package.json", import.meta.url));
const { version: mermaid } = createRequire(import.meta.url)("mermaid/package.json");
const { version: markdoc } = createRequire(coreManifest)("@markdoc/markdoc/package.json");

/**
 * `markers` are string literals only that library's own code contains — they
 * survive its minification and ours. Any one in a bundle means it was bundled.
 */
const LIBRARIES = [
	{
		name: "mermaid",
		pinned: `mermaid@${mermaid}/dist/mermaid.esm.min.mjs`,
		markers: ["Denied attempt to modify a secure key", "Syntax error in text", "maxTextSize"],
	},
	{
		name: "Markdoc",
		pinned: `@markdoc/markdoc@${markdoc}/dist/index.mjs`,
		markers: ["no-inline-annotations", "missing-opening"],
	},
];

let failed = false;
for (const file of ["weft.js", "weft.iife.js", "section.js", "section.iife.js"]) {
	const source = readFileSync(fileURLToPath(new URL(`../dist/${file}`, import.meta.url)), "utf-8");

	for (const { name, pinned, markers } of LIBRARIES) {
		if (!source.includes(pinned)) {
			console.error(
				`weft: dist/${file} does not load ${pinned} — the CDN pin is missing or stale.`
			);
			failed = true;
		}
		const found = markers.filter((marker) => source.includes(marker));
		if (found.length) {
			console.error(`weft: dist/${file} bundles ${name} (found: ${found.join(", ")}).`);
			failed = true;
		}
	}
}

if (failed) process.exit(1);
for (const { pinned } of LIBRARIES)
	console.log(`weft: every bundle loads ${pinned} and bundles none of it.`);
