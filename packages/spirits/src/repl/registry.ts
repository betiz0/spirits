/**
 * Host function registry.
 *
 * The REPL core only knows the entry shape. Later phases register their own entries and
 * the core never imports or inspects their implementations. Built-in entries (`out`,
 * `print`, `use`, `tool`) are passed to the constructor and reserve their names.
 */

import type { ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import type { ToolCallRecord } from "./metrics.ts";

/**
 * The part of the host tool context a cell needs: the working directory, the abort signal, and the
 * callable-tool surface.
 *
 * Named because the cell child process builds one itself. A child has no host tool context, only the
 * session directory it was told to work in and a signal of its own, and the narrow type is what lets
 * it hand a real value to the same `Repl` the Pi process drives.
 */
export type CellToolContext = Pick<ExtensionToolContext, "cwd" | "signal" | "tools" | "executeTool">;

/** Per-cell execution state handed to each entry's `create`. */
export interface HostFnScope {
	/** Tool-call signal combined with the cell timeout. */
	signal: AbortSignal;
	/** Context of the tool call that started this cell. */
	toolContext: CellToolContext;
	/** Append one output line; calls after the cell finished are discarded. */
	print(text: string): void;
	/** Set the cell value; calls after the cell finished are discarded. */
	setValue(value: unknown): void;
	/** Record one `tool()` call for the cell's measurement. */
	recordToolCall(record: ToolCallRecord): void;
	/** Whether the cell has finished (completed, failed, or timed out). */
	finished: boolean;
}

/**
 * The host's own tool context.
 *
 * A cell that runs in the Pi process hands the host's full context into its scope, and this reads that value
 * back at full width. A cell in the child process has the narrow context a child can supply and no host to ask,
 * which is why a host function that needs a session or a model is answered by the parent process instead of
 * being registered in the child.
 */
export function piToolContext(scope: HostFnScope): ExtensionToolContext {
	return scope.toolContext as ExtensionToolContext;
}

export type HostFnCallable = (...args: unknown[]) => unknown;

export interface HostFnEntry {
	name: string;
	description: string;
	/** Build the function bound to one cell's scope. */
	create(scope: HostFnScope): HostFnCallable;
}

export class HostFnRegistry {
	readonly #entries = new Map<string, HostFnEntry>();

	constructor(builtins: readonly HostFnEntry[] = []) {
		for (const entry of builtins) {
			this.#entries.set(entry.name, entry);
		}
	}

	/** Register a host function. Throws for a built-in or already registered name. */
	register(entry: HostFnEntry): void {
		if (this.#entries.has(entry.name)) {
			throw new Error(`host function "${entry.name}" is already registered`);
		}
		this.#entries.set(entry.name, entry);
	}

	has(name: string): boolean {
		return this.#entries.has(name);
	}

	get(name: string): HostFnEntry | undefined {
		return this.#entries.get(name);
	}

	list(): HostFnEntry[] {
		return [...this.#entries.values()];
	}
}
