import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { type DocsRoot, resolveDocsRoots, rootForNodeId } from "../config.js";
import { isCachePath } from "../fetch/cache.js";
import { buildManifest } from "../manifest.js";
import type { WeftConfig, WeftNode } from "../types.js";
import { serviceGraph } from "./graph.js";
import { writeSavedDiagrams } from "./saved.js";

const run = promisify(execFile);

const GITHUB_REMOTE = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/;

/**
 * The GitHub address of a root's files, for links that work in a diagram
 * GitHub draws. It draws one in a frame, where a relative link leads nowhere.
 * Undefined when the root is in no checkout, or in one from somewhere else.
 */
async function rootUrl(root: DocsRoot): Promise<string | undefined> {
	const git = async (...args: string[]) =>
		(await run("git", ["-C", root.absDir, ...args], { windowsHide: true })).stdout.trim();
	try {
		const repo = root.repo ?? GITHUB_REMOTE.exec(await git("remote", "get-url", "origin"))?.[1];
		if (!repo) return undefined;
		return `https://github.com/${repo}/blob/HEAD/${encodeURI(await git("rev-parse", "--show-prefix"))}`;
	} catch {
		return undefined;
	}
}

/**
 * Write every diagram the documents keep (`<!-- weft:service-map -->`), and
 * return the files that changed. Fetched checkouts are only read.
 */
export async function writeDiagrams(config: WeftConfig): Promise<string[]> {
	const roots = resolveDocsRoots(config);
	const { nodes } = await buildManifest(config);
	const graph = serviceGraph(nodes);

	const urls = new Map<string, string>();
	for (const root of roots) {
		const url = await rootUrl(root);
		if (url) urls.set(root.slug, url);
	}
	const hrefFor = (node: WeftNode, anchor = "") => {
		const at = rootForNodeId(roots, node.id);
		const url = at && urls.get(at.root.slug);
		return url ? `${url}${encodeURI(at.relPath)}${anchor}` : undefined;
	};

	const written: string[] = [];
	for (const node of nodes) {
		const at = rootForNodeId(roots, node.id);
		if (!node.savedDiagrams || !at || isCachePath(at.root.absDir)) continue;
		const path = `${at.root.absDir}/${at.relPath}`;
		const content = readFileSync(path, "utf-8");
		const next = writeSavedDiagrams(content, graph, hrefFor);
		if (next === content) continue;
		writeFileSync(path, next);
		written.push(path);
	}
	return written;
}
