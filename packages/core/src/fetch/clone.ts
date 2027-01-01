import { execFile } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { gitAuthEnv } from "./auth.js";

const exec = promisify(execFile);

/** A full object id, which needs no ls-remote to resolve. */
const FULL_SHA = /^[0-9a-f]{40}$/;

/**
 * Marks a cache entry whose clone ran to completion. Written last, so an
 * interrupted clone leaves a directory that reads as absent and is redone.
 */
const COMPLETE_MARKER = "weft-complete";

/** The HTTPS clone URL for a repo identity. */
export function githubUrl(identity: string): string {
	return `https://github.com/${identity}.git`;
}

/**
 * Where repos are cloned from: `https://github.com`, or the mirror that
 * `WEFT_CLONE_BASE` names, which serves each repo at `<base>/<org>/<repo>.git`.
 *
 * An environment variable and not a config option because it belongs to the
 * machine weft runs on: the same docs are read from a mirror inside one network
 * and from GitHub everywhere else.
 */
export function cloneUrls(env: NodeJS.ProcessEnv = process.env): (identity: string) => string {
	const base = env.WEFT_CLONE_BASE?.trim().replace(/\/+$/, "");
	if (!base) return githubUrl;
	if (!/^(?:https?|ssh|file):\/\/./.test(base)) {
		throw new Error(
			`weft fetch: WEFT_CLONE_BASE must be a URL such as "https://git.example.com", not "${base}"`
		);
	}
	return (identity) => `${base}/${identity}.git`;
}

async function git(args: string[], token: string | undefined): Promise<string> {
	const { stdout } = await exec("git", args, {
		windowsHide: true,
		// Never prompt for credentials — fail instead, so the error below can say
		// what to set.
		env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...gitAuthEnv(token) },
	});
	return stdout;
}

/**
 * GitHub reports a private repo it will not serve exactly as it reports a repo
 * that does not exist, so the error has to say both.
 */
function fetchError(what: string, token: string | undefined, cause: unknown): Error {
	const stderr = (cause as { stderr?: string })?.stderr?.trim();
	// "" means that no token is to be used, so asking for one would mislead.
	const advice = token
		? ["A token was supplied; check that it can read this repository."]
		: token === undefined
			? ["For a private repository, set GH_TOKEN or GITHUB_TOKEN, or run `gh auth login`."]
			: [];
	return new Error(
		[
			`weft fetch: could not fetch ${what} — the repository was not found, or you do not have access.`,
			...advice,
			...(stderr ? [stderr] : []),
		].join("\n")
	);
}

/** A resolved remote ref. `movable` is true when it named a branch (or HEAD). */
export interface ResolvedRef {
	sha: string;
	movable: boolean;
}

/**
 * Resolve a ref to a commit sha with `ls-remote`. No ref means the remote HEAD.
 * A full sha resolves to itself without touching the network.
 */
export async function resolveRemoteRef(
	url: string,
	ref: string | undefined,
	token?: string
): Promise<ResolvedRef> {
	if (ref && FULL_SHA.test(ref)) return { sha: ref, movable: false };

	const patterns = ref ? [ref, `${ref}^{}`] : ["HEAD"];
	let stdout: string;
	try {
		stdout = await git(["ls-remote", url, ...patterns], token);
	} catch (err) {
		throw fetchError(ref ? `${url} at "${ref}"` : url, token, err);
	}

	const lines = stdout
		.split("\n")
		.filter(Boolean)
		.map((line) => line.split("\t") as [string, string]);
	if (lines.length === 0) {
		throw fetchError(`${url} at "${ref ?? "HEAD"}" (no such ref)`, token, undefined);
	}

	const byName = new Map(lines.map(([sha, name]) => [name, sha]));
	const branch = ref ? byName.get(`refs/heads/${ref}`) : byName.get("HEAD");
	// The peeled entry first: an annotated tag's own sha is not a commit.
	const sha =
		branch ??
		byName.get(`refs/tags/${ref}^{}`) ??
		byName.get(`refs/tags/${ref}`) ??
		byName.get(ref as string) ??
		lines[0][0];
	return { sha, movable: branch !== undefined };
}

/**
 * Materialize a repo at a commit into `dir` as a blobless partial clone.
 *
 * `--filter=blob:none` keeps every commit and tree, so `git log` — and with it
 * every `modified` date and history-reading rule — answers exactly as it would
 * over a full checkout; only file content is fetched on demand at checkout.
 * A tarball would be smaller and silently date-less, the failure mode the
 * issue tracker calls out.
 *
 * Idempotent per directory: a completed clone is reused, an interrupted one
 * is discarded and redone.
 */
export async function cloneAtSha(
	url: string,
	sha: string,
	dir: string,
	token?: string
): Promise<void> {
	const marker = join(dir, ".git", COMPLETE_MARKER);
	if (existsSync(marker)) {
		// Its age is how long the copy has gone unopened; see `clearOldCopies`.
		const now = new Date();
		utimesSync(marker, now, now);
		return;
	}

	rmSync(dir, { recursive: true, force: true });
	mkdirSync(dirname(dir), { recursive: true });
	try {
		await git(["init", "-q", dir], token);
		await git(["-C", dir, "remote", "add", "origin", url], token);
		// Fetching the sha itself (GitHub allows reachable-sha-in-want) rather
		// than a ref name, so the checkout is exactly what ls-remote resolved
		// even if the branch has moved since.
		await git(["-C", dir, "fetch", "-q", "--filter=blob:none", "origin", sha], token);
		await git(["-C", dir, "-c", "advice.detachedHead=false", "checkout", "-q", sha], token);
	} catch (err) {
		rmSync(dir, { recursive: true, force: true });
		throw fetchError(`${url} at ${sha}`, token, err);
	}
	writeFileSync(marker, "");
}

/** How long a fetched copy is kept after it was last opened. */
export const COPY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Delete a repo's other fetched copies that nothing has opened for a week.
 *
 * Every commit a branch moves to gets a copy of its own, so a server that
 * refreshes daily would fill its disk. The week is for the copies other
 * servers still read from the same cache: a copy is opened once, at the start,
 * and the server goes on reading it. Deleting one costs a clone at most.
 */
export function clearOldCopies(dir: string): void {
	const repoDir = dirname(dir);
	for (const name of readdirSync(repoDir)) {
		if (!FULL_SHA.test(name) || name === basename(dir)) continue;
		const copy = join(repoDir, name);
		const marker = join(copy, ".git", COMPLETE_MARKER);
		try {
			const opened = statSync(existsSync(marker) ? marker : copy).mtimeMs;
			if (Date.now() - opened > COPY_TTL_MS) rmSync(copy, { recursive: true, force: true });
		} catch {
			// Another server got to it first, or still has it open. The next fetch tries again.
		}
	}
}
