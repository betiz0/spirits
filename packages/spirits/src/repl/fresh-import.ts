/**
 * Fresh loading of cwd-relative modules for `use()`.
 *
 * A module imported with a plain `import()` is cached by the process, so editing a file and importing it
 * again returns the old exports. `fresh: true` imports the module and its relative dependency graph again
 * by giving the graph a generation query. Bun keys the module cache by the resolved specifier, so a
 * different query means a different module.
 *
 * The query is attached in `onResolve`: while a fresh import runs, every relative or absolute resolution
 * gets `?fresh=<n>`. The entry is imported with the query appended at the call site. Bare specifiers and
 * `node:` / `bun:` builtins are left alone, and so are resolutions whose importer is inside `node_modules`:
 * a package keeps its own module instances and singleton state.
 *
 * Fresh imports are exclusive (design Decision 6). `activeGen` is one value for the process, so two fresh
 * imports must not overlap. A fresh import waits for the fresh before it and for the plain imports already
 * running; a plain import waits only for the fresh before it. A fresh import ends with the cell's signal,
 * so a module that never settles cannot block the next cell. A plain import returns the module even when
 * the cell ends first, as it did before fresh existed.
 */

import path from "node:path";

/** The process-wide plugin is registered once, on the first fresh import. */
let pluginRegistered = false;
/** True while `Bun.resolveSync` runs inside `onResolve`; the nested resolution uses the default. */
let resolving = false;
/** The generation whose relative resolutions are being rewritten, or `undefined` for plain imports. */
let activeGen: number | undefined;
/** The last generation handed out. */
let nextGen = 0;

/** Resolves when the current fresh import releases the fresh slot. */
let freshTail: Promise<void> = Promise.resolve();
/** Plain imports that are running, so a fresh import can wait for the ones that started before it. */
const plainRunning = new Set<Promise<unknown>>();

/**
 * Import a cwd-relative module, optionally re-reading its relative dependency graph.
 *
 * `target` is a `file:` URL from `resolveImportTarget`. `fresh` re-reads; `false` uses the module cache.
 * `signal` is the cell's signal: it ends a fresh import and the wait for the fresh slot, and it stops a
 * plain import from being counted without changing the module a plain import returns.
 */
export function importCwdModule(target: string, fresh: boolean, signal: AbortSignal): Promise<unknown> {
	return fresh ? importFresh(target, signal) : importPlain(target, signal);
}

function ensurePlugin(): void {
	if (pluginRegistered) return;
	pluginRegistered = true;
	Bun.plugin({
		name: "spirits-tsrepl-fresh-import",
		setup(build) {
			build.onResolve({ filter: /^(\.{1,2}\/|\/)/ }, (args) => {
				if (activeGen === undefined || resolving) return undefined;
				if (args.importer.includes("/node_modules/")) return undefined;
				resolving = true;
				try {
					const base = args.resolveDir || path.dirname(args.importer.split("?")[0]);
					const resolved = Bun.resolveSync(args.path, base);
					return { path: `${resolved}?fresh=${activeGen}` };
				} catch {
					// Let the default resolution report the error with its own message.
					return undefined;
				} finally {
					resolving = false;
				}
			});
		},
	});
}

async function importPlain(target: string, signal: AbortSignal): Promise<unknown> {
	await freshTail;
	const pending = import(target);
	trackPlain(pending, signal);
	return pending;
}

/**
 * Count a plain import until it settles or the cell's signal aborts, whichever comes first.
 *
 * The count is only what a fresh import waits for. The import itself is not raced with the signal, so a
 * cell that ends before the import finishes still gets the module, and a call made after the cell ended is
 * not counted at all.
 */
function trackPlain(pending: Promise<unknown>, signal: AbortSignal): void {
	if (signal.aborted) return;
	plainRunning.add(pending);
	const forget = (): void => {
		plainRunning.delete(pending);
		signal.removeEventListener("abort", forget);
	};
	signal.addEventListener("abort", forget, { once: true });
	pending.then(forget, forget);
}

async function importFresh(target: string, signal: AbortSignal): Promise<unknown> {
	const release = await acquireFresh(signal);
	try {
		await abortable(Promise.allSettled([...plainRunning]), signal);
		if (signal.aborted) throw abortReason(signal);
		ensurePlugin();
		const gen = ++nextGen;
		activeGen = gen;
		try {
			return await abortable(import(`${target}?fresh=${gen}`), signal);
		} finally {
			if (activeGen === gen) activeGen = undefined;
		}
	} finally {
		release();
	}
}

/**
 * Wait for the fresh slot and reserve it.
 *
 * The tail is replaced before the wait so later callers queue behind this one. A caller that is aborted
 * while waiting still lets its tail resolve only when the prior fresh releases, so the next caller keeps
 * waiting for the fresh that is actually running.
 */
async function acquireFresh(signal: AbortSignal): Promise<() => void> {
	const previous = freshTail;
	let release: () => void = () => {};
	freshTail = new Promise<void>((resolve) => {
		release = resolve;
	});
	try {
		await abortable(previous, signal);
	} catch (error) {
		previous.finally(release);
		throw error;
	}
	return release;
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
	if (signal.aborted) return Promise.reject(abortReason(signal));
	return new Promise<T>((resolve, reject) => {
		const onAbort = (): void => reject(abortReason(signal));
		signal.addEventListener("abort", onAbort, { once: true });
		promise.then(
			(value) => {
				signal.removeEventListener("abort", onAbort);
				resolve(value);
			},
			(error: unknown) => {
				signal.removeEventListener("abort", onAbort);
				reject(error);
			},
		);
	});
}

function abortReason(signal: AbortSignal): Error {
	return signal.reason instanceof Error ? signal.reason : new Error("the import was aborted");
}
