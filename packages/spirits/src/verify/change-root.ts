/**
 * Resolving a change through the `openspec` CLI, the way the verification steps themselves do.
 *
 * The store declaration, the nearest-root walk, and the config pointer are openspec's rules; a
 * second implementation of them here would be a second truth to drift (design Decision 3 of the
 * report-saving change). So this module only runs the CLI and reads its JSON:
 *
 * - `openspec status --change <name> --json [--store <id>]` → `changeRoot`, the save directory.
 * - `openspec list --json [--store <id>]` → the change names, which is what pins a verification
 *   target to an exact name (design Decision 12).
 *
 * Both readers take the same store: a pin looked up in one store and saved in another would send a
 * report to a change the verification never ran against (design Decision 3, d-verify3 C-1).
 *
 * The resolvers take the spawn step as an injected function (design Decision 13): production wires
 * the real `spawnOpenspec`, and a test hands in a fake that answers with each failure shape. No
 * global registry and no public seam.
 */

import {
	OPENSPEC_CLI_NAME,
	OPENSPEC_CLI_TIMEOUT_REASON,
	OPENSPEC_CLI_TIMEOUT_MS,
	OPENSPEC_CLI_UNAVAILABLE_REASON,
} from "../constants.ts";
import type { ChangeRootAnswer } from "../shared/change-root-answer.ts";

/** What one CLI run answers: its stdout, a non-zero exit, a timeout, or no process at all. */
export type OpenspecRun =
	| { kind: "output"; stdout: string }
	| { kind: "exit"; code: number; stderr: string }
	| { kind: "timeout" }
	| { kind: "unavailable" };

/** Runs one openspec command and waits at most the timeout for it. Injectable by design. */
export type OpenspecRunner = (args: readonly string[], timeoutMs: number) => Promise<OpenspecRun>;

// Where a change lives, or why this does not know, is the shared `ChangeRootAnswer`: the intent tracker and
// `/spirits-intent-apply` decide writes from that answer and may not import this layer, so while the union
// lived here each of them wrote its own copy of it (d-verify2 W-3). Only the runner stays in this layer.

/** Resolves one change name to its directory; `storeId` is only for an explicitly named store. */
export type ChangeRootResolver = (changeName: string, storeId?: string) => Promise<ChangeRootAnswer>;

/** What one change-name read answered: the names, or why the list could not be read. */
export type ChangeNameList = { kind: "ok"; names: string[] } | { kind: "error"; reason: string };

/**
 * The project root of one `openspec list --json` answer, or nothing when it names none.
 *
 * The listing carries the same `root` the setup offer reads to decide whether a tree has an OpenSpec
 * project at all (`harness/openspec/init-prompt.ts`), so a project root here is the CLI's own verdict —
 * including a store declaration's, which a hand-made walk-up from a change directory would miss
 * (design Decision 3 of `add-failure-patterns`). The failure-pattern store lives in this root's
 * `openspec/` directory.
 */
export function parseProjectRoot(stdout: string): string | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stdout);
	} catch {
		return undefined;
	}
	if (typeof parsed !== "object" || parsed === null) return undefined;
	const root = (parsed as { root?: unknown }).root;
	// A tree with no root answers `null`, and an older listing may hold a bare path.
	if (typeof root === "string") return root === "" ? undefined : root;
	if (typeof root !== "object" || root === null) return undefined;
	const path = (root as { path?: unknown }).path;
	return typeof path === "string" && path !== "" ? path : undefined;
}

/** Where this session's OpenSpec project is, or nothing. Resolved at most once by the reader below. */
export type ProjectRootReader = () => Promise<string | undefined>;

/**
 * A reader for the session's OpenSpec project root, asked per run and answered once **per answer**.
 *
 * The store a workflow step is supplied from sits under that root, and reading it is a per-request file
 * read (design Decision 5), so the location is resolved once and every later request of the same load
 * reuses it. Only an answer that named a root is kept: a listing that failed, timed out, or answered
 * without one is forgotten, because pinning it would cost every later run of the session — including a
 * finished deep verification whose record then says nothing at all (`add-failure-patterns` C-6, spec
 * 記録の失敗を 1 行で伝える). While one listing is in flight every request shares it, so a step supplied and a
 * record asked for at the same moment still cost a single CLI run.
 */
export function createOpenspecProjectRootReader(
	options: { run?: OpenspecRunner; timeoutMs?: number } = {},
): ProjectRootReader {
	const run = options.run ?? spawnOpenspec;
	const timeoutMs = options.timeoutMs ?? OPENSPEC_CLI_TIMEOUT_MS;
	const ask = async (): Promise<string | undefined> => {
		try {
			const result = await run(["list", "--json"], timeoutMs);
			return result.kind === "output" ? parseProjectRoot(result.stdout) : undefined;
		} catch {
			return undefined;
		}
	};
	let answer: Promise<string | undefined> | undefined;
	return () => {
		if (answer !== undefined) return answer;
		const pending = ask();
		answer = pending;
		// An answer that named nothing is dropped once it came in, unless a newer request already holds the
		// slot, so the next request lists again. Only a root that was named is kept.
		void pending.then((root) => {
			if (root === undefined && answer === pending) answer = undefined;
		});
		return pending;
	};
}

/**
 * The change names of one resolution: the named store's, or the nearest root's when none is named.
 *
 * A failed CLI run is an error reason, not an empty list: the auto-select of an omitted target has
 * to stop on the failure instead of reading it as "no change to choose" (design Decision 1 of the
 * auto-select change).
 */
export type ChangeNameLister = (storeId?: string) => Promise<ChangeNameList>;

/**
 * Run one openspec command through `Bun.spawn`, killing it at the timeout.
 *
 * The command is run from the process's working directory, which is where the openspec CLI finds
 * the nearest `openspec/` root — the same rule the verification steps' own CLI calls follow.
 */
export const spawnOpenspec: OpenspecRunner = async (args, timeoutMs) => {
	let proc: ReturnType<typeof Bun.spawn>;
	try {
		proc = Bun.spawn({ cmd: [OPENSPEC_CLI_NAME, ...args], stdout: "pipe", stderr: "pipe" });
	} catch {
		return { kind: "unavailable" };
	}
	const killer = setTimeout(() => proc.kill(), timeoutMs);
	// The spawn above asked for pipes; the subprocess type only widens `stdout` / `stderr` to the
	// inherit forms generically, so the pipe shape is named once here.
	const streams = proc as unknown as { stdout: ReadableStream<Uint8Array>; stderr: ReadableStream<Uint8Array> };
	try {
		const winner = await Promise.race([
			proc.exited.then(async (code) => ({
				done: true as const,
				code,
				stdout: await new Response(streams.stdout).text(),
				stderr: await new Response(streams.stderr).text(),
			})),
			new Promise<{ done: false }>((resolve) => setTimeout(() => resolve({ done: false as const }), timeoutMs)),
		]);
		if (!winner.done) return { kind: "timeout" };
		if (winner.code !== 0) return { kind: "exit", code: winner.code, stderr: winner.stderr.trim() };
		return { kind: "output", stdout: winner.stdout };
	} catch {
		proc.kill();
		return { kind: "unavailable" };
	} finally {
		clearTimeout(killer);
	}
};

/** Why the CLI's answer was not usable, phrased once for both readers below. */
function unusable(run: OpenspecRun): string | undefined {
	if (run.kind === "unavailable") return OPENSPEC_CLI_UNAVAILABLE_REASON;
	if (run.kind === "timeout") return OPENSPEC_CLI_TIMEOUT_REASON;
	if (run.kind === "exit") return `the openspec CLI failed (exit ${run.code}): ${run.stderr}`;
	return undefined;
}

/** Read `changeRoot` out of `openspec status --change <name> --json` output. */
export function parseChangeRoot(stdout: string): ChangeRootAnswer {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stdout);
	} catch {
		return { kind: "error", reason: "the openspec CLI did not return readable JSON." };
	}
	const root =
		typeof parsed === "object" && parsed !== null
			? (parsed as { changeRoot?: unknown }).changeRoot
			: undefined;
	if (typeof root !== "string" || root === "") {
		return { kind: "error", reason: "the openspec CLI answered without a changeRoot." };
	}
	return { kind: "ok", changeRoot: root };
}

/**
 * The change-root resolver the verify layer wires by default.
 *
 * `run` and `timeoutMs` are the injection points of design Decision 13; no product caller passes
 * them.
 */
export function createOpenspecChangeRootResolver(
	options: { run?: OpenspecRunner; timeoutMs?: number } = {},
): ChangeRootResolver {
	const run = options.run ?? spawnOpenspec;
	const timeoutMs = options.timeoutMs ?? OPENSPEC_CLI_TIMEOUT_MS;
	return async (changeName, storeId) => {
		const args = ["status", "--change", changeName, "--json"];
		if (storeId !== undefined) args.push("--store", storeId);
		const result = await run(args, timeoutMs);
		if (result.kind !== "output") {
			return { kind: "error", reason: unusable(result) ?? OPENSPEC_CLI_UNAVAILABLE_REASON };
		}
		return parseChangeRoot(result.stdout);
	};
}

/** Read the change names out of `openspec list --json` output; an unreadable answer is no names. */
export function parseChangeNames(stdout: string): string[] {
	try {
		const parsed: unknown = JSON.parse(stdout);
		if (typeof parsed !== "object" || parsed === null) return [];
		const changes = (parsed as { changes?: unknown }).changes;
		if (!Array.isArray(changes)) return [];
		return changes
			.map((entry) => (typeof entry === "object" && entry !== null ? (entry as { name?: unknown }).name : undefined))
			.filter((name): name is string => typeof name === "string" && name !== "");
	} catch {
		return [];
	}
}

/**
 * The exact change-name list the verification target is pinned against (design Decision 12), and
 * the change set an omitted name auto-selects from (design Decision 1 of the auto-select change):
 * only a name in this list, matched whole, can pin a verification. The list is read from the same
 * store the save resolves against, so a store-only change pins and a change the store does not have
 * does not (d-verify3 C-1).
 */
export function createOpenspecChangeNameLister(
	options: { run?: OpenspecRunner; timeoutMs?: number } = {},
): ChangeNameLister {
	const run = options.run ?? spawnOpenspec;
	const timeoutMs = options.timeoutMs ?? OPENSPEC_CLI_TIMEOUT_MS;
	return async (storeId) => {
		const args = ["list", "--json"];
		if (storeId !== undefined) args.push("--store", storeId);
		const result = await run(args, timeoutMs);
		if (result.kind !== "output") return { kind: "error", reason: unusable(result) ?? OPENSPEC_CLI_UNAVAILABLE_REASON };
		// A CLI answer without parseable names reads as an empty list, not a failure: the auto-select
		// stops on it the same way it stops on an error, and an exact-name offer finds no match.
		return { kind: "ok", names: parseChangeNames(result.stdout) };
	};
}
